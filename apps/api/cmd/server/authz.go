package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const tngMunicipalityUUID = "00000000-0000-0000-0000-000000000001"

type staffScope struct {
	Subject          string
	Roles            map[string]bool
	PrimaryRole      string
	AgencyID         string
	AgencyLabel      string
	MunicipalityCode string
	MunicipalityID   string
	AccountStatus    string
	HasProfile       bool
}

func (s *staffScope) hasAnyRole(targets ...string) bool {
	for _, r := range targets {
		if s.Roles[r] {
			return true
		}
	}
	return false
}

func (w *workflow) loadStaffScope(ctx context.Context, id *identity) (*staffScope, error) {
	if id == nil || id.AuthorizedParty != "internalWeb" {
		return nil, errors.New("not internal identity")
	}
	scope := &staffScope{
		Subject: id.Subject,
		Roles:   map[string]bool{},
	}
	for _, r := range id.RealmAccess.Roles {
		scope.Roles[r] = true
	}
	for _, preferred := range []string{"admin", "operator", "opdStaff"} {
		if scope.Roles[preferred] {
			scope.PrimaryRole = preferred
			break
		}
	}
	if scope.PrimaryRole == "" {
		return nil, errors.New("no staff role")
	}

	var agencyID, agencyLabel, munCode, accStatus string
	err := w.db.QueryRow(ctx, `
		SELECT COALESCE(gp.agency_id::text, ''), COALESCE(a.label, ''), gp.municipality_code, gp.account_status
		FROM government_operator_profiles gp
		LEFT JOIN laksaAgencies a ON a.id = gp.agency_id
		WHERE gp.identity_subject = $1`, id.Subject).Scan(&agencyID, &agencyLabel, &munCode, &accStatus)
	if err == nil {
		scope.HasProfile = true
		scope.AgencyID = agencyID
		scope.AgencyLabel = agencyLabel
		scope.MunicipalityCode = munCode
		scope.AccountStatus = accStatus
		if munUUID, ok := municipalityCodeToUUID(munCode); ok {
			scope.MunicipalityID = munUUID
		}
		if accStatus != "active" && accStatus != "pending_onboarding" {
			return nil, errors.New("staff account is not active")
		}
		return scope, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	// Operators/admins without an onboarding row yet can still act within default municipality when permitted by Keycloak role,
	// whereas opdStaff MUST have an active affiliated agency profile to claim/act on agency complaints.
	scope.MunicipalityID = w.municipalityId
	scope.MunicipalityCode = municipalityUUIDToCode(w.municipalityId)
	return scope, nil
}

type staffAction string

const (
	actionViewComplaint          staffAction = "view_complaint"
	actionVerifyComplaint        staffAction = "verify_complaint"
	actionRejectComplaint        staffAction = "reject_complaint"
	actionIssueRFI               staffAction = "issue_rfi"
	actionReviewRFI              staffAction = "review_rfi"
	actionCancelRFI              staffAction = "cancel_rfi"
	actionTriggerReclassify      staffAction = "trigger_reclassify"
	actionConfirmClassification  staffAction = "confirm_classification"
	actionOverrideClassification staffAction = "override_classification"
	actionAssignOPD              staffAction = "assign_opd"
	actionAcceptAssignment       staffAction = "accept_assignment"
	actionReturnAssignment       staffAction = "return_assignment"
	actionSubmitResolution       staffAction = "submit_resolution"
	actionVerifyResolution       staffAction = "verify_resolution"
)

func authorizeStaffComplaintAction(scope *staffScope, complaintMunicipalityID string, assignedAgencyID *string, action staffAction) error {
	if scope == nil {
		return errUnauthorizedAction
	}
	// Admins retain cross-municipality override only if they have admin role AND active account;
	// otherwise enforce strict municipality isolation.
	if !scope.Roles["admin"] && scope.MunicipalityID != "" && complaintMunicipalityID != "" && scope.MunicipalityID != complaintMunicipalityID {
		return errUnauthorizedAction
	}

	isOperatorOrAdmin := scope.hasAnyRole("operator", "admin")
	isOPD := scope.Roles["opdStaff"]

	switch action {
	case actionViewComplaint:
		if isOperatorOrAdmin {
			return nil
		}
		if isOPD && scope.AgencyID != "" && assignedAgencyID != nil && *assignedAgencyID == scope.AgencyID {
			return nil
		}
		return errUnauthorizedAction

	case actionVerifyComplaint, actionRejectComplaint, actionConfirmClassification, actionOverrideClassification, actionAssignOPD, actionVerifyResolution:
		// Under Tangerang centralized governance (and default municipal policy), disposition/verification/assignment belong exclusively to operators/admins.
		if isOperatorOrAdmin {
			return nil
		}
		return errUnauthorizedAction

	case actionAcceptAssignment, actionReturnAssignment, actionSubmitResolution:
		// OPD staff act only on complaints assigned to their own agency. Admins may intervene if explicitly needed, operators cannot accept/return for an OPD.
		if isOPD && scope.AgencyID != "" && assignedAgencyID != nil && *assignedAgencyID == scope.AgencyID {
			return nil
		}
		if scope.Roles["admin"] {
			return nil
		}
		return errUnauthorizedAction

	case actionIssueRFI, actionReviewRFI, actionCancelRFI, actionTriggerReclassify:
		if isOperatorOrAdmin {
			return nil
		}
		if isOPD && scope.AgencyID != "" && assignedAgencyID != nil && *assignedAgencyID == scope.AgencyID {
			return nil
		}
		return errUnauthorizedAction

	default:
		return errUnauthorizedAction
	}
}

type complaintViewer struct {
	Identity       *identity
	IsStaff        bool
	StaffScope     *staffScope
	CitizenSubject string
}

func (w *workflow) authorizeComplaintViewer(ctx context.Context, r *http.Request, complaintID string) (*complaintViewer, string, string, *string, error) {
	id, ok := r.Context().Value(identityKey{}).(*identity)
	if !ok {
		return nil, "", "", nil, errors.New("unauthorized")
	}
	var ownerSubject, munID string
	var agencyID *string
	var isPublic bool
	err := w.db.QueryRow(ctx, `
		SELECT citizenSubject, municipalityId::text, agencyId::text, isPublic
		FROM laksaComplaints
		WHERE id = $1`, complaintID).Scan(&ownerSubject, &munID, &agencyID, &isPublic)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, "", "", nil, pgx.ErrNoRows
	}
	if err != nil {
		return nil, "", "", nil, err
	}

	if id.AuthorizedParty == "internalWeb" {
		scope, err := w.loadStaffScope(ctx, id)
		if err != nil {
			return nil, "", "", nil, errUnauthorizedAction
		}
		if err := authorizeStaffComplaintAction(scope, munID, agencyID, actionViewComplaint); err != nil {
			return nil, "", "", nil, err
		}
		return &complaintViewer{Identity: id, IsStaff: true, StaffScope: scope, CitizenSubject: ownerSubject}, munID, ownerSubject, agencyID, nil
	}

	if id.AuthorizedParty == "citizenWeb" {
		if ownerSubject != id.Subject && !isPublic {
			return nil, "", "", nil, errUnauthorizedAction
		}
		return &complaintViewer{Identity: id, IsStaff: false, CitizenSubject: ownerSubject}, munID, ownerSubject, agencyID, nil
	}

	return nil, "", "", nil, errUnauthorizedAction
}

func (w *workflow) checkReclassificationRateLimit(ctx context.Context, complaintID, actorSubject string) error {
	if w.redis == nil {
		return nil
	}
	key := fmt.Sprintf("laksa:reclass_limit:%s:%s", complaintID, strings.TrimSpace(actorSubject))
	count, err := w.redis.Incr(ctx, key).Result()
	if err != nil {
		return nil // fail-open if transient redis issue; DB outbox still guards workload
	}
	if count == 1 {
		_ = w.redis.Expire(ctx, key, 15*time.Minute).Err()
	}
	if count > 5 {
		return errors.New("reclassification rate limit exceeded; please wait before retrying")
	}
	return nil
}
