package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type verifyComplaintInput struct {
	Decision          string `json:"decision"` // approve | reject
	Reason            string `json:"reason"`
	RejectionCategory string `json:"rejectionCategory"`
	ExpectedUpdatedAt string `json:"expectedUpdatedAt"`
}

type assignOPDInput struct {
	Agency            string `json:"agency"`
	Note              string `json:"note"`
	ExpectedUpdatedAt string `json:"expectedUpdatedAt"`
}

type returnAssignmentInput struct {
	Reason string `json:"reason"`
}

type submitResolutionInput struct {
	ResolutionNote string   `json:"resolutionNote"`
	EvidenceIDs    []string `json:"evidenceIds"`
}

type verifyResolutionInput struct {
	Decision          string `json:"decision"` // approve | request_revision | close
	Note              string `json:"note"`
	ExpectedUpdatedAt string `json:"expectedUpdatedAt"`
}

func matchExpectedUpdatedAt(raw string, actual time.Time) (bool, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return true, nil
	}
	expTs, err := time.Parse(time.RFC3339Nano, trimmed)
	if err != nil {
		expTs, err = time.Parse(time.RFC3339, trimmed)
	}
	if err != nil {
		return false, err
	}
	diff := actual.Sub(expTs)
	if diff < 0 {
		diff = -diff
	}
	return diff <= time.Millisecond, nil
}

func (w *workflow) verifyComplaintHandler(rw http.ResponseWriter, r *http.Request) {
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
	var input verifyComplaintInput
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 8192))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&input); err != nil {
		http.Error(rw, "invalid verification payload", http.StatusBadRequest)
		return
	}
	input.Reason = strings.TrimSpace(input.Reason)
	if input.Decision != "approve" && input.Decision != "reject" {
		http.Error(rw, "decision must be approve or reject", http.StatusBadRequest)
		return
	}
	action := actionVerifyComplaint
	targetStage := stagePendingDisposition
	targetStatus := "awaitingOperator"
	if input.Decision == "reject" {
		action = actionRejectComplaint
		targetStage = stageRejected
		targetStatus = "rejected"
		if input.Reason == "" {
			http.Error(rw, "reason is mandatory when rejecting a complaint", http.StatusBadRequest)
			return
		}
	}
	if err := authorizeStaffComplaintAction(viewer.StaffScope, munID, agencyID, action); err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var prevStage string
	var updatedAt time.Time
	if err = tx.QueryRow(r.Context(), `SELECT workflow_stage, updatedAt FROM laksaComplaints WHERE id=$1 FOR UPDATE`, complaintID).Scan(&prevStage, &updatedAt); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if okTS, errTS := matchExpectedUpdatedAt(input.ExpectedUpdatedAt, updatedAt); errTS != nil {
		http.Error(rw, "invalid expectedUpdatedAt", http.StatusBadRequest)
		return
	} else if !okTS {
		http.Error(rw, "konflik pembaruan: status pengaduan telah berubah, silakan muat ulang sebelum memverifikasi", http.StatusConflict)
		return
	}
	if prevStage != stagePendingVerification {
		http.Error(rw, "complaint is not awaiting verification (current stage: "+prevStage+")", http.StatusConflict)
		return
	}
	if !canTransitionWorkflow(prevStage, targetStage) {
		http.Error(rw, "invalid workflow transition from "+prevStage+" to "+targetStage, http.StatusConflict)
		return
	}
	var reasonPtr *string
	if input.Reason != "" {
		reasonPtr = &input.Reason
	}
	if _, err = tx.Exec(r.Context(), `
		UPDATE laksaComplaints
		SET workflow_stage = $2, status = $3, rejected_reason = $4,
		    verified_by = $5, verified_at = now(), updatedAt = now()
		WHERE id = $1`, complaintID, targetStage, targetStatus, reasonPtr, viewer.Identity.Subject); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	_ = recordAuditEvent(r.Context(), tx, complaintID, "complaint", &complaintID, "complaint_"+input.Decision+"d",
		viewer.Identity.Subject, viewer.StaffScope.PrimaryRole, &munID,
		map[string]any{"workflowStage": prevStage},
		map[string]any{"workflowStage": targetStage},
		map[string]any{"reason": input.Reason, "rejectionCategory": strings.TrimSpace(input.RejectionCategory)},
	)
	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	if w.sla != nil && input.Decision == "approve" {
		_, _, _ = w.sla.applyAction(r.Context(), complaintID, slaActionRequest{
			Action:         "complete_verification",
			Reason:         input.Reason,
			Actor:          viewer.Identity.Subject,
			IdempotencyKey: "verify:" + complaintID,
		})
	}

	verMsg := "Pengaduan lolos verifikasi dan menunggu disposisi OPD."
	if input.Decision == "reject" {
		verMsg = "Pengaduan ditolak: " + input.Reason
	}
	w.emitSystemMessage(r.Context(), appendMessageParams{
		ComplaintID:       complaintID,
		MunicipalityID:    munID,
		MessageType:       "statusUpdated",
		Visibility:        "public_participants",
		SenderSubject:     viewer.Identity.Subject,
		SenderRole:        viewer.StaffScope.PrimaryRole,
		SenderDisplayName: "Operator Verifikator",
		Body:              verMsg,
		StructuredPayload: map[string]any{"workflowStage": targetStage, "reason": input.Reason},
	})

	writeJSON(rw, http.StatusOK, map[string]any{"complaintId": complaintID, "workflowStage": targetStage})
}

func (w *workflow) assignOPDHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, munID, _, curAgencyID, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil || !viewer.IsStaff {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if err := authorizeStaffComplaintAction(viewer.StaffScope, munID, curAgencyID, actionAssignOPD); err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	var input assignOPDInput
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 8192))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&input); err != nil {
		http.Error(rw, "invalid assignment payload", http.StatusBadRequest)
		return
	}
	input.Agency = strings.TrimSpace(input.Agency)
	if input.Agency == "" {
		http.Error(rw, "agency is required", http.StatusBadRequest)
		return
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var agencyID string
	err = tx.QueryRow(r.Context(), `SELECT id::text FROM laksaAgencies WHERE label=$1 AND enabled`, input.Agency).Scan(&agencyID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.Error(rw, "unknown or disabled agency", http.StatusBadRequest)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	var prevStage string
	var prevCat, prevAssignID *string
	var updatedAt time.Time
	err = tx.QueryRow(r.Context(), `
		SELECT workflow_stage, categoryLabel, current_assignment_id::text, updatedAt
		FROM laksaComplaints
		WHERE id = $1
		FOR UPDATE`, complaintID).Scan(&prevStage, &prevCat, &prevAssignID, &updatedAt)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if okTS, errTS := matchExpectedUpdatedAt(input.ExpectedUpdatedAt, updatedAt); errTS != nil {
		http.Error(rw, "invalid expectedUpdatedAt", http.StatusBadRequest)
		return
	} else if !okTS {
		http.Error(rw, "konflik pembaruan: data pengaduan telah berubah, silakan muat ulang sebelum disposisi", http.StatusConflict)
		return
	}
	if prevStage != stagePendingDisposition && prevStage != stagePendingVerification && prevStage != stagePendingOPDAcceptance {
		http.Error(rw, "complaint is not eligible for OPD assignment in stage "+prevStage, http.StatusConflict)
		return
	}

	var hadPriorAssignment bool
	_ = tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM complaint_assignments WHERE complaint_id=$1)`, complaintID).Scan(&hadPriorAssignment)

	if prevAssignID != nil {
		_, _ = tx.Exec(r.Context(), `
			UPDATE complaint_assignments
			SET status = CASE WHEN status = 'pending_acceptance' OR status = 'accepted' THEN 'reassigned' ELSE status END,
			    updated_at = now()
			WHERE id = $1`, *prevAssignID)
	}

	assignID := uuid.NewString()
	if _, err = tx.Exec(r.Context(), `
		INSERT INTO complaint_assignments (
			id, complaint_id, agency_id, agency_label, assigned_by_subject, assigned_by_role, status, assignment_note
		) VALUES ($1,$2,$3,$4,$5,$6,'pending_acceptance',$7)`,
		assignID, complaintID, agencyID, input.Agency, viewer.Identity.Subject, viewer.StaffScope.PrimaryRole, strings.TrimSpace(input.Note),
	); err != nil {
		http.Error(rw, "failed to create assignment", http.StatusServiceUnavailable)
		return
	}

	// Ensure categoryLabel satisfies laksaComplaints forwarded constraint
	fallbackCat := "Lainnya"
	if prevCat == nil || *prevCat == "" {
		var sugCat *string
		_ = tx.QueryRow(r.Context(), `SELECT suggestedCategory FROM laksaComplaints WHERE id=$1`, complaintID).Scan(&sugCat)
		if sugCat != nil && *sugCat != "" {
			fallbackCat = *sugCat
		}
		_, _ = tx.Exec(r.Context(), `UPDATE laksaComplaints SET categoryLabel=$2 WHERE id=$1 AND categoryLabel IS NULL`, complaintID, fallbackCat)
	}

	assignedOPDStaff, _ := pickLeastLoadedOPDStaff(r.Context(), tx, agencyID)

	if _, err = tx.Exec(r.Context(), `
		UPDATE laksaComplaints
		SET status = 'forwarded',
		    workflow_stage = 'pending_opd_acceptance',
		    agencyId = $2,
		    current_assignment_id = $3,
		    assigned_opd_staff_subject = $4,
		    opd_staff_assigned_at = CASE WHEN $4::text IS NOT NULL THEN now() ELSE NULL END,
		    forwardedAt = COALESCE(forwardedAt, now()),
		    updatedAt = now()
		WHERE id = $1`, complaintID, agencyID, assignID, assignedOPDStaff); err != nil {
		http.Error(rw, "failed to update complaint assignment", http.StatusServiceUnavailable)
		return
	}

	_, _ = tx.Exec(r.Context(), `INSERT INTO laksaComplaintEvents(complaintId, eventType, actor, details) VALUES($1, 'operatorForwarded', $2, jsonb_build_object('agency',$3::text,'assignmentId',$4::text))`, complaintID, viewer.Identity.Subject, input.Agency, assignID)

	if err = recordAuditEvent(r.Context(), tx, complaintID, "assignment", &assignID, "opd_assigned",
		viewer.Identity.Subject, viewer.StaffScope.PrimaryRole, &munID,
		map[string]any{"workflowStage": prevStage},
		map[string]any{"workflowStage": stagePendingOPDAcceptance, "agencyId": agencyID, "agencyLabel": input.Agency, "assignmentId": assignID},
		map[string]any{"note": input.Note, "redistribution": hadPriorAssignment, "slaReset": false},
	); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	// SLA integration: first distribution starts OPD clock; redistribution uses reassign_opd preserving original_due_at and due_at!
	var slaSummary *complaintSLASummary
	if w.sla != nil {
		if !hadPriorAssignment {
			slaSummary, _ = w.sla.onDistributedToLiaison(r.Context(), complaintID, "", &agencyID, &input.Agency, time.Now().UTC(), viewer.Identity.Subject, "assign:"+assignID)
		} else {
			slaSummary, _, _ = w.sla.applyAction(r.Context(), complaintID, slaActionRequest{
				Action:         "reassign_opd",
				AgencyID:       &agencyID,
				AgencyLabel:    &input.Agency,
				Reason:         input.Note,
				Actor:          viewer.Identity.Subject,
				IdempotencyKey: "reassign:" + assignID,
			})
		}
		if slaSummary != nil && len(slaSummary.ActiveClocks) > 0 {
			earliest := slaSummary.ActiveClocks[0].DueAt
			for _, clk := range slaSummary.ActiveClocks[1:] {
				if clk.DueAt.Before(earliest) {
					earliest = clk.DueAt
				}
			}
			_, _ = w.db.Exec(r.Context(), `UPDATE laksaComplaints SET slaDueAt=$2 WHERE id=$1`, complaintID, earliest)
		}
	}

	if w.wsHub != nil {
		w.wsHub.publish(r.Context(), complaintID, realtimeEvent{
			EventType:   "participant.scopeChanged",
			ComplaintID: complaintID,
			Visibility:  "internal_only",
			Payload:     map[string]any{"agencyId": agencyID, "agencyLabel": input.Agency},
			OccurredAt:  time.Now().UTC(),
		})
	}
	w.emitSystemMessage(r.Context(), appendMessageParams{
		ComplaintID:       complaintID,
		MunicipalityID:    munID,
		MessageType:       "assignmentUpdated",
		Visibility:        "public_participants",
		SenderSubject:     viewer.Identity.Subject,
		SenderRole:        viewer.StaffScope.PrimaryRole,
		SenderDisplayName: "Operator Disposisi",
		Body:              "Pengaduan didisposisikan ke " + input.Agency + " (tenggat SLA historis dipertahankan).",
		StructuredPayload: map[string]any{"assignmentId": assignID, "agencyId": agencyID, "agencyLabel": input.Agency, "workflowStage": stagePendingOPDAcceptance, "redistribution": hadPriorAssignment},
	})

	var assignedOPDStaffName *string
	if assignedOPDStaff != nil {
		var tmpName string
		if w.db.QueryRow(r.Context(), `SELECT full_name FROM government_operator_profiles WHERE identity_subject=$1`, *assignedOPDStaff).Scan(&tmpName) == nil && tmpName != "" {
			assignedOPDStaffName = &tmpName
		}
	}

	writeJSON(rw, http.StatusCreated, map[string]any{
		"assignmentId":            assignID,
		"complaintId":             complaintID,
		"agencyId":                agencyID,
		"agencyLabel":             input.Agency,
		"workflowStage":           stagePendingOPDAcceptance,
		"assignedOpdStaffSubject": assignedOPDStaff,
		"assignedOpdStaffName":    assignedOPDStaffName,
		"noEligibleOpdOfficer":    assignedOPDStaff == nil,
		"slaSummary":              slaSummary,
	})
}

func (w *workflow) acceptAssignmentHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	assignID := r.PathValue("assignmentId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	if _, err := uuid.Parse(assignID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, munID, _, curAgencyID, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil || !viewer.IsStaff {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if err := authorizeStaffComplaintAction(viewer.StaffScope, munID, curAgencyID, actionAcceptAssignment); err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var st, agID string
	err = tx.QueryRow(r.Context(), `
		SELECT status, agency_id::text
		FROM complaint_assignments
		WHERE id = $1 AND complaint_id = $2
		FOR UPDATE`, assignID, complaintID).Scan(&st, &agID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if agID != viewer.StaffScope.AgencyID {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if st != "pending_acceptance" {
		http.Error(rw, "assignment is not pending acceptance", http.StatusConflict)
		return
	}

	if _, err = tx.Exec(r.Context(), `
		UPDATE complaint_assignments
		SET status='accepted', responded_by_subject=$2, responded_at=now(), updated_at=now()
		WHERE id=$1`, assignID, viewer.Identity.Subject); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if _, err = tx.Exec(r.Context(), `
		UPDATE laksaComplaints
		SET workflow_stage='in_progress', responsible_officer_subject=$2, updatedAt=now()
		WHERE id=$1`, complaintID, viewer.Identity.Subject); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	_ = recordAuditEvent(r.Context(), tx, complaintID, "assignment", &assignID, "assignment_accepted",
		viewer.Identity.Subject, viewer.StaffScope.PrimaryRole, &munID,
		map[string]any{"workflowStage": stagePendingOPDAcceptance, "assignmentStatus": "pending_acceptance"},
		map[string]any{"workflowStage": stageInProgress, "assignmentStatus": "accepted"},
		nil,
	)
	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	w.emitSystemMessage(r.Context(), appendMessageParams{
		ComplaintID:       complaintID,
		MunicipalityID:    munID,
		MessageType:       "assignmentUpdated",
		Visibility:        "public_participants",
		SenderSubject:     viewer.Identity.Subject,
		SenderRole:        viewer.StaffScope.PrimaryRole,
		SenderDisplayName: viewer.StaffScope.AgencyLabel,
		Body:              "OPD menerima penugasan dan mulai memproses pengaduan.",
		StructuredPayload: map[string]any{"assignmentId": assignID, "assignmentStatus": "accepted", "workflowStage": stageInProgress},
	})
	writeJSON(rw, http.StatusOK, map[string]any{"assignmentId": assignID, "complaintId": complaintID, "workflowStage": stageInProgress, "assignmentStatus": "accepted"})
}

func (w *workflow) returnAssignmentHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	assignID := r.PathValue("assignmentId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	if _, err := uuid.Parse(assignID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, munID, _, curAgencyID, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil || !viewer.IsStaff {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if err := authorizeStaffComplaintAction(viewer.StaffScope, munID, curAgencyID, actionReturnAssignment); err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	var input returnAssignmentInput
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 8192))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&input); err != nil {
		http.Error(rw, "invalid return payload", http.StatusBadRequest)
		return
	}
	input.Reason = strings.TrimSpace(input.Reason)
	if input.Reason == "" {
		http.Error(rw, "reason is mandatory when returning an OPD assignment", http.StatusBadRequest)
		return
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var st, agID, agLabel string
	err = tx.QueryRow(r.Context(), `
		SELECT status, agency_id::text, agency_label
		FROM complaint_assignments
		WHERE id = $1 AND complaint_id = $2
		FOR UPDATE`, assignID, complaintID).Scan(&st, &agID, &agLabel)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if agID != viewer.StaffScope.AgencyID {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if st != "pending_acceptance" && st != "accepted" {
		http.Error(rw, "assignment cannot be returned in status "+st, http.StatusConflict)
		return
	}

	if _, err = tx.Exec(r.Context(), `
		UPDATE complaint_assignments
		SET status='returned', return_reason=$2, responded_by_subject=$3, responded_at=now(), updated_at=now()
		WHERE id=$1`, assignID, input.Reason, viewer.Identity.Subject); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	// Distinct from complaint rejection: complaint returns to operator disposition!
	if _, err = tx.Exec(r.Context(), `
		UPDATE laksaComplaints
		SET status='awaitingOperator', workflow_stage='pending_disposition', agencyId=NULL,
		    current_assignment_id=NULL, reviewReason=$2, updatedAt=now()
		WHERE id=$1`, complaintID, "Dikembalikan OPD ("+agLabel+"): "+input.Reason); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	_ = recordAuditEvent(r.Context(), tx, complaintID, "assignment", &assignID, "assignment_returned",
		viewer.Identity.Subject, viewer.StaffScope.PrimaryRole, &munID,
		map[string]any{"workflowStage": stagePendingOPDAcceptance, "agencyLabel": agLabel},
		map[string]any{"workflowStage": stagePendingDisposition, "assignmentStatus": "returned", "complaintRejected": false},
		map[string]any{"reason": input.Reason, "slaReset": false},
	)
	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	if w.sla != nil {
		_, _, _ = w.sla.applyAction(r.Context(), complaintID, slaActionRequest{
			Action:         "opd_return",
			Reason:         input.Reason,
			Actor:          viewer.Identity.Subject,
			IdempotencyKey: "opd_return:" + assignID,
		})
	}
	if w.wsHub != nil {
		w.wsHub.publish(r.Context(), complaintID, realtimeEvent{
			EventType:   "participant.scopeChanged",
			ComplaintID: complaintID,
			Visibility:  "internal_only",
			Payload:     map[string]any{"returnedByAgency": agLabel, "workflowStage": stagePendingDisposition},
			OccurredAt:  time.Now().UTC(),
		})
	}
	w.emitSystemMessage(r.Context(), appendMessageParams{
		ComplaintID:       complaintID,
		MunicipalityID:    munID,
		MessageType:       "assignmentUpdated",
		Visibility:        "public_participants",
		SenderSubject:     viewer.Identity.Subject,
		SenderRole:        viewer.StaffScope.PrimaryRole,
		SenderDisplayName: agLabel,
		Body:              "Penugasan dikembalikan oleh " + agLabel + " ke Operator untuk redistribusi (" + input.Reason + ").",
		StructuredPayload: map[string]any{"assignmentId": assignID, "assignmentStatus": "returned", "workflowStage": stagePendingDisposition, "complaintRejected": false},
	})

	writeJSON(rw, http.StatusOK, map[string]any{
		"assignmentId":      assignID,
		"complaintId":       complaintID,
		"assignmentStatus":  "returned",
		"workflowStage":     stagePendingDisposition,
		"complaintRejected": false,
	})
}

func (w *workflow) uploadResolutionEvidenceHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, munID, _, curAgencyID, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if err != nil || !viewer.IsStaff {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if err := authorizeStaffComplaintAction(viewer.StaffScope, munID, curAgencyID, actionSubmitResolution); err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if w.photos == nil {
		http.Error(rw, "storage unavailable", http.StatusServiceUnavailable)
		return
	}

	r.Body = http.MaxBytesReader(rw, r.Body, maxPhotoBytes+(1<<18))
	if err := r.ParseMultipartForm(maxPhotoBytes + 1<<16); err != nil {
		http.Error(rw, "invalid upload", http.StatusBadRequest)
		return
	}
	defer r.MultipartForm.RemoveAll()
	file, header, err := r.FormFile("file")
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
	evID := uuid.NewString()
	objKey := "resolution/" + complaintID + "/" + evID
	fileName := filepath.Base(strings.TrimSpace(header.Filename))
	if fileName == "" || fileName == "." {
		fileName = "bukti-penyelesaian"
	}
	sha := sha256Hex(data)
	if err := w.photos.put(r.Context(), objKey, data, mime); err != nil {
		http.Error(rw, "storage unavailable", http.StatusBadGateway)
		return
	}

	var ev evidenceDTO
	err = w.db.QueryRow(r.Context(), `
		INSERT INTO complaint_evidence (
			id, complaint_id, source_type, object_key, file_name,
			mime_type, size_bytes, sha256_hex, uploaded_by, is_original, is_accepted
		) VALUES ($1,$2,'resolution_evidence',$3,$4,$5,$6,$7,$8,false,true)
		RETURNING id::text, source_type, source_ref_id::text, file_name, mime_type, size_bytes, sha256_hex, uploaded_by, is_original, is_accepted, created_at`,
		evID, complaintID, objKey, fileName, mime, int64(len(data)), sha, viewer.Identity.Subject,
	).Scan(&ev.EvidenceID, &ev.SourceType, &ev.SourceRefID, &ev.FileName, &ev.MimeType, &ev.SizeBytes, &ev.SHA256Hex, &ev.UploadedBy, &ev.IsOriginal, &ev.IsAccepted, &ev.CreatedAt)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	writeJSON(rw, http.StatusCreated, ev)
}

func (w *workflow) submitResolutionHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, munID, _, curAgencyID, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if err != nil || !viewer.IsStaff {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if err := authorizeStaffComplaintAction(viewer.StaffScope, munID, curAgencyID, actionSubmitResolution); err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	var input submitResolutionInput
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 16384))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&input); err != nil {
		http.Error(rw, "invalid resolution payload", http.StatusBadRequest)
		return
	}
	input.ResolutionNote = strings.TrimSpace(input.ResolutionNote)
	if input.ResolutionNote == "" {
		http.Error(rw, "resolutionNote is required", http.StatusBadRequest)
		return
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var prevStage string
	var assignID *string
	if err = tx.QueryRow(r.Context(), `SELECT workflow_stage, current_assignment_id::text FROM laksaComplaints WHERE id=$1 FOR UPDATE`, complaintID).Scan(&prevStage, &assignID); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if prevStage != stageInProgress && prevStage != stagePendingOPDAcceptance {
		http.Error(rw, "complaint is not in progress", http.StatusConflict)
		return
	}

	if assignID != nil {
		evJSON, _ := json.Marshal(input.EvidenceIDs)
		_, _ = tx.Exec(r.Context(), `
			UPDATE complaint_assignments
			SET status='completed', resolution_note=$2, resolution_evidence_ids=$3::jsonb, updated_at=now()
			WHERE id=$1`, *assignID, input.ResolutionNote, string(evJSON))
	}

	if _, err = tx.Exec(r.Context(), `
		UPDATE laksaComplaints
		SET workflow_stage='pending_resolution_review', updatedAt=now()
		WHERE id=$1`, complaintID); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	_ = recordAuditEvent(r.Context(), tx, complaintID, "complaint", &complaintID, "resolution_submitted",
		viewer.Identity.Subject, viewer.StaffScope.PrimaryRole, &munID,
		map[string]any{"workflowStage": prevStage},
		map[string]any{"workflowStage": stagePendingResolutionReview},
		map[string]any{"resolutionNote": input.ResolutionNote, "evidenceIds": input.EvidenceIDs},
	)
	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	if w.sla != nil {
		_, _, _ = w.sla.applyAction(r.Context(), complaintID, slaActionRequest{
			Action:         "submit_opd_response",
			Reason:         input.ResolutionNote,
			Actor:          viewer.Identity.Subject,
			IdempotencyKey: "submit_res:" + complaintID + ":" + time.Now().UTC().Format("20060102150405.000000"),
		})
	}
	w.emitSystemMessage(r.Context(), appendMessageParams{
		ComplaintID:       complaintID,
		MunicipalityID:    munID,
		MessageType:       "resolutionSubmitted",
		Visibility:        "public_participants",
		SenderSubject:     viewer.Identity.Subject,
		SenderRole:        viewer.StaffScope.PrimaryRole,
		SenderDisplayName: viewer.StaffScope.AgencyLabel,
		Body:              "OPD mengajukan laporan penyelesaian: " + input.ResolutionNote,
		StructuredPayload: map[string]any{"workflowStage": stagePendingResolutionReview, "resolutionNote": input.ResolutionNote, "evidenceIds": input.EvidenceIDs},
	})

	writeJSON(rw, http.StatusOK, map[string]any{"complaintId": complaintID, "workflowStage": stagePendingResolutionReview})
}

func (w *workflow) verifyResolutionHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, munID, _, curAgencyID, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if err != nil || !viewer.IsStaff {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if err := authorizeStaffComplaintAction(viewer.StaffScope, munID, curAgencyID, actionVerifyResolution); err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	var input verifyResolutionInput
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 8192))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&input); err != nil {
		http.Error(rw, "invalid verify resolution payload", http.StatusBadRequest)
		return
	}
	input.Note = strings.TrimSpace(input.Note)

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var prevStage string
	var updatedAt time.Time
	if err = tx.QueryRow(r.Context(), `SELECT workflow_stage, updatedAt FROM laksaComplaints WHERE id=$1 FOR UPDATE`, complaintID).Scan(&prevStage, &updatedAt); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if okTS, errTS := matchExpectedUpdatedAt(input.ExpectedUpdatedAt, updatedAt); errTS != nil {
		http.Error(rw, "invalid expectedUpdatedAt", http.StatusBadRequest)
		return
	} else if !okTS {
		http.Error(rw, "konflik pembaruan: status penyelesaian telah berubah, silakan muat ulang", http.StatusConflict)
		return
	}

	var nextStage, nextStatus string
	switch input.Decision {
	case "approve":
		if prevStage != stagePendingResolutionReview {
			http.Error(rw, "complaint must be pending_resolution_review to approve resolution", http.StatusConflict)
			return
		}
		nextStage = stageResolved
		nextStatus = "resolved"
	case "close":
		if prevStage != stageResolved && prevStage != stagePendingResolutionReview {
			http.Error(rw, "complaint must be resolved before closing", http.StatusConflict)
			return
		}
		nextStage = stageClosed
		nextStatus = "closed"
	case "request_revision":
		if prevStage != stagePendingResolutionReview {
			http.Error(rw, "complaint is not awaiting resolution verification", http.StatusConflict)
			return
		}
		if input.Note == "" {
			http.Error(rw, "revision reason note is mandatory", http.StatusBadRequest)
			return
		}
		nextStage = stageInProgress
		nextStatus = "forwarded"
	default:
		http.Error(rw, "decision must be approve, request_revision, or close", http.StatusBadRequest)
		return
	}

	if _, err = tx.Exec(r.Context(), `
		UPDATE laksaComplaints
		SET workflow_stage = $2, status = $3,
		    resolved_at = CASE WHEN $2 IN ('resolved','closed') THEN COALESCE(resolved_at, now()) ELSE resolved_at END,
		    closed_at = CASE WHEN $2 = 'closed' THEN COALESCE(closed_at, now()) ELSE closed_at END,
		    updatedAt = now()
		WHERE id = $1`, complaintID, nextStage, nextStatus); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	_ = recordAuditEvent(r.Context(), tx, complaintID, "complaint", &complaintID, "resolution_"+input.Decision,
		viewer.Identity.Subject, viewer.StaffScope.PrimaryRole, &munID,
		map[string]any{"workflowStage": prevStage},
		map[string]any{"workflowStage": nextStage},
		map[string]any{"note": input.Note},
	)
	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	if w.sla != nil && (nextStage == stageResolved || nextStage == stageClosed) {
		_, _, _ = w.sla.applyAction(r.Context(), complaintID, slaActionRequest{
			Action:         "resolve_substantively",
			Reason:         input.Note,
			Actor:          viewer.Identity.Subject,
			IdempotencyKey: "resolve:" + complaintID,
		})
	} else if w.sla != nil && input.Decision == "request_revision" {
		_, _, _ = w.sla.applyAction(r.Context(), complaintID, slaActionRequest{
			Action:         "request_resolution_revision",
			Reason:         input.Note,
			Actor:          viewer.Identity.Subject,
			IdempotencyKey: "rev_req:" + complaintID + ":" + time.Now().UTC().Format("20060102150405.000000"),
		})
	}
	resBody := "Penyelesaian pengaduan diverifikasi selesai."
	if input.Decision == "close" {
		resBody = "Pengaduan ditutup secara resmi."
	} else if input.Decision == "request_revision" {
		resBody = "Verifikator meminta perbaikan penyelesaian oleh OPD."
	}
	w.emitSystemMessage(r.Context(), appendMessageParams{
		ComplaintID:       complaintID,
		MunicipalityID:    munID,
		MessageType:       "statusUpdated",
		Visibility:        "public_participants",
		SenderSubject:     viewer.Identity.Subject,
		SenderRole:        viewer.StaffScope.PrimaryRole,
		SenderDisplayName: "Verifikator Akhir",
		Body:              resBody,
		StructuredPayload: map[string]any{"workflowStage": nextStage, "note": input.Note},
	})

	writeJSON(rw, http.StatusOK, map[string]any{"complaintId": complaintID, "workflowStage": nextStage})
}

func (w *workflow) listAssignmentsHandler(rw http.ResponseWriter, r *http.Request) {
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
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	rows, err := w.db.Query(r.Context(), `
		SELECT id::text, agency_id::text, agency_label, assigned_by_subject, assigned_by_role,
		       status, assignment_note, responded_by_subject, responded_at, return_reason,
		       resolution_note, resolution_evidence_ids::text, created_at, updated_at
		FROM complaint_assignments
		WHERE complaint_id = $1
		ORDER BY created_at DESC`, complaintID)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()
	list := []map[string]any{}
	for rows.Next() {
		var id, agID, agLabel, bySub, byRole, status, resEvStr string
		var note, respBy, retReason, resNote *string
		var respAt *time.Time
		var cAt, uAt time.Time
		if err := rows.Scan(&id, &agID, &agLabel, &bySub, &byRole, &status, &note, &respBy, &respAt, &retReason, &resNote, &resEvStr, &cAt, &uAt); err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		var resEv []string
		_ = json.Unmarshal([]byte(resEvStr), &resEv)
		item := map[string]any{
			"assignmentId":          id,
			"agencyId":              agID,
			"agencyLabel":           agLabel,
			"status":                status,
			"returnReason":          retReason,
			"resolutionNote":        resNote,
			"resolutionEvidenceIds": resEv,
			"respondedAt":           respAt,
			"createdAt":             cAt,
			"updatedAt":             uAt,
		}
		if viewer.IsStaff {
			item["assignedBySubject"] = bySub
			item["assignedByRole"] = byRole
			item["assignmentNote"] = note
			item["respondedBySubject"] = respBy
		}
		list = append(list, item)
	}
	writeJSON(rw, http.StatusOK, map[string]any{"complaintId": complaintID, "assignments": list})
}

func (w *workflow) listInternalQueueHandler(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok {
		http.Error(rw, "unauthorized", http.StatusUnauthorized)
		return
	}
	if !hasAnyRole(id.RealmAccess.Roles, "operator", "sectionHead", "opdStaff") {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	scope, err := w.loadStaffScope(r.Context(), id)
	if err != nil || !scope.hasAnyRole("operator", "sectionHead", "opdStaff") {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	qParams := r.URL.Query()
	stageFilter := strings.TrimSpace(qParams.Get("stage"))
	quickFilter := strings.TrimSpace(qParams.Get("quickFilter"))
	rfiOnly := qParams.Get("activeRfi") == "true"
	assignedTo := strings.TrimSpace(qParams.Get("assignedTo"))
	searchQ := strings.TrimSpace(qParams.Get("q"))
	categoryFilter := strings.TrimSpace(qParams.Get("category"))
	municipalityFilter := strings.TrimSpace(qParams.Get("municipality"))
	districtFilter := strings.TrimSpace(qParams.Get("district"))
	agencyFilter := strings.TrimSpace(qParams.Get("agency"))
	aiStatusFilter := strings.TrimSpace(qParams.Get("aiStatus"))
	dateFrom := strings.TrimSpace(qParams.Get("dateFrom"))
	dateTo := strings.TrimSpace(qParams.Get("dateTo"))
	slaStatusFilter := strings.TrimSpace(qParams.Get("slaStatus"))
	urgencyFilter := strings.TrimSpace(qParams.Get("urgency"))
	visibilityFilter := strings.TrimSpace(qParams.Get("visibility"))
	unreadOnly := qParams.Get("unreadOnly") == "true"
	pendingActionFilter := strings.TrimSpace(qParams.Get("pendingAction"))
	bboxParam := strings.TrimSpace(qParams.Get("bbox"))
	sortBy := strings.TrimSpace(qParams.Get("sortBy"))
	sortDir := strings.ToLower(strings.TrimSpace(qParams.Get("sortDir")))

	page := 1
	if rawPage, err := strconv.Atoi(strings.TrimSpace(qParams.Get("page"))); err == nil && rawPage > 0 {
		page = rawPage
	}
	pageSize := 50
	if rawSize, err := strconv.Atoi(strings.TrimSpace(qParams.Get("pageSize"))); err == nil && rawSize > 0 {
		pageSize = rawSize
		if pageSize > 200 {
			pageSize = 200
		}
	}

	baseFrom := `
		FROM laksaComplaints c
		LEFT JOIN laksaAgencies a ON a.id = c.agencyId
		LEFT JOIN government_operator_profiles opProf ON opProf.identity_subject = c.assigned_operator_subject
		LEFT JOIN government_operator_profiles opdProf ON opdProf.identity_subject = c.assigned_opd_staff_subject
		LEFT JOIN complaint_conversations conv ON conv.complaint_id = c.id
		LEFT JOIN complaint_message_receipts myRec ON myRec.conversation_id = conv.id AND myRec.participant_subject = $1
		LEFT JOIN LATERAL (
			SELECT m.sender_role
			FROM complaint_messages m
			WHERE m.complaint_id = c.id AND m.is_system = false
			ORDER BY m.seq DESC
			LIMIT 1
		) lastMsg ON true
		LEFT JOIN LATERAL (
			SELECT ca.status, ca.return_reason
			FROM complaint_assignments ca
			WHERE ca.complaint_id = c.id
			ORDER BY ca.created_at DESC
			LIMIT 1
		) latestAssign ON true
		WHERE 1=1`

	args := []any{scope.Subject}
	argIdx := 2
	addArg := func(val any) string {
		placeholder := fmt.Sprintf("$%d", argIdx)
		args = append(args, val)
		argIdx++
		return placeholder
	}

	whereSQL := ""
	if scope.MunicipalityID != "" {
		whereSQL += " AND c.municipalityId = " + addArg(scope.MunicipalityID)
	} else if municipalityFilter != "" && municipalityFilter != "all" {
		if munUUID, ok := municipalityCodeToUUID(municipalityFilter); ok {
			whereSQL += " AND c.municipalityId = " + addArg(munUUID)
		} else if _, err := uuid.Parse(municipalityFilter); err == nil {
			whereSQL += " AND c.municipalityId = " + addArg(municipalityFilter)
		}
	}

	if scope.Roles["opdStaff"] && !scope.hasAnyRole("operator", "sectionHead", "admin") {
		if scope.AgencyID == "" {
			writeJSON(rw, http.StatusOK, map[string]any{
				"complaints": []any{},
				"pagination": map[string]any{"page": page, "pageSize": pageSize, "total": 0, "totalPages": 1},
				"actorScope": map[string]any{
					"primaryRole":      scope.PrimaryRole,
					"roles":            id.RealmAccess.Roles,
					"agencyId":         scope.AgencyID,
					"agencyLabel":      scope.AgencyLabel,
					"municipalityCode": scope.MunicipalityCode,
					"municipalityId":   scope.MunicipalityID,
				},
			})
			return
		}
		whereSQL += " AND c.agencyId = " + addArg(scope.AgencyID)
	}

	if assignedTo == "me" {
		if scope.Roles["opdStaff"] && !scope.hasAnyRole("operator", "sectionHead", "admin") {
			whereSQL += " AND c.assigned_opd_staff_subject = " + addArg(scope.Subject)
		} else {
			whereSQL += " AND c.assigned_operator_subject = " + addArg(scope.Subject)
		}
	}

	if stageFilter != "" && stageFilter != "all" {
		whereSQL += " AND c.workflow_stage = " + addArg(stageFilter)
	}
	if rfiOnly {
		whereSQL += " AND c.active_rfi_count > 0"
	}
	if cond := quickFilterSQLCondition(quickFilter); cond != "" {
		whereSQL += " AND (" + cond + ")"
	}
	if searchQ != "" {
		p := addArg("%" + searchQ + "%")
		whereSQL += fmt.Sprintf(` AND (
			COALESCE(c.official_number, '') ILIKE %s
			OR c.effective_title ILIKE %s
			OR c.title ILIKE %s
			OR c.effective_description ILIKE %s
			OR c.description ILIKE %s
			OR c.effective_district ILIKE %s
			OR COALESCE(c.categoryLabel, c.suggestedCategory, '') ILIKE %s
			OR COALESCE(a.label, c.suggestedAgency, '') ILIKE %s
		)`, p, p, p, p, p, p, p, p)
	}
	if categoryFilter != "" && categoryFilter != "all" {
		p := addArg(categoryFilter)
		whereSQL += fmt.Sprintf(" AND COALESCE(c.categoryLabel, c.suggestedCategory, '') = %s", p)
	}
	if agencyFilter != "" && agencyFilter != "all" {
		if agencyFilter == "__unassigned__" {
			whereSQL += " AND c.agencyId IS NULL"
		} else {
			p := addArg(agencyFilter)
			whereSQL += fmt.Sprintf(" AND COALESCE(a.label, '') = %s", p)
		}
	}
	if districtFilter != "" && districtFilter != "all" {
		p := addArg("%" + districtFilter + "%")
		whereSQL += fmt.Sprintf(" AND COALESCE(NULLIF(c.effective_district, ''), c.district, '') ILIKE %s", p)
	}
	switch aiStatusFilter {
	case "pending":
		whereSQL += ` AND EXISTS (SELECT 1 FROM complaint_inference_jobs j WHERE j.complaint_id = c.id AND j.context_version = c.effective_context_version AND j.status = 'queued')`
	case "processing":
		whereSQL += ` AND EXISTS (SELECT 1 FROM complaint_inference_jobs j WHERE j.complaint_id = c.id AND j.context_version = c.effective_context_version AND j.status IN ('running', 'retrying'))`
	case "completed":
		whereSQL += ` AND EXISTS (SELECT 1 FROM complaint_predictions p WHERE p.complaint_id = c.id AND p.context_version = c.effective_context_version AND p.is_stale = false AND p.execution_status = 'succeeded')`
	case "failed":
		whereSQL += ` AND (EXISTS (SELECT 1 FROM complaint_predictions p WHERE p.complaint_id = c.id AND p.context_version = c.effective_context_version AND p.execution_status = 'failed')
			OR EXISTS (SELECT 1 FROM complaint_inference_jobs j WHERE j.complaint_id = c.id AND j.context_version = c.effective_context_version AND j.status = 'failed'))`
	case "stale":
		whereSQL += ` AND EXISTS (SELECT 1 FROM complaint_predictions p WHERE p.complaint_id = c.id AND (p.is_stale = true OR p.context_version < c.effective_context_version))
			AND NOT EXISTS (SELECT 1 FROM complaint_predictions p2 WHERE p2.complaint_id = c.id AND p2.context_version = c.effective_context_version AND p2.is_stale = false AND p2.execution_status = 'succeeded')`
	case "unavailable":
		whereSQL += ` AND NOT EXISTS (SELECT 1 FROM complaint_predictions p WHERE p.complaint_id = c.id)
			AND NOT EXISTS (SELECT 1 FROM complaint_inference_jobs j WHERE j.complaint_id = c.id AND j.status IN ('queued', 'running', 'retrying'))`
	}
	if dateFrom != "" {
		if t, err := time.Parse("2006-01-02", dateFrom); err == nil {
			whereSQL += " AND c.createdAt >= " + addArg(t)
		}
	}
	if dateTo != "" {
		if t, err := time.Parse("2006-01-02", dateTo); err == nil {
			whereSQL += " AND c.createdAt < " + addArg(t.Add(24*time.Hour))
		}
	}
	if visibilityFilter == "public" {
		whereSQL += " AND c.isPublic = true"
	} else if visibilityFilter == "confidential" {
		whereSQL += " AND c.isPublic = false"
	}
	if unreadOnly {
		whereSQL += " AND GREATEST(0, COALESCE(conv.last_message_seq, 0) - COALESCE(myRec.last_read_seq, 0)) > 0"
	}
	switch slaStatusFilter {
	case "overdue":
		whereSQL += " AND c.workflow_stage NOT IN ('resolved', 'closed', 'rejected') AND c.slaDueAt <= now()"
	case "critical":
		whereSQL += " AND c.workflow_stage NOT IN ('resolved', 'closed', 'rejected') AND c.slaDueAt > now() AND c.slaDueAt <= now() + interval '6 hours'"
	case "approaching":
		whereSQL += " AND c.workflow_stage NOT IN ('resolved', 'closed', 'rejected') AND c.slaDueAt > now() + interval '6 hours' AND c.slaDueAt <= now() + interval '24 hours'"
	case "within_limit":
		whereSQL += " AND c.workflow_stage NOT IN ('resolved', 'closed', 'rejected') AND c.slaDueAt > now() + interval '24 hours'"
	case "not_applicable":
		whereSQL += " AND c.workflow_stage IN ('resolved', 'closed', 'rejected')"
	}
	switch urgencyFilter {
	case "critical":
		whereSQL += " AND c.workflow_stage NOT IN ('resolved', 'closed', 'rejected') AND c.slaDueAt <= now() + interval '6 hours'"
	case "high":
		whereSQL += " AND c.workflow_stage NOT IN ('resolved', 'closed', 'rejected') AND ((c.slaDueAt > now() + interval '6 hours' AND c.slaDueAt <= now() + interval '24 hours') OR c.complaint_type = 'oversight' OR c.priorityScore >= 12)"
	case "normal":
		whereSQL += " AND (c.workflow_stage IN ('resolved', 'closed', 'rejected') OR (c.slaDueAt > now() + interval '24 hours' AND c.complaint_type <> 'oversight' AND c.priorityScore < 12))"
	}
	switch pendingActionFilter {
	case "verify":
		whereSQL += " AND c.workflow_stage = 'pending_verification'"
	case "classify_dispose":
		whereSQL += " AND c.workflow_stage = 'pending_disposition'"
	case "review_rfi":
		whereSQL += " AND EXISTS (SELECT 1 FROM complaint_rfis r WHERE r.complaint_id = c.id AND r.status IN ('responded', 'under_review'))"
	case "redistribute":
		whereSQL += " AND c.workflow_stage = 'pending_disposition' AND COALESCE(latestAssign.status, '') = 'returned'"
	case "review_resolution":
		whereSQL += " AND c.workflow_stage = 'pending_resolution_review'"
	case "reply_chat":
		whereSQL += " AND GREATEST(0, COALESCE(conv.last_message_seq, 0) - COALESCE(myRec.last_read_seq, 0)) > 0"
	}
	if minLng, minLat, maxLng, maxLat, ok := parseBBoxParam(bboxParam); ok {
		pMinLng := addArg(minLng)
		pMaxLng := addArg(maxLng)
		pMinLat := addArg(minLat)
		pMaxLat := addArg(maxLat)
		whereSQL += fmt.Sprintf(` AND COALESCE(c.effective_longitude, c.longitude) BETWEEN %s AND %s AND COALESCE(c.effective_latitude, c.latitude) BETWEEN %s AND %s`, pMinLng, pMaxLng, pMinLat, pMaxLat)
	}

	var totalCount int
	if err := w.db.QueryRow(r.Context(), "SELECT COUNT(*)::int "+baseFrom+whereSQL, args...).Scan(&totalCount); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	orderDir := "ASC"
	if sortDir == "desc" {
		orderDir = "DESC"
	}
	var orderSQL string
	switch sortBy {
	case "sla_due_at":
		orderSQL = fmt.Sprintf(" ORDER BY CASE WHEN c.workflow_stage IN ('resolved','closed','rejected') THEN 1 ELSE 0 END ASC, c.slaDueAt %s, c.createdAt DESC", orderDir)
	case "created_at":
		if sortDir == "" {
			orderDir = "DESC"
		}
		orderSQL = fmt.Sprintf(" ORDER BY c.createdAt %s", orderDir)
	case "updated_at":
		if sortDir == "" {
			orderDir = "DESC"
		}
		orderSQL = fmt.Sprintf(" ORDER BY c.updatedAt %s", orderDir)
	case "priority_score":
		if sortDir == "" {
			orderDir = "DESC"
		}
		orderSQL = fmt.Sprintf(" ORDER BY c.priorityScore %s, c.slaDueAt ASC", orderDir)
	default:
		// Actionable operator states + SLA urgency first (viral score is secondary tie-breaker, never overrides SLA)
		orderSQL = ` ORDER BY
			CASE WHEN c.workflow_stage IN ('resolved', 'closed', 'rejected') THEN 1 ELSE 0 END ASC,
			CASE WHEN c.workflow_stage IN ('pending_verification', 'pending_disposition', 'pending_resolution_review') THEN 0 ELSE 1 END ASC,
			c.slaDueAt ASC,
			c.priorityScore DESC,
			c.createdAt DESC`
	}

	offset := (page - 1) * pageSize
	limitPlaceholder := addArg(pageSize)
	offsetPlaceholder := addArg(offset)

	selectSQL := `
		SELECT c.id::text, COALESCE(c.official_number, ''), c.municipalityId::text,
		       c.title, c.description, c.effective_title, c.effective_description,
		       c.district, c.city, c.effective_district, c.effective_city,
		       c.latitude, c.longitude, c.effective_latitude, c.effective_longitude,
		       c.status, c.workflow_stage, c.effective_context_version,
		       c.categoryLabel, a.id::text, a.label,
		       c.suggestedCategory, c.suggestedAgency, c.suggestionSource, c.score,
		       c.reviewReason, c.current_assignment_id::text, c.active_rfi_count,
		       c.isPublic, c.upvoteCount, c.corroborationCount,
		       c.priorityScore, c.slaDueAt, c.complaint_type,
		       c.assigned_operator_subject, opProf.full_name,
		       c.assigned_opd_staff_subject, opdProf.full_name,
		       GREATEST(0, COALESCE(conv.last_message_seq, 0) - COALESCE(myRec.last_read_seq, 0))::int AS unread_count,
		       EXISTS (SELECT 1 FROM complaint_rfis r WHERE r.complaint_id = c.id AND r.status IN ('responded', 'under_review')) AS has_rfi_response,
		       (c.workflow_stage = 'pending_disposition' AND COALESCE(latestAssign.status, '') = 'returned') AS returned_from_opd,
		       latestAssign.return_reason,
		       c.createdAt, c.updatedAt ` + baseFrom + whereSQL + orderSQL + fmt.Sprintf(" LIMIT %s OFFSET %s", limitPlaceholder, offsetPlaceholder)

	rows, err := w.db.Query(r.Context(), selectSQL, args...)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	now := time.Now().UTC()
	complaints := []map[string]any{}
	for rows.Next() {
		item, scanErr := scanEnrichedQueueComplaint(rows, now)
		if scanErr != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		complaints = append(complaints, item)
	}

	totalPages := (totalCount + pageSize - 1) / pageSize
	if totalPages < 1 {
		totalPages = 1
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"complaints": complaints,
		"pagination": map[string]any{
			"page":       page,
			"pageSize":   pageSize,
			"total":      totalCount,
			"totalPages": totalPages,
		},
		"actorScope": map[string]any{
			"primaryRole":      scope.PrimaryRole,
			"roles":            id.RealmAccess.Roles,
			"agencyId":         scope.AgencyID,
			"agencyLabel":      scope.AgencyLabel,
			"municipalityCode": scope.MunicipalityCode,
			"municipalityId":   scope.MunicipalityID,
		},
	})
}
