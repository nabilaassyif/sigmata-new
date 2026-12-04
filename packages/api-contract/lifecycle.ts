export type WorkflowStage =
  | 'pending_verification'
  | 'pending_disposition'
  | 'pending_opd_acceptance'
  | 'in_progress'
  | 'pending_resolution_review'
  | 'resolved'
  | 'closed'
  | 'rejected';

export type RFIStatus =
  | 'open'
  | 'responded'
  | 'under_review'
  | 'accepted'
  | 'rejected'
  | 'follow_up_required'
  | 'expired'
  | 'cancelled';

export type RFIFieldKey =
  | 'narrative_clarification'
  | 'incident_location'
  | 'incident_details'
  | 'additional_photo'
  | 'missing_document'
  | 'other';

export interface DraftAttachment {
  attachmentId: string;
  draftId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hex: string;
  createdAt: string;
}

export interface ComplaintDraft {
  draftId: string;
  citizenSubject: string;
  municipalityId: string;
  title: string;
  description: string;
  citizenCategory?: string | null;
  district: string;
  city: string;
  latitude?: number | null;
  longitude?: number | null;
  isPublic: boolean;
  complaintType: 'non_oversight' | 'oversight';
  version: number;
  status: 'draft' | 'submitted' | 'deleted';
  submittedComplaintId?: string | null;
  attachments: DraftAttachment[];
  createdAt: string;
  updatedAt: string;
}

export interface EvidenceRecord {
  evidenceId: string;
  sourceType: 'original_submission' | 'rfi_response' | 'resolution_evidence';
  sourceRefId?: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hex: string;
  uploadedBy: string;
  isOriginal: boolean;
  isAccepted: boolean;
  createdAt: string;
}

export interface OriginalSubmission {
  complaintId: string;
  officialNumber: string;
  draftId?: string | null;
  citizenSubject: string;
  municipalityId: string;
  title: string;
  description: string;
  district: string;
  city: string;
  latitude?: number | null;
  longitude?: number | null;
  citizenCategory?: string | null;
  isPublic: boolean;
  complaintType: string;
  submissionVersion: number;
  contentSha256: string;
  reconstructedFromLegacy: boolean;
  submittedAt: string;
  evidence: EvidenceRecord[];
}

export interface AmendmentRecord {
  amendmentId: string;
  rfiId: string;
  responseId: string;
  responseItemId: string;
  fieldKey: RFIFieldKey;
  reviewDecision: 'accepted' | 'rejected';
  reviewReason?: string | null;
  textValue?: string | null;
  proposedDistrict?: string | null;
  proposedCity?: string | null;
  proposedLatitude?: number | null;
  proposedLongitude?: number | null;
  evidenceId?: string | null;
  isActiveForField: boolean;
  decidedBySubject: string;
  decidedAt: string;
  contextVersion?: number | null;
}

export interface ReporterInfo {
  displayName: string;
  email?: string | null;
  phoneNumber?: string | null;
  municipalityCode?: string | null;
  districtCode?: string | null;
  accountStatus?: string | null;
  isConfidential: boolean;
  redacted: boolean;
}

export interface EffectiveContextResponse {
  complaintId: string;
  officialNumber: string;
  workflowStage: WorkflowStage;
  contextVersion: number;
  original: OriginalSubmission;
  effectiveTitle: string;
  effectiveDescription: string;
  effectiveDistrict: string;
  effectiveCity: string;
  effectiveLatitude?: number | null;
  effectiveLongitude?: number | null;
  category?: string | null;
  agencyId?: string | null;
  agency?: string | null;
  upvoteCount?: number;
  corroborationCount?: number;
  priorityScore?: number;
  assignedOperatorSubject?: string | null;
  assignedOperatorName?: string | null;
  assignedOpdStaffSubject?: string | null;
  assignedOpdStaffName?: string | null;
  rejectedReason?: string | null;
  verifiedAt?: string | null;
  forwardedAt?: string | null;
  resolvedAt?: string | null;
  closedAt?: string | null;
  updatedAt?: string;
  reporter?: ReporterInfo | null;
  acceptedAmendments: AmendmentRecord[];
  rejectedAmendments?: AmendmentRecord[];
  pendingProposals?: Array<{
    rfiId: string;
    responseId: string;
    responseItemId: string;
    fieldKey: RFIFieldKey;
    textValue?: string | null;
    proposedDistrict?: string | null;
    proposedCity?: string | null;
    proposedLatitude?: number | null;
    proposedLongitude?: number | null;
    evidenceId?: string | null;
    submittedAt: string;
  }>;
  evidence: EvidenceRecord[];
  versions: Array<{
    version: number;
    sourceEvent: string;
    effectiveTitle: string;
    effectiveDescription: string;
    effectiveDistrict: string;
    effectiveCity: string;
    effectiveLatitude?: number | null;
    effectiveLongitude?: number | null;
    contextSha256: string;
    createdBy: string;
    createdAt: string;
  }>;
}

export interface RFIItem {
  itemId: string;
  fieldKey: RFIFieldKey;
  label: string;
  instructions: string;
  required: boolean;
  sortOrder: number;
}

export interface RFIResponseItem {
  responseItemId: string;
  rfiItemId: string;
  fieldKey: RFIFieldKey;
  textValue?: string | null;
  proposedDistrict?: string | null;
  proposedCity?: string | null;
  proposedLatitude?: number | null;
  proposedLongitude?: number | null;
  evidenceId?: string | null;
}

export interface RFIResponse {
  responseId: string;
  rfiId: string;
  attemptNumber: number;
  summaryNote: string;
  contentSha256: string;
  submittedAt: string;
  items: RFIResponseItem[];
}

export interface RFIRecord {
  rfiId: string;
  complaintId: string;
  municipalityId: string;
  sequenceNumber: number;
  requestedBySubject?: string;
  requestedByRole: string;
  requestedByAgency?: string | null;
  reason: string;
  citizenInstructions: string;
  status: RFIStatus;
  dueAt?: string | null;
  slaInstanceId?: string | null;
  parentRfiId?: string | null;
  reviewedBySubject?: string | null;
  reviewedAt?: string | null;
  reviewNote?: string | null;
  cancelReason?: string | null;
  createdAt: string;
  updatedAt: string;
  items: RFIItem[];
  responses: RFIResponse[];
  responseDraft?: {
    rfiId: string;
    summaryNote: string;
    items: Array<Record<string, unknown>>;
    attachmentEvidenceIds: string[];
    version: number;
    updatedAt: string;
  } | null;
}

export interface PredictionRecord {
  predictionId: string;
  jobId?: string | null;
  requestId: string;
  contextVersion: number;
  triggerType: string;
  modelVersion: string;
  engine: string;
  predictedCategory?: string | null;
  predictedAgency?: string | null;
  confidence?: number | null;
  categoryConfidence?: number | null;
  agencyConfidence?: number | null;
  resolutionRiskGt7d?: number | null;
  resolutionRiskLabel?: string | null;
  statutoryComplianceIndependent: boolean;
  alternatives?: {
    categories?: Array<{ label: string; confidence: number }>;
    agencies?: Array<{ label: string; confidence: number }>;
  } | null;
  inferenceLatencyMs: number;
  executionStatus: string;
  error?: { code: string; message: string } | null;
  isStale: boolean;
  staleMarkedAt?: string | null;
  createdAt: string;
  advisoryOnly: boolean;
}

export interface InferenceJobRecord {
  jobId: string;
  requestId: string;
  contextVersion: number;
  triggerType: string;
  requestedBySubject: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'retrying' | 'stale';
  attempts: number;
  maxAttempts: number;
  lastError?: string | null;
  predictionId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClassificationDecisionRecord {
  decisionId: string;
  contextVersion: number;
  predictionId?: string | null;
  decisionType: 'confirm_ai' | 'override_ai' | 'manual_classification';
  officialCategory: string;
  officialAgencyId?: string | null;
  officialAgencyLabel?: string | null;
  previousCategory?: string | null;
  previousAgencyId?: string | null;
  overrideReason?: string | null;
  decidedBySubject: string;
  decidedByRole: string;
  decidedAt: string;
}

export interface AssignmentRecord {
  assignmentId: string;
  agencyId: string;
  agencyLabel: string;
  assignedBySubject?: string;
  assignedByRole?: string;
  status: 'pending_acceptance' | 'accepted' | 'returned' | 'reassigned' | 'completed';
  assignmentNote?: string | null;
  respondedBySubject?: string | null;
  respondedAt?: string | null;
  returnReason?: string | null;
  resolutionNote?: string | null;
  resolutionEvidenceIds?: string[];
  createdAt: string;
  updatedAt: string;
}

export type OperationalSLAStatus =
  | 'within_limit'
  | 'approaching'
  | 'critical'
  | 'overdue'
  | 'not_applicable';

export type OperationalUrgencyLevel = 'critical' | 'high' | 'medium' | 'normal';

export type OperatorQuickFilter =
  | 'all'
  | 'perlu_verifikasi'
  | 'perlu_disposisi'
  | 'sla_kritis'
  | 'sla_mendekati'
  | 'sla_terlampaui'
  | 'chat_belum_dibalas'
  | 'respons_rfi'
  | 'dikembalikan_opd'
  | 'review_penyelesaian'
  | 'laporan_viral';

export interface InternalQueueComplaint {
  complaintId: string;
  officialNumber: string;
  municipalityId: string;
  title: string;
  description: string;
  effectiveTitle: string;
  effectiveDescription: string;
  district: string;
  city: string;
  effectiveDistrict: string;
  effectiveCity: string;
  latitude?: number | null;
  longitude?: number | null;
  effectiveLatitude?: number | null;
  effectiveLongitude?: number | null;
  status: string;
  workflowStage: WorkflowStage;
  effectiveContextVersion: number;
  category?: string | null;
  agencyId?: string | null;
  agency?: string | null;
  suggestedCategory?: string | null;
  suggestedAgency?: string | null;
  suggestionSource?: string | null;
  score?: number | null;
  reviewReason?: string | null;
  currentAssignmentId?: string | null;
  activeRfiCount: number;
  isPublic?: boolean;
  upvoteCount?: number;
  corroborationCount?: number;
  priorityScore: number;
  slaDueAt: string;
  complaintType: string;
  assignedOperatorSubject?: string | null;
  assignedOperatorName?: string | null;
  assignedOpdStaffSubject?: string | null;
  assignedOpdStaffName?: string | null;
  unreadCount?: number;
  hasRfiResponse?: boolean;
  returnedFromOpd?: boolean;
  lastReturnReason?: string | null;
  slaStatus?: OperationalSLAStatus;
  urgencyLevel?: OperationalUrgencyLevel;
  requiredAction?: string;
  isViral?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PaginatedComplaintsResponse {
  complaints: InternalQueueComplaint[];
  pagination?: PaginationMeta;
  actorScope: StaffActorScope;
}

export interface ComplaintQueryParams {
  quickFilter?: OperatorQuickFilter;
  stage?: string;
  activeRfi?: boolean;
  assignedTo?: 'all' | 'me';
  q?: string;
  category?: string;
  municipality?: string;
  district?: string;
  agency?: string;
  aiStatus?: 'all' | 'pending' | 'processing' | 'completed' | 'failed' | 'stale' | 'unavailable';
  dateFrom?: string;
  dateTo?: string;
  slaStatus?: OperationalSLAStatus | 'all';
  urgency?: 'all' | 'critical' | 'high' | 'normal';
  visibility?: 'all' | 'public' | 'confidential';
  unreadOnly?: boolean;
  pendingAction?: string;
  bbox?: string;
  sortBy?: 'default' | 'sla_due_at' | 'created_at' | 'updated_at' | 'priority_score';
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export interface OperatorDashboardCounters {
  perluVerifikasi: number;
  perluDisposisi: number;
  slaKritis: number;
  slaMendekati: number;
  slaTerlampaui: number;
  chatBelumDibalas: number;
  responsRfi: number;
  dikembalikanOpd: number;
  reviewPenyelesaian: number;
  laporanViral: number;
}

export interface OperatorForwardingKPI {
  averageForwardingSeconds: number | null;
  medianForwardingSeconds?: number | null;
  sampleCount: number;
  measurementBasis: string;
}

export interface OperatorPersonalPerformance {
  complaintsProcessedToday: number;
  completedVerifications: number;
  completedDispositions: number;
  averageVerificationSeconds: number | null;
  medianVerificationSeconds: number | null;
  verificationSampleCount: number;
  averageDispositionSeconds: number | null;
  medianDispositionSeconds: number | null;
  dispositionSampleCount: number;
  operatorSlaCompliancePct: number | null;
  operatorSlaSampleCount: number;
  activeWorkload: number;
}

export interface OperationalActivityItem {
  id: string;
  complaintId: string;
  officialNumber: string;
  complaintTitle: string;
  eventType: string;
  summary: string;
  targetTab: 'detail' | 'evidence' | 'classification' | 'chat_rfi' | 'activity' | string;
  createdAt: string;
}

export interface OperatorDashboardResponse {
  counters: OperatorDashboardCounters;
  forwardingKpi: OperatorForwardingKPI;
  personalPerformance?: OperatorPersonalPerformance;
  priorityQueue: InternalQueueComplaint[];
  recentActivity: OperationalActivityItem[];
  isAvailable: boolean;
  actorScope: StaffActorScope;
}

export interface OperatorAvailabilityResponse {
  isAvailable: boolean;
  availabilityUpdatedAt: string;
  activeTicketCount: number;
}

export interface StaffActorScope {
  primaryRole: 'admin' | 'sectionHead' | 'operator' | 'opdStaff' | string;
  roles: string[];
  agencyId: string;
  agencyLabel: string;
  municipalityCode: string;
  municipalityId: string;
}

export type MessageType =
  | 'text'
  | 'attachment'
  | 'rfiRequest'
  | 'rfiResponse'
  | 'rfiAccepted'
  | 'rfiRejected'
  | 'rfiFollowUp'
  | 'classificationUpdated'
  | 'assignmentUpdated'
  | 'statusUpdated'
  | 'slaUpdated'
  | 'resolutionSubmitted';

export type MessageVisibility = 'public_participants' | 'internal_only';

export interface MessageAttachment {
  attachmentId: string;
  messageId?: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hex: string;
  createdAt: string;
}

export interface QuotedMessagePreview {
  messageId: string;
  seq: number;
  messageType: MessageType;
  visibility: MessageVisibility;
  senderRole: string;
  senderDisplayName: string;
  senderAgencyLabel?: string | null;
  previewText: string;
  hasAttachment: boolean;
  attachmentMimeType?: string | null;
  attachmentFileName?: string | null;
  isRedacted: boolean;
  isUnavailable: boolean;
}

export interface MessageLocationPayload {
  district?: string;
  city?: string;
  latitude?: number | null;
  longitude?: number | null;
  label?: string;
}

export interface ConversationMessage {
  messageId: string;
  conversationId: string;
  complaintId: string;
  seq: number;
  messageType: MessageType;
  visibility: MessageVisibility;
  senderSubject?: string;
  senderRole: string;
  senderDisplayName: string;
  senderAgencyId?: string | null;
  senderAgencyLabel?: string | null;
  body: string;
  locationPayload?: MessageLocationPayload | null;
  structuredPayload?: Record<string, unknown>;
  rfiId?: string | null;
  rfiResponseId?: string | null;
  replyToMessageId?: string | null;
  replyTo?: QuotedMessagePreview | null;
  referencedMessageIds?: string[];
  attachments: MessageAttachment[];
  isSystem: boolean;
  isRedacted: boolean;
  redactionReason?: string | null;
  createdAt: string;
}

export interface MessageReceipt {
  participantSubject?: string;
  participantRole: string;
  lastDeliveredSeq: number;
  lastReadSeq: number;
  updatedAt: string;
}

export interface ConversationSummary {
  conversationId: string;
  complaintId: string;
  officialNumber: string;
  title: string;
  workflowStage: WorkflowStage;
  agency?: string | null;
  activeRfiCount: number;
  slaDueAt: string;
  lastMessageSeq: number;
  lastMessageAt?: string | null;
  lastMessageType?: MessageType | '';
  lastMessagePreview: string;
  unreadCount: number;
}

export interface RealtimeConversationEvent {
  eventType: 'message.created' | 'receipt.updated' | 'message.redacted' | 'participant.scopeChanged';
  complaintId: string;
  visibility?: MessageVisibility;
  seq?: number;
  payload?: unknown;
  occurredAt: string;
}
