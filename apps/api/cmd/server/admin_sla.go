package main

import (
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

type adminSLARuleInput struct {
	RuleCode            string   `json:"ruleCode"`
	RuleName            string   `json:"ruleName"`
	ComplaintType       string   `json:"complaintType"`
	WorkflowStage       string   `json:"workflowStage"`
	DeadlineKind        string   `json:"deadlineKind"`
	ResponsibleActor    string   `json:"responsibleActor"`
	DurationValue       int      `json:"durationValue"`
	TimeUnit            string   `json:"timeUnit"`
	StartEvent          string   `json:"startEvent"`
	CompletionEvent     string   `json:"completionEvent"`
	PausePermitted      bool     `json:"pausePermitted"`
	PauseConditions     []string `json:"pauseConditions"`
	ExtensionPermitted  bool     `json:"extensionPermitted"`
	MaxExtensionValue   *int     `json:"maxExtensionValue"`
	ExtensionTimeUnit   *string  `json:"extensionTimeUnit"`
	ExtensionConditions string   `json:"extensionConditions"`
	ResetOnReturn       bool     `json:"resetOnReturn"`
	BreachAction        string   `json:"breachAction"`
	EscalationTarget    string   `json:"escalationTarget"`
	LegalBasis          string   `json:"legalBasis"`
	ArticleReference    string   `json:"articleReference"`
	EffectiveDate       string   `json:"effectiveDate"`
	VerificationStatus  string   `json:"verificationStatus"`
	WarningThresholdPct int      `json:"warningThresholdPct"`
	CriticalThresholdPct int     `json:"criticalThresholdPct"`
	Notes               string   `json:"notes"`
}

var allowedSLAStartEvents = map[string]bool{
	"complaint_received":         true,
	"verification_completed":     true,
	"missing_info_requested":     true,
	"distributed_to_liaison":     true,
	"opd_response_delivered":     true,
	"coordination_info_received": true,
	"resolution_submitted":       true,
}

func validateSLARuleInputs(rules []adminSLARuleInput) error {
	if len(rules) == 0 {
		return errors.New("at least one SLA rule is required")
	}
	seenCodes := map[string]bool{}
	for idx, r := range rules {
		code := strings.TrimSpace(r.RuleCode)
		if code == "" {
			return fmt.Errorf("rule[%d]: ruleCode is required", idx)
		}
		if seenCodes[code] {
			return fmt.Errorf("rule[%d]: duplicate ruleCode %s", idx, code)
		}
		seenCodes[code] = true
		if strings.TrimSpace(r.RuleName) == "" {
			return fmt.Errorf("rule[%d]: ruleName is required", idx)
		}
		if r.DurationValue <= 0 {
			return fmt.Errorf("rule[%d]: durationValue must be positive", idx)
		}
		if r.TimeUnit != "hours" && r.TimeUnit != "calendar_days" && r.TimeUnit != "working_days" {
			return fmt.Errorf("rule[%d]: invalid timeUnit", idx)
		}
		if r.DeadlineKind != "response" && r.DeadlineKind != "resolution" && r.DeadlineKind != "citizen_action" {
			return fmt.Errorf("rule[%d]: invalid deadlineKind", idx)
		}
		if !allowedSLAStartEvents[strings.TrimSpace(r.StartEvent)] {
			return fmt.Errorf("rule[%d]: unsupported startEvent %q", idx, r.StartEvent)
		}
		if r.WarningThresholdPct <= 0 {
			r.WarningThresholdPct = 75
		}
		if r.CriticalThresholdPct <= 0 {
			r.CriticalThresholdPct = 90
		}
		if r.WarningThresholdPct >= r.CriticalThresholdPct || r.CriticalThresholdPct > 100 {
			return fmt.Errorf("rule[%d]: warningThresholdPct must be less than criticalThresholdPct (<= 100)", idx)
		}
		if r.ExtensionPermitted && r.MaxExtensionValue != nil && *r.MaxExtensionValue <= 0 {
			return fmt.Errorf("rule[%d]: maxExtensionValue must be positive when provided", idx)
		}
		if strings.TrimSpace(r.LegalBasis) == "" || strings.TrimSpace(r.ArticleReference) == "" {
			return fmt.Errorf("rule[%d]: legalBasis and articleReference are required", idx)
		}
	}
	return nil
}

func (w *workflow) adminListSLAPoliciesHandler(rw http.ResponseWriter, r *http.Request) {
	rows, err := w.db.Query(r.Context(), `
		SELECT
			p.id::text, p.municipality_id::text, p.municipality_name, p.code, p.regulation_title, p.regulation_number, p.source_url,
			pv.id::text, pv.calendar_id::text, c.name, pv.version_number, pv.effective_from, pv.effective_to,
			pv.verification_status, pv.status, pv.is_active, pv.modified_by, pv.updated_at,
			(SELECT COUNT(*)::int FROM complaint_sla_instances si WHERE si.policy_version_id = pv.id)
		FROM sla_policies p
		JOIN sla_policy_versions pv ON pv.policy_id = p.id
		JOIN sla_calendars c ON c.id = pv.calendar_id
		ORDER BY p.municipality_name ASC, p.code ASC, pv.version_number DESC`)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	versions := []map[string]any{}
	for rows.Next() {
		var pID, munID, munName, code, regTitle, regNum, srcURL, pvID, calID, calName, verStatus, status, modBy string
		var verNum, instanceCnt int
		var effFrom, updatedAt time.Time
		var effTo *time.Time
		var isActive bool
		if rows.Scan(&pID, &munID, &munName, &code, &regTitle, &regNum, &srcURL,
			&pvID, &calID, &calName, &verNum, &effFrom, &effTo,
			&verStatus, &status, &isActive, &modBy, &updatedAt, &instanceCnt) != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		ruleRows, _ := w.db.Query(r.Context(), `
			SELECT id::text, rule_code, rule_name, complaint_type, workflow_stage, deadline_kind, responsible_actor,
			       duration_value, time_unit, start_event, completion_event, pause_permitted, pause_conditions,
			       extension_permitted, max_extension_value, extension_time_unit, extension_conditions,
			       reset_on_return, breach_action, escalation_target, legal_basis, article_reference,
			       effective_date, verification_status, warning_threshold_pct, critical_threshold_pct, notes
			FROM sla_rules WHERE policy_version_id = $1::uuid ORDER BY rule_code ASC`, pvID)
		rules := []map[string]any{}
		if ruleRows != nil {
			for ruleRows.Next() {
				var rID, rc, rn, ct, ws, dk, ra, tu, se, ce, extCond, ba, et, lb, ar, rvs, notes string
				var dur, warnPct, critPct int
				var pausePerm, extPerm, resetRet bool
				var pauseCond []string
				var maxExt *int
				var extUnit *string
				var effDate time.Time
				if ruleRows.Scan(&rID, &rc, &rn, &ct, &ws, &dk, &ra, &dur, &tu, &se, &ce,
					&pausePerm, &pauseCond, &extPerm, &maxExt, &extUnit, &extCond,
					&resetRet, &ba, &et, &lb, &ar, &effDate, &rvs, &warnPct, &critPct, &notes) == nil {
					if pauseCond == nil {
						pauseCond = []string{}
					}
					rules = append(rules, map[string]any{
						"id":                   rID,
						"ruleCode":             rc,
						"ruleName":             rn,
						"complaintType":        ct,
						"workflowStage":        ws,
						"deadlineKind":         dk,
						"responsibleActor":     ra,
						"durationValue":        dur,
						"timeUnit":             tu,
						"startEvent":           se,
						"completionEvent":      ce,
						"pausePermitted":       pausePerm,
						"pauseConditions":      pauseCond,
						"extensionPermitted":   extPerm,
						"maxExtensionValue":    maxExt,
						"extensionTimeUnit":    extUnit,
						"extensionConditions":  extCond,
						"resetOnReturn":        resetRet,
						"breachAction":         ba,
						"escalationTarget":     et,
						"legalBasis":           lb,
						"articleReference":     ar,
						"effectiveDate":        effDate.Format("2006-01-02"),
						"verificationStatus":   rvs,
						"warningThresholdPct":  warnPct,
						"criticalThresholdPct": critPct,
						"notes":                notes,
					})
				}
			}
			ruleRows.Close()
		}

		versions = append(versions, map[string]any{
			"policyId":           pID,
			"municipalityId":     munID,
			"municipalityName":   munName,
			"policyCode":         code,
			"regulationTitle":    regTitle,
			"regulationNumber":   regNum,
			"sourceUrl":          srcURL,
			"policyVersionId":    pvID,
			"calendarId":         calID,
			"calendarName":       calName,
			"versionNumber":      verNum,
			"effectiveFrom":      effFrom.Format("2006-01-02"),
			"effectiveTo":        effTo,
			"verificationStatus": verStatus,
			"status":             status,
			"isActive":           isActive,
			"modifiedBy":         modBy,
			"updatedAt":          updatedAt,
			"activeInstances":    instanceCnt,
			"ruleCount":          len(rules),
			"rules":              rules,
		})
	}
	writeJSON(rw, http.StatusOK, map[string]any{"items": versions, "total": len(versions)})
}

func (w *workflow) adminCreateSLAPolicyHandler(rw http.ResponseWriter, r *http.Request) {
	var in struct {
		MunicipalityCode string              `json:"municipalityCode"`
		PolicyCode       string              `json:"policyCode"`
		RegulationTitle  string              `json:"regulationTitle"`
		RegulationNumber string              `json:"regulationNumber"`
		SourceURL        string              `json:"sourceUrl"`
		CalendarID       string              `json:"calendarId"`
		EffectiveFrom    string              `json:"effectiveFrom"`
		Rules            []adminSLARuleInput `json:"rules"`
	}
	if err := decodeStrictJSON(rw, r, 65536, &in); err != nil {
		http.Error(rw, "invalid SLA policy payload", http.StatusBadRequest)
		return
	}
	in.MunicipalityCode = strings.TrimSpace(in.MunicipalityCode)
	in.PolicyCode = strings.TrimSpace(in.PolicyCode)
	in.RegulationTitle = strings.TrimSpace(in.RegulationTitle)
	in.RegulationNumber = strings.TrimSpace(in.RegulationNumber)
	in.CalendarID = strings.TrimSpace(in.CalendarID)
	if in.PolicyCode == "" || in.RegulationTitle == "" || in.RegulationNumber == "" {
		http.Error(rw, "policyCode, regulationTitle, and regulationNumber are required", http.StatusBadRequest)
		return
	}
	munUUID, ok := w.lookupMunicipalityID(r.Context(), in.MunicipalityCode)
	if !ok {
		http.Error(rw, "unknown municipalityCode", http.StatusBadRequest)
		return
	}
	if _, err := uuid.Parse(in.CalendarID); err != nil {
		http.Error(rw, "valid calendarId is required", http.StatusBadRequest)
		return
	}
	effFrom, err := time.Parse("2006-01-02", strings.TrimSpace(in.EffectiveFrom))
	if err != nil {
		http.Error(rw, "effectiveFrom must be YYYY-MM-DD", http.StatusBadRequest)
		return
	}
	if err := validateSLARuleInputs(in.Rules); err != nil {
		http.Error(rw, err.Error(), http.StatusBadRequest)
		return
	}

	var munName string
	_ = w.db.QueryRow(r.Context(), `SELECT name FROM municipalities WHERE code = $1`, in.MunicipalityCode).Scan(&munName)
	if munName == "" {
		munName = in.MunicipalityCode
	}
	actor := currentActor(r)
	actorLabel := "admin"
	if actor != nil && actor.Name != "" {
		actorLabel = actor.Name
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var pID, pvID string
	err = tx.QueryRow(r.Context(), `
		INSERT INTO sla_policies (municipality_id, code, municipality_name, regulation_title, regulation_number, source_url)
		VALUES ($1::uuid, $2, $3, $4, $5, $6)
		RETURNING id::text`,
		munUUID, in.PolicyCode, munName, in.RegulationTitle, in.RegulationNumber, strings.TrimSpace(in.SourceURL),
	).Scan(&pID)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			http.Error(rw, "policyCode already exists", http.StatusConflict)
			return
		}
		http.Error(rw, "failed to create SLA policy", http.StatusBadRequest)
		return
	}

	err = tx.QueryRow(r.Context(), `
		INSERT INTO sla_policy_versions (
			policy_id, calendar_id, version_number, effective_from, verification_status, status, is_active, modified_by
		) VALUES ($1::uuid, $2::uuid, 1, $3::date, 'draft', 'draft', false, $4)
		RETURNING id::text`, pID, in.CalendarID, effFrom.Format("2006-01-02"), actorLabel).Scan(&pvID)
	if err != nil {
		http.Error(rw, "failed to create SLA policy version", http.StatusBadRequest)
		return
	}

	for _, rl := range in.Rules {
		warn := rl.WarningThresholdPct
		if warn <= 0 {
			warn = 75
		}
		crit := rl.CriticalThresholdPct
		if crit <= 0 {
			crit = 90
		}
		ba := rl.BreachAction
		if ba == "" {
			ba = "escalate"
		}
		eff := effFrom.Format("2006-01-02")
		if strings.TrimSpace(rl.EffectiveDate) != "" {
			eff = strings.TrimSpace(rl.EffectiveDate)
		}
		rvs := "draft"
		if rl.VerificationStatus == "verified" {
			rvs = "verified"
		}
		pauseConds := rl.PauseConditions
		if pauseConds == nil {
			pauseConds = []string{}
		}
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO sla_rules (
				policy_version_id, municipality_id, rule_code, rule_name, complaint_type, workflow_stage,
				deadline_kind, responsible_actor, duration_value, time_unit, start_event, completion_event,
				pause_permitted, pause_conditions, extension_permitted, max_extension_value, extension_time_unit,
				extension_conditions, reset_on_return, breach_action, escalation_target,
				legal_basis, article_reference, effective_date, verification_status,
				warning_threshold_pct, critical_threshold_pct, notes
			) VALUES ($1::uuid,$2::uuid,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24::date,$25,$26,$27,$28)`,
			pvID, munUUID, strings.TrimSpace(rl.RuleCode), strings.TrimSpace(rl.RuleName),
			nonEmptyOr(rl.ComplaintType, "all"), nonEmptyOr(rl.WorkflowStage, "verification"),
			rl.DeadlineKind, nonEmptyOr(rl.ResponsibleActor, "operator"), rl.DurationValue, rl.TimeUnit,
			rl.StartEvent, nonEmptyOr(rl.CompletionEvent, "completed"),
			rl.PausePermitted, pauseConds, rl.ExtensionPermitted, rl.MaxExtensionValue, rl.ExtensionTimeUnit,
			strings.TrimSpace(rl.ExtensionConditions), rl.ResetOnReturn, ba, strings.TrimSpace(rl.EscalationTarget),
			strings.TrimSpace(rl.LegalBasis), strings.TrimSpace(rl.ArticleReference), eff, rvs, warn, crit, strings.TrimSpace(rl.Notes),
		); err != nil {
			http.Error(rw, "failed to save SLA rules: "+err.Error(), http.StatusBadRequest)
			return
		}
	}

	if err := tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	w.recordAdminAudit(r.Context(), r, actor, "sla_policy_created", "sla_policy", pvID, in.MunicipalityCode, "success", "", nil, map[string]any{"policyCode": in.PolicyCode, "version": 1, "status": "draft", "ruleCount": len(in.Rules)})
	writeJSON(rw, http.StatusCreated, map[string]any{"policyId": pID, "policyVersionId": pvID, "policyCode": in.PolicyCode, "versionNumber": 1, "status": "draft"})
}

func nonEmptyOr(s, fallback string) string {
	s = strings.TrimSpace(s)
	if s == "" {
		return fallback
	}
	return s
}

func (w *workflow) adminCloneSLAPolicyVersionHandler(rw http.ResponseWriter, r *http.Request) {
	policyID := strings.TrimSpace(r.PathValue("policyId"))
	if _, err := uuid.Parse(policyID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var in struct {
		SourceVersionID string `json:"sourceVersionId"`
		EffectiveFrom   string `json:"effectiveFrom"`
		CalendarID      string `json:"calendarId"`
	}
	_ = decodeStrictJSON(rw, r, 4096, &in)
	actor := currentActor(r)
	actorLabel := "admin"
	if actor != nil && actor.Name != "" {
		actorLabel = actor.Name
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var maxVer int
	var munID string
	err = tx.QueryRow(r.Context(), `
		SELECT COALESCE(MAX(pv.version_number), 0), p.municipality_id::text
		FROM sla_policies p
		LEFT JOIN sla_policy_versions pv ON pv.policy_id = p.id
		WHERE p.id = $1::uuid
		GROUP BY p.id, p.municipality_id`, policyID).Scan(&maxVer, &munID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	srcID := strings.TrimSpace(in.SourceVersionID)
	var srcCalID string
	var srcEff time.Time
	if srcID == "" {
		err = tx.QueryRow(r.Context(), `SELECT id::text, calendar_id::text, effective_from FROM sla_policy_versions WHERE policy_id = $1::uuid ORDER BY version_number DESC LIMIT 1`, policyID).Scan(&srcID, &srcCalID, &srcEff)
	} else {
		err = tx.QueryRow(r.Context(), `SELECT calendar_id::text, effective_from FROM sla_policy_versions WHERE id = $1::uuid AND policy_id = $2::uuid`, srcID, policyID).Scan(&srcCalID, &srcEff)
	}
	if err != nil {
		http.Error(rw, "source policy version not found", http.StatusNotFound)
		return
	}
	calID := srcCalID
	if strings.TrimSpace(in.CalendarID) != "" {
		calID = strings.TrimSpace(in.CalendarID)
	}
	eff := time.Now().UTC().Format("2006-01-02")
	if strings.TrimSpace(in.EffectiveFrom) != "" {
		eff = strings.TrimSpace(in.EffectiveFrom)
	}

	var newVerID string
	nextVer := maxVer + 1
	err = tx.QueryRow(r.Context(), `
		INSERT INTO sla_policy_versions (policy_id, calendar_id, version_number, effective_from, verification_status, status, is_active, modified_by)
		VALUES ($1::uuid, $2::uuid, $3, $4::date, 'draft', 'draft', false, $5)
		RETURNING id::text`, policyID, calID, nextVer, eff, actorLabel).Scan(&newVerID)
	if err != nil {
		http.Error(rw, "failed to create draft version", http.StatusBadRequest)
		return
	}

	_, err = tx.Exec(r.Context(), `
		INSERT INTO sla_rules (
			policy_version_id, municipality_id, rule_code, rule_name, complaint_type, workflow_stage,
			deadline_kind, responsible_actor, duration_value, time_unit, start_event, completion_event,
			pause_permitted, pause_conditions, extension_permitted, max_extension_value, extension_time_unit,
			extension_conditions, reset_on_return, breach_action, escalation_target,
			legal_basis, article_reference, effective_date, verification_status,
			warning_threshold_pct, critical_threshold_pct, notes
		)
		SELECT
			$1::uuid, municipality_id, rule_code, rule_name, complaint_type, workflow_stage,
			deadline_kind, responsible_actor, duration_value, time_unit, start_event, completion_event,
			pause_permitted, pause_conditions, extension_permitted, max_extension_value, extension_time_unit,
			extension_conditions, reset_on_return, breach_action, escalation_target,
			legal_basis, article_reference, $2::date, 'draft',
			warning_threshold_pct, critical_threshold_pct, notes
		FROM sla_rules WHERE policy_version_id = $3::uuid`, newVerID, eff, srcID)
	if err != nil {
		http.Error(rw, "failed to clone SLA rules", http.StatusServiceUnavailable)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	munCode := municipalityUUIDToCode(munID)
	w.recordAdminAudit(r.Context(), r, actor, "sla_version_draft_created", "sla_policy_version", newVerID, munCode, "success", "", map[string]any{"sourceVersionId": srcID}, map[string]any{"policyVersionId": newVerID, "versionNumber": nextVer, "status": "draft"})
	writeJSON(rw, http.StatusCreated, map[string]any{"policyId": policyID, "policyVersionId": newVerID, "versionNumber": nextVer, "status": "draft"})
}

func (w *workflow) adminUpdateSLADraftVersionHandler(rw http.ResponseWriter, r *http.Request) {
	verID := strings.TrimSpace(r.PathValue("versionId"))
	if _, err := uuid.Parse(verID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var curStatus, munID string
	err := w.db.QueryRow(r.Context(), `
		SELECT pv.status, p.municipality_id::text
		FROM sla_policy_versions pv JOIN sla_policies p ON p.id = pv.policy_id
		WHERE pv.id = $1::uuid`, verID).Scan(&curStatus, &munID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if curStatus != "draft" {
		http.Error(rw, "hanya versi berstatus Draft yang dapat diubah; buat versi baru untuk mengubah kebijakan yang telah dipublikasikan", http.StatusConflict)
		return
	}

	var in struct {
		CalendarID    string              `json:"calendarId"`
		EffectiveFrom string              `json:"effectiveFrom"`
		Rules         []adminSLARuleInput `json:"rules"`
	}
	if err := decodeStrictJSON(rw, r, 65536, &in); err != nil {
		http.Error(rw, "invalid draft version payload", http.StatusBadRequest)
		return
	}
	if err := validateSLARuleInputs(in.Rules); err != nil {
		http.Error(rw, err.Error(), http.StatusBadRequest)
		return
	}
	if _, err := uuid.Parse(in.CalendarID); err != nil {
		http.Error(rw, "valid calendarId is required", http.StatusBadRequest)
		return
	}
	effFrom, err := time.Parse("2006-01-02", strings.TrimSpace(in.EffectiveFrom))
	if err != nil {
		http.Error(rw, "effectiveFrom must be YYYY-MM-DD", http.StatusBadRequest)
		return
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	actor := currentActor(r)
	actorLabel := "admin"
	if actor != nil && actor.Name != "" {
		actorLabel = actor.Name
	}

	if _, err := tx.Exec(r.Context(), `
		UPDATE sla_policy_versions
		SET calendar_id = $2::uuid, effective_from = $3::date, modified_by = $4, updated_at = now()
		WHERE id = $1::uuid AND status = 'draft'`, verID, in.CalendarID, effFrom.Format("2006-01-02"), actorLabel); err != nil {
		http.Error(rw, "failed to update draft version", http.StatusBadRequest)
		return
	}
	if _, err := tx.Exec(r.Context(), `DELETE FROM sla_rules WHERE policy_version_id = $1::uuid`, verID); err != nil {
		http.Error(rw, "failed to replace rules", http.StatusServiceUnavailable)
		return
	}
	for _, rl := range in.Rules {
		warn := rl.WarningThresholdPct
		if warn <= 0 {
			warn = 75
		}
		crit := rl.CriticalThresholdPct
		if crit <= 0 {
			crit = 90
		}
		ba := rl.BreachAction
		if ba == "" {
			ba = "escalate"
		}
		eff := effFrom.Format("2006-01-02")
		if strings.TrimSpace(rl.EffectiveDate) != "" {
			eff = strings.TrimSpace(rl.EffectiveDate)
		}
		rvs := "verified"
		if rl.VerificationStatus == "draft" {
			rvs = "draft"
		}
		pauseConds := rl.PauseConditions
		if pauseConds == nil {
			pauseConds = []string{}
		}
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO sla_rules (
				policy_version_id, municipality_id, rule_code, rule_name, complaint_type, workflow_stage,
				deadline_kind, responsible_actor, duration_value, time_unit, start_event, completion_event,
				pause_permitted, pause_conditions, extension_permitted, max_extension_value, extension_time_unit,
				extension_conditions, reset_on_return, breach_action, escalation_target,
				legal_basis, article_reference, effective_date, verification_status,
				warning_threshold_pct, critical_threshold_pct, notes
			) VALUES ($1::uuid,$2::uuid,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24::date,$25,$26,$27,$28)`,
			verID, munID, strings.TrimSpace(rl.RuleCode), strings.TrimSpace(rl.RuleName),
			nonEmptyOr(rl.ComplaintType, "all"), nonEmptyOr(rl.WorkflowStage, "verification"),
			rl.DeadlineKind, nonEmptyOr(rl.ResponsibleActor, "operator"), rl.DurationValue, rl.TimeUnit,
			rl.StartEvent, nonEmptyOr(rl.CompletionEvent, "completed"),
			rl.PausePermitted, pauseConds, rl.ExtensionPermitted, rl.MaxExtensionValue, rl.ExtensionTimeUnit,
			strings.TrimSpace(rl.ExtensionConditions), rl.ResetOnReturn, ba, strings.TrimSpace(rl.EscalationTarget),
			strings.TrimSpace(rl.LegalBasis), strings.TrimSpace(rl.ArticleReference), eff, rvs, warn, crit, strings.TrimSpace(rl.Notes),
		); err != nil {
			http.Error(rw, "failed to insert rule: "+err.Error(), http.StatusBadRequest)
			return
		}
	}
	if err := tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	munCode := municipalityUUIDToCode(munID)
	w.recordAdminAudit(r.Context(), r, actor, "sla_version_draft_updated", "sla_policy_version", verID, munCode, "success", "", nil, map[string]any{"effectiveFrom": effFrom.Format("2006-01-02"), "ruleCount": len(in.Rules)})
	writeJSON(rw, http.StatusOK, map[string]any{"policyVersionId": verID, "status": "draft", "ruleCount": len(in.Rules)})
}

func (w *workflow) adminPublishSLAPolicyVersionHandler(rw http.ResponseWriter, r *http.Request) {
	verID := strings.TrimSpace(r.PathValue("versionId"))
	if _, err := uuid.Parse(verID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var in struct {
		Reason string `json:"reason"`
	}
	_ = decodeStrictJSON(rw, r, 4096, &in)

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var pID, calID, status, munID string
	var verNum int
	var ruleCount int
	err = tx.QueryRow(r.Context(), `
		SELECT pv.policy_id::text, pv.calendar_id::text, pv.status, p.municipality_id::text, pv.version_number,
		       (SELECT COUNT(*)::int FROM sla_rules sr WHERE sr.policy_version_id = pv.id)
		FROM sla_policy_versions pv JOIN sla_policies p ON p.id = pv.policy_id
		WHERE pv.id = $1::uuid FOR UPDATE`, verID).Scan(&pID, &calID, &status, &munID, &verNum, &ruleCount)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if status != "draft" && status != "published" {
		http.Error(rw, "hanya versi Draft atau Dipublikasikan yang dapat diaktifkan", http.StatusConflict)
		return
	}
	if ruleCount == 0 {
		http.Error(rw, "kebijakan SLA tidak boleh dipublikasikan tanpa minimal satu aturan", http.StatusBadRequest)
		return
	}

	var calActive bool
	if err := tx.QueryRow(r.Context(), `SELECT is_active FROM sla_calendars WHERE id = $1::uuid`, calID).Scan(&calActive); err != nil || !calActive {
		http.Error(rw, "kalender kerja yang dipilih tidak aktif atau tidak ditemukan", http.StatusBadRequest)
		return
	}

	actor := currentActor(r)
	actorLabel := "admin"
	if actor != nil && actor.Name != "" {
		actorLabel = actor.Name
	}

	// Mark prior active versions for the SAME policy as superseded, preserving historical instances pinned to them.
	_, _ = tx.Exec(r.Context(), `
		UPDATE sla_policy_versions
		SET is_active = false, status = 'superseded', verification_status = 'superseded', updated_at = now()
		WHERE policy_id = $1::uuid AND id <> $2::uuid AND (is_active = true OR status IN ('active','published'))`, pID, verID)

	_, err = tx.Exec(r.Context(), `
		UPDATE sla_policy_versions
		SET is_active = true, status = 'active', verification_status = 'verified', modified_by = $2, updated_at = now()
		WHERE id = $1::uuid`, verID, actorLabel)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	if err := tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	munCode := municipalityUUIDToCode(munID)
	w.recordAdminAudit(r.Context(), r, actor, "sla_policy_published", "sla_policy_version", verID, munCode, "success", in.Reason, map[string]any{"status": status}, map[string]any{"status": "active", "versionNumber": verNum})
	writeJSON(rw, http.StatusOK, map[string]any{"policyVersionId": verID, "status": "active", "isActive": true})
}

func (w *workflow) adminArchiveSLAPolicyVersionHandler(rw http.ResponseWriter, r *http.Request) {
	verID := strings.TrimSpace(r.PathValue("versionId"))
	if _, err := uuid.Parse(verID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var status, munID string
	var isActive bool
	err := w.db.QueryRow(r.Context(), `
		SELECT pv.status, pv.is_active, p.municipality_id::text
		FROM sla_policy_versions pv JOIN sla_policies p ON p.id = pv.policy_id
		WHERE pv.id = $1::uuid`, verID).Scan(&status, &isActive, &munID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if isActive {
		http.Error(rw, "versi SLA yang sedang aktif tidak dapat langsung diarsipkan sebelum digantikan versi baru", http.StatusConflict)
		return
	}
	_, err = w.db.Exec(r.Context(), `UPDATE sla_policy_versions SET status = 'archived', updated_at = now() WHERE id = $1::uuid`, verID)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	w.recordAdminAudit(r.Context(), r, currentActor(r), "sla_policy_archived", "sla_policy_version", verID, municipalityUUIDToCode(munID), "success", "", map[string]any{"status": status}, map[string]any{"status": "archived"})
	writeJSON(rw, http.StatusOK, map[string]any{"policyVersionId": verID, "status": "archived"})
}

func (w *workflow) adminPreviewSLAPolicyHandler(rw http.ResponseWriter, r *http.Request) {
	var in struct {
		PolicyVersionID string  `json:"policyVersionId"`
		SubmittedAt     string  `json:"submittedAt"`
		ComplaintType   string  `json:"complaintType"`
		Timezone        *string `json:"timezone"`
	}
	if err := decodeStrictJSON(rw, r, 4096, &in); err != nil {
		http.Error(rw, "invalid SLA preview payload", http.StatusBadRequest)
		return
	}
	if _, err := uuid.Parse(strings.TrimSpace(in.PolicyVersionID)); err != nil {
		http.Error(rw, "valid policyVersionId is required", http.StatusBadRequest)
		return
	}
	rawSubmittedAt := strings.TrimSpace(in.SubmittedAt)
	submittedAt, rfcErr := time.Parse(time.RFC3339, rawSubmittedAt)
	if rfcErr != nil {
		if _, err2 := time.Parse("2006-01-02T15:04", rawSubmittedAt); err2 != nil {
			http.Error(rw, "submittedAt must be RFC3339 or YYYY-MM-DDTHH:MM", http.StatusBadRequest)
			return
		}
	}
	var overrideLoc *time.Location
	var overrideTZ string
	if in.Timezone != nil {
		l, err := validateIANATimezone(*in.Timezone)
		if err != nil {
			http.Error(rw, "invalid IANA timezone", http.StatusBadRequest)
			return
		}
		overrideLoc = l
		overrideTZ = strings.TrimSpace(*in.Timezone)
	}
	complaintType := strings.TrimSpace(in.ComplaintType)
	if complaintType == "" {
		complaintType = "non_oversight"
	}

	pv, err := w.sla.store.loadPolicyVersionByID(r.Context(), in.PolicyVersionID)
	if err != nil {
		http.NotFound(rw, r)
		return
	}
	cal, err := w.sla.store.loadCalendar(r.Context(), pv.CalendarID)
	if err != nil {
		http.Error(rw, "calendar unavailable", http.StatusServiceUnavailable)
		return
	}
	rules, err := w.sla.store.loadRules(r.Context(), pv.ID)
	if err != nil {
		http.Error(rw, "rules unavailable", http.StatusServiceUnavailable)
		return
	}

	previewCal := *cal
	var loc *time.Location
	if overrideLoc != nil {
		loc = overrideLoc
		previewCal.Timezone = overrideTZ
	} else if strings.TrimSpace(cal.Timezone) != "" {
		l, lerr := validateIANATimezone(cal.Timezone)
		if lerr != nil {
			http.Error(rw, "invalid IANA timezone", http.StatusBadRequest)
			return
		}
		loc = l
		previewCal.Timezone = strings.TrimSpace(cal.Timezone)
	} else {
		loc = jakartaLocation()
		previewCal.Timezone = slaTimezoneName
	}

	if rfcErr != nil {
		dt, err2 := time.ParseInLocation("2006-01-02T15:04", rawSubmittedAt, loc)
		if err2 != nil {
			http.Error(rw, "submittedAt must be RFC3339 or YYYY-MM-DDTHH:MM", http.StatusBadRequest)
			return
		}
		submittedAt = dt.UTC()
	}

	previews := []map[string]any{}
	for _, rl := range rules {
		if rl.ComplaintType != "all" && rl.ComplaintType != complaintType {
			continue
		}
		due := calculateDeadline(submittedAt, rl.DurationValue, rl.TimeUnit, 0, &previewCal)
		previews = append(previews, map[string]any{
			"ruleCode":           rl.RuleCode,
			"ruleName":           rl.RuleName,
			"workflowStage":      rl.WorkflowStage,
			"deadlineKind":       rl.DeadlineKind,
			"responsibleActor":   rl.ResponsibleActor,
			"verificationStatus": rl.VerificationStatus,
			"durationValue":      rl.DurationValue,
			"timeUnit":           rl.TimeUnit,
			"startedAtUtc":       submittedAt.UTC(),
			"dueAtUtc":           due.UTC(),
			"dueAtLocal":         due.In(loc).Format("2006-01-02 15:04:05 MST"),
			"legalBasis":         rl.LegalBasis,
			"articleReference":   rl.ArticleReference,
		})
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"nonMutating":      true,
		"policyVersionId":  pv.ID,
		"policyCode":       pv.PolicyCode,
		"versionNumber":    pv.VersionNumber,
		"calendarCode":     previewCal.Code,
		"timezone":         previewCal.Timezone,
		"complaintType":    complaintType,
		"submittedAtLocal": submittedAt.In(loc).Format("2006-01-02 15:04:05 MST"),
		"calculatedRules":  previews,
	})
}

// ============================================================================
// ADM-08: Working Calendar & Holiday Exceptions Management
// ============================================================================

func (w *workflow) adminListCalendarsHandler(rw http.ResponseWriter, r *http.Request) {
	rows, err := w.db.Query(r.Context(), `
		SELECT
			c.id::text, c.municipality_id::text, COALESCE(m.code,''), COALESCE(m.name,''),
			c.code, c.name, c.timezone, c.working_days, c.effective_from, c.effective_to, c.is_active, c.updated_at,
			(SELECT COUNT(*)::int FROM sla_calendar_exceptions ex WHERE ex.calendar_id = c.id),
			(SELECT COUNT(*)::int FROM sla_policy_versions pv WHERE pv.calendar_id = c.id AND pv.is_active = true)
		FROM sla_calendars c
		LEFT JOIN municipalities m ON m.municipality_id = c.municipality_id
		ORDER BY c.name ASC`)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	items := []map[string]any{}
	for rows.Next() {
		var id, munID, munCode, munName, code, name, tz string
		var workingDays []int16
		var effFrom, effTo *time.Time
		var isActive bool
		var updatedAt time.Time
		var exCount, linkedCount int
		if rows.Scan(&id, &munID, &munCode, &munName, &code, &name, &tz, &workingDays, &effFrom, &effTo, &isActive, &updatedAt, &exCount, &linkedCount) != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		exRows, _ := w.db.Query(r.Context(), `
			SELECT id::text, exception_date, description, is_working_day, exception_type
			FROM sla_calendar_exceptions
			WHERE calendar_id = $1::uuid
			ORDER BY exception_date ASC`, id)
		exceptions := []map[string]any{}
		if exRows != nil {
			for exRows.Next() {
				var exID, desc, exType string
				var exDate time.Time
				var isWorking bool
				if exRows.Scan(&exID, &exDate, &desc, &isWorking, &exType) == nil {
					exceptions = append(exceptions, map[string]any{
						"id":            exID,
						"exceptionDate": exDate.Format("2006-01-02"),
						"description":   desc,
						"isWorkingDay":  isWorking,
						"exceptionType": exType,
					})
				}
			}
			exRows.Close()
		}
		wdInts := make([]int, len(workingDays))
		for i, wd := range workingDays {
			wdInts[i] = int(wd)
		}
		var effFromStr, effToStr *string
		if effFrom != nil {
			s := effFrom.Format("2006-01-02")
			effFromStr = &s
		}
		if effTo != nil {
			s := effTo.Format("2006-01-02")
			effToStr = &s
		}
		items = append(items, map[string]any{
			"id":                    id,
			"municipalityId":        munID,
			"municipalityCode":      munCode,
			"municipalityName":      munName,
			"code":                  code,
			"name":                  name,
			"timezone":              tz,
			"workingDays":           wdInts,
			"effectiveFrom":         effFromStr,
			"effectiveTo":           effToStr,
			"isActive":              isActive,
			"holidayCount":          exCount,
			"linkedActivePolicies":  linkedCount,
			"updatedAt":             updatedAt,
			"exceptions":            exceptions,
		})
	}
	writeJSON(rw, http.StatusOK, map[string]any{"items": items, "total": len(items)})
}

func (w *workflow) adminUpdateCalendarHandler(rw http.ResponseWriter, r *http.Request) {
	calID := strings.TrimSpace(r.PathValue("calendarId"))
	if _, err := uuid.Parse(calID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var in struct {
		Name          string  `json:"name"`
		Timezone      string  `json:"timezone"`
		WorkingDays   []int16 `json:"workingDays"`
		EffectiveFrom *string `json:"effectiveFrom"`
		EffectiveTo   *string `json:"effectiveTo"`
		IsActive      *bool   `json:"isActive"`
	}
	if err := decodeStrictJSON(rw, r, 4096, &in); err != nil {
		http.Error(rw, "invalid calendar payload", http.StatusBadRequest)
		return
	}
	in.Name = strings.TrimSpace(in.Name)
	in.Timezone = strings.TrimSpace(in.Timezone)
	if in.Name == "" || len(in.WorkingDays) == 0 {
		http.Error(rw, "name and at least one workingDay are required", http.StatusBadRequest)
		return
	}
	if _, err := validateIANATimezone(in.Timezone); err != nil {
		http.Error(rw, "invalid IANA timezone", http.StatusBadRequest)
		return
	}
	for _, wd := range in.WorkingDays {
		if wd < 1 || wd > 7 {
			http.Error(rw, "workingDays entries must be ISO weekdays 1..7", http.StatusBadRequest)
			return
		}
	}
	var curName, curTZ, munID string
	var curActive bool
	err := w.db.QueryRow(r.Context(), `SELECT name, timezone, municipality_id::text, is_active FROM sla_calendars WHERE id = $1::uuid`, calID).Scan(&curName, &curTZ, &munID, &curActive)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	newActive := curActive
	if in.IsActive != nil {
		newActive = *in.IsActive
	}
	effFrom, _ := normalizeOptionalString(in.EffectiveFrom, 20)
	effTo, _ := normalizeOptionalString(in.EffectiveTo, 20)

	_, err = w.db.Exec(r.Context(), `
		UPDATE sla_calendars
		SET name=$2, timezone=$3, working_days=$4, effective_from=$5::date, effective_to=$6::date, is_active=$7, updated_at=now()
		WHERE id=$1::uuid`,
		calID, in.Name, in.Timezone, in.WorkingDays, effFrom, effTo, newActive,
	)
	if err != nil {
		http.Error(rw, "failed to update calendar", http.StatusBadRequest)
		return
	}
	w.recordAdminAudit(r.Context(), r, currentActor(r), "calendar_updated", "sla_calendar", calID, municipalityUUIDToCode(munID), "success", "", map[string]any{"name": curName, "timezone": curTZ, "isActive": curActive}, map[string]any{"name": in.Name, "timezone": in.Timezone, "workingDays": in.WorkingDays, "isActive": newActive})
	writeJSON(rw, http.StatusOK, map[string]any{"id": calID, "name": in.Name, "timezone": in.Timezone, "workingDays": in.WorkingDays, "isActive": newActive})
}

func (w *workflow) adminAddCalendarExceptionHandler(rw http.ResponseWriter, r *http.Request) {
	calID := strings.TrimSpace(r.PathValue("calendarId"))
	if _, err := uuid.Parse(calID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var in struct {
		ExceptionDate string `json:"exceptionDate"`
		Description   string `json:"description"`
		IsWorkingDay  bool   `json:"isWorkingDay"`
		ExceptionType string `json:"exceptionType"`
	}
	if err := decodeStrictJSON(rw, r, 4096, &in); err != nil {
		http.Error(rw, "invalid exception payload", http.StatusBadRequest)
		return
	}
	dt, err := time.Parse("2006-01-02", strings.TrimSpace(in.ExceptionDate))
	if err != nil {
		http.Error(rw, "exceptionDate must be YYYY-MM-DD", http.StatusBadRequest)
		return
	}
	desc := strings.TrimSpace(in.Description)
	if desc == "" {
		http.Error(rw, "description is required", http.StatusBadRequest)
		return
	}
	exType := strings.TrimSpace(in.ExceptionType)
	if exType == "" {
		if in.IsWorkingDay {
			exType = "exceptional_working"
		} else {
			exType = "public_holiday"
		}
	}

	var exID string
	err = w.db.QueryRow(r.Context(), `
		INSERT INTO sla_calendar_exceptions (calendar_id, exception_date, description, is_working_day, exception_type)
		VALUES ($1::uuid, $2::date, $3, $4, $5)
		RETURNING id::text`,
		calID, dt.Format("2006-01-02"), desc, in.IsWorkingDay, exType,
	).Scan(&exID)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			http.Error(rw, "tanggal pengecualian sudah terdaftar pada kalender ini (tidak ditimpa secara diam-diam)", http.StatusConflict)
			return
		}
		http.Error(rw, "failed to add calendar exception", http.StatusBadRequest)
		return
	}
	w.recordAdminAudit(r.Context(), r, currentActor(r), "calendar_exception_added", "sla_calendar", calID, "", "success", "", nil, map[string]any{"exceptionId": exID, "date": dt.Format("2006-01-02"), "description": desc, "isWorkingDay": in.IsWorkingDay, "exceptionType": exType})
	writeJSON(rw, http.StatusCreated, map[string]any{"id": exID, "exceptionDate": dt.Format("2006-01-02"), "description": desc, "isWorkingDay": in.IsWorkingDay, "exceptionType": exType})
}

func (w *workflow) adminDeleteCalendarExceptionHandler(rw http.ResponseWriter, r *http.Request) {
	calID := strings.TrimSpace(r.PathValue("calendarId"))
	exID := strings.TrimSpace(r.PathValue("exceptionId"))
	if _, err := uuid.Parse(calID); err != nil {
		http.NotFound(rw, r)
		return
	}
	if _, err := uuid.Parse(exID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var exDate time.Time
	var desc string
	err := w.db.QueryRow(r.Context(), `
		DELETE FROM sla_calendar_exceptions
		WHERE id = $1::uuid AND calendar_id = $2::uuid
		RETURNING exception_date, description`, exID, calID).Scan(&exDate, &desc)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	w.recordAdminAudit(r.Context(), r, currentActor(r), "calendar_exception_removed", "sla_calendar", calID, "", "success", "", map[string]any{"exceptionDate": exDate.Format("2006-01-02"), "description": desc}, nil)
	writeJSON(rw, http.StatusOK, map[string]any{"deleted": true, "id": exID})
}

type holidayImportEntry struct {
	ExceptionDate string `json:"exceptionDate"`
	Description   string `json:"description"`
	IsWorkingDay  bool   `json:"isWorkingDay"`
	ExceptionType string `json:"exceptionType"`
}

func (w *workflow) adminCalendarImportPreviewOrCommit(rw http.ResponseWriter, r *http.Request, commit bool) {
	calID := strings.TrimSpace(r.PathValue("calendarId"))
	if _, err := uuid.Parse(calID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var exists bool
	if err := w.db.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM sla_calendars WHERE id = $1::uuid)`, calID).Scan(&exists); err != nil || !exists {
		http.NotFound(rw, r)
		return
	}
	var in struct {
		Entries []holidayImportEntry `json:"entries"`
	}
	if err := decodeStrictJSON(rw, r, 65536, &in); err != nil || len(in.Entries) == 0 || len(in.Entries) > 200 {
		http.Error(rw, "entries array (1..200) is required", http.StatusBadRequest)
		return
	}

	existing := map[string]string{}
	rows, err := w.db.Query(r.Context(), `SELECT exception_date, description FROM sla_calendar_exceptions WHERE calendar_id = $1::uuid`, calID)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var dt time.Time
			var desc string
			if rows.Scan(&dt, &desc) == nil {
				existing[dt.Format("2006-01-02")] = desc
			}
		}
	}

	preview := make([]map[string]any, 0, len(in.Entries))
	seenInBatch := map[string]bool{}
	readyCount, dupCount, invalidCount := 0, 0, 0
	toInsert := []holidayImportEntry{}

	for _, e := range in.Entries {
		dateStr := strings.TrimSpace(e.ExceptionDate)
		desc := strings.TrimSpace(e.Description)
		exType := strings.TrimSpace(e.ExceptionType)
		if exType == "" {
			if e.IsWorkingDay {
				exType = "exceptional_working"
			} else {
				exType = "public_holiday"
			}
		}
		_, parseErr := time.Parse("2006-01-02", dateStr)
		status := "ready"
		reason := ""
		if parseErr != nil || desc == "" {
			status = "invalid"
			reason = "Tanggal tidak valid (harus YYYY-MM-DD) atau deskripsi kosong"
			invalidCount++
		} else if existingDesc, dup := existing[dateStr]; dup {
			status = "duplicate"
			reason = "Sudah ada di kalender: " + existingDesc
			dupCount++
		} else if seenInBatch[dateStr] {
			status = "duplicate"
			reason = "Duplikat di dalam berkas impor"
			dupCount++
		} else {
			seenInBatch[dateStr] = true
			readyCount++
			toInsert = append(toInsert, holidayImportEntry{
				ExceptionDate: dateStr,
				Description:   desc,
				IsWorkingDay:  e.IsWorkingDay,
				ExceptionType: exType,
			})
		}
		preview = append(preview, map[string]any{
			"exceptionDate": dateStr,
			"description":   desc,
			"isWorkingDay":  e.IsWorkingDay,
			"exceptionType": exType,
			"status":        status,
			"reason":        reason,
		})
	}

	if !commit {
		writeJSON(rw, http.StatusOK, map[string]any{
			"previewOnly":    true,
			"readyCount":     readyCount,
			"duplicateCount": dupCount,
			"invalidCount":   invalidCount,
			"items":          preview,
		})
		return
	}

	inserted := 0
	for _, item := range toInsert {
		tag, err := w.db.Exec(r.Context(), `
			INSERT INTO sla_calendar_exceptions (calendar_id, exception_date, description, is_working_day, exception_type)
			VALUES ($1::uuid, $2::date, $3, $4, $5)
			ON CONFLICT (calendar_id, exception_date) DO NOTHING`,
			calID, item.ExceptionDate, item.Description, item.IsWorkingDay, item.ExceptionType,
		)
		if err == nil {
			inserted += int(tag.RowsAffected())
		}
	}
	w.recordAdminAudit(r.Context(), r, currentActor(r), "calendar_holidays_imported", "sla_calendar", calID, "", "success", "", nil, map[string]any{"inserted": inserted, "skippedDuplicates": dupCount, "skippedInvalid": invalidCount})
	writeJSON(rw, http.StatusOK, map[string]any{
		"committed":      true,
		"insertedCount":  inserted,
		"duplicateCount": dupCount,
		"invalidCount":   invalidCount,
	})
}

func (w *workflow) adminImportCalendarPreviewHandler(rw http.ResponseWriter, r *http.Request) {
	w.adminCalendarImportPreviewOrCommit(rw, r, false)
}

func (w *workflow) adminImportCalendarCommitHandler(rw http.ResponseWriter, r *http.Request) {
	w.adminCalendarImportPreviewOrCommit(rw, r, true)
}
