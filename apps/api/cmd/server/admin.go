package main

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/mail"
	"sort"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

func (w *workflow) adminListStaffHandler(rw http.ResponseWriter, r *http.Request) {
	if w.kcAdmin == nil {
		http.Error(rw, "identity admin not configured", http.StatusServiceUnavailable)
		return
	}
	users, err := w.kcAdmin.listStaffUsers(r.Context())
	if err != nil {
		http.Error(rw, "failed to load staff directory", http.StatusBadGateway)
		return
	}

	type profInfo struct {
		AgencyID         string  `json:"agencyId"`
		AgencyLabel      string  `json:"agencyLabel"`
		EmployeeNumber   *string `json:"employeeNumber"`
		MunicipalityCode string  `json:"municipalityCode"`
		AccountStatus    string  `json:"accountStatus"`
	}
	profilesBySub := map[string]profInfo{}
	rows, err := w.db.Query(r.Context(), `
		SELECT op.identity_subject, COALESCE(op.agency_id::text, ''), COALESCE(a.label, ''), op.employee_number, op.municipality_code, op.account_status
		FROM government_operator_profiles op
		LEFT JOIN laksaAgencies a ON a.id = op.agency_id`)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var sub string
			var info profInfo
			if rows.Scan(&sub, &info.AgencyID, &info.AgencyLabel, &info.EmployeeNumber, &info.MunicipalityCode, &info.AccountStatus) == nil {
				profilesBySub[sub] = info
			}
		}
	}

	out := make([]map[string]any, 0, len(users))
	for _, u := range users {
		primaryRole := "opdStaff"
		for _, cand := range []string{"admin", "operator", "opdStaff"} {
			if hasAnyRole(u.Roles, cand) {
				primaryRole = cand
				break
			}
		}
		item := map[string]any{
			"id":          u.ID,
			"username":    u.Username,
			"email":       u.Email,
			"firstName":   u.FirstName,
			"lastName":    u.LastName,
			"fullName":    strings.TrimSpace(u.FirstName + " " + u.LastName),
			"enabled":     u.Enabled,
			"roles":       u.Roles,
			"primaryRole": primaryRole,
			"createdAtMs": u.CreatedAtMs,
		}
		if p, ok := profilesBySub[u.ID]; ok {
			item["agencyId"] = p.AgencyID
			item["agencyLabel"] = p.AgencyLabel
			item["employeeNumber"] = p.EmployeeNumber
			item["municipalityCode"] = p.MunicipalityCode
			item["accountStatus"] = p.AccountStatus
		}
		out = append(out, item)
	}
	sort.Slice(out, func(i, j int) bool {
		return strings.ToLower(out[i]["email"].(string)) < strings.ToLower(out[j]["email"].(string))
	})
	writeJSON(rw, http.StatusOK, map[string]any{"staff": out})
}

func (w *workflow) adminCreateStaffHandler(rw http.ResponseWriter, r *http.Request) {
	if w.kcAdmin == nil {
		http.Error(rw, "identity admin not configured", http.StatusServiceUnavailable)
		return
	}
	var in struct {
		Email            string  `json:"email"`
		FirstName        string  `json:"firstName"`
		LastName         string  `json:"lastName"`
		Password         string  `json:"password"`
		Role             string  `json:"role"`
		Enabled          *bool   `json:"enabled"`
		AgencyID         string  `json:"agencyId"`
		MunicipalityCode string  `json:"municipalityCode"`
		EmployeeNumber   *string `json:"employeeNumber"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 16384))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil {
		http.Error(rw, "invalid request payload", http.StatusBadRequest)
		return
	}
	in.Email = strings.TrimSpace(strings.ToLower(in.Email))
	in.FirstName = strings.TrimSpace(in.FirstName)
	in.LastName = strings.TrimSpace(in.LastName)
	in.AgencyID = strings.TrimSpace(in.AgencyID)
	in.MunicipalityCode = strings.TrimSpace(in.MunicipalityCode)
	if in.MunicipalityCode == "" {
		in.MunicipalityCode = "36.71"
	}
	if _, err := mail.ParseAddress(in.Email); err != nil {
		http.Error(rw, "invalid email address", http.StatusBadRequest)
		return
	}
	if in.FirstName == "" {
		http.Error(rw, "firstName is required", http.StatusBadRequest)
		return
	}
	if len(in.Password) < 8 {
		http.Error(rw, "password must be at least 8 characters", http.StatusBadRequest)
		return
	}
	if in.Role == "admin" {
		http.Error(rw, "admin accounts can only be added directly in the identity provider", http.StatusForbidden)
		return
	}
	if in.Role != "operator" && in.Role != "opdStaff" {
		http.Error(rw, "role must be operator or opdStaff", http.StatusBadRequest)
		return
	}
	if in.Role == "opdStaff" && in.AgencyID == "" {
		http.Error(rw, "agencyId is required when creating an opdStaff account", http.StatusBadRequest)
		return
	}
	if in.AgencyID != "" {
		if _, err := uuid.Parse(in.AgencyID); err != nil {
			http.Error(rw, "invalid agencyId", http.StatusBadRequest)
			return
		}
	}
	enabled := true
	if in.Enabled != nil {
		enabled = *in.Enabled
	}

	created, err := w.kcAdmin.createStaffUser(r.Context(), createKCUserInput{
		Email:     in.Email,
		FirstName: in.FirstName,
		LastName:  in.LastName,
		Password:  in.Password,
		Role:      in.Role,
		Enabled:   enabled,
	})
	if errors.Is(err, errKCConflict) {
		http.Error(rw, "email already registered", http.StatusConflict)
		return
	}
	if err != nil {
		http.Error(rw, err.Error(), http.StatusBadGateway)
		return
	}

	empNum, _ := normalizeOptionalString(in.EmployeeNumber, 64)
	if in.AgencyID != "" || empNum != nil {
		accStatus := "active"
		if !enabled {
			accStatus = "deactivated"
		}
		fullName := strings.TrimSpace(in.FirstName + " " + in.LastName)
		_, _ = w.db.Exec(r.Context(), `
			INSERT INTO government_operator_profiles (
				identity_subject, full_name, email, employee_number, staff_role, agency_id, municipality_code, account_status
			) VALUES ($1, $2, $3, $4, $5, NULLIF($6, '')::uuid, $7, $8)
			ON CONFLICT (identity_subject) DO UPDATE SET
				full_name = EXCLUDED.full_name,
				email = EXCLUDED.email,
				employee_number = COALESCE(EXCLUDED.employee_number, government_operator_profiles.employee_number),
				staff_role = EXCLUDED.staff_role,
				agency_id = COALESCE(EXCLUDED.agency_id, government_operator_profiles.agency_id),
				municipality_code = EXCLUDED.municipality_code,
				account_status = EXCLUDED.account_status,
				updated_at = now()`,
			created.ID, fullName, in.Email, empNum, in.Role, in.AgencyID, in.MunicipalityCode, accStatus,
		)
	}

	writeJSON(rw, http.StatusCreated, map[string]any{"user": created})
}

func (w *workflow) adminUpdateStaffHandler(rw http.ResponseWriter, r *http.Request) {
	if w.kcAdmin == nil {
		http.Error(rw, "identity admin not configured", http.StatusServiceUnavailable)
		return
	}
	userID := strings.TrimSpace(r.PathValue("userId"))
	if _, err := uuid.Parse(userID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var in struct {
		FirstName      *string `json:"firstName"`
		LastName       *string `json:"lastName"`
		Enabled        *bool   `json:"enabled"`
		Role           string  `json:"role"`
		NewPassword    string  `json:"newPassword"`
		AgencyID       *string `json:"agencyId"`
		EmployeeNumber *string `json:"employeeNumber"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 16384))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil {
		http.Error(rw, "invalid request payload", http.StatusBadRequest)
		return
	}
	if in.Role == "admin" {
		http.Error(rw, "admin role can only be granted in the identity provider", http.StatusForbidden)
		return
	}
	if in.Role != "" && in.Role != "operator" && in.Role != "opdStaff" {
		http.Error(rw, "role must be operator or opdStaff", http.StatusBadRequest)
		return
	}
	if in.NewPassword != "" && len(in.NewPassword) < 8 {
		http.Error(rw, "password must be at least 8 characters", http.StatusBadRequest)
		return
	}
	if in.AgencyID != nil && strings.TrimSpace(*in.AgencyID) != "" {
		if _, err := uuid.Parse(strings.TrimSpace(*in.AgencyID)); err != nil {
			http.Error(rw, "invalid agencyId", http.StatusBadRequest)
			return
		}
	}

	targetRoles, err := w.kcAdmin.getUserRealmRoles(r.Context(), userID)
	if errors.Is(err, errKCNotFound) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, err.Error(), http.StatusBadGateway)
		return
	}
	for _, tr := range targetRoles {
		if tr.Name == "admin" {
			http.Error(rw, "admin accounts can only be modified directly in the identity provider", http.StatusForbidden)
			return
		}
	}

	updated, err := w.kcAdmin.updateStaffUser(r.Context(), userID, updateKCUserInput{
		FirstName:   in.FirstName,
		LastName:    in.LastName,
		Enabled:     in.Enabled,
		Role:        in.Role,
		NewPassword: in.NewPassword,
	})
	if errors.Is(err, errKCNotFound) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, err.Error(), http.StatusBadGateway)
		return
	}

	fullName := strings.TrimSpace(updated.FirstName + " " + updated.LastName)
	if fullName == "" {
		fullName = updated.Email
	}
	accStatus := "active"
	if !updated.Enabled {
		accStatus = "deactivated"
	}
	if in.AgencyID != nil && strings.TrimSpace(*in.AgencyID) != "" {
		agID := strings.TrimSpace(*in.AgencyID)
		empNum, _ := normalizeOptionalString(in.EmployeeNumber, 64)
		_, _ = w.db.Exec(r.Context(), `
			INSERT INTO government_operator_profiles (
				identity_subject, full_name, email, employee_number, staff_role, agency_id, municipality_code, account_status
			) VALUES ($1, $2, $3, $4, COALESCE(NULLIF($5, ''), 'opdStaff'), $6::uuid, '36.71', $7)
			ON CONFLICT (identity_subject) DO UPDATE SET
				full_name = EXCLUDED.full_name,
				employee_number = COALESCE(EXCLUDED.employee_number, government_operator_profiles.employee_number),
				staff_role = COALESCE(NULLIF($5, ''), government_operator_profiles.staff_role),
				agency_id = EXCLUDED.agency_id,
				account_status = EXCLUDED.account_status,
				updated_at = now()`,
			userID, fullName, updated.Email, empNum, in.Role, agID, accStatus,
		)
	} else {
		_, _ = w.db.Exec(r.Context(), `
			UPDATE government_operator_profiles
			SET full_name = $2,
			    staff_role = COALESCE(NULLIF($3, ''), staff_role),
			    account_status = $4,
			    updated_at = now()
			WHERE identity_subject = $1`,
			userID, fullName, in.Role, accStatus,
		)
	}

	writeJSON(rw, http.StatusOK, map[string]any{"user": updated})
}

func (w *workflow) adminDeleteStaffHandler(rw http.ResponseWriter, r *http.Request) {
	if w.kcAdmin == nil {
		http.Error(rw, "identity admin not configured", http.StatusServiceUnavailable)
		return
	}
	id, _ := r.Context().Value(identityKey{}).(*identity)
	userID := strings.TrimSpace(r.PathValue("userId"))
	if _, err := uuid.Parse(userID); err != nil {
		http.NotFound(rw, r)
		return
	}
	if id != nil && id.Subject == userID {
		http.Error(rw, "cannot delete your own account", http.StatusBadRequest)
		return
	}
	targetRoles, err := w.kcAdmin.getUserRealmRoles(r.Context(), userID)
	if errors.Is(err, errKCNotFound) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, err.Error(), http.StatusBadGateway)
		return
	}
	for _, tr := range targetRoles {
		if tr.Name == "admin" {
			http.Error(rw, "admin accounts can only be removed directly in the identity provider", http.StatusForbidden)
			return
		}
	}
	if err := w.kcAdmin.deleteStaffUser(r.Context(), userID); err != nil {
		if errors.Is(err, errKCNotFound) {
			http.NotFound(rw, r)
			return
		}
		http.Error(rw, err.Error(), http.StatusBadGateway)
		return
	}
	_, _ = w.db.Exec(r.Context(), `
		UPDATE government_operator_profiles
		SET account_status = 'deactivated', updated_at = now()
		WHERE identity_subject = $1`, userID)
	writeJSON(rw, http.StatusOK, map[string]any{"deleted": true, "userId": userID})
}

func (w *workflow) adminGetCatalogHandler(rw http.ResponseWriter, r *http.Request) {
	catRows, err := w.db.Query(r.Context(), `SELECT label, enabled FROM laksaCategories ORDER BY label ASC`)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer catRows.Close()
	categories := []map[string]any{}
	for catRows.Next() {
		var label string
		var enabled bool
		if catRows.Scan(&label, &enabled) != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		categories = append(categories, map[string]any{"label": label, "enabled": enabled})
	}

	agRows, err := w.db.Query(r.Context(), `SELECT id::text, label, enabled FROM laksaAgencies ORDER BY label ASC`)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer agRows.Close()
	agencies := []map[string]any{}
	for agRows.Next() {
		var id, label string
		var enabled bool
		if agRows.Scan(&id, &label, &enabled) != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		agencies = append(agencies, map[string]any{"id": id, "label": label, "enabled": enabled})
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"categories": categories,
		"agencies":   agencies,
	})
}

func (w *workflow) adminCreateCategoryHandler(rw http.ResponseWriter, r *http.Request) {
	var in struct {
		Label string `json:"label"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 4096))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil {
		http.Error(rw, "invalid payload", http.StatusBadRequest)
		return
	}
	label := strings.TrimSpace(in.Label)
	if label == "" || len([]rune(label)) > 300 {
		http.Error(rw, "label must be 1..300 characters", http.StatusBadRequest)
		return
	}
	_, err := w.db.Exec(r.Context(), `
		INSERT INTO laksaCategories (label, enabled) VALUES ($1, true)
		ON CONFLICT (label) DO UPDATE SET enabled = true`, label)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	writeJSON(rw, http.StatusCreated, map[string]any{"label": label, "enabled": true})
}

func (w *workflow) adminUpdateCategoryHandler(rw http.ResponseWriter, r *http.Request) {
	var in struct {
		OldLabel string `json:"oldLabel"`
		NewLabel string `json:"newLabel"`
		Enabled  *bool  `json:"enabled"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 4096))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil {
		http.Error(rw, "invalid payload", http.StatusBadRequest)
		return
	}
	oldLabel := strings.TrimSpace(in.OldLabel)
	newLabel := strings.TrimSpace(in.NewLabel)
	if oldLabel == "" {
		http.Error(rw, "oldLabel is required", http.StatusBadRequest)
		return
	}
	if newLabel == "" {
		newLabel = oldLabel
	}
	if len([]rune(newLabel)) > 300 {
		http.Error(rw, "newLabel exceeds 300 characters", http.StatusBadRequest)
		return
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var curEnabled bool
	err = tx.QueryRow(r.Context(), `SELECT enabled FROM laksaCategories WHERE label = $1 FOR UPDATE`, oldLabel).Scan(&curEnabled)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	targetEnabled := curEnabled
	if in.Enabled != nil {
		targetEnabled = *in.Enabled
	}

	_, err = tx.Exec(r.Context(), `UPDATE laksaCategories SET label = $1, enabled = $2 WHERE label = $3`, newLabel, targetEnabled, oldLabel)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			http.Error(rw, "category label already exists", http.StatusConflict)
			return
		}
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if newLabel != oldLabel {
		_, _ = tx.Exec(r.Context(), `UPDATE laksaComplaints SET categoryLabel = $1 WHERE categoryLabel = $2`, newLabel, oldLabel)
	}
	if err := tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	writeJSON(rw, http.StatusOK, map[string]any{"label": newLabel, "enabled": targetEnabled})
}

func (w *workflow) adminDeleteCategoryHandler(rw http.ResponseWriter, r *http.Request) {
	label := strings.TrimSpace(r.URL.Query().Get("label"))
	if label == "" {
		http.Error(rw, "label query param is required", http.StatusBadRequest)
		return
	}
	var refs int
	if err := w.db.QueryRow(r.Context(), `SELECT count(*) FROM laksaComplaints WHERE categoryLabel = $1 OR suggestedCategory = $1`, label).Scan(&refs); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if refs > 0 {
		tag, err := w.db.Exec(r.Context(), `UPDATE laksaCategories SET enabled = false WHERE label = $1`, label)
		if err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		if tag.RowsAffected() == 0 {
			http.NotFound(rw, r)
			return
		}
		writeJSON(rw, http.StatusOK, map[string]any{"deleted": false, "disabled": true, "label": label})
		return
	}
	tag, err := w.db.Exec(r.Context(), `DELETE FROM laksaCategories WHERE label = $1`, label)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if tag.RowsAffected() == 0 {
		http.NotFound(rw, r)
		return
	}
	writeJSON(rw, http.StatusOK, map[string]any{"deleted": true, "disabled": false, "label": label})
}

func (w *workflow) adminCreateAgencyHandler(rw http.ResponseWriter, r *http.Request) {
	var in struct {
		Label string `json:"label"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 4096))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil {
		http.Error(rw, "invalid payload", http.StatusBadRequest)
		return
	}
	label := strings.TrimSpace(in.Label)
	if label == "" || len([]rune(label)) > 300 {
		http.Error(rw, "label must be 1..300 characters", http.StatusBadRequest)
		return
	}
	var id string
	var enabled bool
	err := w.db.QueryRow(r.Context(), `
		INSERT INTO laksaAgencies (label, enabled) VALUES ($1, true)
		ON CONFLICT (label) DO UPDATE SET enabled = true
		RETURNING id::text, enabled`, label).Scan(&id, &enabled)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	writeJSON(rw, http.StatusCreated, map[string]any{"id": id, "label": label, "enabled": enabled})
}

func (w *workflow) adminUpdateAgencyHandler(rw http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	if _, err := uuid.Parse(id); err != nil {
		http.NotFound(rw, r)
		return
	}
	var in struct {
		Label   string `json:"label"`
		Enabled *bool  `json:"enabled"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 4096))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil {
		http.Error(rw, "invalid payload", http.StatusBadRequest)
		return
	}
	var extra any
	if dec.Decode(&extra) != io.EOF {
		http.Error(rw, "invalid payload", http.StatusBadRequest)
		return
	}

	var curLabel string
	var curEnabled bool
	err := w.db.QueryRow(r.Context(), `SELECT label, enabled FROM laksaAgencies WHERE id = $1`, id).Scan(&curLabel, &curEnabled)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	newLabel := strings.TrimSpace(in.Label)
	if newLabel == "" {
		newLabel = curLabel
	}
	if len([]rune(newLabel)) > 300 {
		http.Error(rw, "label exceeds 300 characters", http.StatusBadRequest)
		return
	}
	newEnabled := curEnabled
	if in.Enabled != nil {
		newEnabled = *in.Enabled
	}

	_, err = w.db.Exec(r.Context(), `UPDATE laksaAgencies SET label = $2, enabled = $3 WHERE id = $1`, id, newLabel, newEnabled)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			http.Error(rw, "agency label already exists", http.StatusConflict)
			return
		}
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	writeJSON(rw, http.StatusOK, map[string]any{"id": id, "label": newLabel, "enabled": newEnabled})
}

func (w *workflow) adminDeleteAgencyHandler(rw http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	if _, err := uuid.Parse(id); err != nil {
		http.NotFound(rw, r)
		return
	}
	var refs int
	err := w.db.QueryRow(r.Context(), `
		SELECT
			(SELECT count(*) FROM laksaComplaints WHERE agencyId = $1) +
			(SELECT count(*) FROM government_operator_profiles WHERE agency_id = $1) +
			(SELECT count(*) FROM government_departments WHERE agency_id = $1) +
			(SELECT count(*) FROM complaint_assignments WHERE agency_id = $1)`, id).Scan(&refs)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if refs > 0 {
		tag, err := w.db.Exec(r.Context(), `UPDATE laksaAgencies SET enabled = false WHERE id = $1`, id)
		if err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		if tag.RowsAffected() == 0 {
			http.NotFound(rw, r)
			return
		}
		writeJSON(rw, http.StatusOK, map[string]any{"deleted": false, "disabled": true, "id": id})
		return
	}
	tag, err := w.db.Exec(r.Context(), `DELETE FROM laksaAgencies WHERE id = $1`, id)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if tag.RowsAffected() == 0 {
		http.NotFound(rw, r)
		return
	}
	writeJSON(rw, http.StatusOK, map[string]any{"deleted": true, "disabled": false, "id": id})
}

func pct(num, denom int) float64 {
	if denom <= 0 {
		return 100.0
	}
	return float64(int(float64(num)/float64(denom)*1000+0.5)) / 10.0
}

func (w *workflow) getKPIAnalyticsHandler(rw http.ResponseWriter, r *http.Request) {
	id, _ := r.Context().Value(identityKey{}).(*identity)
	scope, err := w.loadStaffScope(r.Context(), id)
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	const sloTargetPct = 90.0
	slo := map[string]any{
		"slaComplianceTargetPct":         sloTargetPct,
		"verificationTargetWorkingDays":  3,
		"opdResolutionTargetWorkingDays": 14,
	}

	if scope.Roles["admin"] {
		var totalComplaints, pendingVer, inProgress, resolvedCnt, overdueCnt, activeRfi int
		err := w.db.QueryRow(r.Context(), `
			SELECT
				COUNT(*),
				COUNT(*) FILTER (WHERE workflow_stage IN ('pending_verification', 'rfi_pending', 'pending_disposition')),
				COUNT(*) FILTER (WHERE workflow_stage IN ('assigned_to_opd', 'in_progress', 'resolution_submitted')),
				COUNT(*) FILTER (WHERE workflow_stage IN ('resolved', 'closed')),
				COUNT(*) FILTER (WHERE slaDueAt < now() AND workflow_stage NOT IN ('resolved', 'closed')),
				COALESCE(SUM(active_rfi_count), 0)
			FROM laksaComplaints`).Scan(&totalComplaints, &pendingVer, &inProgress, &resolvedCnt, &overdueCnt, &activeRfi)
		if err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		overallOnTime := pct(totalComplaints-overdueCnt, totalComplaints)

		opdRows, err := w.db.Query(r.Context(), `
			SELECT
				a.id::text,
				a.label,
				a.enabled,
				COUNT(c.id),
				COUNT(c.id) FILTER (WHERE c.workflow_stage IN ('resolved', 'closed')),
				COUNT(c.id) FILTER (WHERE c.workflow_stage IN ('assigned_to_opd', 'in_progress', 'resolution_submitted')),
				COUNT(c.id) FILTER (WHERE c.slaDueAt < now() AND c.workflow_stage NOT IN ('resolved', 'closed')),
				COALESCE(SUM(c.active_rfi_count), 0)
			FROM laksaAgencies a
			LEFT JOIN laksaComplaints c ON c.agencyId = a.id
			GROUP BY a.id, a.label, a.enabled
			ORDER BY COUNT(c.id) DESC, a.label ASC`)
		if err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		defer opdRows.Close()
		opdMetrics := []map[string]any{}
		for opdRows.Next() {
			var agID, agLabel string
			var agEnabled bool
			var tot, res, prog, ov, rfi int
			if opdRows.Scan(&agID, &agLabel, &agEnabled, &tot, &res, &prog, &ov, &rfi) != nil {
				http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
				return
			}
			onTime := pct(tot-ov, tot)
			opdMetrics = append(opdMetrics, map[string]any{
				"agencyId":        agID,
				"agencyLabel":     agLabel,
				"enabled":         agEnabled,
				"totalAssigned":   tot,
				"resolvedCount":   res,
				"inProgressCount": prog,
				"overdueCount":    ov,
				"activeRfiCount":  rfi,
				"onTimePct":       onTime,
				"meetsSloTarget":  onTime >= sloTargetPct,
			})
		}

		opRows, err := w.db.Query(r.Context(), `
			SELECT
				op.identity_subject,
				op.full_name,
				op.email,
				op.employee_number,
				COALESCE(a.label, ''),
				op.account_status,
				(SELECT COUNT(*) FROM complaint_classification_history ch WHERE ch.decided_by_subject = op.identity_subject),
				(SELECT COUNT(*) FROM laksaComplaints lc WHERE lc.verified_by = op.identity_subject),
				(SELECT COUNT(*) FROM complaint_rfis rfi WHERE rfi.requested_by_subject = op.identity_subject),
				(SELECT COUNT(*) FROM complaint_rfis rfi WHERE rfi.reviewed_by_subject = op.identity_subject)
			FROM government_operator_profiles op
			LEFT JOIN laksaAgencies a ON a.id = op.agency_id
			ORDER BY op.full_name ASC`)
		if err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		defer opRows.Close()
		operatorMetrics := []map[string]any{}
		for opRows.Next() {
			var sub, fullName, email, agLabel, accStatus string
			var empNum *string
			var decisions, verified, rfisIssued, rfisReviewed int
			if opRows.Scan(&sub, &fullName, &email, &empNum, &agLabel, &accStatus, &decisions, &verified, &rfisIssued, &rfisReviewed) != nil {
				http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
				return
			}
			totalActions := decisions + verified + rfisIssued + rfisReviewed
			operatorMetrics = append(operatorMetrics, map[string]any{
				"subject":        sub,
				"fullName":       fullName,
				"email":          email,
				"employeeNumber": empNum,
				"agencyLabel":    agLabel,
				"accountStatus":  accStatus,
				"decisionsMade":  decisions,
				"verifications":  verified,
				"rfisIssued":     rfisIssued,
				"rfisReviewed":   rfisReviewed,
				"totalActions":   totalActions,
			})
		}

		writeJSON(rw, http.StatusOK, map[string]any{
			"scope": "admin",
			"slo":   slo,
			"summary": map[string]any{
				"totalComplaints":     totalComplaints,
				"pendingVerification": pendingVer,
				"inProgressCount":     inProgress,
				"resolvedCount":       resolvedCnt,
				"overdueCount":        overdueCnt,
				"activeRfiCount":      activeRfi,
				"overallOnTimePct":    overallOnTime,
				"meetsSloTarget":      overallOnTime >= sloTargetPct,
			},
			"opdMetrics":      opdMetrics,
			"operatorMetrics": operatorMetrics,
		})
		return
	}

	if scope.Roles["operator"] {
		var decisions, verified, rfisIssued, rfisReviewed, handledTotal, handledOverdue, queuePending int
		err := w.db.QueryRow(r.Context(), `
			SELECT
				(SELECT COUNT(*) FROM complaint_classification_history WHERE decided_by_subject = $1),
				(SELECT COUNT(*) FROM laksaComplaints WHERE verified_by = $1),
				(SELECT COUNT(*) FROM complaint_rfis WHERE requested_by_subject = $1),
				(SELECT COUNT(*) FROM complaint_rfis WHERE reviewed_by_subject = $1),
				(SELECT COUNT(DISTINCT cid) FROM (
					SELECT complaint_id AS cid FROM complaint_classification_history WHERE decided_by_subject = $1
					UNION
					SELECT id AS cid FROM laksaComplaints WHERE verified_by = $1
				) s),
				(SELECT COUNT(DISTINCT c.id) FROM laksaComplaints c WHERE (c.verified_by = $1 OR EXISTS (
					SELECT 1 FROM complaint_classification_history ch WHERE ch.complaint_id = c.id AND ch.decided_by_subject = $1
				)) AND c.slaDueAt < now() AND c.workflow_stage NOT IN ('resolved', 'closed')),
				(SELECT COUNT(*) FROM laksaComplaints WHERE workflow_stage IN ('pending_verification', 'rfi_pending', 'pending_disposition'))`,
			scope.Subject,
		).Scan(&decisions, &verified, &rfisIssued, &rfisReviewed, &handledTotal, &handledOverdue, &queuePending)
		if err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		onTimePct := pct(handledTotal-handledOverdue, handledTotal)
		writeJSON(rw, http.StatusOK, map[string]any{
			"scope": "operator",
			"slo":   slo,
			"myTarget": map[string]any{
				"subject":        scope.Subject,
				"decisionsMade":  decisions,
				"verifications":  verified,
				"rfisIssued":     rfisIssued,
				"rfisReviewed":   rfisReviewed,
				"handledTotal":   handledTotal,
				"handledOverdue": handledOverdue,
				"queuePending":   queuePending,
				"onTimePct":      onTimePct,
				"meetsSloTarget": onTimePct >= sloTargetPct,
			},
			"opdMetrics":      []any{},
			"operatorMetrics": []any{},
		})
		return
	}

	// opdStaff: sees ONLY own OPD KPI/SLA/SLO
	var tot, res, prog, ov, rfi int
	if scope.AgencyID != "" {
		err := w.db.QueryRow(r.Context(), `
			SELECT
				COUNT(*),
				COUNT(*) FILTER (WHERE workflow_stage IN ('resolved', 'closed')),
				COUNT(*) FILTER (WHERE workflow_stage IN ('assigned_to_opd', 'in_progress', 'resolution_submitted')),
				COUNT(*) FILTER (WHERE slaDueAt < now() AND workflow_stage NOT IN ('resolved', 'closed')),
				COALESCE(SUM(active_rfi_count), 0)
			FROM laksaComplaints
			WHERE agencyId = $1`, scope.AgencyID).Scan(&tot, &res, &prog, &ov, &rfi)
		if err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
	}
	onTime := pct(tot-ov, tot)
	writeJSON(rw, http.StatusOK, map[string]any{
		"scope": "opdStaff",
		"slo":   slo,
		"myOpdTarget": map[string]any{
			"agencyId":        scope.AgencyID,
			"agencyLabel":     scope.AgencyLabel,
			"totalAssigned":   tot,
			"resolvedCount":   res,
			"inProgressCount": prog,
			"overdueCount":    ov,
			"activeRfiCount":  rfi,
			"onTimePct":       onTime,
			"meetsSloTarget":  onTime >= sloTargetPct,
		},
		"opdMetrics":      []any{},
		"operatorMetrics": []any{},
	})
}
