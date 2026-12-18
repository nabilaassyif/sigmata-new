package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/mail"
	"sort"
	"strconv"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Demo identities are public judging credentials and must remain usable throughout the demo.
func (w *workflow) protectDemoStaff(rw http.ResponseWriter, r *http.Request, userID string) bool {
	if w.kcAdmin == nil {
		http.Error(rw, "identity admin not configured", http.StatusServiceUnavailable)
		return false
	}
	status, body, _, err := w.kcAdmin.doRequest(r.Context(), http.MethodGet, fmt.Sprintf("/admin/realms/%s/users/%s", w.kcAdmin.realm, userID), nil)
	if err != nil || (status != http.StatusOK && status != http.StatusNotFound) {
		http.Error(rw, "unable to verify staff identity", http.StatusBadGateway)
		return false
	}
	if status == http.StatusNotFound {
		http.NotFound(rw, r)
		return false
	}
	var user kcUser
	if json.Unmarshal(body, &user) != nil || (strings.TrimSpace(user.Username) == "" && strings.TrimSpace(user.Email) == "") {
		http.Error(rw, "unable to verify staff identity", http.StatusBadGateway)
		return false
	}
	for _, identity := range []string{user.Username, user.Email} {
		switch strings.ToLower(strings.TrimSpace(identity)) {
		case "demo.admin@sigmata.com", "demo.operator@sigmata.com", "demo.sectionhead@sigmata.com", "demo.opdstaff@sigmata.com":
			http.Error(rw, "demo accounts cannot be modified through the application", http.StatusForbidden)
			return false
		}
	}
	return true
}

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
		AgencyID           string  `json:"agencyId"`
		AgencyLabel        string  `json:"agencyLabel"`
		DepartmentID       string  `json:"departmentId"`
		DepartmentName     string  `json:"departmentName"`
		EmployeeNumber     *string `json:"employeeNumber"`
		MunicipalityCode   string  `json:"municipalityCode"`
		MunicipalityName   string  `json:"municipalityName"`
		Position           *string `json:"position"`
		OfficialPhone      *string `json:"officialPhoneNumber"`
		AccountStatus      string  `json:"accountStatus"`
		ProvisioningStatus string  `json:"provisioningStatus"`
		ProvisioningError  *string `json:"provisioningError"`
	}
	profilesBySub := map[string]profInfo{}
	if w.db != nil {
		rows, err := w.db.Query(r.Context(), `
			SELECT op.identity_subject, COALESCE(op.agency_id::text, ''), COALESCE(a.label, ''),
			       COALESCE(op.department_id::text, ''), COALESCE(gd.name, ''),
			       op.employee_number, op.municipality_code, COALESCE(m.name, op.municipality_code),
			       op.position, op.official_phone_number, op.account_status,
			       op.provisioning_status, op.provisioning_error
			FROM government_operator_profiles op
			LEFT JOIN laksaAgencies a ON a.id = op.agency_id
			LEFT JOIN government_departments gd ON gd.id = op.department_id
			LEFT JOIN municipalities m ON m.code = op.municipality_code`)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var sub string
				var info profInfo
				if rows.Scan(&sub, &info.AgencyID, &info.AgencyLabel, &info.DepartmentID, &info.DepartmentName,
					&info.EmployeeNumber, &info.MunicipalityCode, &info.MunicipalityName,
					&info.Position, &info.OfficialPhone, &info.AccountStatus,
					&info.ProvisioningStatus, &info.ProvisioningError) == nil {
					profilesBySub[sub] = info
				}
			}
		}
	}

	summary := map[string]int{
		"all":               0,
		"operator":          0,
		"sectionHead":       0,
		"opdStaff":          0,
		"admin":             0,
		"active":            0,
		"inactive":          0,
		"incompleteProfile": 0,
	}

	allItems := make([]map[string]any, 0, len(users))
	for _, u := range users {
		primaryRole := "opdStaff"
		for _, cand := range []string{"admin", "sectionHead", "operator", "opdStaff"} {
			if hasAnyRole(u.Roles, cand) {
				primaryRole = cand
				break
			}
		}
		p, hasProf := profilesBySub[u.ID]
		missing := []string{}
		if !hasProf {
			missing = append(missing, "Profil aplikasi belum lengkap")
		} else {
			if strings.TrimSpace(p.MunicipalityCode) == "" {
				missing = append(missing, "Pemerintah daerah belum ditetapkan")
			}
			if primaryRole != "admin" && (p.EmployeeNumber == nil || strings.TrimSpace(*p.EmployeeNumber) == "") {
				missing = append(missing, "NIP / nomor pegawai belum diisi")
			}
			if primaryRole == "opdStaff" && strings.TrimSpace(p.AgencyID) == "" {
				missing = append(missing, "OPD unit asal wajib diisi")
			}
		}
		profileComplete := len(missing) == 0
		effActive := u.Enabled && (!hasProf || p.AccountStatus == "active")

		summary["all"]++
		summary[primaryRole]++
		if effActive {
			summary["active"]++
		} else {
			summary["inactive"]++
		}
		if !profileComplete {
			summary["incompleteProfile"]++
		}

		item := map[string]any{
			"id":                 u.ID,
			"username":           u.Username,
			"email":              u.Email,
			"firstName":          u.FirstName,
			"lastName":           u.LastName,
			"fullName":           strings.TrimSpace(u.FirstName + " " + u.LastName),
			"enabled":            u.Enabled,
			"effectiveActive":    effActive,
			"roles":              u.Roles,
			"primaryRole":        primaryRole,
			"createdAtMs":        u.CreatedAtMs,
			"profileComplete":    profileComplete,
			"missingFields":      missing,
			"provisioningStatus": "synced",
		}
		if hasProf {
			item["agencyId"] = p.AgencyID
			item["agencyLabel"] = p.AgencyLabel
			item["departmentId"] = p.DepartmentID
			item["departmentName"] = p.DepartmentName
			item["employeeNumber"] = p.EmployeeNumber
			item["municipalityCode"] = p.MunicipalityCode
			item["municipalityName"] = p.MunicipalityName
			item["position"] = p.Position
			item["officialPhoneNumber"] = p.OfficialPhone
			item["accountStatus"] = p.AccountStatus
			if p.ProvisioningStatus != "" {
				item["provisioningStatus"] = p.ProvisioningStatus
			}
			item["provisioningError"] = p.ProvisioningError
		}
		allItems = append(allItems, item)
	}

	// Filtering & sorting
	q := r.URL.Query()
	search := strings.ToLower(strings.TrimSpace(q.Get("q")))
	roleFilter := strings.TrimSpace(q.Get("role"))
	statusFilter := strings.TrimSpace(q.Get("status"))
	incompleteOnly := q.Get("incompleteProfile") == "true"
	munFilter := strings.TrimSpace(q.Get("municipality"))
	agencyFilter := strings.TrimSpace(q.Get("agencyId"))

	filtered := make([]map[string]any, 0, len(allItems))
	for _, item := range allItems {
		if roleFilter != "" && item["primaryRole"] != roleFilter {
			continue
		}
		if statusFilter == "active" && item["effectiveActive"] != true {
			continue
		}
		if statusFilter == "inactive" && item["effectiveActive"] != false {
			continue
		}
		if incompleteOnly && item["profileComplete"] != false {
			continue
		}
		if munFilter != "" && item["municipalityCode"] != munFilter {
			continue
		}
		if agencyFilter != "" && item["agencyId"] != agencyFilter {
			continue
		}
		if search != "" {
			haystack := strings.ToLower(fmt.Sprintf("%v %v %v %v %v",
				item["fullName"], item["email"], item["employeeNumber"], item["agencyLabel"], item["municipalityName"]))
			if !strings.Contains(haystack, search) {
				continue
			}
		}
		filtered = append(filtered, item)
	}

	sortBy := strings.TrimSpace(q.Get("sortBy"))
	sortDesc := strings.EqualFold(strings.TrimSpace(q.Get("sortDir")), "desc")
	sort.Slice(filtered, func(i, j int) bool {
		var less bool
		switch sortBy {
		case "createdAt":
			ci, _ := filtered[i]["createdAtMs"].(int64)
			cj, _ := filtered[j]["createdAtMs"].(int64)
			less = ci < cj
		case "fullName":
			less = strings.ToLower(fmt.Sprint(filtered[i]["fullName"])) < strings.ToLower(fmt.Sprint(filtered[j]["fullName"]))
		case "role":
			less = fmt.Sprint(filtered[i]["primaryRole"]) < fmt.Sprint(filtered[j]["primaryRole"])
		default:
			less = strings.ToLower(fmt.Sprint(filtered[i]["email"])) < strings.ToLower(fmt.Sprint(filtered[j]["email"]))
		}
		if sortDesc {
			return !less
		}
		return less
	})

	total := len(filtered)
	page := 1
	if p, err := strconv.Atoi(q.Get("page")); err == nil && p > 0 {
		page = p
	}
	pageSize := 25
	if ps, err := strconv.Atoi(q.Get("pageSize")); err == nil && ps >= 1 && ps <= 200 {
		pageSize = ps
	}
	if q.Get("page") == "" && q.Get("pageSize") == "" && total > 0 {
		// Preserve full list when legacy callers omit pagination params.
		pageSize = total
	}
	start := (page - 1) * pageSize
	if start > total {
		start = total
	}
	end := start + pageSize
	if end > total {
		end = total
	}
	paged := filtered[start:end]

	writeJSON(rw, http.StatusOK, map[string]any{
		"staff":    paged,
		"items":    paged,
		"total":    total,
		"page":     page,
		"pageSize": pageSize,
		"summary":  summary,
	})
}

func (w *workflow) adminCreateStaffHandler(rw http.ResponseWriter, r *http.Request) {
	if w.kcAdmin == nil {
		http.Error(rw, "identity admin not configured", http.StatusServiceUnavailable)
		return
	}
	var in struct {
		Email               string  `json:"email"`
		FirstName           string  `json:"firstName"`
		LastName            string  `json:"lastName"`
		Password            string  `json:"password"`
		Role                string  `json:"role"`
		Enabled             *bool   `json:"enabled"`
		AgencyID            string  `json:"agencyId"`
		DepartmentID        *string `json:"departmentId"`
		MunicipalityCode    string  `json:"municipalityCode"`
		EmployeeNumber      *string `json:"employeeNumber"`
		Position            *string `json:"position"`
		OfficialPhoneNumber *string `json:"officialPhoneNumber"`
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
	if in.Role != "operator" && in.Role != "opdStaff" && in.Role != "sectionHead" {
		http.Error(rw, "role must be operator, sectionHead, or opdStaff", http.StatusBadRequest)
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
		if w.db != nil {
			var agEnabled bool
			if err := w.db.QueryRow(r.Context(), `SELECT enabled FROM laksaAgencies WHERE id = $1::uuid`, in.AgencyID).Scan(&agEnabled); err != nil || !agEnabled {
				http.Error(rw, "selected OPD is missing or inactive", http.StatusBadRequest)
				return
			}
		}
	}
	deptID, _ := normalizeOptionalString(in.DepartmentID, 64)
	if deptID != nil {
		if _, err := uuid.Parse(*deptID); err != nil {
			http.Error(rw, "invalid departmentId", http.StatusBadRequest)
			return
		}
	}
	empNum, _ := normalizeOptionalString(in.EmployeeNumber, 64)
	pos, _ := normalizeOptionalString(in.Position, 120)
	phone, _ := normalizeOptionalString(in.OfficialPhoneNumber, 40)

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
		w.recordAdminAudit(r.Context(), r, currentActor(r), "staff_provision_failed", "staff", in.Email, in.MunicipalityCode, "failure", err.Error(), nil, map[string]any{"email": in.Email, "role": in.Role})
		http.Error(rw, err.Error(), http.StatusBadGateway)
		return
	}

	accStatus := "active"
	if !enabled {
		accStatus = "deactivated"
	}
	fullName := strings.TrimSpace(in.FirstName + " " + in.LastName)
	if w.db != nil {
		_, dbErr := w.db.Exec(r.Context(), `
			INSERT INTO government_operator_profiles (
				identity_subject, full_name, email, employee_number, staff_role, agency_id, department_id,
				municipality_code, position, official_phone_number, account_status, provisioning_status
			) VALUES ($1, $2, $3, $4, $5, NULLIF($6, '')::uuid, $7::uuid, $8, $9, $10, $11, 'synced')
			ON CONFLICT (identity_subject) DO UPDATE SET
				full_name = EXCLUDED.full_name,
				email = EXCLUDED.email,
				employee_number = COALESCE(EXCLUDED.employee_number, government_operator_profiles.employee_number),
				staff_role = EXCLUDED.staff_role,
				agency_id = COALESCE(EXCLUDED.agency_id, government_operator_profiles.agency_id),
				department_id = COALESCE(EXCLUDED.department_id, government_operator_profiles.department_id),
				municipality_code = EXCLUDED.municipality_code,
				position = COALESCE(EXCLUDED.position, government_operator_profiles.position),
				official_phone_number = COALESCE(EXCLUDED.official_phone_number, government_operator_profiles.official_phone_number),
				account_status = EXCLUDED.account_status,
				provisioning_status = 'synced',
				provisioning_error = NULL,
				updated_at = now()`,
			created.ID, fullName, in.Email, empNum, in.Role, in.AgencyID, deptID,
			in.MunicipalityCode, pos, phone, accStatus,
		)
		if dbErr != nil {
			// Compensating rollback in Keycloak so we never claim success on partial provisioning.
			compErr := w.kcAdmin.deleteStaffUser(r.Context(), created.ID)
			res := "failure"
			msg := "gagal menyimpan profil staf di basis data; akun penyedia identitas telah dibatalkan"
			if compErr != nil {
				res = "partial"
				msg = "gagal menyimpan profil staf dan pembatalan kompensasi di penyedia identitas tidak selesai"
			}
			w.recordAdminAudit(r.Context(), r, currentActor(r), "staff_provision_rollback", "staff", created.ID, in.MunicipalityCode, res, dbErr.Error(), nil, map[string]any{"email": in.Email, "role": in.Role})
			http.Error(rw, msg, http.StatusBadGateway)
			return
		}
	}

	w.recordAdminAudit(r.Context(), r, currentActor(r), "staff_provisioned", "staff", created.ID, in.MunicipalityCode, "success", "", nil, map[string]any{
		"userId":           created.ID,
		"email":            in.Email,
		"fullName":         fullName,
		"role":             in.Role,
		"municipalityCode": in.MunicipalityCode,
		"agencyId":         in.AgencyID,
		"enabled":          enabled,
		"password":         in.Password, // Redacted automatically by recordAdminAudit!
	})
	writeJSON(rw, http.StatusCreated, map[string]any{"user": created, "provisioningStatus": "synced"})
}

func (w *workflow) adminUpdateStaffHandler(rw http.ResponseWriter, r *http.Request) {
	if w.kcAdmin == nil {
		http.Error(rw, "identity admin not configured", http.StatusServiceUnavailable)
		return
	}
	id := currentActor(r)
	userID := strings.TrimSpace(r.PathValue("userId"))
	if _, err := uuid.Parse(userID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var in struct {
		FirstName           *string `json:"firstName"`
		LastName            *string `json:"lastName"`
		Enabled             *bool   `json:"enabled"`
		Role                string  `json:"role"`
		NewPassword         string  `json:"newPassword"`
		AgencyID            *string `json:"agencyId"`
		DepartmentID        *string `json:"departmentId"`
		MunicipalityCode    *string `json:"municipalityCode"`
		EmployeeNumber      *string `json:"employeeNumber"`
		Position            *string `json:"position"`
		OfficialPhoneNumber *string `json:"officialPhoneNumber"`
		Reason              string  `json:"reason"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 16384))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil {
		http.Error(rw, "invalid request payload", http.StatusBadRequest)
		return
	}
	if id != nil && id.Subject == userID && in.Enabled != nil && !*in.Enabled {
		http.Error(rw, "cannot deactivate your own active administrator account", http.StatusBadRequest)
		return
	}
	if in.Role == "admin" {
		http.Error(rw, "admin role can only be granted in the identity provider", http.StatusForbidden)
		return
	}
	if in.Role != "" && in.Role != "operator" && in.Role != "opdStaff" && in.Role != "sectionHead" {
		http.Error(rw, "role must be operator, sectionHead, or opdStaff", http.StatusBadRequest)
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

	if !w.protectDemoStaff(rw, r, userID) {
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
	prevRole := ""
	for _, tr := range targetRoles {
		if tr.Name == "admin" {
			http.Error(rw, "admin accounts can only be modified directly in the identity provider", http.StatusForbidden)
			return
		}
		if isValidStaffRole(tr.Name) {
			prevRole = tr.Name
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
	munCode := "36.71"
	if in.MunicipalityCode != nil && strings.TrimSpace(*in.MunicipalityCode) != "" {
		munCode = strings.TrimSpace(*in.MunicipalityCode)
	}
	effRole := in.Role
	if effRole == "" {
		effRole = prevRole
	}
	if effRole == "" {
		effRole = "operator"
	}
	var agPtr *string
	if in.AgencyID != nil && strings.TrimSpace(*in.AgencyID) != "" {
		s := strings.TrimSpace(*in.AgencyID)
		agPtr = &s
	}
	deptPtr, _ := normalizeOptionalString(in.DepartmentID, 64)
	empPtr, _ := normalizeOptionalString(in.EmployeeNumber, 64)
	posPtr, _ := normalizeOptionalString(in.Position, 120)
	phonePtr, _ := normalizeOptionalString(in.OfficialPhoneNumber, 40)

	if w.db != nil {
		_, _ = w.db.Exec(r.Context(), `
			INSERT INTO government_operator_profiles (
				identity_subject, full_name, email, employee_number, staff_role, agency_id, department_id,
				municipality_code, position, official_phone_number, account_status, provisioning_status
			) VALUES ($1, $2, $3, $4, $5, $6::uuid, $7::uuid, $8, $9, $10, $11, 'synced')
			ON CONFLICT (identity_subject) DO UPDATE SET
				full_name = EXCLUDED.full_name,
				employee_number = COALESCE($4, government_operator_profiles.employee_number),
				staff_role = COALESCE(NULLIF($5, ''), government_operator_profiles.staff_role),
				agency_id = COALESCE($6::uuid, government_operator_profiles.agency_id),
				department_id = COALESCE($7::uuid, government_operator_profiles.department_id),
				municipality_code = COALESCE(NULLIF($12, ''), government_operator_profiles.municipality_code),
				position = COALESCE($9, government_operator_profiles.position),
				official_phone_number = COALESCE($10, government_operator_profiles.official_phone_number),
				account_status = EXCLUDED.account_status,
				provisioning_status = 'synced',
				updated_at = now()`,
			userID, fullName, updated.Email, empPtr, effRole, agPtr, deptPtr,
			munCode, posPtr, phonePtr, accStatus, func() string {
				if in.MunicipalityCode != nil {
					return strings.TrimSpace(*in.MunicipalityCode)
				}
				return ""
			}(),
		)
	}

	actionName := "staff_updated"
	if in.Role != "" && in.Role != prevRole {
		actionName = "staff_role_changed"
	} else if in.Enabled != nil {
		if *in.Enabled {
			actionName = "staff_activated"
		} else {
			actionName = "staff_deactivated"
		}
	}
	w.recordAdminAudit(r.Context(), r, id, actionName, "staff", userID, munCode, "success", in.Reason,
		map[string]any{"role": prevRole},
		map[string]any{"fullName": fullName, "role": effRole, "enabled": updated.Enabled, "municipalityCode": munCode, "agencyId": agPtr, "newPassword": in.NewPassword},
	)
	writeJSON(rw, http.StatusOK, map[string]any{"user": updated})
}

func (w *workflow) adminResetStaffPasswordHandler(rw http.ResponseWriter, r *http.Request) {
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
		TemporaryPassword string `json:"temporaryPassword"`
		Temporary         *bool  `json:"temporary"`
		Reason            string `json:"reason"`
	}
	if err := decodeStrictJSON(rw, r, 4096, &in); err != nil {
		http.Error(rw, "invalid password reset payload", http.StatusBadRequest)
		return
	}
	if len(in.TemporaryPassword) < 8 {
		http.Error(rw, "temporaryPassword must be at least 8 characters", http.StatusBadRequest)
		return
	}
	if !w.protectDemoStaff(rw, r, userID) {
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
			http.Error(rw, "admin passwords can only be reset directly in the identity provider", http.StatusForbidden)
			return
		}
	}
	temp := true
	if in.Temporary != nil {
		temp = *in.Temporary
	}
	if err := w.kcAdmin.resetUserPassword(r.Context(), userID, in.TemporaryPassword, temp); err != nil {
		http.Error(rw, err.Error(), http.StatusBadGateway)
		return
	}
	w.recordAdminAudit(r.Context(), r, currentActor(r), "staff_password_reset", "staff", userID, "", "success", in.Reason, nil, map[string]any{"temporary": temp, "password": in.TemporaryPassword})
	writeJSON(rw, http.StatusOK, map[string]any{"reset": true, "userId": userID, "temporary": temp})
}

func (w *workflow) adminDeleteStaffHandler(rw http.ResponseWriter, r *http.Request) {
	if w.kcAdmin == nil {
		http.Error(rw, "identity admin not configured", http.StatusServiceUnavailable)
		return
	}
	id := currentActor(r)
	userID := strings.TrimSpace(r.PathValue("userId"))
	if _, err := uuid.Parse(userID); err != nil {
		http.NotFound(rw, r)
		return
	}
	if id != nil && id.Subject == userID {
		http.Error(rw, "cannot delete your own account", http.StatusBadRequest)
		return
	}
	if !w.protectDemoStaff(rw, r, userID) {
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

	// Preserve historical operational records: soft-deactivate instead of hard-deleting when references exist.
	var refs int
	if w.db != nil {
		_ = w.db.QueryRow(r.Context(), `
			SELECT
				(SELECT COUNT(*)::int FROM laksaComplaints WHERE verified_by = $1 OR assigned_operator_subject = $1 OR assigned_opd_staff_subject = $1 OR responsible_officer_subject = $1) +
				(SELECT COUNT(*)::int FROM complaint_classification_history WHERE decided_by_subject = $1) +
				(SELECT COUNT(*)::int FROM complaint_rfis WHERE requested_by_subject = $1 OR reviewed_by_subject = $1) +
				(SELECT COUNT(*)::int FROM laksaComplaintEvents WHERE actor = $1)`,
			userID,
		).Scan(&refs)
	}

	if refs > 0 {
		disabled := false
		if _, err := w.kcAdmin.updateStaffUser(r.Context(), userID, updateKCUserInput{Enabled: &disabled}); err != nil {
			http.Error(rw, err.Error(), http.StatusBadGateway)
			return
		}
		if w.db != nil {
			_, _ = w.db.Exec(r.Context(), `UPDATE government_operator_profiles SET account_status = 'deactivated', updated_at = now() WHERE identity_subject = $1`, userID)
		}
		w.recordAdminAudit(r.Context(), r, id, "staff_soft_deactivated", "staff", userID, "", "success", fmt.Sprintf("Dipertahankan nonaktif karena memiliki %d rekam historis operasional", refs), map[string]any{"enabled": true}, map[string]any{"enabled": false, "historicalReferences": refs})
		writeJSON(rw, http.StatusOK, map[string]any{"deleted": false, "deactivated": true, "historicalReferences": refs, "userId": userID})
		return
	}

	if err := w.kcAdmin.deleteStaffUser(r.Context(), userID); err != nil {
		if errors.Is(err, errKCNotFound) {
			http.NotFound(rw, r)
			return
		}
		http.Error(rw, err.Error(), http.StatusBadGateway)
		return
	}
	if w.db != nil {
		_, _ = w.db.Exec(r.Context(), `UPDATE government_operator_profiles SET account_status = 'deactivated', updated_at = now() WHERE identity_subject = $1`, userID)
	}
	w.recordAdminAudit(r.Context(), r, id, "staff_deleted", "staff", userID, "", "success", "", nil, map[string]any{"deleted": true})
	writeJSON(rw, http.StatusOK, map[string]any{"deleted": true, "deactivated": false, "userId": userID})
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

	if scope.Roles["admin"] || scope.Roles["sectionHead"] {
		var totalComplaints, pendingVer, inProgress, resolvedCnt, overdueCnt, activeRfi int
		err := w.db.QueryRow(r.Context(), `
			SELECT
				COUNT(*),
				COUNT(*) FILTER (WHERE workflow_stage IN ('pending_verification', 'rfi_pending', 'pending_disposition')),
				COUNT(*) FILTER (WHERE workflow_stage IN ('assigned_to_opd', 'in_progress', 'resolution_submitted')),
				COUNT(*) FILTER (WHERE workflow_stage IN ('resolved', 'closed')),
				COUNT(*) FILTER (WHERE slaDueAt < now() AND workflow_stage NOT IN ('resolved', 'closed')),
				COALESCE(SUM(active_rfi_count), 0)
			FROM laksaComplaints
			WHERE ($1 = '' OR municipalityId = $1::uuid)`,
			func() string {
				if scope.Roles["admin"] {
					return ""
				}
				return scope.MunicipalityID
			}(),
		).Scan(&totalComplaints, &pendingVer, &inProgress, &resolvedCnt, &overdueCnt, &activeRfi)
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
			"scope": scope.PrimaryRole,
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
