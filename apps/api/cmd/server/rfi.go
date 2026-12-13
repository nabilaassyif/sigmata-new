package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type createRFIItemInput struct {
	FieldKey     string `json:"fieldKey"`
	Label        string `json:"label"`
	Instructions string `json:"instructions"`
	Required     *bool  `json:"required"`
}

type createRFIInput struct {
	Reason              string               `json:"reason"`
	CitizenInstructions string               `json:"citizenInstructions"`
	Items               []createRFIItemInput `json:"items"`
}

type rfiResponseDraftItemInput struct {
	FieldKey          string   `json:"fieldKey"`
	TextValue         *string  `json:"textValue,omitempty"`
	ProposedDistrict  *string  `json:"proposedDistrict,omitempty"`
	ProposedCity      *string  `json:"proposedCity,omitempty"`
	ProposedLatitude  *float64 `json:"proposedLatitude,omitempty"`
	ProposedLongitude *float64 `json:"proposedLongitude,omitempty"`
	EvidenceID        *string  `json:"evidenceId,omitempty"`
}

type saveRFIResponseDraftInput struct {
	Version               *int                        `json:"version"`
	SummaryNote           string                      `json:"summaryNote"`
	Items                 []rfiResponseDraftItemInput `json:"items"`
	AttachmentEvidenceIDs []string                    `json:"attachmentEvidenceIds"`
}

type submitRFIResponseInput struct {
	SummaryNote          string                      `json:"summaryNote"`
	Items                []rfiResponseDraftItemInput `json:"items"`
	ReferencedMessageIDs []string                    `json:"referencedMessageIds"`
}

type reviewRFIItemDecisionInput struct {
	ResponseItemID string `json:"responseItemId"`
	Decision       string `json:"decision"` // accepted | rejected
	Reason         string `json:"reason"`
}

type reviewRFIInput struct {
	Decision                string                       `json:"decision"` // accepted | rejected | follow_up_required
	ReviewNote              string                       `json:"reviewNote"`
	TriggerReclassification *bool                        `json:"triggerReclassification"`
	FollowUpInstructions    string                       `json:"followUpInstructions"`
	FollowUpFields          []string                     `json:"followUpFields"`
	ItemDecisions           []reviewRFIItemDecisionInput `json:"itemDecisions"`
}

func (w *workflow) loadRFIsForComplaint(ctx context.Context, complaintID string, isStaff bool) ([]rfiDTO, error) {
	rows, err := w.db.Query(ctx, `
		SELECT r.id::text, r.complaint_id::text, r.municipality_id::text, r.sequence_number,
		       r.requested_by_subject, r.requested_by_role, a.label,
		       r.reason, r.citizen_instructions, r.status, r.due_at,
		       r.sla_instance_id::text, r.parent_rfi_id::text,
		       r.reviewed_by_subject, r.reviewed_at, r.review_note, r.cancel_reason,
		       r.created_at, r.updated_at
		FROM complaint_rfis r
		LEFT JOIN laksaAgencies a ON a.id = r.requested_by_agency_id
		WHERE r.complaint_id = $1
		ORDER BY r.sequence_number DESC`, complaintID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	rfis := []rfiDTO{}
	for rows.Next() {
		var rfi rfiDTO
		if err := rows.Scan(
			&rfi.RFIID, &rfi.ComplaintID, &rfi.MunicipalityID, &rfi.SequenceNumber,
			&rfi.RequestedBySubject, &rfi.RequestedByRole, &rfi.RequestedByAgency,
			&rfi.Reason, &rfi.CitizenInstructions, &rfi.Status, &rfi.DueAt,
			&rfi.SLAInstanceID, &rfi.ParentRFIID,
			&rfi.ReviewedBySubject, &rfi.ReviewedAt, &rfi.ReviewNote, &rfi.CancelReason,
			&rfi.CreatedAt, &rfi.UpdatedAt,
		); err != nil {
			return nil, err
		}
		if !isStaff {
			// Avoid leaking internal officer identities unnecessarily
			rfi.RequestedBySubject = ""
			rfi.ReviewedBySubject = nil
		}
		rfis = append(rfis, rfi)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	for i := range rfis {
		items, err := w.loadRFIItems(ctx, rfis[i].RFIID)
		if err != nil {
			return nil, err
		}
		rfis[i].Items = items

		responses, err := w.loadRFIResponses(ctx, rfis[i].RFIID)
		if err != nil {
			return nil, err
		}
		rfis[i].Responses = responses

		if !isStaff {
			draft, err := w.loadRFIResponseDraft(ctx, rfis[i].RFIID)
			if err == nil {
				rfis[i].ResponseDraft = draft
			}
		}
	}
	return rfis, nil
}

func (w *workflow) loadRFIItems(ctx context.Context, rfiID string) ([]rfiItemDTO, error) {
	rows, err := w.db.Query(ctx, `
		SELECT id::text, field_key, label, instructions, required, sort_order
		FROM complaint_rfi_items
		WHERE rfi_id = $1
		ORDER BY sort_order ASC, id ASC`, rfiID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []rfiItemDTO{}
	for rows.Next() {
		var it rfiItemDTO
		if err := rows.Scan(&it.ItemID, &it.FieldKey, &it.Label, &it.Instructions, &it.Required, &it.SortOrder); err != nil {
			return nil, err
		}
		list = append(list, it)
	}
	return list, rows.Err()
}

func (w *workflow) loadRFIResponses(ctx context.Context, rfiID string) ([]rfiResponseDTO, error) {
	rows, err := w.db.Query(ctx, `
		SELECT id::text, rfi_id::text, attempt_number, summary_note, content_sha256, submitted_at
		FROM complaint_rfi_responses
		WHERE rfi_id = $1
		ORDER BY attempt_number DESC`, rfiID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []rfiResponseDTO{}
	for rows.Next() {
		var resp rfiResponseDTO
		if err := rows.Scan(&resp.ResponseID, &resp.RFIID, &resp.AttemptNumber, &resp.SummaryNote, &resp.ContentSHA256, &resp.SubmittedAt); err != nil {
			return nil, err
		}
		list = append(list, resp)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for i := range list {
		iRows, err := w.db.Query(ctx, `
			SELECT id::text, rfi_item_id::text, field_key, text_value,
			       proposed_district, proposed_city, proposed_latitude, proposed_longitude, evidence_id::text
			FROM complaint_rfi_response_items
			WHERE response_id = $1`, list[i].ResponseID)
		if err != nil {
			return nil, err
		}
		items := []rfiResponseItemDTO{}
		for iRows.Next() {
			var it rfiResponseItemDTO
			if err := iRows.Scan(&it.ResponseItemID, &it.RFIItemID, &it.FieldKey, &it.TextValue, &it.ProposedDistrict, &it.ProposedCity, &it.ProposedLatitude, &it.ProposedLongitude, &it.EvidenceID); err != nil {
				iRows.Close()
				return nil, err
			}
			items = append(items, it)
		}
		iRows.Close()
		list[i].Items = items
	}
	return list, nil
}

func (w *workflow) loadRFIResponseDraft(ctx context.Context, rfiID string) (*rfiResponseDraftDTO, error) {
	var d rfiResponseDraftDTO
	var itemsRaw, attRaw string
	err := w.db.QueryRow(ctx, `
		SELECT rfi_id::text, summary_note, items_json::text, attachment_evidence_ids::text, version, updated_at
		FROM complaint_rfi_response_drafts
		WHERE rfi_id = $1`, rfiID).Scan(&d.RFIID, &d.SummaryNote, &itemsRaw, &attRaw, &d.Version, &d.UpdatedAt)
	if err != nil {
		return nil, err
	}
	_ = json.Unmarshal([]byte(itemsRaw), &d.Items)
	_ = json.Unmarshal([]byte(attRaw), &d.AttachmentEvidenceIDs)
	if d.Items == nil {
		d.Items = []map[string]any{}
	}
	if d.AttachmentEvidenceIDs == nil {
		d.AttachmentEvidenceIDs = []string{}
	}
	return &d, nil
}

func (w *workflow) createRFIHandler(rw http.ResponseWriter, r *http.Request) {
	complaintID := r.PathValue("complaintId")
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return
	}
	viewer, munID, _, agencyID, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil || !viewer.IsStaff {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if err := authorizeStaffComplaintAction(viewer.StaffScope, munID, agencyID, actionIssueRFI); err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	var input createRFIInput
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 32768))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&input); err != nil {
		http.Error(rw, "invalid RFI payload", http.StatusBadRequest)
		return
	}
	var extra any
	if dec.Decode(&extra) != io.EOF {
		http.Error(rw, "invalid RFI payload", http.StatusBadRequest)
		return
	}
	input.Reason = strings.TrimSpace(input.Reason)
	input.CitizenInstructions = strings.TrimSpace(input.CitizenInstructions)
	if input.Reason == "" || len(input.Items) == 0 || len(input.Items) > 6 {
		http.Error(rw, "reason and 1-6 requested items are required", http.StatusBadRequest)
		return
	}

	seenFields := map[string]bool{}
	for idx := range input.Items {
		fk := strings.TrimSpace(input.Items[idx].FieldKey)
		defaultLabel, allowed := allowedRFIFieldKeys[fk]
		if !allowed {
			http.Error(rw, "unsupported RFI fieldKey: "+fk, http.StatusBadRequest)
			return
		}
		if seenFields[fk] {
			http.Error(rw, "duplicate fieldKey in RFI: "+fk, http.StatusBadRequest)
			return
		}
		seenFields[fk] = true
		input.Items[idx].FieldKey = fk
		if strings.TrimSpace(input.Items[idx].Label) == "" {
			input.Items[idx].Label = defaultLabel
		}
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var workflowStage string
	err = tx.QueryRow(r.Context(), `SELECT workflow_stage FROM laksaComplaints WHERE id=$1 FOR UPDATE`, complaintID).Scan(&workflowStage)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if workflowStage == stageResolved || workflowStage == stageClosed || workflowStage == stageRejected {
		http.Error(rw, "cannot issue RFI on terminal complaint", http.StatusConflict)
		return
	}

	// Prevent ambiguous concurrent RFIs targeting the exact same field
	for fk := range seenFields {
		var conflictID string
		err = tx.QueryRow(r.Context(), `
			SELECT r.id::text
			FROM complaint_rfis r
			JOIN complaint_rfi_items i ON i.rfi_id = r.id
			WHERE r.complaint_id = $1
			  AND r.status IN ('open', 'responded', 'under_review', 'follow_up_required')
			  AND i.field_key = $2
			LIMIT 1`, complaintID, fk).Scan(&conflictID)
		if err == nil {
			http.Error(rw, "an active RFI already requests field: "+fk, http.StatusConflict)
			return
		}
	}

	var seqNum int
	_ = tx.QueryRow(r.Context(), `SELECT COALESCE(MAX(sequence_number), 0) + 1 FROM complaint_rfis WHERE complaint_id=$1`, complaintID).Scan(&seqNum)

	var reqAgency *string
	if viewer.StaffScope.AgencyID != "" {
		reqAgency = &viewer.StaffScope.AgencyID
	}
	rfiID := uuid.NewString()
	now := time.Now().UTC()

	if _, err = tx.Exec(r.Context(), `
		INSERT INTO complaint_rfis (
			id, complaint_id, municipality_id, sequence_number,
			requested_by_subject, requested_by_role, requested_by_agency_id,
			reason, citizen_instructions, status, created_at, updated_at
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'open',$10,$10)`,
		rfiID, complaintID, munID, seqNum,
		viewer.Identity.Subject, viewer.StaffScope.PrimaryRole, reqAgency,
		input.Reason, input.CitizenInstructions, now,
	); err != nil {
		http.Error(rw, "failed to create RFI", http.StatusServiceUnavailable)
		return
	}

	for idx, it := range input.Items {
		req := true
		if it.Required != nil {
			req = *it.Required
		}
		if _, err = tx.Exec(r.Context(), `
			INSERT INTO complaint_rfi_items (rfi_id, field_key, label, instructions, required, sort_order)
			VALUES ($1,$2,$3,$4,$5,$6)`,
			rfiID, it.FieldKey, strings.TrimSpace(it.Label), strings.TrimSpace(it.Instructions), req, idx,
		); err != nil {
			http.Error(rw, "failed to create RFI items", http.StatusServiceUnavailable)
			return
		}
	}

	_, _ = tx.Exec(r.Context(), `UPDATE laksaComplaints SET active_rfi_count = active_rfi_count + 1, updatedAt = now() WHERE id=$1`, complaintID)

	if err = recordAuditEvent(r.Context(), tx, complaintID, "rfi", &rfiID, "rfi_issued",
		viewer.Identity.Subject, viewer.StaffScope.PrimaryRole, &munID,
		nil, map[string]any{"rfiId": rfiID, "status": "open", "sequenceNumber": seqNum},
		map[string]any{"reason": input.Reason},
	); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	// Start statutory citizen-response SLA clock when configured in the municipality's verified SLA policy (never invent missing rules)
	if w.sla != nil {
		summary, _, slaErr := w.sla.applyAction(r.Context(), complaintID, slaActionRequest{
			Action:         "request_citizen_info",
			Reason:         input.Reason,
			Actor:          viewer.Identity.Subject,
			IdempotencyKey: "rfi_issue:" + rfiID,
		})
		if slaErr == nil && summary != nil && summary.CitizenActionDeadline != nil {
			_, _ = w.db.Exec(r.Context(), `
				UPDATE complaint_rfis
				SET due_at = $2, sla_instance_id = $3, updated_at = now()
				WHERE id = $1`,
				rfiID, summary.CitizenActionDeadline.DueAt, summary.CitizenActionDeadline.InstanceID,
			)
		}
	}

	rfis, err := w.loadRFIsForComplaint(r.Context(), complaintID, true)
	if err != nil || len(rfis) == 0 {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	for _, item := range rfis {
		if item.RFIID == rfiID {
			var agPtr *string
			if viewer.StaffScope.AgencyID != "" {
				agPtr = &viewer.StaffScope.AgencyID
			}
			w.emitSystemMessage(r.Context(), appendMessageParams{
				ComplaintID:       complaintID,
				MunicipalityID:    munID,
				MessageType:       "rfiRequest",
				Visibility:        "public_participants",
				SenderSubject:     viewer.Identity.Subject,
				SenderRole:        viewer.StaffScope.PrimaryRole,
				SenderDisplayName: derefString(item.RequestedByAgency),
				SenderAgencyID:    agPtr,
				SenderAgencyLabel: item.RequestedByAgency,
				Body:              "Permintaan Informasi #" + strconv.Itoa(item.SequenceNumber) + ": " + item.Reason,
				StructuredPayload: map[string]any{
					"rfiId":               item.RFIID,
					"sequenceNumber":      item.SequenceNumber,
					"reason":              item.Reason,
					"citizenInstructions": item.CitizenInstructions,
					"dueAt":               item.DueAt,
					"items":               item.Items,
					"status":              item.Status,
				},
				RFIID: &rfiID,
			})
			writeJSON(rw, http.StatusCreated, item)
			return
		}
	}
	writeJSON(rw, http.StatusCreated, rfis[0])
}

func (w *workflow) listComplaintRFIsHandler(rw http.ResponseWriter, r *http.Request) {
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
	if !viewer.IsStaff && viewer.Identity.Subject != ownerSubject {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	rfis, err := w.loadRFIsForComplaint(r.Context(), complaintID, viewer.IsStaff)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	writeJSON(rw, http.StatusOK, map[string]any{"rfis": rfis})
}

func (w *workflow) getRFIHandler(rw http.ResponseWriter, r *http.Request) {
	rfiID := r.PathValue("rfiId")
	if _, err := uuid.Parse(rfiID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var complaintID string
	err := w.db.QueryRow(r.Context(), `SELECT complaint_id::text FROM complaint_rfis WHERE id=$1`, rfiID).Scan(&complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	viewer, _, ownerSubject, _, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if !viewer.IsStaff && viewer.Identity.Subject != ownerSubject {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	rfis, err := w.loadRFIsForComplaint(r.Context(), complaintID, viewer.IsStaff)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	for _, item := range rfis {
		if item.RFIID == rfiID {
			writeJSON(rw, http.StatusOK, item)
			return
		}
	}
	http.NotFound(rw, r)
}

func (w *workflow) saveRFIResponseDraftHandler(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id.AuthorizedParty != "citizenWeb" {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	rfiID := r.PathValue("rfiId")
	if _, err := uuid.Parse(rfiID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var input saveRFIResponseDraftInput
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 65536))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&input); err != nil {
		http.Error(rw, "invalid RFI draft payload", http.StatusBadRequest)
		return
	}

	var complaintID, ownerSubject, rfiStatus string
	var dueAt *time.Time
	err := w.db.QueryRow(r.Context(), `
		SELECT r.complaint_id::text, c.citizenSubject, r.status, r.due_at
		FROM complaint_rfis r
		JOIN laksaComplaints c ON c.id = r.complaint_id
		WHERE r.id = $1`, rfiID).Scan(&complaintID, &ownerSubject, &rfiStatus, &dueAt)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if ownerSubject != id.Subject {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if rfiStatus != "open" && rfiStatus != "follow_up_required" {
		http.Error(rw, "RFI is not open for response", http.StatusConflict)
		return
	}
	if dueAt != nil && time.Now().UTC().After(*dueAt) {
		http.Error(rw, "RFI deadline has expired", http.StatusConflict)
		return
	}

	// Strictly enforce requested field keys only
	allowed := map[string]bool{}
	items, err := w.loadRFIItems(r.Context(), rfiID)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	for _, it := range items {
		allowed[it.FieldKey] = true
	}
	for _, submittedItem := range input.Items {
		if !allowed[submittedItem.FieldKey] {
			http.Error(rw, "field not requested by this RFI: "+submittedItem.FieldKey, http.StatusBadRequest)
			return
		}
		if err := validateCoordinates(submittedItem.ProposedLatitude, submittedItem.ProposedLongitude); err != nil {
			http.Error(rw, err.Error(), http.StatusBadRequest)
			return
		}
	}

	itemsJSON, _ := json.Marshal(input.Items)
	attJSON, _ := json.Marshal(input.AttachmentEvidenceIDs)
	var saved rfiResponseDraftDTO
	var itemsOut, attOut string
	err = w.db.QueryRow(r.Context(), `
		INSERT INTO complaint_rfi_response_drafts (rfi_id, citizen_subject, summary_note, items_json, attachment_evidence_ids, version, updated_at)
		VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, 1, now())
		ON CONFLICT (rfi_id) DO UPDATE SET
			summary_note = EXCLUDED.summary_note,
			items_json = EXCLUDED.items_json,
			attachment_evidence_ids = EXCLUDED.attachment_evidence_ids,
			version = complaint_rfi_response_drafts.version + 1,
			updated_at = now()
		RETURNING rfi_id::text, summary_note, items_json::text, attachment_evidence_ids::text, version, updated_at`,
		rfiID, id.Subject, strings.TrimSpace(input.SummaryNote), string(itemsJSON), string(attJSON),
	).Scan(&saved.RFIID, &saved.SummaryNote, &itemsOut, &attOut, &saved.Version, &saved.UpdatedAt)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	_ = json.Unmarshal([]byte(itemsOut), &saved.Items)
	_ = json.Unmarshal([]byte(attOut), &saved.AttachmentEvidenceIDs)
	writeJSON(rw, http.StatusOK, saved)
}

func (w *workflow) uploadRFIAttachmentHandler(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id.AuthorizedParty != "citizenWeb" {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if w.photos == nil {
		http.Error(rw, "storage unavailable", http.StatusServiceUnavailable)
		return
	}
	rfiID := r.PathValue("rfiId")
	if _, err := uuid.Parse(rfiID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var complaintID, ownerSubject, rfiStatus string
	err := w.db.QueryRow(r.Context(), `
		SELECT r.complaint_id::text, c.citizenSubject, r.status
		FROM complaint_rfis r
		JOIN laksaComplaints c ON c.id = r.complaint_id
		WHERE r.id = $1`, rfiID).Scan(&complaintID, &ownerSubject, &rfiStatus)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if ownerSubject != id.Subject {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if rfiStatus != "open" && rfiStatus != "follow_up_required" {
		http.Error(rw, "RFI is not open for evidence upload", http.StatusConflict)
		return
	}

	r.Body = http.MaxBytesReader(rw, r.Body, maxPhotoBytes+(1<<18))
	if err := r.ParseMultipartForm(maxPhotoBytes + 1<<16); err != nil {
		http.Error(rw, "invalid upload", http.StatusBadRequest)
		return
	}
	defer r.MultipartForm.RemoveAll()
	file, header, err := r.FormFile("file")
	if err != nil {
		file, header, err = r.FormFile("photo")
	}
	if err != nil {
		http.Error(rw, "file field is required", http.StatusBadRequest)
		return
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, maxPhotoBytes+1))
	if err != nil {
		http.Error(rw, "failed to read file", http.StatusBadRequest)
		return
	}
	mime, err := validateUploadedImage(data, true)
	if err != nil {
		http.Error(rw, err.Error(), http.StatusBadRequest)
		return
	}
	evID := uuid.NewString()
	objKey := "rfi/" + rfiID + "/" + evID
	fileName := filepath.Base(strings.TrimSpace(header.Filename))
	if fileName == "" || fileName == "." {
		fileName = "tambahan-rfi"
	}
	sha := sha256Hex(data)
	if err := w.photos.put(r.Context(), objKey, data, mime); err != nil {
		http.Error(rw, "storage unavailable", http.StatusBadGateway)
		return
	}
	var ev evidenceDTO
	err = w.db.QueryRow(r.Context(), `
		INSERT INTO complaint_evidence (
			id, complaint_id, source_type, source_ref_id, object_key, file_name,
			mime_type, size_bytes, sha256_hex, uploaded_by, is_original, is_accepted
		) VALUES ($1, $2, 'rfi_response', $3, $4, $5, $6, $7, $8, $9, false, false)
		RETURNING id::text, source_type, source_ref_id::text, file_name, mime_type, size_bytes, sha256_hex, uploaded_by, is_original, is_accepted, created_at`,
		evID, complaintID, rfiID, objKey, fileName, mime, int64(len(data)), sha, id.Subject,
	).Scan(&ev.EvidenceID, &ev.SourceType, &ev.SourceRefID, &ev.FileName, &ev.MimeType, &ev.SizeBytes, &ev.SHA256Hex, &ev.UploadedBy, &ev.IsOriginal, &ev.IsAccepted, &ev.CreatedAt)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	writeJSON(rw, http.StatusCreated, ev)
}

func (w *workflow) submitRFIResponseHandler(rw http.ResponseWriter, r *http.Request) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok || id.AuthorizedParty != "citizenWeb" {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	rfiID := r.PathValue("rfiId")
	if _, err := uuid.Parse(rfiID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var input submitRFIResponseInput
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 65536))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&input); err != nil {
		http.Error(rw, "invalid RFI response payload", http.StatusBadRequest)
		return
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var complaintID, munID, ownerSubject, rfiStatus string
	var slaInstID *string
	var dueAt *time.Time
	err = tx.QueryRow(r.Context(), `
		SELECT r.complaint_id::text, r.municipality_id::text, c.citizenSubject, r.status, r.sla_instance_id::text, r.due_at
		FROM complaint_rfis r
		JOIN laksaComplaints c ON c.id = r.complaint_id
		WHERE r.id = $1
		FOR UPDATE OF r`, rfiID).Scan(&complaintID, &munID, &ownerSubject, &rfiStatus, &slaInstID, &dueAt)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if ownerSubject != id.Subject {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if !canTransitionRFI(rfiStatus, "responded") {
		http.Error(rw, "RFI cannot accept responses in status "+rfiStatus, http.StatusConflict)
		return
	}
	if dueAt != nil && time.Now().UTC().After(*dueAt) {
		_, _ = tx.Exec(r.Context(), `UPDATE complaint_rfis SET status='expired', updated_at=now() WHERE id=$1`, rfiID)
		_ = tx.Commit(r.Context())
		http.Error(rw, "RFI response deadline has expired", http.StatusConflict)
		return
	}

	requestedItems, err := w.loadRFIItems(r.Context(), rfiID)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	reqByKey := map[string]rfiItemDTO{}
	for _, it := range requestedItems {
		reqByKey[it.FieldKey] = it
	}

	submittedByKey := map[string]rfiResponseDraftItemInput{}
	for _, sub := range input.Items {
		if _, allowed := reqByKey[sub.FieldKey]; !allowed {
			http.Error(rw, "unrequested field in RFI response: "+sub.FieldKey, http.StatusBadRequest)
			return
		}
		if err := validateCoordinates(sub.ProposedLatitude, sub.ProposedLongitude); err != nil {
			http.Error(rw, err.Error(), http.StatusBadRequest)
			return
		}
		if sub.EvidenceID != nil && *sub.EvidenceID != "" {
			var evOwner string
			err := tx.QueryRow(r.Context(), `SELECT uploaded_by FROM complaint_evidence WHERE id=$1 AND complaint_id=$2`, *sub.EvidenceID, complaintID).Scan(&evOwner)
			if err != nil || evOwner != id.Subject {
				http.Error(rw, "invalid evidence reference", http.StatusBadRequest)
				return
			}
		}
		submittedByKey[sub.FieldKey] = sub
	}

	for _, reqIt := range requestedItems {
		if !reqIt.Required {
			continue
		}
		sub, ok := submittedByKey[reqIt.FieldKey]
		hasVal := ok && ((sub.TextValue != nil && strings.TrimSpace(*sub.TextValue) != "") ||
			(sub.ProposedDistrict != nil && strings.TrimSpace(*sub.ProposedDistrict) != "") ||
			(sub.ProposedLatitude != nil && sub.ProposedLongitude != nil) ||
			(sub.EvidenceID != nil && *sub.EvidenceID != ""))
		if !hasVal {
			http.Error(rw, "missing required RFI field: "+reqIt.FieldKey, http.StatusBadRequest)
			return
		}
	}

	var attemptNum int
	_ = tx.QueryRow(r.Context(), `SELECT COALESCE(MAX(attempt_number), 0) + 1 FROM complaint_rfi_responses WHERE rfi_id=$1`, rfiID).Scan(&attemptNum)

	respID := uuid.NewString()
	digestPayload, _ := json.Marshal(input)
	contentSHA := sha256Hex(digestPayload)

	if _, err = tx.Exec(r.Context(), `
		INSERT INTO complaint_rfi_responses (id, rfi_id, complaint_id, attempt_number, citizen_subject, summary_note, content_sha256)
		VALUES ($1,$2,$3,$4,$5,$6,$7)`,
		respID, rfiID, complaintID, attemptNum, id.Subject, strings.TrimSpace(input.SummaryNote), contentSHA,
	); err != nil {
		http.Error(rw, "failed to store RFI response", http.StatusServiceUnavailable)
		return
	}

	for fk, sub := range submittedByKey {
		reqIt := reqByKey[fk]
		var evIDPtr *string
		if sub.EvidenceID != nil && *sub.EvidenceID != "" {
			evIDPtr = sub.EvidenceID
		}
		if _, err = tx.Exec(r.Context(), `
			INSERT INTO complaint_rfi_response_items (
				response_id, rfi_item_id, field_key, text_value,
				proposed_district, proposed_city, proposed_latitude, proposed_longitude, evidence_id
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
			respID, reqIt.ItemID, fk, sub.TextValue,
			sub.ProposedDistrict, sub.ProposedCity, sub.ProposedLatitude, sub.ProposedLongitude, evIDPtr,
		); err != nil {
			http.Error(rw, "failed to store RFI response items", http.StatusServiceUnavailable)
			return
		}
	}

	if _, err = tx.Exec(r.Context(), `UPDATE complaint_rfis SET status='responded', updated_at=now() WHERE id=$1`, rfiID); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	_, _ = tx.Exec(r.Context(), `DELETE FROM complaint_rfi_response_drafts WHERE rfi_id=$1`, rfiID)

	if err = recordAuditEvent(r.Context(), tx, complaintID, "rfi_response", &respID, "rfi_responded",
		id.Subject, "citizen", &munID,
		map[string]any{"rfiId": rfiID, "status": rfiStatus},
		map[string]any{"rfiId": rfiID, "status": "responded", "responseId": respID, "attemptNumber": attemptNum},
		map[string]any{"contentSha256": contentSHA},
	); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	// Complete statutory citizen-response SLA clock if active
	if w.sla != nil && slaInstID != nil {
		_, _, _ = w.sla.applyAction(r.Context(), complaintID, slaActionRequest{
			Action:         "submit_citizen_info",
			Actor:          id.Subject,
			IdempotencyKey: "rfi_response:" + respID,
		})
	}

	rfis, err := w.loadRFIsForComplaint(r.Context(), complaintID, false)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	for _, item := range rfis {
		if item.RFIID == rfiID {
			w.emitSystemMessage(r.Context(), appendMessageParams{
				ComplaintID:          complaintID,
				MunicipalityID:       munID,
				MessageType:          "rfiResponse",
				Visibility:           "public_participants",
				SenderSubject:        id.Subject,
				SenderRole:           "citizen",
				SenderDisplayName:    "Warga Pelapor",
				Body:                 "Jawaban Resmi RFI #" + strconv.Itoa(item.SequenceNumber) + " telah dikirim.",
				StructuredPayload:    map[string]any{"rfiId": rfiID, "rfiResponseId": respID, "attemptNumber": attemptNum, "summaryNote": input.SummaryNote, "items": input.Items},
				RFIID:                &rfiID,
				RFIResponseID:        &respID,
				ReferencedMessageIDs: input.ReferencedMessageIDs,
			})
			writeJSON(rw, http.StatusCreated, item)
			return
		}
	}
	writeJSON(rw, http.StatusCreated, map[string]any{"rfiId": rfiID, "responseId": respID, "status": "responded"})
}

func (w *workflow) reviewRFIHandler(rw http.ResponseWriter, r *http.Request) {
	rfiID := r.PathValue("rfiId")
	if _, err := uuid.Parse(rfiID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var complaintID string
	err := w.db.QueryRow(r.Context(), `SELECT complaint_id::text FROM complaint_rfis WHERE id=$1`, rfiID).Scan(&complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	viewer, munID, _, agencyID, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if err != nil || !viewer.IsStaff {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if err := authorizeStaffComplaintAction(viewer.StaffScope, munID, agencyID, actionReviewRFI); err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	var input reviewRFIInput
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 32768))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&input); err != nil {
		http.Error(rw, "invalid review payload", http.StatusBadRequest)
		return
	}
	if input.Decision != "accepted" && input.Decision != "rejected" && input.Decision != "follow_up_required" {
		http.Error(rw, "decision must be accepted, rejected, or follow_up_required", http.StatusBadRequest)
		return
	}
	input.ReviewNote = strings.TrimSpace(input.ReviewNote)
	if (input.Decision == "rejected" || input.Decision == "follow_up_required") && input.ReviewNote == "" {
		http.Error(rw, "reviewNote is required when rejecting or requesting follow-up", http.StatusBadRequest)
		return
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var rfiStatus string
	err = tx.QueryRow(r.Context(), `SELECT status FROM complaint_rfis WHERE id=$1 FOR UPDATE`, rfiID).Scan(&rfiStatus)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if rfiStatus != "responded" && rfiStatus != "under_review" {
		http.Error(rw, "RFI has no submitted response awaiting review", http.StatusConflict)
		return
	}

	// Load latest immutable citizen response for this RFI
	var latestRespID string
	err = tx.QueryRow(r.Context(), `
		SELECT id::text
		FROM complaint_rfi_responses
		WHERE rfi_id = $1
		ORDER BY attempt_number DESC
		LIMIT 1`, rfiID).Scan(&latestRespID)
	if err != nil {
		http.Error(rw, "response not found", http.StatusConflict)
		return
	}

	itemDecisionMap := map[string]reviewRFIItemDecisionInput{}
	for _, d := range input.ItemDecisions {
		if d.Decision != "accepted" && d.Decision != "rejected" {
			http.Error(rw, "item decision must be accepted or rejected", http.StatusBadRequest)
			return
		}
		itemDecisionMap[d.ResponseItemID] = d
	}

	type respItemRow struct {
		id, fk     string
		textVal    *string
		dist, city *string
		lat, lng   *float64
		evidenceID *string
	}
	iRows, err := tx.Query(r.Context(), `
		SELECT id::text, field_key, text_value, proposed_district, proposed_city,
		       proposed_latitude, proposed_longitude, evidence_id::text
		FROM complaint_rfi_response_items
		WHERE response_id = $1`, latestRespID)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	var respItems []respItemRow
	for iRows.Next() {
		var rItem respItemRow
		if err := iRows.Scan(&rItem.id, &rItem.fk, &rItem.textVal, &rItem.dist, &rItem.city, &rItem.lat, &rItem.lng, &rItem.evidenceID); err != nil {
			iRows.Close()
			http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
			return
		}
		respItems = append(respItems, rItem)
	}
	iRows.Close()

	var currentVersion int
	var effTitle, effDesc, effDist, effCity string
	var effLat, effLng *float64
	if err = tx.QueryRow(r.Context(), `
		SELECT effective_context_version, effective_title, effective_description,
		       effective_district, effective_city, effective_latitude, effective_longitude
		FROM laksaComplaints
		WHERE id = $1
		FOR UPDATE`, complaintID).Scan(&currentVersion, &effTitle, &effDesc, &effDist, &effCity, &effLat, &effLng); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	acceptedAny := false
	nextVersion := currentVersion
	now := time.Now().UTC()

	for _, rItem := range respItems {
		decision := input.Decision
		reason := input.ReviewNote
		if override, ok := itemDecisionMap[rItem.id]; ok {
			decision = override.Decision
			if strings.TrimSpace(override.Reason) != "" {
				reason = strings.TrimSpace(override.Reason)
			}
		} else if input.Decision == "follow_up_required" {
			decision = "rejected"
		}

		if decision == "accepted" {
			if !acceptedAny {
				acceptedAny = true
				nextVersion = currentVersion + 1
			}
			// Clear active flag before insert, then link superseded_by_amendment_id after newAmendID exists.
			var prevActiveID string
			err = tx.QueryRow(r.Context(), `
				SELECT id::text
				FROM complaint_amendments
				WHERE complaint_id = $1 AND field_key = $2 AND is_active_for_field = true
				FOR UPDATE`, complaintID, rItem.fk).Scan(&prevActiveID)
			if err != nil && !errors.Is(err, pgx.ErrNoRows) {
				http.Error(rw, "failed to check prior amendment", http.StatusServiceUnavailable)
				return
			}
			newAmendID := uuid.NewString()
			if prevActiveID != "" {
				if _, err = tx.Exec(r.Context(), `
					UPDATE complaint_amendments
					SET is_active_for_field = false
					WHERE id = $1`, prevActiveID); err != nil {
					http.Error(rw, "failed to deactivate prior amendment", http.StatusServiceUnavailable)
					return
				}
			}
			isSingleField := rItem.fk == "narrative_clarification" || rItem.fk == "incident_location" || rItem.fk == "incident_details"
			if _, err = tx.Exec(r.Context(), `
				INSERT INTO complaint_amendments (
					id, complaint_id, rfi_id, response_id, response_item_id, field_key,
					review_decision, review_reason, text_value,
					proposed_district, proposed_city, proposed_latitude, proposed_longitude,
					proposed_incident_location, evidence_id, is_active_for_field,
					decided_by_subject, decided_at, context_version
				) VALUES (
					$1,$2,$3,$4,$5,$6,
					'accepted',$7,$8,
					$9,$10,$11,$12,
					CASE WHEN $11::double precision IS NOT NULL AND $12::double precision IS NOT NULL
					     THEN ST_SetSRID(ST_MakePoint($12::double precision, $11::double precision), 4326)::geography
					     ELSE NULL END,
					$13,$14,$15,$16,$17
				)`,
				newAmendID, complaintID, rfiID, latestRespID, rItem.id, rItem.fk,
				reason, rItem.textVal, rItem.dist, rItem.city, rItem.lat, rItem.lng,
				rItem.evidenceID, isSingleField, viewer.Identity.Subject, now, nextVersion,
			); err != nil {
				http.Error(rw, "failed to record amendment", http.StatusServiceUnavailable)
				return
			}
			if prevActiveID != "" {
				if _, err = tx.Exec(r.Context(), `
					UPDATE complaint_amendments
					SET superseded_by_amendment_id = $2
					WHERE id = $1`, prevActiveID, newAmendID); err != nil {
					http.Error(rw, "failed to link superseded amendment", http.StatusServiceUnavailable)
					return
				}
			}
			if rItem.evidenceID != nil {
				_, _ = tx.Exec(r.Context(), `UPDATE complaint_evidence SET is_accepted = true WHERE id = $1`, *rItem.evidenceID)
			}
			if rItem.fk == "incident_location" {
				if rItem.dist != nil && strings.TrimSpace(*rItem.dist) != "" {
					effDist = strings.TrimSpace(*rItem.dist)
				}
				if rItem.city != nil && strings.TrimSpace(*rItem.city) != "" {
					effCity = strings.TrimSpace(*rItem.city)
				}
				if rItem.lat != nil && rItem.lng != nil {
					effLat = rItem.lat
					effLng = rItem.lng
				}
			}
		} else {
			if _, err = tx.Exec(r.Context(), `
				INSERT INTO complaint_amendments (
					complaint_id, rfi_id, response_id, response_item_id, field_key,
					review_decision, review_reason, text_value,
					proposed_district, proposed_city, proposed_latitude, proposed_longitude,
					evidence_id, is_active_for_field, decided_by_subject, decided_at, context_version
				) VALUES ($1,$2,$3,$4,$5,'rejected',$6,$7,$8,$9,$10,$11,$12,false,$13,$14,NULL)`,
				complaintID, rfiID, latestRespID, rItem.id, rItem.fk,
				reason, rItem.textVal, rItem.dist, rItem.city, rItem.lat, rItem.lng,
				rItem.evidenceID, viewer.Identity.Subject, now,
			); err != nil {
				http.Error(rw, "failed to record rejected amendment", http.StatusServiceUnavailable)
				return
			}
		}
	}

	var reclassJobID string
	if acceptedAny {
		// Recompute deterministic effective context version
		amendSummary, _ := w.loadAcceptedAmendmentSnapshots(r.Context(), tx, complaintID)
		amendJSON, _ := json.Marshal(amendSummary)
		evIDsJSON, _ := json.Marshal(w.loadAcceptedEvidenceIDs(r.Context(), tx, complaintID))
		ctxSHA := computeContextDigest(complaintID, nextVersion, effTitle, effDesc, effDist, effCity, effLat, effLng, amendSummary)
		var reviewedChatJSON string
		if err = tx.QueryRow(r.Context(), `SELECT array_to_json(reviewed_chat_ids)::text FROM complaint_context_versions WHERE complaint_id=$1 AND version=$2`, complaintID, currentVersion).Scan(&reviewedChatJSON); err != nil {
			http.Error(rw, "failed to load reviewed chat context", http.StatusServiceUnavailable)
			return
		}
		if reviewedChatJSON != "[]" {
			ctxSHA = sha256Hex([]byte(ctxSHA + ":" + reviewedChatJSON))
		}

		if _, err = tx.Exec(r.Context(), `
			INSERT INTO complaint_context_versions (
				complaint_id, version, source_event, source_ref_id,
				effective_title, effective_description, effective_district, effective_city,
				effective_latitude, effective_longitude, effective_incident_location,
				accepted_amendments_json, accepted_evidence_ids, context_sha256, created_by, created_at, reviewed_chat_ids
			) VALUES (
				$1,$2,'accepted_rfi_amendment',$3,
				$4,$5,$6,$7,$8,$9,
				CASE WHEN $8::double precision IS NOT NULL AND $9::double precision IS NOT NULL
				     THEN ST_SetSRID(ST_MakePoint($9::double precision, $8::double precision), 4326)::geography
				     ELSE NULL END,
				$10::jsonb, $11::jsonb, $12, $13, $14,
				COALESCE((SELECT reviewed_chat_ids FROM complaint_context_versions WHERE complaint_id=$1 AND version=$2-1), '{}')
			)`,
			complaintID, nextVersion, rfiID,
			effTitle, effDesc, effDist, effCity, effLat, effLng,
			string(amendJSON), string(evIDsJSON), ctxSHA, viewer.Identity.Subject, now,
		); err != nil {
			http.Error(rw, "failed to store effective context version", http.StatusServiceUnavailable)
			return
		}

		// Mark prior predictions stale when effective context changes (never delete predictions)
		_, _ = tx.Exec(r.Context(), `
			UPDATE complaint_predictions
			SET is_stale = true, stale_marked_at = now()
			WHERE complaint_id = $1 AND context_version < $2 AND is_stale = false`, complaintID, nextVersion)
		_, _ = tx.Exec(r.Context(), `
			UPDATE complaint_inference_jobs
			SET status = 'stale', updated_at = now()
			WHERE complaint_id = $1 AND context_version < $2 AND status IN ('queued','retrying','running')`, complaintID, nextVersion)

		_, _ = tx.Exec(r.Context(), `
			UPDATE laksaComplaints
			SET effective_context_version = $2,
			    effective_district = $3,
			    effective_city = $4,
			    effective_latitude = $5,
			    effective_longitude = $6,
			    effective_incident_location = CASE WHEN $5::double precision IS NOT NULL AND $6::double precision IS NOT NULL
			                                       THEN ST_SetSRID(ST_MakePoint($6::double precision, $5::double precision), 4326)::geography
			                                       ELSE effective_incident_location END,
			    updatedAt = now()
			WHERE id = $1`, complaintID, nextVersion, effDist, effCity, effLat, effLng)

		// Enqueue reclassification unless explicitly disabled
		shouldReclassify := true
		if input.TriggerReclassification != nil {
			shouldReclassify = *input.TriggerReclassification
		}
		if shouldReclassify {
			reqID := uuid.NewString()
			_ = tx.QueryRow(r.Context(), `
				INSERT INTO complaint_inference_jobs (
					request_id, complaint_id, context_version, trigger_type, requested_by_subject, status
				) VALUES ($1, $2, $3, 'accepted_rfi_amendment', $4, 'queued')
				RETURNING id::text`,
				reqID, complaintID, nextVersion, viewer.Identity.Subject,
			).Scan(&reclassJobID)
		}
	}

	targetRFIStatus := input.Decision
	if _, err = tx.Exec(r.Context(), `
		UPDATE complaint_rfis
		SET status = $2, reviewed_by_subject = $3, reviewed_at = $4, review_note = $5, updated_at = $4
		WHERE id = $1`,
		rfiID, targetRFIStatus, viewer.Identity.Subject, now, input.ReviewNote,
	); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	// Recompute active RFI count accurately
	_, _ = tx.Exec(r.Context(), `
		UPDATE laksaComplaints
		SET active_rfi_count = (
			SELECT COUNT(*) FROM complaint_rfis
			WHERE complaint_id = $1 AND status IN ('open', 'responded', 'under_review', 'follow_up_required')
		),
		updatedAt = now()
		WHERE id = $1`, complaintID)

	if err = recordAuditEvent(r.Context(), tx, complaintID, "rfi", &rfiID, "rfi_reviewed",
		viewer.Identity.Subject, viewer.StaffScope.PrimaryRole, &munID,
		map[string]any{"rfiId": rfiID, "status": rfiStatus},
		map[string]any{"rfiId": rfiID, "status": targetRFIStatus, "effectiveContextVersion": nextVersion, "reclassificationJobId": reclassJobID},
		map[string]any{"reviewNote": input.ReviewNote},
	); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	if reclassJobID != "" && w.redis != nil {
		_ = w.enqueueInferenceJob(r.Context(), reclassJobID)
	}

	rfis, err := w.loadRFIsForComplaint(r.Context(), complaintID, true)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	var reviewed *rfiDTO
	for i := range rfis {
		if rfis[i].RFIID == rfiID {
			reviewed = &rfis[i]
			break
		}
	}
	rfiMsgType := "rfiAccepted"
	rfiMsgBody := "Jawaban RFI diterima ke Konteks Efektif (v" + strconv.Itoa(nextVersion) + ")."
	if input.Decision == "rejected" {
		rfiMsgType = "rfiRejected"
		rfiMsgBody = "Jawaban RFI ditolak: " + input.ReviewNote
	} else if input.Decision == "follow_up_required" {
		rfiMsgType = "rfiFollowUp"
		rfiMsgBody = "RFI memerlukan klarifikasi lanjutan: " + input.ReviewNote
	}
	w.emitSystemMessage(r.Context(), appendMessageParams{
		ComplaintID:       complaintID,
		MunicipalityID:    munID,
		MessageType:       rfiMsgType,
		Visibility:        "public_participants",
		SenderSubject:     viewer.Identity.Subject,
		SenderRole:        viewer.StaffScope.PrimaryRole,
		SenderDisplayName: "Petugas Peninjau",
		Body:              rfiMsgBody,
		StructuredPayload: map[string]any{"rfiId": rfiID, "decision": input.Decision, "reviewNote": input.ReviewNote, "effectiveContextVersion": nextVersion, "reclassificationJobId": reclassJobID},
		RFIID:             &rfiID,
	})
	writeJSON(rw, http.StatusOK, map[string]any{
		"rfi":                     reviewed,
		"effectiveContextVersion": nextVersion,
		"reclassificationJobId":   reclassJobID,
	})
}

func (w *workflow) cancelRFIHandler(rw http.ResponseWriter, r *http.Request) {
	rfiID := r.PathValue("rfiId")
	if _, err := uuid.Parse(rfiID); err != nil {
		http.NotFound(rw, r)
		return
	}
	var complaintID string
	err := w.db.QueryRow(r.Context(), `SELECT complaint_id::text FROM complaint_rfis WHERE id=$1`, rfiID).Scan(&complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return
	}
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	viewer, munID, _, agencyID, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if err != nil || !viewer.IsStaff {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}
	if err := authorizeStaffComplaintAction(viewer.StaffScope, munID, agencyID, actionCancelRFI); err != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return
	}

	var input struct {
		Reason string `json:"reason"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 4096))
	_ = dec.Decode(&input)
	reason := strings.TrimSpace(input.Reason)
	if reason == "" {
		reason = "Dibatalkan oleh petugas"
	}

	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	defer tx.Rollback(r.Context())

	var prevStatus string
	err = tx.QueryRow(r.Context(), `SELECT status FROM complaint_rfis WHERE id=$1 FOR UPDATE`, rfiID).Scan(&prevStatus)
	if err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	if !canTransitionRFI(prevStatus, "cancelled") {
		http.Error(rw, "RFI cannot be cancelled in status "+prevStatus, http.StatusConflict)
		return
	}
	if _, err = tx.Exec(r.Context(), `
		UPDATE complaint_rfis
		SET status='cancelled', cancelled_by_subject=$2, cancelled_at=now(), cancel_reason=$3, updated_at=now()
		WHERE id=$1`, rfiID, viewer.Identity.Subject, reason); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}
	var remainingActiveRFIs int
	if err = tx.QueryRow(r.Context(), `
		UPDATE laksaComplaints
		SET active_rfi_count = (
			SELECT COUNT(*) FROM complaint_rfis
			WHERE complaint_id = $1 AND status IN ('open', 'responded', 'under_review', 'follow_up_required')
		), updatedAt=now()
		WHERE id=$1
		RETURNING active_rfi_count`, complaintID).Scan(&remainingActiveRFIs); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	_ = recordAuditEvent(r.Context(), tx, complaintID, "rfi", &rfiID, "rfi_cancelled",
		viewer.Identity.Subject, viewer.StaffScope.PrimaryRole, &munID,
		map[string]any{"status": prevStatus}, map[string]any{"status": "cancelled"},
		map[string]any{"reason": reason},
	)
	if err = tx.Commit(r.Context()); err != nil {
		http.Error(rw, "service unavailable", http.StatusServiceUnavailable)
		return
	}

	if w.sla != nil && remainingActiveRFIs == 0 {
		_, _, _ = w.sla.applyAction(r.Context(), complaintID, slaActionRequest{
			Action:         "cancel_citizen_info",
			Reason:         reason,
			Actor:          viewer.Identity.Subject,
			IdempotencyKey: "rfi_cancel:" + rfiID,
		})
	}
	writeJSON(rw, http.StatusOK, map[string]any{"rfiId": rfiID, "status": "cancelled"})
}

func (w *workflow) loadAcceptedAmendmentSnapshots(ctx context.Context, tx pgx.Tx, complaintID string) ([]map[string]any, error) {
	rows, err := tx.Query(ctx, `
		SELECT field_key, text_value, proposed_district, proposed_city,
		       proposed_latitude, proposed_longitude, evidence_id::text, decided_at
		FROM complaint_amendments
		WHERE complaint_id = $1 AND review_decision = 'accepted'
		  AND (is_active_for_field = true OR field_key IN ('additional_photo', 'missing_document', 'other'))
		ORDER BY decided_at ASC`, complaintID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var fk string
		var tv, pd, pc, evID *string
		var plat, plng *float64
		var dt time.Time
		if err := rows.Scan(&fk, &tv, &pd, &pc, &plat, &plng, &evID, &dt); err != nil {
			return nil, err
		}
		val := ""
		if tv != nil && strings.TrimSpace(*tv) != "" {
			val = strings.TrimSpace(*tv)
		} else if pd != nil || pc != nil {
			val = strings.Trim(strings.Join([]string{derefString(pd), derefString(pc)}, ", "), ", ")
		} else if evID != nil {
			val = "Lampiran bukti tambahan terverifikasi"
		}
		out = append(out, map[string]any{
			"fieldKey":          fk,
			"value":             val,
			"proposedDistrict":  pd,
			"proposedCity":      pc,
			"proposedLatitude":  plat,
			"proposedLongitude": plng,
			"evidenceId":        evID,
			"acceptedAt":        dt.UTC().Format(time.RFC3339),
		})
	}
	return out, rows.Err()
}

func (w *workflow) loadAcceptedEvidenceIDs(ctx context.Context, tx pgx.Tx, complaintID string) []string {
	rows, err := tx.Query(ctx, `SELECT id::text FROM complaint_evidence WHERE complaint_id=$1 AND is_accepted=true ORDER BY created_at ASC`, complaintID)
	if err != nil {
		return []string{}
	}
	defer rows.Close()
	ids := []string{}
	for rows.Next() {
		var id string
		if rows.Scan(&id) == nil {
			ids = append(ids, id)
		}
	}
	return ids
}

func derefString(p *string) string {
	if p == nil {
		return ""
	}
	return strings.TrimSpace(*p)
}
