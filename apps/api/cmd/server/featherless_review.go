package main

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// featherlessReviewHandler produces an operator-requested, separate advisory result.
func (w *workflow) featherlessReviewHandler(rw http.ResponseWriter, r *http.Request) {
	id := r.PathValue("complaintId")
	if _, _, ok := w.relatedOperator(rw, r, id); !ok {
		return
	}
	var input struct {
		EvidenceID string `json:"evidenceId"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 4096))
	dec.DisallowUnknownFields()
	if dec.Decode(&input) != nil {
		http.Error(rw, "invalid image selection", 400)
		return
	}
	if _, err := uuid.Parse(input.EvidenceID); err != nil {
		http.Error(rw, "invalid image selection", 400)
		return
	}
	if w.photos == nil || w.featherless == nil || w.featherless.apiKey == "" || w.featherless.model == "" {
		http.Error(rw, "independent review unavailable", 503)
		return
	}
	var description, complaintType, key, mime string
	var version int
	var public bool
	err := w.db.QueryRow(r.Context(), `SELECT COALESCE(effective_description,''), effective_context_version, complaint_type, isPublic FROM laksaComplaints WHERE id=$1`, id).Scan(&description, &version, &complaintType, &public)
	if err != nil {
		http.Error(rw, "complaint unavailable", 503)
		return
	}
	if !public || complaintType == "oversight" {
		http.Error(rw, "external review unavailable for this complaint", 403)
		return
	}
	err = w.db.QueryRow(r.Context(), `SELECT object_key,mime_type FROM complaint_evidence WHERE id=$1 AND complaint_id=$2 AND (is_original OR (source_type='rfi_response' AND is_accepted))`, input.EvidenceID, id).Scan(&key, &mime)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "image unavailable", 503)
		return
	}
	if mime != "image/jpeg" && mime != "image/png" && mime != "image/webp" {
		http.Error(rw, "unsupported image", 400)
		return
	}
	categories, agencies, err := w.catalog(r.Context())
	if err != nil || len(categories) == 0 || len(agencies) == 0 {
		http.Error(rw, "catalog unavailable", 503)
		return
	}
	photo, err := w.photos.get(r.Context(), key)
	if err != nil || len(photo) == 0 {
		http.Error(rw, "image unavailable", 502)
		return
	}
	result, err := w.featherless.predict(r.Context(), description, photo, mime, inferenceResponse{}, categories, agencies)
	if err != nil {
		http.Error(rw, "independent review unavailable", 502)
		return
	}
	var stillValid bool
	err = w.db.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM laksaComplaints c JOIN complaint_evidence e ON e.complaint_id=c.id WHERE c.id=$1 AND c.effective_context_version=$2 AND c.isPublic AND c.complaint_type <> 'oversight' AND e.id=$3 AND (e.is_original OR (e.source_type='rfi_response' AND e.is_accepted)))`, id, version, input.EvidenceID).Scan(&stillValid)
	if err != nil || !stillValid {
		http.Error(rw, "complaint or image changed; retry review", 409)
		return
	}
	rw.Header().Set("Cache-Control", "private, no-store")
	writeJSON(rw, http.StatusOK, map[string]any{"category": result.Category, "agency": result.Agency, "confidence": result.Confidence, "reason": result.Reason, "modelVersion": w.featherless.model, "contextVersion": version, "advisoryOnly": true})
}
