import {
  ApiRequestError,
  type AssignmentRecord,
  type ClassificationDecisionRecord,
  type ComplaintQueryParams,
  type EffectiveContextResponse,
  type InferenceJobRecord,
  type OperatorAvailabilityResponse,
  type OperatorDashboardResponse,
  type PaginatedComplaintsResponse,
  type PredictionRecord,
  type RFIRecord,
  type SLASummary,
  type TimelineAuditEvent,
} from './lifecycle';
import type {
  GovernmentOperatorProfile,
  OperatorNotificationPreferences,
} from '../../../../packages/api-contract/profile';

export type {
  ComplaintQueryParams,
  OperatorAvailabilityResponse,
  OperatorDashboardResponse,
  PaginatedComplaintsResponse,
  GovernmentOperatorProfile,
  OperatorNotificationPreferences,
};

async function fetchJson<T>(url: string, options: RequestInit = {}): Promise<T> {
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

export function buildComplaintQueryString(params: ComplaintQueryParams = {}): string {
  const q = new URLSearchParams();
  if (params.quickFilter && params.quickFilter !== 'all') q.set('quickFilter', params.quickFilter);
  if (params.stage && params.stage !== 'all') q.set('stage', params.stage);
  if (params.activeRfi) q.set('activeRfi', 'true');
  if (params.assignedTo === 'me') q.set('assignedTo', 'me');
  if (params.q && params.q.trim()) q.set('q', params.q.trim());
  if (params.category && params.category !== 'all') q.set('category', params.category);
  if (params.municipality && params.municipality !== 'all') q.set('municipality', params.municipality);
  if (params.district && params.district.trim()) q.set('district', params.district.trim());
  if (params.agency && params.agency !== 'all') q.set('agency', params.agency);
  if (params.aiStatus && params.aiStatus !== 'all') q.set('aiStatus', params.aiStatus);
  if (params.dateFrom) q.set('dateFrom', params.dateFrom);
  if (params.dateTo) q.set('dateTo', params.dateTo);
  if (params.slaStatus && params.slaStatus !== 'all') q.set('slaStatus', params.slaStatus);
  if (params.urgency && params.urgency !== 'all') q.set('urgency', params.urgency);
  if (params.visibility && params.visibility !== 'all') q.set('visibility', params.visibility);
  if (params.unreadOnly) q.set('unreadOnly', 'true');
  if (params.pendingAction && params.pendingAction !== 'all') q.set('pendingAction', params.pendingAction);
  if (params.bbox) q.set('bbox', params.bbox);
  if (params.sortBy && params.sortBy !== 'default') q.set('sortBy', params.sortBy);
  if (params.sortDir) q.set('sortDir', params.sortDir);
  if (params.page && params.page > 1) q.set('page', String(params.page));
  if (params.pageSize) q.set('pageSize', String(params.pageSize));
  return q.toString();
}

export interface OperatorProfileUpdatePayload {
  fullName: string;
  email: string;
  employeeNumber?: string | null;
  agencyId?: string;
  municipalityCode: string;
  departmentId?: string | null;
  position?: string | null;
  officialPhoneNumber?: string | null;
  avatarUrl?: string | null;
  accountStatus?: string;
  notificationPreferences?: OperatorNotificationPreferences;
}

export const operatorApi = {
  getDashboard: (signal?: AbortSignal) =>
    fetchJson<OperatorDashboardResponse>('/api/v1/internal/operator/dashboard', { signal }),

  getComplaints: (params: ComplaintQueryParams = {}, signal?: AbortSignal) => {
    const qs = buildComplaintQueryString(params);
    return fetchJson<PaginatedComplaintsResponse>(`/api/v1/internal/complaints${qs ? `?${qs}` : ''}`, { signal });
  },

  getEffectiveContext: (complaintId: string, signal?: AbortSignal) =>
    fetchJson<EffectiveContextResponse>(`/api/v1/complaints/${encodeURIComponent(complaintId)}/effective`, { signal }),

  getComplaintSLA: (complaintId: string, signal?: AbortSignal) =>
    fetchJson<SLASummary>(`/api/v1/complaints/${encodeURIComponent(complaintId)}/sla`, { signal }),

  getRfis: async (complaintId: string, signal?: AbortSignal) => {
    const data = await fetchJson<{ rfis: RFIRecord[] }>(
      `/api/v1/complaints/${encodeURIComponent(complaintId)}/rfis`,
      { signal }
    );
    return data.rfis || [];
  },

  getPredictions: (complaintId: string, signal?: AbortSignal) =>
    fetchJson<{
      complaintId: string;
      effectiveContextVersion: number;
      predictions: PredictionRecord[];
      jobs: InferenceJobRecord[];
    }>(`/api/v1/complaints/${encodeURIComponent(complaintId)}/predictions`, { signal }),

  getClassificationHistory: async (complaintId: string, signal?: AbortSignal) => {
    const data = await fetchJson<{ history: ClassificationDecisionRecord[] }>(
      `/api/v1/complaints/${encodeURIComponent(complaintId)}/classification-history`,
      { signal }
    );
    return data.history || [];
  },

  getAssignments: async (complaintId: string, signal?: AbortSignal) => {
    const data = await fetchJson<{ assignments: AssignmentRecord[] }>(
      `/api/v1/complaints/${encodeURIComponent(complaintId)}/assignments`,
      { signal }
    );
    return data.assignments || [];
  },

  getTimeline: async (complaintId: string, signal?: AbortSignal) => {
    const data = await fetchJson<{ timeline: TimelineAuditEvent[] }>(
      `/api/v1/complaints/${encodeURIComponent(complaintId)}/timeline`,
      { signal }
    );
    return data.timeline || [];
  },

  updateAvailability: (isAvailable: boolean) =>
    fetchJson<OperatorAvailabilityResponse>('/api/internal/profile/availability', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isAvailable }),
    }),

  updateProfile: (payload: OperatorProfileUpdatePayload) =>
    fetchJson<{ onboarded: boolean; profile: GovernmentOperatorProfile }>('/api/internal/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: payload.fullName,
        email: payload.email,
        employeeNumber: payload.employeeNumber ?? null,
        agencyId: payload.agencyId || '',
        municipalityCode: payload.municipalityCode,
        departmentId: payload.departmentId ?? null,
        position: payload.position ?? null,
        officialPhoneNumber: payload.officialPhoneNumber ?? null,
        avatarUrl: payload.avatarUrl ?? null,
        accountStatus: payload.accountStatus || 'active',
        notificationPreferences: payload.notificationPreferences,
      }),
    }),
};
