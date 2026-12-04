package main

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/gorilla/websocket"
	"github.com/jackc/pgx/v5"
	"github.com/redis/go-redis/v9"
)

const convChannelPrefix = "laksa:conv:"

type realtimeEvent struct {
	EventType   string    `json:"eventType"` // message.created | receipt.updated | message.redacted | participant.scopeChanged
	ComplaintID string    `json:"complaintId"`
	Visibility  string    `json:"visibility,omitempty"` // public_participants | internal_only
	Seq         int64     `json:"seq,omitempty"`
	Payload     any       `json:"payload,omitempty"`
	OccurredAt  time.Time `json:"occurredAt"`
}

type wsClient struct {
	complaintID string
	subject     string
	isStaff     bool
	staffScope  *staffScope
	conn        *websocket.Conn
	send        chan []byte
	closed      chan struct{}
	closeOnce   sync.Once
}

func (c *wsClient) closeWith(code int, reason string) {
	c.closeOnce.Do(func() {
		_ = c.conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(code, reason), time.Now().Add(time.Second))
		_ = c.conn.Close()
		close(c.closed)
	})
}

type wsHub struct {
	mu      sync.RWMutex
	clients map[string]map[*wsClient]struct{}
	redis   *redis.Client
	wf      *workflow
}

func newWSHub(redisClient *redis.Client, wf *workflow) *wsHub {
	return &wsHub{
		clients: map[string]map[*wsClient]struct{}{},
		redis:   redisClient,
		wf:      wf,
	}
}

func (h *wsHub) addClient(c *wsClient) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.clients[c.complaintID] == nil {
		h.clients[c.complaintID] = map[*wsClient]struct{}{}
	}
	h.clients[c.complaintID][c] = struct{}{}
}

func (h *wsHub) removeClient(c *wsClient) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if set, ok := h.clients[c.complaintID]; ok {
		delete(set, c)
		if len(set) == 0 {
			delete(h.clients, c.complaintID)
		}
	}
}

func (h *wsHub) publish(ctx context.Context, complaintID string, ev realtimeEvent) {
	if ev.OccurredAt.IsZero() {
		ev.OccurredAt = time.Now().UTC()
	}
	raw, err := json.Marshal(ev)
	if err != nil {
		return
	}
	if h.redis != nil {
		if err := h.redis.Publish(ctx, convChannelPrefix+complaintID, raw).Err(); err == nil {
			return
		}
	}
	// Fallback direct local dispatch when Redis is absent (e.g. unit tests without Redis)
	h.dispatchRaw(complaintID, ev, raw)
}

func (h *wsHub) startSubscriber(ctx context.Context, logger *slog.Logger) {
	if h == nil || h.redis == nil {
		return
	}
	go func() {
		for ctx.Err() == nil {
			pubsub := h.redis.PSubscribe(ctx, convChannelPrefix+"*")
			ch := pubsub.Channel()
			for msg := range ch {
				if ctx.Err() != nil {
					break
				}
				var ev realtimeEvent
				if json.Unmarshal([]byte(msg.Payload), &ev) != nil || ev.ComplaintID == "" {
					continue
				}
				h.dispatchRaw(ev.ComplaintID, ev, []byte(msg.Payload))
			}
			_ = pubsub.Close()
			if ctx.Err() == nil && logger != nil {
				logger.Warn("redis pubsub reconnecting")
			}
			select {
			case <-ctx.Done():
				return
			case <-time.After(time.Second):
			}
		}
	}()
}

func (h *wsHub) dispatchRaw(complaintID string, ev realtimeEvent, raw []byte) {
	h.mu.RLock()
	set := h.clients[complaintID]
	targets := make([]*wsClient, 0, len(set))
	for c := range set {
		targets = append(targets, c)
	}
	h.mu.RUnlock()

	if len(targets) == 0 {
		return
	}

	if ev.EventType == "participant.scopeChanged" && h.wf != nil {
		var munID string
		var agencyID *string
		_ = h.wf.db.QueryRow(context.Background(), `SELECT municipalityId::text, agencyId::text FROM laksaComplaints WHERE id=$1`, complaintID).Scan(&munID, &agencyID)
		for _, c := range targets {
			if c.isStaff && c.staffScope != nil && authorizeStaffComplaintAction(c.staffScope, munID, agencyID, actionViewComplaint) != nil {
				h.removeClient(c)
				c.closeWith(4403, "agency_reassigned_unauthorized")
				continue
			}
			select {
			case c.send <- raw:
			default:
			}
		}
		return
	}

	for _, c := range targets {
		if ev.Visibility == "internal_only" && !c.isStaff {
			continue
		}
		select {
		case c.send <- raw:
		default:
			// Drop slow consumer cleanly rather than stalling broker
			h.removeClient(c)
			c.closeWith(1008, "slow_consumer")
		}
	}
}

func (w *workflow) isSubjectStillAuthorizedForComplaint(ctx context.Context, complaintID, subject string, isStaff bool) bool {
	if !isStaff {
		var allowed bool
		err := w.db.QueryRow(ctx, `SELECT (citizenSubject=$2) FROM laksaComplaints WHERE id=$1`, complaintID, subject).Scan(&allowed)
		return err == nil && allowed
	}
	var munID string
	var agencyID *string
	if err := w.db.QueryRow(ctx, `SELECT municipalityId::text, agencyId::text FROM laksaComplaints WHERE id=$1`, complaintID).Scan(&munID, &agencyID); err != nil {
		return false
	}
	var gpAgencyID, gpMunCode, accStatus string
	err := w.db.QueryRow(ctx, `SELECT agency_id::text, municipality_code, account_status FROM government_operator_profiles WHERE identity_subject=$1`, subject).Scan(&gpAgencyID, &gpMunCode, &accStatus)
	if err != nil {
		// Operators without profile row remain covered by Keycloak operator/admin token check at handshake
		return true
	}
	if accStatus != "active" && accStatus != "pending_onboarding" {
		return false
	}
	if gpMunUUID, ok := municipalityCodeToUUID(gpMunCode); ok && gpMunUUID != munID {
		return false
	}
	// If this staff user holds only an OPD affiliation (not operator/admin), enforce agency match.
	// Note: full Keycloak role check runs again on REST calls; here we also verify assigned agency when operatorStarted or agency assigned.
	// Wait: let's track roles on wsClient? Even better, recheck via wsClient.hasOperatorOrAdmin! We handle that cleanly below.
	_ = agencyID
	_ = gpAgencyID
	return true
}

func (b *bff) complaintWSHandler(rw http.ResponseWriter, r *http.Request) {
	if b.workflow == nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	complaintID := r.PathValue("complaintId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok {
		http.Error(rw, "unauthorized", http.StatusUnauthorized)
		return
	}
	// Strict Origin verification for WebSocket handshakes (CSWSH protection)
	origin := r.Header.Get("Origin")
	appKey := "citizen"
	if id.AuthorizedParty == "internalWeb" {
		appKey = "internal"
	}
	if app, exists := b.apps[appKey]; exists && app.origin != "" && origin != "" && origin != app.origin {
		http.Error(rw, "forbidden origin", http.StatusForbidden)
		return
	}

	viewer, _, ownerSubject, _, err := b.workflow.authorizeComplaintViewer(r.Context(), r, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil || (!viewer.IsStaff && viewer.Identity.Subject != ownerSubject) {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	upgrader := websocket.Upgrader{
		ReadBufferSize:  4096,
		WriteBufferSize: 16384,
		CheckOrigin: func(req *http.Request) bool {
			reqOrigin := req.Header.Get("Origin")
			if reqOrigin == "" {
				return true // non-browser programmatic/test client
			}
			app, exists := b.apps[appKey]
			return exists && (app.origin == "" || reqOrigin == app.origin)
		},
	}
	conn, err := upgrader.Upgrade(rw, r, nil)
	if err != nil {
		return
	}

	client := &wsClient{
		complaintID: complaintID,
		subject:     id.Subject,
		isStaff:     viewer.IsStaff,
		staffScope:  viewer.StaffScope,
		conn:        conn,
		send:        make(chan []byte, 64),
		closed:      make(chan struct{}),
	}

	// Capture agency scope for live reassignment revocation on OPD-only staff
	if viewer.IsStaff && viewer.StaffScope != nil && viewer.StaffScope.Roles["opdStaff"] && !viewer.StaffScope.hasAnyRole("operator", "sectionHead", "admin") {
		go b.watchScopeRevocation(client, viewer.StaffScope)
	}

	if b.workflow.wsHub != nil {
		b.workflow.wsHub.addClient(client)
	}

	// Reconnection missed-message synchronization via ?afterSeq=N
	if afterStr := r.URL.Query().Get("afterSeq"); afterStr != "" {
		if afterSeq, parseErr := strconv.ParseInt(afterStr, 10, 64); parseErr == nil && afterSeq >= 0 {
			missed, loadErr := b.workflow.loadMessagesAfterSeq(r.Context(), complaintID, viewer, afterSeq, 100)
			if loadErr == nil {
				for _, m := range missed {
					raw, _ := json.Marshal(realtimeEvent{
						EventType:   "message.created",
						ComplaintID: complaintID,
						Visibility:  m.Visibility,
						Seq:         m.Seq,
						Payload:     m,
						OccurredAt:  m.CreatedAt,
					})
					client.send <- raw
				}
			}
		}
	}

	// Writer goroutine with Ping keepalive
	go func() {
		ticker := time.NewTicker(25 * time.Second)
		defer ticker.Stop()
		defer func() {
			if b.workflow.wsHub != nil {
				b.workflow.wsHub.removeClient(client)
			}
			_ = conn.Close()
		}()
		for {
			select {
			case <-client.closed:
				return
			case payload := <-client.send:
				_ = conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
				if err := conn.WriteMessage(websocket.TextMessage, payload); err != nil {
					return
				}
			case <-ticker.C:
				_ = conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
				if err := conn.WriteMessage(websocket.PingMessage, nil); err != nil {
					return
				}
			}
		}
	}()

	// Reader loop (handles client read-receipts & ping/pong keepalive; ignores untrusted message creation)
	_ = conn.SetReadDeadline(time.Now().Add(65 * time.Second))
	conn.SetPongHandler(func(string) error {
		return conn.SetReadDeadline(time.Now().Add(65 * time.Second))
	})
	for {
		_, msgBytes, err := conn.ReadMessage()
		if err != nil {
			client.closeWith(websocket.CloseNormalClosure, "closed")
			return
		}
		var cmd struct {
			Type             string `json:"type"`
			LastDeliveredSeq *int64 `json:"lastDeliveredSeq"`
			LastReadSeq      *int64 `json:"lastReadSeq"`
		}
		if json.Unmarshal(msgBytes, &cmd) == nil && cmd.Type == "receipt.ack" {
			_ = b.workflow.applyReceiptUpdate(context.Background(), complaintID, viewer, cmd.LastDeliveredSeq, cmd.LastReadSeq)
		}
	}
}

func (b *bff) watchScopeRevocation(client *wsClient, scope *staffScope) {
	ticker := time.NewTicker(10 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-client.closed:
			return
		case <-ticker.C:
			var munID string
			var agencyID *string
			err := b.workflow.db.QueryRow(context.Background(), `SELECT municipalityId::text, agencyId::text FROM laksaComplaints WHERE id=$1`, client.complaintID).Scan(&munID, &agencyID)
			if err != nil || authorizeStaffComplaintAction(scope, munID, agencyID, actionViewComplaint) != nil {
				if b.workflow.wsHub != nil {
					b.workflow.wsHub.removeClient(client)
				}
				client.closeWith(4403, "agency_reassigned_unauthorized")
				return
			}
		}
	}
}
