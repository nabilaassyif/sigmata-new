package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/minio/minio-go/v7"
)

func (w *workflow) loadOriginalSubmission(ctx context.Context, complaintID string) (*originalSubmissionDTO, error) {
	var o originalSubmissionDTO
	err := w.db.QueryRow(ctx, `
		SELECT complaint_id::text, official_number, draft_id::text, citizen_subject,
		       municipality_id::text, original_title, original_description,
		       original_district, original_city, original_latitude, original_longitude,
		       original_citizen_category, original_is_public, original_complaint_type,
		       submission_version, content_sha256, reconstructed_from_legacy, submitted_at
		FROM complaint_submissions
		WHERE complaint_id = $1`, complaintID).Scan(
		&o.ComplaintID, &o.OfficialNumber, &o.DraftID, &o.CitizenSubject,
		&o.MunicipalityID, &o.Title, &o.Description,
		&o.District, &o.City, &o.Latitude, &o.Longitude,
		&o.CitizenCategory, &o.IsPublic, &o.ComplaintType,
		&o.SubmissionVersion, &o.ContentSHA256, &o.ReconstructedFromLegacy, &o.SubmittedAt,
	)
	if err != nil {
		return nil, err
	}
	evRows, err := w.db.Query(ctx, `
		SELECT id::text, source_type, source_ref_id::text, file_name, mime_type,
		       size_bytes, sha256_hex, uploaded_by, is_original, is_accepted, created_at
		FROM complaint_evidence
		WHERE complaint_id = $1 AND is_original = true
		ORDER BY created_at ASC`, complaintID)
	if err != nil {
		return nil, err
	}
	defer evRows.Close()
	o.Evidence = []evidenceDTO{}
	for evRows.Next() {
		var ev evidenceDTO
		if err := evRows.Scan(&ev.EvidenceID, &ev.SourceType, &ev.SourceRefID, &ev.FileName, &ev.MimeType, &ev.SizeBytes, &ev.SHA256Hex, &ev.UploadedBy, &ev.IsOriginal, &ev.IsAccepted, &ev.CreatedAt); err != nil {
			return nil, err
		}
		o.Evidence = append(o.Evidence, ev)
	}
	return &o, evRows.Err()
}

func (w *workflow) getOriginalComplaintHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, _, ownerSubject, _, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	orig, err := w.loadOriginalSubmission(r.Context(), complaintID)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if !viewer.IsStaff && viewer.Identity.Subject != ownerSubject {
		orig.CitizenSubject = "warga"
	}
	writeJSON(rw, http.StatusOK, orig)
}

func (w *workflow) getEffectiveComplaintHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, _, ownerSubject, _, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	orig, err := w.loadOriginalSubmission(r.Context(), complaintID)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if !viewer.IsStaff && viewer.Identity.Subject != ownerSubject {
		orig.CitizenSubject = "warga"
	}

	var eff effectiveContextResponseDTO
	eff.ComplaintID = complaintID
	eff.Original = *orig
	err = w.db.QueryRow(r.Context(), `
		SELECT COALESCE(c.official_number, ''), c.workflow_stage, c.effective_context_version,
		       c.effective_title, c.effective_description, c.effective_district, c.effective_city,
		       c.effective_latitude, c.effective_longitude,
		       c.categoryLabel, c.agencyId::text, a.label,
		       c.upvoteCount, c.corroborationCount, c.priorityScore,
		       c.assigned_operator_subject, opProf.full_name,
		       c.assigned_opd_staff_subject, opdProf.full_name,
		       c.rejected_reason, c.verified_at, c.forwardedAt, c.resolved_at, c.closed_at, c.updatedAt
		FROM laksaComplaints c
		LEFT JOIN laksaAgencies a ON a.id = c.agencyId
		LEFT JOIN government_operator_profiles opProf ON opProf.identity_subject = c.assigned_operator_subject
		LEFT JOIN government_operator_profiles opdProf ON opdProf.identity_subject = c.assigned_opd_staff_subject
		WHERE c.id = $1`, complaintID).Scan(
		&eff.OfficialNumber, &eff.WorkflowStage, &eff.ContextVersion,
		&eff.EffectiveTitle, &eff.EffectiveDescription, &eff.EffectiveDistrict, &eff.EffectiveCity,
		&eff.EffectiveLatitude, &eff.EffectiveLongitude,
		&eff.Category, &eff.AgencyID, &eff.Agency,
		&eff.UpvoteCount, &eff.CorroborationCount, &eff.PriorityScore,
		&eff.AssignedOperatorSubject, &eff.AssignedOperatorName,
		&eff.AssignedOpdStaffSubject, &eff.AssignedOpdStaffName,
		&eff.RejectedReason, &eff.VerifiedAt, &eff.ForwardedAt, &eff.ResolvedAt, &eff.ClosedAt, &eff.UpdatedAt,
	)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	// Authorized reporter information (strictly hidden from general public feed viewers; confidential privacy respected)
	if viewer.IsStaff || viewer.Identity.Subject == ownerSubject {
		rep := &reporterInfoDTO{
			DisplayName:    "Pelapor Terdaftar",
			IsConfidential: !orig.IsPublic,
			Redacted:       false,
		}
		var cpName, cpEmail, cpMun, cpStatus string
		var cpPhone, cpDist *string
		cpErr := w.db.QueryRow(r.Context(), `
			SELECT full_name, email, phone_number, municipality_code, district_code, account_status
			FROM citizen_profiles
			WHERE identity_subject = $1`, ownerSubject).Scan(
			&cpName, &cpEmail, &cpPhone, &cpMun, &cpDist, &cpStatus,
		)
		if cpErr == nil {
			rep.DisplayName = cpName
			rep.Email = &cpEmail
			rep.PhoneNumber = cpPhone
			rep.MunicipalityCode = &cpMun
			rep.DistrictCode = cpDist
			rep.AccountStatus = &cpStatus
		}
		eff.Reporter = rep
	} else {
		eff.Reporter = &reporterInfoDTO{
			DisplayName:    "Warga Pelapor",
			IsConfidential: !orig.IsPublic,
			Redacted:       true,
		}
	}

	// Accepted & rejected amendments
	amRows, err := w.db.Query(r.Context(), `
		SELECT id::text, rfi_id::text, response_id::text, response_item_id::text, field_key,
		       review_decision, review_reason, text_value, proposed_district, proposed_city,
		       proposed_latitude, proposed_longitude, evidence_id::text, is_active_for_field,
		       decided_by_subject, decided_at, context_version
		FROM complaint_amendments
		WHERE complaint_id = $1
		ORDER BY decided_at ASC`, complaintID)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer amRows.Close()
	eff.AcceptedAmendments = []amendmentDTO{}
	eff.RejectedAmendments = []amendmentDTO{}
	for amRows.Next() {
		var a amendmentDTO
		if err := amRows.Scan(
			&a.AmendmentID, &a.RFIID, &a.ResponseID, &a.ResponseItemID, &a.FieldKey,
			&a.ReviewDecision, &a.ReviewReason, &a.TextValue, &a.ProposedDistrict, &a.ProposedCity,
			&a.ProposedLatitude, &a.ProposedLongitude, &a.EvidenceID, &a.IsActiveForField,
			&a.DecidedBySubject, &a.DecidedAt, &a.ContextVersion,
		); err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		if !viewer.IsStaff {
			a.DecidedBySubject = "petugas"
		}
		if a.ReviewDecision == "accepted" {
			eff.AcceptedAmendments = append(eff.AcceptedAmendments, a)
		} else if viewer.IsStaff || viewer.Identity.Subject == ownerSubject {
			eff.RejectedAmendments = append(eff.RejectedAmendments, a)
		}
	}

	// Unreviewed pending RFI proposals (never alter effective context until accepted)
	if viewer.IsStaff || viewer.Identity.Subject == ownerSubject {
		pRows, err := w.db.Query(r.Context(), `
			SELECT r.id::text, resp.id::text, ri.id::text, ri.field_key, ri.text_value,
			       ri.proposed_district, ri.proposed_city, ri.proposed_latitude, ri.proposed_longitude,
			       ri.evidence_id::text, resp.submitted_at
			FROM complaint_rfis r
			JOIN complaint_rfi_responses resp ON resp.rfi_id = r.id
			JOIN complaint_rfi_response_items ri ON ri.response_id = resp.id
			WHERE r.complaint_id = $1 AND r.status IN ('responded', 'under_review')
			ORDER BY resp.submitted_at DESC`, complaintID)
		if err == nil {
			defer pRows.Close()
			eff.PendingProposals = []map[string]any{}
			for pRows.Next() {
				var rfiID, respID, riID, fk string
				var tv, pd, pc, evID *string
				var plat, plng *float64
				var subAt time.Time
				if pRows.Scan(&rfiID, &respID, &riID, &fk, &tv, &pd, &pc, &plat, &plng, &evID, &subAt) == nil {
					eff.PendingProposals = append(eff.PendingProposals, map[string]any{
						"rfiId":             rfiID,
						"responseId":        respID,
						"responseItemId":    riID,
						"fieldKey":          fk,
						"textValue":         tv,
						"proposedDistrict":  pd,
						"proposedCity":      pc,
						"proposedLatitude":  plat,
						"proposedLongitude": plng,
						"evidenceId":        evID,
						"submittedAt":       subAt,
					})
				}
			}
		}
	}

	// Evidence (only accepted evidence for general public feed viewers; owner/staff see uploaded items too)
	evQuery := `
		SELECT id::text, source_type, source_ref_id::text, file_name, mime_type,
		       size_bytes, sha256_hex, uploaded_by, is_original, is_accepted, created_at
		FROM complaint_evidence
		WHERE complaint_id = $1`
	if !viewer.IsStaff && viewer.Identity.Subject != ownerSubject {
		evQuery += ` AND is_accepted = true`
	}
	evQuery += ` ORDER BY created_at ASC`
	eRows, err := w.db.Query(r.Context(), evQuery, complaintID)
	if err == nil {
		defer eRows.Close()
		eff.Evidence = []evidenceDTO{}
		for eRows.Next() {
			var ev evidenceDTO
			if eRows.Scan(&ev.EvidenceID, &ev.SourceType, &ev.SourceRefID, &ev.FileName, &ev.MimeType, &ev.SizeBytes, &ev.SHA256Hex, &ev.UploadedBy, &ev.IsOriginal, &ev.IsAccepted, &ev.CreatedAt) == nil {
				if !viewer.IsStaff && viewer.Identity.Subject != ownerSubject {
					ev.UploadedBy = "warga"
				}
				eff.Evidence = append(eff.Evidence, ev)
			}
		}
	}

	// Context version history
	vRows, err := w.db.Query(r.Context(), `
		SELECT version, source_event, effective_title, effective_description,
		       effective_district, effective_city, effective_latitude, effective_longitude,
		       context_sha256, created_by, created_at
		FROM complaint_context_versions
		WHERE complaint_id = $1
		ORDER BY version DESC`, complaintID)
	if err == nil {
		defer vRows.Close()
		eff.Versions = []contextVersionDTO{}
		for vRows.Next() {
			var cv contextVersionDTO
			if vRows.Scan(&cv.Version, &cv.SourceEvent, &cv.EffectiveTitle, &cv.EffectiveDescription,
				&cv.EffectiveDistrict, &cv.EffectiveCity, &cv.EffectiveLatitude, &cv.EffectiveLongitude,
				&cv.ContextSHA256, &cv.CreatedBy, &cv.CreatedAt) == nil {
				if !viewer.IsStaff {
					cv.CreatedBy = "sistem"
				}
				eff.Versions = append(eff.Versions, cv)
			}
		}
	}

	writeJSON(rw, http.StatusOK, eff)
}

func (w *workflow) getComplaintTimelineHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, _, _, _, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	rows, err := w.db.Query(r.Context(), `
		SELECT id, entity_type, entity_id, event_type, actor_subject, actor_role,
		       previous_state::text, new_state::text, metadata::text, created_at
		FROM complaint_audit_events
		WHERE complaint_id = $1
		ORDER BY created_at ASC, id ASC`, complaintID)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()

	events := []map[string]any{}
	for rows.Next() {
		var id int64
		var entType, evType, actorSubj, actorRole, metaStr string
		var entID, prevStr, newStr *string
		var createdAt time.Time
		if err := rows.Scan(&id, &entType, &entID, &evType, &actorSubj, &actorRole, &prevStr, &newStr, &metaStr, &createdAt); err != nil {
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		// Never expose internal inference jobs/prediction metadata or raw officer identifiers to citizens
		if !viewer.IsStaff && (entType == "inference_job" || entType == "prediction") {
			continue
		}
		var meta any
		_ = json.Unmarshal([]byte(metaStr), &meta)
		item := map[string]any{
			"id":         id,
			"entityType": entType,
			"entityId":   entID,
			"eventType":  evType,
			"actorRole":  actorRole,
			"metadata":   meta,
			"createdAt":  createdAt,
		}
		if viewer.IsStaff {
			item["actorSubject"] = actorSubj
			if prevStr != nil {
				var p any
				_ = json.Unmarshal([]byte(*prevStr), &p)
				item["previousState"] = p
			}
			if newStr != nil {
				var n any
				_ = json.Unmarshal([]byte(*newStr), &n)
				item["newState"] = n
			}
		}
		events = append(events, item)
	}
	writeJSON(rw, http.StatusOK, map[string]any{"complaintId": complaintID, "timeline": events})
}

func (w *workflow) getComplaintEvidenceHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	evidenceID := r.PathValue("evidenceId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	if _, err := uuid.Parse(evidenceID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, _, ownerSubject, _, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if w.photos == nil {
		http.Error(rw, "storage unavailable", http.StatusServiceUnavailable)
		return
	}

	var objKey, mime string
	var isAccepted bool
	err = w.db.QueryRow(r.Context(), `
		SELECT object_key, mime_type, is_accepted
		FROM complaint_evidence
		WHERE id = $1 AND complaint_id = $2`, evidenceID, complaintID).Scan(&objKey, &mime, &isAccepted)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if !viewer.IsStaff && viewer.Identity.Subject != ownerSubject && !isAccepted {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	data, err := w.photos.get(r.Context(), objKey)
	if err != nil {
		if minio.ToErrorResponse(err).Code == "NoSuchKey" {
			http.NotFound(rw, r)
			return
		}
		http.Error(rw, "evidence unavailable", http.StatusBadGateway)
		return
	}
	rw.Header().Set("Content-Type", mime)
	rw.Header().Set("Cache-Control", "private, no-store")
	rw.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = rw.Write(data)
}
