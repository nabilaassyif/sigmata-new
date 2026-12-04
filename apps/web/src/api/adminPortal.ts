import type { StaffRole } from './admin';

export type IntegrationState = 'operational' | 'degraded' | 'unavailable' | 'unknown' | 'stale';

export interface ConfigCompletenessIssue {
  id: string;
  severity: 'high' | 'medium' | 'info';
  category: string;
  title: string;
  detail: string;
  count: number;
  targetPath: string;
}

export interface IntegrationHealthServiceItem {
  key: string;
  name: string;
  purpose: string;
  status: IntegrationState;
  statusLabel: string;
  lastCheckedAt: string;
  lastSuccessAt?: string | null;
  latencyMs?: number | null;
  version?: string | null;
  errorSummary?: string | null;
  technicalService: string;
  details?: Record<string, unknown>;
}

export interface InferenceTelemetrySummary {
  available: boolean;
  status: IntegrationState;
  modelVersion?: string | null;
  pendingJobs: number;
  runningJobs: number;
  failedJobs: number;
  lastSuccessAt?: string | null;
  avgLatencyMs?: number | null;
  queueDepth?: number | null;
}

export interface AdminAuditLogEntry {
  id: string;
  actorSubject: string;
  actorName: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  municipalityCode: string;
  result: 'success' | 'failure' | 'partial';
  reason: string;
  requestId: string;
  previousState?: Record<string, unknown> | null;
  newState?: Record<string, unknown> | null;
  changedFields: string[];
  createdAt: string;
}

export interface AdminDashboardResponse {
  counters: {
    totalStaff: number;
    activeStaff: number;
    registeredMunicipalities: number;
    registeredOpds: number;
    activeCategories: number;
    activeSlaPolicies: number;
  };
  issues: ConfigCompletenessIssue[];
  services: IntegrationHealthServiceItem[];
  recentActivity: Array<{
    id: string;
    actorName: string;
    actorRole: string;
    action: string;
    resourceType: string;
    resourceId: string;
    municipalityCode: string;
    result: 'success' | 'failure' | 'partial';
    reason: string;
    createdAt: string;
  }>;
}

export interface AdminStaffQueryParams {
  page?: number;
  pageSize?: number;
  q?: string;
  role?: string;
  status?: 'active' | 'inactive' | '';
  incompleteProfile?: boolean;
  municipality?: string;
  agencyId?: string;
  sortBy?: 'email' | 'fullName' | 'role' | 'createdAt';
  sortDir?: 'asc' | 'desc';
}

export interface RichStaffAccountItem {
  id: string;
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  enabled: boolean;
  effectiveActive: boolean;
  roles: string[];
  primaryRole: StaffRole;
  createdAtMs?: number;
  agencyId?: string;
  agencyLabel?: string;
  departmentId?: string;
  departmentName?: string;
  employeeNumber?: string | null;
  municipalityCode?: string;
  municipalityName?: string;
  position?: string | null;
  officialPhoneNumber?: string | null;
  accountStatus?: string;
  profileComplete: boolean;
  missingFields: string[];
  provisioningStatus: 'synced' | 'partial' | 'failed';
  provisioningError?: string | null;
}

export interface AdminStaffListResponse {
  items: RichStaffAccountItem[];
  staff: RichStaffAccountItem[];
  total: number;
  page: number;
  pageSize: number;
  summary: {
    all: number;
    operator: number;
    sectionHead: number;
    opdStaff: number;
    admin: number;
    active: number;
    inactive: number;
    incompleteProfile: number;
  };
}

export interface AdminRolesResponse {
  roles: Array<{
    id: StaffRole;
    name: string;
    description: string;
    assignedStaff: number;
    organizationalScope: string;
    status: string;
    editable: boolean;
  }>;
  permissionMatrix: Array<{
    domain: string;
    key: string;
    operator: string;
    sectionHead: string;
    opdStaff: string;
    admin: string;
  }>;
  enforcementModel: {
    identityAndRoles: string;
    applicationAuthz: string;
    runtimeMatrixEditable: string;
  };
}

export interface AdminMunicipalityItem {
  code: string;
  municipalityId: string;
  name: string;
  province: string;
  description: string;
  timezone: string;
  defaultCalendarId?: string | null;
  defaultCalendar: string;
  boundaryReference?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  isActive: boolean;
  registeredOpds: number;
  assignedStaff: number;
  activeSlaPolicy: string;
  configComplete: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MunicipalityDependencies {
  activeStaffCount: number;
  totalStaffCount: number;
  activeOpdCount: number;
  activeComplaintCount: number;
  activeRoutingMappingCount: number;
  activeSlaPolicyCount: number;
  safeToDeactivate: boolean;
}

export interface AdminMunicipalityDetailResponse {
  municipality: AdminMunicipalityItem;
  opds: Array<{ id: string; code: string; label: string; orgType: string; enabled: boolean }>;
  staffDistribution: Record<StaffRole, number>;
  activeCategoryCount: number;
  activeMappingCount: number;
  activeSlaPolicy: {
    policyCode: string;
    regulationTitle: string;
    regulationNumber: string;
    policyVersionId: string;
    versionNumber: number;
  } | null;
  dependencies: MunicipalityDependencies;
  configurationIssues: string[];
  auditHistory: Array<{ id: string; actorName: string; action: string; result: string; reason: string; createdAt: string }>;
}

export interface AdminOrganizationQueryParams {
  page?: number;
  pageSize?: number;
  q?: string;
  municipality?: string;
  status?: 'active' | 'inactive' | '';
  orgType?: string;
  sortBy?: string;
}

export interface AdminOrganizationItem {
  id: string;
  code: string;
  label: string;
  abbreviation: string;
  orgType: string;
  parentAgencyId?: string | null;
  parentAgencyLabel?: string;
  municipalityCode: string;
  municipalityName: string;
  description: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
  enabled: boolean;
  isModelSupported: boolean;
  assignedStaffCount: number;
  eligibleActiveStaffCount: number;
  mappedCategoryCount: number;
  updatedAt: string;
}

export interface OrganizationDependencies {
  activeStaffCount: number;
  activeComplaintAssignments: number;
  activeRoutingMappings: number;
  childOrganizationCount: number;
  activeDepartmentCount: number;
  safeToDeactivate: boolean;
}

export interface AdminCategoryQueryParams {
  page?: number;
  pageSize?: number;
  q?: string;
  municipality?: string;
  status?: 'active' | 'inactive' | '';
  unmappedOnly?: boolean;
}

export interface AdminCategoryRichItem {
  code: string;
  label: string;
  description: string;
  parentLabel?: string | null;
  municipalityCode: string;
  evidenceRequired: boolean;
  enabled: boolean;
  isModelSupported: boolean;
  activeOpdCount: number;
  eligibleOpds: Array<{
    mappingId: string;
    agencyId: string;
    agencyLabel: string;
    agencyEnabled: boolean;
    priority: number;
    enabled: boolean;
  }>;
  mappingCompleteness: 'mapped' | 'inactive_targets' | 'unmapped';
  updatedAt: string;
}

export interface AdminRoutingMappingItem {
  id: string;
  municipalityCode: string;
  municipalityName: string;
  categoryLabel: string;
  categoryEnabled: boolean;
  categoryModelSupported: boolean;
  agencyId: string;
  agencyLabel: string;
  agencyEnabled: boolean;
  agencyModelSupported: boolean;
  priority: number;
  enabled: boolean;
  notes: string;
  eligibleOpdStaffCount: number;
  isValid: boolean;
  updatedAt: string;
}

export interface AdminSLARule {
  id?: string;
  ruleCode: string;
  ruleName: string;
  complaintType: string;
  workflowStage: string;
  deadlineKind: 'response' | 'resolution' | 'citizen_action';
  responsibleActor: string;
  durationValue: number;
  timeUnit: 'hours' | 'calendar_days' | 'working_days';
  startEvent: string;
  completionEvent: string;
  pausePermitted: boolean;
  pauseConditions: string[];
  extensionPermitted: boolean;
  maxExtensionValue?: number | null;
  extensionTimeUnit?: string | null;
  extensionConditions: string;
  resetOnReturn: boolean;
  breachAction: 'escalate' | 'administrative_closure_eligible';
  escalationTarget: string;
  legalBasis: string;
  articleReference: string;
  effectiveDate?: string;
  verificationStatus: 'draft' | 'verified';
  warningThresholdPct: number;
  criticalThresholdPct: number;
  notes: string;
}

export interface AdminSLAPolicyVersionItem {
  policyId: string;
  municipalityId: string;
  municipalityName: string;
  policyCode: string;
  regulationTitle: string;
  regulationNumber: string;
  sourceUrl: string;
  policyVersionId: string;
  calendarId: string;
  calendarName: string;
  versionNumber: number;
  effectiveFrom: string;
  effectiveTo?: string | null;
  verificationStatus: string;
  status: 'draft' | 'published' | 'active' | 'superseded' | 'archived';
  isActive: boolean;
  modifiedBy: string;
  updatedAt: string;
  activeInstances: number;
  ruleCount: number;
  rules: AdminSLARule[];
}

export interface AdminSLAPreviewResponse {
  nonMutating: boolean;
  policyVersionId: string;
  policyCode: string;
  versionNumber: number;
  calendarCode: string;
  timezone: string;
  complaintType: string;
  submittedAtLocal: string;
  calculatedRules: Array<{
    ruleCode: string;
    ruleName: string;
    workflowStage: string;
    deadlineKind: string;
    responsibleActor: string;
    verificationStatus: string;
    durationValue: number;
    timeUnit: string;
    startedAtUtc: string;
    dueAtUtc: string;
    dueAtLocal: string;
    legalBasis: string;
    articleReference: string;
  }>;
}

export interface AdminCalendarExceptionItem {
  id: string;
  exceptionDate: string;
  description: string;
  isWorkingDay: boolean;
  exceptionType: 'public_holiday' | 'municipal_holiday' | 'exceptional_non_working' | 'exceptional_working';
}

export interface AdminCalendarItem {
  id: string;
  municipalityId: string;
  municipalityCode: string;
  municipalityName: string;
  code: string;
  name: string;
  timezone: string;
  workingDays: number[];
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
  isActive: boolean;
  holidayCount: number;
  linkedActivePolicies: number;
  updatedAt: string;
  exceptions: AdminCalendarExceptionItem[];
}

export interface AdminAuditQueryParams {
  page?: number;
  pageSize?: number;
  from?: string;
  to?: string;
  actor?: string;
  role?: string;
  action?: string;
  resourceType?: string;
  resourceId?: string;
  municipality?: string;
  result?: string;
  q?: string;
}

async function reqJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const resp = await fetch(url, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });
  if (!resp.ok) {
    const raw = (await resp.text()).trim();
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed.error) throw new Error(parsed.error);
    } catch {
      // Fall back to plain text body
    }
    throw new Error(raw || `Permintaan gagal (${resp.status})`);
  }
  return (await resp.json()) as T;
}

function toQS(params: object): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params as Record<string, unknown>)) {
    if (v !== undefined && v !== null && v !== '') {
      sp.set(k, String(v));
    }
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export const adminPortalApi = {
  getDashboard: (signal?: AbortSignal) =>
    reqJson<AdminDashboardResponse>('/api/internal/admin/dashboard', { signal }),

  listStaff: (params: AdminStaffQueryParams, signal?: AbortSignal) =>
    reqJson<AdminStaffListResponse>(`/api/internal/admin/staff${toQS(params)}`, { signal }),

  createStaff: (payload: {
    email: string;
    firstName: string;
    lastName: string;
    password: string;
    role: StaffRole;
    enabled: boolean;
    municipalityCode: string;
    agencyId?: string;
    departmentId?: string;
    employeeNumber?: string;
    position?: string;
    officialPhoneNumber?: string;
  }) =>
    reqJson<{ user: RichStaffAccountItem; provisioningStatus: string }>('/api/internal/admin/staff', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateStaff: (
    userId: string,
    payload: {
      firstName?: string;
      lastName?: string;
      enabled?: boolean;
      role?: StaffRole;
      newPassword?: string;
      municipalityCode?: string;
      agencyId?: string;
      departmentId?: string;
      employeeNumber?: string;
      position?: string;
      officialPhoneNumber?: string;
      reason?: string;
    }
  ) =>
    reqJson<{ user: RichStaffAccountItem }>(`/api/internal/admin/staff/${encodeURIComponent(userId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  resetStaffPassword: (userId: string, temporaryPassword: string, reason?: string) =>
    reqJson<{ reset: boolean; userId: string }>(
      `/api/internal/admin/staff/${encodeURIComponent(userId)}/reset-password`,
      {
        method: 'POST',
        body: JSON.stringify({ temporaryPassword, temporary: true, reason }),
      }
    ),

  deactivateOrDeleteStaff: (userId: string) =>
    reqJson<{ deleted: boolean; deactivated?: boolean; historicalReferences?: number; userId: string }>(
      `/api/internal/admin/staff/${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    ),

  getRoles: (signal?: AbortSignal) =>
    reqJson<AdminRolesResponse>('/api/internal/admin/roles', { signal }),

  listMunicipalities: (q?: string, status?: string, signal?: AbortSignal) =>
    reqJson<{ items: AdminMunicipalityItem[]; total: number }>(
      `/api/internal/admin/municipalities${toQS({ q, status })}`,
      { signal }
    ),

  getMunicipalityDetail: (code: string, signal?: AbortSignal) =>
    reqJson<AdminMunicipalityDetailResponse>(
      `/api/internal/admin/municipalities/${encodeURIComponent(code)}`,
      { signal }
    ),

  createMunicipality: (payload: {
    code: string;
    name: string;
    province: string;
    description: string;
    timezone: string;
    defaultCalendarId?: string | null;
    boundaryReference?: string | null;
    contactEmail?: string | null;
    contactPhone?: string | null;
    isActive: boolean;
  }) =>
    reqJson<{ code: string; municipalityId: string }>('/api/internal/admin/municipalities', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateMunicipality: (code: string, payload: Record<string, unknown>) =>
    reqJson<{ code: string; name: string; isActive: boolean }>(
      `/api/internal/admin/municipalities/${encodeURIComponent(code)}`,
      { method: 'PUT', body: JSON.stringify(payload) }
    ),

  deactivateMunicipality: (code: string, reason: string) =>
    reqJson<{ code: string; isActive: boolean }>(
      `/api/internal/admin/municipalities/${encodeURIComponent(code)}/deactivate`,
      { method: 'POST', body: JSON.stringify({ reason }) }
    ),

  listOrganizations: (params: AdminOrganizationQueryParams, signal?: AbortSignal) =>
    reqJson<{ items: AdminOrganizationItem[]; total: number; page: number; pageSize: number }>(
      `/api/internal/admin/organizations${toQS(params)}`,
      { signal }
    ),

  getOrganizationDetail: (id: string, signal?: AbortSignal) =>
    reqJson<{
      organization: AdminOrganizationItem;
      departments: Array<{ id: string; code: string; name: string; enabled: boolean }>;
      staff: Array<{
        subject: string;
        fullName: string;
        email: string;
        employeeNumber: string | null;
        staffRole: StaffRole;
        accountStatus: string;
        departmentName: string;
      }>;
      mappings: Array<{
        id: string;
        categoryLabel: string;
        municipalityCode: string;
        priority: number;
        enabled: boolean;
        categoryEnabled: boolean;
      }>;
      dependencies: OrganizationDependencies;
      auditHistory: Array<{ id: string; actorName: string; action: string; result: string; reason: string; createdAt: string }>;
    }>(`/api/internal/admin/organizations/${encodeURIComponent(id)}`, { signal }),

  createOrganization: (payload: Record<string, unknown>) =>
    reqJson<AdminOrganizationItem>('/api/internal/admin/organizations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateOrganization: (id: string, payload: Record<string, unknown>) =>
    reqJson<{ id: string; label: string; enabled: boolean }>(
      `/api/internal/admin/organizations/${encodeURIComponent(id)}`,
      { method: 'PUT', body: JSON.stringify(payload) }
    ),

  deactivateOrganization: (id: string, reason: string) =>
    reqJson<{ id: string; enabled: boolean }>(
      `/api/internal/admin/organizations/${encodeURIComponent(id)}/deactivate`,
      { method: 'POST', body: JSON.stringify({ reason }) }
    ),

  createDepartment: (agencyId: string, code: string, name: string) =>
    reqJson<{ id: string; code: string; name: string }>(
      `/api/internal/admin/organizations/${encodeURIComponent(agencyId)}/departments`,
      { method: 'POST', body: JSON.stringify({ code, name }) }
    ),

  associateOrganizationStaff: (agencyId: string, identitySubject: string, departmentId?: string | null) =>
    reqJson<{ identitySubject: string; agencyId: string }>(
      `/api/internal/admin/organizations/${encodeURIComponent(agencyId)}/staff`,
      { method: 'POST', body: JSON.stringify({ identitySubject, departmentId }) }
    ),

  listCategories: (params: AdminCategoryQueryParams, signal?: AbortSignal) =>
    reqJson<{ items: AdminCategoryRichItem[]; total: number; page: number; pageSize: number }>(
      `/api/internal/admin/categories${toQS(params)}`,
      { signal }
    ),

  upsertCategory: (isNew: boolean, payload: Record<string, unknown>) =>
    reqJson<Record<string, unknown>>('/api/internal/admin/categories', {
      method: isNew ? 'POST' : 'PUT',
      body: JSON.stringify(payload),
    }),

  listRoutingMappings: (params: { municipality?: string; category?: string; agencyId?: string; q?: string }, signal?: AbortSignal) =>
    reqJson<{ items: AdminRoutingMappingItem[]; total: number }>(
      `/api/internal/admin/routing-mappings${toQS(params)}`,
      { signal }
    ),

  createRoutingMapping: (payload: {
    municipalityCode: string;
    categoryLabel: string;
    agencyId: string;
    priority: number;
    enabled: boolean;
    notes?: string;
  }) =>
    reqJson<Record<string, unknown>>('/api/internal/admin/routing-mappings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateRoutingMapping: (id: string, payload: { priority?: number; enabled?: boolean; notes?: string }) =>
    reqJson<Record<string, unknown>>(`/api/internal/admin/routing-mappings/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteRoutingMapping: (id: string) =>
    reqJson<{ deleted: boolean }>(`/api/internal/admin/routing-mappings/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  validateRouting: (municipalityCode: string, categoryLabel: string, signal?: AbortSignal) =>
    reqJson<{
      municipalityCode: string;
      categoryLabel: string;
      categoryEnabled: boolean;
      categoryModelSupported: boolean;
      eligibleOpds: Array<{
        mappingId: string;
        agencyId: string;
        agencyLabel: string;
        priority: number;
        eligibleActiveStaff: number;
      }>;
      inactiveMappings: Array<{ mappingId: string; agencyLabel: string }>;
      opdsMissingActiveStaff: string[];
      warnings: string[];
      valid: boolean;
    }>(`/api/internal/admin/routing/validate${toQS({ municipalityCode, categoryLabel })}`, { signal }),

  listSLAPolicies: (signal?: AbortSignal) =>
    reqJson<{ items: AdminSLAPolicyVersionItem[]; total: number }>('/api/internal/admin/sla/policies', { signal }),

  createSLAPolicy: (payload: Record<string, unknown>) =>
    reqJson<{ policyId: string; policyVersionId: string }>('/api/internal/admin/sla/policies', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cloneSLAPolicyVersion: (policyId: string, payload: { sourceVersionId?: string; effectiveFrom?: string; calendarId?: string }) =>
    reqJson<{ policyVersionId: string; versionNumber: number }>(
      `/api/internal/admin/sla/policies/${encodeURIComponent(policyId)}/versions`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  updateSLADraftVersion: (versionId: string, payload: { calendarId: string; effectiveFrom: string; rules: AdminSLARule[] }) =>
    reqJson<{ policyVersionId: string }>(`/api/internal/admin/sla/versions/${encodeURIComponent(versionId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  publishSLAPolicyVersion: (versionId: string, reason?: string) =>
    reqJson<{ policyVersionId: string; status: string }>(
      `/api/internal/admin/sla/versions/${encodeURIComponent(versionId)}/publish`,
      { method: 'POST', body: JSON.stringify({ reason }) }
    ),

  archiveSLAPolicyVersion: (versionId: string) =>
    reqJson<{ policyVersionId: string; status: string }>(
      `/api/internal/admin/sla/versions/${encodeURIComponent(versionId)}/archive`,
      { method: 'POST', body: JSON.stringify({}) }
    ),

  previewSLAPolicy: (payload: { policyVersionId: string; submittedAt: string; complaintType: string }) =>
    reqJson<AdminSLAPreviewResponse>('/api/internal/admin/sla/preview', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listCalendars: (signal?: AbortSignal) =>
    reqJson<{ items: AdminCalendarItem[]; total: number }>('/api/internal/admin/calendars', { signal }),

  updateCalendar: (calendarId: string, payload: {
    name: string;
    timezone: string;
    workingDays: number[];
    effectiveFrom?: string | null;
    effectiveTo?: string | null;
    isActive: boolean;
  }) =>
    reqJson<Record<string, unknown>>(`/api/internal/admin/calendars/${encodeURIComponent(calendarId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  addCalendarException: (
    calendarId: string,
    payload: { exceptionDate: string; description: string; isWorkingDay: boolean; exceptionType: string }
  ) =>
    reqJson<AdminCalendarExceptionItem>(
      `/api/internal/admin/calendars/${encodeURIComponent(calendarId)}/exceptions`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  deleteCalendarException: (calendarId: string, exceptionId: string) =>
    reqJson<{ deleted: boolean }>(
      `/api/internal/admin/calendars/${encodeURIComponent(calendarId)}/exceptions/${encodeURIComponent(exceptionId)}`,
      { method: 'DELETE' }
    ),

  previewCalendarImport: (calendarId: string, entries: Array<{ exceptionDate: string; description: string; isWorkingDay: boolean; exceptionType: string }>) =>
    reqJson<{
      previewOnly: boolean;
      readyCount: number;
      duplicateCount: number;
      invalidCount: number;
      items: Array<{
        exceptionDate: string;
        description: string;
        isWorkingDay: boolean;
        exceptionType: string;
        status: 'ready' | 'duplicate' | 'invalid';
        reason: string;
      }>;
    }>(`/api/internal/admin/calendars/${encodeURIComponent(calendarId)}/import-preview`, {
      method: 'POST',
      body: JSON.stringify({ entries }),
    }),

  commitCalendarImport: (calendarId: string, entries: Array<{ exceptionDate: string; description: string; isWorkingDay: boolean; exceptionType: string }>) =>
    reqJson<{ committed: boolean; insertedCount: number; duplicateCount: number; invalidCount: number }>(
      `/api/internal/admin/calendars/${encodeURIComponent(calendarId)}/import`,
      { method: 'POST', body: JSON.stringify({ entries }) }
    ),

  listAuditLogs: (params: AdminAuditQueryParams, signal?: AbortSignal) =>
    reqJson<{ items: AdminAuditLogEntry[]; total: number; page: number; pageSize: number }>(
      `/api/internal/admin/audit-logs${toQS(params)}`,
      { signal }
    ),

  getIntegrationsHealth: (signal?: AbortSignal) =>
    reqJson<{
      checkedAt: string;
      overallStatus: IntegrationState;
      overallStatusLabel: string;
      services: IntegrationHealthServiceItem[];
      inferenceTelemetry: InferenceTelemetrySummary;
    }>('/api/internal/admin/integrations/health', { signal }),
};
