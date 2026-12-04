package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"io"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/minio/minio-go/v7"
)

type draftPatchInput struct {
	Version         *int     `json:"version"`
	Title           *string  `json:"title"`
	Description     *string  `json:"description"`
	CitizenCategory *string  `json:"citizenCategory"`
	District        *string  `json:"district"`
	City            *string  `json:"city"`
	Latitude        *float64 `json:"latitude"`
	Longitude       *float64 `json:"longitude"`
	ClearCoords     bool     `json:"clearCoords"`
	IsPublic        *bool    `json:"isPublic"`
	ComplaintType   *string  `json:"complaintType"`
	MunicipalityID  *string  `json:"municipalityId"`
}

func validateUploadedImage(data []byte, allowPDF bool) (string, error) {
	if len(data) == 0 || len(data) > maxPhotoBytes {
		return "", errors.New("attachment size must be between 1 byte and 5 MiB")
	}
	mime := http.DetectContentType(data)
	if allowPDF && bytes.HasPrefix(data, []byte("%PDF-")) {
		return "application/pdf", nil
	}
	if mime != "image/jpeg" && mime != "image/png" {
		if allowPDF {
			return "", errors.New("file must be JPEG, PNG, or PDF")
		}
		return "", errors.New("photo must be JPEG or PNG")
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width < 1 || cfg.Height < 1 || int64(cfg.Width)*int64(cfg.Height) > 20000000 || (format != "jpeg" && format != "png") {
		return "", errors.New("invalid image content")
	}
	return mime, nil
}

func (w *workflow) loadDraftAttachments(ctx context.Context, draftID string) ([]draftAttachmentDTO, error) {
	rows, err := w.db.Query(ctx, `
		SELECT id::text, draft_id::text, file_name, mime_type, size_bytes, sha256_hex, created_at
		FROM complaint_draft_attachments
		WHERE draft_id = $1
		ORDER BY created_at ASC`, draftID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []draftAttachmentDTO{}
	for rows.Next() {
		var a draftAttachmentDTO
		if err := rows.Scan(&a.AttachmentID, &a.DraftID, &a.FileName, &a.MimeType, &a.SizeBytes, &a.SHA256Hex, &a.CreatedAt); err != nil {
			return nil, err
		}
		list = append(list, a)
	}
	return list, rows.Err()
}

func (w *workflow) loadDraftByID(ctx context.Context, draftID, ownerSubject string) (*draftDTO, error) {
	var d draftDTO
	err := w.db.QueryRow(ctx, `
		SELECT id::text, citizen_subject, municipality_id::text, title, description,
		       citizen_category, district, city, latitude, longitude, is_public,
		       complaint_type, version, status, submitted_complaint_id::text, created_at, updated_at
		FROM complaint_drafts
		WHERE id = $1 AND citizen_subject = $2 AND status <> 'deleted'`, draftID, ownerSubject).Scan(
		&d.DraftID, &d.CitizenSubject, &d.MunicipalityID, &d.Title, &d.Description,
		&d.CitizenCategory, &d.District, &d.City, &d.Latitude, &d.Longitude, &d.IsPublic,
		&d.ComplaintType, &d.Version, &d.Status, &d.SubmittedComplaintID, &d.CreatedAt, &d.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	atts, err := w.loadDraftAttachments(ctx, d.DraftID)
	if err != nil {
		return nil, err
	}
	d.Attachments = atts
	return &d, nil
}

func (w *workflow) resolveCitizenMunicipalityID(ctx context.Context, requested *string, citizenSubject string) string {
	if requested != nil {
		if _, err := uuid.Parse(*requested); err == nil {
			return *requested
		}
		if mapped, ok := municipalityCodeToUUID(*requested); ok {
			return mapped
		}
	}
	var munCode string
	if err := w.db.QueryRow(ctx, `SELECT municipality_code FROM citizen_profiles WHERE identity_subject=$1`, citizenSubject).Scan(&munCode); err == nil {
		if mapped, ok := municipalityCodeToUUID(munCode); ok {
			return mapped
		}
	}
	return w.municipalityId
}

func (w *workflow) createDraftHandler(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id.AuthorizedParty != "citizenWeb" {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	var input draftPatchInput
	if r.Body != nil && r.ContentLength != 0 {
		dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 32768))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&input); err != nil && !errors.Is(err, io.EOF) {
			http.Error(rw, "invalid draft payload", http.StatusBadRequest)
			return
		}
	}
	if err := validateCoordinates(input.Latitude, input.Longitude); err != nil {
		http.Error(rw, err.Error(), http.StatusBadRequest)
		return
	}

	title := ""
	if input.Title != nil {
		title = strings.TrimSpace(*input.Title)
	}
	desc := ""
	if input.Description != nil {
		desc = strings.TrimSpace(*input.Description)
	}
	if len([]rune(title)) > 300 || len([]rune(desc)) > 10000 {
		http.Error(rw, "title or description exceeds maximum length", http.StatusBadRequest)
		return
	}
	district, city := "", ""
	if input.District != nil {
		district = strings.TrimSpace(*input.District)
	}
	if input.City != nil {
		city = strings.TrimSpace(*input.City)
	}
	isPublic := true
	if input.IsPublic != nil {
		isPublic = *input.IsPublic
	}
	cType := "non_oversight"
	if input.ComplaintType != nil && *input.ComplaintType == "oversight" {
		cType = "oversight"
		isPublic = false
	}
	munID := w.resolveCitizenMunicipalityID(r.Context(), input.MunicipalityID, id.Subject)

	var draftID string
	err := w.db.QueryRow(r.Context(), `
		INSERT INTO complaint_drafts (
			citizen_subject, municipality_id, title, description, citizen_category,
			district, city, latitude, longitude, incident_location, is_public, complaint_type
		) VALUES (
			$1, $2, $3, $4, $5, $6, $7, $8, $9,
			CASE WHEN $8::double precision IS NOT NULL AND $9::double precision IS NOT NULL
			     THEN ST_SetSRID(ST_MakePoint($9::double precision, $8::double precision), 4326)::geography
			     ELSE NULL END,
			$10, $11
		) RETURNING id::text`,
		id.Subject, munID, title, desc, input.CitizenCategory,
		district, city, input.Latitude, input.Longitude, isPublic, cType,
	).Scan(&draftID)
	if err != nil {
		http.Error(rw, "failed to create draft", http.StatusServiceUnavailable)
		return
	}
	draft, err := w.loadDraftByID(r.Context(), draftID, id.Subject)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	writeJSON(rw, http.StatusCreated, draft)
}

func (w *workflow) listDraftsHandler(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id.AuthorizedParty != "citizenWeb" {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	rows, err := w.db.Query(r.Context(), `
		SELECT id::text, citizen_subject, municipality_id::text, title, description,
		       citizen_category, district, city, latitude, longitude, is_public,
		       complaint_type, version, status, submitted_complaint_id::text, created_at, updated_at
		FROM complaint_drafts
		WHERE citizen_subject = $1 AND status = 'draft'
		ORDER BY updated_at DESC
		LIMIT 50`, id.Subject)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()
	drafts := []draftDTO{}
	for rows.Next() {
		var d draftDTO
		if err := rows.Scan(
			&d.DraftID, &d.CitizenSubject, &d.MunicipalityID, &d.Title, &d.Description,
			&d.CitizenCategory, &d.District, &d.City, &d.Latitude, &d.Longitude, &d.IsPublic,
			&d.ComplaintType, &d.Version, &d.Status, &d.SubmittedComplaintID, &d.CreatedAt, &d.UpdatedAt,
		); err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		atts, _ := w.loadDraftAttachments(r.Context(), d.DraftID)
		if atts == nil {
			atts = []draftAttachmentDTO{}
		}
		d.Attachments = atts
		drafts = append(drafts, d)
	}
	writeJSON(rw, http.StatusOK, map[string]any{"drafts": drafts})
}

func (w *workflow) getDraftHandler(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id.AuthorizedParty != "citizenWeb" {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	draftID := r.PathValue("draftId")
	if _, err := uuid.Parse(draftID); err != nil {
		http.NotFound(rw, r)
		return
	}
	draft, err := w.loadDraftByID(r.Context(), draftID, id.Subject)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	writeJSON(rw, http.StatusOK, draft)
}

func (w *workflow) patchDraftHandler(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id.AuthorizedParty != "citizenWeb" {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	draftID := r.PathValue("draftId")
	if _, err := uuid.Parse(draftID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var input draftPatchInput
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 65536))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&input); err != nil {
		http.Error(rw, "invalid draft update", http.StatusBadRequest)
		return
	}
	var extra any
	if dec.Decode(&extra) != io.EOF {
		http.Error(rw, "invalid draft update", http.StatusBadRequest)
		return
	}
	if !input.ClearCoords {
		if err := validateCoordinates(input.Latitude, input.Longitude); err != nil {
			http.Error(rw, err.Error(), http.StatusBadRequest)
			return
		}
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var cur draftDTO
	err = tx.QueryRow(r.Context(), `
		SELECT id::text, citizen_subject, municipality_id::text, title, description,
		       citizen_category, district, city, latitude, longitude, is_public,
		       complaint_type, version, status, submitted_complaint_id::text, created_at, updated_at
		FROM complaint_drafts
		WHERE id = $1 AND status <> 'deleted'
		FOR UPDATE`, draftID).Scan(
		&cur.DraftID, &cur.CitizenSubject, &cur.MunicipalityID, &cur.Title, &cur.Description,
		&cur.CitizenCategory, &cur.District, &cur.City, &cur.Latitude, &cur.Longitude, &cur.IsPublic,
		&cur.ComplaintType, &cur.Version, &cur.Status, &cur.SubmittedComplaintID, &cur.CreatedAt, &cur.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if cur.CitizenSubject != id.Subject {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if cur.Status != "draft" {
		http.Error(rw, "submitted drafts cannot be edited", http.StatusConflict)
		return
	}
	if input.Version != nil && *input.Version != cur.Version {
		writeJSON(rw, http.StatusConflict, map[string]any{
			"error":          "concurrent draft modification detected",
			"currentVersion": cur.Version,
		})
		return
	}

	if input.Title != nil {
		cur.Title = strings.TrimSpace(*input.Title)
	}
	if input.Description != nil {
		cur.Description = strings.TrimSpace(*input.Description)
	}
	if len([]rune(cur.Title)) > 300 || len([]rune(cur.Description)) > 10000 {
		http.Error(rw, "title or description exceeds maximum length", http.StatusBadRequest)
		return
	}
	if input.CitizenCategory != nil {
		cat := strings.TrimSpace(*input.CitizenCategory)
		if cat == "" {
			cur.CitizenCategory = nil
		} else {
			cur.CitizenCategory = &cat
		}
	}
	if input.District != nil {
		cur.District = strings.TrimSpace(*input.District)
	}
	if input.City != nil {
		cur.City = strings.TrimSpace(*input.City)
	}
	if input.ClearCoords {
		cur.Latitude = nil
		cur.Longitude = nil
	} else if input.Latitude != nil && input.Longitude != nil {
		cur.Latitude = input.Latitude
		cur.Longitude = input.Longitude
	}
	if input.ComplaintType != nil {
		if *input.ComplaintType != "non_oversight" && *input.ComplaintType != "oversight" {
			http.Error(rw, "invalid complaintType", http.StatusBadRequest)
			return
		}
		cur.ComplaintType = *input.ComplaintType
	}
	if input.IsPublic != nil {
		cur.IsPublic = *input.IsPublic
	}
	if cur.ComplaintType == "oversight" {
		cur.IsPublic = false
	}

	nextVersion := cur.Version + 1
	_, err = tx.Exec(r.Context(), `
		UPDATE complaint_drafts
		SET title=$2, description=$3, citizen_category=$4, district=$5, city=$6,
		    latitude=$7, longitude=$8,
		    incident_location = CASE WHEN $7::double precision IS NOT NULL AND $8::double precision IS NOT NULL
		                             THEN ST_SetSRID(ST_MakePoint($8::double precision, $7::double precision), 4326)::geography
		                             ELSE NULL END,
		    is_public=$9, complaint_type=$10, version=$11, updated_at=now()
		WHERE id=$1`,
		draftID, cur.Title, cur.Description, cur.CitizenCategory, cur.District, cur.City,
		cur.Latitude, cur.Longitude, cur.IsPublic, cur.ComplaintType, nextVersion,
	)
	if err != nil {
		http.Error(rw, "failed to update draft", http.StatusServiceUnavailable)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "failed to update draft", http.StatusServiceUnavailable)
		return
	}
	updated, err := w.loadDraftByID(r.Context(), draftID, id.Subject)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	writeJSON(rw, http.StatusOK, updated)
}

func (w *workflow) deleteDraftHandler(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id.AuthorizedParty != "citizenWeb" {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	draftID := r.PathValue("draftId")
	if _, err := uuid.Parse(draftID); err != nil {
		http.NotFound(rw, r)
		return
	}
	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var owner, status string
	err = tx.QueryRow(r.Context(), `SELECT citizen_subject, status FROM complaint_drafts WHERE id=$1 FOR UPDATE`, draftID).Scan(&owner, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if owner != id.Subject {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if status == "submitted" {
		http.Error(rw, "submitted drafts cannot be deleted", http.StatusConflict)
		return
	}
	rows, _ := tx.Query(r.Context(), `SELECT object_key FROM complaint_draft_attachments WHERE draft_id=$1`, draftID)
	var keys []string
	if rows != nil {
		for rows.Next() {
			var k string
			if rows.Scan(&k) == nil {
				keys = append(keys, k)
			}
		}
		rows.Close()
	}
	if _, err = tx.Exec(r.Context(), `UPDATE complaint_drafts SET status='deleted', updated_at=now() WHERE id=$1`, draftID); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if _, err = tx.Exec(r.Context(), `DELETE FROM complaint_draft_attachments WHERE draft_id=$1`, draftID); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if w.photos != nil {
		for _, k := range keys {
			_ = w.photos.remove(r.Context(), k)
		}
	}
	writeJSON(rw, http.StatusOK, map[string]any{"draftId": draftID, "deleted": true})
}

func (w *workflow) uploadDraftAttachmentHandler(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id.AuthorizedParty != "citizenWeb" {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if w.photos == nil {
		http.Error(rw, "attachment storage unavailable", http.StatusServiceUnavailable)
		return
	}
	draftID := r.PathValue("draftId")
	if _, err := uuid.Parse(draftID); err != nil {
		http.NotFound(rw, r)
		return
	}

	var owner, status string
	err := w.db.QueryRow(r.Context(), `SELECT citizen_subject, status FROM complaint_drafts WHERE id=$1`, draftID).Scan(&owner, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if owner != id.Subject {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if status != "draft" {
		http.Error(rw, "draft already submitted", http.StatusConflict)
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
		http.Error(rw, "failed to read attachment", http.StatusBadRequest)
		return
	}
	mime, err := validateUploadedImage(data, false)
	if err != nil {
		http.Error(rw, err.Error(), http.StatusBadRequest)
		return
	}

	attID := uuid.NewString()
	objKey := "drafts/" + draftID + "/" + attID
	fileName := filepath.Base(strings.TrimSpace(header.Filename))
	if fileName == "" || fileName == "." {
		fileName = "lampiran.jpg"
	}
	digest := sha256Hex(data)

	if err := w.photos.put(r.Context(), objKey, data, mime); err != nil {
		http.Error(rw, "attachment storage unavailable", http.StatusBadGateway)
		return
	}

	var att draftAttachmentDTO
	err = w.db.QueryRow(r.Context(), `
		INSERT INTO complaint_draft_attachments (id, draft_id, object_key, file_name, mime_type, size_bytes, sha256_hex)
		VALUES ($1,$2,$3,$4,$5,$6,$7)
		RETURNING id::text, draft_id::text, file_name, mime_type, size_bytes, sha256_hex, created_at`,
		attID, draftID, objKey, fileName, mime, int64(len(data)), digest,
	).Scan(&att.AttachmentID, &att.DraftID, &att.FileName, &att.MimeType, &att.SizeBytes, &att.SHA256Hex, &att.CreatedAt)
	if err != nil {
		_ = w.photos.remove(r.Context(), objKey)
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	_, _ = w.db.Exec(r.Context(), `UPDATE complaint_drafts SET updated_at=now(), version=version+1 WHERE id=$1 AND status='draft'`, draftID)
	writeJSON(rw, http.StatusCreated, att)
}

func (w *workflow) getDraftAttachmentHandler(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id.AuthorizedParty != "citizenWeb" {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if w.photos == nil {
		http.Error(rw, "storage unavailable", http.StatusServiceUnavailable)
		return
	}
	draftID := r.PathValue("draftId")
	attID := r.PathValue("attachmentId")
	if _, err := uuid.Parse(draftID); err != nil {
		http.NotFound(rw, r)
		return
	}
	if _, err := uuid.Parse(attID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var owner, objKey, mime string
	err := w.db.QueryRow(r.Context(), `
		SELECT d.citizen_subject, a.object_key, a.mime_type
		FROM complaint_draft_attachments a
		JOIN complaint_drafts d ON d.id = a.draft_id
		WHERE a.id = $1 AND a.draft_id = $2`, attID, draftID).Scan(&owner, &objKey, &mime)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if owner != id.Subject {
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

func (w *workflow) deleteDraftAttachmentHandler(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id.AuthorizedParty != "citizenWeb" {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	draftID := r.PathValue("draftId")
	attID := r.PathValue("attachmentId")
	if _, err := uuid.Parse(draftID); err != nil {
		http.NotFound(rw, r)
		return
	}
	if _, err := uuid.Parse(attID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var owner, status, objKey string
	err := w.db.QueryRow(r.Context(), `
		SELECT d.citizen_subject, d.status, a.object_key
		FROM complaint_draft_attachments a
		JOIN complaint_drafts d ON d.id = a.draft_id
		WHERE a.id = $1 AND a.draft_id = $2`, attID, draftID).Scan(&owner, &status, &objKey)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if owner != id.Subject {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if status != "draft" {
		http.Error(rw, "submitted draft attachments cannot be deleted", http.StatusConflict)
		return
	}
	if _, err = w.db.Exec(r.Context(), `DELETE FROM complaint_draft_attachments WHERE id=$1`, attID); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if w.photos != nil {
		_ = w.photos.remove(r.Context(), objKey)
	}
	_, _ = w.db.Exec(r.Context(), `UPDATE complaint_drafts SET updated_at=now(), version=version+1 WHERE id=$1 AND status='draft'`, draftID)
	writeJSON(rw, http.StatusOK, map[string]any{"attachmentId": attID, "deleted": true})
}

func (w *workflow) submitDraftHandler(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id.AuthorizedParty != "citizenWeb" {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	draftID := r.PathValue("draftId")
	if _, err := uuid.Parse(draftID); err != nil {
		http.NotFound(rw, r)
		return
	}
	idemKey := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	if len(idemKey) < 8 || len(idemKey) > 128 {
		http.Error(rw, "Idempotency-Key header (8-128 chars) is required", http.StatusBadRequest)
		return
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var d draftDTO
	var prevIdem *string
	err = tx.QueryRow(r.Context(), `
		SELECT id::text, citizen_subject, municipality_id::text, title, description,
		       citizen_category, district, city, latitude, longitude, is_public,
		       complaint_type, version, status, submitted_complaint_id::text, submitted_idempotency_key
		FROM complaint_drafts
		WHERE id = $1 AND status <> 'deleted'
		FOR UPDATE`, draftID).Scan(
		&d.DraftID, &d.CitizenSubject, &d.MunicipalityID, &d.Title, &d.Description,
		&d.CitizenCategory, &d.District, &d.City, &d.Latitude, &d.Longitude, &d.IsPublic,
		&d.ComplaintType, &d.Version, &d.Status, &d.SubmittedComplaintID, &prevIdem,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if d.CitizenSubject != id.Subject {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	// Idempotent replay check
	if d.Status == "submitted" && d.SubmittedComplaintID != nil {
		if prevIdem != nil && *prevIdem == idemKey {
			var officialNo string
			_ = tx.QueryRow(r.Context(), `SELECT official_number FROM laksaComplaints WHERE id=$1`, *d.SubmittedComplaintID).Scan(&officialNo)
			_ = tx.Commit(r.Context())
			var slaSummary *complaintSLASummary
			if w.sla != nil {
				slaSummary, _ = w.sla.getComplaintSLA(r.Context(), *d.SubmittedComplaintID)
			}
			writeJSON(rw, http.StatusOK, map[string]any{
				"complaintId":    *d.SubmittedComplaintID,
				"officialNumber": officialNo,
				"workflowStage":  stagePendingVerification,
				"idempotent":     true,
				"slaSummary":     slaSummary,
			})
			return
		}
		http.Error(rw, "draft has already been submitted", http.StatusConflict)
		return
	}

	if strings.TrimSpace(d.Description) == "" {
		http.Error(rw, "description is required before submission", http.StatusBadRequest)
		return
	}

	// Load attachments inside transaction
	rows, err := tx.Query(r.Context(), `
		SELECT id::text, object_key, file_name, mime_type, size_bytes, sha256_hex
		FROM complaint_draft_attachments
		WHERE draft_id = $1
		ORDER BY created_at ASC`, draftID)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	type attRow struct {
		id, key, name, mime, sha string
		size                     int64
	}
	var atts []attRow
	for rows.Next() {
		var a attRow
		if err := rows.Scan(&a.id, &a.key, &a.name, &a.mime, &a.size, &a.sha); err != nil {
			rows.Close()
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		atts = append(atts, a)
	}
	rows.Close()

	if len(atts) == 0 {
		http.Error(rw, "at least one photo attachment is required before submission", http.StatusBadRequest)
		return
	}

	now := time.Now().UTC()
	complaintID := uuid.NewString()
	officialNumber, err := nextOfficialNumber(r.Context(), tx, now)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	// Freeze primary photo to immutable complaints/{complaintId} object key
	primary := atts[0]
	primaryObjKey := "complaints/" + complaintID
	if w.photos != nil {
		if err := w.photos.copyObject(r.Context(), primary.key, primaryObjKey); err != nil {
			http.Error(rw, "failed to freeze submission evidence", http.StatusBadGateway)
			return
		}
	}

	priorityScore, slaDueAt := computePriorityAndSLA(now, 1, 0)
	contentSHA := computeSubmissionDigest(complaintID, d.CitizenSubject, d.Title, d.Description, d.District, d.City, d.Latitude, d.Longitude, primary.sha)
	assignedOp, _ := pickLeastLoadedOperator(r.Context(), tx, municipalityUUIDToCode(d.MunicipalityID), "")

	if _, err = tx.Exec(r.Context(), `
		INSERT INTO laksaComplaints (
			id, citizenSubject, idempotencyKey, requestHash, municipalityId,
			title, official_number, citizen_category, description,
			latitude, longitude, incident_location, photoKey, photoMime,
			isPublic, district, city, complaint_type,
			status, workflow_stage, effective_context_version,
			effective_title, effective_description, effective_district, effective_city,
			effective_latitude, effective_longitude, effective_incident_location,
			upvoteCount, corroborationCount, priorityScore, slaDueAt,
			assigned_operator_subject, operator_assigned_at,
			createdAt, updatedAt
		) VALUES (
			$1, $2, $3, $4, $5,
			$6, $7, $8, $9,
			$10, $11,
			CASE WHEN $10::double precision IS NOT NULL AND $11::double precision IS NOT NULL
			     THEN ST_SetSRID(ST_MakePoint($11::double precision, $10::double precision), 4326)::geography
			     ELSE NULL END,
			$12, $13,
			$14, $15, $16, $17,
			'pending', 'pending_verification', 1,
			$6, $9, $15, $16,
			$10, $11,
			CASE WHEN $10::double precision IS NOT NULL AND $11::double precision IS NOT NULL
			     THEN ST_SetSRID(ST_MakePoint($11::double precision, $10::double precision), 4326)::geography
			     ELSE NULL END,
			1, 0, $18, $19,
			$21, CASE WHEN $21::text IS NOT NULL THEN $20::timestamptz ELSE NULL END,
			$20, $20
		)`,
		complaintID, d.CitizenSubject, idemKey, contentSHA, d.MunicipalityID,
		d.Title, officialNumber, d.CitizenCategory, d.Description,
		d.Latitude, d.Longitude, primaryObjKey, primary.mime,
		d.IsPublic, d.District, d.City, d.ComplaintType,
		priorityScore, slaDueAt, now, assignedOp,
	); err != nil {
		http.Error(rw, "failed to create official complaint", http.StatusServiceUnavailable)
		return
	}

	// Immutable snapshot row
	if _, err = tx.Exec(r.Context(), `
		INSERT INTO complaint_submissions (
			complaint_id, draft_id, official_number, citizen_subject, municipality_id,
			original_title, original_description, original_district, original_city,
			original_latitude, original_longitude, original_incident_location,
			original_citizen_category, original_is_public, original_complaint_type,
			original_photo_key, original_photo_mime, original_photo_sha256,
			submission_version, content_sha256, reconstructed_from_legacy, submitted_at
		) VALUES (
			$1, $2, $3, $4, $5,
			$6, $7, $8, $9,
			$10, $11,
			CASE WHEN $10::double precision IS NOT NULL AND $11::double precision IS NOT NULL
			     THEN ST_SetSRID(ST_MakePoint($11::double precision, $10::double precision), 4326)::geography
			     ELSE NULL END,
			$12, $13, $14,
			$15, $16, $17,
			1, $18, false, $19
		)`,
		complaintID, draftID, officialNumber, d.CitizenSubject, d.MunicipalityID,
		d.Title, d.Description, d.District, d.City,
		d.Latitude, d.Longitude,
		d.CitizenCategory, d.IsPublic, d.ComplaintType,
		primaryObjKey, primary.mime, primary.sha,
		contentSHA, now,
	); err != nil {
		http.Error(rw, "failed to freeze original submission", http.StatusServiceUnavailable)
		return
	}

	// Preserve all original attachments in complaint_evidence
	for idx, a := range atts {
		evObjKey := primaryObjKey
		if idx > 0 {
			evObjKey = "complaints/" + complaintID + "/extra-" + a.id
			if w.photos != nil {
				if err := w.photos.copyObject(r.Context(), a.key, evObjKey); err != nil {
					http.Error(rw, "failed to freeze submission evidence", http.StatusBadGateway)
					return
				}
			}
		}
		if _, err = tx.Exec(r.Context(), `
			INSERT INTO complaint_evidence (
				complaint_id, source_type, source_ref_id, object_key, file_name,
				mime_type, size_bytes, sha256_hex, uploaded_by, is_original, is_accepted, created_at
			) VALUES ($1, 'original_submission', $2, $3, $4, $5, $6, $7, $8, true, true, $9)`,
			complaintID, draftID, evObjKey, a.name, a.mime, a.size, a.sha, d.CitizenSubject, now,
		); err != nil {
			http.Error(rw, "failed to record evidence", http.StatusServiceUnavailable)
			return
		}
	}

	// Initial context version v1
	ctxSHA := computeContextDigest(complaintID, 1, d.Title, d.Description, d.District, d.City, d.Latitude, d.Longitude, []any{})
	if _, err = tx.Exec(r.Context(), `
		INSERT INTO complaint_context_versions (
			complaint_id, version, source_event, source_ref_id,
			effective_title, effective_description, effective_district, effective_city,
			effective_latitude, effective_longitude, effective_incident_location,
			accepted_amendments_json, accepted_evidence_ids, context_sha256, created_by, created_at
		) VALUES (
			$1, 1, 'initial_submission', $2,
			$3, $4, $5, $6, $7, $8,
			CASE WHEN $7::double precision IS NOT NULL AND $8::double precision IS NOT NULL
			     THEN ST_SetSRID(ST_MakePoint($8::double precision, $7::double precision), 4326)::geography
			     ELSE NULL END,
			'[]'::jsonb, '[]'::jsonb, $9, $10, $11
		)`,
		complaintID, draftID, d.Title, d.Description, d.District, d.City,
		d.Latitude, d.Longitude, ctxSHA, d.CitizenSubject, now,
	); err != nil {
		http.Error(rw, "failed to initialize context version", http.StatusServiceUnavailable)
		return
	}

	// Durable inference outbox job (contextVersion = 1, triggerType = initial_submission)
	reqID := uuid.NewString()
	var jobID string
	if err = tx.QueryRow(r.Context(), `
		INSERT INTO complaint_inference_jobs (
			request_id, complaint_id, context_version, trigger_type, requested_by_subject, status
		) VALUES ($1, $2, 1, 'initial_submission', $3, 'queued')
		RETURNING id::text`,
		reqID, complaintID, d.CitizenSubject,
	).Scan(&jobID); err != nil {
		http.Error(rw, "failed to schedule inference job", http.StatusServiceUnavailable)
		return
	}

	// Auto-upvote & legacy event + immutable audit log
	_, _ = tx.Exec(r.Context(), `INSERT INTO laksaComplaintUpvotes(complaintId, citizenSubject) VALUES($1,$2) ON CONFLICT DO NOTHING`, complaintID, d.CitizenSubject)
	_, _ = tx.Exec(r.Context(), `INSERT INTO laksaComplaintEvents(complaintId, eventType, actor, details) VALUES($1, 'submitted', $2, jsonb_build_object('officialNumber',$3::text,'fromDraftId',$4::text))`, complaintID, d.CitizenSubject, officialNumber, draftID)

	if err = recordAuditEvent(r.Context(), tx, complaintID, "complaint", &complaintID, "complaint_submitted", d.CitizenSubject, "citizen", &d.MunicipalityID,
		map[string]any{"draftId": draftID, "status": "draft"},
		map[string]any{"complaintId": complaintID, "officialNumber": officialNumber, "workflowStage": stagePendingVerification, "contextVersion": 1},
		map[string]any{"inferenceJobId": jobID, "contentSha256": contentSHA},
	); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	// Freeze draft
	if _, err = tx.Exec(r.Context(), `
		UPDATE complaint_drafts
		SET status='submitted', submitted_complaint_id=$2, submitted_idempotency_key=$3, version=version+1, updated_at=now()
		WHERE id=$1`, draftID, complaintID, idemKey); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	// Ensure persistent conversation and initial official submission status message
	_, _, _ = w.appendMessageTx(r.Context(), tx, appendMessageParams{
		ComplaintID:       complaintID,
		MunicipalityID:    d.MunicipalityID,
		MessageType:       "statusUpdated",
		Visibility:        "public_participants",
		SenderSubject:     "system",
		SenderRole:        "system",
		SenderDisplayName: "Sistem SIGMATA",
		Body:              "Laporan resmi " + officialNumber + " telah diterima dan masuk antrean verifikasi.",
		StructuredPayload: map[string]any{"workflowStage": stagePendingVerification, "officialNumber": officialNumber},
		IsSystem:          true,
	})

	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "submission commit failed", http.StatusServiceUnavailable)
		return
	}

	// Initialize authoritative SLA clocks after commit
	var slaSummary *complaintSLASummary
	if w.sla != nil {
		summary, slaErr := w.sla.onComplaintSubmitted(r.Context(), complaintID, d.MunicipalityID, d.ComplaintType, now, d.CitizenSubject, "submitted:"+complaintID)
		if slaErr == nil && summary != nil {
			slaSummary = summary
			if len(summary.ActiveClocks) > 0 {
				earliest := summary.ActiveClocks[0].DueAt
				for _, clk := range summary.ActiveClocks[1:] {
					if clk.DueAt.Before(earliest) {
						earliest = clk.DueAt
					}
				}
				_, _ = w.db.Exec(r.Context(), `UPDATE laksaComplaints SET slaDueAt=$2 WHERE id=$1`, complaintID, earliest)
			}
		}
	}

	// Notify Redis worker non-blockingly; DB outbox guarantees delivery even if Redis fails
	if w.redis != nil {
		_ = w.enqueueInferenceJob(r.Context(), jobID)
	}

	writeJSON(rw, http.StatusCreated, map[string]any{
		"complaintId":           complaintID,
		"officialNumber":        officialNumber,
		"workflowStage":         stagePendingVerification,
		"effectiveContextVersion": 1,
		"inferenceJobId":        jobID,
		"slaDueAt":              slaDueAt,
		"slaSummary":            slaSummary,
	})
}
