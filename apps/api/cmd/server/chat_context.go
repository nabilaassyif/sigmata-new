package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Callers take the municipality case-memory lock before changing links or references.
func lockCaseMemory(ctx context.Context, tx pgx.Tx, municipality string) error {
	_, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('case-memory:' || $1::text,0))`, municipality)
	return err
}

// Only identifiers, not message bodies, are snapshotted.
func updateReviewedChatContext(ctx context.Context, tx pgx.Tx, complaintID, actor, messageID string, add bool) (int, bool, error) {
	var version int
	var stage, raw, digest string
	err := tx.QueryRow(ctx, `SELECT c.effective_context_version,c.workflow_stage,array_to_json(v.reviewed_chat_ids)::text,v.context_sha256 FROM laksaComplaints c JOIN complaint_context_versions v ON v.complaint_id=c.id AND v.version=c.effective_context_version WHERE c.id=$1 FOR UPDATE OF c`, complaintID).Scan(&version, &stage, &raw, &digest)
	if err != nil {
		return 0, false, err
	}
	var ids []string
	if err = json.Unmarshal([]byte(raw), &ids); err != nil {
		return 0, false, err
	}
	found := false
	for _, id := range ids {
		if id == messageID {
			found = true
		}
	}
	if found == add {
		return version, false, nil
	}
	if add {
		if stage == stageClosed || stage == stageRejected {
			return 0, false, errors.New("complaint is closed")
		}
		var valid bool
		if err = tx.QueryRow(ctx, `WITH RECURSIVE connected(id) AS (SELECT $2::uuid UNION SELECT CASE WHEN l.complaint_low=x.id THEN l.complaint_high ELSE l.complaint_low END FROM connected x JOIN complaint_related_links l ON (l.complaint_low=x.id OR l.complaint_high=x.id) JOIN laksaComplaints base ON base.id=$2 WHERE l.municipality_id=base.municipalityId) SELECT EXISTS(SELECT 1 FROM complaint_messages WHERE id=$1 AND complaint_id IN (SELECT id FROM connected) AND sender_role='citizen' AND visibility='public_participants' AND message_type IN ('text','attachment') AND is_redacted=false AND length(btrim(body)) BETWEEN 1 AND 4000)`, messageID, complaintID).Scan(&valid); err != nil {
			return 0, false, err
		}
		if !valid {
			return 0, false, errors.New("message is not eligible")
		}
		if len(ids) >= 20 {
			return 0, false, errors.New("chat context limit reached")
		}
		ids = append(ids, messageID)
	} else {
		filtered := make([]string, 0, len(ids))
		for _, id := range ids {
			if id != messageID {
				filtered = append(filtered, id)
			}
		}
		ids = filtered
	}
	data, err := json.Marshal(ids)
	if err != nil {
		return 0, false, err
	}
	newDigest := sha256Hex([]byte(digest + ":" + string(data)))
	_, err = tx.Exec(ctx, `INSERT INTO complaint_context_versions (complaint_id,version,source_event,source_ref_id,effective_title,effective_description,effective_district,effective_city,effective_latitude,effective_longitude,effective_incident_location,accepted_amendments_json,accepted_evidence_ids,context_sha256,created_by,reviewed_chat_ids)
		SELECT complaint_id,$2,'reviewed_chat',$3,effective_title,effective_description,effective_district,effective_city,effective_latitude,effective_longitude,effective_incident_location,accepted_amendments_json,accepted_evidence_ids,$4,$5,ARRAY(SELECT jsonb_array_elements_text($6::jsonb)::uuid)
		FROM complaint_context_versions WHERE complaint_id=$1 AND version=$7`, complaintID, version+1, messageID, newDigest, actor, string(data), version)
	if err != nil {
		return 0, false, err
	}
	if _, err = tx.Exec(ctx, `UPDATE laksaComplaints SET effective_context_version=$2,updatedAt=now() WHERE id=$1`, complaintID, version+1); err != nil {
		return 0, false, err
	}
	if _, err = tx.Exec(ctx, `UPDATE complaint_predictions SET is_stale=true,stale_marked_at=now() WHERE complaint_id=$1 AND context_version<$2 AND is_stale=false`, complaintID, version+1); err != nil {
		return 0, false, err
	}
	if _, err = tx.Exec(ctx, `UPDATE complaint_inference_jobs SET status='stale',updated_at=now() WHERE complaint_id=$1 AND context_version<$2 AND status IN ('queued','retrying','running')`, complaintID, version+1); err != nil {
		return 0, false, err
	}
	return version + 1, true, nil
}

func (w *workflow) reviewChatContextHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	viewer, municipality, ok := w.relatedOperator(rw, r, complaintID)
	if !ok {
		return
	}
	var input struct {
		MessageID string `json:"messageId"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 4096))
	dec.DisallowUnknownFields()
	if dec.Decode(&input) != nil {
		http.Error(rw, "invalid payload", 400)
		return
	}
	parsed, err := uuid.Parse(strings.TrimSpace(input.MessageID))
	if err != nil {
		http.Error(rw, "invalid messageId", 400)
		return
	}
	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	defer tx.Rollback(r.Context())
	if err = lockCaseMemory(r.Context(), tx, municipality); err != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	add := r.Method == http.MethodPost
	version, changed, err := updateReviewedChatContext(r.Context(), tx, complaintID, viewer.Identity.Subject, parsed.String(), add)
	if err != nil {
		http.Error(rw, "message cannot be added to this context", 409)
		return
	}
	if changed {
		if err = recordAuditEvent(r.Context(), tx, complaintID, "message", &input.MessageID, "reviewed_chat_context_changed", viewer.Identity.Subject, viewer.StaffScope.PrimaryRole, &municipality, nil, map[string]any{"messageId": input.MessageID, "included": add, "contextVersion": version}, nil); err != nil {
			http.Error(rw, "service unavailable", 503)
			return
		}
	}
	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	writeJSON(rw, 200, map[string]any{"contextVersion": version, "included": add, "changed": changed})
}
