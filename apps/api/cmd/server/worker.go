package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/redis/go-redis/v9"
)

const queueKey = "laksa:complaintQueue"
const inferenceJobQueueKey = "laksa:inferenceJobQueue"
const maxAttempts = 3

var enqueueScript = redis.NewScript(`if redis.call('SET', KEYS[1], '1', 'NX', 'EX', 120) then return redis.call('LPUSH', KEYS[2], ARGV[1]) else return 0 end`)

func (w *workflow) enqueue(ctx context.Context, id string) error {
	if w.redis == nil {
		return nil
	}
	return enqueueScript.Run(ctx, w.redis, []string{"laksa:queued:" + id, queueKey}, id).Err()
}

func (w *workflow) enqueueInferenceJob(ctx context.Context, jobID string) error {
	if w.redis == nil {
		return nil
	}
	return enqueueScript.Run(ctx, w.redis, []string{"laksa:job_queued:" + jobID, inferenceJobQueueKey}, jobID).Err()
}

type claimedInferenceJob struct {
	jobID            string
	requestID        string
	complaintID      string
	municipalityID   string
	contextVersion   int
	triggerType      string
	attempts         int
	maxAttempts      int
	title            string
	description      string
	district         string
	city             string
	complaintType    string
	latitude         *float64
	longitude        *float64
	photoKey         *string
	photoMime        *string
	amendmentsJSON   string
	reviewedChatJSON string
}

func (w *workflow) claimInferenceJob(ctx context.Context, jobID, lease string) (*claimedInferenceJob, error) {
	tx, err := w.db.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var j claimedInferenceJob
	var query string
	var args []any
	if jobID != "" {
		query = `
			SELECT id::text, request_id, complaint_id::text, context_version, trigger_type, attempts, max_attempts
			FROM complaint_inference_jobs
			WHERE id = $1 AND status IN ('queued','retrying') AND attempts < max_attempts AND next_run_at <= now()
			FOR UPDATE SKIP LOCKED`
		args = []any{jobID}
	} else {
		query = `
			SELECT id::text, request_id, complaint_id::text, context_version, trigger_type, attempts, max_attempts
			FROM complaint_inference_jobs
			WHERE status IN ('queued','retrying') AND attempts < max_attempts AND next_run_at <= now()
			ORDER BY next_run_at ASC, created_at ASC
			LIMIT 1
			FOR UPDATE SKIP LOCKED`
	}
	err = tx.QueryRow(ctx, query, args...).Scan(&j.jobID, &j.requestID, &j.complaintID, &j.contextVersion, &j.triggerType, &j.attempts, &j.maxAttempts)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}

	j.attempts++
	if _, err = tx.Exec(ctx, `
		UPDATE complaint_inference_jobs
		SET status='running', attempts=$2, lease_id=$3, lease_until=now()+interval '5 minutes', updated_at=now()
		WHERE id=$1`, j.jobID, j.attempts, lease); err != nil {
		return nil, err
	}

	err = tx.QueryRow(ctx, `
		SELECT c.municipalityId::text, c.complaint_type, c.photoKey, c.photoMime,
		       cv.effective_title, cv.effective_description, cv.effective_district, cv.effective_city,
		       cv.effective_latitude, cv.effective_longitude, cv.accepted_amendments_json::text, array_to_json(cv.reviewed_chat_ids)::text
		FROM laksaComplaints c
		JOIN complaint_context_versions cv ON cv.complaint_id = c.id AND cv.version = $2
		WHERE c.id = $1`, j.complaintID, j.contextVersion).Scan(
		&j.municipalityID, &j.complaintType, &j.photoKey, &j.photoMime,
		&j.title, &j.description, &j.district, &j.city,
		&j.latitude, &j.longitude, &j.amendmentsJSON, &j.reviewedChatJSON,
	)
	if err != nil {
		return nil, err
	}

	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &j, nil
}

func normalizeRoutingLabel(label string) string {
	return strings.Join(strings.Fields(strings.TrimSpace(label)), " ")
}

func reconcileCatalogLabel(predicted *string, catalog []string) *string {
	if predicted == nil {
		return nil
	}
	normPred := normalizeRoutingLabel(*predicted)
	if normPred == "" {
		return nil
	}
	for _, item := range catalog {
		if normalizeRoutingLabel(item) == normPred {
			canonical := item
			return &canonical
		}
	}
	trimmed := strings.TrimSpace(*predicted)
	return &trimmed
}

func (w *workflow) catalog(ctx context.Context) ([]string, []string, error) {
	read := func(query string) ([]string, error) {
		rows, err := w.db.Query(ctx, query)
		if err != nil {
			return nil, err
		}
		defer rows.Close()
		values := []string{}
		for rows.Next() {
			var value string
			if err := rows.Scan(&value); err != nil {
				return nil, err
			}
			values = append(values, value)
		}
		return values, rows.Err()
	}
	categories, err := read("SELECT label FROM laksaCategories WHERE enabled ORDER BY label")
	if err != nil {
		return nil, nil, err
	}
	agencies, err := read("SELECT label FROM laksaAgencies WHERE enabled ORDER BY label")
	return categories, agencies, err
}

// processInferenceJob runs GRACE-LAKSA and saves an immutable
// prediction record. Per Business Invariant #8, AI predictions NEVER autonomously modify official
// categoryLabel, agencyId, or forwarded state.
func (w *workflow) processInferenceJob(ctx context.Context, j *claimedInferenceJob, lease string) error {
	var amendments []inferenceAmendmentPayload
	_ = json.Unmarshal([]byte(j.amendmentsJSON), &amendments)
	var messageIDs []string
	if j.reviewedChatJSON != "" {
		if err := json.Unmarshal([]byte(j.reviewedChatJSON), &messageIDs); err != nil {
			return err
		}
	}
	if len(messageIDs) > 0 {
		rows, err := w.db.Query(ctx, connectedComplaintsSQL+` SELECT m.body FROM unnest($3::uuid[]) WITH ORDINALITY AS selected(id,ord) JOIN complaint_messages m ON m.id=selected.id WHERE m.complaint_id IN (SELECT id FROM connected) AND m.visibility='public_participants' AND m.sender_role='citizen' AND m.message_type IN ('text','attachment') AND m.is_redacted=false ORDER BY selected.ord`, j.complaintID, j.municipalityID, messageIDs)
		if err != nil {
			return err
		}
		for rows.Next() {
			var body string
			if err := rows.Scan(&body); err != nil {
				rows.Close()
				return err
			}
			if len(amendments) >= 100 {
				rows.Close()
				return errors.New("reviewed complaint context exceeds inference amendment limit")
			}
			amendments = append(amendments, inferenceAmendmentPayload{FieldKey: "chat_warga", Value: body, SequenceNumber: len(amendments) + 1})
		}
		err = rows.Err()
		rows.Close()
		if err != nil {
			return err
		}
	}

	var titlePtr *string
	if strings.TrimSpace(j.title) != "" {
		t := strings.TrimSpace(j.title)
		titlePtr = &t
	}
	munCode := municipalityUUIDToCode(j.municipalityID)
	var munCodePtr *string
	if munCode != "" {
		munCodePtr = &munCode
	}

	var geoCtx map[string]any
	if j.latitude != nil && j.longitude != nil {
		geoCtx = map[string]any{
			"latitude":  *j.latitude,
			"longitude": *j.longitude,
		}
	}

	req := inferenceRequest{
		RequestID:          j.requestID,
		ComplaintID:        j.complaintID,
		MunicipalityID:     j.municipalityID,
		ContextVersion:     j.contextVersion,
		TriggerType:        j.triggerType,
		Title:              titlePtr,
		Description:        j.description,
		AcceptedAmendments: amendments,
		MunicipalityCode:   munCodePtr,
		GeospatialContext:  geoCtx,
	}

	graceResp, graceErr := w.inference.predict(ctx, req)
	if graceResp.Confidence != nil && (math.IsNaN(*graceResp.Confidence) || math.IsInf(*graceResp.Confidence, 0) || *graceResp.Confidence < 0 || *graceResp.Confidence > 1) {
		graceResp.Confidence = nil
	}

	predCat := graceResp.PredictedCategoryLabel
	predAg := graceResp.PredictedAgencyLabel
	conf := graceResp.Confidence
	catConf := graceResp.CategoryConfidence
	agConf := graceResp.AgencyConfidence
	engine := "grace"
	modelVersion := "GRACE-Core-FT"
	if graceResp.ModelVersion != nil && *graceResp.ModelVersion != "" {
		modelVersion = *graceResp.ModelVersion
	}
	execStatus := graceResp.ExecutionStatus
	if execStatus == "" {
		if graceErr != nil {
			execStatus = "failed"
		} else {
			execStatus = "succeeded"
		}
	}

	if graceErr != nil && execStatus == "failed" && predCat == nil && predAg == nil {
		return graceErr
	}

	if categories, agencies, catErr := w.catalog(ctx); catErr == nil {
		predCat = reconcileCatalogLabel(predCat, categories)
		predAg = reconcileCatalogLabel(predAg, agencies)
	}

	tx, err := w.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var currentCtxVersion int
	var curStatus string
	err = tx.QueryRow(ctx, `SELECT effective_context_version, status FROM laksaComplaints WHERE id=$1 FOR UPDATE`, j.complaintID).Scan(&currentCtxVersion, &curStatus)
	if err != nil {
		return err
	}

	var dbJobStatus string
	var dbLeaseID, dbJobPredID *string
	err = tx.QueryRow(ctx, `
		SELECT status, lease_id::text, prediction_id::text
		FROM complaint_inference_jobs
		WHERE id = $1
		FOR UPDATE`, j.jobID).Scan(&dbJobStatus, &dbLeaseID, &dbJobPredID)
	if err != nil {
		return err
	}
	if dbLeaseID == nil || *dbLeaseID != lease || dbJobPredID != nil || (dbJobStatus != "running" && dbJobStatus != "stale") {
		return nil
	}

	var hasNewerPrediction bool
	if err = tx.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM complaint_predictions
			WHERE complaint_id = $1 AND context_version > $2 AND execution_status = 'succeeded' AND is_stale = false
		)`, j.complaintID, j.contextVersion).Scan(&hasNewerPrediction); err != nil {
		return err
	}

	isStale := j.contextVersion < currentCtxVersion || hasNewerPrediction || dbJobStatus == "stale"
	jobStatus := "succeeded"
	if isStale {
		jobStatus = "stale"
	} else if execStatus != "succeeded" {
		jobStatus = "failed"
	}

	altBytes, _ := json.Marshal(graceResp.Alternatives)
	if len(altBytes) == 0 || string(altBytes) == "null" {
		altBytes = []byte("{}")
	}
	var errJSON *string
	if graceResp.Error != nil {
		b, _ := json.Marshal(graceResp.Error)
		s := string(b)
		errJSON = &s
	} else if graceErr != nil {
		b, _ := json.Marshal(map[string]string{"code": "inference_error", "message": graceErr.Error()})
		s := string(b)
		errJSON = &s
	}

	var riskProb *float64
	var riskLabel *string
	if graceResp.ResolutionRisk != nil {
		p := graceResp.ResolutionRisk.ProbabilityGt7d
		l := graceResp.ResolutionRisk.Label
		riskProb = &p
		riskLabel = &l
	}
	latencyMs := 0
	if graceResp.InferenceLatencyMs != nil {
		latencyMs = int(math.Round(*graceResp.InferenceLatencyMs))
	}

	predID := uuid.NewString()
	var staleAt *time.Time
	if isStale {
		now := time.Now().UTC()
		staleAt = &now
	}

	if _, err = tx.Exec(ctx, `
		INSERT INTO complaint_predictions (
			id, job_id, request_id, complaint_id, context_version, trigger_type,
			model_version, engine, predicted_category, predicted_agency,
			confidence, category_confidence, agency_confidence,
			resolution_risk_gt7d, resolution_risk_label, alternatives_json,
			inference_latency_ms, execution_status, error_json, is_stale, stale_marked_at
		) VALUES (
			$1,$2,$3,$4,$5,$6,
			$7,$8,$9,$10,
			$11,$12,$13,
			$14,$15,$16::jsonb,
			$17,$18,$19::jsonb,$20,$21
		)`,
		predID, j.jobID, j.requestID, j.complaintID, j.contextVersion, j.triggerType,
		modelVersion, engine, predCat, predAg,
		conf, catConf, agConf,
		riskProb, riskLabel, string(altBytes),
		latencyMs, execStatus, errJSON, isStale, staleAt,
	); err != nil {
		return err
	}

	cmdTag, err := tx.Exec(ctx, `
		UPDATE complaint_inference_jobs
		SET status=$3, prediction_id=$4, lease_id=NULL, lease_until=NULL, updated_at=now()
		WHERE id=$1 AND lease_id=$2 AND status IN ('running','stale') AND prediction_id IS NULL`, j.jobID, lease, jobStatus, predID)
	if err != nil {
		return err
	}
	if cmdTag.RowsAffected() == 0 {
		return nil
	}

	// Only update advisory recommendation columns when prediction matches active contextVersion and succeeded.
	// NEVER set categoryLabel, agencyId, or forwarded autonomously!
	if !isStale && execStatus == "succeeded" {
		if _, err = tx.Exec(ctx, `
			UPDATE complaint_predictions
			SET is_stale = true, stale_marked_at = COALESCE(stale_marked_at, now())
			WHERE complaint_id = $1 AND id <> $2::uuid AND is_stale = false`,
			j.complaintID, predID); err != nil {
			return err
		}
		reviewReason := "Rekomendasi AI tersedia; menunggu verifikasi dan keputusan petugas."
		_, err = tx.Exec(ctx, `
			UPDATE laksaComplaints
			SET status = CASE WHEN status IN ('pending','processing') THEN 'awaitingOperator' ELSE status END,
			    suggestedCategory = NULLIF($2, ''),
			    suggestedAgency = NULLIF($3, ''),
			    suggestionSource = $4,
			    score = $5,
			    reviewReason = COALESCE(NULLIF(reviewReason, ''), $6),
			    latest_prediction_id = $7,
			    operatorStartedAt = COALESCE(operatorStartedAt, now()),
			    leaseId = NULL,
			    leaseUntil = NULL,
			    updatedAt = now()
			WHERE id = $1`,
			j.complaintID, derefString(predCat), derefString(predAg), engine, conf, reviewReason, predID,
		)
		if err != nil {
			return err
		}
	}

	_, _ = tx.Exec(ctx, `INSERT INTO laksaComplaintEvents(complaintId, eventType, actor, details) VALUES($1, 'awaitingOperator', 'worker', jsonb_build_object('predictionId',$2::text,'contextVersion',$3::int,'stale',$4::bool,'advisoryOnly',true))`, j.complaintID, predID, j.contextVersion, isStale)
	_ = recordAuditEvent(ctx, tx, j.complaintID, "prediction", &predID, "inference_completed", "worker", "system", &j.municipalityID,
		nil,
		map[string]any{"predictionId": predID, "contextVersion": j.contextVersion, "isStale": isStale, "advisoryOnly": true},
		map[string]any{"engine": engine, "modelVersion": modelVersion, "predictedCategory": predCat, "predictedAgency": predAg, "confidence": conf},
	)

	if err := tx.Commit(ctx); err != nil {
		return err
	}
	// Publish internal advisory AI classification notification (strictly internal_only, never visible to citizens)
	w.emitSystemMessage(ctx, appendMessageParams{
		ComplaintID:       j.complaintID,
		MunicipalityID:    j.municipalityID,
		MessageType:       "classificationUpdated",
		Visibility:        "internal_only",
		SenderSubject:     "worker",
		SenderRole:        "system",
		SenderDisplayName: "GRACE-LAKSA Advisory",
		Body:              fmt.Sprintf("Prediksi AI (v%d, stale=%v): %s → %s", j.contextVersion, isStale, derefString(predCat), derefString(predAg)),
		StructuredPayload: map[string]any{"predictionId": predID, "contextVersion": j.contextVersion, "isStale": isStale, "predictedCategory": predCat, "predictedAgency": predAg, "advisoryOnly": true},
	})
	return nil
}

func (w *workflow) retryInferenceJob(ctx context.Context, j *claimedInferenceJob, lease, reason string) error {
	status := "retrying"
	if j.attempts >= j.maxAttempts {
		status = "failed"
	}
	delaySec := 15 * j.attempts
	tx, err := w.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	_, err = tx.Exec(ctx, `
		UPDATE complaint_inference_jobs
		SET status=$3, last_error=$4, next_run_at=now()+make_interval(secs => $5),
		    lease_id=NULL, lease_until=NULL, updated_at=now()
		WHERE id=$1 AND lease_id=$2`,
		j.jobID, lease, status, reason, delaySec,
	)
	if err != nil {
		return err
	}

	if status == "failed" {
		// Ensure complaint still enters operator review queue even if automated inference failed
		_, _ = tx.Exec(ctx, `
			UPDATE laksaComplaints
			SET status = CASE WHEN status IN ('pending','processing') THEN 'awaitingOperator' ELSE status END,
			    reviewReason = 'Inferensi otomatis gagal; memerlukan tinjauan manual petugas.',
			    operatorStartedAt = COALESCE(operatorStartedAt, now()),
			    updatedAt = now()
			WHERE id = $1`, j.complaintID)
		_ = recordAuditEvent(ctx, tx, j.complaintID, "inference_job", &j.jobID, "inference_failed", "worker", "system", &j.municipalityID,
			map[string]any{"status": "running"}, map[string]any{"status": "failed"}, map[string]any{"error": reason},
		)
	}
	return tx.Commit(ctx)
}

func (w *workflow) recoverInferenceJobs(ctx context.Context) error {
	// Recover expired leases
	_, err := w.db.Exec(ctx, `
		UPDATE complaint_inference_jobs
		SET status = CASE WHEN attempts >= max_attempts THEN 'failed' ELSE 'retrying' END,
		    last_error = CASE WHEN attempts >= max_attempts THEN 'Inference job lease expired' ELSE last_error END,
		    lease_id = NULL,
		    lease_until = NULL,
		    updated_at = now()
		WHERE status = 'running' AND lease_until < now()`)
	if err != nil {
		return err
	}
	rows, err := w.db.Query(ctx, `
		SELECT id::text
		FROM complaint_inference_jobs
		WHERE status IN ('queued','retrying') AND next_run_at <= now()
		ORDER BY next_run_at ASC, created_at ASC
		LIMIT 100`)
	if err != nil {
		return err
	}
	defer rows.Close()
	ids := []string{}
	for rows.Next() {
		var id string
		if rows.Scan(&id) == nil {
			ids = append(ids, id)
		}
	}
	for _, id := range ids {
		if err = w.enqueueInferenceJob(ctx, id); err != nil {
			return err
		}
	}
	return nil
}

func (w *workflow) runWorker(ctx context.Context, logger *slog.Logger) {
	absaDone := make(chan struct{})
	go func() {
		defer close(absaDone)
		w.runFeedbackABSAWorkerPool(ctx, logger)
	}()
	defer func() {
		<-absaDone
	}()

	nextRecovery := time.Time{}
	for ctx.Err() == nil {
		if w.redis != nil {
			_ = w.redis.Set(ctx, "laksa:worker:heartbeat", time.Now().UTC().Format(time.RFC3339), 45*time.Second).Err()
		}
		if time.Now().After(nextRecovery) {
			if err := w.recoverInferenceJobs(ctx); err != nil {
				logger.Error("inference outbox recovery failed", "error", err)
			}
			nextRecovery = time.Now().Add(10 * time.Second)
		}
		items, err := w.redis.BRPop(ctx, 5*time.Second, inferenceJobQueueKey, queueKey).Result()
		if err != nil {
			if !errors.Is(err, redis.Nil) && ctx.Err() == nil {
				logger.Error("queue read failed", "error", err)
				time.Sleep(time.Second)
			}
			continue
		}
		if len(items) != 2 {
			continue
		}
		jobID := items[1]
		_ = w.redis.Del(ctx, "laksa:job_queued:"+jobID).Err()
		_ = w.redis.Del(ctx, "laksa:queued:"+jobID).Err()
		if _, err = uuid.Parse(jobID); err != nil {
			continue
		}
		lease := uuid.NewString()
		j, err := w.claimInferenceJob(ctx, jobID, lease)
		if err != nil {
			logger.Error("claim inference job failed", "error", err)
			continue
		}
		if j == nil {
			continue
		}
		jobCtx, cancel := context.WithTimeout(ctx, 4*time.Minute)
		err = w.processInferenceJob(jobCtx, j, lease)
		cancel()
		if err != nil {
			logger.Warn("inference job failed", "jobId", j.jobID, "complaintId", j.complaintID, "error", fmt.Sprintf("%v", err))
			retryCtx, retryCancel := context.WithTimeout(ctx, 10*time.Second)
			if retryErr := w.retryInferenceJob(retryCtx, j, lease, err.Error()); retryErr != nil {
				logger.Error("retry scheduling failed", "error", retryErr)
			}
			retryCancel()
		}
	}
}
