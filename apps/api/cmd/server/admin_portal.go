package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/mail"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

func decodeStrictJSON(rw http.ResponseWriter, r *http.Request, limit int64, dst any) error {
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, limit))
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		return err
	}
	var extra any
	if dec.Decode(&extra) != io.EOF {
		return errors.New("trailing data")
	}
	return nil
}

func currentActor(r *http.Request) *identity {
	id, _ := r.Context().Value(identityKey{}).(*identity)
	return id
}

// validateIANATimezone resolves an explicit IANA timezone name (such as Asia/Jakarta,
// Asia/Makassar, Asia/Jayapura, or UTC) and rejects empty or pseudo-local values.
func validateIANATimezone(tz string) (*time.Location, error) {
	tz = strings.TrimSpace(tz)
	if tz == "" || strings.EqualFold(tz, "Local") {
		return nil, errors.New("invalid IANA timezone")
	}
	loc, err := time.LoadLocation(tz)
	if err != nil || loc == nil {
		return nil, errors.New("invalid IANA timezone")
	}
	return loc, nil
}

func (w *workflow) lookupMunicipalityID(ctx context.Context, code string) (string, bool) {
	code = strings.TrimSpace(code)
	if mapped, ok := municipalityCodeToUUID(code); ok {
		return mapped, true
	}
	if w == nil || w.db == nil || code == "" {
		return "", false
	}
	var id string
	if err := w.db.QueryRow(ctx, `SELECT municipality_id::text FROM municipalities WHERE code = $1`, code).Scan(&id); err == nil && id != "" {
		return id, true
	}
	return "", false
}

// ============================================================================
// ADM-01: System Administration Dashboard
// ============================================================================

type configCompletenessIssue struct {
	ID         string `json:"id"`
	Severity   string `json:"severity"` // high, medium, info
	Category   string `json:"category"`
	Title      string `json:"title"`
	Detail     string `json:"detail"`
	Count      int    `json:"count"`
	TargetPath string `json:"targetPath"`
}

func (w *workflow) adminDashboardHandler(rw http.ResponseWriter, r *http.Request) {
	if w.db == nil {
		http.Error(rw, "database unavailable", http.StatusServiceUnavailable)
		return
	}
	ctx := r.Context()

	var totalProfiles, activeProfiles, incompleteProfiles, missingOrgCount, partialProvisionCount int
	_ = w.db.QueryRow(ctx, `
		SELECT
			COUNT(*)::int,
			COUNT(*) FILTER (WHERE account_status = 'active')::int,
			COUNT(*) FILTER (WHERE
				full_name = '' OR
				(staff_role IN ('operator','sectionHead','opdStaff') AND (employee_number IS NULL OR btrim(employee_number) = '')) OR
				(staff_role = 'opdStaff' AND agency_id IS NULL)
			)::int,
			COUNT(*) FILTER (WHERE
				(staff_role = 'opdStaff' AND agency_id IS NULL) OR
				btrim(municipality_code) = ''
			)::int,
			COUNT(*) FILTER (WHERE provisioning_status IN ('partial', 'failed'))::int
		FROM government_operator_profiles`).Scan(
		&totalProfiles, &activeProfiles, &incompleteProfiles, &missingOrgCount, &partialProvisionCount,
	)

	totalStaff := totalProfiles
	activeStaff := activeProfiles
	if w.kcAdmin != nil {
		if users, err := w.kcAdmin.listStaffUsers(ctx); err == nil {
			totalStaff = len(users)
			act := 0
			for _, u := range users {
				if u.Enabled {
					act++
				}
			}
			activeStaff = act
		}
	}

	var munCount, opdCount, activeCatCount, activeSLACount int
	_ = w.db.QueryRow(ctx, `
		SELECT
			(SELECT COUNT(*)::int FROM municipalities),
			(SELECT COUNT(*)::int FROM laksaAgencies),
			(SELECT COUNT(*)::int FROM laksaCategories WHERE enabled = true),
			(SELECT COUNT(*)::int FROM sla_policy_versions WHERE is_active = true AND status = 'active')`,
	).Scan(&munCount, &opdCount, &activeCatCount, &activeSLACount)

	issues := []configCompletenessIssue{}

	if incompleteProfiles > 0 {
		issues = append(issues, configCompletenessIssue{
			ID:         "staff_incomplete_profile",
			Severity:   "medium",
			Category:   "Manajemen Staf",
			Title:      "Akun staf dengan profil belum lengkap",
			Detail:     fmt.Sprintf("%d akun staf belum melengkapi NIP atau penugasan unit organisasi wajib.", incompleteProfiles),
			Count:      incompleteProfiles,
			TargetPath: "/staf?filter=incomplete",
		})
	}
	if missingOrgCount > 0 {
		issues = append(issues, configCompletenessIssue{
			ID:         "staff_missing_org",
			Severity:   "high",
			Category:   "Manajemen Staf",
			Title:      "Staf tanpa keterikatan organisasi/wilayah",
			Detail:     fmt.Sprintf("%d akun petugas belum memiliki OPD atau wilayah pemerintah daerah yang valid.", missingOrgCount),
			Count:      missingOrgCount,
			TargetPath: "/staf?filter=incomplete",
		})
	}
	if partialProvisionCount > 0 {
		issues = append(issues, configCompletenessIssue{
			ID:         "staff_provisioning_inconsistent",
			Severity:   "high",
			Category:   "Sinkronisasi Identitas",
			Title:      "Provisi akun staf parsial atau gagal sinkron",
			Detail:     fmt.Sprintf("%d rekaman provisi memerlukan pemeriksaan konsistensi antara penyedia identitas dan profil aplikasi.", partialProvisionCount),
			Count:      partialProvisionCount,
			TargetPath: "/staf",
		})
	}

	var opdsWithoutStaff int
	_ = w.db.QueryRow(ctx, `
		SELECT COUNT(*)::int
		FROM laksaAgencies a
		WHERE a.enabled = true
		  AND NOT EXISTS (
			SELECT 1 FROM government_operator_profiles gp
			WHERE gp.agency_id = a.id
			  AND gp.account_status = 'active'
			  AND gp.staff_role = 'opdStaff'
		  )`).Scan(&opdsWithoutStaff)
	if opdsWithoutStaff > 0 {
		issues = append(issues, configCompletenessIssue{
			ID:         "opd_without_active_staff",
			Severity:   "medium",
			Category:   "OPD & Organisasi",
			Title:      "OPD aktif belum memiliki petugas OPD aktif",
			Detail:     fmt.Sprintf("%d OPD aktif belum memiliki staf OPD aktif yang siap menerima disposisi laporan.", opdsWithoutStaff),
			Count:      opdsWithoutStaff,
			TargetPath: "/opd",
		})
	}

	var unmappedCats int
	_ = w.db.QueryRow(ctx, `
		SELECT COUNT(*)::int
		FROM laksaCategories c
		WHERE c.enabled = true
		  AND NOT EXISTS (
			SELECT 1 FROM category_opd_routing_mappings rm
			JOIN laksaAgencies a ON a.id = rm.agency_id
			WHERE rm.category_label = c.label AND rm.enabled = true AND a.enabled = true
		  )`).Scan(&unmappedCats)
	if unmappedCats > 0 {
		issues = append(issues, configCompletenessIssue{
			ID:         "categories_without_mapping",
			Severity:   "medium",
			Category:   "Kategori & Routing",
			Title:      "Kategori aktif belum memiliki pemetaan OPD aktif",
			Detail:     fmt.Sprintf("%d kategori laporan aktif belum dipetakan ke OPD tujuan yang aktif.", unmappedCats),
			Count:      unmappedCats,
			TargetPath: "/kategori-routing?tab=mappings",
		})
	}

	var invalidMappings int
	_ = w.db.QueryRow(ctx, `
		SELECT COUNT(*)::int
		FROM category_opd_routing_mappings rm
		JOIN laksaCategories c ON c.label = rm.category_label
		JOIN laksaAgencies a ON a.id = rm.agency_id
		WHERE rm.enabled = true AND (c.enabled = false OR a.enabled = false)`).Scan(&invalidMappings)
	if invalidMappings > 0 {
		issues = append(issues, configCompletenessIssue{
			ID:         "routing_inactive_targets",
			Severity:   "high",
			Category:   "Kategori & Routing",
			Title:      "Pemetaan routing menunjuk kategori atau OPD nonaktif",
			Detail:     fmt.Sprintf("%d aturan routing masih aktif tetapi merujuk pada kategori/OPD yang sudah dinonaktifkan.", invalidMappings),
			Count:      invalidMappings,
			TargetPath: "/kategori-routing?tab=mappings",
		})
	}

	var munWithoutSLA int
	_ = w.db.QueryRow(ctx, `
		SELECT COUNT(*)::int
		FROM municipalities m
		WHERE m.is_active = true
		  AND NOT EXISTS (
			SELECT 1 FROM sla_policies p
			JOIN sla_policy_versions pv ON pv.policy_id = p.id
			WHERE p.municipality_id = m.municipality_id AND pv.is_active = true AND pv.status = 'active'
		  )`).Scan(&munWithoutSLA)
	if munWithoutSLA > 0 {
		issues = append(issues, configCompletenessIssue{
			ID:         "municipality_without_sla",
			Severity:   "high",
			Category:   "Kebijakan SLA",
			Title:      "Pemerintah daerah aktif belum memiliki kebijakan SLA aktif",
			Detail:     fmt.Sprintf("%d pemerintah daerah aktif tidak memiliki versi kebijakan SLA berstatus aktif.", munWithoutSLA),
			Count:      munWithoutSLA,
			TargetPath: "/kebijakan-sla",
		})
	}

	services, _ := w.collectIntegrationHealth(ctx)

	recentAudit := []map[string]any{}
	aRows, err := w.db.Query(ctx, `
		SELECT id::text, actor_name, actor_role, action, resource_type, resource_id, municipality_code, result, reason, created_at
		FROM administrative_audit_logs
		ORDER BY created_at DESC
		LIMIT 10`)
	if err == nil {
		defer aRows.Close()
		for aRows.Next() {
			var id, actorName, actorRole, action, resType, resID, munCode, result, reason string
			var createdAt time.Time
			if aRows.Scan(&id, &actorName, &actorRole, &action, &resType, &resID, &munCode, &result, &reason, &createdAt) == nil {
				recentAudit = append(recentAudit, map[string]any{
					"id":               id,
					"actorName":        actorName,
					"actorRole":        actorRole,
					"action":           action,
					"resourceType":     resType,
					"resourceId":       resID,
					"municipalityCode": munCode,
					"result":           result,
					"reason":           reason,
					"createdAt":        createdAt,
				})
			}
		}
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"counters": map[string]int{
			"totalStaff":               totalStaff,
			"activeStaff":              activeStaff,
			"registeredMunicipalities": munCount,
			"registeredOpds":           opdCount,
			"activeCategories":         activeCatCount,
			"activeSlaPolicies":        activeSLACount,
		},
		"issues":         issues,
		"services":       services,
		"recentActivity": recentAudit,
	})
}

// ============================================================================
// ADM-03: Role & Access Inventory (Authoritative Go/Keycloak Matrix)
// ============================================================================

func (w *workflow) adminRolesHandler(rw http.ResponseWriter, r *http.Request) {
	roleCounts := map[string]int{
		"operator":    0,
		"sectionHead": 0,
		"opdStaff":    0,
		"admin":       0,
	}
	if w.kcAdmin != nil {
		if users, err := w.kcAdmin.listStaffUsers(r.Context()); err == nil {
			for _, u := range users {
				for _, rn := range u.Roles {
					if _, ok := roleCounts[rn]; ok {
						roleCounts[rn]++
					}
				}
			}
		}
	} else if w.db != nil {
		rows, err := w.db.Query(r.Context(), `SELECT staff_role, COUNT(*)::int FROM government_operator_profiles GROUP BY staff_role`)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var sr string
				var cnt int
				if rows.Scan(&sr, &cnt) == nil {
					roleCounts[sr] = cnt
				}
			}
		}
	}

	roles := []map[string]any{
		{
			"id":                "operator",
			"name":              "Operator (OPR)",
			"description":       "Eksekusi operasional pengaduan: verifikasi, klasifikasi/reklasifikasi, disposisi ke OPD, RFI warga, dan verifikasi penyelesaian.",
			"assignedStaff":     roleCounts["operator"],
			"organizationalScope": "Pemerintah Daerah (lintas OPD dalam wilayah pemda terkait)",
			"status":            "active",
			"editable":          false,
		},
		{
			"id":                "sectionHead",
			"name":              "Kepala Seksi (Kasi)",
			"description":       "Pengawasan taktis operasional, pemantauan KPI/SLA/SLO, analisis kinerja & backlog, serta redistribusi operator.",
			"assignedStaff":     roleCounts["sectionHead"],
			"organizationalScope": "Pemerintah Daerah (pengawasan unit & operator pemda terkait)",
			"status":            "active",
			"editable":          false,
		},
		{
			"id":                "opdStaff",
			"name":              "Petugas OPD",
			"description":       "Penanganan teknis di tingkat Organisasi Perangkat Daerah: menerima/mengembalikan disposisi, tindak lanjut, bukti penyelesaian, dan RFI teknis.",
			"assignedStaff":     roleCounts["opdStaff"],
			"organizationalScope": "OPD / Unit Organisasi Spesifik (terisolasi pada agencyId sendiri)",
			"status":            "active",
			"editable":          false,
		},
		{
			"id":                "admin",
			"name":              "Administrator (ADM)",
			"description":       "Administrasi sistem, provisi akun staf non-admin, tata kelola organisasi/pemda, katalog kategori & routing, SLA, kalender kerja, audit log, dan pemantauan integrasi.",
			"assignedStaff":     roleCounts["admin"],
			"organizationalScope": "Administrasi Sistem & Konfigurasi (tanpa wewenang eksekusi pengaduan operasional)",
			"status":            "active",
			"editable":          false,
		},
	}

	permissionMatrix := []map[string]any{
		{"domain": "Verifikasi Pengaduan", "key": "complaint_verification", "operator": "Penuh", "sectionHead": "Baca Saja", "opdStaff": "Tidak Ada", "admin": "Tidak Ada"},
		{"domain": "Klasifikasi & Reklasifikasi Pengaduan", "key": "complaint_classification", "operator": "Penuh", "sectionHead": "Baca Saja", "opdStaff": "Usul Reklasifikasi", "admin": "Tidak Ada"},
		{"domain": "Disposisi & Redistribusi ke OPD", "key": "complaint_disposition", "operator": "Penuh", "sectionHead": "Baca Saja", "opdStaff": "Kembalikan Disposisi", "admin": "Tidak Ada"},
		{"domain": "Investigasi & Penerimaan Tugas OPD", "key": "complaint_investigation", "operator": "Baca Saja", "sectionHead": "Baca Saja", "opdStaff": "Penuh (OPD Sendiri)", "admin": "Tidak Ada"},
		{"domain": "Pengajuan Penyelesaian & Bukti Tindak Lanjut", "key": "resolution_submission", "operator": "Tidak Ada", "sectionHead": "Tidak Ada", "opdStaff": "Penuh (OPD Sendiri)", "admin": "Tidak Ada"},
		{"domain": "Peninjauan & Persetujuan Penyelesaian", "key": "resolution_review", "operator": "Penuh", "sectionHead": "Baca Saja", "opdStaff": "Baca Saja", "admin": "Tidak Ada"},
		{"domain": "Komunikasi & Percakapan Pengaduan", "key": "complaint_communication", "operator": "Penuh", "sectionHead": "Baca Saja", "opdStaff": "Penuh (OPD Sendiri)", "admin": "Tidak Ada"},
		{"domain": "Permintaan Informasi Formal (RFI)", "key": "formal_rfi", "operator": "Penuh", "sectionHead": "Baca Saja", "opdStaff": "Ajukan & Tinjau (OPD Sendiri)", "admin": "Tidak Ada"},
		{"domain": "Pemantauan Antrean Operasional", "key": "operational_monitoring", "operator": "Penuh", "sectionHead": "Baca Saja", "opdStaff": "OPD Sendiri", "admin": "Tidak Ada"},
		{"domain": "Analitik Pengawasan & KPI/SLA/SLO", "key": "supervisory_analytics", "operator": "Target Pribadi", "sectionHead": "Penuh (Wilayah Pemda)", "opdStaff": "Target OPD Sendiri", "admin": "Ringkasan Terbaca"},
		{"domain": "Penugasan Ulang Operator Rutin", "key": "operator_reassignment", "operator": "Penuh", "sectionHead": "Penuh (Supervisi)", "opdStaff": "Tidak Ada", "admin": "Tidak Ada"},
		{"domain": "Administrasi Akun & Provisi Staf", "key": "staff_administration", "operator": "Tidak Ada", "sectionHead": "Tidak Ada", "opdStaff": "Tidak Ada", "admin": "Penuh (Non-Admin Portal)"},
		{"domain": "Konfigurasi Pemerintah Daerah & OPD", "key": "organizational_configuration", "operator": "Baca Referensi", "sectionHead": "Baca Referensi", "opdStaff": "Baca Referensi", "admin": "Penuh"},
		{"domain": "Konfigurasi Kategori & Routing OPD", "key": "category_routing_configuration", "operator": "Baca Katalog", "sectionHead": "Baca Katalog", "opdStaff": "Baca Katalog", "admin": "Penuh"},
		{"domain": "Konfigurasi Kebijakan SLA & Kalender Kerja", "key": "sla_configuration", "operator": "Baca Kebijakan", "sectionHead": "Baca Kebijakan", "opdStaff": "Baca Kebijakan", "admin": "Penuh"},
		{"domain": "Akses Log Audit Administratif", "key": "administrative_audit_access", "operator": "Tidak Ada", "sectionHead": "Tidak Ada", "opdStaff": "Tidak Ada", "admin": "Baca Saja (Append-Only)"},
		{"domain": "Pemantauan Kesehatan Integrasi Sistem", "key": "system_integration_monitoring", "operator": "Tidak Ada", "sectionHead": "Tidak Ada", "opdStaff": "Tidak Ada", "admin": "Baca Saja"},
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"roles":            roles,
		"permissionMatrix": permissionMatrix,
		"enforcementModel": map[string]string{
			"identityAndRoles":      "Keycloak (sigmata-internal realm)",
			"applicationAuthz":      "Go backend middleware & resource-level guards",
			"runtimeMatrixEditable": "false",
		},
	})
}

// ============================================================================
// ADM-04: Municipality Management
// ============================================================================

type municipalityDependencies struct {
	ActiveStaffCount          int  `json:"activeStaffCount"`
	TotalStaffCount           int  `json:"totalStaffCount"`
	ActiveOpdCount            int  `json:"activeOpdCount"`
	ActiveComplaintCount      int  `json:"activeComplaintCount"`
	ActiveRoutingMappingCount int  `json:"activeRoutingMappingCount"`
	ActiveSlaPolicyCount      int  `json:"activeSlaPolicyCount"`
	SafeToDeactivate          bool `json:"safeToDeactivate"`
}

func (w *workflow) loadMunicipalityDependencies(ctx context.Context, code, munUUID string) municipalityDependencies {
	var dep municipalityDependencies
	_ = w.db.QueryRow(ctx, `
		SELECT
			(SELECT COUNT(*)::int FROM government_operator_profiles WHERE municipality_code = $1 AND account_status = 'active'),
			(SELECT COUNT(*)::int FROM government_operator_profiles WHERE municipality_code = $1),
			(SELECT COUNT(*)::int FROM laksaAgencies WHERE municipality_code = $1 AND enabled = true),
			(SELECT COUNT(*)::int FROM laksaComplaints WHERE municipalityId = $2::uuid AND workflow_stage NOT IN ('resolved', 'closed', 'rejected')),
			(SELECT COUNT(*)::int FROM category_opd_routing_mappings WHERE municipality_code = $1 AND enabled = true),
			(SELECT COUNT(*)::int FROM sla_policies p JOIN sla_policy_versions pv ON pv.policy_id = p.id WHERE p.municipality_id = $2::uuid AND pv.is_active = true)`,
		code, munUUID,
	).Scan(&dep.ActiveStaffCount, &dep.TotalStaffCount, &dep.ActiveOpdCount, &dep.ActiveComplaintCount, &dep.ActiveRoutingMappingCount, &dep.ActiveSlaPolicyCount)
	dep.SafeToDeactivate = dep.ActiveStaffCount == 0 && dep.ActiveOpdCount == 0 && dep.ActiveComplaintCount == 0 && dep.ActiveRoutingMappingCount == 0 && dep.ActiveSlaPolicyCount == 0
	return dep
}

func (w *workflow) adminListMunicipalitiesHandler(rw http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	statusFilter := strings.TrimSpace(r.URL.Query().Get("status"))
	conds := []string{"1=1"}
	args := []any{}
	addArg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}
	if q != "" {
		p := addArg("%" + q + "%")
		conds = append(conds, "(m.code ILIKE "+p+" OR m.name ILIKE "+p+" OR m.province ILIKE "+p+")")
	}
	if statusFilter == "active" {
		conds = append(conds, "m.is_active = true")
	} else if statusFilter == "inactive" {
		conds = append(conds, "m.is_active = false")
	}

	rows, err := w.db.Query(r.Context(), `
		SELECT
			m.code, m.municipality_id::text, m.name, m.province, m.description, m.timezone,
			m.default_calendar_id::text, COALESCE(c.name, ''), m.boundary_reference,
			m.contact_email, m.contact_phone, m.is_active, m.created_at, m.updated_at,
			(SELECT COUNT(*)::int FROM laksaAgencies a WHERE a.municipality_code = m.code),
			(SELECT COUNT(*)::int FROM government_operator_profiles gp WHERE gp.municipality_code = m.code),
			COALESCE((
				SELECT p.code FROM sla_policies p
				JOIN sla_policy_versions pv ON pv.policy_id = p.id
				WHERE p.municipality_id = m.municipality_id AND pv.is_active = true AND pv.status = 'active'
				ORDER BY pv.version_number DESC LIMIT 1
			), '')
		FROM municipalities m
		LEFT JOIN sla_calendars c ON c.id = m.default_calendar_id
		WHERE `+strings.Join(conds, " AND ")+`
		ORDER BY m.name ASC`, args...)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	items := []map[string]any{}
	for rows.Next() {
		var code, munID, name, province, desc, tz, calName, slaCode string
		var defCalID, boundary, cEmail, cPhone *string
		var isActive bool
		var createdAt, updatedAt time.Time
		var opdCnt, staffCnt int
		if rows.Scan(&code, &munID, &name, &province, &desc, &tz, &defCalID, &calName, &boundary, &cEmail, &cPhone, &isActive, &createdAt, &updatedAt, &opdCnt, &staffCnt, &slaCode) != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		complete := munID != "" && tz != "" && calName != "" && slaCode != "" && opdCnt > 0
		items = append(items, map[string]any{
			"code":               code,
			"municipalityId":     munID,
			"name":               name,
			"province":           province,
			"description":        desc,
			"timezone":           tz,
			"defaultCalendarId":  defCalID,
			"defaultCalendar":    calName,
			"boundaryReference":  boundary,
			"contactEmail":       cEmail,
			"contactPhone":       cPhone,
			"isActive":           isActive,
			"registeredOpds":     opdCnt,
			"assignedStaff":      staffCnt,
			"activeSlaPolicy":    slaCode,
			"configComplete":     complete,
			"createdAt":          createdAt,
			"updatedAt":          updatedAt,
		})
	}
	writeJSON(rw, http.StatusOK, map[string]any{"items": items, "total": len(items)})
}

func (w *workflow) adminGetMunicipalityDetailHandler(rw http.ResponseWriter, r *http.Request) {
	code := strings.TrimSpace(r.PathValue("code"))
	var munID, name, province, desc, tz, calName string
	var defCalID, boundary, cEmail, cPhone *string
	var isActive bool
	var createdAt, updatedAt time.Time
	err := w.db.QueryRow(r.Context(), `
		SELECT m.municipality_id::text, m.name, m.province, m.description, m.timezone,
		       m.default_calendar_id::text, COALESCE(c.name, ''), m.boundary_reference,
		       m.contact_email, m.contact_phone, m.is_active, m.created_at, m.updated_at
		FROM municipalities m
		LEFT JOIN sla_calendars c ON c.id = m.default_calendar_id
		WHERE m.code = $1`, code,
	).Scan(&munID, &name, &province, &desc, &tz, &defCalID, &calName, &boundary, &cEmail, &cPhone, &isActive, &createdAt, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	opds := []map[string]any{}
	if oRows, oErr := w.db.Query(r.Context(), `SELECT id::text, COALESCE(code,''), label, org_type, enabled FROM laksaAgencies WHERE municipality_code = $1 ORDER BY label ASC`, code); oErr == nil {
		defer oRows.Close()
		for oRows.Next() {
			var id, oc, lbl, ot string
			var en bool
			if oRows.Scan(&id, &oc, &lbl, &ot, &en) == nil {
				opds = append(opds, map[string]any{"id": id, "code": oc, "label": lbl, "orgType": ot, "enabled": en})
			}
		}
	}

	staffByRole := map[string]int{"operator": 0, "sectionHead": 0, "opdStaff": 0, "admin": 0}
	if sRows, sErr := w.db.Query(r.Context(), `SELECT staff_role, COUNT(*)::int FROM government_operator_profiles WHERE municipality_code = $1 GROUP BY staff_role`, code); sErr == nil {
		defer sRows.Close()
		for sRows.Next() {
			var sr string
			var cnt int
			if sRows.Scan(&sr, &cnt) == nil {
				staffByRole[sr] = cnt
			}
		}
	}

	var activePolicy map[string]any
	var pCode, pTitle, pNum, pvID string
	var pVer int
	if w.db.QueryRow(r.Context(), `
		SELECT p.code, p.regulation_title, p.regulation_number, pv.id::text, pv.version_number
		FROM sla_policies p
		JOIN sla_policy_versions pv ON pv.policy_id = p.id
		WHERE p.municipality_id = $1::uuid AND pv.is_active = true
		ORDER BY pv.version_number DESC LIMIT 1`, munID).Scan(&pCode, &pTitle, &pNum, &pvID, &pVer) == nil {
		activePolicy = map[string]any{"policyCode": pCode, "regulationTitle": pTitle, "regulationNumber": pNum, "policyVersionId": pvID, "versionNumber": pVer}
	}

	var catCount, mappingCount int
	_ = w.db.QueryRow(r.Context(), `SELECT COUNT(*)::int FROM laksaCategories WHERE municipality_code = $1 AND enabled = true`, code).Scan(&catCount)
	_ = w.db.QueryRow(r.Context(), `SELECT COUNT(*)::int FROM category_opd_routing_mappings WHERE municipality_code = $1 AND enabled = true`, code).Scan(&mappingCount)

	deps := w.loadMunicipalityDependencies(r.Context(), code, munID)

	issues := []string{}
	if activePolicy == nil {
		issues = append(issues, "Belum ada kebijakan SLA aktif.")
	}
	if defCalID == nil {
		issues = append(issues, "Belum ada kalender kerja default.")
	}
	if len(opds) == 0 {
		issues = append(issues, "Belum ada OPD terdaftar.")
	}

	auditHistory := []map[string]any{}
	if aRows, aErr := w.db.Query(r.Context(), `
		SELECT id::text, actor_name, action, result, reason, created_at
		FROM administrative_audit_logs
		WHERE resource_type = 'municipality' AND resource_id = $1
		ORDER BY created_at DESC LIMIT 20`, code); aErr == nil {
		defer aRows.Close()
		for aRows.Next() {
			var id, actorName, action, result, reason string
			var ct time.Time
			if aRows.Scan(&id, &actorName, &action, &result, &reason, &ct) == nil {
				auditHistory = append(auditHistory, map[string]any{"id": id, "actorName": actorName, "action": action, "result": result, "reason": reason, "createdAt": ct})
			}
		}
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"municipality": map[string]any{
			"code":              code,
			"municipalityId":    munID,
			"name":              name,
			"province":          province,
			"description":       desc,
			"timezone":          tz,
			"defaultCalendarId": defCalID,
			"defaultCalendar":   calName,
			"boundaryReference": boundary,
			"contactEmail":      cEmail,
			"contactPhone":      cPhone,
			"isActive":          isActive,
			"createdAt":         createdAt,
			"updatedAt":         updatedAt,
		},
		"opds":                 opds,
		"staffDistribution":    staffByRole,
		"activeCategoryCount":  catCount,
		"activeMappingCount":   mappingCount,
		"activeSlaPolicy":      activePolicy,
		"dependencies":         deps,
		"configurationIssues":  issues,
		"auditHistory":         auditHistory,
	})
}

func (w *workflow) adminCreateMunicipalityHandler(rw http.ResponseWriter, r *http.Request) {
	var in struct {
		Code              string  `json:"code"`
		Name              string  `json:"name"`
		Province          string  `json:"province"`
		Description       string  `json:"description"`
		Timezone          *string `json:"timezone"`
		DefaultCalendarID *string `json:"defaultCalendarId"`
		BoundaryReference *string `json:"boundaryReference"`
		ContactEmail      *string `json:"contactEmail"`
		ContactPhone      *string `json:"contactPhone"`
		IsActive          *bool   `json:"isActive"`
	}
	if err := decodeStrictJSON(rw, r, 8192, &in); err != nil {
		http.Error(rw, "invalid municipality payload", http.StatusBadRequest)
		return
	}
	in.Code = strings.TrimSpace(in.Code)
	in.Name = strings.TrimSpace(in.Name)
	in.Province = strings.TrimSpace(in.Province)
	in.Description = strings.TrimSpace(in.Description)
	tz := "Asia/Jakarta"
	if in.Timezone != nil {
		tz = strings.TrimSpace(*in.Timezone)
	}
	if in.Code == "" || len(in.Code) > 32 || in.Name == "" || len([]rune(in.Name)) > 200 {
		http.Error(rw, "code and name are required", http.StatusBadRequest)
		return
	}
	if _, err := validateIANATimezone(tz); err != nil {
		http.Error(rw, "invalid IANA timezone", http.StatusBadRequest)
		return
	}
	var err error
	if in.DefaultCalendarID, err = normalizeOptionalString(in.DefaultCalendarID, 64); err != nil {
		http.Error(rw, err.Error(), http.StatusBadRequest)
		return
	}
	if in.DefaultCalendarID != nil {
		if _, err := uuid.Parse(*in.DefaultCalendarID); err != nil {
			http.Error(rw, "invalid defaultCalendarId", http.StatusBadRequest)
			return
		}
	}
	in.BoundaryReference, _ = normalizeOptionalString(in.BoundaryReference, 300)
	in.ContactEmail, _ = normalizeOptionalString(in.ContactEmail, 200)
	if in.ContactEmail != nil {
		if _, err := mail.ParseAddress(*in.ContactEmail); err != nil {
			http.Error(rw, "invalid contactEmail", http.StatusBadRequest)
			return
		}
	}
	in.ContactPhone, _ = normalizeOptionalString(in.ContactPhone, 40)
	isActive := true
	if in.IsActive != nil {
		isActive = *in.IsActive
	}

	var munID string
	err = w.db.QueryRow(r.Context(), `
		INSERT INTO municipalities (
			code, name, province, description, timezone, default_calendar_id,
			boundary_reference, contact_email, contact_phone, is_active
		) VALUES ($1,$2,$3,$4,$5,$6::uuid,$7,$8,$9,$10)
		RETURNING municipality_id::text`,
		in.Code, in.Name, in.Province, in.Description, tz, in.DefaultCalendarID,
		in.BoundaryReference, in.ContactEmail, in.ContactPhone, isActive,
	).Scan(&munID)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			http.Error(rw, "municipality code already exists", http.StatusConflict)
			return
		}
		http.Error(rw, "failed to create municipality", http.StatusBadRequest)
		return
	}

	state := map[string]any{"code": in.Code, "name": in.Name, "province": in.Province, "timezone": tz, "isActive": isActive}
	w.recordAdminAudit(r.Context(), r, currentActor(r), "municipality_created", "municipality", in.Code, in.Code, "success", "", nil, state)
	writeJSON(rw, http.StatusCreated, map[string]any{"code": in.Code, "municipalityId": munID, "name": in.Name, "timezone": tz, "isActive": isActive})
}

func (w *workflow) adminUpdateMunicipalityHandler(rw http.ResponseWriter, r *http.Request) {
	code := strings.TrimSpace(r.PathValue("code"))
	var curName, curProv, curDesc, curTZ string
	var curCal, curBoundary, curEmail, curPhone *string
	var curActive bool
	err := w.db.QueryRow(r.Context(), `
		SELECT name, province, description, timezone, default_calendar_id::text, boundary_reference, contact_email, contact_phone, is_active
		FROM municipalities WHERE code = $1`, code,
	).Scan(&curName, &curProv, &curDesc, &curTZ, &curCal, &curBoundary, &curEmail, &curPhone, &curActive)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	var in struct {
		Name              string  `json:"name"`
		Province          string  `json:"province"`
		Description       *string `json:"description"`
		Timezone          *string `json:"timezone"`
		DefaultCalendarID *string `json:"defaultCalendarId"`
		BoundaryReference *string `json:"boundaryReference"`
		ContactEmail      *string `json:"contactEmail"`
		ContactPhone      *string `json:"contactPhone"`
		IsActive          *bool   `json:"isActive"`
		Reason            string  `json:"reason"`
	}
	if err := decodeStrictJSON(rw, r, 8192, &in); err != nil {
		http.Error(rw, "invalid municipality payload", http.StatusBadRequest)
		return
	}
	newName := strings.TrimSpace(in.Name)
	if newName == "" {
		newName = curName
	}
	newProv := strings.TrimSpace(in.Province)
	if newProv == "" {
		newProv = curProv
	}
	newDesc := curDesc
	if in.Description != nil {
		newDesc = strings.TrimSpace(*in.Description)
	}
	newTZ := curTZ
	if in.Timezone != nil {
		newTZ = strings.TrimSpace(*in.Timezone)
	}
	if _, err := validateIANATimezone(newTZ); err != nil {
		http.Error(rw, "invalid IANA timezone", http.StatusBadRequest)
		return
	}
	newCal := curCal
	if in.DefaultCalendarID != nil {
		c, _ := normalizeOptionalString(in.DefaultCalendarID, 64)
		if c != nil {
			if _, err := uuid.Parse(*c); err != nil {
				http.Error(rw, "invalid defaultCalendarId", http.StatusBadRequest)
				return
			}
		}
		newCal = c
	}
	newBoundary := curBoundary
	if in.BoundaryReference != nil {
		newBoundary, _ = normalizeOptionalString(in.BoundaryReference, 300)
	}
	newEmail := curEmail
	if in.ContactEmail != nil {
		newEmail, _ = normalizeOptionalString(in.ContactEmail, 200)
		if newEmail != nil {
			if _, err := mail.ParseAddress(*newEmail); err != nil {
				http.Error(rw, "invalid contactEmail", http.StatusBadRequest)
				return
			}
		}
	}
	newPhone := curPhone
	if in.ContactPhone != nil {
		newPhone, _ = normalizeOptionalString(in.ContactPhone, 40)
	}
	newActive := curActive
	if in.IsActive != nil {
		newActive = *in.IsActive
	}
	if curActive && !newActive {
		munUUID, _ := w.lookupMunicipalityID(r.Context(), code)
		deps := w.loadMunicipalityDependencies(r.Context(), code, munUUID)
		if !deps.SafeToDeactivate {
			writeJSON(rw, http.StatusConflict, map[string]any{
				"error":        "Pemerintah daerah masih memiliki dependensi aktif dan tidak dapat dinonaktifkan sebelum dialihkan.",
				"dependencies": deps,
			})
			return
		}
	}

	_, err = w.db.Exec(r.Context(), `
		UPDATE municipalities
		SET name=$2, province=$3, description=$4, timezone=$5, default_calendar_id=$6::uuid,
		    boundary_reference=$7, contact_email=$8, contact_phone=$9, is_active=$10, updated_at=now()
		WHERE code=$1`,
		code, newName, newProv, newDesc, newTZ, newCal, newBoundary, newEmail, newPhone, newActive,
	)
	if err != nil {
		http.Error(rw, "failed to update municipality", http.StatusBadRequest)
		return
	}
	prev := map[string]any{"name": curName, "province": curProv, "timezone": curTZ, "isActive": curActive}
	next := map[string]any{"name": newName, "province": newProv, "timezone": newTZ, "isActive": newActive}
	w.recordAdminAudit(r.Context(), r, currentActor(r), "municipality_updated", "municipality", code, code, "success", in.Reason, prev, next)
	writeJSON(rw, http.StatusOK, map[string]any{"code": code, "name": newName, "province": newProv, "timezone": newTZ, "isActive": newActive})
}

func (w *workflow) adminMunicipalityDependenciesHandler(rw http.ResponseWriter, r *http.Request) {
	code := strings.TrimSpace(r.PathValue("code"))
	munUUID, ok := w.lookupMunicipalityID(r.Context(), code)
	if !ok {
		http.NotFound(rw, r)
		return
	}
	writeJSON(rw, http.StatusOK, w.loadMunicipalityDependencies(r.Context(), code, munUUID))
}

func (w *workflow) adminDeactivateMunicipalityHandler(rw http.ResponseWriter, r *http.Request) {
	code := strings.TrimSpace(r.PathValue("code"))
	munUUID, ok := w.lookupMunicipalityID(r.Context(), code)
	if !ok {
		http.NotFound(rw, r)
		return
	}
	var in struct {
		Reason string `json:"reason"`
	}
	_ = decodeStrictJSON(rw, r, 4096, &in)
	deps := w.loadMunicipalityDependencies(r.Context(), code, munUUID)
	if !deps.SafeToDeactivate {
		w.recordAdminAudit(r.Context(), r, currentActor(r), "municipality_deactivation_blocked", "municipality", code, code, "failure", "Masih terdapat dependensi aktif", nil, nil)
		writeJSON(rw, http.StatusConflict, map[string]any{
			"error":        "Penonaktifan ditolak karena pemerintah daerah masih memiliki staf aktif, OPD aktif, pengaduan aktif, pemetaan routing aktif, atau kebijakan SLA aktif.",
			"dependencies": deps,
		})
		return
	}
	_, err := w.db.Exec(r.Context(), `UPDATE municipalities SET is_active = false, updated_at = now() WHERE code = $1`, code)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	w.recordAdminAudit(r.Context(), r, currentActor(r), "municipality_deactivated", "municipality", code, code, "success", in.Reason, map[string]any{"isActive": true}, map[string]any{"isActive": false})
	writeJSON(rw, http.StatusOK, map[string]any{"code": code, "isActive": false})
}

// ============================================================================
// ADM-05: OPD & Organizational Management (laksaAgencies + government_departments)
// ============================================================================

type organizationDependencies struct {
	ActiveStaffCount           int  `json:"activeStaffCount"`
	ActiveComplaintAssignments int  `json:"activeComplaintAssignments"`
	ActiveRoutingMappings      int  `json:"activeRoutingMappings"`
	ChildOrganizationCount     int  `json:"childOrganizationCount"`
	ActiveDepartmentCount      int  `json:"activeDepartmentCount"`
	SafeToDeactivate           bool `json:"safeToDeactivate"`
}

func (w *workflow) loadOrganizationDependencies(ctx context.Context, agencyID string) organizationDependencies {
	var d organizationDependencies
	_ = w.db.QueryRow(ctx, `
		SELECT
			(SELECT COUNT(*)::int FROM government_operator_profiles WHERE agency_id = $1::uuid AND account_status = 'active'),
			(SELECT COUNT(*)::int FROM laksaComplaints WHERE agencyId = $1::uuid AND workflow_stage NOT IN ('resolved','closed','rejected')),
			(SELECT COUNT(*)::int FROM category_opd_routing_mappings WHERE agency_id = $1::uuid AND enabled = true),
			(SELECT COUNT(*)::int FROM laksaAgencies WHERE parent_agency_id = $1::uuid AND enabled = true),
			(SELECT COUNT(*)::int FROM government_departments WHERE agency_id = $1::uuid AND enabled = true)`,
		agencyID,
	).Scan(&d.ActiveStaffCount, &d.ActiveComplaintAssignments, &d.ActiveRoutingMappings, &d.ChildOrganizationCount, &d.ActiveDepartmentCount)
	d.SafeToDeactivate = d.ActiveStaffCount == 0 && d.ActiveComplaintAssignments == 0 && d.ActiveRoutingMappings == 0 && d.ChildOrganizationCount == 0
	return d
}

func (w *workflow) adminListOrganizationsHandler(rw http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	page := 1
	if p, err := fmt.Sscanf(q.Get("page"), "%d", &page); err != nil || p != 1 || page < 1 {
		page = 1
	}
	pageSize := 25
	if ps, err := fmt.Sscanf(q.Get("pageSize"), "%d", &pageSize); err != nil || ps != 1 || pageSize < 1 || pageSize > 200 {
		pageSize = 25
	}

	conds := []string{"1=1"}
	args := []any{}
	addArg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}
	if search := strings.TrimSpace(q.Get("q")); search != "" {
		p := addArg("%" + search + "%")
		conds = append(conds, "(a.label ILIKE "+p+" OR COALESCE(a.code,'') ILIKE "+p+" OR COALESCE(a.abbreviation,'') ILIKE "+p+")")
	}
	if mun := strings.TrimSpace(q.Get("municipality")); mun != "" {
		conds = append(conds, "a.municipality_code = "+addArg(mun))
	}
	if st := strings.TrimSpace(q.Get("status")); st == "active" {
		conds = append(conds, "a.enabled = true")
	} else if st == "inactive" {
		conds = append(conds, "a.enabled = false")
	}
	if ot := strings.TrimSpace(q.Get("orgType")); ot != "" {
		conds = append(conds, "a.org_type = "+addArg(ot))
	}
	whereClause := strings.Join(conds, " AND ")

	var total int
	if err := w.db.QueryRow(r.Context(), "SELECT COUNT(*)::int FROM laksaAgencies a WHERE "+whereClause, args...).Scan(&total); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	orderExpr := "a.label ASC"
	if q.Get("sortBy") == "updatedAt" {
		orderExpr = "a.updated_at DESC, a.label ASC"
	} else if q.Get("sortBy") == "code" {
		orderExpr = "COALESCE(a.code, a.label) ASC"
	}

	limitPH := addArg(pageSize)
	offsetPH := addArg((page - 1) * pageSize)
	rows, err := w.db.Query(r.Context(), `
		SELECT
			a.id::text, COALESCE(a.code,''), a.label, COALESCE(a.abbreviation,''), a.org_type,
			a.parent_agency_id::text, COALESCE(pa.label,''), a.municipality_code, COALESCE(m.name,'Kota Tangerang'),
			a.description, a.contact_email, a.contact_phone, a.enabled, a.is_model_supported, a.updated_at,
			(SELECT COUNT(*)::int FROM government_operator_profiles gp WHERE gp.agency_id = a.id),
			(SELECT COUNT(*)::int FROM government_operator_profiles gp WHERE gp.agency_id = a.id AND gp.account_status = 'active' AND gp.staff_role = 'opdStaff'),
			(SELECT COUNT(DISTINCT rm.category_label)::int FROM category_opd_routing_mappings rm WHERE rm.agency_id = a.id AND rm.enabled = true)
		FROM laksaAgencies a
		LEFT JOIN laksaAgencies pa ON pa.id = a.parent_agency_id
		LEFT JOIN municipalities m ON m.code = a.municipality_code
		WHERE `+whereClause+`
		ORDER BY `+orderExpr+`
		LIMIT `+limitPH+` OFFSET `+offsetPH, args...)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	items := []map[string]any{}
	for rows.Next() {
		var id, code, label, abbr, orgType, parentLabel, munCode, munName, desc string
		var parentID, cEmail, cPhone *string
		var enabled, isModelSupported bool
		var updatedAt time.Time
		var assignedStaff, eligibleStaff, mappedCats int
		if rows.Scan(&id, &code, &label, &abbr, &orgType, &parentID, &parentLabel, &munCode, &munName,
			&desc, &cEmail, &cPhone, &enabled, &isModelSupported, &updatedAt,
			&assignedStaff, &eligibleStaff, &mappedCats) != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		items = append(items, map[string]any{
			"id":                       id,
			"code":                     code,
			"label":                    label,
			"abbreviation":             abbr,
			"orgType":                  orgType,
			"parentAgencyId":           parentID,
			"parentAgencyLabel":        parentLabel,
			"municipalityCode":         munCode,
			"municipalityName":         munName,
			"description":              desc,
			"contactEmail":             cEmail,
			"contactPhone":             cPhone,
			"enabled":                  enabled,
			"isModelSupported":         isModelSupported,
			"assignedStaffCount":       assignedStaff,
			"eligibleActiveStaffCount": eligibleStaff,
			"mappedCategoryCount":      mappedCats,
			"updatedAt":                updatedAt,
		})
	}
	writeJSON(rw, http.StatusOK, map[string]any{
		"items":    items,
		"total":    total,
		"page":     page,
		"pageSize": pageSize,
	})
}

func (w *workflow) adminGetOrganizationDetailHandler(rw http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	if _, err := uuid.Parse(id); err != nil {
		http.NotFound(rw, r)
		return
	}
	var code, label, abbr, orgType, parentLabel, munCode, munName, desc string
	var parentID, cEmail, cPhone *string
	var enabled, isModelSupported bool
	var updatedAt time.Time
	err := w.db.QueryRow(r.Context(), `
		SELECT COALESCE(a.code,''), a.label, COALESCE(a.abbreviation,''), a.org_type,
		       a.parent_agency_id::text, COALESCE(pa.label,''), a.municipality_code, COALESCE(m.name,'Kota Tangerang'),
		       a.description, a.contact_email, a.contact_phone, a.enabled, a.is_model_supported, a.updated_at
		FROM laksaAgencies a
		LEFT JOIN laksaAgencies pa ON pa.id = a.parent_agency_id
		LEFT JOIN municipalities m ON m.code = a.municipality_code
		WHERE a.id = $1::uuid`, id,
	).Scan(&code, &label, &abbr, &orgType, &parentID, &parentLabel, &munCode, &munName, &desc, &cEmail, &cPhone, &enabled, &isModelSupported, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	depts := []map[string]any{}
	if dRows, dErr := w.db.Query(r.Context(), `SELECT id::text, code, name, enabled FROM government_departments WHERE agency_id = $1::uuid ORDER BY name ASC`, id); dErr == nil {
		defer dRows.Close()
		for dRows.Next() {
			var did, dc, dn string
			var de bool
			if dRows.Scan(&did, &dc, &dn, &de) == nil {
				depts = append(depts, map[string]any{"id": did, "code": dc, "name": dn, "enabled": de})
			}
		}
	}

	staff := []map[string]any{}
	if sRows, sErr := w.db.Query(r.Context(), `
		SELECT gp.identity_subject, gp.full_name, gp.email, gp.employee_number, gp.staff_role, gp.account_status, COALESCE(gd.name,'')
		FROM government_operator_profiles gp
		LEFT JOIN government_departments gd ON gd.id = gp.department_id
		WHERE gp.agency_id = $1::uuid
		ORDER BY gp.full_name ASC`, id); sErr == nil {
		defer sRows.Close()
		for sRows.Next() {
			var sub, fn, em, sr, st, dn string
			var emp *string
			if sRows.Scan(&sub, &fn, &em, &emp, &sr, &st, &dn) == nil {
				staff = append(staff, map[string]any{"subject": sub, "fullName": fn, "email": em, "employeeNumber": emp, "staffRole": sr, "accountStatus": st, "departmentName": dn})
			}
		}
	}

	mappings := []map[string]any{}
	if mRows, mErr := w.db.Query(r.Context(), `
		SELECT rm.id::text, rm.category_label, rm.municipality_code, rm.priority, rm.enabled, c.enabled
		FROM category_opd_routing_mappings rm
		JOIN laksaCategories c ON c.label = rm.category_label
		WHERE rm.agency_id = $1::uuid
		ORDER BY rm.priority ASC, rm.category_label ASC`, id); mErr == nil {
		defer mRows.Close()
		for mRows.Next() {
			var mid, catLabel, mMun string
			var prio int
			var en, catEn bool
			if mRows.Scan(&mid, &catLabel, &mMun, &prio, &en, &catEn) == nil {
				mappings = append(mappings, map[string]any{"id": mid, "categoryLabel": catLabel, "municipalityCode": mMun, "priority": prio, "enabled": en, "categoryEnabled": catEn})
			}
		}
	}

	auditHistory := []map[string]any{}
	if aRows, aErr := w.db.Query(r.Context(), `
		SELECT id::text, actor_name, action, result, reason, created_at
		FROM administrative_audit_logs
		WHERE resource_type IN ('organization', 'agency') AND resource_id = $1
		ORDER BY created_at DESC LIMIT 20`, id); aErr == nil {
		defer aRows.Close()
		for aRows.Next() {
			var aid, actorName, action, result, reason string
			var ct time.Time
			if aRows.Scan(&aid, &actorName, &action, &result, &reason, &ct) == nil {
				auditHistory = append(auditHistory, map[string]any{"id": aid, "actorName": actorName, "action": action, "result": result, "reason": reason, "createdAt": ct})
			}
		}
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"organization": map[string]any{
			"id":                id,
			"code":              code,
			"label":             label,
			"abbreviation":      abbr,
			"orgType":           orgType,
			"parentAgencyId":    parentID,
			"parentAgencyLabel": parentLabel,
			"municipalityCode":  munCode,
			"municipalityName":  munName,
			"description":       desc,
			"contactEmail":      cEmail,
			"contactPhone":      cPhone,
			"enabled":           enabled,
			"isModelSupported":  isModelSupported,
			"updatedAt":         updatedAt,
		},
		"departments":  depts,
		"staff":        staff,
		"mappings":     mappings,
		"dependencies": w.loadOrganizationDependencies(r.Context(), id),
		"auditHistory": auditHistory,
	})
}

func (w *workflow) adminCreateOrganizationHandler(rw http.ResponseWriter, r *http.Request) {
	var in struct {
		Code             string  `json:"code"`
		Label            string  `json:"label"`
		Abbreviation     string  `json:"abbreviation"`
		OrgType          string  `json:"orgType"`
		ParentAgencyID   *string `json:"parentAgencyId"`
		MunicipalityCode string  `json:"municipalityCode"`
		Description      string  `json:"description"`
		ContactEmail     *string `json:"contactEmail"`
		ContactPhone     *string `json:"contactPhone"`
		Enabled          *bool   `json:"enabled"`
	}
	if err := decodeStrictJSON(rw, r, 8192, &in); err != nil {
		http.Error(rw, "invalid organization payload", http.StatusBadRequest)
		return
	}
	in.Label = strings.TrimSpace(in.Label)
	in.Code = strings.TrimSpace(in.Code)
	in.Abbreviation = strings.TrimSpace(in.Abbreviation)
	in.OrgType = strings.TrimSpace(in.OrgType)
	if in.OrgType == "" {
		in.OrgType = "opd"
	}
	in.MunicipalityCode = strings.TrimSpace(in.MunicipalityCode)
	if in.MunicipalityCode == "" {
		in.MunicipalityCode = "36.71"
	}
	if in.Label == "" || len([]rune(in.Label)) > 300 {
		http.Error(rw, "label is required (max 300 chars)", http.StatusBadRequest)
		return
	}
	if _, ok := w.lookupMunicipalityID(r.Context(), in.MunicipalityCode); !ok {
		http.Error(rw, "unknown municipalityCode", http.StatusBadRequest)
		return
	}
	parentID, _ := normalizeOptionalString(in.ParentAgencyID, 64)
	if parentID != nil {
		if _, err := uuid.Parse(*parentID); err != nil {
			http.Error(rw, "invalid parentAgencyId", http.StatusBadRequest)
			return
		}
	}
	cEmail, _ := normalizeOptionalString(in.ContactEmail, 200)
	if cEmail != nil {
		if _, err := mail.ParseAddress(*cEmail); err != nil {
			http.Error(rw, "invalid contactEmail", http.StatusBadRequest)
			return
		}
	}
	cPhone, _ := normalizeOptionalString(in.ContactPhone, 40)
	enabled := true
	if in.Enabled != nil {
		enabled = *in.Enabled
	}

	var id string
	err := w.db.QueryRow(r.Context(), `
		INSERT INTO laksaAgencies (
			code, label, abbreviation, org_type, parent_agency_id, municipality_code,
			description, contact_email, contact_phone, enabled, is_model_supported
		) VALUES (NULLIF($1,''), $2, NULLIF($3,''), $4, $5::uuid, $6, $7, $8, $9, $10, false)
		RETURNING id::text`,
		in.Code, in.Label, in.Abbreviation, in.OrgType, parentID, in.MunicipalityCode,
		strings.TrimSpace(in.Description), cEmail, cPhone, enabled,
	).Scan(&id)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			http.Error(rw, "organization label or code already exists", http.StatusConflict)
			return
		}
		http.Error(rw, "failed to create organization", http.StatusBadRequest)
		return
	}

	next := map[string]any{"id": id, "code": in.Code, "label": in.Label, "municipalityCode": in.MunicipalityCode, "orgType": in.OrgType, "enabled": enabled}
	w.recordAdminAudit(r.Context(), r, currentActor(r), "organization_created", "organization", id, in.MunicipalityCode, "success", "", nil, next)
	writeJSON(rw, http.StatusCreated, next)
}

func (w *workflow) adminUpdateOrganizationHandler(rw http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	if _, err := uuid.Parse(id); err != nil {
		http.NotFound(rw, r)
		return
	}
	var curCode, curLabel, curAbbr, curType, curMun, curDesc string
	var curParent, curEmail, curPhone *string
	var curEnabled bool
	err := w.db.QueryRow(r.Context(), `
		SELECT COALESCE(code,''), label, COALESCE(abbreviation,''), org_type, parent_agency_id::text,
		       municipality_code, description, contact_email, contact_phone, enabled
		FROM laksaAgencies WHERE id = $1::uuid`, id,
	).Scan(&curCode, &curLabel, &curAbbr, &curType, &curParent, &curMun, &curDesc, &curEmail, &curPhone, &curEnabled)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	var in struct {
		Code             *string `json:"code"`
		Label            string  `json:"label"`
		Abbreviation     *string `json:"abbreviation"`
		OrgType          string  `json:"orgType"`
		ParentAgencyID   *string `json:"parentAgencyId"`
		MunicipalityCode string  `json:"municipalityCode"`
		Description      *string `json:"description"`
		ContactEmail     *string `json:"contactEmail"`
		ContactPhone     *string `json:"contactPhone"`
		Enabled          *bool   `json:"enabled"`
		Reason           string  `json:"reason"`
	}
	if err := decodeStrictJSON(rw, r, 8192, &in); err != nil {
		http.Error(rw, "invalid organization payload", http.StatusBadRequest)
		return
	}
	newLabel := strings.TrimSpace(in.Label)
	if newLabel == "" {
		newLabel = curLabel
	}
	newCode := curCode
	if in.Code != nil {
		newCode = strings.TrimSpace(*in.Code)
	}
	newAbbr := curAbbr
	if in.Abbreviation != nil {
		newAbbr = strings.TrimSpace(*in.Abbreviation)
	}
	newType := strings.TrimSpace(in.OrgType)
	if newType == "" {
		newType = curType
	}
	newMun := strings.TrimSpace(in.MunicipalityCode)
	if newMun == "" {
		newMun = curMun
	}
	newParent := curParent
	if in.ParentAgencyID != nil {
		p, _ := normalizeOptionalString(in.ParentAgencyID, 64)
		if p != nil {
			if *p == id {
				http.Error(rw, "organization cannot be its own parent", http.StatusBadRequest)
				return
			}
			if _, err := uuid.Parse(*p); err != nil {
				http.Error(rw, "invalid parentAgencyId", http.StatusBadRequest)
				return
			}
		}
		newParent = p
	}
	newDesc := curDesc
	if in.Description != nil {
		newDesc = strings.TrimSpace(*in.Description)
	}
	newEmail := curEmail
	if in.ContactEmail != nil {
		newEmail, _ = normalizeOptionalString(in.ContactEmail, 200)
	}
	newPhone := curPhone
	if in.ContactPhone != nil {
		newPhone, _ = normalizeOptionalString(in.ContactPhone, 40)
	}
	newEnabled := curEnabled
	if in.Enabled != nil {
		newEnabled = *in.Enabled
	}
	if curEnabled && !newEnabled {
		deps := w.loadOrganizationDependencies(r.Context(), id)
		if !deps.SafeToDeactivate {
			writeJSON(rw, http.StatusConflict, map[string]any{
				"error":        "OPD masih memiliki staf aktif, penugasan laporan aktif, pemetaan kategori aktif, atau unit turunan aktif.",
				"dependencies": deps,
			})
			return
		}
	}

	_, err = w.db.Exec(r.Context(), `
		UPDATE laksaAgencies
		SET code=NULLIF($2,''), label=$3, abbreviation=NULLIF($4,''), org_type=$5, parent_agency_id=$6::uuid,
		    municipality_code=$7, description=$8, contact_email=$9, contact_phone=$10, enabled=$11, updated_at=now()
		WHERE id=$1::uuid`,
		id, newCode, newLabel, newAbbr, newType, newParent, newMun, newDesc, newEmail, newPhone, newEnabled,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			http.Error(rw, "organization label or code already exists", http.StatusConflict)
			return
		}
		http.Error(rw, "failed to update organization", http.StatusBadRequest)
		return
	}

	prev := map[string]any{"code": curCode, "label": curLabel, "orgType": curType, "municipalityCode": curMun, "enabled": curEnabled}
	next := map[string]any{"code": newCode, "label": newLabel, "orgType": newType, "municipalityCode": newMun, "enabled": newEnabled}
	w.recordAdminAudit(r.Context(), r, currentActor(r), "organization_updated", "organization", id, newMun, "success", in.Reason, prev, next)
	writeJSON(rw, http.StatusOK, map[string]any{"id": id, "code": newCode, "label": newLabel, "enabled": newEnabled})
}

func (w *workflow) adminOrganizationDependenciesHandler(rw http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	if _, err := uuid.Parse(id); err != nil {
		http.NotFound(rw, r)
		return
	}
	writeJSON(rw, http.StatusOK, w.loadOrganizationDependencies(r.Context(), id))
}

func (w *workflow) adminDeactivateOrganizationHandler(rw http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	if _, err := uuid.Parse(id); err != nil {
		http.NotFound(rw, r)
		return
	}
	var munCode string
	if err := w.db.QueryRow(r.Context(), `SELECT municipality_code FROM laksaAgencies WHERE id = $1::uuid`, id).Scan(&munCode); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			http.NotFound(rw, r)
			return
		}
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	var in struct {
		Reason string `json:"reason"`
	}
	_ = decodeStrictJSON(rw, r, 4096, &in)
	deps := w.loadOrganizationDependencies(r.Context(), id)
	if !deps.SafeToDeactivate {
		w.recordAdminAudit(r.Context(), r, currentActor(r), "organization_deactivation_blocked", "organization", id, munCode, "failure", "OPD masih memiliki dependensi aktif", nil, nil)
		writeJSON(rw, http.StatusConflict, map[string]any{
			"error":        "Penonaktifan ditolak karena OPD masih memiliki staf aktif, penugasan aktif, atau pemetaan kategori aktif.",
			"dependencies": deps,
		})
		return
	}
	_, err := w.db.Exec(r.Context(), `UPDATE laksaAgencies SET enabled = false, updated_at = now() WHERE id = $1::uuid`, id)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	w.recordAdminAudit(r.Context(), r, currentActor(r), "organization_deactivated", "organization", id, munCode, "success", in.Reason, map[string]any{"enabled": true}, map[string]any{"enabled": false})
	writeJSON(rw, http.StatusOK, map[string]any{"id": id, "enabled": false})
}

func (w *workflow) adminCreateDepartmentHandler(rw http.ResponseWriter, r *http.Request) {
	agencyID := strings.TrimSpace(r.PathValue("id"))
	if _, err := uuid.Parse(agencyID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var in struct {
		Code string `json:"code"`
		Name string `json:"name"`
	}
	if err := decodeStrictJSON(rw, r, 4096, &in); err != nil {
		http.Error(rw, "invalid department payload", http.StatusBadRequest)
		return
	}
	in.Code = strings.TrimSpace(in.Code)
	in.Name = strings.TrimSpace(in.Name)
	if in.Code == "" || in.Name == "" {
		http.Error(rw, "code and name are required", http.StatusBadRequest)
		return
	}
	var deptID string
	err := w.db.QueryRow(r.Context(), `
		INSERT INTO government_departments (agency_id, code, name, enabled)
		VALUES ($1::uuid, $2, $3, true)
		ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, enabled = true
		WHERE government_departments.agency_id = EXCLUDED.agency_id
		RETURNING id::text`, agencyID, in.Code, in.Name).Scan(&deptID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.Error(rw, "department code already belongs to another organization", http.StatusConflict)
		return
	}
	if err != nil {
		http.Error(rw, "failed to create department", http.StatusBadRequest)
		return
	}
	w.recordAdminAudit(r.Context(), r, currentActor(r), "department_upserted", "organization", agencyID, "", "success", "", nil, map[string]any{"departmentId": deptID, "code": in.Code, "name": in.Name})
	writeJSON(rw, http.StatusCreated, map[string]any{"id": deptID, "agencyId": agencyID, "code": in.Code, "name": in.Name, "enabled": true})
}

func (w *workflow) adminAssociateOrgStaffHandler(rw http.ResponseWriter, r *http.Request) {
	agencyID := strings.TrimSpace(r.PathValue("id"))
	if _, err := uuid.Parse(agencyID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var munCode string
	var agEnabled bool
	err := w.db.QueryRow(r.Context(), `SELECT municipality_code, enabled FROM laksaAgencies WHERE id = $1::uuid`, agencyID).Scan(&munCode, &agEnabled)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil || !agEnabled {
		http.Error(rw, "organization is unavailable or inactive", http.StatusConflict)
		return
	}
	var in struct {
		IdentitySubject string  `json:"identitySubject"`
		DepartmentID    *string `json:"departmentId"`
	}
	if err := decodeStrictJSON(rw, r, 4096, &in); err != nil {
		http.Error(rw, "invalid staff association payload", http.StatusBadRequest)
		return
	}
	sub := strings.TrimSpace(in.IdentitySubject)
	if _, err := uuid.Parse(sub); err != nil {
		http.Error(rw, "invalid identitySubject", http.StatusBadRequest)
		return
	}
	if !w.protectDemoStaff(rw, r, sub) {
		return
	}
	var staffRole string
	var prevAgency *string
	err = w.db.QueryRow(r.Context(), `SELECT staff_role, agency_id::text FROM government_operator_profiles WHERE identity_subject = $1`, sub).Scan(&staffRole, &prevAgency)
	if errors.Is(err, pgx.ErrNoRows) {
		http.Error(rw, "staff profile must exist before associating with organization", http.StatusConflict)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if staffRole != "opdStaff" && staffRole != "operator" {
		http.Error(rw, "hanya staf dengan peran Petugas OPD atau Operator yang dapat diasosiasikan langsung dengan OPD", http.StatusBadRequest)
		return
	}
	deptID, _ := normalizeOptionalString(in.DepartmentID, 64)
	_, err = w.db.Exec(r.Context(), `
		UPDATE government_operator_profiles
		SET agency_id = $2::uuid, department_id = $3::uuid, municipality_code = $4, updated_at = now()
		WHERE identity_subject = $1`, sub, agencyID, deptID, munCode)
	if err != nil {
		http.Error(rw, "failed to associate staff", http.StatusBadRequest)
		return
	}
	w.recordAdminAudit(r.Context(), r, currentActor(r), "organization_staff_associated", "organization", agencyID, munCode, "success", "", map[string]any{"identitySubject": sub, "agencyId": prevAgency}, map[string]any{"identitySubject": sub, "agencyId": agencyID, "departmentId": deptID})
	writeJSON(rw, http.StatusOK, map[string]any{"identitySubject": sub, "agencyId": agencyID, "departmentId": deptID})
}

// ============================================================================
// ADM-06: Category Taxonomy & Category-to-OPD Routing Configuration
// ============================================================================

func (w *workflow) adminListCategoriesHandler(rw http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	page := 1
	if _, err := fmt.Sscanf(q.Get("page"), "%d", &page); err != nil || page < 1 {
		page = 1
	}
	pageSize := 25
	if _, err := fmt.Sscanf(q.Get("pageSize"), "%d", &pageSize); err != nil || pageSize < 1 || pageSize > 200 {
		pageSize = 25
	}

	conds := []string{"1=1"}
	args := []any{}
	addArg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}
	if search := strings.TrimSpace(q.Get("q")); search != "" {
		p := addArg("%" + search + "%")
		conds = append(conds, "(c.label ILIKE "+p+" OR COALESCE(c.code,'') ILIKE "+p+" OR c.description ILIKE "+p+")")
	}
	if mun := strings.TrimSpace(q.Get("municipality")); mun != "" {
		conds = append(conds, "c.municipality_code = "+addArg(mun))
	}
	if st := strings.TrimSpace(q.Get("status")); st == "active" {
		conds = append(conds, "c.enabled = true")
	} else if st == "inactive" {
		conds = append(conds, "c.enabled = false")
	}
	if q.Get("unmappedOnly") == "true" {
		conds = append(conds, "NOT EXISTS (SELECT 1 FROM category_opd_routing_mappings rm JOIN laksaAgencies a ON a.id = rm.agency_id WHERE rm.category_label = c.label AND rm.enabled = true AND a.enabled = true)")
	}
	whereClause := strings.Join(conds, " AND ")

	var total int
	if err := w.db.QueryRow(r.Context(), "SELECT COUNT(*)::int FROM laksaCategories c WHERE "+whereClause, args...).Scan(&total); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	limitPH := addArg(pageSize)
	offsetPH := addArg((page - 1) * pageSize)
	rows, err := w.db.Query(r.Context(), `
		SELECT
			COALESCE(c.code,''), c.label, c.description, c.parent_label, c.municipality_code,
			c.evidence_required, c.enabled, c.is_model_supported, c.updated_at,
			(SELECT COUNT(*)::int FROM category_opd_routing_mappings rm JOIN laksaAgencies a ON a.id = rm.agency_id WHERE rm.category_label = c.label AND rm.enabled = true AND a.enabled = true),
			COALESCE((
				SELECT json_agg(json_build_object('mappingId', rm.id::text, 'agencyId', a.id::text, 'agencyLabel', a.label, 'agencyEnabled', a.enabled, 'priority', rm.priority, 'enabled', rm.enabled) ORDER BY rm.priority ASC, a.label ASC)
				FROM category_opd_routing_mappings rm
				JOIN laksaAgencies a ON a.id = rm.agency_id
				WHERE rm.category_label = c.label
			), '[]'::json)
		FROM laksaCategories c
		WHERE `+whereClause+`
		ORDER BY c.label ASC
		LIMIT `+limitPH+` OFFSET `+offsetPH, args...)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	items := []map[string]any{}
	for rows.Next() {
		var code, label, desc, munCode string
		var parentLabel *string
		var evReq, enabled, modelSupported bool
		var updatedAt time.Time
		var activeOpdCnt int
		var opdsRaw []byte
		if rows.Scan(&code, &label, &desc, &parentLabel, &munCode, &evReq, &enabled, &modelSupported, &updatedAt, &activeOpdCnt, &opdsRaw) != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		var eligibleOPDs []map[string]any
		_ = json.Unmarshal(opdsRaw, &eligibleOPDs)
		completeness := "unmapped"
		if activeOpdCnt > 0 {
			completeness = "mapped"
		} else if len(eligibleOPDs) > 0 {
			completeness = "inactive_targets"
		}
		items = append(items, map[string]any{
			"code":                code,
			"label":               label,
			"description":         desc,
			"parentLabel":         parentLabel,
			"municipalityCode":    munCode,
			"evidenceRequired":    evReq,
			"enabled":             enabled,
			"isModelSupported":    modelSupported,
			"activeOpdCount":      activeOpdCnt,
			"eligibleOpds":        eligibleOPDs,
			"mappingCompleteness": completeness,
			"updatedAt":           updatedAt,
		})
	}
	writeJSON(rw, http.StatusOK, map[string]any{
		"items":    items,
		"total":    total,
		"page":     page,
		"pageSize": pageSize,
	})
}

func (w *workflow) adminUpsertCategoryRichHandler(rw http.ResponseWriter, r *http.Request) {
	var in struct {
		OldLabel         string  `json:"oldLabel"`
		Code             string  `json:"code"`
		Label            string  `json:"label"`
		Description      string  `json:"description"`
		ParentLabel      *string `json:"parentLabel"`
		MunicipalityCode string  `json:"municipalityCode"`
		EvidenceRequired *bool   `json:"evidenceRequired"`
		Enabled          *bool   `json:"enabled"`
	}
	if err := decodeStrictJSON(rw, r, 8192, &in); err != nil {
		http.Error(rw, "invalid category payload", http.StatusBadRequest)
		return
	}
	in.Label = strings.TrimSpace(in.Label)
	in.Code = strings.TrimSpace(in.Code)
	in.MunicipalityCode = strings.TrimSpace(in.MunicipalityCode)
	if in.MunicipalityCode == "" {
		in.MunicipalityCode = "36.71"
	}
	if in.Label == "" || len([]rune(in.Label)) > 300 {
		http.Error(rw, "label is required (max 300 chars)", http.StatusBadRequest)
		return
	}
	parentLbl, _ := normalizeOptionalString(in.ParentLabel, 300)
	if parentLbl != nil && *parentLbl == in.Label {
		http.Error(rw, "category cannot be its own parent", http.StatusBadRequest)
		return
	}
	evReq := true
	if in.EvidenceRequired != nil {
		evReq = *in.EvidenceRequired
	}
	enabled := true
	if in.Enabled != nil {
		enabled = *in.Enabled
	}

	if r.Method == http.MethodPost || strings.TrimSpace(in.OldLabel) == "" {
		_, err := w.db.Exec(r.Context(), `
			INSERT INTO laksaCategories (
				code, label, description, parent_label, municipality_code, evidence_required, enabled, is_model_supported, updated_at
			) VALUES (NULLIF($1,''), $2, $3, $4, $5, $6, $7, false, now())`,
			in.Code, in.Label, strings.TrimSpace(in.Description), parentLbl, in.MunicipalityCode, evReq, enabled,
		)
		if err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) && pgErr.Code == "23505" {
				http.Error(rw, "category label already exists", http.StatusConflict)
				return
			}
			http.Error(rw, "failed to create category", http.StatusBadRequest)
			return
		}
		state := map[string]any{"code": in.Code, "label": in.Label, "municipalityCode": in.MunicipalityCode, "enabled": enabled, "isModelSupported": false}
		w.recordAdminAudit(r.Context(), r, currentActor(r), "category_created", "category", in.Label, in.MunicipalityCode, "success", "", nil, state)
		writeJSON(rw, http.StatusCreated, state)
		return
	}

	oldLabel := strings.TrimSpace(in.OldLabel)
	var curCode, curDesc, curMun string
	var curParent *string
	var curEvReq, curEnabled bool
	err := w.db.QueryRow(r.Context(), `
		SELECT COALESCE(code,''), description, parent_label, municipality_code, evidence_required, enabled
		FROM laksaCategories WHERE label = $1`, oldLabel).Scan(&curCode, &curDesc, &curParent, &curMun, &curEvReq, &curEnabled)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	// Preserve historical classification records in laksaComplaints unless label explicitly stays immutable; do not rewrite historical records.
	if in.Label != oldLabel {
		var histCount int
		_ = w.db.QueryRow(r.Context(), `SELECT COUNT(*)::int FROM laksaComplaints WHERE categoryLabel = $1`, oldLabel).Scan(&histCount)
		if histCount > 0 {
			http.Error(rw, "label kategori yang sudah dipakai pada riwayat pengaduan tidak dapat diganti namanya demi menjaga integritas historis; nonaktifkan dan buat kategori baru jika diperlukan", http.StatusConflict)
			return
		}
	}

	_, err = w.db.Exec(r.Context(), `
		UPDATE laksaCategories
		SET code=NULLIF($2,''), label=$3, description=$4, parent_label=$5, municipality_code=$6,
		    evidence_required=$7, enabled=$8, updated_at=now()
		WHERE label=$1`,
		oldLabel, in.Code, in.Label, strings.TrimSpace(in.Description), parentLbl, in.MunicipalityCode, evReq, enabled,
	)
	if err != nil {
		http.Error(rw, "failed to update category", http.StatusBadRequest)
		return
	}
	prev := map[string]any{"code": curCode, "label": oldLabel, "municipalityCode": curMun, "enabled": curEnabled}
	next := map[string]any{"code": in.Code, "label": in.Label, "municipalityCode": in.MunicipalityCode, "enabled": enabled}
	w.recordAdminAudit(r.Context(), r, currentActor(r), "category_updated", "category", in.Label, in.MunicipalityCode, "success", "", prev, next)
	writeJSON(rw, http.StatusOK, next)
}

func (w *workflow) adminListRoutingMappingsHandler(rw http.ResponseWriter, r *http.Request) {
	mun := strings.TrimSpace(r.URL.Query().Get("municipality"))
	cat := strings.TrimSpace(r.URL.Query().Get("category"))
	ag := strings.TrimSpace(r.URL.Query().Get("agencyId"))
	q := strings.TrimSpace(r.URL.Query().Get("q"))

	conds := []string{"1=1"}
	args := []any{}
	addArg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}
	if mun != "" {
		conds = append(conds, "rm.municipality_code = "+addArg(mun))
	}
	if cat != "" {
		conds = append(conds, "rm.category_label = "+addArg(cat))
	}
	if ag != "" {
		conds = append(conds, "rm.agency_id::text = "+addArg(ag))
	}
	if q != "" {
		p := addArg("%" + q + "%")
		conds = append(conds, "(rm.category_label ILIKE "+p+" OR a.label ILIKE "+p+")")
	}

	rows, err := w.db.Query(r.Context(), `
		SELECT
			rm.id::text, rm.municipality_code, COALESCE(m.name,'Kota Tangerang'),
			rm.category_label, c.enabled, c.is_model_supported,
			rm.agency_id::text, a.label, a.enabled, a.is_model_supported,
			rm.priority, rm.enabled, rm.notes, rm.updated_at,
			(SELECT COUNT(*)::int FROM government_operator_profiles gp WHERE gp.agency_id = a.id AND gp.account_status = 'active' AND gp.staff_role = 'opdStaff')
		FROM category_opd_routing_mappings rm
		JOIN laksaCategories c ON c.label = rm.category_label
		JOIN laksaAgencies a ON a.id = rm.agency_id
		LEFT JOIN municipalities m ON m.code = rm.municipality_code
		WHERE `+strings.Join(conds, " AND ")+`
		ORDER BY rm.category_label ASC, rm.priority ASC, a.label ASC`, args...)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	items := []map[string]any{}
	for rows.Next() {
		var id, mCode, mName, cLbl, aID, aLbl, notes string
		var cEn, cModel, aEn, aModel, en bool
		var prio, activeStaff int
		var updatedAt time.Time
		if rows.Scan(&id, &mCode, &mName, &cLbl, &cEn, &cModel, &aID, &aLbl, &aEn, &aModel, &prio, &en, &notes, &updatedAt, &activeStaff) != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		items = append(items, map[string]any{
			"id":                     id,
			"municipalityCode":       mCode,
			"municipalityName":       mName,
			"categoryLabel":          cLbl,
			"categoryEnabled":        cEn,
			"categoryModelSupported": cModel,
			"agencyId":               aID,
			"agencyLabel":            aLbl,
			"agencyEnabled":          aEn,
			"agencyModelSupported":   aModel,
			"priority":               prio,
			"enabled":                en,
			"notes":                  notes,
			"eligibleOpdStaffCount":  activeStaff,
			"isValid":                en && cEn && aEn,
			"updatedAt":              updatedAt,
		})
	}
	writeJSON(rw, http.StatusOK, map[string]any{"items": items, "total": len(items)})
}

func (w *workflow) adminCreateRoutingMappingHandler(rw http.ResponseWriter, r *http.Request) {
	var in struct {
		MunicipalityCode string `json:"municipalityCode"`
		CategoryLabel    string `json:"categoryLabel"`
		AgencyID         string `json:"agencyId"`
		Priority         int    `json:"priority"`
		Enabled          *bool  `json:"enabled"`
		Notes            string `json:"notes"`
	}
	if err := decodeStrictJSON(rw, r, 4096, &in); err != nil {
		http.Error(rw, "invalid routing mapping payload", http.StatusBadRequest)
		return
	}
	in.MunicipalityCode = strings.TrimSpace(in.MunicipalityCode)
	if in.MunicipalityCode == "" {
		in.MunicipalityCode = "36.71"
	}
	in.CategoryLabel = strings.TrimSpace(in.CategoryLabel)
	in.AgencyID = strings.TrimSpace(in.AgencyID)
	if in.Priority < 1 || in.Priority > 100 {
		in.Priority = 1
	}
	enabled := true
	if in.Enabled != nil {
		enabled = *in.Enabled
	}
	if in.CategoryLabel == "" {
		http.Error(rw, "categoryLabel is required", http.StatusBadRequest)
		return
	}
	if _, err := uuid.Parse(in.AgencyID); err != nil {
		http.Error(rw, "valid agencyId is required", http.StatusBadRequest)
		return
	}

	var id string
	err := w.db.QueryRow(r.Context(), `
		INSERT INTO category_opd_routing_mappings (municipality_code, category_label, agency_id, priority, enabled, notes)
		VALUES ($1, $2, $3::uuid, $4, $5, $6)
		RETURNING id::text`,
		in.MunicipalityCode, in.CategoryLabel, in.AgencyID, in.Priority, enabled, strings.TrimSpace(in.Notes),
	).Scan(&id)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			http.Error(rw, "routing mapping already exists for this municipality, category, and OPD", http.StatusConflict)
			return
		}
		http.Error(rw, "failed to create routing mapping", http.StatusBadRequest)
		return
	}

	state := map[string]any{"id": id, "municipalityCode": in.MunicipalityCode, "categoryLabel": in.CategoryLabel, "agencyId": in.AgencyID, "priority": in.Priority, "enabled": enabled}
	w.recordAdminAudit(r.Context(), r, currentActor(r), "routing_mapping_created", "routing_mapping", id, in.MunicipalityCode, "success", "", nil, state)
	writeJSON(rw, http.StatusCreated, state)
}

func (w *workflow) adminUpdateRoutingMappingHandler(rw http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	if _, err := uuid.Parse(id); err != nil {
		http.NotFound(rw, r)
		return
	}
	var curMun, curCat, curAg, curNotes string
	var curPrio int
	var curEn bool
	err := w.db.QueryRow(r.Context(), `SELECT municipality_code, category_label, agency_id::text, priority, enabled, notes FROM category_opd_routing_mappings WHERE id = $1::uuid`, id).
		Scan(&curMun, &curCat, &curAg, &curPrio, &curEn, &curNotes)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	var in struct {
		Priority *int    `json:"priority"`
		Enabled  *bool   `json:"enabled"`
		Notes    *string `json:"notes"`
	}
	if err := decodeStrictJSON(rw, r, 4096, &in); err != nil {
		http.Error(rw, "invalid payload", http.StatusBadRequest)
		return
	}
	newPrio := curPrio
	if in.Priority != nil && *in.Priority >= 1 && *in.Priority <= 100 {
		newPrio = *in.Priority
	}
	newEn := curEn
	if in.Enabled != nil {
		newEn = *in.Enabled
	}
	newNotes := curNotes
	if in.Notes != nil {
		newNotes = strings.TrimSpace(*in.Notes)
	}
	_, err = w.db.Exec(r.Context(), `UPDATE category_opd_routing_mappings SET priority=$2, enabled=$3, notes=$4, updated_at=now() WHERE id=$1::uuid`, id, newPrio, newEn, newNotes)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	w.recordAdminAudit(r.Context(), r, currentActor(r), "routing_mapping_updated", "routing_mapping", id, curMun, "success", "", map[string]any{"priority": curPrio, "enabled": curEn}, map[string]any{"priority": newPrio, "enabled": newEn, "notes": newNotes})
	writeJSON(rw, http.StatusOK, map[string]any{"id": id, "priority": newPrio, "enabled": newEn, "notes": newNotes})
}

func (w *workflow) adminDeleteRoutingMappingHandler(rw http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	if _, err := uuid.Parse(id); err != nil {
		http.NotFound(rw, r)
		return
	}
	var munCode, catLabel string
	err := w.db.QueryRow(r.Context(), `DELETE FROM category_opd_routing_mappings WHERE id = $1::uuid RETURNING municipality_code, category_label`, id).Scan(&munCode, &catLabel)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	w.recordAdminAudit(r.Context(), r, currentActor(r), "routing_mapping_deleted", "routing_mapping", id, munCode, "success", "", map[string]any{"categoryLabel": catLabel}, nil)
	writeJSON(rw, http.StatusOK, map[string]any{"deleted": true, "id": id})
}

func (w *workflow) adminValidateRoutingHandler(rw http.ResponseWriter, r *http.Request) {
	mun := strings.TrimSpace(r.URL.Query().Get("municipalityCode"))
	if mun == "" {
		mun = "36.71"
	}
	cat := strings.TrimSpace(r.URL.Query().Get("categoryLabel"))
	if cat == "" {
		http.Error(rw, "categoryLabel query parameter is required", http.StatusBadRequest)
		return
	}
	var catEnabled, catModel bool
	err := w.db.QueryRow(r.Context(), `SELECT enabled, is_model_supported FROM laksaCategories WHERE label = $1`, cat).Scan(&catEnabled, &catModel)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	rows, err := w.db.Query(r.Context(), `
		SELECT rm.id::text, a.id::text, a.label, a.enabled, rm.enabled, rm.priority,
		       (SELECT COUNT(*)::int FROM government_operator_profiles gp WHERE gp.agency_id = a.id AND gp.account_status = 'active' AND gp.staff_role = 'opdStaff')
		FROM category_opd_routing_mappings rm
		JOIN laksaAgencies a ON a.id = rm.agency_id
		WHERE rm.municipality_code = $1 AND rm.category_label = $2
		ORDER BY rm.priority ASC, a.label ASC`, mun, cat)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	eligible := []map[string]any{}
	inactiveMappings := []map[string]any{}
	missingStaffOpds := []string{}
	for rows.Next() {
		var mid, aid, albl string
		var aEn, mEn bool
		var prio, staffCnt int
		if rows.Scan(&mid, &aid, &albl, &aEn, &mEn, &prio, &staffCnt) != nil {
			continue
		}
		entry := map[string]any{"mappingId": mid, "agencyId": aid, "agencyLabel": albl, "agencyEnabled": aEn, "mappingEnabled": mEn, "priority": prio, "eligibleActiveStaff": staffCnt}
		if aEn && mEn {
			eligible = append(eligible, entry)
			if staffCnt == 0 {
				missingStaffOpds = append(missingStaffOpds, albl)
			}
		} else {
			inactiveMappings = append(inactiveMappings, entry)
		}
	}

	warnings := []string{}
	if !catEnabled {
		warnings = append(warnings, "Kategori sedang dalam status nonaktif.")
	}
	if !catModel {
		warnings = append(warnings, "Kategori ini ditambahkan secara administratif dan belum termasuk ruang label model klasifikasi otomatis saat ini.")
	}
	if len(eligible) == 0 {
		warnings = append(warnings, "Tidak ada pemetaan OPD aktif yang memenuhi syarat untuk pemerintah daerah ini.")
	}
	if len(missingStaffOpds) > 0 {
		warnings = append(warnings, fmt.Sprintf("OPD tujuan belum memiliki staf OPD aktif: %s.", strings.Join(missingStaffOpds, ", ")))
	}

	writeJSON(rw, http.StatusOK, map[string]any{
		"municipalityCode":       mun,
		"categoryLabel":          cat,
		"categoryEnabled":        catEnabled,
		"categoryModelSupported": catModel,
		"eligibleOpds":           eligible,
		"inactiveMappings":       inactiveMappings,
		"opdsMissingActiveStaff": missingStaffOpds,
		"warnings":               warnings,
		"valid":                  catEnabled && len(eligible) > 0,
	})
}
