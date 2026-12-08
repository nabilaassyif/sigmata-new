package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

type feedbackConfig struct {
	ABSAEnabled        bool
	ABSAModel          string
	TimeoutSeconds     int
	MaxRetries         int
	WorkerConcurrency  int
	CommentMaxLength   int
	MinSampleThreshold int
}

func parseEnvIntBounded(key string, fallback, minVal, maxVal int) int {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback
	}
	v, err := strconv.Atoi(raw)
	if err != nil {
		return fallback
	}
	if v < minVal {
		return minVal
	}
	if v > maxVal {
		return maxVal
	}
	return v
}

func loadFeedbackConfigFromEnv() feedbackConfig {
	return feedbackConfig{
		ABSAEnabled:        strings.EqualFold(strings.TrimSpace(os.Getenv("FEEDBACK_ABSA_ENABLED")), "true"),
		ABSAModel:          envOr("FEATHERLESS_ABSA_MODEL", "Qwen/Qwen2.5-7B-Instruct"),
		TimeoutSeconds:     parseEnvIntBounded("FEATHERLESS_TIMEOUT_SECONDS", 60, 2, 300),
		MaxRetries:         parseEnvIntBounded("FEEDBACK_ABSA_MAX_RETRIES", 3, 1, 10),
		WorkerConcurrency:  parseEnvIntBounded("FEEDBACK_ABSA_WORKER_CONCURRENCY", 2, 1, 8),
		CommentMaxLength:   parseEnvIntBounded("FEEDBACK_COMMENT_MAX_LENGTH", 2000, 50, 4000),
		MinSampleThreshold: parseEnvIntBounded("FEEDBACK_MIN_SAMPLE_THRESHOLD", 10, 1, 1000),
	}
}

type citizenFeedbackInput struct {
	ServiceRating *int   `json:"serviceRating"`
	SpeedRating   *int   `json:"speedRating"`
	Comment       string `json:"comment"`
}

type citizenFeedbackRecord struct {
	FeedbackID          string    `json:"feedbackId"`
	ComplaintID         string    `json:"complaintId"`
	MunicipalityID      string    `json:"municipalityId"`
	ResponsibleOpdID    *string   `json:"responsibleOpdId,omitempty"`
	ResponsibleOpdLabel string    `json:"responsibleOpdLabel"`
	CategoryLabel       string    `json:"categoryLabel"`
	ServiceRating       int       `json:"serviceRating"`
	SpeedRating         int       `json:"speedRating"`
	Comment             *string   `json:"comment"`
	ABSAStatus          string    `json:"absaStatus"`
	CreatedAt           time.Time `json:"createdAt"`
}

type feedbackEligibilityResponse struct {
	ComplaintID        string                 `json:"complaintId"`
	Eligible           bool                   `json:"eligible"`
	AlreadySubmitted   bool                   `json:"alreadySubmitted"`
	IneligibilityCode  *string                `json:"ineligibilityCode"`
	Reason             string                 `json:"reason"`
	WorkflowStage      string                 `json:"workflowStage"`
	ResolutionState    string                 `json:"resolutionState"`
	MaxCommentLength   int                    `json:"maxCommentLength"`
	SubmittedFeedback  *citizenFeedbackRecord `json:"submittedFeedback,omitempty"`
}

type complaintFeedbackMeta struct {
	ComplaintID         string
	CitizenSubject      string
	MunicipalityID      string
	WorkflowStage       string
	ResolutionState     string
	Status              string
	IsPublic            bool
	ComplaintType       string
	ResponsibleOpdID    *string
	ResponsibleOpdLabel string
	CategoryLabel       string
}

func evaluateComplaintEligibilityReason(meta complaintFeedbackMeta) (bool, *string, string) {
	if meta.WorkflowStage == stageRejected || meta.Status == "rejected" || meta.WorkflowStage == "withdrawn" || meta.Status == "withdrawn" {
		code := "REJECTED_OR_WITHDRAWN"
		return false, &code, "Pengaduan yang ditolak atau ditarik tidak memenuhi syarat untuk pengisian kepuasan layanan."
	}
	if meta.ResolutionState == "administratively_closed" {
		code := "ADMINISTRATIVELY_CLOSED"
		return false, &code, "Pengaduan yang ditutup secara administratif tanpa penyelesaian substantif tidak memenuhi syarat untuk penilaian kepuasan."
	}
	if (meta.WorkflowStage == stageResolved || meta.WorkflowStage == stageClosed) && meta.ResolutionState == "substantively_resolved" {
		return true, nil, "Laporan telah selesai secara substantif dan memenuhi syarat untuk menerima penilaian kepuasan masyarakat."
	}
	code := "COMPLAINT_NOT_RESOLVED"
	return false, &code, "Penilaian kepuasan hanya tersedia setelah laporan selesai ditangani secara substantif."
}

func (w *workflow) loadComplaintFeedbackMeta(ctx context.Context, q interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, complaintID string, forShare bool) (*complaintFeedbackMeta, error) {
	lockClause := ""
	if forShare {
		lockClause = " FOR SHARE OF c"
	}
	query := `
		SELECT
			c.id::text,
			c.citizenSubject,
			c.municipalityId::text,
			c.workflow_stage,
			c.resolution_state,
			c.status,
			c.isPublic,
			c.complaint_type,
			COALESCE(c.agencyId, assign_hist.agency_id)::text,
			COALESCE(NULLIF(a.label, ''), NULLIF(assign_hist.agency_label, ''), 'Belum Terdisposisi'),
			COALESCE(NULLIF(c.categoryLabel, ''), NULLIF(c.suggestedCategory, ''), 'Lainnya')
		FROM laksaComplaints c
		LEFT JOIN laksaAgencies a ON a.id = c.agencyId
		LEFT JOIN LATERAL (
			SELECT ca.agency_id, COALESCE(NULLIF(ag.label, ''), ca.agency_label) AS agency_label
			FROM complaint_assignments ca
			LEFT JOIN laksaAgencies ag ON ag.id = ca.agency_id
			WHERE ca.complaint_id = c.id
			ORDER BY ca.created_at DESC
			LIMIT 1
		) assign_hist ON true
		WHERE c.id = $1::uuid` + lockClause

	var m complaintFeedbackMeta
	err := q.QueryRow(ctx, query, complaintID).Scan(
		&m.ComplaintID,
		&m.CitizenSubject,
		&m.MunicipalityID,
		&m.WorkflowStage,
		&m.ResolutionState,
		&m.Status,
		&m.IsPublic,
		&m.ComplaintType,
		&m.ResponsibleOpdID,
		&m.ResponsibleOpdLabel,
		&m.CategoryLabel,
	)
	if err != nil {
		return nil, err
	}
	return &m, nil
}

func (w *workflow) loadSubmittedFeedbackRecord(ctx context.Context, q interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, complaintID string) (*citizenFeedbackRecord, error) {
	var rec citizenFeedbackRecord
	err := q.QueryRow(ctx, `
		SELECT
			cf.id::text,
			cf.complaint_id::text,
			cf.municipality_id::text,
			cf.responsible_opd_id::text,
			cf.responsible_opd_label,
			cf.category_label,
			cf.service_rating::int,
			cf.speed_rating::int,
			cf.comment,
			COALESCE(j.status, 'disabled'),
			cf.created_at
		FROM citizen_feedback cf
		LEFT JOIN feedback_absa_jobs j ON j.feedback_id = cf.id
		WHERE cf.complaint_id = $1::uuid`,
		complaintID,
	).Scan(
		&rec.FeedbackID,
		&rec.ComplaintID,
		&rec.MunicipalityID,
		&rec.ResponsibleOpdID,
		&rec.ResponsibleOpdLabel,
		&rec.CategoryLabel,
		&rec.ServiceRating,
		&rec.SpeedRating,
		&rec.Comment,
		&rec.ABSAStatus,
		&rec.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &rec, nil
}

func writeFeedbackError(rw http.ResponseWriter, status int, code, message string) {
	writeJSON(rw, status, map[string]any{
		"code":  code,
		"error": message,
	})
}

func (w *workflow) getFeedbackEligibilityHandler(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id == nil {
		http.Error(rw, "unauthorized", http.StatusUnauthorized)
		return
	}
	if id.AuthorizedParty != "citizenWeb" {
		writeFeedbackError(rw, http.StatusForbidden, "CITIZEN_ONLY", "Hanya pemilik laporan (akun warga) yang dapat memeriksa kelayakan penilaian.")
		return
	}
	complaintID := strings.TrimSpace(r.PathValue("complaintId"))
	if _, err := uuid.Parse(complaintID); err != nil {
		writeFeedbackError(rw, http.StatusBadRequest, "INVALID_COMPLAINT_ID", "ID pengaduan tidak valid.")
		return
	}
	meta, err := w.loadComplaintFeedbackMeta(r.Context(), w.db, complaintID, false)
	if errors.Is(err, pgx.ErrNoRows) {
		writeFeedbackError(rw, http.StatusNotFound, "COMPLAINT_NOT_FOUND", "Pengaduan tidak ditemukan.")
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if meta.CitizenSubject != id.Subject {
		writeFeedbackError(rw, http.StatusForbidden, "NOT_COMPLAINT_OWNER", "Anda tidak memiliki akses untuk memberi penilaian pada pengaduan ini.")
		return
	}

	maxLen := w.feedbackCfg.CommentMaxLength
	if maxLen <= 0 {
		maxLen = 2000
	}

	existing, err := w.loadSubmittedFeedbackRecord(r.Context(), w.db, complaintID)
	if err == nil && existing != nil {
		code := "ALREADY_SUBMITTED"
		writeJSON(rw, http.StatusOK, feedbackEligibilityResponse{
			ComplaintID:       complaintID,
			Eligible:          false,
			AlreadySubmitted:  true,
			IneligibilityCode: &code,
			Reason:            "Penilaian kepuasan untuk pengaduan ini sudah dikirim dan tidak dapat diubah.",
			WorkflowStage:     meta.WorkflowStage,
			ResolutionState:   meta.ResolutionState,
			MaxCommentLength:  maxLen,
			SubmittedFeedback: existing,
		})
		return
	}
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	eligible, code, reason := evaluateComplaintEligibilityReason(*meta)
	writeJSON(rw, http.StatusOK, feedbackEligibilityResponse{
		ComplaintID:       complaintID,
		Eligible:          eligible,
		AlreadySubmitted:  false,
		IneligibilityCode: code,
		Reason:            reason,
		WorkflowStage:     meta.WorkflowStage,
		ResolutionState:   meta.ResolutionState,
		MaxCommentLength:  maxLen,
	})
}

func (w *workflow) getComplaintFeedbackHandler(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id == nil {
		http.Error(rw, "unauthorized", http.StatusUnauthorized)
		return
	}
	complaintID := strings.TrimSpace(r.PathValue("complaintId"))
	if _, err := uuid.Parse(complaintID); err != nil {
		writeFeedbackError(rw, http.StatusBadRequest, "INVALID_COMPLAINT_ID", "ID pengaduan tidak valid.")
		return
	}
	meta, err := w.loadComplaintFeedbackMeta(r.Context(), w.db, complaintID, false)
	if errors.Is(err, pgx.ErrNoRows) {
		writeFeedbackError(rw, http.StatusNotFound, "COMPLAINT_NOT_FOUND", "Pengaduan tidak ditemukan.")
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	switch id.AuthorizedParty {
	case "citizenWeb":
		if meta.CitizenSubject != id.Subject {
			writeFeedbackError(rw, http.StatusForbidden, "NOT_COMPLAINT_OWNER", "Anda tidak memiliki akses ke penilaian pengaduan ini.")
			return
		}
	case "internalWeb":
		if !hasAnyRole(id.RealmAccess.Roles, "sectionHead", "admin") {
			writeFeedbackError(rw, http.StatusForbidden, "FORBIDDEN", "Akses hanya diperbolehkan untuk Kepala Seksi atau Admin.")
			return
		}
		scope, err := w.loadStaffScope(r.Context(), id)
		if err != nil {
			writeFeedbackError(rw, http.StatusForbidden, "FORBIDDEN", "Cakupan wilayah petugas tidak valid.")
			return
		}
		munID := scope.MunicipalityID
		if munID == "" {
			if lookedUp, found := w.lookupMunicipalityID(r.Context(), scope.MunicipalityCode); found {
				munID = lookedUp
			} else {
				munID = w.municipalityId
			}
		}
		if munID != meta.MunicipalityID {
			writeFeedbackError(rw, http.StatusForbidden, "CROSS_MUNICIPALITY_DENIED", "Akses lintas pemerintah daerah ditolak.")
			return
		}
	default:
		writeFeedbackError(rw, http.StatusForbidden, "FORBIDDEN", "Akses ditolak.")
		return
	}

	rec, err := w.loadSubmittedFeedbackRecord(r.Context(), w.db, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		writeFeedbackError(rw, http.StatusNotFound, "FEEDBACK_NOT_FOUND", "Penilaian kepuasan belum tersedia untuk pengaduan ini.")
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if id.AuthorizedParty == "internalWeb" && rec.Comment != nil {
		redacted := redactFeedbackPII(*rec.Comment)
		rec.Comment = &redacted
	}
	writeJSON(rw, http.StatusOK, rec)
}

func (w *workflow) submitComplaintFeedbackHandler(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id == nil {
		http.Error(rw, "unauthorized", http.StatusUnauthorized)
		return
	}
	if id.AuthorizedParty != "citizenWeb" {
		writeFeedbackError(rw, http.StatusForbidden, "CITIZEN_ONLY", "Hanya pemilik laporan (akun warga) yang dapat mengirim penilaian kepuasan.")
		return
	}
	complaintID := strings.TrimSpace(r.PathValue("complaintId"))
	if _, err := uuid.Parse(complaintID); err != nil {
		writeFeedbackError(rw, http.StatusBadRequest, "INVALID_COMPLAINT_ID", "ID pengaduan tidak valid.")
		return
	}

	var input citizenFeedbackInput
	dec := json.NewDecoder(io.LimitReader(r.Body, 32*1024))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&input); err != nil {
		writeFeedbackError(rw, http.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON penilaian tidak valid.")
		return
	}
	var extra json.RawMessage
	if dec.Decode(&extra) != io.EOF {
		writeFeedbackError(rw, http.StatusBadRequest, "INVALID_PAYLOAD", "Payload JSON hanya boleh berisi satu objek.")
		return
	}

	if input.ServiceRating == nil || *input.ServiceRating < 1 || *input.ServiceRating > 5 {
		writeFeedbackError(rw, http.StatusBadRequest, "INVALID_SERVICE_RATING", "Penilaian Kepuasan terhadap Pelayanan harus berupa bilangan bulat 1 hingga 5.")
		return
	}
	if input.SpeedRating == nil || *input.SpeedRating < 1 || *input.SpeedRating > 5 {
		writeFeedbackError(rw, http.StatusBadRequest, "INVALID_SPEED_RATING", "Penilaian Kepuasan terhadap Kecepatan harus berupa bilangan bulat 1 hingga 5.")
		return
	}

	maxLen := w.feedbackCfg.CommentMaxLength
	if maxLen <= 0 {
		maxLen = 2000
	}
	trimmedComment := strings.TrimSpace(input.Comment)
	if utf8.RuneCountInString(trimmedComment) > maxLen {
		writeFeedbackError(rw, http.StatusBadRequest, "COMMENT_TOO_LONG", "Komentar melebihi batas panjang maksimum yang diizinkan.")
		return
	}
	var commentPtr *string
	if trimmedComment != "" {
		commentPtr = &trimmedComment
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	meta, err := w.loadComplaintFeedbackMeta(r.Context(), tx, complaintID, true)
	if errors.Is(err, pgx.ErrNoRows) {
		writeFeedbackError(rw, http.StatusNotFound, "COMPLAINT_NOT_FOUND", "Pengaduan tidak ditemukan.")
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if meta.CitizenSubject != id.Subject {
		writeFeedbackError(rw, http.StatusForbidden, "NOT_COMPLAINT_OWNER", "Hanya warga pemilik pengaduan yang dapat mengisi penilaian ini.")
		return
	}

	eligible, ineligCode, reason := evaluateComplaintEligibilityReason(*meta)
	if !eligible {
		code := "COMPLAINT_NOT_RESOLVED"
		if ineligCode != nil {
			code = *ineligCode
		}
		writeFeedbackError(rw, http.StatusUnprocessableEntity, code, reason)
		return
	}

	isConfidential := !meta.IsPublic || meta.ComplaintType == "oversight"
	var feedbackID string
	var createdAt time.Time
	err = tx.QueryRow(r.Context(), `
		INSERT INTO citizen_feedback (
			complaint_id, citizen_subject, municipality_id,
			responsible_opd_id, responsible_opd_label, category_label,
			service_rating, speed_rating, comment, is_confidential
		) VALUES (
			$1::uuid, $2, $3::uuid,
			$4::uuid, $5, $6,
			$7, $8, $9, $10
		)
		RETURNING id::text, created_at`,
		complaintID, id.Subject, meta.MunicipalityID,
		meta.ResponsibleOpdID, meta.ResponsibleOpdLabel, meta.CategoryLabel,
		*input.ServiceRating, *input.SpeedRating, commentPtr, isConfidential,
	).Scan(&feedbackID, &createdAt)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			writeFeedbackError(rw, http.StatusConflict, "FEEDBACK_ALREADY_SUBMITTED", "Penilaian kepuasan untuk pengaduan ini sudah dikirim sebelumnya.")
			return
		}
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	jobStatus := "pending"
	var skipReason *string
	if commentPtr == nil {
		jobStatus = "skipped"
		sr := "no_comment"
		skipReason = &sr
	} else if isConfidential {
		jobStatus = "skipped"
		sr := "confidential_complaint"
		skipReason = &sr
	} else if !w.feedbackCfg.ABSAEnabled {
		jobStatus = "disabled"
		sr := "absa_disabled"
		skipReason = &sr
	}

	maxRetries := w.feedbackCfg.MaxRetries
	if maxRetries <= 0 {
		maxRetries = 3
	}
	modelID := strings.TrimSpace(w.feedbackCfg.ABSAModel)
	if jobStatus == "skipped" || jobStatus == "disabled" {
		modelID = ""
	}

	var jobID string
	if err = tx.QueryRow(r.Context(), `
		INSERT INTO feedback_absa_jobs (
			feedback_id, status, skip_reason, attempts, max_attempts,
			provider, model_id, prompt_version, taxonomy_version,
			completed_at
		) VALUES (
			$1::uuid, $2, $3, 0, $4,
			$5, $6, $7, $8,
			CASE WHEN $2 IN ('skipped', 'disabled') THEN now() ELSE NULL END
		)
		ON CONFLICT (feedback_id) DO NOTHING
		RETURNING id::text`,
		feedbackID, jobStatus, skipReason, maxRetries,
		absaProviderName, modelID, absaPromptVersion, absaTaxonomyVersion,
	).Scan(&jobID); err != nil && !errors.Is(err, pgx.ErrNoRows) {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	if jobStatus == "pending" && jobID != "" {
		_ = w.enqueueFeedbackABSAJob(r.Context(), jobID)
	}

	writeJSON(rw, http.StatusCreated, citizenFeedbackRecord{
		FeedbackID:          feedbackID,
		ComplaintID:         complaintID,
		MunicipalityID:      meta.MunicipalityID,
		ResponsibleOpdID:    meta.ResponsibleOpdID,
		ResponsibleOpdLabel: meta.ResponsibleOpdLabel,
		CategoryLabel:       meta.CategoryLabel,
		ServiceRating:       *input.ServiceRating,
		SpeedRating:         *input.SpeedRating,
		Comment:             commentPtr,
		ABSAStatus:          jobStatus,
		CreatedAt:           createdAt,
	})
}
