package main

import (
	"fmt"
	"math"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
)

const absaRequiredAIDisclosure = "Analisis sentimen dihasilkan menggunakan AI untuk membantu memahami pengalaman masyarakat dan bukan merupakan penilaian objektif terhadap kinerja instansi."

var absaAspectLabelsID = map[string]string{
	"response_speed":           "Kecepatan Respon",
	"resolution_effectiveness": "Efektivitas Penyelesaian",
	"staff_professionalism":    "Profesionalisme Petugas",
	"communication_quality":    "Kualitas Komunikasi",
	"procedural_accessibility": "Kemudahan Prosedur",
	"transparency":             "Transparansi Proses",
	"resolution_durability":    "Ketahanan Hasil Penyelesaian",
	"fairness":                 "Keadilan & Ketidakberpihakan",
}

type kasiFeedbackFilter struct {
	kasiFilter
	Aspect    string
	Sentiment string
	Limit     int
	Offset    int
}

func parseKasiFeedbackFilter(r *http.Request, now time.Time) (kasiFeedbackFilter, error) {
	base := parseKasiFilter(r, now)
	q := r.URL.Query()

	aspect := strings.TrimSpace(q.Get("aspect"))
	if aspect != "" && !absaAspectSet[aspect] {
		return kasiFeedbackFilter{}, fmt.Errorf("invalid aspect filter")
	}

	sentiment := strings.TrimSpace(q.Get("sentiment"))
	if sentiment != "" && !absaSentimentSet[sentiment] {
		return kasiFeedbackFilter{}, fmt.Errorf("invalid sentiment filter")
	}

	limit := 20
	if rawLimit := strings.TrimSpace(q.Get("limit")); rawLimit != "" {
		if parsed, err := strconv.Atoi(rawLimit); err == nil {
			if parsed < 1 {
				parsed = 1
			}
			if parsed > 100 {
				parsed = 100
			}
			limit = parsed
		}
	}

	offset := 0
	if rawOffset := strings.TrimSpace(q.Get("offset")); rawOffset != "" {
		if parsed, err := strconv.Atoi(rawOffset); err == nil && parsed >= 0 {
			offset = parsed
		}
	}

	return kasiFeedbackFilter{
		kasiFilter: base,
		Aspect:     aspect,
		Sentiment:  sentiment,
		Limit:      limit,
		Offset:     offset,
	}, nil
}

func (w *workflow) enforceFeedbackMunicipalityScope(r *http.Request) (*staffScope, error) {
	scope, _, err := w.loadSectionHeadScope(r.Context(), r)
	if err != nil {
		return nil, err
	}
	if reqMun := strings.TrimSpace(r.URL.Query().Get("municipalityId")); reqMun != "" {
		if _, parseErr := uuid.Parse(reqMun); parseErr != nil {
			return nil, errUnauthorizedAction
		}
		if reqMun != scope.MunicipalityID {
			return nil, errUnauthorizedAction
		}
	}
	return scope, nil
}

func roundTwoDecimals(v float64) float64 {
	return math.Round(v*100.0) / 100.0
}

func buildFeedbackFilterSQL(munID string, f kasiFeedbackFilter, alias string) (string, func(any) string, func() []any) {
	args := []any{}
	addArg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}
	conds := []string{
		fmt.Sprintf("%s.municipality_id = %s::uuid", alias, addArg(munID)),
		fmt.Sprintf("%s.created_at >= %s", alias, addArg(f.From)),
		fmt.Sprintf("%s.created_at < %s", alias, addArg(f.To)),
	}
	if f.AgencyID != "" {
		conds = append(conds, fmt.Sprintf("%s.responsible_opd_id = %s::uuid", alias, addArg(f.AgencyID)))
	}
	if f.Category != "" {
		conds = append(conds, fmt.Sprintf("%s.category_label = %s", alias, addArg(f.Category)))
	}
	if f.Aspect != "" && f.Sentiment != "" {
		conds = append(conds, fmt.Sprintf(
			"EXISTS (SELECT 1 FROM feedback_absa_results ar_f WHERE ar_f.feedback_id = %s.id AND ar_f.aspect = %s AND ar_f.sentiment = %s)",
			alias, addArg(f.Aspect), addArg(f.Sentiment),
		))
	} else if f.Aspect != "" {
		conds = append(conds, fmt.Sprintf(
			"EXISTS (SELECT 1 FROM feedback_absa_results ar_f WHERE ar_f.feedback_id = %s.id AND ar_f.aspect = %s AND ar_f.sentiment <> 'not_mentioned')",
			alias, addArg(f.Aspect),
		))
	} else if f.Sentiment != "" {
		conds = append(conds, fmt.Sprintf(
			"EXISTS (SELECT 1 FROM feedback_absa_results ar_f WHERE ar_f.feedback_id = %s.id AND ar_f.sentiment = %s)",
			alias, addArg(f.Sentiment),
		))
	}
	return strings.Join(conds, " AND "), addArg, func() []any { return args }
}

func buildResolvedCohortSQL(munID string, f kasiFeedbackFilter) (string, func() []any) {
	args := []any{}
	addArg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}
	conds := []string{
		fmt.Sprintf("c.municipalityId = %s::uuid", addArg(munID)),
		"c.workflow_stage IN ('resolved', 'closed')",
		"c.resolution_state = 'substantively_resolved'",
		fmt.Sprintf("COALESCE(c.resolved_at, c.closed_at, c.updatedAt) >= %s", addArg(f.From)),
		fmt.Sprintf("COALESCE(c.resolved_at, c.closed_at, c.updatedAt) < %s", addArg(f.To)),
	}
	if f.AgencyID != "" {
		conds = append(conds, fmt.Sprintf("COALESCE(cf.responsible_opd_id, c.agencyId) = %s::uuid", addArg(f.AgencyID)))
	}
	if f.Category != "" {
		conds = append(conds, fmt.Sprintf("COALESCE(NULLIF(cf.category_label,''), NULLIF(c.categoryLabel,''), NULLIF(c.suggestedCategory,''), 'Lainnya') = %s", addArg(f.Category)))
	}
	return strings.Join(conds, " AND "), func() []any { return args }
}

type ratingDimensionStats struct {
	Count        int            `json:"count"`
	Mean         *float64       `json:"mean"`
	Median       *float64       `json:"median"`
	Distribution map[string]int `json:"distribution"`
}

func (w *workflow) kasiFeedbackOverviewHandler(rw http.ResponseWriter, r *http.Request) {
	scope, err := w.enforceFeedbackMunicipalityScope(r)
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	f, err := parseKasiFeedbackFilter(r, time.Now())
	if err != nil {
		writeFeedbackError(rw, http.StatusBadRequest, "INVALID_FILTER", err.Error())
		return
	}

	minThreshold := w.feedbackCfg.MinSampleThreshold
	if minThreshold <= 0 {
		minThreshold = 10
	}

	whereFB, _, getFBArgs := buildFeedbackFilterSQL(scope.MunicipalityID, f, "cf")

	var (
		totalFeedback int
		svcMean       *float64
		svcMedian     *float64
		spdMean       *float64
		spdMedian     *float64
		svc1, svc2, svc3, svc4, svc5 int
		spd1, spd2, spd3, spd4, spd5 int
		withComment   int
		analyzed      int
		pending       int
		processing    int
		failed        int
		skipped       int
		disabled      int
	)

	err = w.db.QueryRow(r.Context(), fmt.Sprintf(`
		SELECT
			COUNT(cf.id)::int,
			ROUND(AVG(cf.service_rating)::numeric, 2)::float8,
			ROUND(percentile_cont(0.5) WITHIN GROUP (ORDER BY cf.service_rating)::numeric, 1)::float8,
			ROUND(AVG(cf.speed_rating)::numeric, 2)::float8,
			ROUND(percentile_cont(0.5) WITHIN GROUP (ORDER BY cf.speed_rating)::numeric, 1)::float8,
			COUNT(*) FILTER (WHERE cf.service_rating = 1)::int,
			COUNT(*) FILTER (WHERE cf.service_rating = 2)::int,
			COUNT(*) FILTER (WHERE cf.service_rating = 3)::int,
			COUNT(*) FILTER (WHERE cf.service_rating = 4)::int,
			COUNT(*) FILTER (WHERE cf.service_rating = 5)::int,
			COUNT(*) FILTER (WHERE cf.speed_rating = 1)::int,
			COUNT(*) FILTER (WHERE cf.speed_rating = 2)::int,
			COUNT(*) FILTER (WHERE cf.speed_rating = 3)::int,
			COUNT(*) FILTER (WHERE cf.speed_rating = 4)::int,
			COUNT(*) FILTER (WHERE cf.speed_rating = 5)::int,
			COUNT(*) FILTER (WHERE cf.comment IS NOT NULL AND btrim(cf.comment) <> '')::int,
			COUNT(*) FILTER (WHERE j.status = 'completed')::int,
			COUNT(*) FILTER (WHERE j.status = 'pending')::int,
			COUNT(*) FILTER (WHERE j.status = 'processing')::int,
			COUNT(*) FILTER (WHERE j.status = 'failed')::int,
			COUNT(*) FILTER (WHERE j.status = 'skipped')::int,
			COUNT(*) FILTER (WHERE j.status = 'disabled')::int
		FROM citizen_feedback cf
		LEFT JOIN feedback_absa_jobs j ON j.feedback_id = cf.id
		WHERE %s`, whereFB), getFBArgs()...,
	).Scan(
		&totalFeedback,
		&svcMean, &svcMedian,
		&spdMean, &spdMedian,
		&svc1, &svc2, &svc3, &svc4, &svc5,
		&spd1, &spd2, &spd3, &spd4, &spd5,
		&withComment,
		&analyzed, &pending, &processing, &failed, &skipped, &disabled,
	)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	whereCohort, getCohortArgs := buildResolvedCohortSQL(scope.MunicipalityID, f)
	var totalResolvedComplaints, slaEvaluated, slaCompliant, slaBreached int
	err = w.db.QueryRow(r.Context(), fmt.Sprintf(`
		WITH cohort AS (
			SELECT c.id
			FROM laksaComplaints c
			LEFT JOIN citizen_feedback cf ON cf.complaint_id = c.id
			WHERE %s
		)
		SELECT
			(SELECT COUNT(*)::int FROM cohort),
			COUNT(si.id) FILTER (WHERE si.status <> 'administratively_closed')::int,
			COUNT(si.id) FILTER (WHERE si.status <> 'administratively_closed' AND NOT (si.status = 'breached' OR (si.status = 'active' AND si.due_at <= now()) OR (si.completed_at IS NOT NULL AND si.completed_at > si.due_at)))::int,
			COUNT(si.id) FILTER (WHERE si.status <> 'administratively_closed' AND (si.status = 'breached' OR (si.status = 'active' AND si.due_at <= now()) OR (si.completed_at IS NOT NULL AND si.completed_at > si.due_at)))::int
		FROM cohort ch
		LEFT JOIN complaint_sla_instances si ON si.complaint_id = ch.id`, whereCohort), getCohortArgs()...,
	).Scan(&totalResolvedComplaints, &slaEvaluated, &slaCompliant, &slaBreached)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"municipalityId":          scope.MunicipalityID,
		"municipalityName":        w.lookupMunicipalityName(r.Context(), scope.MunicipalityID, scope.MunicipalityCode),
		"periodFrom":              f.From,
		"periodTo":                f.To,
		"timezone":                "Asia/Jakarta",
		"minSampleThreshold":      minThreshold,
		"insufficientSample":      totalFeedback < minThreshold,
		"totalResolvedComplaints": totalResolvedComplaints,
		"totalFeedback":           totalFeedback,
		"responseRatePct":         safeRatePct(totalFeedback, totalResolvedComplaints),
		"serviceRating": ratingDimensionStats{
			Count:  totalFeedback,
			Mean:   svcMean,
			Median: svcMedian,
			Distribution: map[string]int{
				"1": svc1, "2": svc2, "3": svc3, "4": svc4, "5": svc5,
			},
		},
		"speedRating": ratingDimensionStats{
			Count:  totalFeedback,
			Mean:   spdMean,
			Median: spdMedian,
			Distribution: map[string]int{
				"1": spd1, "2": spd2, "3": spd3, "4": spd4, "5": spd5,
			},
		},
		"absaCoverage": map[string]any{
			"absaEnabled":     w.feedbackCfg.ABSAEnabled,
			"totalWithComment": withComment,
			"analyzedCount":   analyzed,
			"pendingCount":    pending,
			"processingCount": processing,
			"failedCount":     failed,
			"skippedCount":    skipped,
			"disabledCount":   disabled,
			"coverageRatePct": safeRatePct(analyzed, withComment),
		},
		"alignedSlaComparison": map[string]any{
			"evaluatedInstances": slaEvaluated,
			"compliantInstances": slaCompliant,
			"breachedInstances":  slaBreached,
			"complianceRatePct":  safeRatePct(slaCompliant, slaEvaluated),
		},
		"aiDisclosure": absaRequiredAIDisclosure,
	})
}

func (w *workflow) kasiFeedbackTrendsHandler(rw http.ResponseWriter, r *http.Request) {
	scope, err := w.enforceFeedbackMunicipalityScope(r)
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	f, err := parseKasiFeedbackFilter(r, time.Now())
	if err != nil {
		writeFeedbackError(rw, http.StatusBadRequest, "INVALID_FILTER", err.Error())
		return
	}

	minThreshold := w.feedbackCfg.MinSampleThreshold
	if minThreshold <= 0 {
		minThreshold = 10
	}

	truncUnit := "day"
	switch f.Granularity {
	case "weekly":
		truncUnit = "week"
	case "monthly":
		truncUnit = "month"
	}

	whereFB, _, getFBArgs := buildFeedbackFilterSQL(scope.MunicipalityID, f, "cf")
	rows, err := w.db.Query(r.Context(), fmt.Sprintf(`
		WITH bucketed AS (
			SELECT
				to_char(date_trunc('%s', cf.created_at AT TIME ZONE 'Asia/Jakarta'), 'YYYY-MM-DD') AS bucket_key,
				cf.id,
				cf.service_rating,
				cf.speed_rating
			FROM citizen_feedback cf
			WHERE %s
		),
		aspect_counts AS (
			SELECT
				b.bucket_key,
				COUNT(*) FILTER (WHERE ar.sentiment <> 'not_mentioned')::int AS mentioned_cnt,
				COUNT(*) FILTER (WHERE ar.sentiment = 'negative')::int AS negative_cnt
			FROM bucketed b
			JOIN feedback_absa_results ar ON ar.feedback_id = b.id
			GROUP BY b.bucket_key
		)
		SELECT
			b.bucket_key,
			COUNT(b.id)::int,
			ROUND(AVG(b.service_rating)::numeric, 2)::float8,
			ROUND(AVG(b.speed_rating)::numeric, 2)::float8,
			COALESCE(ac.mentioned_cnt, 0)::int,
			COALESCE(ac.negative_cnt, 0)::int
		FROM bucketed b
		LEFT JOIN aspect_counts ac ON ac.bucket_key = b.bucket_key
		GROUP BY b.bucket_key, ac.mentioned_cnt, ac.negative_cnt
		ORDER BY b.bucket_key ASC`, truncUnit, whereFB), getFBArgs()...,
	)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	type trendPoint struct {
		BucketKey             string   `json:"bucketKey"`
		ResponseCount         int      `json:"responseCount"`
		AvgServiceRating      *float64 `json:"avgServiceRating"`
		AvgSpeedRating        *float64 `json:"avgSpeedRating"`
		MentionedAspectCount  int      `json:"mentionedAspectCount"`
		NegativeAspectCount   int      `json:"negativeAspectCount"`
		NegativeAspectRatePct *float64 `json:"negativeAspectRatePct"`
		InsufficientSample    bool     `json:"insufficientSample"`
	}
	series := []trendPoint{}
	for rows.Next() {
		var p trendPoint
		if err = rows.Scan(
			&p.BucketKey,
			&p.ResponseCount,
			&p.AvgServiceRating,
			&p.AvgSpeedRating,
			&p.MentionedAspectCount,
			&p.NegativeAspectCount,
		); err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		p.NegativeAspectRatePct = safeRatePct(p.NegativeAspectCount, p.MentionedAspectCount)
		p.InsufficientSample = p.ResponseCount < minThreshold
		series = append(series, p)
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"granularity":        f.Granularity,
		"timezone":           "Asia/Jakarta",
		"minSampleThreshold": minThreshold,
		"series":             series,
	})
}

func (w *workflow) kasiFeedbackOpdHandler(rw http.ResponseWriter, r *http.Request) {
	scope, err := w.enforceFeedbackMunicipalityScope(r)
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	f, err := parseKasiFeedbackFilter(r, time.Now())
	if err != nil {
		writeFeedbackError(rw, http.StatusBadRequest, "INVALID_FILTER", err.Error())
		return
	}

	minThreshold := w.feedbackCfg.MinSampleThreshold
	if minThreshold <= 0 {
		minThreshold = 10
	}

	whereFB, _, getFBArgs := buildFeedbackFilterSQL(scope.MunicipalityID, f, "cf")
	whereCohort, getCohortArgs := buildResolvedCohortSQL(scope.MunicipalityID, f)

	// Reindex placeholders cleanly by querying feedback stats and aligned cohort SLA stats into Go maps in 2 indexed queries.
	type fbOpdAgg struct {
		OpdID         *string
		OpdLabel      string
		FeedbackCount int
		AvgService    *float64
		AvgSpeed      *float64
	}
	fbRows, err := w.db.Query(r.Context(), fmt.Sprintf(`
		SELECT
			cf.responsible_opd_id::text,
			COALESCE(NULLIF(cf.responsible_opd_label, ''), 'Belum Terdisposisi') AS opd_label,
			COUNT(cf.id)::int,
			ROUND(AVG(cf.service_rating)::numeric, 2)::float8,
			ROUND(AVG(cf.speed_rating)::numeric, 2)::float8
		FROM citizen_feedback cf
		WHERE %s
		GROUP BY cf.responsible_opd_id, COALESCE(NULLIF(cf.responsible_opd_label, ''), 'Belum Terdisposisi')`, whereFB), getFBArgs()...,
	)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer fbRows.Close()

	opdMap := map[string]*fbOpdAgg{}
	opdKey := func(id *string, label string) string {
		if id != nil && *id != "" {
			return "id:" + *id + "|" + label
		}
		return "lbl:" + label
	}
	for fbRows.Next() {
		var item fbOpdAgg
		if err = fbRows.Scan(&item.OpdID, &item.OpdLabel, &item.FeedbackCount, &item.AvgService, &item.AvgSpeed); err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		k := opdKey(item.OpdID, item.OpdLabel)
		cp := item
		opdMap[k] = &cp
	}

	type cohortOpdAgg struct {
		ResolvedCount int
		SLAEvaluated  int
		SLACompliant  int
	}
	cohortMap := map[string]cohortOpdAgg{}
	cRows, err := w.db.Query(r.Context(), fmt.Sprintf(`
		SELECT
			COALESCE(cf.responsible_opd_id, c.agencyId)::text,
			COALESCE(NULLIF(cf.responsible_opd_label,''), NULLIF(ag.label,''), 'Belum Terdisposisi') AS opd_label,
			COUNT(DISTINCT c.id)::int,
			COUNT(si.id) FILTER (WHERE si.status <> 'administratively_closed')::int,
			COUNT(si.id) FILTER (WHERE si.status <> 'administratively_closed' AND NOT (si.status = 'breached' OR (si.status = 'active' AND si.due_at <= now()) OR (si.completed_at IS NOT NULL AND si.completed_at > si.due_at)))::int
		FROM laksaComplaints c
		LEFT JOIN laksaAgencies ag ON ag.id = c.agencyId
		LEFT JOIN citizen_feedback cf ON cf.complaint_id = c.id
		LEFT JOIN complaint_sla_instances si ON si.complaint_id = c.id
		WHERE %s
		GROUP BY 1, 2`, whereCohort), getCohortArgs()...,
	)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer cRows.Close()
	for cRows.Next() {
		var oid *string
		var olabel string
		var resolvedCnt, slaEval, slaOk int
		if err = cRows.Scan(&oid, &olabel, &resolvedCnt, &slaEval, &slaOk); err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		k := opdKey(oid, olabel)
		prev := cohortMap[k]
		prev.ResolvedCount += resolvedCnt
		prev.SLAEvaluated += slaEval
		prev.SLACompliant += slaOk
		cohortMap[k] = prev
		if _, exists := opdMap[k]; !exists {
			opdMap[k] = &fbOpdAgg{OpdID: oid, OpdLabel: olabel}
		}
	}

	// Top negative aspect per historical OPD
	negRows, err := w.db.Query(r.Context(), fmt.Sprintf(`
		SELECT
			cf.responsible_opd_id::text,
			COALESCE(NULLIF(cf.responsible_opd_label, ''), 'Belum Terdisposisi') AS opd_label,
			ar.aspect,
			COUNT(*)::int AS neg_cnt
		FROM citizen_feedback cf
		JOIN feedback_absa_results ar ON ar.feedback_id = cf.id
		WHERE %s AND ar.sentiment = 'negative'
		GROUP BY cf.responsible_opd_id, COALESCE(NULLIF(cf.responsible_opd_label, ''), 'Belum Terdisposisi'), ar.aspect
		ORDER BY neg_cnt DESC, ar.aspect ASC`, whereFB), getFBArgs()...,
	)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer negRows.Close()
	topNegMap := map[string]string{}
	for negRows.Next() {
		var oid *string
		var olabel, aspect string
		var cnt int
		if negRows.Scan(&oid, &olabel, &aspect, &cnt) == nil {
			k := opdKey(oid, olabel)
			if _, ok := topNegMap[k]; !ok && cnt > 0 {
				topNegMap[k] = aspect
			}
		}
	}

	type opdRow struct {
		ResponsibleOpdID       *string  `json:"responsibleOpdId"`
		ResponsibleOpdLabel    string   `json:"responsibleOpdLabel"`
		ResolvedComplaints     int      `json:"resolvedComplaints"`
		FeedbackCount          int      `json:"feedbackCount"`
		ResponseRatePct        *float64 `json:"responseRatePct"`
		AvgServiceRating       *float64 `json:"avgServiceRating"`
		AvgSpeedRating         *float64 `json:"avgSpeedRating"`
		AlignedSLACompliance   *float64 `json:"alignedSlaCompliancePct"`
		AlignedSLAEvaluated    int      `json:"alignedSlaEvaluated"`
		TopNegativeAspect      *string  `json:"topNegativeAspect"`
		TopNegativeAspectLabel *string  `json:"topNegativeAspectLabel"`
		InsufficientSample     bool     `json:"insufficientSample"`
	}

	out := make([]opdRow, 0, len(opdMap))
	for k, fb := range opdMap {
		coh := cohortMap[k]
		var topNeg *string
		var topNegLbl *string
		if asp, ok := topNegMap[k]; ok {
			topNeg = &asp
			lbl := absaAspectLabelsID[asp]
			topNegLbl = &lbl
		}
		out = append(out, opdRow{
			ResponsibleOpdID:       fb.OpdID,
			ResponsibleOpdLabel:    fb.OpdLabel,
			ResolvedComplaints:     coh.ResolvedCount,
			FeedbackCount:          fb.FeedbackCount,
			ResponseRatePct:        safeRatePct(fb.FeedbackCount, coh.ResolvedCount),
			AvgServiceRating:       fb.AvgService,
			AvgSpeedRating:         fb.AvgSpeed,
			AlignedSLACompliance:   safeRatePct(coh.SLACompliant, coh.SLAEvaluated),
			AlignedSLAEvaluated:    coh.SLAEvaluated,
			TopNegativeAspect:      topNeg,
			TopNegativeAspectLabel: topNegLbl,
			InsufficientSample:     fb.FeedbackCount < minThreshold,
		})
	}

	sort.Slice(out, func(i, j int) bool {
		if out[i].FeedbackCount != out[j].FeedbackCount {
			return out[i].FeedbackCount > out[j].FeedbackCount
		}
		if out[i].ResolvedComplaints != out[j].ResolvedComplaints {
			return out[i].ResolvedComplaints > out[j].ResolvedComplaints
		}
		return out[i].ResponsibleOpdLabel < out[j].ResponsibleOpdLabel
	})

	writeJSON(rw, http.StatusOK, map[string]any{
		"minSampleThreshold": minThreshold,
		"aiDisclosure":       absaRequiredAIDisclosure,
		"items":              out,
	})
}

func (w *workflow) kasiFeedbackAspectsHandler(rw http.ResponseWriter, r *http.Request) {
	scope, err := w.enforceFeedbackMunicipalityScope(r)
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	f, err := parseKasiFeedbackFilter(r, time.Now())
	if err != nil {
		writeFeedbackError(rw, http.StatusBadRequest, "INVALID_FILTER", err.Error())
		return
	}

	minThreshold := w.feedbackCfg.MinSampleThreshold
	if minThreshold <= 0 {
		minThreshold = 10
	}

	whereFB, _, getFBArgs := buildFeedbackFilterSQL(scope.MunicipalityID, f, "cf")

	var analyzedFeedbackCount int
	err = w.db.QueryRow(r.Context(), fmt.Sprintf(`
		SELECT COUNT(DISTINCT ar.feedback_id)::int
		FROM citizen_feedback cf
		JOIN feedback_absa_results ar ON ar.feedback_id = cf.id
		WHERE %s`, whereFB), getFBArgs()...,
	).Scan(&analyzedFeedbackCount)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	rows, err := w.db.Query(r.Context(), fmt.Sprintf(`
		SELECT
			ar.aspect,
			COUNT(*) FILTER (WHERE ar.sentiment = 'positive')::int,
			COUNT(*) FILTER (WHERE ar.sentiment = 'negative')::int,
			COUNT(*) FILTER (WHERE ar.sentiment = 'neutral')::int,
			COUNT(*) FILTER (WHERE ar.sentiment = 'mixed')::int,
			COUNT(*) FILTER (WHERE ar.sentiment = 'not_mentioned')::int
		FROM citizen_feedback cf
		JOIN feedback_absa_results ar ON ar.feedback_id = cf.id
		WHERE %s
		GROUP BY ar.aspect`, whereFB), getFBArgs()...,
	)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	type aspectStat struct {
		Aspect               string   `json:"aspect"`
		AspectLabel          string   `json:"aspectLabel"`
		AnalyzedFeedbackCount int     `json:"analyzedFeedbackCount"`
		MentionedCount       int      `json:"mentionedCount"`
		NotMentionedCount    int      `json:"notMentionedCount"`
		MentionFrequencyPct  *float64 `json:"mentionFrequencyPct"`
		PositiveCount        int      `json:"positiveCount"`
		NegativeCount        int      `json:"negativeCount"`
		NeutralCount         int      `json:"neutralCount"`
		MixedCount           int      `json:"mixedCount"`
		PositivePct          *float64 `json:"positivePct"`
		NegativePct          *float64 `json:"negativePct"`
		NeutralPct           *float64 `json:"neutralPct"`
		MixedPct             *float64 `json:"mixedPct"`
		InsufficientSample   bool     `json:"insufficientSample"`
	}

	counts := map[string][5]int{}
	for rows.Next() {
		var aspect string
		var pos, neg, neu, mix, nm int
		if rows.Scan(&aspect, &pos, &neg, &neu, &mix, &nm) == nil {
			counts[aspect] = [5]int{pos, neg, neu, mix, nm}
		}
	}

	items := make([]aspectStat, 0, len(absaAspects))
	dissatisfaction := []aspectStat{}
	for _, asp := range absaAspects {
		c := counts[asp]
		mentioned := c[0] + c[1] + c[2] + c[3]
		st := aspectStat{
			Aspect:                asp,
			AspectLabel:           absaAspectLabelsID[asp],
			AnalyzedFeedbackCount: analyzedFeedbackCount,
			MentionedCount:        mentioned,
			NotMentionedCount:     c[4],
			MentionFrequencyPct:   safeRatePct(mentioned, analyzedFeedbackCount),
			PositiveCount:         c[0],
			NegativeCount:         c[1],
			NeutralCount:          c[2],
			MixedCount:            c[3],
			// Strict requirement: polarity percentages exclude 'not_mentioned' from the denominator.
			PositivePct:        safeRatePct(c[0], mentioned),
			NegativePct:        safeRatePct(c[1], mentioned),
			NeutralPct:         safeRatePct(c[2], mentioned),
			MixedPct:           safeRatePct(c[3], mentioned),
			InsufficientSample: mentioned < minThreshold,
		}
		items = append(items, st)
		if st.NegativeCount > 0 {
			dissatisfaction = append(dissatisfaction, st)
		}
	}

	sort.Slice(dissatisfaction, func(i, j int) bool {
		if dissatisfaction[i].NegativeCount != dissatisfaction[j].NegativeCount {
			return dissatisfaction[i].NegativeCount > dissatisfaction[j].NegativeCount
		}
		pi := 0.0
		if dissatisfaction[i].NegativePct != nil {
			pi = *dissatisfaction[i].NegativePct
		}
		pj := 0.0
		if dissatisfaction[j].NegativePct != nil {
			pj = *dissatisfaction[j].NegativePct
		}
		return pi > pj
	})

	writeJSON(rw, http.StatusOK, map[string]any{
		"taxonomyVersion":           absaTaxonomyVersion,
		"promptVersion":             absaPromptVersion,
		"minSampleThreshold":        minThreshold,
		"analyzedFeedbackCount":     analyzedFeedbackCount,
		"aiDisclosure":              absaRequiredAIDisclosure,
		"aspects":                   items,
		"topDissatisfactionFactors": dissatisfaction,
	})
}

func (w *workflow) kasiFeedbackExcerptsHandler(rw http.ResponseWriter, r *http.Request) {
	scope, err := w.enforceFeedbackMunicipalityScope(r)
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	f, err := parseKasiFeedbackFilter(r, time.Now())
	if err != nil {
		writeFeedbackError(rw, http.StatusBadRequest, "INVALID_FILTER", err.Error())
		return
	}

	args := []any{}
	addArg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}
	conds := []string{
		fmt.Sprintf("cf.municipality_id = %s::uuid", addArg(scope.MunicipalityID)),
		fmt.Sprintf("cf.created_at >= %s", addArg(f.From)),
		fmt.Sprintf("cf.created_at < %s", addArg(f.To)),
		"cf.is_confidential = false",
		"ar.sentiment <> 'not_mentioned'",
		"ar.evidence_excerpt IS NOT NULL",
	}
	if f.AgencyID != "" {
		conds = append(conds, fmt.Sprintf("cf.responsible_opd_id = %s::uuid", addArg(f.AgencyID)))
	}
	if f.Category != "" {
		conds = append(conds, fmt.Sprintf("cf.category_label = %s", addArg(f.Category)))
	}
	if f.Aspect != "" {
		conds = append(conds, fmt.Sprintf("ar.aspect = %s", addArg(f.Aspect)))
	}
	if f.Sentiment != "" {
		conds = append(conds, fmt.Sprintf("ar.sentiment = %s", addArg(f.Sentiment)))
	}
	whereClause := strings.Join(conds, " AND ")

	var total int
	if err = w.db.QueryRow(r.Context(), fmt.Sprintf(`
		SELECT COUNT(*)::int
		FROM feedback_absa_results ar
		JOIN citizen_feedback cf ON cf.id = ar.feedback_id
		WHERE %s`, whereClause), args...,
	).Scan(&total); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	limitPH := addArg(f.Limit)
	offsetPH := addArg(f.Offset)

	rows, err := w.db.Query(r.Context(), fmt.Sprintf(`
		SELECT
			ar.id::text,
			ar.feedback_id::text,
			ar.aspect,
			ar.sentiment,
			ar.evidence_excerpt,
			COALESCE(NULLIF(cf.responsible_opd_label, ''), 'Belum Terdisposisi'),
			cf.category_label,
			cf.service_rating::int,
			cf.speed_rating::int,
			ar.model_id,
			ar.prompt_version,
			cf.created_at
		FROM feedback_absa_results ar
		JOIN citizen_feedback cf ON cf.id = ar.feedback_id
		WHERE %s
		ORDER BY cf.created_at DESC, ar.aspect ASC
		LIMIT %s OFFSET %s`, whereClause, limitPH, offsetPH), args...,
	)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	type excerptItem struct {
		AnalysisID          string    `json:"analysisId"`
		FeedbackID          string    `json:"feedbackId"`
		Aspect              string    `json:"aspect"`
		AspectLabel         string    `json:"aspectLabel"`
		Sentiment           string    `json:"sentiment"`
		EvidenceExcerpt     string    `json:"evidenceExcerpt"`
		ResponsibleOpdLabel string    `json:"responsibleOpdLabel"`
		CategoryLabel       string    `json:"categoryLabel"`
		ServiceRating       int       `json:"serviceRating"`
		SpeedRating         int       `json:"speedRating"`
		ModelID             string    `json:"modelId"`
		PromptVersion       string    `json:"promptVersion"`
		CreatedAt           time.Time `json:"createdAt"`
	}

	items := []excerptItem{}
	for rows.Next() {
		var it excerptItem
		var rawExcerpt string
		if err = rows.Scan(
			&it.AnalysisID,
			&it.FeedbackID,
			&it.Aspect,
			&it.Sentiment,
			&rawExcerpt,
			&it.ResponsibleOpdLabel,
			&it.CategoryLabel,
			&it.ServiceRating,
			&it.SpeedRating,
			&it.ModelID,
			&it.PromptVersion,
			&it.CreatedAt,
		); err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		it.AspectLabel = absaAspectLabelsID[it.Aspect]
		it.EvidenceExcerpt = redactFeedbackPII(rawExcerpt)
		items = append(items, it)
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"total":  total,
		"limit":  f.Limit,
		"offset": f.Offset,
		"items":  items,
	})
}
