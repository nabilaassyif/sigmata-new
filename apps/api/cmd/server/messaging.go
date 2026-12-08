package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/minio/minio-go/v7"
)

type messageAttachmentDTO struct {
	AttachmentID string    `json:"attachmentId"`
	MessageID    *string   `json:"messageId,omitempty"`
	FileName     string    `json:"fileName"`
	MimeType     string    `json:"mimeType"`
	SizeBytes    int64     `json:"sizeBytes"`
	SHA256Hex    string    `json:"sha256Hex"`
	CreatedAt    time.Time `json:"createdAt"`
}

type quotedMessagePreviewDTO struct {
	MessageID          string  `json:"messageId"`
	Seq                int64   `json:"seq"`
	MessageType        string  `json:"messageType"`
	Visibility         string  `json:"visibility"`
	SenderRole         string  `json:"senderRole"`
	SenderDisplayName  string  `json:"senderDisplayName"`
	SenderAgencyLabel  *string `json:"senderAgencyLabel,omitempty"`
	PreviewText        string  `json:"previewText"`
	HasAttachment      bool    `json:"hasAttachment"`
	AttachmentMimeType *string `json:"attachmentMimeType,omitempty"`
	AttachmentFileName *string `json:"attachmentFileName,omitempty"`
	IsRedacted         bool    `json:"isRedacted"`
	IsUnavailable      bool    `json:"isUnavailable"`
}

type messageLocationPayload struct {
	District  string   `json:"district,omitempty"`
	City      string   `json:"city,omitempty"`
	Latitude  *float64 `json:"latitude,omitempty"`
	Longitude *float64 `json:"longitude,omitempty"`
	Label     string   `json:"label,omitempty"`
}

type messageDTO struct {
	MessageID            string                   `json:"messageId"`
	ConversationID       string                   `json:"conversationId"`
	ComplaintID          string                   `json:"complaintId"`
	Seq                  int64                    `json:"seq"`
	MessageType          string                   `json:"messageType"`
	Visibility           string                   `json:"visibility"`
	SenderSubject        string                   `json:"senderSubject,omitempty"`
	SenderRole           string                   `json:"senderRole"`
	SenderDisplayName    string                   `json:"senderDisplayName"`
	SenderAgencyID       *string                  `json:"senderAgencyId,omitempty"`
	SenderAgencyLabel    *string                  `json:"senderAgencyLabel,omitempty"`
	Body                 string                   `json:"body"`
	LocationPayload      *messageLocationPayload  `json:"locationPayload,omitempty"`
	StructuredPayload    map[string]any           `json:"structuredPayload,omitempty"`
	RFIID                *string                  `json:"rfiId,omitempty"`
	RFIResponseID        *string                  `json:"rfiResponseId,omitempty"`
	ReplyToMessageID     *string                  `json:"replyToMessageId,omitempty"`
	ReplyTo              *quotedMessagePreviewDTO `json:"replyTo,omitempty"`
	ReferencedMessageIDs []string                 `json:"referencedMessageIds,omitempty"`
	Attachments          []messageAttachmentDTO   `json:"attachments"`
	IsSystem             bool                     `json:"isSystem"`
	IsRedacted           bool                     `json:"isRedacted"`
	RedactionReason      *string                  `json:"redactionReason,omitempty"`
	CreatedAt            time.Time                `json:"createdAt"`
}

type messageReceiptDTO struct {
	ParticipantSubject string    `json:"participantSubject,omitempty"`
	ParticipantRole    string    `json:"participantRole"`
	LastDeliveredSeq   int64     `json:"lastDeliveredSeq"`
	LastReadSeq        int64     `json:"lastReadSeq"`
	UpdatedAt          time.Time `json:"updatedAt"`
}

type appendMessageParams struct {
	ComplaintID          string
	MunicipalityID       string
	IdempotencyKey       *string
	MessageType          string
	Visibility           string
	SenderSubject        string
	SenderRole           string
	SenderDisplayName    string
	SenderAgencyID       *string
	SenderAgencyLabel    *string
	Body                 string
	LocationPayload      *messageLocationPayload
	StructuredPayload    map[string]any
	RFIID                *string
	RFIResponseID        *string
	ReplyToMessageID     *string
	ReferencedMessageIDs []string
	AttachmentIDs        []string
	IsSystem             bool
}

var errReplyNotFound = errors.New("referenced reply message not found")
var errReplyCrossConv = errors.New("cannot reply to a message from another conversation")
var errReplyVisibility = errors.New("restricted internal message cannot be quoted into citizen-visible conversation")

func ensureConversationTx(ctx context.Context, tx pgx.Tx, complaintID, municipalityID string) (string, error) {
	var convID string
	err := tx.QueryRow(ctx, `
		INSERT INTO complaint_conversations (complaint_id, municipality_id)
		VALUES ($1, $2)
		ON CONFLICT (complaint_id) DO UPDATE SET updated_at = complaint_conversations.updated_at
		RETURNING id::text`, complaintID, municipalityID).Scan(&convID)
	return convID, err
}

func (w *workflow) appendMessageTx(ctx context.Context, tx pgx.Tx, p appendMessageParams) (*messageDTO, bool, error) {
	convID, err := ensureConversationTx(ctx, tx, p.ComplaintID, p.MunicipalityID)
	if err != nil {
		return nil, false, err
	}

	// Lock conversation row to serialize sequence numbering and prevent gaps/races
	var curSeq int64
	if err := tx.QueryRow(ctx, `SELECT last_message_seq FROM complaint_conversations WHERE id=$1 FOR UPDATE`, convID).Scan(&curSeq); err != nil {
		return nil, false, err
	}

	// Idempotent replay check before incrementing sequence
	if p.IdempotencyKey != nil && *p.IdempotencyKey != "" {
		var existingID string
		err := tx.QueryRow(ctx, `
			SELECT id::text FROM complaint_messages
			WHERE conversation_id=$1 AND sender_subject=$2 AND idempotency_key=$3`,
			convID, p.SenderSubject, *p.IdempotencyKey,
		).Scan(&existingID)
		if err == nil {
			msg, loadErr := w.loadMessageByIDTx(ctx, tx, existingID, p.SenderRole != "citizen")
			return msg, true, loadErr
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return nil, false, err
		}
	}

	// Validate reply target in same conversation and visibility rules
	if p.ReplyToMessageID != nil && *p.ReplyToMessageID != "" {
		var parentConvID, parentVis string
		err := tx.QueryRow(ctx, `SELECT conversation_id::text, visibility FROM complaint_messages WHERE id=$1`, *p.ReplyToMessageID).Scan(&parentConvID, &parentVis)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, false, errReplyNotFound
		}
		if err != nil {
			return nil, false, err
		}
		if parentConvID != convID {
			return nil, false, errReplyCrossConv
		}
		if p.Visibility == "public_participants" && parentVis != "public_participants" {
			return nil, false, errReplyVisibility
		}
	}

	// Validate any RFI referenced message IDs
	for _, refID := range p.ReferencedMessageIDs {
		var refConvID, refVis string
		if err := tx.QueryRow(ctx, `SELECT conversation_id::text, visibility FROM complaint_messages WHERE id=$1`, refID).Scan(&refConvID, &refVis); err != nil || refConvID != convID || (p.Visibility == "public_participants" && refVis != "public_participants") {
			return nil, false, errReplyVisibility
		}
	}

	nextSeq := curSeq + 1
	msgID := uuid.NewString()
	displayName := strings.TrimSpace(p.SenderDisplayName)
	if displayName == "" {
		if p.SenderSubject != "" && p.SenderSubject != "system" && p.SenderRole != "citizen" {
			var profileName *string
			if qErr := tx.QueryRow(ctx, `
				SELECT NULLIF(BTRIM(full_name), '')
				FROM government_operator_profiles
				WHERE identity_subject = $1`, p.SenderSubject).Scan(&profileName); qErr == nil && profileName != nil {
				displayName = *profileName
			}
		}
		if displayName == "" && p.SenderAgencyLabel != nil {
			displayName = strings.TrimSpace(*p.SenderAgencyLabel)
		}
		if displayName == "" {
			switch p.SenderRole {
			case "operator":
				displayName = "Operator Pusat"
			case "sectionHead":
				displayName = "Kepala Seksi"
			case "opdStaff":
				displayName = "Petugas OPD"
			case "admin":
				displayName = "Administrator"
			case "citizen":
				displayName = "Warga Pelapor"
			case "system":
				displayName = "Sistem SIGMATA"
			default:
				if p.IsSystem {
					displayName = "Sistem SIGMATA"
				} else {
					displayName = "Petugas Pemerintah"
				}
			}
		}
	}

	var locJSON *string
	if p.LocationPayload != nil {
		b, _ := json.Marshal(p.LocationPayload)
		s := string(b)
		locJSON = &s
	}
	structBytes, _ := json.Marshal(p.StructuredPayload)
	if len(structBytes) == 0 || string(structBytes) == "null" {
		structBytes = []byte("{}")
	}
	refBytes, _ := json.Marshal(p.ReferencedMessageIDs)
	if len(refBytes) == 0 || string(refBytes) == "null" {
		refBytes = []byte("[]")
	}

	now := time.Now().UTC()
	if _, err := tx.Exec(ctx, `
		INSERT INTO complaint_messages (
			id, conversation_id, complaint_id, seq, idempotency_key,
			message_type, visibility, sender_subject, sender_role, sender_display_name,
			sender_agency_id, sender_agency_label, body, location_payload, structured_payload,
			rfi_id, rfi_response_id, reply_to_message_id, referenced_message_ids, is_system, created_at
		) VALUES (
			$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15::jsonb,$16,$17,$18,$19::jsonb,$20,$21
		)`,
		msgID, convID, p.ComplaintID, nextSeq, p.IdempotencyKey,
		p.MessageType, p.Visibility, p.SenderSubject, p.SenderRole, displayName,
		p.SenderAgencyID, p.SenderAgencyLabel, p.Body, locJSON, string(structBytes),
		p.RFIID, p.RFIResponseID, p.ReplyToMessageID, string(refBytes), p.IsSystem, now,
	); err != nil {
		return nil, false, err
	}

	// Bind pre-uploaded message attachments
	for _, attID := range p.AttachmentIDs {
		tag, err := tx.Exec(ctx, `
			UPDATE complaint_message_attachments
			SET message_id=$1, visibility=$2
			WHERE id=$3 AND complaint_id=$4 AND uploaded_by=$5 AND message_id IS NULL`,
			msgID, p.Visibility, attID, p.ComplaintID, p.SenderSubject,
		)
		if err != nil || tag.RowsAffected() == 0 {
			return nil, false, errors.New("invalid or already used message attachment")
		}
	}

	if _, err := tx.Exec(ctx, `
		UPDATE complaint_conversations
		SET last_message_id=$2, last_message_seq=$3, last_message_at=$4, updated_at=$4
		WHERE id=$1`, convID, msgID, nextSeq, now); err != nil {
		return nil, false, err
	}

	// Automatically advance sender's own read/delivered watermark
	_, _ = tx.Exec(ctx, `
		INSERT INTO complaint_message_receipts (conversation_id, participant_subject, participant_role, last_delivered_seq, last_read_seq, updated_at)
		VALUES ($1,$2,$3,$4,$4,$5)
		ON CONFLICT (conversation_id, participant_subject) DO UPDATE SET
			last_delivered_seq = GREATEST(complaint_message_receipts.last_delivered_seq, EXCLUDED.last_delivered_seq),
			last_read_seq = GREATEST(complaint_message_receipts.last_read_seq, EXCLUDED.last_read_seq),
			updated_at = EXCLUDED.updated_at`,
		convID, p.SenderSubject, p.SenderRole, nextSeq, now,
	)

	msg, err := w.loadMessageByIDTx(ctx, tx, msgID, p.SenderRole != "citizen")
	return msg, false, err
}

func (w *workflow) emitSystemMessage(ctx context.Context, p appendMessageParams) {
	if w == nil || w.db == nil {
		return
	}
	p.IsSystem = true
	if p.Visibility == "" {
		p.Visibility = "public_participants"
	}
	tx, err := w.db.Begin(ctx)
	if err != nil {
		return
	}
	defer tx.Rollback(ctx)
	msg, _, err := w.appendMessageTx(ctx, tx, p)
	if err != nil {
		return
	}
	if err = tx.Commit(ctx); err != nil {
		return
	}
	if w.wsHub != nil && msg != nil {
		w.wsHub.publish(ctx, p.ComplaintID, realtimeEvent{
			EventType:   "message.created",
			ComplaintID: p.ComplaintID,
			Visibility:  msg.Visibility,
			Seq:         msg.Seq,
			Payload:     msg,
			OccurredAt:  msg.CreatedAt,
		})
	}
}

type msgRowQuerier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

func summarizeMessagePreview(msgType, body string, structured map[string]any, isRedacted bool) string {
	if isRedacted {
		return "[Pesan telah disembunyikan sesuai kebijakan privasi/hukum]"
	}
	clean := strings.TrimSpace(body)
	if clean != "" {
		runes := []rune(clean)
		if len(runes) > 120 {
			return string(runes[:117]) + "..."
		}
		return clean
	}
	switch msgType {
	case "rfiRequest":
		return "Permintaan Informasi Tambahan (RFI)"
	case "rfiResponse":
		return "Jawaban Resmi RFI Warga"
	case "rfiAccepted":
		return "RFI Diterima ke Konteks Efektif"
	case "rfiRejected":
		return "Jawaban RFI Ditolak"
	case "rfiFollowUp":
		return "RFI Memerlukan Klarifikasi Lanjutan"
	case "attachment":
		return "Lampiran"
	case "assignmentUpdated":
		return "Pembaruan Disposisi OPD"
	case "classificationUpdated":
		return "Pembaruan Klasifikasi"
	case "resolutionSubmitted":
		return "Bukti Penyelesaian Dikirim OPD"
	default:
		_ = structured
		return "Pembaruan Sistem"
	}
}

func (w *workflow) hydrateMessages(ctx context.Context, q msgRowQuerier, rows pgx.Rows, includeInternal bool) ([]messageDTO, error) {
	list := []messageDTO{}
	msgIDs := []string{}
	replyIDs := []string{}
	replySeen := map[string]bool{}

	for rows.Next() {
		var m messageDTO
		var locStr, structStr, refStr *string
		if err := rows.Scan(
			&m.MessageID, &m.ConversationID, &m.ComplaintID, &m.Seq, &m.MessageType, &m.Visibility,
			&m.SenderSubject, &m.SenderRole, &m.SenderDisplayName, &m.SenderAgencyID, &m.SenderAgencyLabel,
			&m.Body, &locStr, &structStr, &m.RFIID, &m.RFIResponseID, &m.ReplyToMessageID,
			&refStr, &m.IsSystem, &m.IsRedacted, &m.RedactionReason, &m.CreatedAt,
		); err != nil {
			return nil, err
		}
		if locStr != nil {
			var lp messageLocationPayload
			if json.Unmarshal([]byte(*locStr), &lp) == nil {
				m.LocationPayload = &lp
			}
		}
		if structStr != nil {
			_ = json.Unmarshal([]byte(*structStr), &m.StructuredPayload)
		}
		if refStr != nil {
			_ = json.Unmarshal([]byte(*refStr), &m.ReferencedMessageIDs)
		}
		if m.IsRedacted {
			m.Body = "[Pesan telah disembunyikan sesuai kebijakan privasi]"
			m.LocationPayload = nil
		}
		if !includeInternal {
			m.SenderSubject = ""
		}
		m.Attachments = []messageAttachmentDTO{}
		list = append(list, m)
		msgIDs = append(msgIDs, m.MessageID)
		if m.ReplyToMessageID != nil && *m.ReplyToMessageID != "" && !replySeen[*m.ReplyToMessageID] {
			replySeen[*m.ReplyToMessageID] = true
			replyIDs = append(replyIDs, *m.ReplyToMessageID)
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(list) == 0 {
		return list, nil
	}

	// Hydrate attachments
	attRows, err := q.Query(ctx, `
		SELECT id::text, message_id::text, file_name, mime_type, size_bytes, sha256_hex, created_at
		FROM complaint_message_attachments
		WHERE message_id = ANY($1::uuid[])
		ORDER BY created_at ASC`, msgIDs)
	if err == nil {
		attMap := map[string][]messageAttachmentDTO{}
		for attRows.Next() {
			var a messageAttachmentDTO
			if attRows.Scan(&a.AttachmentID, &a.MessageID, &a.FileName, &a.MimeType, &a.SizeBytes, &a.SHA256Hex, &a.CreatedAt) == nil && a.MessageID != nil {
				attMap[*a.MessageID] = append(attMap[*a.MessageID], a)
			}
		}
		attRows.Close()
		for i := range list {
			if list[i].IsRedacted {
				list[i].Attachments = []messageAttachmentDTO{}
				continue
			}
			if atts, ok := attMap[list[i].MessageID]; ok {
				list[i].Attachments = atts
			}
		}
	}

	// Dynamically join reply previews (no duplication in DB!)
	if len(replyIDs) > 0 {
		pRows, err := q.Query(ctx, `
			SELECT m.id::text, m.seq, m.message_type, m.visibility, m.sender_role,
			       m.sender_display_name, m.sender_agency_label, m.body, m.structured_payload::text, m.is_redacted,
			       att.file_name, att.mime_type
			FROM complaint_messages m
			LEFT JOIN LATERAL (
				SELECT file_name, mime_type
				FROM complaint_message_attachments a
				WHERE a.message_id = m.id
				ORDER BY a.created_at ASC
				LIMIT 1
			) att ON true
			WHERE m.id = ANY($1::uuid[])`, replyIDs)
		if err == nil {
			previewMap := map[string]quotedMessagePreviewDTO{}
			for pRows.Next() {
				var qdto quotedMessagePreviewDTO
				var body, sStr string
				if pRows.Scan(&qdto.MessageID, &qdto.Seq, &qdto.MessageType, &qdto.Visibility, &qdto.SenderRole,
					&qdto.SenderDisplayName, &qdto.SenderAgencyLabel, &body, &sStr, &qdto.IsRedacted,
					&qdto.AttachmentFileName, &qdto.AttachmentMimeType) == nil {
					if !includeInternal && qdto.Visibility != "public_participants" {
						previewMap[qdto.MessageID] = quotedMessagePreviewDTO{
							MessageID:     qdto.MessageID,
							Seq:           qdto.Seq,
							MessageType:   "text",
							Visibility:    qdto.Visibility,
							PreviewText:   "[Pesan referensi tidak tersedia]",
							IsUnavailable: true,
						}
						continue
					}
					var smap map[string]any
					_ = json.Unmarshal([]byte(sStr), &smap)
					qdto.HasAttachment = qdto.AttachmentMimeType != nil && !qdto.IsRedacted
					qdto.PreviewText = summarizeMessagePreview(qdto.MessageType, body, smap, qdto.IsRedacted)
					if qdto.IsRedacted {
						qdto.AttachmentFileName = nil
						qdto.AttachmentMimeType = nil
					}
					previewMap[qdto.MessageID] = qdto
				}
			}
			pRows.Close()
			for i := range list {
				if list[i].ReplyToMessageID == nil {
					continue
				}
				if p, ok := previewMap[*list[i].ReplyToMessageID]; ok {
					copyP := p
					list[i].ReplyTo = &copyP
				} else {
					list[i].ReplyTo = &quotedMessagePreviewDTO{
						MessageID:     *list[i].ReplyToMessageID,
						PreviewText:   "[Pesan referensi tidak tersedia]",
						IsUnavailable: true,
					}
				}
			}
		}
	}

	return list, nil
}

func (w *workflow) loadMessageByIDTx(ctx context.Context, tx pgx.Tx, msgID string, includeInternal bool) (*messageDTO, error) {
	rows, err := tx.Query(ctx, `
		SELECT id::text, conversation_id::text, complaint_id::text, seq, message_type, visibility,
		       sender_subject, sender_role, sender_display_name, sender_agency_id::text, sender_agency_label,
		       body, location_payload::text, structured_payload::text, rfi_id::text, rfi_response_id::text,
		       reply_to_message_id::text, referenced_message_ids::text, is_system, is_redacted, redaction_reason, created_at
		FROM complaint_messages
		WHERE id = $1`, msgID)
	if err != nil {
		return nil, err
	}
	list, err := w.hydrateMessages(ctx, tx, rows, includeInternal)
	rows.Close()
	if err != nil || len(list) == 0 {
		return nil, err
	}
	return &list[0], nil
}

func (w *workflow) loadMessagesAfterSeq(ctx context.Context, complaintID string, viewer *complaintViewer, afterSeq int64, limit int) ([]messageDTO, error) {
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	visFilter := ""
	if !viewer.IsStaff {
		visFilter = " AND visibility = 'public_participants'"
	}
	rows, err := w.db.Query(ctx, `
		SELECT id::text, conversation_id::text, complaint_id::text, seq, message_type, visibility,
		       sender_subject, sender_role, sender_display_name, sender_agency_id::text, sender_agency_label,
		       body, location_payload::text, structured_payload::text, rfi_id::text, rfi_response_id::text,
		       reply_to_message_id::text, referenced_message_ids::text, is_system, is_redacted, redaction_reason, created_at
		FROM complaint_messages
		WHERE complaint_id = $1 AND seq > $2`+visFilter+`
		ORDER BY seq ASC
		LIMIT $3`, complaintID, afterSeq, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return w.hydrateMessages(ctx, w.db, rows, viewer.IsStaff)
}

func (w *workflow) listConversationsHandler(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok {
		http.Error(rw, "unauthorized", http.StatusUnauthorized)
		return
	}

	var query string
	var args []any

	if id.AuthorizedParty == "citizenWeb" {
		query = `
			SELECT c.id::text, COALESCE(c.official_number,''), c.title, c.workflow_stage,
			       a.label, c.active_rfi_count, c.slaDueAt,
			       conv.id::text, conv.last_message_seq, conv.last_message_at,
			       COALESCE(lm.message_type,''), COALESCE(lm.body,''), COALESCE(lm.is_redacted,false),
			       COALESCE((
			           SELECT COUNT(*) FROM complaint_messages m
			           WHERE m.conversation_id = conv.id
			             AND m.visibility = 'public_participants'
			             AND m.seq > COALESCE(rec.last_read_seq, 0)
			       ), 0) AS unread_count
			FROM laksaComplaints c
			JOIN complaint_conversations conv ON conv.complaint_id = c.id
			LEFT JOIN laksaAgencies a ON a.id = c.agencyId
			LEFT JOIN complaint_messages lm ON lm.id = conv.last_message_id AND lm.visibility = 'public_participants'
			LEFT JOIN complaint_message_receipts rec ON rec.conversation_id = conv.id AND rec.participant_subject = $1
			WHERE c.citizenSubject = $1
			ORDER BY COALESCE(conv.last_message_at, c.createdAt) DESC
			LIMIT 100`
		args = []any{id.Subject}
	} else if id.AuthorizedParty == "internalWeb" {
		scope, err := w.loadStaffScope(r.Context(), id)
		if err != nil {
			http.Error(rw, "forbidden", http.StatusForbidden)
			return
		}
		query = `
			SELECT c.id::text, COALESCE(c.official_number,''), c.title, c.workflow_stage,
			       a.label, c.active_rfi_count, c.slaDueAt,
			       conv.id::text, conv.last_message_seq, conv.last_message_at,
			       COALESCE(lm.message_type,''), COALESCE(lm.body,''), COALESCE(lm.is_redacted,false),
			       COALESCE((
			           SELECT COUNT(*) FROM complaint_messages m
			           WHERE m.conversation_id = conv.id
			             AND m.seq > COALESCE(rec.last_read_seq, 0)
			       ), 0) AS unread_count
			FROM laksaComplaints c
			JOIN complaint_conversations conv ON conv.complaint_id = c.id
			LEFT JOIN laksaAgencies a ON a.id = c.agencyId
			LEFT JOIN complaint_messages lm ON lm.id = conv.last_message_id
			LEFT JOIN complaint_message_receipts rec ON rec.conversation_id = conv.id AND rec.participant_subject = $1
			WHERE 1=1`
		args = []any{id.Subject}
		argIdx := 2
		if !scope.Roles["admin"] && scope.MunicipalityID != "" {
			query += ` AND c.municipalityId = $` + strconv.Itoa(argIdx)
			args = append(args, scope.MunicipalityID)
			argIdx++
		}
		if scope.Roles["opdStaff"] && !scope.hasAnyRole("operator", "sectionHead", "admin") {
			if scope.AgencyID == "" {
				writeJSON(rw, http.StatusOK, map[string]any{"conversations": []any{}})
				return
			}
			query += ` AND c.agencyId = $` + strconv.Itoa(argIdx)
			args = append(args, scope.AgencyID)
		}
		query += ` ORDER BY COALESCE(conv.last_message_at, c.createdAt) DESC LIMIT 100`
	} else {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	rows, err := w.db.Query(r.Context(), query, args...)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	convs := []map[string]any{}
	for rows.Next() {
		var cid, offNo, title, stage, convID, lmType, lmBody string
		var agLabel *string
		var rfiCnt, unread int
		var lastSeq int64
		var slaDue time.Time
		var lastAt *time.Time
		var lmRedacted bool
		if err := rows.Scan(&cid, &offNo, &title, &stage, &agLabel, &rfiCnt, &slaDue, &convID, &lastSeq, &lastAt, &lmType, &lmBody, &lmRedacted, &unread); err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		preview := ""
		if lmType != "" {
			preview = summarizeMessagePreview(lmType, lmBody, nil, lmRedacted)
		}
		convs = append(convs, map[string]any{
			"conversationId":     convID,
			"complaintId":        cid,
			"officialNumber":     offNo,
			"title":              title,
			"workflowStage":      stage,
			"agency":             agLabel,
			"activeRfiCount":     rfiCnt,
			"slaDueAt":           slaDue,
			"lastMessageSeq":     lastSeq,
			"lastMessageAt":      lastAt,
			"lastMessageType":    lmType,
			"lastMessagePreview": preview,
			"unreadCount":        unread,
		})
	}
	writeJSON(rw, http.StatusOK, map[string]any{"conversations": convs})
}

func (w *workflow) listMessagesHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, munID, ownerSubject, _, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil || (!viewer.IsStaff && viewer.Identity.Subject != ownerSubject) {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	limit := 50
	if lStr := r.URL.Query().Get("limit"); lStr != "" {
		if v, err := strconv.Atoi(lStr); err == nil && v > 0 && v <= 100 {
			limit = v
		}
	}

	visClause := ""
	requestedVis := strings.TrimSpace(r.URL.Query().Get("visibility"))
	if !viewer.IsStaff {
		visClause = " AND visibility = 'public_participants'"
	} else if requestedVis == "public_participants" || requestedVis == "internal_only" {
		visClause = " AND visibility = '" + requestedVis + "'"
	}

	// Handle jump to out-of-window message via aroundMessageId
	aroundID := strings.TrimSpace(r.URL.Query().Get("aroundMessageId"))
	beforeSeqStr := strings.TrimSpace(r.URL.Query().Get("beforeSeq"))
	afterSeqStr := strings.TrimSpace(r.URL.Query().Get("afterSeq"))

	var query string
	var args []any
	reverseOrder := false

	if aroundID != "" {
		if _, err := uuid.Parse(aroundID); err != nil {
			http.Error(rw, "invalid aroundMessageId", http.StatusBadRequest)
			return
		}
		var targetSeq int64
		err := w.db.QueryRow(r.Context(), `SELECT seq FROM complaint_messages WHERE id=$1 AND complaint_id=$2`+visClause, aroundID, complaintID).Scan(&targetSeq)
		if errors.Is(err, pgx.ErrNoRows) {
			http.NotFound(rw, r)
			return
		}
		if err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		half := int64(limit / 2)
		startSeq := targetSeq - half
		if startSeq < 1 {
			startSeq = 1
		}
		query = `
			SELECT id::text, conversation_id::text, complaint_id::text, seq, message_type, visibility,
			       sender_subject, sender_role, sender_display_name, sender_agency_id::text, sender_agency_label,
			       body, location_payload::text, structured_payload::text, rfi_id::text, rfi_response_id::text,
			       reply_to_message_id::text, referenced_message_ids::text, is_system, is_redacted, redaction_reason, created_at
			FROM complaint_messages
			WHERE complaint_id = $1 AND seq >= $2` + visClause + `
			ORDER BY seq ASC
			LIMIT $3`
		args = []any{complaintID, startSeq, limit}
	} else if afterSeqStr != "" {
		afterSeq, _ := strconv.ParseInt(afterSeqStr, 10, 64)
		query = `
			SELECT id::text, conversation_id::text, complaint_id::text, seq, message_type, visibility,
			       sender_subject, sender_role, sender_display_name, sender_agency_id::text, sender_agency_label,
			       body, location_payload::text, structured_payload::text, rfi_id::text, rfi_response_id::text,
			       reply_to_message_id::text, referenced_message_ids::text, is_system, is_redacted, redaction_reason, created_at
			FROM complaint_messages
			WHERE complaint_id = $1 AND seq > $2` + visClause + `
			ORDER BY seq ASC
			LIMIT $3`
		args = []any{complaintID, afterSeq, limit}
	} else if beforeSeqStr != "" {
		beforeSeq, _ := strconv.ParseInt(beforeSeqStr, 10, 64)
		reverseOrder = true
		query = `
			SELECT id::text, conversation_id::text, complaint_id::text, seq, message_type, visibility,
			       sender_subject, sender_role, sender_display_name, sender_agency_id::text, sender_agency_label,
			       body, location_payload::text, structured_payload::text, rfi_id::text, rfi_response_id::text,
			       reply_to_message_id::text, referenced_message_ids::text, is_system, is_redacted, redaction_reason, created_at
			FROM complaint_messages
			WHERE complaint_id = $1 AND seq < $2` + visClause + `
			ORDER BY seq DESC
			LIMIT $3`
		args = []any{complaintID, beforeSeq, limit}
	} else {
		reverseOrder = true
		query = `
			SELECT id::text, conversation_id::text, complaint_id::text, seq, message_type, visibility,
			       sender_subject, sender_role, sender_display_name, sender_agency_id::text, sender_agency_label,
			       body, location_payload::text, structured_payload::text, rfi_id::text, rfi_response_id::text,
			       reply_to_message_id::text, referenced_message_ids::text, is_system, is_redacted, redaction_reason, created_at
			FROM complaint_messages
			WHERE complaint_id = $1` + visClause + `
			ORDER BY seq DESC
			LIMIT $2`
		args = []any{complaintID, limit}
	}

	rows, err := w.db.Query(r.Context(), query, args...)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	msgs, err := w.hydrateMessages(r.Context(), w.db, rows, viewer.IsStaff)
	rows.Close()
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if reverseOrder {
		for i, j := 0, len(msgs)-1; i < j; i, j = i+1, j-1 {
			msgs[i], msgs[j] = msgs[j], msgs[i]
		}
	}

	var convID string
	var lastSeq int64
	err = w.db.QueryRow(r.Context(), `
		INSERT INTO complaint_conversations (complaint_id, municipality_id)
		VALUES ($1, $2)
		ON CONFLICT (complaint_id) DO UPDATE SET updated_at = complaint_conversations.updated_at
		RETURNING id::text, last_message_seq`, complaintID, munID).Scan(&convID, &lastSeq)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	// Receipts & unread count
	receipts := []messageReceiptDTO{}
	rRows, err := w.db.Query(r.Context(), `
		SELECT participant_subject, participant_role, last_delivered_seq, last_read_seq, updated_at
		FROM complaint_message_receipts
		WHERE conversation_id = $1`, convID)
	if err == nil {
		for rRows.Next() {
			var rec messageReceiptDTO
			if rRows.Scan(&rec.ParticipantSubject, &rec.ParticipantRole, &rec.LastDeliveredSeq, &rec.LastReadSeq, &rec.UpdatedAt) == nil {
				if !viewer.IsStaff {
					rec.ParticipantSubject = ""
				}
				receipts = append(receipts, rec)
			}
		}
		rRows.Close()
	}

	var myReadSeq int64
	_ = w.db.QueryRow(r.Context(), `SELECT COALESCE(last_read_seq, 0) FROM complaint_message_receipts WHERE conversation_id=$1 AND participant_subject=$2`, convID, viewer.Identity.Subject).Scan(&myReadSeq)
	var unreadCount int
	_ = w.db.QueryRow(r.Context(), `SELECT COUNT(*) FROM complaint_messages WHERE conversation_id=$1 AND seq > $2`+visClause, convID, myReadSeq).Scan(&unreadCount)

	hasMoreOlder := len(msgs) > 0 && msgs[0].Seq > 1

	writeJSON(rw, http.StatusOK, map[string]any{
		"conversationId": convID,
		"complaintId":    complaintID,
		"lastMessageSeq": lastSeq,
		"unreadCount":    unreadCount,
		"hasMoreOlder":   hasMoreOlder,
		"messages":       msgs,
		"receipts":       receipts,
	})
}

type postMessageInput struct {
	MessageType      string                  `json:"messageType"`
	Visibility       string                  `json:"visibility"`
	Body             string                  `json:"body"`
	ReplyToMessageID *string                 `json:"replyToMessageId"`
	AttachmentIDs    []string                `json:"attachmentIds"`
	LocationPayload  *messageLocationPayload `json:"locationPayload"`
}

func (w *workflow) postMessageHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, munID, ownerSubject, _, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	// Only the complaint owner (not other feed readers) or authorized staff may post into the complaint conversation
	if !viewer.IsStaff && viewer.Identity.Subject != ownerSubject {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	idemKey := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	if len(idemKey) < 8 || len(idemKey) > 128 {
		http.Error(rw, "Idempotency-Key header (8-128 chars) is required", http.StatusBadRequest)
		return
	}

	var input postMessageInput
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 32768))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&input); err != nil {
		http.Error(rw, "invalid message payload", http.StatusBadRequest)
		return
	}

	msgType := strings.TrimSpace(input.MessageType)
	if msgType == "" {
		if len(input.AttachmentIDs) > 0 && strings.TrimSpace(input.Body) == "" {
			msgType = "attachment"
		} else {
			msgType = "text"
		}
	}
	// Block client-generated system/RFI messages strictly!
	if msgType != "text" && msgType != "attachment" {
		http.Error(rw, "clients may only send text or attachment messages", http.StatusForbidden)
		return
	}

	vis := strings.TrimSpace(input.Visibility)
	if vis == "" {
		vis = "public_participants"
	}
	if vis != "public_participants" && vis != "internal_only" {
		http.Error(rw, "invalid visibility", http.StatusBadRequest)
		return
	}
	if vis == "internal_only" && !viewer.IsStaff {
		http.Error(rw, "citizens cannot post internal_only messages", http.StatusForbidden)
		return
	}

	body := strings.TrimSpace(input.Body)
	if body == "" && len(input.AttachmentIDs) == 0 && input.LocationPayload == nil {
		http.Error(rw, "message body, attachmentIds, or locationPayload is required", http.StatusBadRequest)
		return
	}
	if len([]rune(body)) > 10000 {
		http.Error(rw, "message body too long", http.StatusBadRequest)
		return
	}
	if input.LocationPayload != nil {
		if err := validateCoordinates(input.LocationPayload.Latitude, input.LocationPayload.Longitude); err != nil {
			http.Error(rw, err.Error(), http.StatusBadRequest)
			return
		}
	}
	if input.ReplyToMessageID != nil && *input.ReplyToMessageID != "" {
		if _, err := uuid.Parse(*input.ReplyToMessageID); err != nil {
			http.Error(rw, "invalid replyToMessageId", http.StatusBadRequest)
			return
		}
	}

	senderRole := "citizen"
	displayName := "Warga Pelapor"
	if strings.TrimSpace(viewer.Identity.Name) != "" {
		displayName = strings.TrimSpace(viewer.Identity.Name)
	}
	var senderAgencyID, senderAgencyLabel *string
	if viewer.IsStaff && viewer.StaffScope != nil {
		senderRole = viewer.StaffScope.PrimaryRole
		// Leave staff displayName empty when JWT lacks a Name claim so appendMessageTx resolves from profile/agency/role
		displayName = strings.TrimSpace(viewer.Identity.Name)
		if viewer.StaffScope.AgencyID != "" {
			senderAgencyID = &viewer.StaffScope.AgencyID
		}
		if viewer.StaffScope.AgencyLabel != "" {
			senderAgencyLabel = &viewer.StaffScope.AgencyLabel
		} else if senderRole == "operator" {
			lbl := "Operator Pusat"
			senderAgencyLabel = &lbl
		}
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	msg, replayed, err := w.appendMessageTx(ctxOrBg(r), tx, appendMessageParams{
		ComplaintID:       complaintID,
		MunicipalityID:    munID,
		IdempotencyKey:    &idemKey,
		MessageType:       msgType,
		Visibility:        vis,
		SenderSubject:     viewer.Identity.Subject,
		SenderRole:        senderRole,
		SenderDisplayName: displayName,
		SenderAgencyID:    senderAgencyID,
		SenderAgencyLabel: senderAgencyLabel,
		Body:              body,
		LocationPayload:   input.LocationPayload,
		ReplyToMessageID:  input.ReplyToMessageID,
		AttachmentIDs:     input.AttachmentIDs,
		IsSystem:          false,
	})
	if errors.Is(err, errReplyNotFound) {
		http.Error(rw, err.Error(), http.StatusNotFound)
		return
	}
	if errors.Is(err, errReplyCrossConv) || errors.Is(err, errReplyVisibility) {
		http.Error(rw, err.Error(), http.StatusForbidden)
		return
	}
	if err != nil {
		http.Error(rw, err.Error(), http.StatusBadRequest)
		return
	}

	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	if !replayed && w.wsHub != nil && msg != nil {
		w.wsHub.publish(r.Context(), complaintID, realtimeEvent{
			EventType:   "message.created",
			ComplaintID: complaintID,
			Visibility:  msg.Visibility,
			Seq:         msg.Seq,
			Payload:     msg,
			OccurredAt:  msg.CreatedAt,
		})
	}

	statusCode := http.StatusCreated
	if replayed {
		statusCode = http.StatusOK
	}
	writeJSON(rw, statusCode, map[string]any{
		"message":  msg,
		"replayed": replayed,
	})
}

func ctxOrBg(r *http.Request) context.Context {
	if r != nil && r.Context() != nil {
		return r.Context()
	}
	return context.Background()
}

func (w *workflow) uploadMessageAttachmentHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, _, ownerSubject, _, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil || (!viewer.IsStaff && viewer.Identity.Subject != ownerSubject) {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if w.photos == nil {
		http.Error(rw, "storage unavailable", http.StatusServiceUnavailable)
		return
	}

	r.Body = http.MaxBytesReader(rw, r.Body, maxPhotoBytes+(1<<18))
	if err := r.ParseMultipartForm(maxPhotoBytes + 1<<16); err != nil {
		http.Error(rw, "invalid multipart upload", http.StatusBadRequest)
		return
	}
	defer r.MultipartForm.RemoveAll()
	file, header, err := r.FormFile("file")
	if err != nil {
		file, header, err = r.FormFile("photo")
	}
	if err != nil {
		http.Error(rw, "file field is required", http.StatusBadRequest)
		return
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, maxPhotoBytes+1))
	if err != nil {
		http.Error(rw, "failed to read file", http.StatusBadRequest)
		return
	}
	mime, err := validateUploadedImage(data, true)
	if err != nil {
		http.Error(rw, err.Error(), http.StatusBadRequest)
		return
	}

	attID := uuid.NewString()
	objKey := "messages/" + complaintID + "/" + attID
	fileName := filepath.Base(strings.TrimSpace(header.Filename))
	if fileName == "" || fileName == "." {
		fileName = "lampiran-pesan"
	}
	sha := sha256Hex(data)
	if err := w.photos.put(r.Context(), objKey, data, mime); err != nil {
		http.Error(rw, "storage unavailable", http.StatusBadGateway)
		return
	}

	var att messageAttachmentDTO
	err = w.db.QueryRow(r.Context(), `
		INSERT INTO complaint_message_attachments (
			id, complaint_id, object_key, file_name, mime_type, size_bytes, sha256_hex, uploaded_by
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
		RETURNING id::text, file_name, mime_type, size_bytes, sha256_hex, created_at`,
		attID, complaintID, objKey, fileName, mime, int64(len(data)), sha, viewer.Identity.Subject,
	).Scan(&att.AttachmentID, &att.FileName, &att.MimeType, &att.SizeBytes, &att.SHA256Hex, &att.CreatedAt)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	writeJSON(rw, http.StatusCreated, att)
}

func (w *workflow) getMessageAttachmentHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	attID := r.PathValue("attachmentId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	if _, err := uuid.Parse(attID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, _, ownerSubject, _, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil || (!viewer.IsStaff && viewer.Identity.Subject != ownerSubject) {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if w.photos == nil {
		http.Error(rw, "storage unavailable", http.StatusServiceUnavailable)
		return
	}

	var objKey, mime, vis, uploadedBy string
	var msgRedacted bool
	err = w.db.QueryRow(r.Context(), `
		SELECT a.object_key, a.mime_type, a.visibility, a.uploaded_by, COALESCE(m.is_redacted, false)
		FROM complaint_message_attachments a
		LEFT JOIN complaint_messages m ON m.id = a.message_id
		WHERE a.id = $1 AND a.complaint_id = $2`, attID, complaintID).Scan(&objKey, &mime, &vis, &uploadedBy, &msgRedacted)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if msgRedacted {
		http.Error(rw, "attachment redacted", http.StatusGone)
		return
	}
	if !viewer.IsStaff && vis != "public_participants" && uploadedBy != viewer.Identity.Subject {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	data, err := w.photos.get(r.Context(), objKey)
	if err != nil {
		if minio.ToErrorResponse(err).Code == "NoSuchKey" {
			http.NotFound(rw, r)
			return
		}
		http.Error(rw, "attachment unavailable", http.StatusBadGateway)
		return
	}
	rw.Header().Set("Content-Type", mime)
	rw.Header().Set("Cache-Control", "private, no-store")
	rw.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = rw.Write(data)
}

func (w *workflow) applyReceiptUpdate(ctx context.Context, complaintID string, viewer *complaintViewer, deliveredSeq, readSeq *int64) error {
	var convID string
	if err := w.db.QueryRow(ctx, `SELECT id::text FROM complaint_conversations WHERE complaint_id=$1`, complaintID).Scan(&convID); err != nil {
		return err
	}
	role := "citizen"
	if viewer.IsStaff && viewer.StaffScope != nil {
		role = viewer.StaffScope.PrimaryRole
	}
	deliv := int64(0)
	read := int64(0)
	if deliveredSeq != nil && *deliveredSeq > 0 {
		deliv = *deliveredSeq
	}
	if readSeq != nil && *readSeq > 0 {
		read = *readSeq
		if deliv < read {
			deliv = read
		}
	}
	var rec messageReceiptDTO
	err := w.db.QueryRow(ctx, `
		INSERT INTO complaint_message_receipts (conversation_id, participant_subject, participant_role, last_delivered_seq, last_read_seq, updated_at)
		VALUES ($1,$2,$3,$4,$5,now())
		ON CONFLICT (conversation_id, participant_subject) DO UPDATE SET
			last_delivered_seq = GREATEST(complaint_message_receipts.last_delivered_seq, EXCLUDED.last_delivered_seq),
			last_read_seq = GREATEST(complaint_message_receipts.last_read_seq, EXCLUDED.last_read_seq),
			updated_at = now()
		RETURNING participant_subject, participant_role, last_delivered_seq, last_read_seq, updated_at`,
		convID, viewer.Identity.Subject, role, deliv, read,
	).Scan(&rec.ParticipantSubject, &rec.ParticipantRole, &rec.LastDeliveredSeq, &rec.LastReadSeq, &rec.UpdatedAt)
	if err != nil {
		return err
	}
	if w.wsHub != nil {
		pubRec := rec
		pubRec.ParticipantSubject = ""
		w.wsHub.publish(ctx, complaintID, realtimeEvent{
			EventType:   "receipt.updated",
			ComplaintID: complaintID,
			Visibility:  "public_participants",
			Seq:         rec.LastReadSeq,
			Payload:     pubRec,
			OccurredAt:  rec.UpdatedAt,
		})
	}
	return nil
}

func (w *workflow) updateMessageReceiptHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, _, ownerSubject, _, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil || (!viewer.IsStaff && viewer.Identity.Subject != ownerSubject) {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	var input struct {
		LastDeliveredSeq *int64 `json:"lastDeliveredSeq"`
		LastReadSeq      *int64 `json:"lastReadSeq"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 4096))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&input); err != nil {
		http.Error(rw, "invalid receipt payload", http.StatusBadRequest)
		return
	}
	if err := w.applyReceiptUpdate(r.Context(), complaintID, viewer, input.LastDeliveredSeq, input.LastReadSeq); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	writeJSON(rw, http.StatusOK, map[string]any{"status": "ok"})
}

func (w *workflow) redactMessageHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	msgID := r.PathValue("messageId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	if _, err := uuid.Parse(msgID); err != nil {
		http.NotFound(rw, r)
		return
	}
	actor, _ := r.Context().Value(identityKey{}).(*identity)
	scope, scopeErr := w.loadStaffScope(r.Context(), actor)
	if scopeErr != nil || scope == nil || !scope.Roles["admin"] {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	var munID string
	if qErr := w.db.QueryRow(r.Context(), `SELECT municipalityId::text FROM laksaComplaints WHERE id = $1`, complaintID).Scan(&munID); qErr != nil {
		http.NotFound(rw, r)
		return
	}
	if scope.MunicipalityID != "" && scope.MunicipalityID != munID {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	viewer := &complaintViewer{Identity: actor, IsStaff: true, StaffScope: scope}
	var input struct {
		Reason string `json:"reason"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 4096))
	_ = dec.Decode(&input)
	reason := strings.TrimSpace(input.Reason)
	if reason == "" {
		http.Error(rw, "redaction reason is required", http.StatusBadRequest)
		return
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var vis string
	var seq int64
	// Invalidate every current case context that references this message.
	if err = lockCaseMemory(r.Context(), tx, munID); err != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	rows, err := tx.Query(r.Context(), `SELECT c.id::text FROM laksaComplaints c JOIN complaint_context_versions v ON v.complaint_id=c.id AND v.version=c.effective_context_version WHERE c.municipalityId=$1 AND $2::uuid=ANY(v.reviewed_chat_ids) ORDER BY c.id`, munID, msgID)
	if err != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	var affected []string
	for rows.Next() {
		var id string
		if rows.Scan(&id) != nil {
			rows.Close()
			http.Error(rw, "service unavailable", 503)
			return
		}
		affected = append(affected, id)
	}
	if rows.Err() != nil {
		rows.Close()
		http.Error(rw, "service unavailable", 503)
		return
	}
	rows.Close()
	for _, id := range affected {
		if _, _, err = updateReviewedChatContext(r.Context(), tx, id, viewer.Identity.Subject, msgID, false); err != nil {
			http.Error(rw, "service unavailable", 503)
			return
		}
	}
	err = tx.QueryRow(r.Context(), `
		UPDATE complaint_messages
		SET is_redacted=true, redacted_at=now(), redacted_by=$3, redaction_reason=$4
		WHERE id=$1 AND complaint_id=$2 AND is_redacted=false AND is_system=false AND message_type IN ('text','attachment')
		RETURNING visibility, seq`, msgID, complaintID, viewer.Identity.Subject, reason).Scan(&vis, &seq)
	if errors.Is(err, pgx.ErrNoRows) {
		http.Error(rw, "message not eligible for redaction", http.StatusConflict)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	_ = recordAuditEvent(r.Context(), tx, complaintID, "message", &msgID, "message_redacted",
		viewer.Identity.Subject, "admin", &munID, nil, map[string]any{"messageId": msgID, "isRedacted": true}, map[string]any{"reason": reason},
	)
	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if w.wsHub != nil {
		w.wsHub.publish(r.Context(), complaintID, realtimeEvent{
			EventType:   "message.redacted",
			ComplaintID: complaintID,
			Visibility:  vis,
			Seq:         seq,
			Payload:     map[string]any{"messageId": msgID, "isRedacted": true, "redactionReason": reason},
			OccurredAt:  time.Now().UTC(),
		})
	}
	writeJSON(rw, http.StatusOK, map[string]any{"messageId": msgID, "isRedacted": true})
}
