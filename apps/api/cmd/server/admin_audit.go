package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"reflect"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
)

var sensitiveAuditKeys = map[string]bool{
	"password":       true,
	"newpassword":    true,
	"temppassword":   true,
	"token":          true,
	"accesstoken":    true,
	"refreshtoken":   true,
	"idtoken":        true,
	"secret":         true,
	"clientsecret":   true,
	"authorization":  true,
	"cookie":         true,
	"credential":     true,
	"credentials":    true,
	"apikey":         true,
	"privatekey":     true,
}

func redactAuditValue(v any) any {
	switch typed := v.(type) {
	case map[string]any:
		return redactAuditMap(typed)
	case []any:
		out := make([]any, 0, len(typed))
		for _, item := range typed {
			out = append(out, redactAuditValue(item))
		}
		return out
	default:
		return v
	}
}

func redactAuditMap(m map[string]any) map[string]any {
	if m == nil {
		return nil
	}
	out := make(map[string]any, len(m))
	for k, v := range m {
		norm := strings.ToLower(strings.ReplaceAll(strings.TrimSpace(k), "_", ""))
		if sensitiveAuditKeys[norm] {
			out[k] = "[REDACTED]"
			continue
		}
		out[k] = redactAuditValue(v)
	}
	return out
}

func computeChangedFields(prev, next map[string]any) []string {
	keysMap := map[string]bool{}
	for k := range prev {
		keysMap[k] = true
	}
	for k := range next {
		keysMap[k] = true
	}
	changed := make([]string, 0, len(keysMap))
	for k := range keysMap {
		pv, pOK := prev[k]
		nv, nOK := next[k]
		if pOK != nOK || !reflect.DeepEqual(pv, nv) {
			changed = append(changed, k)
		}
	}
	sort.Strings(changed)
	return changed
}

func (w *workflow) recordAdminAudit(
	ctx context.Context,
	r *http.Request,
	actor *identity,
	action, resourceType, resourceID, municipalityCode, result, reason string,
	prev, next map[string]any,
) {
	if w == nil || w.db == nil {
		return
	}
	actorSub := "system"
	actorName := "System"
	actorRole := "admin"
	if actor != nil {
		if strings.TrimSpace(actor.Subject) != "" {
			actorSub = actor.Subject
		}
		if strings.TrimSpace(actor.Name) != "" {
			actorName = actor.Name
		} else if strings.TrimSpace(actor.Email) != "" {
			actorName = actor.Email
		} else if strings.TrimSpace(actor.PreferredUsername) != "" {
			actorName = actor.PreferredUsername
		}
		actorRole = resolvePrimaryStaffRole(actor.RealmAccess.Roles)
	}
	if result != "success" && result != "failure" && result != "partial" {
		result = "success"
	}
	reqID := ""
	if r != nil {
		reqID = strings.TrimSpace(r.Header.Get("X-Request-Id"))
	}
	if reqID == "" {
		reqID = uuid.NewString()
	}

	safePrev := redactAuditMap(prev)
	safeNext := redactAuditMap(next)
	changed := computeChangedFields(safePrev, safeNext)
	if changed == nil {
		changed = []string{}
	}

	var prevJSON, nextJSON *string
	if safePrev != nil {
		if b, err := json.Marshal(safePrev); err == nil {
			s := string(b)
			prevJSON = &s
		}
	}
	if safeNext != nil {
		if b, err := json.Marshal(safeNext); err == nil {
			s := string(b)
			nextJSON = &s
		}
	}

	_, _ = w.db.Exec(ctx, `
		INSERT INTO administrative_audit_logs (
			actor_subject, actor_name, actor_role, action, resource_type, resource_id,
			municipality_code, result, reason, request_id, previous_state, new_state, changed_fields
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13)`,
		actorSub, actorName, actorRole, action, resourceType, resourceID,
		strings.TrimSpace(municipalityCode), result, strings.TrimSpace(reason), reqID,
		prevJSON, nextJSON, changed,
	)
}

func (w *workflow) adminListAuditLogsHandler(rw http.ResponseWriter, r *http.Request) {
	if w.db == nil {
		http.Error(rw, "database unavailable", http.StatusServiceUnavailable)
		return
	}
	q := r.URL.Query()
	page := 1
	if p, err := strconv.Atoi(q.Get("page")); err == nil && p > 0 {
		page = p
	}
	pageSize := 25
	if ps, err := strconv.Atoi(q.Get("pageSize")); err == nil && ps >= 1 && ps <= 100 {
		pageSize = ps
	}

	conds := []string{"1=1"}
	args := []any{}
	addArg := func(val any) string {
		args = append(args, val)
		return fmt.Sprintf("$%d", len(args))
	}

	if from := strings.TrimSpace(q.Get("from")); from != "" {
		if t, err := time.Parse("2006-01-02", from); err == nil {
			conds = append(conds, "created_at >= "+addArg(t))
		} else if t, err := time.Parse(time.RFC3339, from); err == nil {
			conds = append(conds, "created_at >= "+addArg(t))
		}
	}
	if to := strings.TrimSpace(q.Get("to")); to != "" {
		if t, err := time.Parse("2006-01-02", to); err == nil {
			conds = append(conds, "created_at < "+addArg(t.Add(24*time.Hour)))
		} else if t, err := time.Parse(time.RFC3339, to); err == nil {
			conds = append(conds, "created_at <= "+addArg(t))
		}
	}
	if actor := strings.TrimSpace(q.Get("actor")); actor != "" {
		p := addArg("%" + actor + "%")
		conds = append(conds, "(actor_subject ILIKE "+p+" OR actor_name ILIKE "+p+")")
	}
	if role := strings.TrimSpace(q.Get("role")); role != "" {
		conds = append(conds, "actor_role = "+addArg(role))
	}
	if action := strings.TrimSpace(q.Get("action")); action != "" {
		conds = append(conds, "action = "+addArg(action))
	}
	if resType := strings.TrimSpace(q.Get("resourceType")); resType != "" {
		conds = append(conds, "resource_type = "+addArg(resType))
	}
	if resID := strings.TrimSpace(q.Get("resourceId")); resID != "" {
		conds = append(conds, "resource_id ILIKE "+addArg("%"+resID+"%"))
	}
	if mun := strings.TrimSpace(q.Get("municipality")); mun != "" {
		conds = append(conds, "municipality_code = "+addArg(mun))
	}
	if res := strings.TrimSpace(q.Get("result")); res != "" {
		conds = append(conds, "result = "+addArg(res))
	}
	if search := strings.TrimSpace(q.Get("q")); search != "" {
		p := addArg("%" + search + "%")
		conds = append(conds, "(actor_name ILIKE "+p+" OR action ILIKE "+p+" OR resource_type ILIKE "+p+" OR resource_id ILIKE "+p+" OR reason ILIKE "+p+" OR request_id ILIKE "+p+")")
	}

	whereClause := strings.Join(conds, " AND ")
	var total int
	if err := w.db.QueryRow(r.Context(), "SELECT COUNT(*)::int FROM administrative_audit_logs WHERE "+whereClause, args...).Scan(&total); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	offset := (page - 1) * pageSize
	limitPH := addArg(pageSize)
	offsetPH := addArg(offset)
	rows, err := w.db.Query(r.Context(), `
		SELECT id::text, actor_subject, actor_name, actor_role, action, resource_type, resource_id,
		       municipality_code, result, reason, request_id, previous_state, new_state, changed_fields, created_at
		FROM administrative_audit_logs
		WHERE `+whereClause+`
		ORDER BY created_at DESC
		LIMIT `+limitPH+` OFFSET `+offsetPH, args...)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	items := make([]map[string]any, 0)
	for rows.Next() {
		var id, actorSub, actorName, actorRole, action, resType, resID, munCode, result, reason, reqID string
		var prevBytes, nextBytes []byte
		var changed []string
		var createdAt time.Time
		if rows.Scan(&id, &actorSub, &actorName, &actorRole, &action, &resType, &resID,
			&munCode, &result, &reason, &reqID, &prevBytes, &nextBytes, &changed, &createdAt) != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		var prevObj, nextObj map[string]any
		if len(prevBytes) > 0 {
			_ = json.Unmarshal(prevBytes, &prevObj)
		}
		if len(nextBytes) > 0 {
			_ = json.Unmarshal(nextBytes, &nextObj)
		}
		if changed == nil {
			changed = []string{}
		}
		items = append(items, map[string]any{
			"id":               id,
			"actorSubject":     actorSub,
			"actorName":        actorName,
			"actorRole":        actorRole,
			"action":           action,
			"resourceType":     resType,
			"resourceId":       resID,
			"municipalityCode": munCode,
			"result":           result,
			"reason":           reason,
			"requestId":        reqID,
			"previousState":    prevObj,
			"newState":         nextObj,
			"changedFields":    changed,
			"createdAt":        createdAt,
		})
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"items":    items,
		"total":    total,
		"page":     page,
		"pageSize": pageSize,
	})
}
