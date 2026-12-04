package main

import (
	"context"
	"fmt"
	"math"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
)

type kasiFilter struct {
	Preset      string
	From        time.Time
	To          time.Time
	PrevFrom    time.Time
	PrevTo      time.Time
	Category    string
	AgencyID    string
	District    string
	Stage       string
	Priority    string
	Granularity string
}

func (w *workflow) loadSectionHeadScope(ctx context.Context, r *http.Request) (*staffScope, *identity, error) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id == nil || id.AuthorizedParty != "internalWeb" {
		return nil, nil, errUnauthorizedAction
	}
	if !hasAnyRole(id.RealmAccess.Roles, "sectionHead") {
		return nil, id, errUnauthorizedAction
	}
	scope, err := w.loadStaffScope(ctx, id)
	if err != nil {
		return nil, id, errUnauthorizedAction
	}
	if scope.MunicipalityID == "" {
		if munID, ok := w.lookupMunicipalityID(ctx, scope.MunicipalityCode); ok {
			scope.MunicipalityID = munID
		} else {
			scope.MunicipalityID = w.municipalityId
		}
	}
	return scope, id, nil
}

func parseKasiFilter(r *http.Request, now time.Time) kasiFilter {
	q := r.URL.Query()
	loc := jakartaLocation()
	localNow := now.In(loc)
	todayStart := time.Date(localNow.Year(), localNow.Month(), localNow.Day(), 0, 0, 0, 0, loc)

	preset := strings.TrimSpace(q.Get("preset"))
	if preset == "" {
		preset = "30d"
	}

	var fromLocal, toLocal time.Time
	toLocal = todayStart.AddDate(0, 0, 1) // exclusive end of today WIB

	switch preset {
	case "today":
		fromLocal = todayStart
	case "7d":
		fromLocal = todayStart.AddDate(0, 0, -6)
	case "month":
		fromLocal = time.Date(localNow.Year(), localNow.Month(), 1, 0, 0, 0, 0, loc)
	case "custom":
		fromStr := strings.TrimSpace(q.Get("from"))
		toStr := strings.TrimSpace(q.Get("to"))
		if f, err := time.ParseInLocation("2006-01-02", fromStr, loc); err == nil {
			fromLocal = f
		} else {
			fromLocal = todayStart.AddDate(0, 0, -29)
		}
		if t, err := time.ParseInLocation("2006-01-02", toStr, loc); err == nil {
			toLocal = t.AddDate(0, 0, 1)
		}
		if !toLocal.After(fromLocal) {
			toLocal = fromLocal.AddDate(0, 0, 1)
		}
	default: // "30d"
		preset = "30d"
		fromLocal = todayStart.AddDate(0, 0, -29)
	}

	span := toLocal.Sub(fromLocal)
	prevToLocal := fromLocal
	prevFromLocal := fromLocal.Add(-span)

	gran := strings.TrimSpace(q.Get("granularity"))
	if gran != "daily" && gran != "weekly" && gran != "monthly" {
		gran = "daily"
	}

	agencyID := strings.TrimSpace(q.Get("agencyId"))
	if agencyID != "" {
		if _, err := uuid.Parse(agencyID); err != nil {
			agencyID = ""
		}
	}

	return kasiFilter{
		Preset:      preset,
		From:        fromLocal.UTC(),
		To:          toLocal.UTC(),
		PrevFrom:    prevFromLocal.UTC(),
		PrevTo:      prevToLocal.UTC(),
		Category:    strings.TrimSpace(q.Get("category")),
		AgencyID:    agencyID,
		District:    strings.TrimSpace(q.Get("district")),
		Stage:       strings.TrimSpace(q.Get("stage")),
		Priority:    strings.TrimSpace(q.Get("priority")),
		Granularity: gran,
	}
}

func appendKasiFilterSQL(f kasiFilter, alias string, conds *[]string, addArg func(any) string) {
	if f.Category != "" {
		*conds = append(*conds, fmt.Sprintf("COALESCE(%s.categoryLabel, %s.suggestedCategory, '') = %s", alias, alias, addArg(f.Category)))
	}
	if f.AgencyID != "" {
		*conds = append(*conds, fmt.Sprintf("%s.agencyId = %s::uuid", alias, addArg(f.AgencyID)))
	}
	if f.District != "" {
		*conds = append(*conds, fmt.Sprintf("COALESCE(NULLIF(%s.effective_district,''), %s.district, '') = %s", alias, alias, addArg(f.District)))
	}
	if f.Stage != "" {
		*conds = append(*conds, fmt.Sprintf("%s.workflow_stage = %s", alias, addArg(f.Stage)))
	}
	switch f.Priority {
	case "critical":
		*conds = append(*conds, fmt.Sprintf("(%s.slaDueAt <= now() + interval '6 hours' OR %s.priorityScore >= 15)", alias, alias))
	case "high":
		*conds = append(*conds, fmt.Sprintf("(%s.priorityScore >= 8 OR %s.complaint_type = 'oversight')", alias, alias))
	case "normal":
		*conds = append(*conds, fmt.Sprintf("(%s.priorityScore < 8 AND %s.complaint_type <> 'oversight')", alias, alias))
	}
}

func buildKasiWhere(municipalityID string, f kasiFilter, alias string) (string, func(any) string, func() []any) {
	args := []any{}
	addArg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}
	conds := []string{fmt.Sprintf("%s.municipalityId = %s::uuid", alias, addArg(municipalityID))}
	appendKasiFilterSQL(f, alias, &conds, addArg)
	return strings.Join(conds, " AND "), addArg, func() []any { return args }
}

// safeRatePct preserves zero-denominator distinction by returning nil instead of misleading 0%.
func safeRatePct(num, denom int) *float64 {
	if denom <= 0 {
		return nil
	}
	val := math.Round(float64(num)/float64(denom)*1000.0) / 10.0
	return &val
}

// computePercentileFloat implements PostgreSQL percentile_cont linear interpolation.
func computePercentileFloat(sorted []float64, p float64) *float64 {
	n := len(sorted)
	if n == 0 {
		return nil
	}
	cp := make([]float64, n)
	copy(cp, sorted)
	sort.Float64s(cp)
	if p <= 0 {
		v := math.Round(cp[0]*10) / 10
		return &v
	}
	if p >= 1 {
		v := math.Round(cp[n-1]*10) / 10
		return &v
	}
	pos := p * float64(n-1)
	lo := int(math.Floor(pos))
	hi := int(math.Ceil(pos))
	frac := pos - float64(lo)
	val := cp[lo]*(1-frac) + cp[hi]*frac
	val = math.Round(val*10) / 10
	return &val
}

// computeViralTrendingScore computes public engagement momentum strictly distinct from SLA urgency.
func computeViralTrendingScore(upvotes24h, corrob24h int, ageHours float64, totalUpvotes, totalCorrob int) float64 {
	if ageHours < 0 {
		ageHours = 0
	}
	recentMomentum := (float64(upvotes24h)*2.0 + float64(corrob24h)*3.5) / math.Pow(ageHours+2.0, 1.2)
	cumulative := math.Log1p(float64(totalUpvotes))*0.5 + float64(totalCorrob)*1.0
	return math.Round((recentMomentum+cumulative)*100.0) / 100.0
}

func kasiStageLabel(stage string) string {
	switch stage {
	case "pending_verification":
		return "Menunggu Verifikasi"
	case "pending_disposition":
		return "Menunggu Disposisi"
	case "pending_opd_acceptance":
		return "Menunggu Penerimaan OPD"
	case "in_progress":
		return "Dalam Penanganan"
	case "pending_resolution_review":
		return "Review Penyelesaian"
	case "resolved":
		return "Selesai"
	case "closed":
		return "Ditutup"
	case "rejected":
		return "Ditolak"
	default:
		return stage
	}
}

func kasiOperatorImbalanceStatus(activeLoad int, meanWorkload float64, isAvailable bool) string {
	load := float64(activeLoad)
	if load > math.Max(5.0, meanWorkload*1.5) {
		return "overload"
	}
	if load < meanWorkload*0.5 && isAvailable {
		return "kapasitas_tersedia"
	}
	return "seimbang"
}

func redactConfidentialTitle(title, officialNumber string, isPublic bool, complaintType string) string {
	if !isPublic || complaintType == "oversight" {
		return "Laporan Pengawasan / Rahasia (Akses Terbatas)"
	}
	if strings.TrimSpace(title) != "" {
		return title
	}
	if strings.TrimSpace(officialNumber) != "" {
		return "Pengaduan " + officialNumber
	}
	return "Pengaduan Warga"
}

func (w *workflow) lookupMunicipalityName(ctx context.Context, munID, munCode string) string {
	var name string
	_ = w.db.QueryRow(ctx, `
		SELECT name
		FROM municipalities
		WHERE municipality_id = $1::uuid OR code = $2
		LIMIT 1`, munID, munCode).Scan(&name)
	if strings.TrimSpace(name) == "" {
		return munCode
	}
	return name
}

// ============================================================================
// KASI-01: Executive Operational Dashboard
// ============================================================================

func (w *workflow) kasiDashboardHandler(rw http.ResponseWriter, r *http.Request) {
	scope, _, err := w.loadSectionHeadScope(r.Context(), r)
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if w.db == nil {
		http.Error(rw, "database unavailable", http.StatusServiceUnavailable)
		return
	}

	now := time.Now().UTC()
	f := parseKasiFilter(r, now)
	munName := w.lookupMunicipalityName(r.Context(), scope.MunicipalityID, scope.MunicipalityCode)

	whereBase, _, getBaseArgs := buildKasiWhere(scope.MunicipalityID, f, "c")

	whereWin, addWinArg, getWinArgs := buildKasiWhere(scope.MunicipalityID, f, "c")
	fromWinPH := addWinArg(f.From)
	toWinPH := addWinArg(f.To)

	wherePeriod, addPeriodArg, getPeriodArgs := buildKasiWhere(scope.MunicipalityID, f, "c")
	fromPH := addPeriodArg(f.From)
	toPH := addPeriodArg(f.To)
	pFromPH := addPeriodArg(f.PrevFrom)
	pToPH := addPeriodArg(f.PrevTo)

	var totalComplaints, precedingTotal, openBacklog, unassignedCount, overdueCount, approachingSlaCount, resolvedCount, viralPublicCount int
	err = w.db.QueryRow(r.Context(), fmt.Sprintf(`
		SELECT
			COUNT(*) FILTER (WHERE c.createdAt >= %s AND c.createdAt < %s)::int,
			COUNT(*) FILTER (WHERE c.createdAt >= %s AND c.createdAt < %s)::int,
			COUNT(*) FILTER (WHERE c.workflow_stage NOT IN ('resolved','closed','rejected'))::int,
			COUNT(*) FILTER (WHERE c.workflow_stage NOT IN ('resolved','closed','rejected') AND (c.assigned_operator_subject IS NULL OR btrim(c.assigned_operator_subject) = ''))::int,
			COUNT(*) FILTER (WHERE c.workflow_stage NOT IN ('resolved','closed','rejected') AND c.slaDueAt <= now())::int,
			COUNT(*) FILTER (WHERE c.workflow_stage NOT IN ('resolved','closed','rejected') AND c.slaDueAt > now() AND c.slaDueAt <= now() + interval '24 hours')::int,
			COUNT(*) FILTER (WHERE c.createdAt >= %s AND c.createdAt < %s AND c.workflow_stage IN ('resolved','closed'))::int,
			COUNT(*) FILTER (WHERE c.isPublic = true AND c.workflow_stage NOT IN ('resolved','closed','rejected') AND (c.upvoteCount >= %d OR c.corroborationCount >= %d))::int
		FROM laksaComplaints c
		WHERE %s`,
		fromPH, toPH, pFromPH, pToPH,
		fromPH, toPH,
		viralUpvoteThreshold, viralCorroborationThreshold,
		wherePeriod,
	), getPeriodArgs()...).Scan(
		&totalComplaints, &precedingTotal, &openBacklog, &unassignedCount,
		&overdueCount, &approachingSlaCount, &resolvedCount, &viralPublicCount,
	)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	volumeDeltaPct := safeRatePct(totalComplaints-precedingTotal, precedingTotal)

	// Statutory SLA compliance in selected period (strictly from complaint_sla_instances)
	var slaEvalCount, slaCompliantCount int
	err = w.db.QueryRow(r.Context(), fmt.Sprintf(`
		SELECT
			COUNT(*) FILTER (WHERE si.status <> 'administratively_closed')::int,
			COUNT(*) FILTER (WHERE si.status <> 'administratively_closed' AND NOT (si.status = 'breached' OR (si.status = 'active' AND si.due_at <= now()) OR (si.completed_at IS NOT NULL AND si.completed_at > si.due_at)))::int
		FROM complaint_sla_instances si
		JOIN laksaComplaints c ON c.id = si.complaint_id
		WHERE %s AND si.started_at >= %s AND si.started_at < %s`,
		whereWin, fromWinPH, toWinPH,
	), getWinArgs()...).Scan(&slaEvalCount, &slaCompliantCount)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	slaCompliancePct := safeRatePct(slaCompliantCount, slaEvalCount)

	// Latency percentiles (verification minutes, disposition minutes, total resolution hours)
	var verMins, dispMins, resHours []float64
	err = w.db.QueryRow(r.Context(), fmt.Sprintf(`
		SELECT
			(SELECT COALESCE(array_agg((EXTRACT(EPOCH FROM (c.verified_at - c.createdAt)) / 60.0)::float8), '{}'::float8[])
			 FROM laksaComplaints c
			 WHERE %s AND c.verified_at IS NOT NULL AND c.verified_at >= c.createdAt AND c.verified_at >= %s AND c.verified_at < %s),
			(SELECT COALESCE(array_agg((EXTRACT(EPOCH FROM (fa.first_assigned - c.verified_at)) / 60.0)::float8), '{}'::float8[])
			 FROM laksaComplaints c
			 JOIN (SELECT complaint_id, MIN(created_at) AS first_assigned FROM complaint_assignments GROUP BY complaint_id) fa ON fa.complaint_id = c.id
			 WHERE %s AND c.verified_at IS NOT NULL AND fa.first_assigned >= c.verified_at AND fa.first_assigned >= %s AND fa.first_assigned < %s),
			(SELECT COALESCE(array_agg((EXTRACT(EPOCH FROM (COALESCE(c.resolved_at, c.closed_at) - c.createdAt)) / 3600.0)::float8), '{}'::float8[])
			 FROM laksaComplaints c
			 WHERE %s AND COALESCE(c.resolved_at, c.closed_at) IS NOT NULL AND COALESCE(c.resolved_at, c.closed_at) >= c.createdAt AND COALESCE(c.resolved_at, c.closed_at) >= %s AND COALESCE(c.resolved_at, c.closed_at) < %s)`,
		whereWin, fromWinPH, toWinPH,
		whereWin, fromWinPH, toWinPH,
		whereWin, fromWinPH, toWinPH,
	), getWinArgs()...).Scan(&verMins, &dispMins, &resHours)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	// Active operators readiness and overload summary
	type opLoadRow struct {
		Available bool
		Load      int
	}
	opRows, err := w.db.Query(r.Context(), `
		SELECT op.is_available,
		       COUNT(c.id) FILTER (WHERE c.workflow_stage NOT IN ('resolved','closed','rejected'))::int AS active_cnt
		FROM government_operator_profiles op
		LEFT JOIN laksaComplaints c ON c.assigned_operator_subject = op.identity_subject AND c.municipalityId = $1::uuid
		WHERE op.staff_role = 'operator' AND op.account_status = 'active' AND op.municipality_code = $2
		GROUP BY op.identity_subject, op.is_available`,
		scope.MunicipalityID, scope.MunicipalityCode,
	)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer opRows.Close()
	opLoads := []opLoadRow{}
	totalOpActive := 0
	availOpCount := 0
	for opRows.Next() {
		var row opLoadRow
		if scanErr := opRows.Scan(&row.Available, &row.Load); scanErr != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		opLoads = append(opLoads, row)
		totalOpActive += row.Load
		if row.Available {
			availOpCount++
		}
	}
	if err := opRows.Err(); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	activeOpCount := len(opLoads)
	meanOpWorkload := 0.0
	if activeOpCount > 0 {
		meanOpWorkload = float64(totalOpActive) / float64(activeOpCount)
	}
	overloadedOpCount := 0
	for _, row := range opLoads {
		if kasiOperatorImbalanceStatus(row.Load, meanOpWorkload, row.Available) == "overload" {
			overloadedOpCount++
		}
	}

	// Stage counts snapshot
	stageRows, err := w.db.Query(r.Context(), fmt.Sprintf(`
		SELECT c.workflow_stage, COUNT(*)::int
		FROM laksaComplaints c
		WHERE %s
		GROUP BY c.workflow_stage
		ORDER BY COUNT(*) DESC, c.workflow_stage ASC`, whereBase), getBaseArgs()...)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer stageRows.Close()
	stageCounts := []map[string]any{}
	for stageRows.Next() {
		var st string
		var cnt int
		if stageRows.Scan(&st, &cnt) == nil {
			stageCounts = append(stageCounts, map[string]any{"stage": st, "count": cnt})
		}
	}

	// Active bottlenecks (WIP vs overdue per open workflow stage)
	bnRows, err := w.db.Query(r.Context(), fmt.Sprintf(`
		SELECT c.workflow_stage,
		       COUNT(*)::int AS wip,
		       COUNT(*) FILTER (WHERE c.slaDueAt <= now())::int AS overdue
		FROM laksaComplaints c
		WHERE %s
		  AND c.workflow_stage IN ('pending_verification','pending_disposition','pending_opd_acceptance','in_progress','pending_resolution_review')
		GROUP BY c.workflow_stage
		ORDER BY wip DESC, overdue DESC, c.workflow_stage ASC`, whereBase), getBaseArgs()...)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer bnRows.Close()
	bottlenecks := []map[string]any{}
	for bnRows.Next() {
		var st string
		var wip, ov int
		if bnRows.Scan(&st, &wip, &ov) == nil {
			bottlenecks = append(bottlenecks, map[string]any{
				"stage":   st,
				"label":   kasiStageLabel(st),
				"wip":     wip,
				"overdue": ov,
			})
		}
	}

	// Top categories & districts in selected period
	topCategories := []map[string]any{}
	if cdRows, cdErr := w.db.Query(r.Context(), fmt.Sprintf(`
		SELECT COALESCE(NULLIF(c.categoryLabel,''), NULLIF(c.suggestedCategory,''), 'Belum Diklasifikasi') AS lbl, COUNT(*)::int
		FROM laksaComplaints c
		WHERE %s AND c.createdAt >= %s AND c.createdAt < %s
		GROUP BY 1 ORDER BY 2 DESC, 1 ASC LIMIT 10`, whereWin, fromWinPH, toWinPH), getWinArgs()...); cdErr == nil {
		defer cdRows.Close()
		for cdRows.Next() {
			var lbl string
			var cnt int
			if cdRows.Scan(&lbl, &cnt) == nil {
				topCategories = append(topCategories, map[string]any{"label": lbl, "count": cnt})
			}
		}
	}

	topDistricts := []map[string]any{}
	if ddRows, ddErr := w.db.Query(r.Context(), fmt.Sprintf(`
		SELECT COALESCE(NULLIF(c.effective_district,''), NULLIF(c.district,''), 'Tidak Tercantum') AS lbl, COUNT(*)::int
		FROM laksaComplaints c
		WHERE %s AND c.createdAt >= %s AND c.createdAt < %s
		GROUP BY 1 ORDER BY 2 DESC, 1 ASC LIMIT 10`, whereWin, fromWinPH, toWinPH), getWinArgs()...); ddErr == nil {
		defer ddRows.Close()
		for ddRows.Next() {
			var lbl string
			var cnt int
			if ddRows.Scan(&lbl, &cnt) == nil {
				topDistricts = append(topDistricts, map[string]any{"label": lbl, "count": cnt})
			}
		}
	}

	// Filter dropdown options (categories, districts, agencies present in this municipality)
	catOpts := []string{}
	if cRows, cErr := w.db.Query(r.Context(), `
		SELECT DISTINCT COALESCE(categoryLabel, suggestedCategory)
		FROM laksaComplaints
		WHERE municipalityId = $1::uuid AND COALESCE(categoryLabel, suggestedCategory, '') <> ''
		ORDER BY 1 ASC`, scope.MunicipalityID); cErr == nil {
		defer cRows.Close()
		for cRows.Next() {
			var lbl string
			if cRows.Scan(&lbl) == nil && lbl != "" {
				catOpts = append(catOpts, lbl)
			}
		}
	}

	agencyOpts := []map[string]string{}
	if oRows, oErr := w.db.Query(r.Context(), `
		SELECT id::text, label FROM laksaAgencies
		WHERE municipality_code = $1 AND enabled = true ORDER BY label ASC`, scope.MunicipalityCode); oErr == nil {
		defer oRows.Close()
		for oRows.Next() {
			var oid, olbl string
			if oRows.Scan(&oid, &olbl) == nil {
				agencyOpts = append(agencyOpts, map[string]string{"id": oid, "label": olbl})
			}
		}
	}

	distOpts := []string{}
	if dRows, dErr := w.db.Query(r.Context(), `
		SELECT DISTINCT COALESCE(NULLIF(effective_district,''), district)
		FROM laksaComplaints
		WHERE municipalityId = $1::uuid AND COALESCE(NULLIF(effective_district,''), district, '') <> ''
		ORDER BY 1 ASC`, scope.MunicipalityID); dErr == nil {
		defer dRows.Close()
		for dRows.Next() {
			var dst string
			if dRows.Scan(&dst) == nil && dst != "" {
				distOpts = append(distOpts, dst)
			}
		}
	}

	// Critical operational alerts
	alerts := []map[string]any{}
	if overdueCount > 0 {
		alerts = append(alerts, map[string]any{
			"id":         "alert_overdue",
			"category":   "SLA",
			"severity":   "high",
			"title":      fmt.Sprintf("%d pengaduan melewati batas SLA", overdueCount),
			"detail":     "Perlu tinjauan supervisi segera untuk mencegah eskalasi berkepanjangan.",
			"count":      overdueCount,
			"targetPath": "/sla",
		})
	}
	if unassignedCount > 0 {
		alerts = append(alerts, map[string]any{
			"id":         "alert_unassigned",
			"category":   "Beban Kerja",
			"severity":   "high",
			"title":      fmt.Sprintf("%d pengaduan belum memiliki operator penanggung jawab", unassignedCount),
			"detail":     "Distribusikan segera ke operator yang tersedia agar tahap verifikasi berjalan.",
			"count":      unassignedCount,
			"targetPath": "/beban-kerja",
		})
	}
	if overloadedOpCount > 0 {
		alerts = append(alerts, map[string]any{
			"id":         "alert_operator_overload",
			"category":   "Operator",
			"severity":   "medium",
			"title":      fmt.Sprintf("%d operator mengalami beban berlebih (overload)", overloadedOpCount),
			"detail":     "Pertimbangkan realokasi antrean ke operator yang memiliki kapasitas tersedia.",
			"count":      overloadedOpCount,
			"targetPath": "/beban-kerja",
		})
	}
	if approachingSlaCount > 0 {
		alerts = append(alerts, map[string]any{
			"id":         "alert_critical_sla",
			"category":   "SLA",
			"severity":   "medium",
			"title":      fmt.Sprintf("%d pengaduan mendekati tenggat SLA (< 24 jam)", approachingSlaCount),
			"detail":     "Pantau prioritas penanganan oleh operator maupun OPD terkait.",
			"count":      approachingSlaCount,
			"targetPath": "/sla",
		})
	}

	// Recent supervisory interventions
	recentInterventions := []map[string]any{}
	if siRows, siErr := w.db.Query(r.Context(), `
		SELECT si.id::text, si.complaint_id::text, COALESCE(c.official_number, ''),
		       si.actor_name, si.intervention_type, si.reason, si.outcome, si.created_at
		FROM supervisory_interventions si
		JOIN laksaComplaints c ON c.id = si.complaint_id
		WHERE si.municipality_id = $1::uuid
		ORDER BY si.created_at DESC LIMIT 8`, scope.MunicipalityID); siErr == nil {
		defer siRows.Close()
		for siRows.Next() {
			var iid, cid, offNo, aName, iType, reason, outcome string
			var ct time.Time
			if siRows.Scan(&iid, &cid, &offNo, &aName, &iType, &reason, &outcome, &ct) == nil {
				recentInterventions = append(recentInterventions, map[string]any{
					"id":               iid,
					"complaintId":      cid,
					"officialNumber":   offNo,
					"actorName":        aName,
					"interventionType": iType,
					"reason":           reason,
					"outcome":          outcome,
					"createdAt":        ct,
				})
			}
		}
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"refreshedAt": now,
		"municipality": map[string]string{
			"id":   scope.MunicipalityID,
			"code": scope.MunicipalityCode,
			"name": munName,
		},
		"period": map[string]any{
			"preset":        f.Preset,
			"from":          f.From,
			"to":            f.To,
			"precedingFrom": f.PrevFrom,
			"precedingTo":   f.PrevTo,
		},
		"kpis": map[string]any{
			"totalComplaints":          totalComplaints,
			"precedingTotalComplaints": precedingTotal,
			"volumeDeltaPct":           volumeDeltaPct,
			"openBacklog":              openBacklog,
			"unassignedCount":          unassignedCount,
			"overdueCount":             overdueCount,
			"approachingSlaCount":      approachingSlaCount,
			"resolvedCount":            resolvedCount,
			"slaCompliancePct":         slaCompliancePct,
			"slaEvaluatedCount":        slaEvalCount,
			"medianVerificationMin":    computePercentileFloat(verMins, 0.50),
			"medianDispositionMin":     computePercentileFloat(dispMins, 0.50),
			"medianResolutionHours":    computePercentileFloat(resHours, 0.50),
			"activeOperatorsCount":     activeOpCount,
			"availableOperatorsCount":  availOpCount,
			"overloadedOperatorsCount": overloadedOpCount,
			"viralPublicCount":         viralPublicCount,
		},
		"stageCounts":         stageCounts,
		"bottlenecks":         bottlenecks,
		"topCategories":       topCategories,
		"topDistricts":        topDistricts,
		"alerts":              alerts,
		"recentInterventions": recentInterventions,
		"filterOptions": map[string]any{
			"categories": catOpts,
			"districts":  distOpts,
			"agencies":   agencyOpts,
		},
	})
}

// ============================================================================
// KASI-03: Operator Performance Monitoring
// ============================================================================

func (w *workflow) kasiOperatorPerformanceHandler(rw http.ResponseWriter, r *http.Request) {
	scope, _, err := w.loadSectionHeadScope(r.Context(), r)
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	now := time.Now().UTC()
	f := parseKasiFilter(r, now)

	rows, err := w.db.Query(r.Context(), `
		SELECT
			op.identity_subject,
			op.full_name,
			op.email,
			op.employee_number,
			op.is_available,
			(SELECT COUNT(*)::int FROM laksaComplaints c WHERE c.municipalityId = $1::uuid AND c.assigned_operator_subject = op.identity_subject AND c.createdAt >= $3 AND c.createdAt < $4) AS assigned_in_period,
			(SELECT COUNT(*)::int FROM laksaComplaints c WHERE c.municipalityId = $1::uuid AND c.assigned_operator_subject = op.identity_subject AND c.workflow_stage NOT IN ('resolved','closed','rejected')) AS active_workload,
			(SELECT COUNT(*)::int FROM laksaComplaints c WHERE c.municipalityId = $1::uuid AND c.verified_by = op.identity_subject AND c.verified_at >= $3 AND c.verified_at < $4) AS verifications_done,
			(SELECT COUNT(DISTINCT ca.complaint_id)::int FROM complaint_assignments ca JOIN laksaComplaints c ON c.id = ca.complaint_id WHERE c.municipalityId = $1::uuid AND ca.assigned_by_subject = op.identity_subject AND ca.created_at >= $3 AND ca.created_at < $4) AS dispositions_done,
			(SELECT COUNT(*)::int FROM laksaComplaints c WHERE c.municipalityId = $1::uuid AND c.assigned_operator_subject = op.identity_subject AND c.workflow_stage = 'pending_verification') AS pend_ver,
			(SELECT COUNT(*)::int FROM laksaComplaints c WHERE c.municipalityId = $1::uuid AND c.assigned_operator_subject = op.identity_subject AND c.workflow_stage = 'pending_disposition') AS pend_disp,
			(SELECT COUNT(*)::int FROM laksaComplaints c WHERE c.municipalityId = $1::uuid AND c.assigned_operator_subject = op.identity_subject AND c.workflow_stage = 'pending_resolution_review') AS pend_res_rev,
			(SELECT COUNT(*)::int FROM laksaComplaints c WHERE c.municipalityId = $1::uuid AND c.assigned_operator_subject = op.identity_subject AND c.workflow_stage NOT IN ('resolved','closed','rejected') AND COALESCE((SELECT m.sender_role FROM complaint_messages m WHERE m.complaint_id = c.id AND m.is_system = false AND m.visibility = 'public_participants' ORDER BY m.seq DESC LIMIT 1),'') = 'citizen') AS unanswered_chats,
			(SELECT COALESCE(array_agg((EXTRACT(EPOCH FROM (c.verified_at - c.createdAt)) / 60.0)::float8), '{}'::float8[])
				FROM laksaComplaints c
				WHERE c.municipalityId = $1::uuid AND c.verified_by = op.identity_subject AND c.verified_at IS NOT NULL AND c.verified_at >= c.createdAt AND c.verified_at >= $3 AND c.verified_at < $4) AS ver_mins,
			(SELECT COALESCE(array_agg((EXTRACT(EPOCH FROM (fa.first_assigned - c.verified_at)) / 60.0)::float8), '{}'::float8[])
				FROM laksaComplaints c
				JOIN (SELECT complaint_id, MIN(created_at) AS first_assigned FROM complaint_assignments GROUP BY complaint_id) fa ON fa.complaint_id = c.id
				WHERE c.municipalityId = $1::uuid AND c.assigned_operator_subject = op.identity_subject AND c.verified_at IS NOT NULL AND fa.first_assigned >= c.verified_at AND fa.first_assigned >= $3 AND fa.first_assigned < $4) AS disp_mins,
			(SELECT COUNT(*)::int FROM complaint_sla_instances si JOIN laksaComplaints c ON c.id = si.complaint_id
				WHERE c.municipalityId = $1::uuid AND c.assigned_operator_subject = op.identity_subject AND si.responsible_actor = 'operator' AND si.started_at >= $3 AND si.started_at < $4 AND si.status <> 'administratively_closed') AS op_sla_total,
			(SELECT COUNT(*)::int FROM complaint_sla_instances si JOIN laksaComplaints c ON c.id = si.complaint_id
				WHERE c.municipalityId = $1::uuid AND c.assigned_operator_subject = op.identity_subject AND si.responsible_actor = 'operator' AND si.started_at >= $3 AND si.started_at < $4 AND si.status <> 'administratively_closed' AND NOT (si.status = 'breached' OR (si.status = 'active' AND si.due_at < now()) OR (si.completed_at IS NOT NULL AND si.completed_at > si.due_at))) AS op_sla_ok
		FROM government_operator_profiles op
		WHERE op.staff_role = 'operator' AND op.account_status = 'active' AND op.municipality_code = $2
		ORDER BY active_workload DESC, op.full_name ASC`,
		scope.MunicipalityID, scope.MunicipalityCode, f.From, f.To,
	)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	operators := []map[string]any{}
	totalActive := 0
	for rows.Next() {
		var sub, fullName, email string
		var empNum *string
		var avail bool
		var assignedInPeriod, activeLoad, verDone, dispDone, pVer, pDisp, pRev, chats, slaTot, slaOk int
		var verMins, dispMins []float64
		if rows.Scan(&sub, &fullName, &email, &empNum, &avail,
			&assignedInPeriod, &activeLoad, &verDone, &dispDone, &pVer, &pDisp, &pRev, &chats,
			&verMins, &dispMins, &slaTot, &slaOk) != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		totalActive += activeLoad
		operators = append(operators, map[string]any{
			"subject":                sub,
			"fullName":               fullName,
			"email":                  email,
			"employeeNumber":         empNum,
			"isAvailable":            avail,
			"assignedComplaints":     assignedInPeriod,
			"activeWorkload":         activeLoad,
			"completedVerifications": verDone,
			"completedDispositions":  dispDone,
			"pendingVerification":    pVer,
			"pendingDisposition":     pDisp,
			"pendingResolutionReview": pRev,
			"unansweredChats":        chats,
			"verificationSampleSize": len(verMins),
			"medianVerificationMin":  computePercentileFloat(verMins, 0.50),
			"p90VerificationMin":     computePercentileFloat(verMins, 0.90),
			"p95VerificationMin":     computePercentileFloat(verMins, 0.95),
			"dispositionSampleSize":  len(dispMins),
			"medianDispositionMin":   computePercentileFloat(dispMins, 0.50),
			"p90DispositionMin":      computePercentileFloat(dispMins, 0.90),
			"p95DispositionMin":      computePercentileFloat(dispMins, 0.95),
			"operatorSlaCompliancePct": safeRatePct(slaOk, slaTot),
			"operatorSlaSampleSize":  slaTot,
		})
	}

	meanWorkload := 0.0
	if len(operators) > 0 {
		meanWorkload = float64(totalActive) / float64(len(operators))
	}
	for _, op := range operators {
		op["imbalanceStatus"] = kasiOperatorImbalanceStatus(
			op["activeWorkload"].(int),
			meanWorkload,
			op["isAvailable"].(bool),
		)
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"refreshedAt":        now,
		"meanActiveWorkload": math.Round(meanWorkload*10) / 10,
		"operators":          operators,
	})
}

// ============================================================================
// KASI-04: Comparative OPD Performance
// ============================================================================

func (w *workflow) kasiOpdPerformanceHandler(rw http.ResponseWriter, r *http.Request) {
	scope, _, err := w.loadSectionHeadScope(r.Context(), r)
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	now := time.Now().UTC()
	f := parseKasiFilter(r, now)

	catCond := ""
	args := []any{scope.MunicipalityID, scope.MunicipalityCode, f.From, f.To}
	if f.Category != "" {
		catCond = " AND COALESCE(c.categoryLabel, c.suggestedCategory, '') = $5"
		args = append(args, f.Category)
	}

	rows, err := w.db.Query(r.Context(), fmt.Sprintf(`
		SELECT
			a.id::text,
			a.label,
			(SELECT COUNT(*)::int FROM complaint_assignments ca JOIN laksaComplaints c ON c.id = ca.complaint_id WHERE ca.agency_id = a.id AND c.municipalityId = $1::uuid AND ca.created_at >= $3 AND ca.created_at < $4 %s) AS total_assigned,
			(SELECT COUNT(*)::int FROM complaint_assignments ca JOIN laksaComplaints c ON c.id = ca.complaint_id WHERE ca.agency_id = a.id AND c.municipalityId = $1::uuid AND ca.status IN ('accepted','completed') AND ca.created_at >= $3 AND ca.created_at < $4 %s) AS accepted_cnt,
			(SELECT COUNT(*)::int FROM complaint_assignments ca JOIN laksaComplaints c ON c.id = ca.complaint_id WHERE ca.agency_id = a.id AND c.municipalityId = $1::uuid AND ca.status = 'returned' AND ca.created_at >= $3 AND ca.created_at < $4 %s) AS returned_cnt,
			(SELECT COUNT(*)::int FROM laksaComplaints c WHERE c.agencyId = a.id AND c.municipalityId = $1::uuid AND c.workflow_stage NOT IN ('resolved','closed','rejected') %s) AS active_open,
			(SELECT COUNT(*)::int FROM laksaComplaints c WHERE c.agencyId = a.id AND c.municipalityId = $1::uuid AND c.workflow_stage IN ('resolved','closed') AND COALESCE(c.resolved_at, c.closed_at) >= $3 AND COALESCE(c.resolved_at, c.closed_at) < $4 %s) AS resolved_cnt,
			(SELECT COALESCE(array_agg((EXTRACT(EPOCH FROM (ca.responded_at - ca.created_at)) / 3600.0)::float8), '{}'::float8[])
				FROM complaint_assignments ca JOIN laksaComplaints c ON c.id = ca.complaint_id
				WHERE ca.agency_id = a.id AND c.municipalityId = $1::uuid AND ca.status IN ('accepted','completed') AND ca.responded_at IS NOT NULL AND ca.responded_at >= ca.created_at AND ca.created_at >= $3 AND ca.created_at < $4 %s) AS accept_hrs,
			(SELECT COALESCE(array_agg((EXTRACT(EPOCH FROM (ev.created_at - ca.responded_at)) / 3600.0)::float8), '{}'::float8[])
				FROM complaint_assignments ca JOIN laksaComplaints c ON c.id = ca.complaint_id
				JOIN complaint_audit_events ev ON ev.complaint_id = c.id AND ev.event_type = 'resolution_submitted'
				WHERE ca.agency_id = a.id AND c.municipalityId = $1::uuid AND ca.responded_at IS NOT NULL AND ev.created_at >= ca.responded_at AND ev.created_at >= $3 AND ev.created_at < $4 %s) AS res_hrs,
			(SELECT COUNT(*)::int FROM complaint_sla_instances si JOIN laksaComplaints c ON c.id = si.complaint_id
				WHERE si.assigned_agency_id = a.id AND c.municipalityId = $1::uuid AND si.responsible_actor = 'opdStaff' AND si.started_at >= $3 AND si.started_at < $4 AND si.status <> 'administratively_closed' %s) AS opd_sla_tot,
			(SELECT COUNT(*)::int FROM complaint_sla_instances si JOIN laksaComplaints c ON c.id = si.complaint_id
				WHERE si.assigned_agency_id = a.id AND c.municipalityId = $1::uuid AND si.responsible_actor = 'opdStaff' AND si.started_at >= $3 AND si.started_at < $4 AND si.status <> 'administratively_closed' AND NOT (si.status = 'breached' OR (si.status = 'active' AND si.due_at <= now()) OR (si.completed_at IS NOT NULL AND si.completed_at > si.due_at)) %s) AS opd_sla_ok
		FROM laksaAgencies a
		WHERE a.municipality_code = $2
		  AND (EXISTS (SELECT 1 FROM complaint_assignments ca WHERE ca.agency_id = a.id) OR EXISTS (SELECT 1 FROM laksaComplaints c WHERE c.agencyId = a.id))
		ORDER BY active_open DESC, total_assigned DESC, a.label ASC`,
		catCond, catCond, catCond, catCond, catCond, catCond, catCond, catCond, catCond,
	), args...)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	agencies := []map[string]any{}
	for rows.Next() {
		var id, label string
		var totAssign, accepted, returned, activeOpen, resolved, slaTot, slaOk int
		var accHrs, resHrs []float64
		if rows.Scan(&id, &label, &totAssign, &accepted, &returned, &activeOpen, &resolved,
			&accHrs, &resHrs, &slaTot, &slaOk) != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		agencies = append(agencies, map[string]any{
			"agencyId":            id,
			"agencyLabel":         label,
			"assignedTotal":       totAssign,
			"acceptedCount":       accepted,
			"returnedCount":       returned,
			"activeOpenCount":     activeOpen,
			"resolvedCount":       resolved,
			"acceptanceRatePct":   safeRatePct(accepted, totAssign),
			"returnRatePct":       safeRatePct(returned, totAssign),
			"slaBreachCount":      slaTot - slaOk,
			"slaEvaluatedCount":   slaTot,
			"slaCompliancePct":    safeRatePct(slaOk, slaTot),
			"responseSampleSize":  len(accHrs),
			"medianResponseHours": computePercentileFloat(accHrs, 0.50),
			"p90ResponseHours":    computePercentileFloat(accHrs, 0.90),
			"p95ResponseHours":    computePercentileFloat(accHrs, 0.95),
			"handlingSampleSize":  len(resHrs),
			"medianHandlingHours": computePercentileFloat(resHrs, 0.50),
			"p90HandlingHours":    computePercentileFloat(resHrs, 0.90),
			"p95HandlingHours":    computePercentileFloat(resHrs, 0.95),
		})
	}
	if err := rows.Err(); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"refreshedAt": now,
		"agencies":    agencies,
	})
}

// ============================================================================
// KASI-05: SLA Compliance & Breach Analysis
// ============================================================================

func (w *workflow) kasiSlaAnalyticsHandler(rw http.ResponseWriter, r *http.Request) {
	scope, _, err := w.loadSectionHeadScope(r.Context(), r)
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	now := time.Now().UTC()
	f := parseKasiFilter(r, now)
	q := r.URL.Query()

	args := []any{scope.MunicipalityID, f.From, f.To}
	addArg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}
	conds := []string{"c.municipalityId = $1::uuid", "si.started_at >= $2", "si.started_at < $3", "si.status <> 'administratively_closed'"}
	if f.Category != "" {
		conds = append(conds, "COALESCE(c.categoryLabel, c.suggestedCategory, '') = "+addArg(f.Category))
	}
	if f.AgencyID != "" {
		conds = append(conds, "si.assigned_agency_id = "+addArg(f.AgencyID)+"::uuid")
	}
	if f.District != "" {
		conds = append(conds, "COALESCE(NULLIF(c.effective_district,''), c.district, '') = "+addArg(f.District))
	}
	if pvID := strings.TrimSpace(q.Get("policyVersionId")); pvID != "" {
		if _, uErr := uuid.Parse(pvID); uErr == nil {
			conds = append(conds, "si.policy_version_id = "+addArg(pvID)+"::uuid")
		}
	}
	if actor := strings.TrimSpace(q.Get("responsibleActor")); actor != "" {
		conds = append(conds, "si.responsible_actor = "+addArg(actor))
	}
	if stageFilter := strings.TrimSpace(q.Get("workflowStage")); stageFilter != "" {
		conds = append(conds, "si.workflow_stage = "+addArg(stageFilter))
	}
	whereSQL := strings.Join(conds, " AND ")

	var evalCnt, breachedCnt, withinLimitCnt, approachingOnlyCnt, criticalOnlyCnt, activeBreachedCnt int
	err = w.db.QueryRow(r.Context(), fmt.Sprintf(`
		SELECT
			COUNT(*)::int,
			COUNT(*) FILTER (WHERE si.status = 'breached' OR (si.status = 'active' AND si.due_at <= now()) OR (si.completed_at IS NOT NULL AND si.completed_at > si.due_at))::int,
			COUNT(*) FILTER (WHERE c.workflow_stage NOT IN ('resolved','closed','rejected') AND ((si.status = 'active' AND si.due_at > now() + interval '24 hours') OR si.status = 'paused'))::int,
			COUNT(*) FILTER (WHERE c.workflow_stage NOT IN ('resolved','closed','rejected') AND si.status = 'active' AND si.due_at > now() + interval '6 hours' AND si.due_at <= now() + interval '24 hours')::int,
			COUNT(*) FILTER (WHERE c.workflow_stage NOT IN ('resolved','closed','rejected') AND si.status = 'active' AND si.due_at > now() AND si.due_at <= now() + interval '6 hours')::int,
			COUNT(*) FILTER (WHERE c.workflow_stage NOT IN ('resolved','closed','rejected') AND (si.status = 'breached' OR (si.status = 'active' AND si.due_at <= now())))::int
		FROM complaint_sla_instances si
		JOIN laksaComplaints c ON c.id = si.complaint_id
		WHERE %s`, whereSQL), args...).Scan(
		&evalCnt, &breachedCnt, &withinLimitCnt, &approachingOnlyCnt, &criticalOnlyCnt, &activeBreachedCnt,
	)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	compliantCnt := evalCnt - breachedCnt
	activeTotal := withinLimitCnt + approachingOnlyCnt + criticalOnlyCnt + activeBreachedCnt
	approachingTotal := approachingOnlyCnt + criticalOnlyCnt

	// Breakdown by statutory policy code
	byPolicy := []map[string]any{}
	pvRows, err := w.db.Query(r.Context(), fmt.Sprintf(`
		SELECT p.code,
		       COUNT(*)::int AS total_cnt,
		       COUNT(*) FILTER (WHERE si.status = 'breached' OR (si.status = 'active' AND si.due_at <= now()) OR (si.completed_at IS NOT NULL AND si.completed_at > si.due_at))::int AS breached_cnt
		FROM complaint_sla_instances si
		JOIN laksaComplaints c ON c.id = si.complaint_id
		JOIN sla_policy_versions pv ON pv.id = si.policy_version_id
		JOIN sla_policies p ON p.id = pv.policy_id
		WHERE %s
		GROUP BY p.code
		ORDER BY total_cnt DESC, p.code ASC`, whereSQL), args...)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer pvRows.Close()
	for pvRows.Next() {
		var pCode string
		var tot, br int
		if pvRows.Scan(&pCode, &tot, &br) == nil {
			comp := tot - br
			byPolicy = append(byPolicy, map[string]any{
				"policyCode":        pCode,
				"totalCount":        tot,
				"compliantCount":    comp,
				"breachedCount":     br,
				"complianceRatePct": safeRatePct(comp, tot),
			})
		}
	}

	// Active high-risk / breached complaints (confidential titles safely masked)
	highRiskComplaints := []map[string]any{}
	hrRows, err := w.db.Query(r.Context(), fmt.Sprintf(`
		SELECT sub.id, sub.official_number, sub.title, sub.is_public, sub.complaint_type,
		       sub.workflow_stage, sub.category_label, sub.agency_label,
		       sub.assigned_operator_subject, sub.assigned_operator_name,
		       sub.due_at, sub.priority_score
		FROM (
			SELECT DISTINCT ON (c.id)
			       c.id::text AS id,
			       COALESCE(c.official_number, '') AS official_number,
			       COALESCE(c.title, '') AS title,
			       c.isPublic AS is_public,
			       COALESCE(c.complaint_type, 'non_oversight') AS complaint_type,
			       c.workflow_stage,
			       COALESCE(NULLIF(c.categoryLabel,''), NULLIF(c.suggestedCategory,''), 'Belum Diklasifikasi') AS category_label,
			       COALESCE(ag.label, c.suggestedAgency, 'Belum Disposisi') AS agency_label,
			       c.assigned_operator_subject,
			       op.full_name AS assigned_operator_name,
			       si.due_at,
			       c.priorityScore AS priority_score
			FROM complaint_sla_instances si
			JOIN laksaComplaints c ON c.id = si.complaint_id
			LEFT JOIN laksaAgencies ag ON ag.id = c.agencyId
			LEFT JOIN government_operator_profiles op ON op.identity_subject = c.assigned_operator_subject
			WHERE %s
			  AND c.workflow_stage NOT IN ('resolved','closed','rejected')
			  AND si.status IN ('active','breached')
			  AND (si.status = 'breached' OR si.due_at <= now() + interval '24 hours')
			ORDER BY c.id, si.due_at ASC
		) sub
		ORDER BY sub.due_at ASC, sub.priority_score DESC
		LIMIT 50`, whereSQL), args...)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer hrRows.Close()
	for hrRows.Next() {
		var cid, offNo, rawTitle, cType, cStage, catLbl, agLbl string
		var isPublic bool
		var opSub, opName *string
		var dueAt time.Time
		var prioScore float64
		if hrRows.Scan(&cid, &offNo, &rawTitle, &isPublic, &cType, &cStage, &catLbl, &agLbl, &opSub, &opName, &dueAt, &prioScore) == nil {
			slaStatus := computeSLAStatus(cStage, dueAt, now)
			minsRem := int(math.Round(dueAt.Sub(now).Minutes()))
			highRiskComplaints = append(highRiskComplaints, map[string]any{
				"id":                      cid,
				"officialNumber":          offNo,
				"title":                   redactConfidentialTitle(rawTitle, offNo, isPublic, cType),
				"workflowStage":           cStage,
				"categoryLabel":           catLbl,
				"agencyLabel":             agLbl,
				"assignedOperatorSubject": opSub,
				"assignedOperatorName":    opName,
				"slaStatus":               slaStatus,
				"slaDueAt":                dueAt,
				"priorityScore":           math.Round(prioScore*100) / 100,
				"minutesRemaining":        minsRem,
			})
		}
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"refreshedAt":                    now,
		"statutoryComplianceIndependent": true,
		"summary": map[string]any{
			"evaluatedCount":    evalCnt,
			"compliantCount":    compliantCnt,
			"breachedCount":     breachedCnt,
			"complianceRatePct": safeRatePct(compliantCnt, evalCnt),
			"activeTotal":       activeTotal,
			"activeBreached":    activeBreachedCnt,
			"approachingCount":  approachingTotal,
			"withinLimitCount":  withinLimitCnt,
		},
		"byPolicy": byPolicy,
		"riskDistribution": map[string]int{
			"withinLimit": withinLimitCnt,
			"approaching": approachingOnlyCnt,
			"critical":    criticalOnlyCnt,
			"overdue":     activeBreachedCnt,
		},
		"highRiskComplaints": highRiskComplaints,
	})
}

// ============================================================================
// KASI-07: Historical Trends & Workflow Bottleneck Analysis
// ============================================================================

func (w *workflow) kasiTrendsHandler(rw http.ResponseWriter, r *http.Request) {
	scope, _, err := w.loadSectionHeadScope(r.Context(), r)
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	now := time.Now().UTC()
	f := parseKasiFilter(r, now)

	truncUnit := "day"
	stepInterval := "1 day"
	dateFmt := "YYYY-MM-DD"
	if f.Granularity == "weekly" {
		truncUnit = "week"
		stepInterval = "1 week"
	} else if f.Granularity == "monthly" {
		truncUnit = "month"
		stepInterval = "1 month"
		dateFmt = "YYYY-MM"
	}

	whereBase, _, getBaseArgs := buildKasiWhere(scope.MunicipalityID, f, "c")
	whereWin, addWinArg, getWinArgs := buildKasiWhere(scope.MunicipalityID, f, "c")
	fromPH := addWinArg(f.From)
	toPH := addWinArg(f.To)

	// Volume inflow, resolved, and rejected time series
	series := []map[string]any{}
	sRows, err := w.db.Query(r.Context(), fmt.Sprintf(`
		WITH buckets AS (
			SELECT generate_series(
				date_trunc('%s', %s::timestamptz AT TIME ZONE 'Asia/Jakarta'),
				date_trunc('%s', (%s::timestamptz - interval '1 second') AT TIME ZONE 'Asia/Jakarta'),
				interval '%s'
			) AS b_local
		)
		SELECT
			to_char(b.b_local, '%s') AS bucket_start,
			(SELECT COUNT(*)::int FROM laksaComplaints c WHERE %s AND date_trunc('%s', c.createdAt AT TIME ZONE 'Asia/Jakarta') = b.b_local) AS inflow_cnt,
			(SELECT COUNT(*)::int FROM laksaComplaints c WHERE %s AND c.workflow_stage IN ('resolved','closed') AND COALESCE(c.resolved_at, c.closed_at) IS NOT NULL AND date_trunc('%s', COALESCE(c.resolved_at, c.closed_at) AT TIME ZONE 'Asia/Jakarta') = b.b_local) AS resolved_cnt,
			(SELECT COUNT(*)::int FROM laksaComplaints c WHERE %s AND c.workflow_stage = 'rejected' AND date_trunc('%s', c.updatedAt AT TIME ZONE 'Asia/Jakarta') = b.b_local) AS rejected_cnt
		FROM buckets b
		ORDER BY b.b_local ASC`,
		truncUnit, fromPH, truncUnit, toPH, stepInterval,
		dateFmt, whereWin, truncUnit, whereWin, truncUnit, whereWin, truncUnit),
		getWinArgs()...)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer sRows.Close()
	for sRows.Next() {
		var bStart string
		var inflow, resolved, rejected int
		if sRows.Scan(&bStart, &inflow, &resolved, &rejected) == nil {
			series = append(series, map[string]any{
				"bucketStart": bStart,
				"inflow":      inflow,
				"resolved":    resolved,
				"rejected":    rejected,
			})
		}
	}

	// Stage-level bottleneck latencies & WIP
	var verArr, dispArr, opdArr, revArr []float64
	var wipVer, wipDisp, wipOpd, wipRev int
	err = w.db.QueryRow(r.Context(), fmt.Sprintf(`
		SELECT
			(SELECT COALESCE(array_agg((EXTRACT(EPOCH FROM (c.verified_at - c.createdAt)) / 3600.0)::float8), '{}'::float8[]) FROM laksaComplaints c WHERE %s AND c.verified_at IS NOT NULL AND c.verified_at >= c.createdAt AND c.createdAt >= %s AND c.createdAt < %s),
			(SELECT COALESCE(array_agg((EXTRACT(EPOCH FROM (fa.first_assigned - c.verified_at)) / 3600.0)::float8), '{}'::float8[]) FROM laksaComplaints c JOIN (SELECT complaint_id, MIN(created_at) AS first_assigned FROM complaint_assignments GROUP BY complaint_id) fa ON fa.complaint_id = c.id WHERE %s AND c.verified_at IS NOT NULL AND fa.first_assigned >= c.verified_at AND c.createdAt >= %s AND c.createdAt < %s),
			(SELECT COALESCE(array_agg((EXTRACT(EPOCH FROM (ev.created_at - ca.responded_at)) / 3600.0)::float8), '{}'::float8[]) FROM complaint_assignments ca JOIN laksaComplaints c ON c.id = ca.complaint_id JOIN complaint_audit_events ev ON ev.complaint_id = c.id AND ev.event_type = 'resolution_submitted' WHERE %s AND ca.responded_at IS NOT NULL AND ev.created_at >= ca.responded_at AND c.createdAt >= %s AND c.createdAt < %s),
			(SELECT COALESCE(array_agg((EXTRACT(EPOCH FROM (c.resolved_at - ev.created_at)) / 3600.0)::float8), '{}'::float8[]) FROM laksaComplaints c JOIN complaint_audit_events ev ON ev.complaint_id = c.id AND ev.event_type = 'resolution_submitted' WHERE %s AND c.resolved_at IS NOT NULL AND c.resolved_at >= ev.created_at AND c.createdAt >= %s AND c.createdAt < %s),
			(SELECT COUNT(*)::int FROM laksaComplaints c WHERE %s AND c.workflow_stage = 'pending_verification'),
			(SELECT COUNT(*)::int FROM laksaComplaints c WHERE %s AND c.workflow_stage = 'pending_disposition'),
			(SELECT COUNT(*)::int FROM laksaComplaints c WHERE %s AND c.workflow_stage IN ('pending_opd_acceptance','in_progress')),
			(SELECT COUNT(*)::int FROM laksaComplaints c WHERE %s AND c.workflow_stage = 'pending_resolution_review')`,
		whereWin, fromPH, toPH,
		whereWin, fromPH, toPH,
		whereWin, fromPH, toPH,
		whereWin, fromPH, toPH,
		whereWin, whereWin, whereWin, whereWin),
		getWinArgs()...,
	).Scan(&verArr, &dispArr, &opdArr, &revArr, &wipVer, &wipDisp, &wipOpd, &wipRev)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	stages := []map[string]any{
		{"stage": "verification", "label": "Verifikasi Operator", "wip": wipVer, "sampleSize": len(verArr), "medianHours": computePercentileFloat(verArr, 0.50), "p90Hours": computePercentileFloat(verArr, 0.90), "p95Hours": computePercentileFloat(verArr, 0.95)},
		{"stage": "disposition", "label": "Disposisi ke OPD", "wip": wipDisp, "sampleSize": len(dispArr), "medianHours": computePercentileFloat(dispArr, 0.50), "p90Hours": computePercentileFloat(dispArr, 0.90), "p95Hours": computePercentileFloat(dispArr, 0.95)},
		{"stage": "opd_handling", "label": "Penanganan Teknis OPD", "wip": wipOpd, "sampleSize": len(opdArr), "medianHours": computePercentileFloat(opdArr, 0.50), "p90Hours": computePercentileFloat(opdArr, 0.90), "p95Hours": computePercentileFloat(opdArr, 0.95)},
		{"stage": "resolution_review", "label": "Review Penyelesaian", "wip": wipRev, "sampleSize": len(revArr), "medianHours": computePercentileFloat(revArr, 0.50), "p90Hours": computePercentileFloat(revArr, 0.90), "p95Hours": computePercentileFloat(revArr, 0.95)},
	}

	notes := []string{}
	for _, st := range stages {
		if st["sampleSize"].(int) == 0 {
			notes = append(notes, fmt.Sprintf("Tahap %s belum memiliki sampel transisi selesai pada periode terpilih (tidak dilakukan interpolasi atau estimasi sintetis).", st["label"]))
		}
	}

	// Open complaint age distribution
	var aLt24, a13, a37, aGt7 int
	err = w.db.QueryRow(r.Context(), fmt.Sprintf(`
		SELECT
			COUNT(*) FILTER (WHERE now() - c.createdAt < interval '24 hours')::int,
			COUNT(*) FILTER (WHERE now() - c.createdAt >= interval '24 hours' AND now() - c.createdAt < interval '3 days')::int,
			COUNT(*) FILTER (WHERE now() - c.createdAt >= interval '3 days' AND now() - c.createdAt < interval '7 days')::int,
			COUNT(*) FILTER (WHERE now() - c.createdAt >= interval '7 days')::int
		FROM laksaComplaints c
		WHERE %s AND c.workflow_stage NOT IN ('resolved','closed','rejected')`, whereBase),
		getBaseArgs()...,
	).Scan(&aLt24, &a13, &a37, &aGt7)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"refreshedAt":           now,
		"granularity":           f.Granularity,
		"series":                series,
		"stageBottlenecks":      stages,
		"openAgeDistribution":   map[string]int{"lt24h": aLt24, "d1to3": a13, "d3to7": a37, "gt7d": aGt7},
		"dataAvailabilityNotes": notes,
	})
}
