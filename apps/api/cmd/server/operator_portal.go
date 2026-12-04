package main

import (
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	viralUpvoteThreshold        = 10
	viralCorroborationThreshold = 3
)

func computeSLAStatus(workflowStage string, slaDueAt, now time.Time) string {
	switch workflowStage {
	case stageResolved, stageClosed, stageRejected:
		return "not_applicable"
	}
	if !slaDueAt.After(now) {
		return "overdue"
	}
	remaining := slaDueAt.Sub(now)
	if remaining <= approachingThreshold {
		return "critical"
	}
	if remaining <= 24*time.Hour {
		return "approaching"
	}
	return "within_limit"
}

func deriveRequiredOperatorAction(workflowStage string, returnedFromOpd, hasRfiResponse bool, unreadCount int) string {
	if hasRfiResponse {
		return "Tinjau Respons RFI"
	}
	switch workflowStage {
	case stagePendingVerification:
		return "Verifikasi Laporan"
	case stagePendingDisposition:
		if returnedFromOpd {
			return "Redistribusi Pengaduan"
		}
		return "Klasifikasi & Disposisi OPD"
	case stagePendingOPDAcceptance:
		if unreadCount > 0 {
			return "Balas Pesan / Pantau OPD"
		}
		return "Pantau Penerimaan OPD"
	case stageInProgress:
		if unreadCount > 0 {
			return "Balas Pesan / Pantau"
		}
		return "Pantau Penanganan OPD"
	case stagePendingResolutionReview:
		return "Review Penyelesaian OPD"
	case stageResolved:
		return "Konfirmasi Penutupan"
	case stageClosed:
		return "Selesai (Ditutup)"
	case stageRejected:
		return "Selesai (Ditolak)"
	default:
		return "Tinjau Laporan"
	}
}

func deriveUrgencyLevel(slaStatus, complaintType string, priorityScore float64) string {
	if slaStatus == "overdue" || slaStatus == "critical" {
		return "critical"
	}
	if slaStatus == "approaching" || complaintType == "oversight" || priorityScore >= 12 {
		return "high"
	}
	if priorityScore >= 5 {
		return "medium"
	}
	return "normal"
}

func isViralComplaint(isPublic bool, workflowStage string, upvotes, corroborations int) bool {
	if !isPublic {
		return false
	}
	switch workflowStage {
	case stageResolved, stageClosed, stageRejected:
		return false
	}
	return upvotes >= viralUpvoteThreshold || corroborations >= viralCorroborationThreshold
}

func parseBBoxParam(raw string) (minLng, minLat, maxLng, maxLat float64, ok bool) {
	parts := strings.Split(strings.TrimSpace(raw), ",")
	if len(parts) != 4 {
		return 0, 0, 0, 0, false
	}
	vals := make([]float64, 4)
	for i, p := range parts {
		v, err := strconv.ParseFloat(strings.TrimSpace(p), 64)
		if err != nil {
			return 0, 0, 0, 0, false
		}
		vals[i] = v
	}
	if vals[0] < -180 || vals[2] > 180 || vals[1] < -90 || vals[3] > 90 || vals[0] > vals[2] || vals[1] > vals[3] {
		return 0, 0, 0, 0, false
	}
	return vals[0], vals[1], vals[2], vals[3], true
}

func quickFilterSQLCondition(quickFilter string) string {
	switch strings.TrimSpace(quickFilter) {
	case "perlu_verifikasi":
		return "c.workflow_stage = 'pending_verification'"
	case "perlu_disposisi":
		return "c.workflow_stage = 'pending_disposition'"
	case "sla_kritis":
		return `c.workflow_stage NOT IN ('resolved', 'closed', 'rejected')
			AND (c.slaDueAt <= now() + interval '24 hours'
				OR EXISTS (
					SELECT 1 FROM complaint_sla_instances si
					WHERE si.complaint_id = c.id
					  AND (si.status = 'breached' OR (si.status = 'active' AND si.due_at <= now() + interval '6 hours'))
				))`
	case "sla_mendekati":
		return `c.workflow_stage NOT IN ('resolved', 'closed', 'rejected')
			AND c.slaDueAt > now()
			AND c.slaDueAt <= now() + interval '24 hours'`
	case "sla_terlampaui":
		return `c.workflow_stage NOT IN ('resolved', 'closed', 'rejected')
			AND (c.slaDueAt <= now()
				OR EXISTS (
					SELECT 1 FROM complaint_sla_instances si
					WHERE si.complaint_id = c.id
					  AND (si.status = 'breached' OR (si.status = 'active' AND si.due_at <= now()))
				))`
	case "chat_belum_dibalas":
		return `c.workflow_stage NOT IN ('resolved', 'closed', 'rejected')
			AND (GREATEST(0, COALESCE(conv.last_message_seq, 0) - COALESCE(myRec.last_read_seq, 0)) > 0
				OR COALESCE(lastMsg.sender_role, '') = 'citizen')`
	case "respons_rfi":
		return `EXISTS (
			SELECT 1 FROM complaint_rfis r
			WHERE r.complaint_id = c.id AND r.status IN ('responded', 'under_review')
		)`
	case "dikembalikan_opd":
		return `c.workflow_stage = 'pending_disposition' AND COALESCE(latestAssign.status, '') = 'returned'`
	case "review_penyelesaian":
		return "c.workflow_stage = 'pending_resolution_review'"
	case "laporan_viral":
		return fmt.Sprintf(`c.isPublic = true
			AND c.workflow_stage NOT IN ('resolved', 'closed', 'rejected')
			AND (c.upvoteCount >= %d OR c.corroborationCount >= %d)`, viralUpvoteThreshold, viralCorroborationThreshold)
	default:
		return ""
	}
}

func mapAuditActivitySummary(eventType, actorRole string) (summary, targetTab string) {
	switch eventType {
	case "operator_reassigned":
		return "Penugasan operator diperbarui", "classification"
	case "complaint_submitted":
		return "Laporan baru masuk untuk verifikasi", "detail"
	case "complaint_approved":
		return "Laporan lolos verifikasi, menunggu disposisi", "classification"
	case "complaint_rejected":
		return "Laporan ditolak pada tahap verifikasi", "detail"
	case "classification_confirmed", "classification_overridden", "classification_manual":
		return "Klasifikasi resmi ditetapkan", "classification"
	case "opd_assigned":
		return "Laporan didisposisikan ke OPD", "classification"
	case "assignment_accepted":
		return "OPD menerima penugasan laporan", "detail"
	case "assignment_returned":
		return "OPD mengembalikan penugasan ke Operator", "classification"
	case "rfi_issued":
		return "Permintaan Informasi (RFI) dikirim ke pelapor", "chat_rfi"
	case "rfi_response_submitted":
		return "Warga mengirimkan respons RFI baru", "chat_rfi"
	case "rfi_reviewed":
		return "Respons RFI ditinjau oleh petugas", "chat_rfi"
	case "rfi_cancelled":
		return "Permintaan Informasi (RFI) dibatalkan", "chat_rfi"
	case "resolution_submitted":
		return "OPD mengajukan laporan penyelesaian untuk ditinjau", "detail"
	case "resolution_approve", "resolution_request_revision", "resolution_close":
		return "Keputusan verifikasi penyelesaian tercatat", "detail"
	case "citizen_message":
		return "Pesan baru diterima dari pelapor", "chat_rfi"
	case "sla_approaching":
		return "Tenggat SLA mendekati batas atau terlewati", "detail"
	default:
		return fmt.Sprintf("Aktivitas: %s (%s)", eventType, actorRole), "activity"
	}
}

func (w *workflow) operatorDashboardHandler(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok {
		http.Error(rw, "unauthorized", http.StatusUnauthorized)
		return
	}
	if !hasAnyRole(id.RealmAccess.Roles, "operator") {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	scope, err := w.loadStaffScope(r.Context(), id)
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if !scope.Roles["operator"] {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	munFilterSQL := ""
	args := []any{scope.Subject}
	if scope.MunicipalityID != "" {
		munFilterSQL = " AND c.municipalityId = $2"
		args = append(args, scope.MunicipalityID)
	}

	var cVerif, cDisp, cSlaApproaching, cSlaOverdue, cChat, cRfi, cReturned, cResReview, cViral int
	counterQuery := fmt.Sprintf(`
		SELECT
			COUNT(*) FILTER (WHERE c.workflow_stage = 'pending_verification')::int,
			COUNT(*) FILTER (WHERE c.workflow_stage = 'pending_disposition')::int,
			COUNT(*) FILTER (WHERE c.workflow_stage NOT IN ('resolved', 'closed', 'rejected')
				AND c.slaDueAt > now()
				AND c.slaDueAt <= now() + interval '24 hours')::int,
			COUNT(*) FILTER (WHERE c.workflow_stage NOT IN ('resolved', 'closed', 'rejected')
				AND (c.slaDueAt <= now()
					OR EXISTS (
						SELECT 1 FROM complaint_sla_instances si
						WHERE si.complaint_id = c.id
						  AND (si.status = 'breached' OR (si.status = 'active' AND si.due_at <= now()))
					)))::int,
			COUNT(*) FILTER (WHERE c.workflow_stage NOT IN ('resolved', 'closed', 'rejected')
				AND (GREATEST(0, COALESCE(conv.last_message_seq, 0) - COALESCE(myRec.last_read_seq, 0)) > 0
					OR COALESCE(lastMsg.sender_role, '') = 'citizen'))::int,
			COUNT(*) FILTER (WHERE EXISTS (
				SELECT 1 FROM complaint_rfis r
				WHERE r.complaint_id = c.id AND r.status IN ('responded', 'under_review')
			))::int,
			COUNT(*) FILTER (WHERE c.workflow_stage = 'pending_disposition' AND COALESCE(latestAssign.status, '') = 'returned')::int,
			COUNT(*) FILTER (WHERE c.workflow_stage = 'pending_resolution_review')::int,
			COUNT(*) FILTER (WHERE c.isPublic = true
				AND c.workflow_stage NOT IN ('resolved', 'closed', 'rejected')
				AND (c.upvoteCount >= %d OR c.corroborationCount >= %d))::int
		FROM laksaComplaints c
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
			SELECT ca.status
			FROM complaint_assignments ca
			WHERE ca.complaint_id = c.id
			ORDER BY ca.created_at DESC
			LIMIT 1
		) latestAssign ON true
		WHERE 1=1 %s`, viralUpvoteThreshold, viralCorroborationThreshold, munFilterSQL)

	if err := w.db.QueryRow(r.Context(), counterQuery, args...).Scan(
		&cVerif, &cDisp, &cSlaApproaching, &cSlaOverdue, &cChat, &cRfi, &cReturned, &cResReview, &cViral,
	); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	cSla := cSlaApproaching + cSlaOverdue

	// Authoritative Personal Operational Performance (strict non-fallback stage timestamps)
	now := time.Now().UTC()
	loc := jakartaLocation()
	localNow := now.In(loc)
	todayStartUTC := time.Date(localNow.Year(), localNow.Month(), localNow.Day(), 0, 0, 0, 0, loc).UTC()

	var processedToday, completedVerif, completedDisp, activeWorkload, opSlaTotal, opSlaOk int
	var verSecs, dispSecs []float64
	perfQuery := `
		SELECT
			(SELECT COUNT(DISTINCT ev.complaint_id)::int
				FROM complaint_audit_events ev
				WHERE ev.actor_subject = $1
				  AND ev.created_at >= $2)::int AS processed_today,
			(SELECT COUNT(*)::int
				FROM laksaComplaints c
				WHERE c.verified_by = $1 AND c.verified_at IS NOT NULL) AS ver_done,
			(SELECT COUNT(DISTINCT ca.complaint_id)::int
				FROM complaint_assignments ca
				WHERE ca.assigned_by_subject = $1) AS disp_done,
			(SELECT COUNT(*)::int
				FROM laksaComplaints c
				WHERE c.assigned_operator_subject = $1
				  AND c.workflow_stage NOT IN ('resolved', 'closed', 'rejected')) AS active_workload,
			(SELECT COALESCE(array_agg(EXTRACT(EPOCH FROM (c.verified_at - c.createdAt))), '{}'::float8[])
				FROM laksaComplaints c
				WHERE c.verified_by = $1
				  AND c.verified_at IS NOT NULL
				  AND c.verified_at >= c.createdAt) AS ver_secs,
			(SELECT COALESCE(array_agg(EXTRACT(EPOCH FROM (fa.first_assigned - c.verified_at))), '{}'::float8[])
				FROM laksaComplaints c
				JOIN (SELECT complaint_id, MIN(created_at) AS first_assigned FROM complaint_assignments WHERE assigned_by_subject = $1 GROUP BY complaint_id) fa
				  ON fa.complaint_id = c.id
				WHERE c.verified_at IS NOT NULL
				  AND fa.first_assigned >= c.verified_at) AS disp_secs,
			(SELECT COUNT(*)::int
				FROM complaint_sla_instances si
				JOIN laksaComplaints c ON c.id = si.complaint_id
				WHERE c.assigned_operator_subject = $1
				  AND si.responsible_actor = 'operator'
				  AND si.status <> 'administratively_closed') AS sla_total,
			(SELECT COUNT(*)::int
				FROM complaint_sla_instances si
				JOIN laksaComplaints c ON c.id = si.complaint_id
				WHERE c.assigned_operator_subject = $1
				  AND si.responsible_actor = 'operator'
				  AND si.status <> 'administratively_closed'
				  AND NOT (si.status = 'breached' OR (si.status = 'active' AND si.due_at < now()) OR (si.completed_at IS NOT NULL AND si.completed_at > si.due_at))) AS sla_ok`
	_ = w.db.QueryRow(r.Context(), perfQuery, scope.Subject, todayStartUTC).Scan(
		&processedToday, &completedVerif, &completedDisp, &activeWorkload,
		&verSecs, &dispSecs, &opSlaTotal, &opSlaOk,
	)

	avgSlice := func(xs []float64) *float64 {
		if len(xs) == 0 {
			return nil
		}
		var sum float64
		for _, x := range xs {
			sum += x
		}
		v := sum / float64(len(xs))
		return &v
	}
	avgVerSec := avgSlice(verSecs)
	medVerSec := computePercentileFloat(verSecs, 0.50)
	avgForwardSec := avgSlice(dispSecs)
	medForwardSec := computePercentileFloat(dispSecs, 0.50)
	forwardSamples := len(dispSecs)
	opSlaCompliancePct := safeRatePct(opSlaOk, opSlaTotal)

	// Actionable priority queue (top 12 complaints requiring operator action ordered by SLA deadline)
	queueQuery := fmt.Sprintf(`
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
		       c.createdAt, c.updatedAt
		FROM laksaComplaints c
		LEFT JOIN laksaAgencies a ON a.id = c.agencyId
		LEFT JOIN government_operator_profiles opProf ON opProf.identity_subject = c.assigned_operator_subject
		LEFT JOIN government_operator_profiles opdProf ON opdProf.identity_subject = c.assigned_opd_staff_subject
		LEFT JOIN complaint_conversations conv ON conv.complaint_id = c.id
		LEFT JOIN complaint_message_receipts myRec ON myRec.conversation_id = conv.id AND myRec.participant_subject = $1
		LEFT JOIN LATERAL (
			SELECT ca.status, ca.return_reason
			FROM complaint_assignments ca
			WHERE ca.complaint_id = c.id
			ORDER BY ca.created_at DESC
			LIMIT 1
		) latestAssign ON true
		WHERE c.workflow_stage NOT IN ('resolved', 'closed', 'rejected') %s
		ORDER BY
			CASE
				WHEN c.workflow_stage IN ('pending_verification', 'pending_disposition', 'pending_resolution_review') THEN 0
				WHEN EXISTS (SELECT 1 FROM complaint_rfis r WHERE r.complaint_id = c.id AND r.status IN ('responded', 'under_review')) THEN 0
				WHEN GREATEST(0, COALESCE(conv.last_message_seq, 0) - COALESCE(myRec.last_read_seq, 0)) > 0 THEN 1
				ELSE 2
			END ASC,
			CASE WHEN c.slaDueAt <= now() THEN 0 ELSE 1 END ASC,
			c.slaDueAt ASC,
			c.priorityScore DESC
		LIMIT 12`, munFilterSQL)

	qRows, err := w.db.Query(r.Context(), queueQuery, args...)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer qRows.Close()

	priorityQueue := []map[string]any{}
	for qRows.Next() {
		item, scanErr := scanEnrichedQueueComplaint(qRows, now)
		if scanErr != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		priorityQueue = append(priorityQueue, item)
	}

	// Recent operational activity feed
	actQuery := fmt.Sprintf(`
		WITH raw_events AS (
			SELECT
				'audit:' || ev.id::text AS id,
				ev.complaint_id::text AS complaint_id,
				COALESCE(c.official_number, '') AS official_number,
				COALESCE(NULLIF(c.effective_title, ''), c.title, LEFT(c.description, 80)) AS complaint_title,
				ev.event_type,
				ev.actor_role,
				ev.created_at
			FROM complaint_audit_events ev
			JOIN laksaComplaints c ON c.id = ev.complaint_id
			WHERE ev.entity_type NOT IN ('inference_job', 'prediction') %s
			ORDER BY ev.created_at DESC
			LIMIT 10
		),
		citizen_msgs AS (
			SELECT
				'msg:' || m.id::text AS id,
				m.complaint_id::text AS complaint_id,
				COALESCE(c.official_number, '') AS official_number,
				COALESCE(NULLIF(c.effective_title, ''), c.title, LEFT(c.description, 80)) AS complaint_title,
				'citizen_message' AS event_type,
				m.sender_role AS actor_role,
				m.created_at
			FROM complaint_messages m
			JOIN laksaComplaints c ON c.id = m.complaint_id
			WHERE m.sender_role = 'citizen' AND m.is_system = false %s
			ORDER BY m.created_at DESC
			LIMIT 6
		),
		sla_alerts AS (
			SELECT
				'sla:' || c.id::text AS id,
				c.id::text AS complaint_id,
				COALESCE(c.official_number, '') AS official_number,
				COALESCE(NULLIF(c.effective_title, ''), c.title, LEFT(c.description, 80)) AS complaint_title,
				'sla_approaching' AS event_type,
				'system' AS actor_role,
				c.slaDueAt AS created_at
			FROM laksaComplaints c
			WHERE c.workflow_stage NOT IN ('resolved', 'closed', 'rejected')
			  AND c.slaDueAt <= now() + interval '24 hours' %s
			ORDER BY c.slaDueAt ASC
			LIMIT 5
		)
		SELECT id, complaint_id, official_number, complaint_title, event_type, actor_role, created_at
		FROM (
			SELECT * FROM raw_events
			UNION ALL
			SELECT * FROM citizen_msgs
			UNION ALL
			SELECT * FROM sla_alerts
		) combined
		ORDER BY created_at DESC
		LIMIT 15`, munFilterSQL, munFilterSQL, munFilterSQL)

	actArgs := []any{}
	if scope.MunicipalityID != "" {
		// munFilterSQL uses $2 in earlier query; rewrite placeholder for standalone activity query ($1)
		actMunSQL := " AND c.municipalityId = $1"
		actQuery = strings.ReplaceAll(actQuery, munFilterSQL, actMunSQL)
		actArgs = append(actArgs, scope.MunicipalityID)
	}

	actRows, err := w.db.Query(r.Context(), actQuery, actArgs...)
	recentActivity := []map[string]any{}
	if err == nil {
		defer actRows.Close()
		for actRows.Next() {
			var aid, cid, offNo, cTitle, evType, aRole string
			var cAt time.Time
			if actRows.Scan(&aid, &cid, &offNo, &cTitle, &evType, &aRole, &cAt) == nil {
				sum, tab := mapAuditActivitySummary(evType, aRole)
				recentActivity = append(recentActivity, map[string]any{
					"id":             aid,
					"complaintId":    cid,
					"officialNumber": offNo,
					"complaintTitle": cTitle,
					"eventType":      evType,
					"summary":        sum,
					"targetTab":      tab,
					"createdAt":      cAt,
				})
			}
		}
	}

	// Current operator availability
	var isAvailable bool = true
	var availErr error
	availErr = w.db.QueryRow(r.Context(), `
		SELECT is_available
		FROM government_operator_profiles
		WHERE identity_subject = $1`, scope.Subject).Scan(&isAvailable)
	if errors.Is(availErr, pgx.ErrNoRows) {
		isAvailable = true
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"counters": map[string]any{
			"perluVerifikasi":    cVerif,
			"perluDisposisi":     cDisp,
			"slaKritis":          cSla,
			"slaMendekati":       cSlaApproaching,
			"slaTerlampaui":      cSlaOverdue,
			"chatBelumDibalas":   cChat,
			"responsRfi":         cRfi,
			"dikembalikanOpd":    cReturned,
			"reviewPenyelesaian": cResReview,
			"laporanViral":       cViral,
		},
		"forwardingKpi": map[string]any{
			"averageForwardingSeconds": avgForwardSec,
			"medianForwardingSeconds":  medForwardSec,
			"sampleCount":              forwardSamples,
			"measurementBasis":         "Selisih waktu ketat dari verifikasi resmi (verified_at) hingga disposisi OPD pertama tanpa fallback ke timestamp tahap lain.",
		},
		"personalPerformance": map[string]any{
			"complaintsProcessedToday":  processedToday,
			"completedVerifications":    completedVerif,
			"completedDispositions":     completedDisp,
			"averageVerificationSeconds": avgVerSec,
			"medianVerificationSeconds":  medVerSec,
			"verificationSampleCount":   len(verSecs),
			"averageDispositionSeconds": avgForwardSec,
			"medianDispositionSeconds":  medForwardSec,
			"dispositionSampleCount":    forwardSamples,
			"operatorSlaCompliancePct":  opSlaCompliancePct,
			"operatorSlaSampleCount":    opSlaTotal,
			"activeWorkload":            activeWorkload,
		},
		"priorityQueue":  priorityQueue,
		"recentActivity": recentActivity,
		"isAvailable":    isAvailable,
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

func scanEnrichedQueueComplaint(rows pgx.Rows, now time.Time) (map[string]any, error) {
	var cid, offNo, munID, title, desc, effTitle, effDesc, dist, city, effDist, effCity, status, stage, cType string
	var lat, lng, effLat, effLng *float64
	var ctxVer, rfiCnt, upvotes, corroborations, unreadCnt int
	var isPublic, hasRfiResponse, returnedFromOpd bool
	var cat, agID, agLabel, sugCat, sugAg, sugSrc, revReason, curAssignID, lastReturnReason *string
	var assignedOpSub, assignedOpName, assignedOpdSub, assignedOpdName *string
	var score *float64
	var prio float64
	var slaDue, cAt, uAt time.Time

	if err := rows.Scan(
		&cid, &offNo, &munID, &title, &desc, &effTitle, &effDesc, &dist, &city, &effDist, &effCity,
		&lat, &lng, &effLat, &effLng,
		&status, &stage, &ctxVer, &cat, &agID, &agLabel, &sugCat, &sugAg, &sugSrc, &score,
		&revReason, &curAssignID, &rfiCnt,
		&isPublic, &upvotes, &corroborations,
		&prio, &slaDue, &cType,
		&assignedOpSub, &assignedOpName, &assignedOpdSub, &assignedOpdName,
		&unreadCnt, &hasRfiResponse, &returnedFromOpd, &lastReturnReason,
		&cAt, &uAt,
	); err != nil {
		return nil, err
	}

	slaStatus := computeSLAStatus(stage, slaDue, now)
	reqAction := deriveRequiredOperatorAction(stage, returnedFromOpd, hasRfiResponse, unreadCnt)
	urgency := deriveUrgencyLevel(slaStatus, cType, prio)
	viral := isViralComplaint(isPublic, stage, upvotes, corroborations)

	return map[string]any{
		"complaintId":             cid,
		"officialNumber":          offNo,
		"municipalityId":          munID,
		"title":                   title,
		"description":             desc,
		"effectiveTitle":          effTitle,
		"effectiveDescription":    effDesc,
		"district":                dist,
		"city":                    city,
		"effectiveDistrict":       effDist,
		"effectiveCity":           effCity,
		"latitude":                lat,
		"longitude":               lng,
		"effectiveLatitude":       effLat,
		"effectiveLongitude":      effLng,
		"status":                  status,
		"workflowStage":           stage,
		"effectiveContextVersion": ctxVer,
		"category":                cat,
		"agencyId":                agID,
		"agency":                  agLabel,
		"suggestedCategory":       sugCat,
		"suggestedAgency":         sugAg,
		"suggestionSource":        sugSrc,
		"score":                   score,
		"reviewReason":            revReason,
		"currentAssignmentId":     curAssignID,
		"activeRfiCount":          rfiCnt,
		"isPublic":                isPublic,
		"upvoteCount":             upvotes,
		"corroborationCount":      corroborations,
		"priorityScore":           prio,
		"slaDueAt":                slaDue,
		"complaintType":           cType,
		"assignedOperatorSubject": assignedOpSub,
		"assignedOperatorName":    assignedOpName,
		"assignedOpdStaffSubject": assignedOpdSub,
		"assignedOpdStaffName":    assignedOpdName,
		"unreadCount":             unreadCnt,
		"hasRfiResponse":          hasRfiResponse,
		"returnedFromOpd":         returnedFromOpd,
		"lastReturnReason":        lastReturnReason,
		"slaStatus":               slaStatus,
		"urgencyLevel":            urgency,
		"requiredAction":          reqAction,
		"isViral":                 viral,
		"createdAt":               cAt,
		"updatedAt":               uAt,
	}, nil
}
