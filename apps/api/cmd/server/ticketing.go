package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type queryRowRunner interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// pickLeastLoadedOperator chooses the active & available operator with the fewest open complaints
// (preferring the complaint's municipality, with fallback to any active available operator) and oldest assignment timestamp.
func pickLeastLoadedOperator(ctx context.Context, q queryRowRunner, municipalityCode, excludeSubject string) (*string, error) {
	if q == nil {
		return nil, nil
	}
	var subject string
	err := q.QueryRow(ctx, `
		SELECT op.identity_subject
		FROM government_operator_profiles op
		LEFT JOIN laksaComplaints c
			ON c.assigned_operator_subject = op.identity_subject
			AND c.workflow_stage NOT IN ('resolved', 'closed', 'rejected')
		WHERE op.staff_role = 'operator'
		  AND op.account_status = 'active'
		  AND op.is_available = true
		  AND ($1 = '' OR op.identity_subject <> $1)
		  AND ($2 = '' OR op.municipality_code = $2)
		GROUP BY op.identity_subject, op.municipality_code
		ORDER BY
			COUNT(c.id) ASC,
			MAX(c.operator_assigned_at) ASC NULLS FIRST,
			op.identity_subject ASC
		LIMIT 1`,
		strings.TrimSpace(excludeSubject), strings.TrimSpace(municipalityCode),
	).Scan(&subject)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &subject, nil
}

// pickLeastLoadedOPDStaff chooses the active opdStaff member within the assigned agency with the fewest open tickets.
func pickLeastLoadedOPDStaff(ctx context.Context, q queryRowRunner, agencyID string) (*string, error) {
	if q == nil || strings.TrimSpace(agencyID) == "" {
		return nil, nil
	}
	var subject string
	err := q.QueryRow(ctx, `
		SELECT op.identity_subject
		FROM government_operator_profiles op
		LEFT JOIN laksaComplaints c
			ON c.assigned_opd_staff_subject = op.identity_subject
			AND c.workflow_stage NOT IN ('resolved', 'closed', 'rejected')
		WHERE op.staff_role = 'opdStaff'
		  AND op.account_status = 'active'
		  AND op.agency_id = $1::uuid
		GROUP BY op.identity_subject
		ORDER BY
			COUNT(c.id) ASC,
			MAX(c.opd_staff_assigned_at) ASC NULLS FIRST,
			op.identity_subject ASC
		LIMIT 1`,
		strings.TrimSpace(agencyID),
	).Scan(&subject)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &subject, nil
}

func (w *workflow) listAvailableOperatorsHandler(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok {
		http.Error(rw, "unauthorized", http.StatusUnauthorized)
		return
	}
	scope, err := w.loadStaffScope(r.Context(), id)
	if err != nil || !scope.hasAnyRole("operator", "sectionHead") {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	rows, err := w.db.Query(r.Context(), `
		SELECT
			op.identity_subject,
			op.full_name,
			op.email,
			op.employee_number,
			op.municipality_code,
			op.is_available,
			op.availability_updated_at,
			COUNT(c.id) FILTER (WHERE c.workflow_stage NOT IN ('resolved', 'closed', 'rejected'))::int AS active_tickets,
			COUNT(c.id) FILTER (WHERE c.workflow_stage IN ('resolved', 'closed'))::int AS resolved_tickets
		FROM government_operator_profiles op
		LEFT JOIN laksaComplaints c ON c.assigned_operator_subject = op.identity_subject
		WHERE op.staff_role = 'operator'
		  AND op.account_status = 'active'
		  AND ($1 = '' OR op.municipality_code = $1)
		GROUP BY op.identity_subject, op.full_name, op.email, op.employee_number, op.municipality_code, op.is_available, op.availability_updated_at
		ORDER BY op.is_available DESC, active_tickets ASC, op.full_name ASC`, scope.MunicipalityCode)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	operators := []map[string]any{}
	for rows.Next() {
		var sub, fullName, email, munCode string
		var empNum *string
		var isAvail bool
		var availUpdatedAt any
		var activeCnt, resolvedCnt int
		if rows.Scan(&sub, &fullName, &email, &empNum, &munCode, &isAvail, &availUpdatedAt, &activeCnt, &resolvedCnt) != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		operators = append(operators, map[string]any{
			"subject":               sub,
			"fullName":              fullName,
			"email":                 email,
			"employeeNumber":        empNum,
			"municipalityCode":      munCode,
			"isAvailable":           isAvail,
			"availabilityUpdatedAt": availUpdatedAt,
			"activeTicketCount":     activeCnt,
			"resolvedTicketCount":   resolvedCnt,
		})
	}
	writeJSON(rw, http.StatusOK, map[string]any{"operators": operators})
}

func (w *workflow) reassignOperatorHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := strings.TrimSpace(r.PathValue("complaintId"))
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, munID, _, _, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil || !viewer.IsStaff || !viewer.StaffScope.hasAnyRole("operator", "sectionHead") {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	var in struct {
		OperatorSubject string `json:"operatorSubject"`
		Reason          string `json:"reason"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 8192))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil {
		http.Error(rw, "invalid operator assignment payload", http.StatusBadRequest)
		return
	}
	var extra any
	if dec.Decode(&extra) != io.EOF {
		http.Error(rw, "invalid operator assignment payload", http.StatusBadRequest)
		return
	}
	in.OperatorSubject = strings.TrimSpace(in.OperatorSubject)
	in.Reason = strings.TrimSpace(in.Reason)
	if in.OperatorSubject == "" {
		http.Error(rw, "operatorSubject is required", http.StatusBadRequest)
		return
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var prevOperator *string
	if err = tx.QueryRow(r.Context(), `
		SELECT assigned_operator_subject
		FROM laksaComplaints
		WHERE id = $1
		FOR UPDATE`, complaintID).Scan(&prevOperator); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	targetSub := in.OperatorSubject
	if !viewer.StaffScope.Roles["sectionHead"] {
		// Reconciled with Kasi permission model: regular Operators can only hand off their own active ticket
		// or claim an unassigned ticket for themselves — cross-operator supervisory reassignment belongs to Kasi.
		isOwnHandoff := prevOperator != nil && *prevOperator == viewer.Identity.Subject
		isSelfClaim := prevOperator == nil && targetSub == viewer.Identity.Subject
		if !isOwnHandoff && !isSelfClaim {
			http.Error(rw, "hanya Kepala Seksi (Kasi) yang berwenang mengalihkan tiket milik operator lain", http.StatusForbidden)
			return
		}
	}

	munCode := municipalityUUIDToCode(munID)
	if targetSub == "auto" {
		exclude := ""
		if prevOperator != nil {
			exclude = *prevOperator
		}
		picked, err := pickLeastLoadedOperator(r.Context(), tx, munCode, exclude)
		if err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		if picked == nil && exclude != "" {
			picked, err = pickLeastLoadedOperator(r.Context(), tx, munCode, "")
			if err != nil {
				http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
				return
			}
		}
		if picked == nil {
			http.Error(rw, "no active available operators in municipality for auto-balancing", http.StatusUnprocessableEntity)
			return
		}
		targetSub = *picked
	}

	var targetName, targetRole, targetStatus, targetMunCode string
	var targetAvail bool
	err = tx.QueryRow(r.Context(), `
		SELECT full_name, staff_role, account_status, municipality_code, is_available
		FROM government_operator_profiles
		WHERE identity_subject = $1`, targetSub).Scan(&targetName, &targetRole, &targetStatus, &targetMunCode, &targetAvail)
	if errors.Is(err, pgx.ErrNoRows) {
		http.Error(rw, "target operator not found", http.StatusUnprocessableEntity)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if targetRole != "operator" || targetStatus != "active" || !targetAvail || (munCode != "" && targetMunCode != munCode) {
		http.Error(rw, "target operator is ineligible, unavailable, or belongs to another municipality", http.StatusUnprocessableEntity)
		return
	}

	if _, err = tx.Exec(r.Context(), `
		UPDATE laksaComplaints
		SET assigned_operator_subject = $2,
		    operator_assigned_at = now(),
		    updatedAt = now()
		WHERE id = $1`, complaintID, targetSub); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	_ = recordAuditEvent(r.Context(), tx, complaintID, "complaint", &complaintID, "operator_reassigned",
		viewer.Identity.Subject, viewer.StaffScope.PrimaryRole, &munID,
		map[string]any{"assignedOperatorSubject": prevOperator},
		map[string]any{"assignedOperatorSubject": targetSub, "assignedOperatorName": targetName},
		map[string]any{"mode": map[bool]string{true: "auto", false: "manual"}[in.OperatorSubject == "auto"], "reason": in.Reason},
	)
	if viewer.StaffScope.Roles["sectionHead"] {
		iType := "operator_reassignment"
		if prevOperator == nil {
			iType = "unassigned_assignment"
		}
		prevJSON, _ := json.Marshal(map[string]any{"assignedOperatorSubject": prevOperator})
		newJSON, _ := json.Marshal(map[string]any{"assignedOperatorSubject": targetSub, "assignedOperatorName": targetName})
		reasonText := strings.TrimSpace(in.Reason)
		if reasonText == "" {
			reasonText = "Penugasan ulang oleh Section Head melalui menu penugasan cepat"
		}
		_, _ = tx.Exec(r.Context(), `
			INSERT INTO supervisory_interventions (
				complaint_id, municipality_id, actor_subject, actor_name, actor_role,
				intervention_type, reason, previous_state, new_state, outcome
			) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, 'succeeded')`,
			complaintID, munID, viewer.Identity.Subject, viewer.Identity.Name, viewer.StaffScope.PrimaryRole,
			iType, reasonText, string(prevJSON), string(newJSON),
		)
	}

	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	body := "Penanggung jawab operator tiket dialihkan ke " + targetName + "."
	if in.Reason != "" {
		body += " Alasan: " + in.Reason
	}
	w.emitSystemMessage(r.Context(), appendMessageParams{
		ComplaintID:       complaintID,
		MunicipalityID:    munID,
		SenderSubject:     viewer.Identity.Subject,
		SenderRole:        viewer.StaffScope.PrimaryRole,
		SenderDisplayName: viewer.Identity.Name,
		MessageType:       "assignmentUpdated",
		Visibility:        "internal_staff_only",
		Body:              body,
		StructuredPayload: map[string]any{
			"assignedOperatorSubject": targetSub,
			"assignedOperatorName":    targetName,
			"previousOperatorSubject": prevOperator,
		},
	})

	writeJSON(rw, http.StatusOK, map[string]any{
		"complaintId":             complaintID,
		"assignedOperatorSubject": targetSub,
		"assignedOperatorName":    targetName,
		"previousOperatorSubject": prevOperator,
	})
}
