export type StaffRole = 'operator' | 'opdStaff' | 'sectionHead' | 'admin';

export interface SlaSloTarget {
  slaComplianceTargetPct: number;
  verificationTargetWorkingDays: number;
  opdResolutionTargetWorkingDays: number;
}

export interface OpdKpiMetric {
  agencyId: string;
  agencyLabel: string;
  enabled: boolean;
  totalAssigned: number;
  resolvedCount: number;
  inProgressCount: number;
  overdueCount: number;
  activeRfiCount: number;
  onTimePct: number;
  meetsSloTarget: boolean;
}

export interface OperatorKpiMetric {
  subject: string;
  fullName: string;
  email: string;
  employeeNumber: string | null;
  agencyLabel: string;
  accountStatus: string;
  decisionsMade: number;
  verifications: number;
  rfisIssued: number;
  rfisReviewed: number;
  totalActions: number;
}

export interface OperatorOwnTarget {
  subject: string;
  decisionsMade: number;
  verifications: number;
  rfisIssued: number;
  rfisReviewed: number;
  handledTotal: number;
  handledOverdue: number;
  queuePending: number;
  onTimePct: number;
  meetsSloTarget: boolean;
}

export interface KpiAnalyticsResponse {
  scope: StaffRole;
  slo: SlaSloTarget;
  summary?: {
    totalComplaints: number;
    pendingVerification: number;
    inProgressCount: number;
    resolvedCount: number;
    overdueCount: number;
    activeRfiCount: number;
    overallOnTimePct: number;
    meetsSloTarget: boolean;
  };
  myTarget?: OperatorOwnTarget;
  myOpdTarget?: OpdKpiMetric;
  opdMetrics: OpdKpiMetric[];
  operatorMetrics: OperatorKpiMetric[];
}

export interface AdminCategoryItem {
  label: string;
  enabled: boolean;
}

export interface AdminAgencyItem {
  id: string;
  label: string;
  enabled: boolean;
}

export interface AdminCatalogResponse {
  categories: AdminCategoryItem[];
  agencies: AdminAgencyItem[];
}

export interface StaffAccountItem {
  id: string;
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  enabled: boolean;
  roles: string[];
  primaryRole: StaffRole;
  createdAtMs?: number;
  agencyId?: string;
  agencyLabel?: string;
  employeeNumber?: string | null;
  municipalityCode?: string;
  accountStatus?: string;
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
    const msg = (await resp.text()).trim();
    throw new Error(msg || `Permintaan gagal (${resp.status})`);
  }
  return (await resp.json()) as T;
}

export const adminApi = {
  getKpiAnalytics: () => reqJson<KpiAnalyticsResponse>('/api/internal/analytics/kpi'),

  listAdminCatalog: () => reqJson<AdminCatalogResponse>('/api/internal/admin/catalog'),

  createCategory: (label: string) =>
    reqJson<AdminCategoryItem>('/api/internal/admin/catalog/categories', {
      method: 'POST',
      body: JSON.stringify({ label }),
    }),

  updateCategory: (oldLabel: string, newLabel: string, enabled: boolean) =>
    reqJson<AdminCategoryItem>('/api/internal/admin/catalog/categories', {
      method: 'PUT',
      body: JSON.stringify({ oldLabel, newLabel, enabled }),
    }),

  deleteCategory: (label: string) =>
    reqJson<{ deleted: boolean; disabled: boolean; label: string }>(
      `/api/internal/admin/catalog/categories?label=${encodeURIComponent(label)}`,
      { method: 'DELETE' }
    ),

  createAgency: (label: string) =>
    reqJson<AdminAgencyItem>('/api/internal/admin/catalog/agencies', {
      method: 'POST',
      body: JSON.stringify({ label }),
    }),

  updateAgency: (id: string, label: string, enabled: boolean) =>
    reqJson<AdminAgencyItem>(`/api/internal/admin/catalog/agencies/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ label, enabled }),
    }),

  deleteAgency: (id: string) =>
    reqJson<{ deleted: boolean; disabled: boolean; id: string }>(
      `/api/internal/admin/catalog/agencies/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  listStaffAccounts: () => reqJson<{ staff: StaffAccountItem[] }>('/api/internal/admin/staff'),

  createStaffAccount: (payload: {
    email: string;
    firstName: string;
    lastName: string;
    password: string;
    role: StaffRole;
    enabled: boolean;
    agencyId?: string;
    municipalityCode?: string;
    employeeNumber?: string;
  }) =>
    reqJson<{ user: StaffAccountItem }>('/api/internal/admin/staff', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateStaffAccount: (
    userId: string,
    payload: {
      firstName?: string;
      lastName?: string;
      enabled?: boolean;
      role?: StaffRole;
      newPassword?: string;
      agencyId?: string;
      employeeNumber?: string;
    }
  ) =>
    reqJson<{ user: StaffAccountItem }>(`/api/internal/admin/staff/${encodeURIComponent(userId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteStaffAccount: (userId: string) =>
    reqJson<{ deleted: boolean; userId: string }>(
      `/api/internal/admin/staff/${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    ),
};
