import type { ComplaintQueryParams } from '../api/lifecycle';
import type {
  AdminAuditQueryParams,
  AdminCategoryQueryParams,
  AdminOrganizationQueryParams,
  AdminStaffQueryParams,
} from '../api/adminPortal';

export const operatorKeys = {
  all: ['operator'] as const,
  dashboard: () => ['operator', 'dashboard'] as const,
  complaints: (params: ComplaintQueryParams) => ['operator', 'complaints', params] as const,
  mapComplaints: (params: ComplaintQueryParams) => ['operator', 'mapComplaints', params] as const,
  complaintRoot: (complaintId: string) => ['operator', 'complaint', complaintId] as const,
  effective: (complaintId: string) => ['operator', 'complaint', complaintId, 'effective'] as const,
  sla: (complaintId: string) => ['operator', 'complaint', complaintId, 'sla'] as const,
  rfis: (complaintId: string) => ['operator', 'complaint', complaintId, 'rfis'] as const,
  predictions: (complaintId: string) => ['operator', 'complaint', complaintId, 'predictions'] as const,
  classificationHistory: (complaintId: string) =>
    ['operator', 'complaint', complaintId, 'classificationHistory'] as const,
  assignments: (complaintId: string) => ['operator', 'complaint', complaintId, 'assignments'] as const,
  timeline: (complaintId: string) => ['operator', 'complaint', complaintId, 'timeline'] as const,
  messages: (complaintId: string, visibility: string) =>
    ['operator', 'complaint', complaintId, 'messages', visibility] as const,
  catalog: () => ['internal', 'routingCatalog'] as const,
  operators: () => ['internal', 'availableOperators'] as const,
  profile: () => ['internal', 'profile'] as const,
  organizations: () => ['internal', 'organizations'] as const,
};

export const adminKeys = {
  all: ['admin'] as const,
  dashboard: () => ['admin', 'dashboard'] as const,
  staff: (params: AdminStaffQueryParams) => ['admin', 'staff', params] as const,
  roles: () => ['admin', 'roles'] as const,
  municipalities: (q?: string, status?: string) => ['admin', 'municipalities', { q, status }] as const,
  municipalityDetail: (code: string) => ['admin', 'municipality', code] as const,
  organizations: (params: AdminOrganizationQueryParams) => ['admin', 'organizations', params] as const,
  organizationDetail: (id: string) => ['admin', 'organization', id] as const,
  categories: (params: AdminCategoryQueryParams) => ['admin', 'categories', params] as const,
  routingMappings: (params: { municipality?: string; category?: string; agencyId?: string; q?: string }) =>
    ['admin', 'routingMappings', params] as const,
  routingValidation: (municipalityCode: string, categoryLabel: string) =>
    ['admin', 'routingValidation', { municipalityCode, categoryLabel }] as const,
  slaPolicies: () => ['admin', 'slaPolicies'] as const,
  calendars: () => ['admin', 'calendars'] as const,
  auditLogs: (params: AdminAuditQueryParams) => ['admin', 'auditLogs', params] as const,
  integrationsHealth: () => ['admin', 'integrationsHealth'] as const,
};

export const kasiKeys = {
  all: ['kasi'] as const,
  dashboard: (params?: Record<string, unknown>) => ['kasi', 'dashboard', params ?? {}] as const,
  complaints: (params?: Record<string, unknown>) => ['kasi', 'complaints', params ?? {}] as const,
  operatorPerformance: (params?: Record<string, unknown>) => ['kasi', 'operatorPerformance', params ?? {}] as const,
  opdPerformance: (params?: Record<string, unknown>) => ['kasi', 'opdPerformance', params ?? {}] as const,
  slaAnalytics: (params?: Record<string, unknown>) => ['kasi', 'slaAnalytics', params ?? {}] as const,
  workload: () => ['kasi', 'workload'] as const,
  reassignmentOptions: (complaintId: string) => ['kasi', 'reassignmentOptions', complaintId] as const,
  trends: (params?: Record<string, unknown>) => ['kasi', 'trends', params ?? {}] as const,
  geospatial: (params?: Record<string, unknown>) => ['kasi', 'geospatial', params ?? {}] as const,
  viral: (params?: Record<string, unknown>) => ['kasi', 'viral', params ?? {}] as const,
  interventions: (params?: Record<string, unknown>) => ['kasi', 'interventions', params ?? {}] as const,
  feedbackOverview: (params?: Record<string, unknown>) => ['kasi', 'feedbackOverview', params ?? {}] as const,
  feedbackTrends: (params?: Record<string, unknown>) => ['kasi', 'feedbackTrends', params ?? {}] as const,
  feedbackOpd: (params?: Record<string, unknown>) => ['kasi', 'feedbackOpd', params ?? {}] as const,
  feedbackAspects: (params?: Record<string, unknown>) => ['kasi', 'feedbackAspects', params ?? {}] as const,
  feedbackExcerpts: (params?: Record<string, unknown>) => ['kasi', 'feedbackExcerpts', params ?? {}] as const,
};
