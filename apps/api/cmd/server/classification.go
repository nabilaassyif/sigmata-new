package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type triggerReclassificationInput struct {
	TriggerType string `json:"triggerType"` // manual_operator | manual_opd | jurisdiction_review | accepted_rfi_amendment
	Reason      string `json:"reason"`
}

type classificationDecisionInput struct {
	DecisionType      string  `json:"decisionType"` // confirm_ai | override_ai | manual_classification
	Category          string  `json:"category"`
	Agency            string  `json:"agency"`
	PredictionID      *string `json:"predictionId"`
	OverrideReason    string  `json:"overrideReason"`
	ExpectedUpdatedAt string  `json:"expectedUpdatedAt"`
}

func (w *workflow) triggerReclassificationHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, munID, _, agencyID, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil || !viewer.IsStaff {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if err := authorizeStaffComplaintAction(viewer.StaffScope, munID, agencyID, actionTriggerReclassify); err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if err := w.checkReclassificationRateLimit(r.Context(), complaintID, viewer.Identity.Subject); err != nil {
		http.Error(rw, err.Error(), http.StatusTooManyRequests)
		return
	}

	var input triggerReclassificationInput
	if r.Body != nil && r.ContentLength != 0 {
		dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 8192))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&input); err != nil {
			http.Error(rw, "invalid reclassification payload", http.StatusBadRequest)
			return
		}
	}

	trigger := strings.TrimSpace(input.TriggerType)
	if trigger == "" {
		if viewer.StaffScope.Roles["opdStaff"] && !viewer.StaffScope.hasAnyRole("operator", "admin") {
			trigger = "manual_opd"
		} else {
			trigger = "manual_operator"
		}
	}
	switch trigger {
	case "manual_operator", "manual_opd", "jurisdiction_review", "accepted_rfi_amendment":
	default:
		http.Error(rw, "invalid triggerType", http.StatusBadRequest)
		return
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var contextVersion int
	var workflowStage string
	err = tx.QueryRow(r.Context(), `
		SELECT effective_context_version, workflow_stage
		FROM laksaComplaints
		WHERE id = $1
		FOR UPDATE`, complaintID).Scan(&contextVersion, &workflowStage)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if workflowStage == stageClosed || workflowStage == stageRejected {
		http.Error(rw, "cannot reclassify closed or rejected complaint", http.StatusConflict)
		return
	}

	// If an identical active job for the same context version is already queued/running, return it idempotently
	var existingJobID, existingStatus string
	err = tx.QueryRow(r.Context(), `
		SELECT id::text, status
		FROM complaint_inference_jobs
		WHERE complaint_id = $1 AND context_version = $2 AND status IN ('queued','running','retrying')
		ORDER BY created_at DESC
		LIMIT 1`, complaintID, contextVersion).Scan(&existingJobID, &existingStatus)
	if err == nil {
		_ = tx.Commit(r.Context())
		writeJSON(rw, http.StatusAccepted, map[string]any{
			"jobId":          existingJobID,
			"complaintId":    complaintID,
			"contextVersion": contextVersion,
			"status":         existingStatus,
			"deduplicated":   true,
		})
		return
	}

	reqID := uuid.NewString()
	var jobID string
	if err = tx.QueryRow(r.Context(), `
		INSERT INTO complaint_inference_jobs (
			request_id, complaint_id, context_version, trigger_type, requested_by_subject, status
		) VALUES ($1,$2,$3,$4,$5,'queued')
		RETURNING id::text`,
		reqID, complaintID, contextVersion, trigger, viewer.Identity.Subject,
	).Scan(&jobID); err != nil {
		http.Error(rw, "failed to enqueue reclassification", http.StatusServiceUnavailable)
		return
	}

	if err = recordAuditEvent(r.Context(), tx, complaintID, "inference_job", &jobID, "reclassification_requested",
		viewer.Identity.Subject, viewer.StaffScope.PrimaryRole, &munID,
		nil, map[string]any{"jobId": jobID, "contextVersion": contextVersion, "triggerType": trigger},
		map[string]any{"reason": strings.TrimSpace(input.Reason)},
	); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	if w.redis != nil {
		_ = w.enqueueInferenceJob(r.Context(), jobID)
	}

	writeJSON(rw, http.StatusAccepted, map[string]any{
		"jobId":          jobID,
		"requestId":      reqID,
		"complaintId":    complaintID,
		"contextVersion": contextVersion,
		"triggerType":    trigger,
		"status":         "queued",
	})
}

func (w *workflow) listPredictionsHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, _, _, _, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil || !viewer.IsStaff {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	var currentCtxVersion int
	_ = w.db.QueryRow(r.Context(), `SELECT effective_context_version FROM laksaComplaints WHERE id=$1`, complaintID).Scan(&currentCtxVersion)

	pRows, err := w.db.Query(r.Context(), `
		SELECT id::text, job_id::text, request_id, context_version, trigger_type,
		       model_version, engine, predicted_category, predicted_agency,
		       confidence, category_confidence, agency_confidence,
		       resolution_risk_gt7d, resolution_risk_label, alternatives_json::text,
		       inference_latency_ms, execution_status, error_json::text, is_stale, stale_marked_at, created_at
		FROM complaint_predictions
		WHERE complaint_id = $1
		ORDER BY created_at DESC`, complaintID)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer pRows.Close()

	predictions := []map[string]any{}
	for pRows.Next() {
		var id, reqID, trigger, modelVer, engine, execStatus, altStr string
		var jobID, predCat, predAg, riskLabel, errStr *string
		var ctxVer, latency int
		var conf, catConf, agConf, riskProb *float64
		var isStale bool
		var staleAt *time.Time
		var createdAt time.Time
		if err := pRows.Scan(
			&id, &jobID, &reqID, &ctxVer, &trigger, &modelVer, &engine, &predCat, &predAg,
			&conf, &catConf, &agConf, &riskProb, &riskLabel, &altStr,
			&latency, &execStatus, &errStr, &isStale, &staleAt, &createdAt,
		); err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		var alts, errObj any
		_ = json.Unmarshal([]byte(altStr), &alts)
		if errStr != nil {
			_ = json.Unmarshal([]byte(*errStr), &errObj)
		}
		predictions = append(predictions, map[string]any{
			"predictionId":                  id,
			"jobId":                         jobID,
			"requestId":                     reqID,
			"contextVersion":                ctxVer,
			"triggerType":                   trigger,
			"modelVersion":                  modelVer,
			"engine":                        engine,
			"predictedCategory":             predCat,
			"predictedAgency":               predAg,
			"confidence":                    conf,
			"categoryConfidence":            catConf,
			"agencyConfidence":              agConf,
			"resolutionRiskGt7d":            riskProb,
			"resolutionRiskLabel":           riskLabel,
			"statutoryComplianceIndependent": true,
			"alternatives":                  alts,
			"inferenceLatencyMs":            latency,
			"executionStatus":               execStatus,
			"error":                         errObj,
			"isStale":                       isStale || ctxVer < currentCtxVersion,
			"staleMarkedAt":                 staleAt,
			"createdAt":                     createdAt,
			"advisoryOnly":                  true,
		})
	}

	jRows, err := w.db.Query(r.Context(), `
		SELECT id::text, request_id, context_version, trigger_type, requested_by_subject,
		       status, attempts, max_attempts, last_error, prediction_id::text, created_at, updated_at
		FROM complaint_inference_jobs
		WHERE complaint_id = $1
		ORDER BY created_at DESC
		LIMIT 20`, complaintID)
	jobs := []map[string]any{}
	if err == nil {
		defer jRows.Close()
		for jRows.Next() {
			var jid, rID, trig, reqBy, st string
			var ctxVer, att, maxAtt int
			var lastErr, predID *string
			var cAt, uAt time.Time
			if jRows.Scan(&jid, &rID, &ctxVer, &trig, &reqBy, &st, &att, &maxAtt, &lastErr, &predID, &cAt, &uAt) == nil {
				jobs = append(jobs, map[string]any{
					"jobId":              jid,
					"requestId":          rID,
					"contextVersion":     ctxVer,
					"triggerType":        trig,
					"requestedBySubject": reqBy,
					"status":             st,
					"attempts":           att,
					"maxAttempts":        maxAtt,
					"lastError":          lastErr,
					"predictionId":       predID,
					"createdAt":          cAt,
					"updatedAt":          uAt,
				})
			}
		}
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"complaintId":             complaintID,
		"effectiveContextVersion": currentCtxVersion,
		"predictions":             predictions,
		"jobs":                    jobs,
	})
}

func (w *workflow) listClassificationHistoryHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, _, _, _, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil || !viewer.IsStaff {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	rows, err := w.db.Query(r.Context(), `
		SELECT id::text, context_version, prediction_id::text, decision_type,
		       official_category, official_agency_id::text, official_agency_label,
		       previous_category, previous_agency_id::text, override_reason,
		       decided_by_subject, decided_by_role, decided_at
		FROM complaint_classification_history
		WHERE complaint_id = $1
		ORDER BY decided_at DESC`, complaintID)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()
	history := []map[string]any{}
	for rows.Next() {
		var id, decType, offCat, sub, role string
		var ctxVer int
		var predID, offAgID, offAgLabel, prevCat, prevAgID, reason *string
		var decAt time.Time
		if err := rows.Scan(&id, &ctxVer, &predID, &decType, &offCat, &offAgID, &offAgLabel, &prevCat, &prevAgID, &reason, &sub, &role, &decAt); err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		history = append(history, map[string]any{
			"decisionId":          id,
			"contextVersion":      ctxVer,
			"predictionId":        predID,
			"decisionType":        decType,
			"officialCategory":    offCat,
			"officialAgencyId":    offAgID,
			"officialAgencyLabel": offAgLabel,
			"previousCategory":    prevCat,
			"previousAgencyId":    prevAgID,
			"overrideReason":      reason,
			"decidedBySubject":    sub,
			"decidedByRole":       role,
			"decidedAt":           decAt,
		})
	}
	writeJSON(rw, http.StatusOK, map[string]any{"complaintId": complaintID, "history": history})
}

const stalePredictionErrMsg = "prediksi AI tidak valid atau sudah kedaluwarsa terhadap konteks efektif pengaduan saat ini; silakan klasifikasi ulang"

func validatePredictionForDecision(ctx context.Context, tx pgx.Tx, complaintID, predID string, ctxVer int) (int, string) {
	var predComplaintID, execStatus string
	var predCtxVer int
	var isStale bool
	err := tx.QueryRow(ctx, `
		SELECT complaint_id::text, context_version, execution_status, is_stale
		FROM complaint_predictions
		WHERE id = $1
		FOR UPDATE`, predID).Scan(&predComplaintID, &predCtxVer, &execStatus, &isStale)
	if errors.Is(err, pgx.ErrNoRows) {
		return http.StatusNotFound, "prediction not found"
	}
	if err != nil {
		return http.StatusServiceUnavailable, "service unavailable"
	}
	if predComplaintID != complaintID {
		return http.StatusConflict, "prediction does not belong to complaint"
	}
	if isStale || predCtxVer != ctxVer || execStatus != "succeeded" {
		return http.StatusConflict, stalePredictionErrMsg
	}
	return 0, ""
}

func (w *workflow) decideClassificationHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, munID, _, agencyID, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil || !viewer.IsStaff {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	var input classificationDecisionInput
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 16384))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&input); err != nil {
		http.Error(rw, "invalid classification decision", http.StatusBadRequest)
		return
	}
	input.Category = strings.TrimSpace(input.Category)
	input.Agency = strings.TrimSpace(input.Agency)
	input.OverrideReason = strings.TrimSpace(input.OverrideReason)

	if input.DecisionType != "confirm_ai" && input.DecisionType != "override_ai" && input.DecisionType != "manual_classification" {
		http.Error(rw, "decisionType must be confirm_ai, override_ai, or manual_classification", http.StatusBadRequest)
		return
	}
	action := actionConfirmClassification
	if input.DecisionType == "override_ai" {
		action = actionOverrideClassification
		if input.OverrideReason == "" {
			http.Error(rw, "overrideReason is mandatory when overriding AI recommendation", http.StatusBadRequest)
			return
		}
	}
	if err := authorizeStaffComplaintAction(viewer.StaffScope, munID, agencyID, action); err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if input.Category == "" {
		http.Error(rw, "category is required", http.StatusBadRequest)
		return
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var catValid bool
	if err = tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM laksaCategories WHERE label=$1 AND enabled)`, input.Category).Scan(&catValid); err != nil || !catValid {
		http.Error(rw, "unknown or disabled category", http.StatusBadRequest)
		return
	}

	var offAgencyID *string
	var offAgencyLabel *string
	if input.Agency != "" {
		var agID string
		if err = tx.QueryRow(r.Context(), `SELECT id::text FROM laksaAgencies WHERE label=$1 AND enabled`, input.Agency).Scan(&agID); err != nil {
			http.Error(rw, "unknown or disabled agency", http.StatusBadRequest)
			return
		}
		offAgencyID = &agID
		offAgencyLabel = &input.Agency
	}

	var prevStage string
	var prevCat, prevAgID, latestPredID *string
	var ctxVer int
	var updatedAt time.Time
	err = tx.QueryRow(r.Context(), `
		SELECT workflow_stage, categoryLabel, agencyId::text, effective_context_version, latest_prediction_id::text, updatedAt
		FROM laksaComplaints
		WHERE id = $1
		FOR UPDATE`, complaintID).Scan(&prevStage, &prevCat, &prevAgID, &ctxVer, &latestPredID, &updatedAt)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if okTS, errTS := matchExpectedUpdatedAt(input.ExpectedUpdatedAt, updatedAt); errTS != nil {
		http.Error(rw, "invalid expectedUpdatedAt", http.StatusBadRequest)
		return
	} else if !okTS {
		http.Error(rw, "konflik pembaruan: data klasifikasi telah berubah, silakan muat ulang", http.StatusConflict)
		return
	}
	if prevStage == stageClosed || prevStage == stageRejected {
		http.Error(rw, "cannot classify terminal complaint", http.StatusConflict)
		return
	}

	var predIDToStore *string
	explicitPredID := ""
	if input.PredictionID != nil {
		explicitPredID = strings.TrimSpace(*input.PredictionID)
	}
	if explicitPredID != "" {
		if _, err := uuid.Parse(explicitPredID); err != nil {
			http.Error(rw, "invalid predictionId", http.StatusBadRequest)
			return
		}
		if status, msg := validatePredictionForDecision(r.Context(), tx, complaintID, explicitPredID, ctxVer); status != 0 {
			http.Error(rw, msg, status)
			return
		}
		predIDToStore = &explicitPredID
	} else if input.DecisionType == "confirm_ai" {
		if latestPredID == nil || strings.TrimSpace(*latestPredID) == "" {
			http.Error(rw, stalePredictionErrMsg, http.StatusConflict)
			return
		}
		trimmedLatest := strings.TrimSpace(*latestPredID)
		status, msg := validatePredictionForDecision(r.Context(), tx, complaintID, trimmedLatest, ctxVer)
		if status == http.StatusNotFound {
			http.Error(rw, stalePredictionErrMsg, http.StatusConflict)
			return
		}
		if status != 0 {
			http.Error(rw, msg, status)
			return
		}
		predIDToStore = &trimmedLatest
	} else if input.DecisionType == "override_ai" {
		if latestPredID != nil && strings.TrimSpace(*latestPredID) != "" {
			trimmedLatest := strings.TrimSpace(*latestPredID)
			status, msg := validatePredictionForDecision(r.Context(), tx, complaintID, trimmedLatest, ctxVer)
			if status == http.StatusNotFound {
				http.Error(rw, stalePredictionErrMsg, http.StatusConflict)
				return
			}
			if status != 0 {
				http.Error(rw, msg, status)
				return
			}
			predIDToStore = &trimmedLatest
		}
	}

	nextStage := prevStage
	if prevStage == stagePendingVerification {
		nextStage = stagePendingDisposition
	}

	if _, err = tx.Exec(r.Context(), `
		UPDATE laksaComplaints
		SET categoryLabel = $2,
		    workflow_stage = $3,
		    status = CASE WHEN status IN ('pending','processing') THEN 'awaitingOperator' ELSE status END,
		    operatorStartedAt = COALESCE(operatorStartedAt, now()),
		    verified_by = COALESCE(verified_by, $4),
		    verified_at = COALESCE(verified_at, now()),
		    updatedAt = now()
		WHERE id = $1`, complaintID, input.Category, nextStage, viewer.Identity.Subject); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	var reasonPtr *string
	if input.OverrideReason != "" {
		reasonPtr = &input.OverrideReason
	}
	var decisionID string
	if err = tx.QueryRow(r.Context(), `
		INSERT INTO complaint_classification_history (
			complaint_id, context_version, prediction_id, decision_type,
			official_category, official_agency_id, official_agency_label,
			previous_category, previous_agency_id, override_reason,
			decided_by_subject, decided_by_role
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
		RETURNING id::text`,
		complaintID, ctxVer, predIDToStore, input.DecisionType,
		input.Category, offAgencyID, offAgencyLabel,
		prevCat, prevAgID, reasonPtr,
		viewer.Identity.Subject, viewer.StaffScope.PrimaryRole,
	).Scan(&decisionID); err != nil {
		http.Error(rw, "failed to store classification decision", http.StatusServiceUnavailable)
		return
	}

	if err = recordAuditEvent(r.Context(), tx, complaintID, "classification", &decisionID, "classification_decided",
		viewer.Identity.Subject, viewer.StaffScope.PrimaryRole, &munID,
		map[string]any{"category": prevCat, "workflowStage": prevStage},
		map[string]any{"category": input.Category, "intendedAgency": offAgencyLabel, "workflowStage": nextStage, "decisionType": input.DecisionType},
		map[string]any{"overrideReason": input.OverrideReason, "predictionId": predIDToStore, "slaPreserved": true},
	); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	if w.sla != nil && prevStage == stagePendingVerification && nextStage == stagePendingDisposition {
		_, _, _ = w.sla.applyAction(r.Context(), complaintID, slaActionRequest{
			Action:         "complete_verification",
			Reason:         input.OverrideReason,
			Actor:          viewer.Identity.Subject,
			IdempotencyKey: "verify:" + complaintID,
		})
	}

	w.emitSystemMessage(r.Context(), appendMessageParams{
		ComplaintID:       complaintID,
		MunicipalityID:    munID,
		MessageType:       "classificationUpdated",
		Visibility:        "public_participants",
		SenderSubject:     viewer.Identity.Subject,
		SenderRole:        viewer.StaffScope.PrimaryRole,
		SenderDisplayName: "Operator Verifikator",
		Body:              "Kategori resmi ditetapkan: " + input.Category,
		StructuredPayload: map[string]any{"officialCategory": input.Category, "decisionType": input.DecisionType, "workflowStage": nextStage},
	})

	writeJSON(rw, http.StatusOK, map[string]any{
		"decisionId":       decisionID,
		"complaintId":      complaintID,
		"officialCategory": input.Category,
		"intendedAgency":   offAgencyLabel,
		"workflowStage":    nextStage,
		"decisionType":     input.DecisionType,
	})
}
