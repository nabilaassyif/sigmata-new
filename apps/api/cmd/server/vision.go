package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// imageDescriptionHandler is operator-requested and advisory; it does not update GRACE or routing.
func (w *workflow) imageDescriptionHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	_, _, ok := w.relatedOperator(rw, r, complaintID)
	if !ok {
		return
	}
	var input struct {
		EvidenceID   string `json:"evidenceId"`
		AttachmentID string `json:"attachmentId"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 4096))
	dec.DisallowUnknownFields()
	if dec.Decode(&input) != nil || (input.EvidenceID == "") == (input.AttachmentID == "") {
		http.Error(rw, "invalid image selection", 400)
		return
	}
	id := input.EvidenceID
	if id == "" {
		id = input.AttachmentID
	}
	if _, err := uuid.Parse(id); err != nil {
		http.Error(rw, "invalid image selection", 400)
		return
	}
	if w.photos == nil {
		http.Error(rw, "storage unavailable", 503)
		return
	}
	var key, mime string
	var err error
	if input.EvidenceID != "" {
		err = w.db.QueryRow(r.Context(), `SELECT object_key,mime_type FROM complaint_evidence WHERE id=$1 AND complaint_id=$2 AND (is_original OR is_accepted)`, id, complaintID).Scan(&key, &mime)
	} else {
		err = w.db.QueryRow(r.Context(), `SELECT a.object_key,a.mime_type FROM complaint_message_attachments a JOIN complaint_messages m ON m.id=a.message_id WHERE a.id=$1 AND a.complaint_id=$2 AND a.visibility='public_participants' AND m.visibility='public_participants' AND m.is_redacted=false`, id, complaintID).Scan(&key, &mime)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	if mime != "image/jpeg" && mime != "image/png" && mime != "image/webp" {
		http.Error(rw, "unsupported image", 400)
		return
	}
	url := strings.TrimRight(os.Getenv("VISION_URL"), "/")
	if url == "" {
		http.Error(rw, "image description is not configured", 503)
		return
	}
	data, err := w.photos.get(r.Context(), key)
	if err != nil {
		http.Error(rw, "image unavailable", 502)
		return
	}
	if len(data) == 0 || len(data) > 8*1024*1024 {
		http.Error(rw, "invalid image size", 400)
		return
	}
	req, err := http.NewRequestWithContext(r.Context(), http.MethodPost, url+"/v1/image-description", bytes.NewReader(data))
	if err != nil {
		http.Error(rw, "image description unavailable", 503)
		return
	}
	req.Header.Set("Content-Type", mime)
	client := http.Client{Timeout: 60 * time.Second, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := client.Do(req)
	if err != nil {
		http.Error(rw, "image description unavailable", 502)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		http.Error(rw, "image description unavailable", 502)
		return
	}
	var result struct {
		Caption      string `json:"caption"`
		Precision    string `json:"precision"`
		AdvisoryOnly bool   `json:"advisoryOnly"`
	}
	if json.NewDecoder(io.LimitReader(resp.Body, 16384)).Decode(&result) != nil || strings.TrimSpace(result.Caption) == "" || !result.AdvisoryOnly {
		http.Error(rw, "invalid image description", 502)
		return
	}
	if input.AttachmentID != "" {
		var allowed bool
		if err = w.db.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM complaint_message_attachments a JOIN complaint_messages m ON m.id=a.message_id WHERE a.id=$1 AND a.complaint_id=$2 AND a.visibility='public_participants' AND m.visibility='public_participants' AND NOT m.is_redacted)`, id, complaintID).Scan(&allowed); err != nil || !allowed {
			http.Error(rw, "image no longer available", http.StatusGone)
			return
		}
	}
	rw.Header().Set("Cache-Control", "private, no-store")
	writeJSON(rw, http.StatusOK, map[string]any{"caption": result.Caption, "precision": result.Precision, "advisoryOnly": true})
}
