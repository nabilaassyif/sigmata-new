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

// pickLeastLoadedOperator chooses the active operator with the fewest open complaints
// (preferring the complaint's municipality, with fallback to any active operator) and oldest assignment timestamp.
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
		  AND ($1 = '' OR op.identity_subject <> $1)
		GROUP BY op.identity_subject, op.municipality_code
		ORDER BY
			CASE WHEN $2 <> '' AND op.municipality_code = $2 THEN 0 ELSE 1 END ASC,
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
	rows, err := w.db.Query(r.Context(), `
		SELECT
			op.identity_subject,
			op.full_name,
			op.email,
			op.employee_number,
			op.municipality_code,
			COUNT(c.id) FILTER (WHERE c.workflow_stage NOT IN ('resolved', 'closed', 'rejected'))::int AS active_tickets,
			COUNT(c.id) FILTER (WHERE c.workflow_stage IN ('resolved', 'closed'))::int AS resolved_tickets
		FROM government_operator_profiles op
		LEFT JOIN laksaComplaints c ON c.assigned_operator_subject = op.identity_subject
		WHERE op.staff_role = 'operator'
		  AND op.account_status = 'active'
		GROUP BY op.identity_subject, op.full_name, op.email, op.employee_number, op.municipality_code
		ORDER BY active_tickets ASC, op.full_name ASC`)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	operators := []map[string]any{}
	for rows.Next() {
		var sub, fullName, email, munCode string
		var empNum *string
		var activeCnt, resolvedCnt int
		if rows.Scan(&sub, &fullName, &email, &empNum, &munCode, &activeCnt, &resolvedCnt) != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		operators = append(operators, map[string]any{
			"subject":             sub,
			"fullName":            fullName,
			"email":               email,
			"employeeNumber":      empNum,
			"municipalityCode":    munCode,
			"activeTicketCount":   activeCnt,
			"resolvedTicketCount": resolvedCnt,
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
	if err != nil || !viewer.IsStaff || !viewer.StaffScope.hasAnyRole("operator", "admin") {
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
	if targetSub == "auto" {
		exclude := ""
		if prevOperator != nil {
			exclude = *prevOperator
		}
		picked, err := pickLeastLoadedOperator(r.Context(), tx, municipalityUUIDToCode(munID), exclude)
		if err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		if picked == nil && exclude != "" {
			// Fall back to any active operator including previous if only one exists
			picked, err = pickLeastLoadedOperator(r.Context(), tx, municipalityUUIDToCode(munID), "")
			if err != nil {
				http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
				return
			}
		}
		if picked == nil {
			http.Error(rw, "no active operators available for auto-balancing", http.StatusConflict)
			return
		}
		targetSub = *picked
	}

	var targetName string
	err = tx.QueryRow(r.Context(), `
		SELECT full_name
		FROM government_operator_profiles
		WHERE identity_subject = $1
		  AND staff_role = 'operator'
		  AND account_status = 'active'`, targetSub).Scan(&targetName)
	if errors.Is(err, pgx.ErrNoRows) {
		http.Error(rw, "target operator not found or inactive", http.StatusBadRequest)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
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
