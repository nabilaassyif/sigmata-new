import type {
  AssignmentRecord,
  ClassificationDecisionRecord,
  ComplaintQueryParams,
  EffectiveContextResponse,
  EvidenceRecord,
  InferenceJobRecord,
  InternalQueueComplaint,
  OperationalActivityItem,
  OperationalSLAStatus,
  OperationalUrgencyLevel,
  OperatorAvailabilityResponse,
  OperatorDashboardCounters,
  OperatorDashboardResponse,
  OperatorForwardingKPI,
  OperatorQuickFilter,
  PaginatedComplaintsResponse,
  PaginationMeta,
  PredictionRecord,
  ReporterInfo,
  RFIFieldKey,
  RFIRecord,
  StaffActorScope,
  WorkflowStage,
} from '../../../../packages/api-contract/lifecycle';

export type {
  AssignmentRecord,
  ClassificationDecisionRecord,
  ComplaintQueryParams,
  EffectiveContextResponse,
  EvidenceRecord,
  InferenceJobRecord,
  InternalQueueComplaint,
  OperationalActivityItem,
  OperationalSLAStatus,
  OperationalUrgencyLevel,
  OperatorAvailabilityResponse,
  OperatorDashboardCounters,
  OperatorDashboardResponse,
  OperatorForwardingKPI,
  OperatorQuickFilter,
  PaginatedComplaintsResponse,
  PaginationMeta,
  PredictionRecord,
  ReporterInfo,
  RFIFieldKey,
  RFIRecord,
  StaffActorScope,
  WorkflowStage,
};

export interface RoutingCatalog {
  categories: string[];
  agencies: string[];
}

export interface TimelineAuditEvent {
  id: number;
  entityType: string;
  entityId?: string | null;
  eventType: string;
  actorSubject?: string;
  actorRole: string;
  previousState?: Record<string, unknown> | null;
  newState?: Record<string, unknown> | null;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface SLASummary {
  complaintId: string;
  municipalityName: string;
  policyCode: string;
  policyVersion: number;
  timezone: string;
  currentStage: string;
  resolutionState: string;
  responsibleActor: string;
  responsibleAgency?: string | null;
  citizenActionRequired: boolean;
  overallComplianceStatus: string;
  approachingDeadlineWarning: boolean;
  overdue: boolean;
  responseDeadline?: SLAClockView | null;
  resolutionDeadline?: SLAClockView | null;
  citizenActionDeadline?: SLAClockView | null;
  activeClocks: SLAClockView[];
  clocks: SLAClockView[];
  gracePrediction?: {
    predictedResolutionRisk: string;
    statutoryComplianceIndependent: boolean;
    note: string;
  };
}

export interface SLAClockView {
  instanceId: string;
  ruleCode: string;
  ruleName: string;
  workflowStage: string;
  deadlineKind: string;
  responsibleActor: string;
  assignedAgency?: string | null;
  startedAt: string;
  dueAt: string;
  originalDueAt: string;
  remainingDisplay: string;
  durationValue: number;
  timeUnit: string;
  status: string;
  complianceStatus: string;
  approachingWarning: boolean;
  overdue: boolean;
  legalBasis: string;
  articleReference: string;
}

export class ApiRequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message || `Request failed (${status})`);
    this.status = status;
  }
}

async function apiJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const resp = await fetch(url, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
  });
  if (!resp.ok) {
    const text = (await resp.text().catch(() => '')).trim();
    throw new ApiRequestError(resp.status, text || resp.statusText);
  }
  return resp.status === 204 ? (null as T) : ((await resp.json()) as T);
}

export interface AvailableOperatorItem {
  subject: string;
  fullName: string;
  email: string;
  employeeNumber?: string | null;
  municipalityCode: string;
  isAvailable?: boolean;
  availabilityUpdatedAt?: string;
  activeTicketCount: number;
  resolvedTicketCount: number;
}

export const lifecycleApi = {
  getInternalQueue: (stage = 'all', activeRfi = false, assignedTo: 'all' | 'me' = 'all') => {
    const params = new URLSearchParams();
    if (stage && stage !== 'all') params.set('stage', stage);
    if (activeRfi) params.set('activeRfi', 'true');
    if (assignedTo === 'me') params.set('assignedTo', 'me');
    const qs = params.toString();
    return apiJson<{ complaints: InternalQueueComplaint[]; actorScope: StaffActorScope }>(
      `/api/v1/internal/complaints${qs ? `?${qs}` : ''}`
    );
  },

  listAvailableOperators: async () => {
    const data = await apiJson<{ operators: AvailableOperatorItem[] }>('/api/internal/operators');
    return data.operators || [];
  },

  reassignOperator: (complaintId: string, operatorSubject: string, reason = '') =>
    apiJson<{
      complaintId: string;
      assignedOperatorSubject: string;
      assignedOperatorName: string;
      previousOperatorSubject?: string | null;
    }>(`/api/v1/complaints/${encodeURIComponent(complaintId)}/operator-assignment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operatorSubject, reason }),
    }),

  getRoutingCatalog: () => apiJson<RoutingCatalog>('/api/internal/routing/catalog'),

  getEffectiveContext: (complaintId: string) =>
    apiJson<EffectiveContextResponse>(`/api/v1/complaints/${encodeURIComponent(complaintId)}/effective`),

  getComplaintSLA: (complaintId: string) =>
    apiJson<SLASummary>(`/api/v1/complaints/${encodeURIComponent(complaintId)}/sla`),

  getTimeline: async (complaintId: string) => {
    const data = await apiJson<{ timeline: TimelineAuditEvent[] }>(
      `/api/v1/complaints/${encodeURIComponent(complaintId)}/timeline`
    );
    return data.timeline || [];
  },

  getRfis: async (complaintId: string) => {
    const data = await apiJson<{ rfis: RFIRecord[] }>(
      `/api/v1/complaints/${encodeURIComponent(complaintId)}/rfis`
    );
    return data.rfis || [];
  },

  createRfi: (
    complaintId: string,
    payload: {
      reason: string;
      citizenInstructions: string;
      items: Array<{ fieldKey: RFIFieldKey; label?: string; instructions?: string; required?: boolean }>;
    }
  ) =>
    apiJson<RFIRecord>(`/api/v1/complaints/${encodeURIComponent(complaintId)}/rfis`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  reviewRfi: (
    rfiId: string,
    payload: {
      decision: 'accepted' | 'rejected' | 'follow_up_required';
      reviewNote: string;
      triggerReclassification?: boolean;
      itemDecisions?: Array<{ responseItemId: string; decision: 'accepted' | 'rejected'; reason?: string }>;
    }
  ) =>
    apiJson<{ rfi: RFIRecord; effectiveContextVersion: number; reclassificationJobId: string }>(
      `/api/v1/rfis/${encodeURIComponent(rfiId)}/review`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    ),

  cancelRfi: (rfiId: string, reason: string) =>
    apiJson<{ rfiId: string; status: string }>(`/api/v1/rfis/${encodeURIComponent(rfiId)}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    }),

  getPredictions: (complaintId: string) =>
    apiJson<{
      complaintId: string;
      effectiveContextVersion: number;
      predictions: PredictionRecord[];
      jobs: InferenceJobRecord[];
    }>(`/api/v1/complaints/${encodeURIComponent(complaintId)}/predictions`),

  triggerReclassification: (
    complaintId: string,
    triggerType: 'manual_operator' | 'manual_opd' | 'jurisdiction_review' = 'manual_operator',
    reason = ''
  ) =>
    apiJson<{ jobId: string; contextVersion: number; status: string }>(
      `/api/v1/complaints/${encodeURIComponent(complaintId)}/reclassifications`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ triggerType, reason }),
      }
    ),

  getClassificationHistory: async (complaintId: string) => {
    const data = await apiJson<{ history: ClassificationDecisionRecord[] }>(
      `/api/v1/complaints/${encodeURIComponent(complaintId)}/classification-history`
    );
    return data.history || [];
  },

  submitClassificationDecision: (
    complaintId: string,
    payload: {
      decisionType: 'confirm_ai' | 'override_ai' | 'manual_classification';
      category: string;
      agency?: string;
      predictionId?: string | null;
      overrideReason?: string;
      expectedUpdatedAt?: string;
    }
  ) =>
    apiJson<{ decisionId: string; officialCategory: string; workflowStage: string }>(
      `/api/v1/complaints/${encodeURIComponent(complaintId)}/classification-decisions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    ),

  verifyComplaint: (
    complaintId: string,
    decision: 'approve' | 'reject',
    reason = '',
    rejectionCategory = '',
    expectedUpdatedAt?: string
  ) =>
    apiJson<{ complaintId: string; workflowStage: string }>(
      `/api/v1/complaints/${encodeURIComponent(complaintId)}/verify`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          reason,
          ...(rejectionCategory ? { rejectionCategory } : {}),
          ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}),
        }),
      }
    ),

  getAssignments: async (complaintId: string) => {
    const data = await apiJson<{ assignments: AssignmentRecord[] }>(
      `/api/v1/complaints/${encodeURIComponent(complaintId)}/assignments`
    );
    return data.assignments || [];
  },

  assignOpd: (complaintId: string, agency: string, note = '', expectedUpdatedAt?: string) =>
    apiJson<{ assignmentId: string; agencyLabel: string; workflowStage: string }>(
      `/api/v1/complaints/${encodeURIComponent(complaintId)}/assignments`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agency,
          note,
          ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}),
        }),
      }
    ),

  acceptAssignment: (complaintId: string, assignmentId: string) =>
    apiJson<{ assignmentStatus: string; workflowStage: string }>(
      `/api/v1/complaints/${encodeURIComponent(complaintId)}/assignments/${encodeURIComponent(assignmentId)}/accept`,
      { method: 'POST' }
    ),

  returnAssignment: (complaintId: string, assignmentId: string, reason: string) =>
    apiJson<{ assignmentStatus: string; workflowStage: string; complaintRejected: boolean }>(
      `/api/v1/complaints/${encodeURIComponent(complaintId)}/assignments/${encodeURIComponent(assignmentId)}/return`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      }
    ),

  uploadResolutionEvidence: (complaintId: string, file: File) => {
    const body = new FormData();
    body.append('file', file);
    return apiJson<{ evidenceId: string; fileName: string }>(
      `/api/v1/complaints/${encodeURIComponent(complaintId)}/resolution/evidence`,
      { method: 'POST', body }
    );
  },

  submitResolution: (complaintId: string, resolutionNote: string, evidenceIds: string[]) =>
    apiJson<{ complaintId: string; workflowStage: string }>(
      `/api/v1/complaints/${encodeURIComponent(complaintId)}/resolution`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resolutionNote, evidenceIds }),
      }
    ),

  verifyResolution: (
    complaintId: string,
    decision: 'approve' | 'request_revision' | 'close',
    note = '',
    expectedUpdatedAt?: string
  ) =>
    apiJson<{ complaintId: string; workflowStage: string }>(
      `/api/v1/complaints/${encodeURIComponent(complaintId)}/resolution/verify`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          note,
          ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}),
        }),
      }
    ),

  evidenceUrl: (complaintId: string, evidenceId: string) =>
    `/api/v1/complaints/${encodeURIComponent(complaintId)}/evidence/${encodeURIComponent(evidenceId)}`,
};

export const WORKFLOW_STAGE_META: Record<
  string,
  { label: string; icon: 'clock' | 'alert' | 'check' | 'x' | 'truck' | 'search'; badgeClass: string }
> = {
  pending_verification: {
    label: 'Menunggu Verifikasi',
    icon: 'search',
    badgeClass: 'bg-[var(--warning-subtle)] text-[var(--warning)] border-[var(--warning-border)]',
  },
  pending_disposition: {
    label: 'Menunggu Disposisi Operator',
    icon: 'clock',
    badgeClass: 'bg-[var(--info-subtle)] text-[var(--info)] border-[var(--info-border)]',
  },
  pending_opd_acceptance: {
    label: 'Menunggu Penerimaan OPD',
    icon: 'truck',
    badgeClass: 'bg-[var(--info-subtle)] text-[var(--info)] border-[var(--info-border)]',
  },
  in_progress: {
    label: 'Sedang Ditangani OPD',
    icon: 'clock',
    badgeClass: 'bg-[var(--primary-subtle)] text-[var(--primary)] border-[var(--primary-border)]',
  },
  pending_resolution_review: {
    label: 'Verifikasi Penyelesaian',
    icon: 'alert',
    badgeClass: 'bg-[var(--warning-subtle)] text-[var(--warning)] border-[var(--warning-border)]',
  },
  resolved: {
    label: 'Selesai',
    icon: 'check',
    badgeClass: 'bg-[var(--success-subtle)] text-[var(--success)] border-[var(--success-border)]',
  },
  closed: {
    label: 'Ditutup',
    icon: 'check',
    badgeClass: 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)] border-[var(--border-strong)]',
  },
  rejected: {
    label: 'Ditolak',
    icon: 'x',
    badgeClass: 'bg-[var(--danger-subtle)] text-[var(--danger)] border-[var(--danger-border)]',
  },
};
