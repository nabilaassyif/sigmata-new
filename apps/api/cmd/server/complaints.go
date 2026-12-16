package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
)

const (
	baseSLAHours                 = 72.0
	minSLAHours                  = 24.0
	maxCorroborationRadiusMeters = 5000.0
)

type workflow struct {
	db             *pgxpool.Pool
	redis          *redis.Client
	photos         *photoStore
	inference      *inferenceClient
	featherless    *featherlessClient
	feedbackABSA   *feedbackABSAClient
	feedbackCfg    feedbackConfig
	kcAdmin        *keycloakAdminClient
	sla            *slaEngine
	wsHub          *wsHub
	municipalityId string
}

type complaintInput struct {
	Title           string   `json:"title"`
	Description     string   `json:"description"`
	Latitude        *float64 `json:"latitude"`
	Longitude       *float64 `json:"longitude"`
	IsPublic        *bool    `json:"isPublic"`
	District        string   `json:"district"`
	City            string   `json:"city"`
	ComplaintType   string   `json:"complaintType"`
	CitizenCategory *string  `json:"citizenCategory"`
	MunicipalityID  string   `json:"municipalityId"`
}

type corroborateInput struct {
	Note      string   `json:"note"`
	Latitude  *float64 `json:"latitude"`
	Longitude *float64 `json:"longitude"`
}

func computePriorityScore(upvotes, corroborations int) float64 {
	if upvotes < 0 {
		upvotes = 0
	}
	if corroborations < 0 {
		corroborations = 0
	}
	return 1.0 + math.Log1p(float64(upvotes))*2.0 + float64(corroborations)*3.5
}

func computePriorityAndSLA(createdAt time.Time, upvotes, corroborations int) (float64, time.Time) {
	score := computePriorityScore(upvotes, corroborations)
	reductionHours := float64(corroborations*2) + float64(upvotes/5)
	slaHours := math.Max(minSLAHours, baseSLAHours-reductionHours)
	return score, createdAt.Add(time.Duration(slaHours * float64(time.Hour)))
}

func haversineMeters(lat1, lon1, lat2, lon2 float64) float64 {
	const earthRadiusMeters = 6371000.0
	toRad := func(deg float64) float64 { return deg * math.Pi / 180.0 }
	dLat := toRad(lat2 - lat1)
	dLon := toRad(lon2 - lon1)
	a := math.Sin(dLat/2)*math.Sin(dLat/2) +
		math.Cos(toRad(lat1))*math.Cos(toRad(lat2))*
			math.Sin(dLon/2)*math.Sin(dLon/2)
	c := 2 * math.Atan2(math.Sqrt(a), math.Sqrt(1-a))
	return earthRadiusMeters * c
}

func validateCoordinates(lat, lng *float64) error {
	if (lat == nil) != (lng == nil) {
		return errors.New("both coordinates are required")
	}
	if lat != nil && (math.IsNaN(*lat) || math.IsNaN(*lng) || *lat < -90 || *lat > 90 || *lng < -180 || *lng > 180) {
		return errors.New("invalid coordinates")
	}
	return nil
}

func readComplaint(r *http.Request) (complaintInput, []byte, string, error) {
	var input complaintInput
	var photo []byte
	var mime string
	r.Body = http.MaxBytesReader(nil, r.Body, maxPhotoBytes+(1<<20))
	if strings.HasPrefix(r.Header.Get("Content-Type"), "multipart/form-data;") {
		if err := r.ParseMultipartForm(maxPhotoBytes + 1<<16); err != nil {
			return input, nil, "", err
		}
		defer r.MultipartForm.RemoveAll()
		if err := json.Unmarshal([]byte(r.FormValue("complaint")), &input); err != nil {
			return input, nil, "", err
		}
		file, _, err := r.FormFile("photo")
		if err == nil {
			defer file.Close()
			photo, err = io.ReadAll(io.LimitReader(file, maxPhotoBytes+1))
			if err != nil || len(photo) > maxPhotoBytes || len(photo) == 0 {
				return input, nil, "", errors.New("invalid photo size")
			}
			mime = http.DetectContentType(photo)
			if mime != "image/jpeg" && mime != "image/png" {
				return input, nil, "", errors.New("photo must be JPEG or PNG")
			}
			cfg, format, err := image.DecodeConfig(bytes.NewReader(photo))
			if err != nil || cfg.Width < 1 || cfg.Height < 1 || int64(cfg.Width)*int64(cfg.Height) > 20000000 || (format != "jpeg" && format != "png") {
				return input, nil, "", errors.New("invalid photo")
			}
		} else if !errors.Is(err, http.ErrMissingFile) {
			return input, nil, "", err
		}
	} else {
		decoder := json.NewDecoder(r.Body)
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&input); err != nil {
			return input, nil, "", err
		}
		var extra any
		if decoder.Decode(&extra) != io.EOF {
			return input, nil, "", errors.New("invalid JSON")
		}
	}
	input.Description = strings.TrimSpace(input.Description)
	if len([]rune(input.Description)) < 1 || len([]rune(input.Description)) > 10000 {
		return input, nil, "", errors.New("invalid description")
	}
	input.District = strings.TrimSpace(input.District)
	input.City = strings.TrimSpace(input.City)
	if len([]rune(input.District)) > 120 || len([]rune(input.City)) > 120 {
		return input, nil, "", errors.New("invalid location text")
	}
	if err := validateCoordinates(input.Latitude, input.Longitude); err != nil {
		return input, nil, "", err
	}
	if len(photo) == 0 {
		return input, nil, "", errors.New("photo documentation is required")
	}
	return input, photo, mime, nil
}

func requestHash(input complaintInput, photo []byte) string {
	data, _ := json.Marshal(input)
	hash := sha256.New()
	hash.Write(data)
	hash.Write(photo)
	return hex.EncodeToString(hash.Sum(nil))
}

func (w *workflow) createComplaint(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id.AuthorizedParty != "citizenWeb" || r.PathValue("app") != "citizen" {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	key := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	if len(key) < 8 || len(key) > 128 {
		http.Error(rw, "invalid idempotency key", http.StatusBadRequest)
		return
	}
	input, photo, mime, err := readComplaint(r)
	if err != nil {
		msg := "invalid complaint"
		if err.Error() == "photo documentation is required" || err.Error() == "photo must be JPEG or PNG" || err.Error() == "invalid photo size" {
			msg = err.Error()
		}
		http.Error(rw, msg, http.StatusBadRequest)
		return
	}
	hash := requestHash(input, photo)
	var previousId, previousHash string
	err = w.db.QueryRow(r.Context(), "SELECT id::text, requestHash FROM laksaComplaints WHERE citizenSubject=$1 AND idempotencyKey=$2", id.Subject, key).Scan(&previousId, &previousHash)
	if err == nil {
		if hash != previousHash {
			http.Error(rw, "idempotency key reused with different complaint", http.StatusConflict)
			return
		}
		writeJSON(rw, http.StatusOK, map[string]any{"complaintId": previousId, "replayed": true})
		return
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	complaintId := uuid.NewString()
	var photoKey *string
	var photoMime *string
	if len(photo) > 0 {
		if w.photos == nil {
			http.Error(rw, "photo storage unavailable", http.StatusServiceUnavailable)
			return
		}
		value := "complaints/" + complaintId
		if err := w.photos.put(r.Context(), value, photo, mime); err != nil {
			http.Error(rw, "photo storage unavailable", http.StatusServiceUnavailable)
			return
		}
		photoKey, photoMime = &value, &mime
	}
	committed := false
	defer func() {
		if !committed && photoKey != nil {
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			_ = w.photos.remove(ctx, *photoKey)
		}
	}()
	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	isPublic := true
	if input.IsPublic != nil {
		isPublic = *input.IsPublic
	}
	complaintType := strings.TrimSpace(input.ComplaintType)
	switch complaintType {
	case "", "non_oversight", "oversight", "upik_jss", "sp4n_lapor", "normative", "no_field_investigation", "field_investigation":
	default:
		http.Error(rw, "invalid complaintType", http.StatusBadRequest)
		return
	}
	if complaintType == "" {
		complaintType = "non_oversight"
	}
	munID := w.municipalityId
	if strings.TrimSpace(input.MunicipalityID) != "" {
		if _, err := uuid.Parse(input.MunicipalityID); err != nil {
			http.Error(rw, "invalid municipalityId", http.StatusBadRequest)
			return
		}
		munID = strings.TrimSpace(input.MunicipalityID)
	}
	now := time.Now().UTC()
	priorityScore := computePriorityScore(1, 0)
	slaDueAt := now.Add(baseSLAHours * time.Hour)
	title := strings.TrimSpace(input.Title)
	officialNumber, err := nextOfficialNumber(r.Context(), tx, now)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	photoSHA := sha256Hex(photo)
	contentSHA := computeSubmissionDigest(complaintId, id.Subject, title, input.Description, input.District, input.City, input.Latitude, input.Longitude, photoSHA)
	assignedOp, _ := pickLeastLoadedOperator(r.Context(), tx, municipalityUUIDToCode(munID), "")

	var inserted string
	err = tx.QueryRow(r.Context(), `
		INSERT INTO laksaComplaints(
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
		) VALUES(
			$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,
			CASE WHEN $10::double precision IS NOT NULL AND $11::double precision IS NOT NULL
			     THEN ST_SetSRID(ST_MakePoint($11::double precision,$10::double precision),4326)::geography ELSE NULL END,
			$12,$13,$14,$15,$16,$17,
			'pending','pending_verification',1,
			$6,$9,$15,$16,$10,$11,
			CASE WHEN $10::double precision IS NOT NULL AND $11::double precision IS NOT NULL
			     THEN ST_SetSRID(ST_MakePoint($11::double precision,$10::double precision),4326)::geography ELSE NULL END,
			1,0,$18,$19,
			$21, CASE WHEN $21::text IS NOT NULL THEN $20::timestamptz ELSE NULL END,
			$20,$20
		) ON CONFLICT(citizenSubject,idempotencyKey) DO NOTHING RETURNING id::text`,
		complaintId, id.Subject, key, hash, munID,
		title, officialNumber, input.CitizenCategory, input.Description,
		input.Latitude, input.Longitude, photoKey, photoMime,
		isPublic, input.District, input.City, complaintType,
		priorityScore, slaDueAt, now, assignedOp,
	).Scan(&inserted)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(r.Context(), "SELECT id::text, requestHash FROM laksaComplaints WHERE citizenSubject=$1 AND idempotencyKey=$2", id.Subject, key).Scan(&previousId, &previousHash)
		if err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		if hash != previousHash {
			http.Error(rw, "idempotency key reused with different complaint", http.StatusConflict)
			return
		}
		writeJSON(rw, http.StatusOK, map[string]any{"complaintId": previousId, "replayed": true})
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if _, err = tx.Exec(r.Context(), `
		INSERT INTO complaint_submissions (
			complaint_id, official_number, citizen_subject, municipality_id,
			original_title, original_description, original_district, original_city,
			original_latitude, original_longitude, original_incident_location,
			original_citizen_category, original_is_public, original_complaint_type,
			original_photo_key, original_photo_mime, original_photo_sha256,
			submission_version, content_sha256, reconstructed_from_legacy, submitted_at
		) VALUES (
			$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,
			CASE WHEN $9::double precision IS NOT NULL AND $10::double precision IS NOT NULL
			     THEN ST_SetSRID(ST_MakePoint($10::double precision,$9::double precision),4326)::geography ELSE NULL END,
			$11,$12,$13,$14,$15,$16,1,$17,false,$18
		)`,
		inserted, officialNumber, id.Subject, munID, title, input.Description, input.District, input.City,
		input.Latitude, input.Longitude, input.CitizenCategory, isPublic, complaintType,
		photoKey, photoMime, photoSHA, contentSHA, now,
	); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if photoKey != nil && photoMime != nil {
		if _, err = tx.Exec(r.Context(), `
			INSERT INTO complaint_evidence (
				complaint_id, source_type, source_ref_id, object_key, file_name,
				mime_type, size_bytes, sha256_hex, uploaded_by, is_original, is_accepted, created_at
			) VALUES ($1,'original_submission',$1,$2,'evidence',$3,$4,$5,$6,true,true,$7)`,
			inserted, *photoKey, *photoMime, int64(len(photo)), photoSHA, id.Subject, now,
		); err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
	}
	ctxSHA := computeContextDigest(inserted, 1, title, input.Description, input.District, input.City, input.Latitude, input.Longitude, []any{})
	if _, err = tx.Exec(r.Context(), `
		INSERT INTO complaint_context_versions (
			complaint_id, version, source_event, source_ref_id,
			effective_title, effective_description, effective_district, effective_city,
			effective_latitude, effective_longitude, effective_incident_location,
			accepted_amendments_json, accepted_evidence_ids, context_sha256, created_by, created_at
		) VALUES (
			$1,1,'initial_submission',$1,$2,$3,$4,$5,$6,$7,
			CASE WHEN $6::double precision IS NOT NULL AND $7::double precision IS NOT NULL
			     THEN ST_SetSRID(ST_MakePoint($7::double precision,$6::double precision),4326)::geography ELSE NULL END,
			'[]'::jsonb,'[]'::jsonb,$8,$9,$10
		)`,
		inserted, title, input.Description, input.District, input.City, input.Latitude, input.Longitude, ctxSHA, id.Subject, now,
	); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	reqID := uuid.NewString()
	var jobID string
	if err = tx.QueryRow(r.Context(), `
		INSERT INTO complaint_inference_jobs (
			request_id, complaint_id, context_version, trigger_type, requested_by_subject, status
		) VALUES ($1,$2,1,'initial_submission',$3,'queued')
		RETURNING id::text`, reqID, inserted, id.Subject,
	).Scan(&jobID); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if _, err = tx.Exec(r.Context(), "INSERT INTO laksaComplaintUpvotes(complaintId,citizenSubject) VALUES($1,$2) ON CONFLICT DO NOTHING", inserted, id.Subject); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if _, err = tx.Exec(r.Context(), "INSERT INTO laksaComplaintEvents(complaintId,eventType,actor) VALUES($1,'submitted',$2)", inserted, id.Subject); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if err = recordAuditEvent(r.Context(), tx, inserted, "complaint", &inserted, "complaint_submitted", id.Subject, "citizen", &munID,
		nil, map[string]any{"complaintId": inserted, "officialNumber": officialNumber, "workflowStage": stagePendingVerification, "contextVersion": 1},
		map[string]any{"inferenceJobId": jobID, "contentSha256": contentSHA},
	); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	_, _, _ = w.appendMessageTx(r.Context(), tx, appendMessageParams{
		ComplaintID:       inserted,
		MunicipalityID:    munID,
		MessageType:       "statusUpdated",
		Visibility:        "public_participants",
		SenderSubject:     "system",
		SenderRole:        "system",
		SenderDisplayName: "Sistem SIGMATA",
		Body:              "Laporan resmi " + officialNumber + " telah diterima dan masuk antrean verifikasi.",
		StructuredPayload: map[string]any{"workflowStage": stagePendingVerification, "officialNumber": officialNumber},
		IsSystem:          true,
	})
	committed = true
	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	var slaSummary *complaintSLASummary
	if w.sla != nil {
		slaSummary, _ = w.sla.onComplaintSubmitted(r.Context(), inserted, munID, complaintType, now, id.Subject, key)
		if slaSummary != nil && len(slaSummary.ActiveClocks) > 0 {
			earliest := slaSummary.ActiveClocks[0].DueAt
			for _, clk := range slaSummary.ActiveClocks[1:] {
				if clk.DueAt.Before(earliest) {
					earliest = clk.DueAt
				}
			}
			slaDueAt = earliest
			_, _ = w.db.Exec(r.Context(), `UPDATE laksaComplaints SET slaDueAt=$2 WHERE id=$1`, inserted, slaDueAt)
		}
	}
	if w.redis != nil && jobID != "" {
		_ = w.enqueueInferenceJob(r.Context(), jobID)
	}
	writeJSON(rw, http.StatusAccepted, map[string]any{
		"complaintId":             inserted,
		"officialNumber":          officialNumber,
		"workflowStage":           stagePendingVerification,
		"effectiveContextVersion": 1,
		"inferenceJobId":          jobID,
		"status":                  "pending",
		"replayed":                false,
		"slaDueAt":                slaDueAt,
		"slaSummary":              slaSummary,
		"upvoteCount":             1,
		"corroborationCount":      0,
		"priorityScore":           priorityScore,
	})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func authorizedComplaint(r *http.Request) (string, bool) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok {
		return "", false
	}
	if r.PathValue("app") == "citizen" && id.AuthorizedParty == "citizenWeb" {
		return id.Subject, true
	}
	if r.PathValue("app") == "internal" && id.AuthorizedParty == "internalWeb" {
		for _, role := range id.RealmAccess.Roles {
			if role == "operator" || role == "admin" {
				return "", true
			}
		}
	}
	return "", false
}

func (w *workflow) loadComplaintEvents(ctx context.Context, complaintId string) ([]map[string]any, error) {
	rows, err := w.db.Query(ctx, `SELECT eventType, actor, details, createdAt FROM laksaComplaintEvents WHERE complaintId=$1 ORDER BY createdAt ASC, id ASC`, complaintId)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	events := []map[string]any{}
	for rows.Next() {
		var eventType, actor string
		var details map[string]any
		var created time.Time
		if err := rows.Scan(&eventType, &actor, &details, &created); err != nil {
			return nil, err
		}
		events = append(events, map[string]any{
			"eventType": eventType,
			"actor":     actor,
			"details":   details,
			"createdAt": created,
		})
	}
	return events, rows.Err()
}

func (w *workflow) loadComplaintCorroborations(ctx context.Context, complaintId string) ([]map[string]any, error) {
	rows, err := w.db.Query(ctx, `SELECT note, distanceMeters, createdAt FROM laksaComplaintCorroborations WHERE complaintId=$1 ORDER BY createdAt DESC LIMIT 25`, complaintId)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []map[string]any{}
	for rows.Next() {
		var note string
		var dist *float64
		var created time.Time
		if err := rows.Scan(&note, &dist, &created); err != nil {
			return nil, err
		}
		items = append(items, map[string]any{
			"note":           note,
			"distanceMeters": dist,
			"createdAt":      created,
		})
	}
	return items, rows.Err()
}

func (w *workflow) getComplaint(rw http.ResponseWriter, r *http.Request) {
	owner, ok := authorizedComplaint(r)
	if !ok {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if _, err := uuid.Parse(r.PathValue("id")); err != nil {
		http.NotFound(rw, r)
		return
	}
	if actor, ok := r.Context().Value(identityKey{}).(*identity); ok && actor.AuthorizedParty == "internalWeb" {
		if _, _, _, _, vErr := w.authorizeComplaintViewer(r.Context(), r, r.PathValue("id")); vErr != nil {
			http.Error(rw, "forbidden", http.StatusForbidden)
			return
		}
	}
	var id, status, workflowStage, officialNumber, title, description, district, city, effTitle, effDesc, effDist, effCity string
	var username, authorAvatar string
	var hasPhoto, isPublic, isOwner, viewerUpvoted, viewerCorroborated bool
	var category, agency, suggestedCategory, suggestedAgency, reason *string
	var created, updated, slaDueAt time.Time
	var operatorStarted, forwarded *time.Time
	var upvotes, corroborations, effCtxVer, activeRfiCnt int
	var priorityScore float64
	err := w.db.QueryRow(r.Context(), `
		SELECT c.id::text, c.status, c.workflow_stage, COALESCE(c.official_number, ''),
		       c.title, c.description, c.effective_title, c.effective_description,
		       c.categoryLabel, a.label, c.suggestedCategory, c.suggestedAgency, c.reviewReason,
		       c.createdAt, c.updatedAt, c.operatorStartedAt, c.forwardedAt,
		       c.photoKey IS NOT NULL, c.isPublic, c.district, c.city, c.effective_district, c.effective_city,
		       c.upvoteCount, c.corroborationCount, c.priorityScore, c.slaDueAt,
		       c.effective_context_version, c.active_rfi_count,
		       CASE WHEN c.complaint_type = 'oversight' AND c.citizenSubject <> $2 THEN 'Whistleblower' ELSE COALESCE(NULLIF(BTRIM(cp.full_name), ''), 'Warga') END,
		       CASE WHEN c.complaint_type = 'oversight' AND c.citizenSubject <> $2 THEN '' ELSE COALESCE(cp.avatar_url, '') END,
		       (c.citizenSubject = $2),
		       EXISTS(SELECT 1 FROM laksaComplaintUpvotes u WHERE u.complaintId=c.id AND u.citizenSubject=$2),
		       EXISTS(SELECT 1 FROM laksaComplaintCorroborations cr WHERE cr.complaintId=c.id AND cr.citizenSubject=$2)
		FROM laksaComplaints c
		LEFT JOIN laksaAgencies a ON a.id=c.agencyId
		LEFT JOIN citizen_profiles cp ON cp.identity_subject=c.citizenSubject
		WHERE c.id=$1 AND ($2='' OR c.citizenSubject=$2 OR c.isPublic=true)`, r.PathValue("id"), owner).Scan(
		&id, &status, &workflowStage, &officialNumber,
		&title, &description, &effTitle, &effDesc,
		&category, &agency, &suggestedCategory, &suggestedAgency, &reason,
		&created, &updated, &operatorStarted, &forwarded,
		&hasPhoto, &isPublic, &district, &city, &effDist, &effCity,
		&upvotes, &corroborations, &priorityScore, &slaDueAt,
		&effCtxVer, &activeRfiCnt,
		&username, &authorAvatar, &isOwner,
		&viewerUpvoted, &viewerCorroborated,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	events, err := w.loadComplaintEvents(r.Context(), id)
	if err != nil {
		events = []map[string]any{}
	}
	corroborationList, err := w.loadComplaintCorroborations(r.Context(), id)
	if err != nil {
		corroborationList = []map[string]any{}
	}
	var slaSummary *complaintSLASummary
	if w.sla != nil {
		slaSummary, _ = w.sla.getComplaintSLA(r.Context(), id)
	}
	isInternalCaller := r.PathValue("app") == "internal"
	payload := map[string]any{
		"complaintId":             id,
		"officialNumber":          officialNumber,
		"status":                  status,
		"workflowStage":           workflowStage,
		"title":                   title,
		"description":             description,
		"effectiveTitle":          effTitle,
		"effectiveDescription":    effDesc,
		"effectiveDistrict":       effDist,
		"effectiveCity":           effCity,
		"effectiveContextVersion": effCtxVer,
		"activeRfiCount":          activeRfiCnt,
		"category":                category,
		"agency":                  agency,
		"reviewReason":            reason,
		"createdAt":               created,
		"updatedAt":               updated,
		"operatorStartedAt":       operatorStarted,
		"forwardedAt":             forwarded,
		"hasPhoto":                hasPhoto,
		"isPublic":                isPublic,
		"isOwner":                 isOwner,
		"username":                username,
		"authorAvatarUrl":         authorAvatar,
		"district":                district,
		"city":                    city,
		"upvoteCount":             upvotes,
		"corroborationCount":      corroborations,
		"priorityScore":           priorityScore,
		"slaDueAt":                slaDueAt,
		"slaSummary":              slaSummary,
		"viewerUpvoted":           viewerUpvoted,
		"viewerCorroborated":      viewerCorroborated,
		"events":                  events,
		"corroborations":          corroborationList,
	}
	if isInternalCaller {
		payload["suggestedCategory"] = suggestedCategory
		payload["suggestedAgency"] = suggestedAgency
	}
	writeJSON(rw, http.StatusOK, payload)
}

func (w *workflow) getPhoto(rw http.ResponseWriter, r *http.Request) {
	owner, ok := authorizedComplaint(r)
	if !ok {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if w.photos == nil {
		http.Error(rw, "photo storage unavailable", http.StatusServiceUnavailable)
		return
	}
	if _, err := uuid.Parse(r.PathValue("id")); err != nil {
		http.NotFound(rw, r)
		return
	}
	var key, mime *string
	err := w.db.QueryRow(r.Context(), "SELECT photoKey,photoMime FROM laksaComplaints WHERE id=$1 AND ($2='' OR citizenSubject=$2 OR isPublic=true)", r.PathValue("id"), owner).Scan(&key, &mime)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && key == nil) {
		http.NotFound(rw, r)
		return
	}
	if err != nil || mime == nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	data, err := w.photos.get(r.Context(), *key)
	if err != nil {
		http.Error(rw, "photo unavailable", http.StatusBadGateway)
		return
	}
	rw.Header().Set("Content-Type", *mime)
	rw.Header().Set("Cache-Control", "private, no-store")
	rw.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = rw.Write(data)
}

func (w *workflow) listPendingReview(rw http.ResponseWriter, r *http.Request) {
	actor, _ := r.Context().Value(identityKey{}).(*identity)
	scope, scopeErr := w.loadStaffScope(r.Context(), actor)
	if scopeErr != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	rows, err := w.db.Query(r.Context(), "SELECT id::text, priorityScore, upvoteCount, corroborationCount, slaDueAt FROM laksaComplaints WHERE status='awaitingOperator' AND municipalityId::text = $1 ORDER BY priorityScore DESC, slaDueAt ASC, operatorStartedAt ASC LIMIT 100", scope.MunicipalityID)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()
	ids := []string{}
	items := []map[string]any{}
	for rows.Next() {
		var id string
		var priorityScore float64
		var upvotes, corroborations int
		var slaDueAt time.Time
		if err = rows.Scan(&id, &priorityScore, &upvotes, &corroborations, &slaDueAt); err != nil {
			break
		}
		ids = append(ids, id)
		items = append(items, map[string]any{
			"complaintId":        id,
			"priorityScore":      priorityScore,
			"upvoteCount":        upvotes,
			"corroborationCount": corroborations,
			"slaDueAt":           slaDueAt,
		})
	}
	if rows.Err() != nil || err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	writeJSON(rw, http.StatusOK, map[string]any{"complaintIds": ids, "complaints": items})
}

func (w *workflow) scanComplaintList(ctx context.Context, rows pgx.Rows, includeDetails bool, redactInternal bool) ([]map[string]any, error) {
	items := []map[string]any{}
	for rows.Next() {
		var cid, status, workflowStage, officialNumber, title, description, district, city, effDist, effCity string
		var username, authorAvatar string
		var hasPhoto, isPublic, isOwner, viewerUpvoted, viewerCorroborated bool
		var category, agency, suggestedCategory, suggestedAgency, reason *string
		var created, updated, slaDueAt time.Time
		var operatorStarted, forwarded *time.Time
		var upvotes, corroborations, effCtxVer, activeRfiCnt int
		var priorityScore float64
		if err := rows.Scan(
			&cid, &status, &workflowStage, &officialNumber, &title, &description, &category, &agency,
			&suggestedCategory, &suggestedAgency, &reason,
			&created, &updated, &operatorStarted, &forwarded,
			&hasPhoto, &isPublic, &district, &city, &effDist, &effCity,
			&upvotes, &corroborations, &priorityScore, &slaDueAt,
			&effCtxVer, &activeRfiCnt,
			&username, &authorAvatar, &isOwner,
			&viewerUpvoted, &viewerCorroborated,
		); err != nil {
			return nil, err
		}
		item := map[string]any{
			"complaintId":             cid,
			"officialNumber":          officialNumber,
			"status":                  status,
			"workflowStage":           workflowStage,
			"title":                   title,
			"description":             description,
			"category":                category,
			"agency":                  agency,
			"reviewReason":            reason,
			"createdAt":               created,
			"updatedAt":               updated,
			"operatorStartedAt":       operatorStarted,
			"forwardedAt":             forwarded,
			"hasPhoto":                hasPhoto,
			"isPublic":                isPublic,
			"isOwner":                 isOwner,
			"username":                username,
			"authorAvatarUrl":         authorAvatar,
			"district":                district,
			"city":                    city,
			"effectiveDistrict":       effDist,
			"effectiveCity":           effCity,
			"effectiveContextVersion": effCtxVer,
			"activeRfiCount":          activeRfiCnt,
			"upvoteCount":             upvotes,
			"corroborationCount":      corroborations,
			"priorityScore":           priorityScore,
			"slaDueAt":                slaDueAt,
			"viewerUpvoted":           viewerUpvoted,
			"viewerCorroborated":      viewerCorroborated,
		}
		if !redactInternal {
			item["suggestedCategory"] = suggestedCategory
			item["suggestedAgency"] = suggestedAgency
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if includeDetails {
		for _, item := range items {
			cid := item["complaintId"].(string)
			events, err := w.loadComplaintEvents(ctx, cid)
			if err == nil {
				item["events"] = events
			} else {
				item["events"] = []map[string]any{}
			}
			corrs, err := w.loadComplaintCorroborations(ctx, cid)
			if err == nil {
				item["corroborations"] = corrs
			} else {
				item["corroborations"] = []map[string]any{}
			}
			if w.sla != nil {
				if slaSummary, err := w.sla.getComplaintSLA(ctx, cid); err == nil {
					item["slaSummary"] = slaSummary
				}
			}
		}
	}
	return items, nil
}

func (w *workflow) listMyComplaints(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id.AuthorizedParty != "citizenWeb" || r.PathValue("app") != "citizen" {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	rows, err := w.db.Query(r.Context(), `
		SELECT c.id::text, c.status, c.workflow_stage, COALESCE(c.official_number,''), c.title, c.description, c.categoryLabel, a.label,
		       c.suggestedCategory, c.suggestedAgency, c.reviewReason,
		       c.createdAt, c.updatedAt, c.operatorStartedAt, c.forwardedAt,
		       c.photoKey IS NOT NULL, c.isPublic, c.district, c.city, c.effective_district, c.effective_city,
		       c.upvoteCount, c.corroborationCount, c.priorityScore, c.slaDueAt,
		       c.effective_context_version, c.active_rfi_count,
		       CASE WHEN c.complaint_type = 'oversight' AND c.citizenSubject <> $1 THEN 'Whistleblower' ELSE COALESCE(NULLIF(BTRIM(cp.full_name), ''), 'Warga') END,
		       CASE WHEN c.complaint_type = 'oversight' AND c.citizenSubject <> $1 THEN '' ELSE COALESCE(cp.avatar_url, '') END,
		       (c.citizenSubject = $1),
		       EXISTS(SELECT 1 FROM laksaComplaintUpvotes u WHERE u.complaintId=c.id AND u.citizenSubject=$1),
		       EXISTS(SELECT 1 FROM laksaComplaintCorroborations cr WHERE cr.complaintId=c.id AND cr.citizenSubject=$1)
		FROM laksaComplaints c
		LEFT JOIN laksaAgencies a ON a.id=c.agencyId
		LEFT JOIN citizen_profiles cp ON cp.identity_subject=c.citizenSubject
		WHERE c.citizenSubject=$1
		ORDER BY c.createdAt DESC
		LIMIT 100`, id.Subject)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()
	items, err := w.scanComplaintList(r.Context(), rows, true, true)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	writeJSON(rw, http.StatusOK, map[string]any{"complaints": items})
}

func (w *workflow) listPublicFeed(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id.AuthorizedParty != "citizenWeb" || r.PathValue("app") != "citizen" {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	orderBy := "c.createdAt DESC"
	switch r.URL.Query().Get("sort") {
	case "prioritas":
		orderBy = "c.priorityScore DESC, c.upvoteCount DESC, c.createdAt DESC"
	case "terpopuler":
		orderBy = "c.upvoteCount DESC, c.createdAt DESC"
	case "terlama":
		orderBy = "c.createdAt ASC"
	}
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	period := r.URL.Query().Get("period")
	if period != "" && period != "harian" && period != "mingguan" && period != "bulanan" {
		http.Error(rw, "invalid period", http.StatusBadRequest)
		return
	}
	offset := 0
	if raw := r.URL.Query().Get("offset"); raw != "" {
		var err error
		offset, err = strconv.Atoi(raw)
		if err != nil || offset < 0 || offset > 1000000 {
			http.Error(rw, "invalid offset", http.StatusBadRequest)
			return
		}
	}
	rows, err := w.db.Query(r.Context(), `
		SELECT c.id::text, c.status, c.workflow_stage, COALESCE(c.official_number,''), c.title, c.description, c.categoryLabel, a.label,
		       c.suggestedCategory, c.suggestedAgency, c.reviewReason,
		       c.createdAt, c.updatedAt, c.operatorStartedAt, c.forwardedAt,
		       c.photoKey IS NOT NULL, c.isPublic, c.district, c.city, c.effective_district, c.effective_city,
		       c.upvoteCount, c.corroborationCount, c.priorityScore, c.slaDueAt,
		       c.effective_context_version, c.active_rfi_count,
		       CASE WHEN c.complaint_type = 'oversight' AND c.citizenSubject <> $1 THEN 'Whistleblower' ELSE COALESCE(NULLIF(BTRIM(cp.full_name), ''), 'Warga') END,
		       CASE WHEN c.complaint_type = 'oversight' AND c.citizenSubject <> $1 THEN '' ELSE COALESCE(cp.avatar_url, '') END,
		       (c.citizenSubject = $1),
		       EXISTS(SELECT 1 FROM laksaComplaintUpvotes u WHERE u.complaintId=c.id AND u.citizenSubject=$1),
		       EXISTS(SELECT 1 FROM laksaComplaintCorroborations cr WHERE cr.complaintId=c.id AND cr.citizenSubject=$1)
		FROM laksaComplaints c
		LEFT JOIN laksaAgencies a ON a.id=c.agencyId
		LEFT JOIN citizen_profiles cp ON cp.identity_subject=c.citizenSubject
		WHERE c.isPublic=true
		  AND ($2 = '' OR concat_ws(' ', c.title, c.description, c.categoryLabel, c.suggestedCategory, c.district, c.city,
		       CASE WHEN c.complaint_type = 'oversight' AND c.citizenSubject <> $1 THEN 'Whistleblower' ELSE cp.full_name END) ILIKE '%' || $2 || '%')
		  AND ($3 = '' OR c.createdAt >= now() - CASE $3 WHEN 'harian' THEN interval '1 day' WHEN 'mingguan' THEN interval '7 days' ELSE interval '1 month' END)
		ORDER BY `+orderBy+`, c.id DESC
		LIMIT 100 OFFSET $4`, id.Subject, query, period, offset)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()
	items, err := w.scanComplaintList(r.Context(), rows, true, true)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	writeJSON(rw, http.StatusOK, map[string]any{"complaints": items})
}

func (w *workflow) toggleUpvote(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id.AuthorizedParty != "citizenWeb" || r.PathValue("app") != "citizen" {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	cid := r.PathValue("id")
	if _, err := uuid.Parse(cid); err != nil {
		http.NotFound(rw, r)
		return
	}
	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var isPublic bool
	var ownerSubject string
	var corroborations int
	err = tx.QueryRow(r.Context(), `SELECT isPublic, citizenSubject, corroborationCount FROM laksaComplaints WHERE id=$1 FOR UPDATE`, cid).Scan(&isPublic, &ownerSubject, &corroborations)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !isPublic && ownerSubject != id.Subject) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	var deletedId string
	err = tx.QueryRow(r.Context(), `DELETE FROM laksaComplaintUpvotes WHERE complaintId=$1 AND citizenSubject=$2 RETURNING complaintId::text`, cid, id.Subject).Scan(&deletedId)
	upvoted := false
	if errors.Is(err, pgx.ErrNoRows) {
		if _, err = tx.Exec(r.Context(), `INSERT INTO laksaComplaintUpvotes(complaintId, citizenSubject) VALUES($1,$2)`, cid, id.Subject); err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		upvoted = true
	} else if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	var upvotes int
	if err = tx.QueryRow(r.Context(), `SELECT COUNT(*) FROM laksaComplaintUpvotes WHERE complaintId=$1`, cid).Scan(&upvotes); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	priorityScore := computePriorityScore(upvotes, corroborations)
	if _, err = tx.Exec(r.Context(), `UPDATE laksaComplaints SET upvoteCount=$2, priorityScore=$3, updatedAt=now() WHERE id=$1`, cid, upvotes, priorityScore); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	var slaDueAt time.Time
	_ = w.db.QueryRow(r.Context(), `SELECT slaDueAt FROM laksaComplaints WHERE id=$1`, cid).Scan(&slaDueAt)
	writeJSON(rw, http.StatusOK, map[string]any{
		"complaintId":        cid,
		"upvoted":            upvoted,
		"upvoteCount":        upvotes,
		"corroborationCount": corroborations,
		"priorityScore":      priorityScore,
		"slaDueAt":           slaDueAt,
	})
}

func (w *workflow) corroborateComplaint(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id.AuthorizedParty != "citizenWeb" || r.PathValue("app") != "citizen" {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	cid := r.PathValue("id")
	if _, err := uuid.Parse(cid); err != nil {
		http.NotFound(rw, r)
		return
	}
	var input corroborateInput
	decoder := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 8192))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&input); err != nil {
		http.Error(rw, "invalid corroboration", http.StatusBadRequest)
		return
	}
	var extra any
	if decoder.Decode(&extra) != io.EOF {
		http.Error(rw, "invalid corroboration", http.StatusBadRequest)
		return
	}
	input.Note = strings.TrimSpace(input.Note)
	if len([]rune(input.Note)) > 1000 {
		http.Error(rw, "corroboration note too long", http.StatusBadRequest)
		return
	}
	if err := validateCoordinates(input.Latitude, input.Longitude); err != nil {
		http.Error(rw, err.Error(), http.StatusBadRequest)
		return
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var isPublic bool
	var ownerSubject string
	var upvotes int
	var compLat, compLng *float64
	err = tx.QueryRow(r.Context(), `SELECT isPublic, citizenSubject, upvoteCount, latitude, longitude FROM laksaComplaints WHERE id=$1 FOR UPDATE`, cid).Scan(&isPublic, &ownerSubject, &upvotes, &compLat, &compLng)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !isPublic && ownerSubject != id.Subject) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if ownerSubject == id.Subject {
		http.Error(rw, "complaint author cannot corroborate own complaint", http.StatusForbidden)
		return
	}

	if compLat == nil || compLng == nil || input.Latitude == nil || input.Longitude == nil {
		http.Error(rw, "GPS coordinates are required for both the complaint and corroboration", http.StatusBadRequest)
		return
	}
	var distanceMeters *float64
	if compLat != nil && compLng != nil && input.Latitude != nil && input.Longitude != nil {
		dist := haversineMeters(*compLat, *compLng, *input.Latitude, *input.Longitude)
		if dist > maxCorroborationRadiusMeters {
			http.Error(rw, "outside neighborhood corroboration radius", http.StatusBadRequest)
			return
		}
		distanceMeters = &dist
	}

	if _, err = tx.Exec(r.Context(), `
		INSERT INTO laksaComplaintCorroborations(complaintId, citizenSubject, note, latitude, longitude, distanceMeters)
		VALUES($1,$2,$3,$4,$5,$6)
		ON CONFLICT(complaintId, citizenSubject) DO UPDATE SET
			note=EXCLUDED.note,
			latitude=EXCLUDED.latitude,
			longitude=EXCLUDED.longitude,
			distanceMeters=EXCLUDED.distanceMeters`,
		cid, id.Subject, input.Note, input.Latitude, input.Longitude, distanceMeters); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	var corroborations int
	if err = tx.QueryRow(r.Context(), `SELECT COUNT(*) FROM laksaComplaintCorroborations WHERE complaintId=$1`, cid).Scan(&corroborations); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	priorityScore := computePriorityScore(upvotes, corroborations)
	if _, err = tx.Exec(r.Context(), `UPDATE laksaComplaints SET corroborationCount=$2, priorityScore=$3, updatedAt=now() WHERE id=$1`, cid, corroborations, priorityScore); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if _, err = tx.Exec(r.Context(), `INSERT INTO laksaComplaintEvents(complaintId,eventType,actor,details) VALUES($1,'corroborated',$2,jsonb_build_object('note',$3::text,'distanceMeters',$4::double precision))`, cid, id.Subject, input.Note, distanceMeters); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	var slaDueAt time.Time
	_ = w.db.QueryRow(r.Context(), `SELECT slaDueAt FROM laksaComplaints WHERE id=$1`, cid).Scan(&slaDueAt)
	writeJSON(rw, http.StatusOK, map[string]any{
		"complaintId":        cid,
		"corroborated":       true,
		"upvoteCount":        upvotes,
		"corroborationCount": corroborations,
		"priorityScore":      priorityScore,
		"slaDueAt":           slaDueAt,
		"distanceMeters":     distanceMeters,
	})
}
