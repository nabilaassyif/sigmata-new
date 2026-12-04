package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	stagePendingVerification    = "pending_verification"
	stagePendingDisposition     = "pending_disposition"
	stagePendingOPDAcceptance   = "pending_opd_acceptance"
	stageInProgress             = "in_progress"
	stagePendingResolutionReview = "pending_resolution_review"
	stageResolved               = "resolved"
	stageClosed                 = "closed"
	stageRejected               = "rejected"
)

var allowedRFIFieldKeys = map[string]string{
	"narrative_clarification": "Klarifikasi Narasi Laporan",
	"incident_location":       "Koreksi Lokasi Kejadian",
	"incident_details":        "Detail Kejadian Tambahan",
	"additional_photo":        "Foto Bukti Tambahan",
	"missing_document":        "Dokumen Pendukung yang Kurang",
	"other":                   "Informasi Lainnya",
}

var validWorkflowTransitions = map[string]map[string]bool{
	stagePendingVerification: {
		stagePendingDisposition: true,
		stageRejected:           true,
	},
	stagePendingDisposition: {
		stagePendingOPDAcceptance: true,
		stageRejected:             true,
	},
	stagePendingOPDAcceptance: {
		stageInProgress:         true,
		stagePendingDisposition: true, // OPD returned incorrect assignment
	},
	stageInProgress: {
		stagePendingResolutionReview: true,
		stagePendingDisposition:      true, // Escalated/returned
	},
	stagePendingResolutionReview: {
		stageResolved:           true,
		stageInProgress:         true, // Revision requested
		stagePendingDisposition: true,
	},
	stageResolved: {
		stageClosed: true,
	},
	stageClosed:   {},
	stageRejected: {},
}

func canTransitionWorkflow(fromStage, toStage string) bool {
	if fromStage == toStage {
		return true
	}
	next, ok := validWorkflowTransitions[fromStage]
	if !ok {
		return false
	}
	return next[toStage]
}

var validRFITransitions = map[string]map[string]bool{
	"open": {
		"responded": true,
		"expired":   true,
		"cancelled": true,
	},
	"follow_up_required": {
		"open":      true,
		"responded": true,
		"expired":   true,
		"cancelled": true,
	},
	"responded": {
		"under_review":       true,
		"accepted":           true,
		"rejected":           true,
		"follow_up_required": true,
	},
	"under_review": {
		"accepted":           true,
		"rejected":           true,
		"follow_up_required": true,
	},
}

func canTransitionRFI(fromStatus, toStatus string) bool {
	next, ok := validRFITransitions[fromStatus]
	if !ok {
		return false
	}
	return next[toStatus]
}

func sha256Hex(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func computeSubmissionDigest(complaintID, citizenSubject, title, desc, district, city string, lat, lng *float64, photoSHA string) string {
	payload, _ := json.Marshal(map[string]any{
		"complaintId":    complaintID,
		"citizenSubject": citizenSubject,
		"title":          title,
		"description":    desc,
		"district":       district,
		"city":           city,
		"latitude":       lat,
		"longitude":      lng,
		"photoSha256":    photoSHA,
	})
	return sha256Hex(payload)
}

func computeContextDigest(complaintID string, version int, title, desc, district, city string, lat, lng *float64, amendments any) string {
	payload, _ := json.Marshal(map[string]any{
		"complaintId": complaintID,
		"version":     version,
		"title":       title,
		"description": desc,
		"district":    district,
		"city":        city,
		"latitude":    lat,
		"longitude":   lng,
		"amendments":  amendments,
	})
	return sha256Hex(payload)
}

type queryRower interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

type execer interface {
	Exec(ctx context.Context, sql string, args ...any) (any, error)
}

func nextOfficialNumber(ctx context.Context, q queryRower, now time.Time) (string, error) {
	var seq int64
	if err := q.QueryRow(ctx, `SELECT nextval('complaint_official_number_seq')`).Scan(&seq); err != nil {
		return "", err
	}
	return fmt.Sprintf("LKS-%04d-%06d", now.In(jakartaLocation()).Year(), seq), nil
}

func recordAuditEvent(ctx context.Context, tx pgx.Tx, complaintID, entityType string, entityID *string, eventType, actorSubject, actorRole string, municipalityID *string, prevState, newState, metadata any) error {
	var prevJSON, newJSON *string
	if prevState != nil {
		b, _ := json.Marshal(prevState)
		s := string(b)
		prevJSON = &s
	}
	if newState != nil {
		b, _ := json.Marshal(newState)
		s := string(b)
		newJSON = &s
	}
	metaBytes, _ := json.Marshal(metadata)
	if len(metaBytes) == 0 {
		metaBytes = []byte("{}")
	}
	_, err := tx.Exec(ctx, `
		INSERT INTO complaint_audit_events (
			complaint_id, entity_type, entity_id, event_type,
			actor_subject, actor_role, municipality_id,
			previous_state, new_state, metadata
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10::jsonb)`,
		complaintID, entityType, entityID, eventType,
		actorSubject, actorRole, municipalityID,
		prevJSON, newJSON, string(metaBytes),
	)
	return err
}

func municipalityCodeToUUID(code string) (string, bool) {
	switch code {
	case "36.71":
		return "00000000-0000-0000-0000-000000000001", true
	case "34.71":
		return "00000000-0000-0000-0000-000000000002", true
	default:
		return "", false
	}
}

func municipalityUUIDToCode(id string) string {
	switch id {
	case "00000000-0000-0000-0000-000000000001":
		return "36.71"
	case "00000000-0000-0000-0000-000000000002":
		return "34.71"
	default:
		return ""
	}
}

// Shared DTOs

type draftDTO struct {
	DraftID              string               `json:"draftId"`
	CitizenSubject       string               `json:"citizenSubject"`
	MunicipalityID       string               `json:"municipalityId"`
	Title                string               `json:"title"`
	Description          string               `json:"description"`
	CitizenCategory      *string              `json:"citizenCategory"`
	District             string               `json:"district"`
	City                 string               `json:"city"`
	Latitude             *float64             `json:"latitude"`
	Longitude            *float64             `json:"longitude"`
	IsPublic             bool                 `json:"isPublic"`
	ComplaintType        string               `json:"complaintType"`
	Version              int                  `json:"version"`
	Status               string               `json:"status"`
	SubmittedComplaintID *string              `json:"submittedComplaintId,omitempty"`
	Attachments          []draftAttachmentDTO `json:"attachments"`
	CreatedAt            time.Time            `json:"createdAt"`
	UpdatedAt            time.Time            `json:"updatedAt"`
}

type draftAttachmentDTO struct {
	AttachmentID string    `json:"attachmentId"`
	DraftID      string    `json:"draftId"`
	FileName     string    `json:"fileName"`
	MimeType     string    `json:"mimeType"`
	SizeBytes    int64     `json:"sizeBytes"`
	SHA256Hex    string    `json:"sha256Hex"`
	CreatedAt    time.Time `json:"createdAt"`
}

type evidenceDTO struct {
	EvidenceID string    `json:"evidenceId"`
	SourceType string    `json:"sourceType"`
	SourceRefID *string  `json:"sourceRefId,omitempty"`
	FileName   string    `json:"fileName"`
	MimeType   string    `json:"mimeType"`
	SizeBytes  int64     `json:"sizeBytes"`
	SHA256Hex  string    `json:"sha256Hex"`
	UploadedBy string    `json:"uploadedBy"`
	IsOriginal bool      `json:"isOriginal"`
	IsAccepted bool      `json:"isAccepted"`
	CreatedAt  time.Time `json:"createdAt"`
}

type originalSubmissionDTO struct {
	ComplaintID             string        `json:"complaintId"`
	OfficialNumber          string        `json:"officialNumber"`
	DraftID                 *string       `json:"draftId,omitempty"`
	CitizenSubject          string        `json:"citizenSubject"`
	MunicipalityID          string        `json:"municipalityId"`
	Title                   string        `json:"title"`
	Description             string        `json:"description"`
	District                string        `json:"district"`
	City                    string        `json:"city"`
	Latitude                *float64      `json:"latitude"`
	Longitude               *float64      `json:"longitude"`
	CitizenCategory         *string       `json:"citizenCategory,omitempty"`
	IsPublic                bool          `json:"isPublic"`
	ComplaintType           string        `json:"complaintType"`
	SubmissionVersion       int           `json:"submissionVersion"`
	ContentSHA256           string        `json:"contentSha256"`
	ReconstructedFromLegacy bool          `json:"reconstructedFromLegacy"`
	SubmittedAt             time.Time     `json:"submittedAt"`
	Evidence                []evidenceDTO `json:"evidence"`
}

type amendmentDTO struct {
	AmendmentID       string     `json:"amendmentId"`
	RFIID             string     `json:"rfiId"`
	ResponseID        string     `json:"responseId"`
	ResponseItemID    string     `json:"responseItemId"`
	FieldKey          string     `json:"fieldKey"`
	ReviewDecision    string     `json:"reviewDecision"`
	ReviewReason      *string    `json:"reviewReason,omitempty"`
	TextValue         *string    `json:"textValue,omitempty"`
	ProposedDistrict  *string    `json:"proposedDistrict,omitempty"`
	ProposedCity      *string    `json:"proposedCity,omitempty"`
	ProposedLatitude  *float64   `json:"proposedLatitude,omitempty"`
	ProposedLongitude *float64   `json:"proposedLongitude,omitempty"`
	EvidenceID        *string    `json:"evidenceId,omitempty"`
	IsActiveForField  bool       `json:"isActiveForField"`
	DecidedBySubject  string     `json:"decidedBySubject"`
	DecidedAt         time.Time  `json:"decidedAt"`
	ContextVersion    *int       `json:"contextVersion,omitempty"`
}

type contextVersionDTO struct {
	Version              int            `json:"version"`
	SourceEvent          string         `json:"sourceEvent"`
	EffectiveTitle       string         `json:"effectiveTitle"`
	EffectiveDescription string         `json:"effectiveDescription"`
	EffectiveDistrict    string         `json:"effectiveDistrict"`
	EffectiveCity        string         `json:"effectiveCity"`
	EffectiveLatitude    *float64       `json:"effectiveLatitude"`
	EffectiveLongitude   *float64       `json:"effectiveLongitude"`
	ContextSHA256        string         `json:"contextSha256"`
	CreatedBy            string         `json:"createdBy"`
	CreatedAt            time.Time      `json:"createdAt"`
}

type reporterInfoDTO struct {
	DisplayName      string  `json:"displayName"`
	Email            *string `json:"email,omitempty"`
	PhoneNumber      *string `json:"phoneNumber,omitempty"`
	MunicipalityCode *string `json:"municipalityCode,omitempty"`
	DistrictCode     *string `json:"districtCode,omitempty"`
	AccountStatus    *string `json:"accountStatus,omitempty"`
	IsConfidential   bool    `json:"isConfidential"`
	Redacted         bool    `json:"redacted"`
}

type effectiveContextResponseDTO struct {
	ComplaintID             string                `json:"complaintId"`
	OfficialNumber          string                `json:"officialNumber"`
	WorkflowStage           string                `json:"workflowStage"`
	ContextVersion          int                   `json:"contextVersion"`
	Original                originalSubmissionDTO `json:"original"`
	EffectiveTitle          string                `json:"effectiveTitle"`
	EffectiveDescription    string                `json:"effectiveDescription"`
	EffectiveDistrict       string                `json:"effectiveDistrict"`
	EffectiveCity           string                `json:"effectiveCity"`
	EffectiveLatitude       *float64              `json:"effectiveLatitude"`
	EffectiveLongitude      *float64              `json:"effectiveLongitude"`
	Category                *string               `json:"category,omitempty"`
	AgencyID                *string               `json:"agencyId,omitempty"`
	Agency                  *string               `json:"agency,omitempty"`
	UpvoteCount             int                   `json:"upvoteCount"`
	CorroborationCount      int                   `json:"corroborationCount"`
	PriorityScore           float64               `json:"priorityScore"`
	AssignedOperatorSubject *string               `json:"assignedOperatorSubject,omitempty"`
	AssignedOperatorName    *string               `json:"assignedOperatorName,omitempty"`
	AssignedOpdStaffSubject *string               `json:"assignedOpdStaffSubject,omitempty"`
	AssignedOpdStaffName    *string               `json:"assignedOpdStaffName,omitempty"`
	RejectedReason          *string               `json:"rejectedReason,omitempty"`
	VerifiedAt              *time.Time            `json:"verifiedAt,omitempty"`
	ForwardedAt             *time.Time            `json:"forwardedAt,omitempty"`
	ResolvedAt              *time.Time            `json:"resolvedAt,omitempty"`
	ClosedAt                *time.Time            `json:"closedAt,omitempty"`
	UpdatedAt               time.Time             `json:"updatedAt"`
	Reporter                *reporterInfoDTO      `json:"reporter,omitempty"`
	AcceptedAmendments      []amendmentDTO        `json:"acceptedAmendments"`
	RejectedAmendments      []amendmentDTO        `json:"rejectedAmendments,omitempty"`
	PendingProposals        []map[string]any      `json:"pendingProposals,omitempty"`
	Evidence                []evidenceDTO         `json:"evidence"`
	Versions                []contextVersionDTO   `json:"versions"`
}

type rfiItemDTO struct {
	ItemID       string `json:"itemId"`
	FieldKey     string `json:"fieldKey"`
	Label        string `json:"label"`
	Instructions string `json:"instructions"`
	Required     bool   `json:"required"`
	SortOrder    int    `json:"sortOrder"`
}

type rfiResponseItemDTO struct {
	ResponseItemID    string   `json:"responseItemId"`
	RFIItemID         string   `json:"rfiItemId"`
	FieldKey          string   `json:"fieldKey"`
	TextValue         *string  `json:"textValue,omitempty"`
	ProposedDistrict  *string  `json:"proposedDistrict,omitempty"`
	ProposedCity      *string  `json:"proposedCity,omitempty"`
	ProposedLatitude  *float64 `json:"proposedLatitude,omitempty"`
	ProposedLongitude *float64 `json:"proposedLongitude,omitempty"`
	EvidenceID        *string  `json:"evidenceId,omitempty"`
}

type rfiResponseDTO struct {
	ResponseID    string               `json:"responseId"`
	RFIID         string               `json:"rfiId"`
	AttemptNumber int                  `json:"attemptNumber"`
	SummaryNote   string               `json:"summaryNote"`
	ContentSHA256 string               `json:"contentSha256"`
	SubmittedAt   time.Time            `json:"submittedAt"`
	Items         []rfiResponseItemDTO `json:"items"`
}

type rfiResponseDraftDTO struct {
	RFIID                 string           `json:"rfiId"`
	SummaryNote           string           `json:"summaryNote"`
	Items                 []map[string]any `json:"items"`
	AttachmentEvidenceIDs []string         `json:"attachmentEvidenceIds"`
	Version               int              `json:"version"`
	UpdatedAt             time.Time        `json:"updatedAt"`
}

type rfiDTO struct {
	RFIID              string               `json:"rfiId"`
	ComplaintID        string               `json:"complaintId"`
	MunicipalityID     string               `json:"municipalityId"`
	SequenceNumber     int                  `json:"sequenceNumber"`
	RequestedBySubject string               `json:"requestedBySubject"`
	RequestedByRole    string               `json:"requestedByRole"`
	RequestedByAgency  *string              `json:"requestedByAgency,omitempty"`
	Reason             string               `json:"reason"`
	CitizenInstructions string              `json:"citizenInstructions"`
	Status             string               `json:"status"`
	DueAt              *time.Time           `json:"dueAt,omitempty"`
	SLAInstanceID      *string              `json:"slaInstanceId,omitempty"`
	ParentRFIID        *string              `json:"parentRfiId,omitempty"`
	ReviewedBySubject  *string              `json:"reviewedBySubject,omitempty"`
	ReviewedAt         *time.Time           `json:"reviewedAt,omitempty"`
	ReviewNote         *string              `json:"reviewNote,omitempty"`
	CancelReason       *string              `json:"cancelReason,omitempty"`
	CreatedAt          time.Time            `json:"createdAt"`
	UpdatedAt          time.Time            `json:"updatedAt"`
	Items              []rfiItemDTO         `json:"items"`
	Responses          []rfiResponseDTO     `json:"responses"`
	ResponseDraft      *rfiResponseDraftDTO `json:"responseDraft,omitempty"`
}

var errUnauthorizedAction = errors.New("forbidden")
