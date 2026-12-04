package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (w *workflow) recordSupervisoryIntervention(
	ctx context.Context,
	complaintID, municipalityID, actorSubject, actorName, actorRole string,
	interventionType, reason string,
	prevState, newState map[string]any,
	outcome string,
	errMsg *string,
) (string, error) {
	var prevJSON, newJSON []byte
	if prevState != nil {
		prevJSON, _ = json.Marshal(prevState)
	}
	if newState != nil {
		newJSON, _ = json.Marshal(newState)
	}
	var interventionID string
	err := w.db.QueryRow(ctx, `
		INSERT INTO supervisory_interventions (
			complaint_id, municipality_id, actor_subject, actor_name, actor_role,
			intervention_type, reason, previous_state, new_state, outcome, error_message
		)
		VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11)
		RETURNING id::text`,
		complaintID, municipalityID, actorSubject, actorName, actorRole,
		interventionType, reason, nullableJSONParam(prevJSON), nullableJSONParam(newJSON), outcome, errMsg,
	).Scan(&interventionID)
	return interventionID, err
}

func nullableJSONParam(b []byte) *string {
	if len(b) == 0 {
		return nil
	}
	s := string(b)
	return &s
}

func parseLimitOffset(r *http.Request, defaultLimit, maxLimit int) (int, int) {
	q := r.URL.Query()
	limit := defaultLimit
	if v, err := strconv.Atoi(strings.TrimSpace(q.Get("limit"))); err == nil && v > 0 {
		if v > maxLimit {
			v = maxLimit
		}
		limit = v
	}
	offset := 0
	if v, err := strconv.Atoi(strings.TrimSpace(q.Get("offset"))); err == nil && v >= 0 {
		offset = v
	}
	return limit, offset
}

// kasiComplaintsHandler serves GET /api/v1/kasi/complaints for supervisory queue exploration.
func (w *workflow) kasiComplaintsHandler(rw http.ResponseWriter, r *http.Request) {
	scope, _, err := w.loadSectionHeadScope(r.Context(), r)
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	now := time.Now().UTC()
	f := parseKasiFilter(r, now)
	q := r.URL.Query()
	tab := strings.TrimSpace(q.Get("tab"))
	if tab == "" {
		tab = "all"
	}
	search := strings.TrimSpace(q.Get("search"))
	opSub := strings.TrimSpace(q.Get("operatorSubject"))
	sortBy := strings.TrimSpace(q.Get("sortBy"))
	limit, offset := parseLimitOffset(r, 50, 200)

	args := []any{scope.MunicipalityID}
	addArg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}
	conds := []string{"c.municipalityId = $1::uuid"}

	// Time window applies on active supervision when explicitly requested or when tab == "all"
	if strings.TrimSpace(q.Get("preset")) != "" || strings.TrimSpace(q.Get("from")) != "" {
		conds = append(conds, fmt.Sprintf("c.createdAt >= %s AND c.createdAt < %s", addArg(f.From), addArg(f.To)))
	}
	appendKasiFilterSQL(f, "c", &conds, addArg)

	if opSub != "" {
		if opSub == "__unassigned__" {
			conds = append(conds, "c.assigned_operator_subject IS NULL")
		} else {
			conds = append(conds, fmt.Sprintf("c.assigned_operator_subject = %s", addArg(opSub)))
		}
	}

	if search != "" {
		p := addArg("%" + search + "%")
		conds = append(conds, fmt.Sprintf(`(
			COALESCE(c.official_number,'') ILIKE %s
			OR COALESCE(c.title,'') ILIKE %s
			OR c.description ILIKE %s
			OR COALESCE(c.effective_district, c.district, '') ILIKE %s
			OR COALESCE(op.full_name, '') ILIKE %s
		)`, p, p, p, p, p))
	}

	switch tab {
	case "overdue":
		conds = append(conds, "c.workflow_stage NOT IN ('resolved','closed','rejected') AND c.slaDueAt <= now()")
	case "approaching":
		conds = append(conds, "c.workflow_stage NOT IN ('resolved','closed','rejected') AND c.slaDueAt > now() AND c.slaDueAt <= now() + interval '24 hours'")
	case "unassigned":
		conds = append(conds, "c.workflow_stage NOT IN ('resolved','closed','rejected') AND c.assigned_operator_subject IS NULL")
	case "viral":
		conds = append(conds, fmt.Sprintf("c.isPublic = true AND (c.upvoteCount >= %d OR c.corroborationCount >= %d)", viralUpvoteThreshold, viralCorroborationThreshold))
	case "awaiting_rfi":
		conds = append(conds, "EXISTS (SELECT 1 FROM complaint_rfis rfi WHERE rfi.complaint_id = c.id AND rfi.status IN ('open','response_submitted'))")
	}

	orderClause := "c.slaDueAt ASC, c.priorityScore DESC, c.createdAt DESC"
	switch sortBy {
	case "created_at":
		orderClause = "c.createdAt DESC"
	case "priority_score":
		orderClause = "c.priorityScore DESC, c.slaDueAt ASC"
	case "engagement":
		orderClause = "(c.upvoteCount + c.corroborationCount * 2) DESC, c.slaDueAt ASC"
	}

	whereSQL := strings.Join(conds, " AND ")

	var total int
	countSQL := fmt.Sprintf(`
		SELECT COUNT(*)::int
		FROM laksaComplaints c
		LEFT JOIN government_operator_profiles op ON op.identity_subject = c.assigned_operator_subject
		WHERE %s`, whereSQL)
	if err := w.db.QueryRow(r.Context(), countSQL, args...).Scan(&total); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	limitPh := addArg(limit)
	offsetPh := addArg(offset)
	querySQL := fmt.Sprintf(`
		SELECT
			c.id::text,
			COALESCE(c.official_number, ''),
			COALESCE(c.title, ''),
			c.description,
			c.workflow_stage,
			COALESCE(c.complaint_type, 'general'),
			COALESCE(c.categoryLabel, c.suggestedCategory, 'Belum Diklasifikasi'),
			c.agencyId::text,
			COALESCE(ag.label, c.suggestedAgency, 'Belum Disposisi'),
			c.assigned_operator_subject,
			op.full_name,
			COALESCE(NULLIF(c.effective_district, ''), c.district, ''),
			c.isPublic,
			c.upvoteCount,
			c.corroborationCount,
			c.priorityScore,
			c.slaDueAt,
			c.createdAt,
			c.updatedAt
		FROM laksaComplaints c
		LEFT JOIN laksaAgencies ag ON ag.id = c.agencyId
		LEFT JOIN government_operator_profiles op ON op.identity_subject = c.assigned_operator_subject
		WHERE %s
		ORDER BY %s
		LIMIT %s OFFSET %s`, whereSQL, orderClause, limitPh, offsetPh)

	rows, err := w.db.Query(r.Context(), querySQL, args...)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	items := []map[string]any{}
	for rows.Next() {
		var id, officialNo, title, desc, stage, cType, category, agencyLabel, district string
		var agencyID, opSubRow, opName *string
		var isPublic bool
		var upvotes, corrobs int
		var prioScore float64
		var slaDueAt, createdAt, updatedAt time.Time
		if rows.Scan(
			&id, &officialNo, &title, &desc, &stage, &cType, &category,
			&agencyID, &agencyLabel, &opSubRow, &opName, &district,
			&isPublic, &upvotes, &corrobs, &prioScore, &slaDueAt, &createdAt, &updatedAt,
		) != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		slaStatus := computeSLAStatus(stage, slaDueAt, now)
		urgency := deriveUrgencyLevel(slaStatus, cType, prioScore)
		viral := isViralComplaint(isPublic, stage, upvotes, corrobs)
		excerpt := desc
		if len(excerpt) > 140 {
			excerpt = excerpt[:137] + "..."
		}
		items = append(items, map[string]any{
			"id":                      id,
			"officialNumber":          officialNo,
			"title":                   title,
			"descriptionExcerpt":      excerpt,
			"workflowStage":           stage,
			"complaintType":           cType,
			"categoryLabel":           category,
			"agencyId":                agencyID,
			"agencyLabel":             agencyLabel,
			"assignedOperatorSubject": opSubRow,
			"assignedOperatorName":    opName,
			"effectiveDistrict":       district,
			"isPublic":                isPublic,
			"isUnassigned":            opSubRow == nil && stage != stageResolved && stage != stageClosed && stage != stageRejected,
			"upvotes":                 upvotes,
			"corroborations":          corrobs,
			"priorityScore":           math.Round(prioScore*100) / 100,
			"slaStatus":               slaStatus,
			"urgencyLevel":            urgency,
			"isViral":                 viral,
			"slaDueAt":                slaDueAt,
			"createdAt":               createdAt,
			"updatedAt":               updatedAt,
		})
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"refreshedAt": now,
		"total":       total,
		"limit":       limit,
		"offset":      offset,
		"items":       items,
	})
}

// kasiWorkloadHandler serves GET /api/v1/kasi/workload with unassigned queue and operator load balance.
func (w *workflow) kasiWorkloadHandler(rw http.ResponseWriter, r *http.Request) {
	scope, _, err := w.loadSectionHeadScope(r.Context(), r)
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	now := time.Now().UTC()

	// Unassigned active complaints
	unassignedRows, err := w.db.Query(r.Context(), `
		SELECT
			c.id::text,
			COALESCE(c.official_number, ''),
			COALESCE(c.title, ''),
			c.workflow_stage,
			COALESCE(c.complaint_type, 'general'),
			COALESCE(c.categoryLabel, c.suggestedCategory, 'Belum Diklasifikasi'),
			COALESCE(NULLIF(c.effective_district, ''), c.district, ''),
			c.priorityScore,
			c.slaDueAt,
			c.createdAt,
			c.updatedAt
		FROM laksaComplaints c
		WHERE c.municipalityId = $1::uuid
		  AND c.assigned_operator_subject IS NULL
		  AND c.workflow_stage NOT IN ('resolved', 'closed', 'rejected')
		ORDER BY c.slaDueAt ASC, c.priorityScore DESC, c.createdAt ASC
		LIMIT 100`, scope.MunicipalityID,
	)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer unassignedRows.Close()

	unassigned := []map[string]any{}
	for unassignedRows.Next() {
		var id, officialNo, title, stage, cType, category, district string
		var prio float64
		var slaDueAt, createdAt, updatedAt time.Time
		if unassignedRows.Scan(&id, &officialNo, &title, &stage, &cType, &category, &district, &prio, &slaDueAt, &createdAt, &updatedAt) != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		slaStatus := computeSLAStatus(stage, slaDueAt, now)
		unassigned = append(unassigned, map[string]any{
			"id":                id,
			"officialNumber":    officialNo,
			"title":             title,
			"workflowStage":     stage,
			"complaintType":     cType,
			"categoryLabel":     category,
			"effectiveDistrict": district,
			"priorityScore":     math.Round(prio*100) / 100,
			"slaStatus":         slaStatus,
			"urgencyLevel":      deriveUrgencyLevel(slaStatus, cType, prio),
			"slaDueAt":          slaDueAt,
			"createdAt":         createdAt,
			"updatedAt":         updatedAt,
		})
	}

	// Operator workload breakdown within municipality
	opRows, err := w.db.Query(r.Context(), `
		SELECT
			op.identity_subject,
			op.full_name,
			op.email,
			op.employee_number,
			op.is_available,
			op.availability_updated_at,
			COUNT(c.id) FILTER (WHERE c.workflow_stage NOT IN ('resolved','closed','rejected'))::int AS active_load,
			COUNT(c.id) FILTER (WHERE c.workflow_stage NOT IN ('resolved','closed','rejected') AND c.slaDueAt <= now())::int AS overdue_load,
			COUNT(c.id) FILTER (WHERE c.workflow_stage NOT IN ('resolved','closed','rejected') AND c.slaDueAt > now() AND c.slaDueAt <= now() + interval '24 hours')::int AS approaching_load,
			COUNT(c.id) FILTER (WHERE c.workflow_stage = 'pending_verification')::int AS pend_ver,
			COUNT(c.id) FILTER (WHERE c.workflow_stage = 'pending_disposition')::int AS pend_disp,
			COUNT(c.id) FILTER (WHERE c.workflow_stage = 'pending_resolution_review')::int AS pend_rev
		FROM government_operator_profiles op
		LEFT JOIN laksaComplaints c
			ON c.assigned_operator_subject = op.identity_subject
			AND c.municipalityId = $1::uuid
		WHERE op.staff_role = 'operator'
		  AND op.account_status = 'active'
		  AND op.municipality_code = $2
		GROUP BY op.identity_subject, op.full_name, op.email, op.employee_number, op.is_available, op.availability_updated_at
		ORDER BY active_load DESC, op.full_name ASC`,
		scope.MunicipalityID, scope.MunicipalityCode,
	)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer opRows.Close()

	operators := []map[string]any{}
	totalActive := 0
	availCount := 0
	for opRows.Next() {
		var sub, fullName, email string
		var empNum *string
		var avail bool
		var availUpdatedAt time.Time
		var activeLoad, overdueLoad, approachingLoad, pVer, pDisp, pRev int
		if opRows.Scan(&sub, &fullName, &email, &empNum, &avail, &availUpdatedAt,
			&activeLoad, &overdueLoad, &approachingLoad, &pVer, &pDisp, &pRev) != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		totalActive += activeLoad
		if avail {
			availCount++
		}
		operators = append(operators, map[string]any{
			"subject":                 sub,
			"fullName":                fullName,
			"email":                   email,
			"employeeNumber":          empNum,
			"isAvailable":             avail,
			"availabilityUpdatedAt":   availUpdatedAt,
			"activeWorkload":          activeLoad,
			"overdueCount":            overdueLoad,
			"approachingCount":        approachingLoad,
			"pendingVerification":     pVer,
			"pendingDisposition":      pDisp,
			"pendingResolutionReview": pRev,
		})
	}

	meanLoad := 0.0
	if len(operators) > 0 {
		meanLoad = float64(totalActive) / float64(len(operators))
	}
	overloaded := 0
	for _, op := range operators {
		load := float64(op["activeWorkload"].(int))
		status := "seimbang"
		if load > math.Max(5.0, meanLoad*1.5) {
			status = "overload"
			overloaded++
		} else if load < meanLoad*0.5 && op["isAvailable"].(bool) {
			status = "kapasitas_tersedia"
		}
		op["imbalanceStatus"] = status
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"refreshedAt": now,
		"summary": map[string]any{
			"unassignedCount":     len(unassigned),
			"totalActiveWorkload": totalActive,
			"totalOperators":      len(operators),
			"availableOperators":  availCount,
			"overloadedOperators": overloaded,
			"meanActiveWorkload":  math.Round(meanLoad*10) / 10,
		},
		"unassignedComplaints": unassigned,
		"operators":            operators,
	})
}

// kasiReassignmentOptionsHandler serves GET /api/v1/kasi/complaints/{complaintId}/reassignment-options.
func (w *workflow) kasiReassignmentOptionsHandler(rw http.ResponseWriter, r *http.Request) {
	scope, _, err := w.loadSectionHeadScope(r.Context(), r)
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	complaintID := strings.TrimSpace(r.PathValue("complaintId"))
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}

	var munID, officialNo, title, stage, category, agencyLabel string
	var currentOpSub, currentOpName *string
	var slaDueAt, updatedAt time.Time
	err = w.db.QueryRow(r.Context(), `
		SELECT
			c.municipalityId::text,
			COALESCE(c.official_number, ''),
			COALESCE(c.title, ''),
			c.workflow_stage,
			COALESCE(c.categoryLabel, c.suggestedCategory, 'Belum Diklasifikasi'),
			COALESCE(ag.label, c.suggestedAgency, 'Belum Disposisi'),
			c.assigned_operator_subject,
			op.full_name,
			c.slaDueAt,
			c.updatedAt
		FROM laksaComplaints c
		LEFT JOIN laksaAgencies ag ON ag.id = c.agencyId
		LEFT JOIN government_operator_profiles op ON op.identity_subject = c.assigned_operator_subject
		WHERE c.id = $1::uuid`, complaintID,
	).Scan(&munID, &officialNo, &title, &stage, &category, &agencyLabel, &currentOpSub, &currentOpName, &slaDueAt, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if munID != scope.MunicipalityID {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	rows, err := w.db.Query(r.Context(), `
		SELECT
			op.identity_subject,
			op.full_name,
			op.email,
			op.employee_number,
			op.account_status,
			op.is_available,
			COUNT(c.id) FILTER (WHERE c.workflow_stage NOT IN ('resolved','closed','rejected'))::int AS active_load,
			COUNT(c.id) FILTER (WHERE c.workflow_stage NOT IN ('resolved','closed','rejected') AND c.slaDueAt <= now())::int AS overdue_load
		FROM government_operator_profiles op
		LEFT JOIN laksaComplaints c
			ON c.assigned_operator_subject = op.identity_subject
			AND c.municipalityId = $1::uuid
		WHERE op.staff_role = 'operator'
		  AND op.municipality_code = $2
		GROUP BY op.identity_subject, op.full_name, op.email, op.employee_number, op.account_status, op.is_available
		ORDER BY op.is_available DESC, active_load ASC, op.full_name ASC`,
		scope.MunicipalityID, scope.MunicipalityCode,
	)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	candidates := []map[string]any{}
	for rows.Next() {
		var sub, fullName, email, accStatus string
		var empNum *string
		var avail bool
		var activeLoad, overdueLoad int
		if rows.Scan(&sub, &fullName, &email, &empNum, &accStatus, &avail, &activeLoad, &overdueLoad) != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		eligible := accStatus == "active" && avail
		var ineligReason *string
		if accStatus != "active" {
			s := "Akun operator tidak aktif"
			ineligReason = &s
		} else if !avail {
			s := "Operator sedang berstatus tidak tersedia"
			ineligReason = &s
		} else if currentOpSub != nil && *currentOpSub == sub {
			eligible = false
			s := "Operator saat ini sudah ditugaskan pada pengaduan ini"
			ineligReason = &s
		}
		candidates = append(candidates, map[string]any{
			"subject":          sub,
			"fullName":         fullName,
			"email":            email,
			"employeeNumber":   empNum,
			"accountStatus":    accStatus,
			"isAvailable":      avail,
			"activeWorkload":   activeLoad,
			"overdueCount":     overdueLoad,
			"eligible":         eligible,
			"ineligibleReason": ineligReason,
		})
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"complaint": map[string]any{
			"id":                      complaintID,
			"officialNumber":          officialNo,
			"title":                   title,
			"workflowStage":           stage,
			"categoryLabel":           category,
			"agencyLabel":             agencyLabel,
			"assignedOperatorSubject": currentOpSub,
			"assignedOperatorName":    currentOpName,
			"slaDueAt":                slaDueAt,
			"updatedAt":               updatedAt,
		},
		"candidates": candidates,
	})
}

// kasiReassignOperatorHandler serves POST /api/v1/kasi/complaints/{complaintId}/reassign with strict guardrails.
func (w *workflow) kasiReassignOperatorHandler(rw http.ResponseWriter, r *http.Request) {
	scope, actor, err := w.loadSectionHeadScope(r.Context(), r)
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	complaintID := strings.TrimSpace(r.PathValue("complaintId"))
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}

	var in struct {
		TargetOperatorSubject   string  `json:"targetOperatorSubject"`
		Reason                  string  `json:"reason"`
		ExpectedUpdatedAt       string  `json:"expectedUpdatedAt"`
		ExpectedCurrentOperator *string `json:"expectedCurrentOperator"`
	}
	if err := decodeStrictJSON(rw, r, 16*1024, &in); err != nil {
		http.Error(rw, "invalid reassignment payload", http.StatusBadRequest)
		return
	}
	in.TargetOperatorSubject = strings.TrimSpace(in.TargetOperatorSubject)
	in.Reason = strings.TrimSpace(in.Reason)
	if in.TargetOperatorSubject == "" {
		http.Error(rw, "targetOperatorSubject is required", http.StatusBadRequest)
		return
	}
	if len(in.Reason) < 5 {
		http.Error(rw, "alasan supervisi wajib diisi minimal 5 karakter", http.StatusBadRequest)
		return
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var munID, stage string
	var prevOp *string
	var slaDueAt, updatedAt time.Time
	err = tx.QueryRow(r.Context(), `
		SELECT municipalityId::text, workflow_stage, assigned_operator_subject, slaDueAt, updatedAt
		FROM laksaComplaints
		WHERE id = $1::uuid
		FOR UPDATE`, complaintID,
	).Scan(&munID, &stage, &prevOp, &slaDueAt, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	// Enforce strict municipality isolation before disclosing state or modifying anything.
	if munID != scope.MunicipalityID {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	interventionType := "operator_reassignment"
	if prevOp == nil {
		interventionType = "unassigned_assignment"
	}
	prevSnapshot := map[string]any{
		"assignedOperatorSubject": prevOp,
		"workflowStage":           stage,
		"slaDueAt":                slaDueAt,
		"updatedAt":               updatedAt,
	}

	// Reject terminal stages
	if stage == stageResolved || stage == stageClosed || stage == stageRejected {
		_ = tx.Rollback(r.Context())
		msg := "pengaduan berstatus terminal tidak dapat dialihkan"
		_, _ = w.recordSupervisoryIntervention(r.Context(), complaintID, scope.MunicipalityID,
			actor.Subject, actor.Name, scope.PrimaryRole, interventionType, in.Reason,
			prevSnapshot, map[string]any{"requestedTargetOperator": in.TargetOperatorSubject}, "rejected", &msg)
		http.Error(rw, msg, http.StatusConflict)
		return
	}

	// Optimistic concurrency guard: expectedUpdatedAt
	if strings.TrimSpace(in.ExpectedUpdatedAt) != "" {
		expTs, parseErr := time.Parse(time.RFC3339Nano, strings.TrimSpace(in.ExpectedUpdatedAt))
		if parseErr != nil {
			expTs, parseErr = time.Parse(time.RFC3339, strings.TrimSpace(in.ExpectedUpdatedAt))
		}
		if parseErr != nil {
			http.Error(rw, "invalid expectedUpdatedAt timestamp", http.StatusBadRequest)
			return
		}
		if math.Abs(updatedAt.Sub(expTs).Seconds()) > 0.001 {
			_ = tx.Rollback(r.Context())
			msg := "konflik pembaruan: status atau penugasan pengaduan telah berubah oleh pengguna lain"
			_, _ = w.recordSupervisoryIntervention(r.Context(), complaintID, scope.MunicipalityID,
				actor.Subject, actor.Name, scope.PrimaryRole, interventionType, in.Reason,
				prevSnapshot, map[string]any{"requestedTargetOperator": in.TargetOperatorSubject, "expectedUpdatedAt": in.ExpectedUpdatedAt}, "conflict", &msg)
			http.Error(rw, msg, http.StatusConflict)
			return
		}
	}

	// Optimistic concurrency guard: expectedCurrentOperator
	if in.ExpectedCurrentOperator != nil {
		expCur := strings.TrimSpace(*in.ExpectedCurrentOperator)
		actualCur := ""
		if prevOp != nil {
			actualCur = *prevOp
		}
		if expCur != actualCur {
			_ = tx.Rollback(r.Context())
			msg := "konflik penugasan: operator penanggung jawab saat ini sudah berubah"
			_, _ = w.recordSupervisoryIntervention(r.Context(), complaintID, scope.MunicipalityID,
				actor.Subject, actor.Name, scope.PrimaryRole, interventionType, in.Reason,
				prevSnapshot, map[string]any{"requestedTargetOperator": in.TargetOperatorSubject, "expectedCurrentOperator": expCur}, "conflict", &msg)
			http.Error(rw, msg, http.StatusConflict)
			return
		}
	}

	targetSub := in.TargetOperatorSubject
	if targetSub == "auto" {
		exclude := ""
		if prevOp != nil {
			exclude = *prevOp
		}
		picked, err := pickLeastLoadedOperator(r.Context(), tx, scope.MunicipalityCode, exclude)
		if err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		if picked == nil {
			_ = tx.Rollback(r.Context())
			msg := "tidak ada operator tersedia pada pemerintah daerah ini untuk penugasan otomatis"
			_, _ = w.recordSupervisoryIntervention(r.Context(), complaintID, scope.MunicipalityID,
				actor.Subject, actor.Name, scope.PrimaryRole, interventionType, in.Reason,
				prevSnapshot, map[string]any{"requestedTargetOperator": "auto"}, "rejected", &msg)
			http.Error(rw, msg, http.StatusUnprocessableEntity)
			return
		}
		targetSub = *picked
	}

	// Verify target operator eligibility (role=operator, same municipality, active, available)
	var targetName, targetRole, targetStatus, targetMunCode string
	var targetAvail bool
	err = tx.QueryRow(r.Context(), `
		SELECT full_name, staff_role, account_status, municipality_code, is_available
		FROM government_operator_profiles
		WHERE identity_subject = $1`, targetSub,
	).Scan(&targetName, &targetRole, &targetStatus, &targetMunCode, &targetAvail)
	if errors.Is(err, pgx.ErrNoRows) {
		_ = tx.Rollback(r.Context())
		msg := "operator tujuan tidak ditemukan"
		_, _ = w.recordSupervisoryIntervention(r.Context(), complaintID, scope.MunicipalityID,
			actor.Subject, actor.Name, scope.PrimaryRole, interventionType, in.Reason,
			prevSnapshot, map[string]any{"requestedTargetOperator": targetSub}, "rejected", &msg)
		http.Error(rw, msg, http.StatusUnprocessableEntity)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if targetRole != "operator" || targetMunCode != scope.MunicipalityCode || targetStatus != "active" || !targetAvail {
		_ = tx.Rollback(r.Context())
		msg := "operator tujuan tidak memenuhi syarat (harus operator aktif, tersedia, dan berada pada pemerintah daerah yang sama)"
		_, _ = w.recordSupervisoryIntervention(r.Context(), complaintID, scope.MunicipalityID,
			actor.Subject, actor.Name, scope.PrimaryRole, interventionType, in.Reason,
			prevSnapshot, map[string]any{
				"requestedTargetOperator": targetSub,
				"targetRole":              targetRole,
				"targetStatus":            targetStatus,
				"targetMunicipalityCode":  targetMunCode,
				"targetAvailable":         targetAvail,
			}, "rejected", &msg)
		http.Error(rw, msg, http.StatusUnprocessableEntity)
		return
	}
	if prevOp != nil && *prevOp == targetSub {
		_ = tx.Rollback(r.Context())
		msg := "operator tujuan sama dengan operator yang sedang bertugas"
		_, _ = w.recordSupervisoryIntervention(r.Context(), complaintID, scope.MunicipalityID,
			actor.Subject, actor.Name, scope.PrimaryRole, interventionType, in.Reason,
			prevSnapshot, map[string]any{"requestedTargetOperator": targetSub}, "rejected", &msg)
		http.Error(rw, msg, http.StatusUnprocessableEntity)
		return
	}

	// Preserve historical slaDueAt strictly: never extend or reset SLA deadlines on supervisory reassignment.
	var newUpdatedAt time.Time
	err = tx.QueryRow(r.Context(), `
		UPDATE laksaComplaints
		SET assigned_operator_subject = $2,
		    operator_assigned_at = now(),
		    updatedAt = now()
		WHERE id = $1::uuid
		RETURNING updatedAt`, complaintID, targetSub,
	).Scan(&newUpdatedAt)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	newState := map[string]any{
		"assignedOperatorSubject": targetSub,
		"assignedOperatorName":    targetName,
		"slaDueAtPreserved":       slaDueAt,
		"updatedAt":               newUpdatedAt,
	}

	_ = recordAuditEvent(r.Context(), tx, complaintID, "complaint", &complaintID, "operator_reassigned",
		actor.Subject, scope.PrimaryRole, &munID,
		prevSnapshot, newState,
		map[string]any{
			"supervisoryIntervention": true,
			"interventionType":        interventionType,
			"reason":                  in.Reason,
		},
	)

	prevJSON, _ := json.Marshal(prevSnapshot)
	newJSON, _ := json.Marshal(newState)
	var interventionID string
	if err := tx.QueryRow(r.Context(), `
		INSERT INTO supervisory_interventions (
			complaint_id, municipality_id, actor_subject, actor_name, actor_role,
			intervention_type, reason, previous_state, new_state, outcome
		)
		VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, 'succeeded')
		RETURNING id::text`,
		complaintID, scope.MunicipalityID, actor.Subject, actor.Name, scope.PrimaryRole,
		interventionType, in.Reason, string(prevJSON), string(newJSON),
	).Scan(&interventionID); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	body := fmt.Sprintf("Intervensi supervisi Kasi: penanggung jawab dialihkan ke %s. Alasan: %s", targetName, in.Reason)
	w.emitSystemMessage(r.Context(), appendMessageParams{
		ComplaintID:       complaintID,
		MunicipalityID:    munID,
		SenderSubject:     actor.Subject,
		SenderRole:        scope.PrimaryRole,
		SenderDisplayName: actor.Name,
		MessageType:       "assignmentUpdated",
		Visibility:        "internal_staff_only",
		Body:              body,
		StructuredPayload: map[string]any{
			"supervisoryInterventionId": interventionID,
			"assignedOperatorSubject":   targetSub,
			"assignedOperatorName":      targetName,
			"previousOperatorSubject":   prevOp,
			"reason":                    in.Reason,
		},
	})

	writeJSON(rw, http.StatusOK, map[string]any{
		"interventionId":          interventionID,
		"complaintId":             complaintID,
		"interventionType":        interventionType,
		"assignedOperatorSubject": targetSub,
		"assignedOperatorName":    targetName,
		"previousOperatorSubject": prevOp,
		"slaDueAt":                slaDueAt,
		"updatedAt":               newUpdatedAt,
		"slaDeadlinePreserved":    true,
	})
}

// kasiGeospatialHandler serves GET /api/v1/kasi/geospatial for municipal hotspot & district aggregation.
func (w *workflow) kasiGeospatialHandler(rw http.ResponseWriter, r *http.Request) {
	scope, _, err := w.loadSectionHeadScope(r.Context(), r)
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	now := time.Now().UTC()
	f := parseKasiFilter(r, now)
	publicOnly := strings.EqualFold(strings.TrimSpace(r.URL.Query().Get("publicOnly")), "true")

	args := []any{scope.MunicipalityID, f.From, f.To}
	addArg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}
	conds := []string{
		"c.municipalityId = $1::uuid",
		"c.createdAt >= $2",
		"c.createdAt < $3",
	}
	appendKasiFilterSQL(f, "c", &conds, addArg)
	if publicOnly {
		conds = append(conds, "c.isPublic = true")
	}
	if minLng, minLat, maxLng, maxLat, ok := parseBBoxParam(r.URL.Query().Get("bbox")); ok {
		conds = append(conds, fmt.Sprintf(`(
			c.effective_longitude IS NOT NULL AND c.effective_latitude IS NOT NULL
			AND c.effective_longitude >= %s AND c.effective_longitude <= %s
			AND c.effective_latitude >= %s AND c.effective_latitude <= %s
		)`, addArg(minLng), addArg(maxLng), addArg(minLat), addArg(maxLat)))
	}

	whereSQL := strings.Join(conds, " AND ")
	rows, err := w.db.Query(r.Context(), fmt.Sprintf(`
		SELECT
			c.id::text,
			COALESCE(c.official_number, ''),
			COALESCE(c.title, ''),
			c.workflow_stage,
			COALESCE(c.complaint_type, 'general'),
			COALESCE(c.categoryLabel, c.suggestedCategory, 'Belum Diklasifikasi'),
			COALESCE(NULLIF(c.effective_district, ''), c.district, 'Tidak Diketahui'),
			c.isPublic,
			c.priorityScore,
			c.slaDueAt,
			c.effective_latitude,
			c.effective_longitude
		FROM laksaComplaints c
		WHERE %s
		ORDER BY c.priorityScore DESC, c.createdAt DESC
		LIMIT 1500`, whereSQL), args...)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	type districtAgg struct {
		District    string
		Total       int
		Active      int
		Overdue     int
		PrioritySum float64
		CoordsCount int
	}
	distMap := map[string]*districtAgg{}
	type gridKey struct {
		LatKey int
		LngKey int
	}
	type gridAgg struct {
		Lat         float64
		Lng         float64
		Count       int
		Overdue     int
		PrioritySum float64
	}
	gridMap := map[gridKey]*gridAgg{}

	points := []map[string]any{}
	totalAnalyzed := 0
	mappedPointsCount := 0
	unmappedCount := 0
	suppressedSensitiveCount := 0

	for rows.Next() {
		var id, officialNo, title, stage, cType, category, district string
		var isPublic bool
		var prio float64
		var slaDueAt time.Time
		var lat, lng *float64
		if rows.Scan(&id, &officialNo, &title, &stage, &cType, &category, &district,
			&isPublic, &prio, &slaDueAt, &lat, &lng) != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		totalAnalyzed++
		slaStatus := computeSLAStatus(stage, slaDueAt, now)
		isActive := stage != stageResolved && stage != stageClosed && stage != stageRejected
		isOverdue := slaStatus == "overdue"

		d := distMap[district]
		if d == nil {
			d = &districtAgg{District: district}
			distMap[district] = d
		}
		d.Total++
		if isActive {
			d.Active++
		}
		if isOverdue {
			d.Overdue++
		}
		d.PrioritySum += prio

		hasCoords := lat != nil && lng != nil
		if hasCoords {
			d.CoordsCount++
		} else {
			unmappedCount++
		}

		// Suppress exact coordinates of confidential/oversight complaints from point markers
		isSensitive := !isPublic || cType == "oversight"
		if isSensitive {
			if hasCoords {
				suppressedSensitiveCount++
			}
			continue
		}

		if hasCoords {
			mappedPointsCount++
			// 0.01 deg grid (~1.1 km) heatmap aggregation
			gk := gridKey{LatKey: int(math.Round(*lat * 100)), LngKey: int(math.Round(*lng * 100))}
			ga := gridMap[gk]
			if ga == nil {
				ga = &gridAgg{Lat: float64(gk.LatKey) / 100.0, Lng: float64(gk.LngKey) / 100.0}
				gridMap[gk] = ga
			}
			ga.Count++
			if isOverdue {
				ga.Overdue++
			}
			ga.PrioritySum += prio

			if len(points) < 500 {
				points = append(points, map[string]any{
					"id":                id,
					"officialNumber":    officialNo,
					"title":             title,
					"workflowStage":     stage,
					"categoryLabel":     category,
					"effectiveDistrict": district,
					"priorityScore":     math.Round(prio*100) / 100,
					"slaStatus":         slaStatus,
					"urgencyLevel":      deriveUrgencyLevel(slaStatus, cType, prio),
					"latitude":          *lat,
					"longitude":         *lng,
				})
			}
		}
	}

	districts := make([]map[string]any, 0, len(distMap))
	for _, d := range distMap {
		districts = append(districts, map[string]any{
			"district":        d.District,
			"totalComplaints": d.Total,
			"activeOpen":      d.Active,
			"overdueCount":    d.Overdue,
			"avgPriority":     math.Round((d.PrioritySum/float64(d.Total))*100) / 100,
			"geolocatedCount": d.CoordsCount,
		})
	}
	sort.Slice(districts, func(i, j int) bool {
		return districts[i]["totalComplaints"].(int) > districts[j]["totalComplaints"].(int)
	})

	gridCells := make([]map[string]any, 0, len(gridMap))
	for _, g := range gridMap {
		gridCells = append(gridCells, map[string]any{
			"latitude":    g.Lat,
			"longitude":   g.Lng,
			"count":       g.Count,
			"overdue":     g.Overdue,
			"avgPriority": math.Round((g.PrioritySum/float64(g.Count))*100) / 100,
		})
	}
	sort.Slice(gridCells, func(i, j int) bool {
		return gridCells[i]["count"].(int) > gridCells[j]["count"].(int)
	})

	writeJSON(rw, http.StatusOK, map[string]any{
		"refreshedAt":                    now,
		"municipalityCode":               scope.MunicipalityCode,
		"totalComplaintsAnalyzed":        totalAnalyzed,
		"mappedPublicPointsCount":        mappedPointsCount,
		"unmappedCount":                  unmappedCount,
		"suppressedSensitiveCount":       suppressedSensitiveCount,
		"boundariesAvailable":            false,
		"populationDenominatorsAvailable": false,
		"dataGaps": []string{
			"Poligon batas resmi kecamatan/kelurahan (GeoJSON) belum tersedia; peta menggunakan agregasi grid spasial (~1,1 km) dan marker titik publik.",
			"Data populasi per kecamatan belum terintegrasi sehingga kepadatan per kapita tidak ditampilkan.",
		},
		"points":          points,
		"heatmapGrid":     gridCells,
		"districtSummary": districts,
	})
}

// kasiViralHandler serves GET /api/v1/kasi/viral for public complaint community momentum monitoring.
func (w *workflow) kasiViralHandler(rw http.ResponseWriter, r *http.Request) {
	scope, _, err := w.loadSectionHeadScope(r.Context(), r)
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	now := time.Now().UTC()
	f := parseKasiFilter(r, now)
	limit, offset := parseLimitOffset(r, 50, 200)

	args := []any{scope.MunicipalityID}
	addArg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}
	// Viral monitoring is strictly public complaints only to prevent confidential leaks.
	conds := []string{
		"c.municipalityId = $1::uuid",
		"c.isPublic = true",
		"c.complaint_type <> 'oversight'",
	}
	if strings.TrimSpace(r.URL.Query().Get("preset")) != "" || strings.TrimSpace(r.URL.Query().Get("from")) != "" {
		conds = append(conds, fmt.Sprintf("c.createdAt >= %s AND c.createdAt < %s", addArg(f.From), addArg(f.To)))
	}
	appendKasiFilterSQL(f, "c", &conds, addArg)

	whereSQL := strings.Join(conds, " AND ")
	rows, err := w.db.Query(r.Context(), fmt.Sprintf(`
		SELECT
			c.id::text,
			COALESCE(c.official_number, ''),
			COALESCE(c.title, ''),
			c.workflow_stage,
			COALESCE(c.categoryLabel, c.suggestedCategory, 'Belum Diklasifikasi'),
			COALESCE(ag.label, c.suggestedAgency, 'Belum Disposisi'),
			COALESCE(NULLIF(c.effective_district, ''), c.district, ''),
			c.upvoteCount,
			c.corroborationCount,
			c.priorityScore,
			c.slaDueAt,
			c.createdAt,
			c.assigned_operator_subject,
			op.full_name,
			(SELECT COUNT(*)::int FROM laksaComplaintUpvotes u WHERE u.complaintId = c.id AND u.createdAt >= now() - interval '24 hours') AS up_24h,
			(SELECT COUNT(*)::int FROM laksaComplaintCorroborations cb WHERE cb.complaintId = c.id AND cb.createdAt >= now() - interval '24 hours') AS cor_24h
		FROM laksaComplaints c
		LEFT JOIN laksaAgencies ag ON ag.id = c.agencyId
		LEFT JOIN government_operator_profiles op ON op.identity_subject = c.assigned_operator_subject
		WHERE %s
		ORDER BY c.priorityScore DESC, c.upvoteCount DESC, c.createdAt DESC
		LIMIT 300`, whereSQL), args...)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	all := []map[string]any{}
	viralCount := 0
	for rows.Next() {
		var id, officialNo, title, stage, category, agencyLabel, district string
		var upvotes, corrobs, up24h, cor24h int
		var prio float64
		var slaDueAt, createdAt time.Time
		var opSub, opName *string
		if rows.Scan(&id, &officialNo, &title, &stage, &category, &agencyLabel, &district,
			&upvotes, &corrobs, &prio, &slaDueAt, &createdAt, &opSub, &opName, &up24h, &cor24h) != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		ageHours := now.Sub(createdAt).Hours()
		trendScore := computeViralTrendingScore(up24h, cor24h, ageHours, upvotes, corrobs)
		isViral := isViralComplaint(true, stage, upvotes, corrobs)
		if isViral {
			viralCount++
		}
		slaStatus := computeSLAStatus(stage, slaDueAt, now)
		viralLabel := "normal"
		if isViral || trendScore >= 5.0 {
			viralLabel = "viral_meningkat"
		} else if upvotes >= 3 || corrobs >= 1 || up24h > 0 {
			viralLabel = "diperhatikan_publik"
		}
		all = append(all, map[string]any{
			"id":                      id,
			"officialNumber":          officialNo,
			"title":                   title,
			"workflowStage":           stage,
			"categoryLabel":           category,
			"agencyLabel":             agencyLabel,
			"effectiveDistrict":       district,
			"assignedOperatorSubject": opSub,
			"assignedOperatorName":    opName,
			"upvotes":                 upvotes,
			"corroborations":          corrobs,
			"upvotes24h":              up24h,
			"corroborations24h":       cor24h,
			"trendingScore":           trendScore,
			"priorityScore":           math.Round(prio*100) / 100,
			"isViral":                 isViral,
			"viralStatus":             viralLabel,
			"slaStatus":               slaStatus,
			"slaDueAt":                slaDueAt,
			"createdAt":               createdAt,
		})
	}

	sort.Slice(all, func(i, j int) bool {
		ti := all[i]["trendingScore"].(float64)
		tj := all[j]["trendingScore"].(float64)
		if ti != tj {
			return ti > tj
		}
		return all[i]["priorityScore"].(float64) > all[j]["priorityScore"].(float64)
	})

	total := len(all)
	end := offset + limit
	if offset > total {
		offset = total
	}
	if end > total {
		end = total
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"refreshedAt":      now,
		"totalPublic":      total,
		"viralActiveCount": viralCount,
		"thresholds": map[string]int{
			"upvotes":        viralUpvoteThreshold,
			"corroborations": viralCorroborationThreshold,
		},
		"items": all[offset:end],
	})
}

// kasiInterventionsHandler serves GET /api/v1/kasi/interventions listing append-only audit log of interventions.
func (w *workflow) kasiInterventionsHandler(rw http.ResponseWriter, r *http.Request) {
	scope, _, err := w.loadSectionHeadScope(r.Context(), r)
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	now := time.Now().UTC()
	q := r.URL.Query()
	outcome := strings.TrimSpace(q.Get("outcome"))
	intType := strings.TrimSpace(q.Get("interventionType"))
	limit, offset := parseLimitOffset(r, 50, 200)

	args := []any{scope.MunicipalityID}
	addArg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}
	conds := []string{"si.municipality_id = $1::uuid"}
	if outcome != "" {
		conds = append(conds, fmt.Sprintf("si.outcome = %s", addArg(outcome)))
	}
	if intType != "" {
		conds = append(conds, fmt.Sprintf("si.intervention_type = %s", addArg(intType)))
	}
	whereSQL := strings.Join(conds, " AND ")

	var total int
	if err := w.db.QueryRow(r.Context(), fmt.Sprintf(`SELECT COUNT(*)::int FROM supervisory_interventions si WHERE %s`, whereSQL), args...).Scan(&total); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	limitPh := addArg(limit)
	offsetPh := addArg(offset)
	rows, err := w.db.Query(r.Context(), fmt.Sprintf(`
		SELECT
			si.id::text,
			si.complaint_id::text,
			COALESCE(c.official_number, ''),
			COALESCE(c.title, ''),
			si.actor_subject,
			si.actor_name,
			si.actor_role,
			si.intervention_type,
			si.reason,
			si.previous_state,
			si.new_state,
			si.outcome,
			si.error_message,
			si.created_at
		FROM supervisory_interventions si
		JOIN laksaComplaints c ON c.id = si.complaint_id
		WHERE %s
		ORDER BY si.created_at DESC
		LIMIT %s OFFSET %s`, whereSQL, limitPh, offsetPh), args...)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	items := []map[string]any{}
	for rows.Next() {
		var id, complaintID, officialNo, title, actorSub, actorName, actorRole, iType, reason, outStr string
		var prevRaw, newRaw []byte
		var errMsg *string
		var createdAt time.Time
		if rows.Scan(&id, &complaintID, &officialNo, &title, &actorSub, &actorName, &actorRole,
			&iType, &reason, &prevRaw, &newRaw, &outStr, &errMsg, &createdAt) != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		var prevState, newState any
		if len(prevRaw) > 0 {
			_ = json.Unmarshal(prevRaw, &prevState)
		}
		if len(newRaw) > 0 {
			_ = json.Unmarshal(newRaw, &newState)
		}
		items = append(items, map[string]any{
			"id":               id,
			"complaintId":      complaintID,
			"officialNumber":   officialNo,
			"complaintTitle":   title,
			"actorSubject":     actorSub,
			"actorName":        actorName,
			"actorRole":        actorRole,
			"interventionType": iType,
			"reason":           reason,
			"previousState":    prevState,
			"newState":         newState,
			"outcome":          outStr,
			"errorMessage":     errMsg,
			"createdAt":        createdAt,
		})
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"refreshedAt": now,
		"total":       total,
		"limit":       limit,
		"offset":      offset,
		"items":       items,
	})
}
