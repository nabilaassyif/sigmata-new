import { ApiRequestError } from './lifecycle.ts';

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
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
    const raw = (await resp.text().catch(() => '')).trim();
    throw new ApiRequestError(resp.status, raw || resp.statusText);
  }
  return resp.status === 204 ? (null as T) : ((await resp.json()) as T);
}

export type KasiPeriodPreset = 'today' | '7d' | '30d' | 'month' | 'custom';

export interface KasiFilterParams {
  preset?: KasiPeriodPreset;
  from?: string;
  to?: string;
  category?: string;
  agencyId?: string;
  district?: string;
  stage?: string;
  priority?: 'critical' | 'high' | 'normal' | '';
  granularity?: 'daily' | 'weekly' | 'monthly';
}

export function buildKasiFilterQuery(
  filters: KasiFilterParams = {},
  extra: Record<string, string | number | boolean | undefined | null> = {}
): string {
  const sp = new URLSearchParams();
  if (filters.preset) sp.set('preset', filters.preset);
  if (filters.preset === 'custom') {
    if (filters.from) sp.set('from', filters.from);
    if (filters.to) sp.set('to', filters.to);
  }
  if (filters.category) sp.set('category', filters.category);
  if (filters.agencyId) sp.set('agencyId', filters.agencyId);
  if (filters.district) sp.set('district', filters.district);
  if (filters.stage) sp.set('stage', filters.stage);
  if (filters.priority) sp.set('priority', filters.priority);
  if (filters.granularity) sp.set('granularity', filters.granularity);
  for (const [k, v] of Object.entries(extra)) {
    if (v !== undefined && v !== null && v !== '') {
      sp.set(k, String(v));
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export interface KasiDashboardResponse {
  refreshedAt: string;
  municipality: {
    id: string;
    code: string;
    name: string;
  };
  period: {
    preset: string;
    from: string;
    to: string;
    precedingFrom: string;
    precedingTo: string;
  };
  kpis: {
    totalComplaints: number;
    precedingTotalComplaints: number;
    volumeDeltaPct: number | null;
    openBacklog: number;
    unassignedCount: number;
    overdueCount: number;
    approachingSlaCount: number;
    resolvedCount: number;
    slaCompliancePct: number | null;
    slaEvaluatedCount: number;
    medianVerificationMin: number | null;
    medianDispositionMin: number | null;
    medianResolutionHours: number | null;
    activeOperatorsCount: number;
    availableOperatorsCount: number;
    overloadedOperatorsCount: number;
    viralPublicCount: number;
  };
  stageCounts: Array<{ stage: string; count: number }>;
  bottlenecks: Array<{
    stage: string;
    label: string;
    wip: number;
    overdue: number;
  }>;
  topCategories: Array<{ label: string; count: number }>;
  topDistricts: Array<{ label: string; count: number }>;
  alerts: Array<{
    id: string;
    category: string;
    title: string;
    detail: string;
    severity: string;
    count: number;
    targetPath: string;
  }>;
  recentInterventions: Array<{
    id: string;
    complaintId: string;
    officialNumber: string;
    actorName: string;
    interventionType: string;
    reason: string;
    outcome: string;
    createdAt: string;
  }>;
  filterOptions: {
    categories: string[];
    districts: string[];
    agencies: Array<{ id: string; label: string }>;
  };
}

export interface KasiComplaintItem {
  id: string;
  officialNumber: string;
  title: string;
  descriptionExcerpt: string;
  workflowStage: string;
  complaintType: string;
  categoryLabel: string;
  agencyId: string | null;
  agencyLabel: string;
  assignedOperatorSubject: string | null;
  assignedOperatorName: string | null;
  effectiveDistrict: string;
  isPublic: boolean;
  isUnassigned: boolean;
  upvotes: number;
  corroborations: number;
  priorityScore: number;
  slaStatus: string;
  urgencyLevel: string;
  isViral: boolean;
  slaDueAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface KasiComplaintsResponse {
  refreshedAt: string;
  total: number;
  limit: number;
  offset: number;
  items: KasiComplaintItem[];
}

export interface KasiOperatorPerformanceItem {
  subject: string;
  fullName: string;
  email: string;
  employeeNumber: string | null;
  isAvailable: boolean;
  assignedComplaints: number;
  activeWorkload: number;
  completedVerifications: number;
  completedDispositions: number;
  pendingVerification: number;
  pendingDisposition: number;
  pendingResolutionReview: number;
  unansweredChats: number;
  verificationSampleSize: number;
  medianVerificationMin: number | null;
  p90VerificationMin: number | null;
  p95VerificationMin: number | null;
  dispositionSampleSize: number;
  medianDispositionMin: number | null;
  p90DispositionMin: number | null;
  p95DispositionMin: number | null;
  operatorSlaCompliancePct: number | null;
  operatorSlaSampleSize: number;
  imbalanceStatus: 'overload' | 'seimbang' | 'kapasitas_tersedia';
}

export interface KasiOperatorPerformanceResponse {
  refreshedAt: string;
  meanActiveWorkload: number;
  operators: KasiOperatorPerformanceItem[];
}

export interface KasiOpdPerformanceItem {
  agencyId: string;
  agencyLabel: string;
  assignedTotal: number;
  acceptedCount: number;
  returnedCount: number;
  activeOpenCount: number;
  resolvedCount: number;
  acceptanceRatePct: number | null;
  returnRatePct: number | null;
  slaBreachCount: number;
  slaEvaluatedCount: number;
  slaCompliancePct: number | null;
  responseSampleSize: number;
  medianResponseHours: number | null;
  p90ResponseHours: number | null;
  p95ResponseHours: number | null;
  handlingSampleSize: number;
  medianHandlingHours: number | null;
  p90HandlingHours: number | null;
  p95HandlingHours: number | null;
}

export interface KasiOpdPerformanceResponse {
  refreshedAt: string;
  agencies: KasiOpdPerformanceItem[];
}

export interface KasiSlaAnalyticsResponse {
  refreshedAt: string;
  statutoryComplianceIndependent: boolean;
  summary: {
    evaluatedCount: number;
    compliantCount: number;
    breachedCount: number;
    complianceRatePct: number | null;
    activeTotal: number;
    activeBreached: number;
    approachingCount: number;
    withinLimitCount: number;
  };
  byPolicy: Array<{
    policyCode: string;
    totalCount: number;
    compliantCount: number;
    breachedCount: number;
    complianceRatePct: number | null;
  }>;
  riskDistribution: {
    withinLimit: number;
    approaching: number;
    critical: number;
    overdue: number;
  };
  highRiskComplaints: Array<{
    id: string;
    officialNumber: string;
    title: string;
    workflowStage: string;
    categoryLabel: string;
    agencyLabel: string;
    assignedOperatorSubject: string | null;
    assignedOperatorName: string | null;
    slaStatus: string;
    slaDueAt: string;
    priorityScore: number;
    minutesRemaining: number;
  }>;
}

export interface KasiWorkloadResponse {
  refreshedAt: string;
  summary: {
    unassignedCount: number;
    totalActiveWorkload: number;
    totalOperators: number;
    availableOperators: number;
    overloadedOperators: number;
    meanActiveWorkload: number;
  };
  unassignedComplaints: Array<{
    id: string;
    officialNumber: string;
    title: string;
    workflowStage: string;
    complaintType: string;
    categoryLabel: string;
    effectiveDistrict: string;
    priorityScore: number;
    slaStatus: string;
    urgencyLevel: string;
    slaDueAt: string;
    createdAt: string;
    updatedAt: string;
  }>;
  operators: Array<{
    subject: string;
    fullName: string;
    email: string;
    employeeNumber: string | null;
    isAvailable: boolean;
    availabilityUpdatedAt: string;
    activeWorkload: number;
    overdueCount: number;
    approachingCount: number;
    pendingVerification: number;
    pendingDisposition: number;
    pendingResolutionReview: number;
    imbalanceStatus: 'overload' | 'seimbang' | 'kapasitas_tersedia';
  }>;
}

export interface KasiReassignmentOptionsResponse {
  complaint: {
    id: string;
    officialNumber: string;
    title: string;
    workflowStage: string;
    categoryLabel: string;
    agencyLabel: string;
    assignedOperatorSubject: string | null;
    assignedOperatorName: string | null;
    slaDueAt: string;
    updatedAt: string;
  };
  candidates: Array<{
    subject: string;
    fullName: string;
    email: string;
    employeeNumber: string | null;
    accountStatus: string;
    isAvailable: boolean;
    activeWorkload: number;
    overdueCount: number;
    eligible: boolean;
    ineligibleReason: string | null;
  }>;
}

export interface KasiReassignPayload {
  targetOperatorSubject: string;
  reason: string;
  expectedUpdatedAt?: string;
  expectedCurrentOperator?: string | null;
}

export interface KasiReassignResponse {
  interventionId: string;
  complaintId: string;
  interventionType: string;
  assignedOperatorSubject: string;
  assignedOperatorName: string;
  previousOperatorSubject: string | null;
  slaDueAt: string;
  updatedAt: string;
  slaDeadlinePreserved: boolean;
}

export interface KasiTrendsResponse {
  refreshedAt: string;
  granularity: 'daily' | 'weekly' | 'monthly';
  series: Array<{
    bucketStart: string;
    inflow: number;
    resolved: number;
    rejected: number;
  }>;
  stageBottlenecks: Array<{
    stage: string;
    label: string;
    wip: number;
    sampleSize: number;
    medianHours: number | null;
    p90Hours: number | null;
    p95Hours: number | null;
  }>;
  openAgeDistribution: {
    lt24h: number;
    d1to3: number;
    d3to7: number;
    gt7d: number;
  };
  dataAvailabilityNotes: string[];
}

export interface KasiGeospatialResponse {
  refreshedAt: string;
  municipalityCode: string;
  totalComplaintsAnalyzed: number;
  mappedPublicPointsCount: number;
  unmappedCount: number;
  suppressedSensitiveCount: number;
  boundariesAvailable: boolean;
  populationDenominatorsAvailable: boolean;
  dataGaps: string[];
  points: Array<{
    id: string;
    officialNumber: string;
    title: string;
    workflowStage: string;
    categoryLabel: string;
    effectiveDistrict: string;
    priorityScore: number;
    slaStatus: string;
    urgencyLevel: string;
    latitude: number;
    longitude: number;
  }>;
  heatmapGrid: Array<{
    latitude: number;
    longitude: number;
    count: number;
    overdue: number;
    avgPriority: number;
  }>;
  districtSummary: Array<{
    district: string;
    totalComplaints: number;
    activeOpen: number;
    overdueCount: number;
    avgPriority: number;
    geolocatedCount: number;
  }>;
}

export interface KasiViralResponse {
  refreshedAt: string;
  totalPublic: number;
  viralActiveCount: number;
  thresholds: {
    upvotes: number;
    corroborations: number;
  };
  items: Array<{
    id: string;
    officialNumber: string;
    title: string;
    workflowStage: string;
    categoryLabel: string;
    agencyLabel: string;
    effectiveDistrict: string;
    assignedOperatorSubject: string | null;
    assignedOperatorName: string | null;
    upvotes: number;
    corroborations: number;
    upvotes24h: number;
    corroborations24h: number;
    trendingScore: number;
    priorityScore: number;
    isViral: boolean;
    viralStatus: 'viral_meningkat' | 'diperhatikan_publik' | 'normal';
    slaStatus: string;
    slaDueAt: string;
    createdAt: string;
  }>;
}

export interface KasiInterventionItem {
  id: string;
  complaintId: string;
  officialNumber: string;
  complaintTitle: string;
  actorSubject: string;
  actorName: string;
  actorRole: string;
  interventionType: string;
  reason: string;
  previousState: Record<string, unknown> | null;
  newState: Record<string, unknown> | null;
  outcome: 'succeeded' | 'rejected' | 'conflict' | 'failed';
  errorMessage: string | null;
  createdAt: string;
}

export interface KasiInterventionsResponse {
  refreshedAt: string;
  total: number;
  limit: number;
  offset: number;
  items: KasiInterventionItem[];
}

function contractMismatch(endpoint: string, detail: string): never {
  throw new Error(`Kontrak API Kasi tidak sesuai (${endpoint}): ${detail}`);
}

function assertRecord(val: unknown, endpoint: string, label: string): Record<string, unknown> {
  if (typeof val !== 'object' || val === null || Array.isArray(val)) {
    contractMismatch(endpoint, `field '${label}' harus berupa objek`);
  }
  return val as Record<string, unknown>;
}

function assertArray(val: unknown, endpoint: string, label: string): unknown[] {
  if (!Array.isArray(val)) {
    contractMismatch(endpoint, `field '${label}' harus berupa array`);
  }
  return val;
}

function assertString(val: unknown, endpoint: string, label: string): void {
  if (typeof val !== 'string') {
    contractMismatch(endpoint, `field '${label}' harus berupa string`);
  }
}

function assertNumber(val: unknown, endpoint: string, label: string): void {
  if (typeof val !== 'number' || Number.isNaN(val)) {
    contractMismatch(endpoint, `field '${label}' harus berupa number`);
  }
}

function assertNullableNumber(val: unknown, endpoint: string, label: string): void {
  if (val !== null && (typeof val !== 'number' || Number.isNaN(val))) {
    contractMismatch(endpoint, `field '${label}' harus berupa number atau null`);
  }
}

function assertBoolean(val: unknown, endpoint: string, label: string): void {
  if (typeof val !== 'boolean') {
    contractMismatch(endpoint, `field '${label}' harus berupa boolean`);
  }
}

export function assertKasiDashboardResponse(data: unknown): KasiDashboardResponse {
  const ep = '/api/v1/kasi/dashboard';
  const root = assertRecord(data, ep, 'root');
  assertString(root.refreshedAt, ep, 'refreshedAt');

  const mun = assertRecord(root.municipality, ep, 'municipality');
  assertString(mun.id, ep, 'municipality.id');
  assertString(mun.code, ep, 'municipality.code');
  assertString(mun.name, ep, 'municipality.name');

  const period = assertRecord(root.period, ep, 'period');
  assertString(period.preset, ep, 'period.preset');
  assertString(period.from, ep, 'period.from');
  assertString(period.to, ep, 'period.to');
  assertString(period.precedingFrom, ep, 'period.precedingFrom');
  assertString(period.precedingTo, ep, 'period.precedingTo');

  const kpis = assertRecord(root.kpis, ep, 'kpis');
  for (const key of [
    'totalComplaints',
    'precedingTotalComplaints',
    'openBacklog',
    'unassignedCount',
    'overdueCount',
    'approachingSlaCount',
    'resolvedCount',
    'slaEvaluatedCount',
    'activeOperatorsCount',
    'availableOperatorsCount',
    'overloadedOperatorsCount',
    'viralPublicCount',
  ]) {
    assertNumber(kpis[key], ep, `kpis.${key}`);
  }
  for (const key of [
    'volumeDeltaPct',
    'slaCompliancePct',
    'medianVerificationMin',
    'medianDispositionMin',
    'medianResolutionHours',
  ]) {
    assertNullableNumber(kpis[key], ep, `kpis.${key}`);
  }

  for (const item of assertArray(root.stageCounts, ep, 'stageCounts')) {
    const rec = assertRecord(item, ep, 'stageCounts[]');
    assertString(rec.stage, ep, 'stageCounts[].stage');
    assertNumber(rec.count, ep, 'stageCounts[].count');
  }
  for (const item of assertArray(root.bottlenecks, ep, 'bottlenecks')) {
    const rec = assertRecord(item, ep, 'bottlenecks[]');
    assertString(rec.stage, ep, 'bottlenecks[].stage');
    assertString(rec.label, ep, 'bottlenecks[].label');
    assertNumber(rec.wip, ep, 'bottlenecks[].wip');
    assertNumber(rec.overdue, ep, 'bottlenecks[].overdue');
  }
  for (const item of assertArray(root.topCategories, ep, 'topCategories')) {
    const rec = assertRecord(item, ep, 'topCategories[]');
    assertString(rec.label, ep, 'topCategories[].label');
    assertNumber(rec.count, ep, 'topCategories[].count');
  }
  for (const item of assertArray(root.topDistricts, ep, 'topDistricts')) {
    const rec = assertRecord(item, ep, 'topDistricts[]');
    assertString(rec.label, ep, 'topDistricts[].label');
    assertNumber(rec.count, ep, 'topDistricts[].count');
  }
  for (const item of assertArray(root.alerts, ep, 'alerts')) {
    const rec = assertRecord(item, ep, 'alerts[]');
    assertString(rec.id, ep, 'alerts[].id');
    assertString(rec.category, ep, 'alerts[].category');
    assertString(rec.title, ep, 'alerts[].title');
    assertString(rec.detail, ep, 'alerts[].detail');
    assertString(rec.severity, ep, 'alerts[].severity');
    assertNumber(rec.count, ep, 'alerts[].count');
    assertString(rec.targetPath, ep, 'alerts[].targetPath');
  }
  for (const item of assertArray(root.recentInterventions, ep, 'recentInterventions')) {
    const rec = assertRecord(item, ep, 'recentInterventions[]');
    assertString(rec.id, ep, 'recentInterventions[].id');
    assertString(rec.complaintId, ep, 'recentInterventions[].complaintId');
    assertString(rec.interventionType, ep, 'recentInterventions[].interventionType');
    assertString(rec.outcome, ep, 'recentInterventions[].outcome');
    assertString(rec.createdAt, ep, 'recentInterventions[].createdAt');
  }

  const filterOpts = assertRecord(root.filterOptions, ep, 'filterOptions');
  assertArray(filterOpts.categories, ep, 'filterOptions.categories');
  assertArray(filterOpts.districts, ep, 'filterOptions.districts');
  for (const ag of assertArray(filterOpts.agencies, ep, 'filterOptions.agencies')) {
    const rec = assertRecord(ag, ep, 'filterOptions.agencies[]');
    assertString(rec.id, ep, 'filterOptions.agencies[].id');
    assertString(rec.label, ep, 'filterOptions.agencies[].label');
  }

  return data as KasiDashboardResponse;
}

export function assertKasiOperatorPerformanceResponse(
  data: unknown
): KasiOperatorPerformanceResponse {
  const ep = '/api/v1/kasi/operators/performance';
  const root = assertRecord(data, ep, 'root');
  assertString(root.refreshedAt, ep, 'refreshedAt');
  assertNumber(root.meanActiveWorkload, ep, 'meanActiveWorkload');
  const ops = assertArray(root.operators, ep, 'operators');
  for (const item of ops) {
    const rec = assertRecord(item, ep, 'operators[]');
    assertString(rec.subject, ep, 'operators[].subject');
    assertString(rec.fullName, ep, 'operators[].fullName');
    assertString(rec.email, ep, 'operators[].email');
    assertBoolean(rec.isAvailable, ep, 'operators[].isAvailable');
    for (const key of [
      'assignedComplaints',
      'activeWorkload',
      'completedVerifications',
      'completedDispositions',
      'pendingVerification',
      'pendingDisposition',
      'pendingResolutionReview',
      'unansweredChats',
      'verificationSampleSize',
      'dispositionSampleSize',
      'operatorSlaSampleSize',
    ]) {
      assertNumber(rec[key], ep, `operators[].${key}`);
    }
    for (const key of [
      'medianVerificationMin',
      'p90VerificationMin',
      'p95VerificationMin',
      'medianDispositionMin',
      'p90DispositionMin',
      'p95DispositionMin',
      'operatorSlaCompliancePct',
    ]) {
      assertNullableNumber(rec[key], ep, `operators[].${key}`);
    }
    if (
      rec.imbalanceStatus !== 'overload' &&
      rec.imbalanceStatus !== 'seimbang' &&
      rec.imbalanceStatus !== 'kapasitas_tersedia'
    ) {
      contractMismatch(ep, `operators[].imbalanceStatus tidak valid: ${String(rec.imbalanceStatus)}`);
    }
  }
  return data as KasiOperatorPerformanceResponse;
}

export function assertKasiOpdPerformanceResponse(data: unknown): KasiOpdPerformanceResponse {
  const ep = '/api/v1/kasi/opd/performance';
  const root = assertRecord(data, ep, 'root');
  assertString(root.refreshedAt, ep, 'refreshedAt');
  for (const item of assertArray(root.agencies, ep, 'agencies')) {
    const rec = assertRecord(item, ep, 'agencies[]');
    assertString(rec.agencyId, ep, 'agencies[].agencyId');
    assertString(rec.agencyLabel, ep, 'agencies[].agencyLabel');
    for (const key of [
      'assignedTotal',
      'acceptedCount',
      'returnedCount',
      'activeOpenCount',
      'resolvedCount',
      'slaBreachCount',
      'slaEvaluatedCount',
      'responseSampleSize',
      'handlingSampleSize',
    ]) {
      assertNumber(rec[key], ep, `agencies[].${key}`);
    }
    for (const key of [
      'acceptanceRatePct',
      'returnRatePct',
      'slaCompliancePct',
      'medianResponseHours',
      'p90ResponseHours',
      'p95ResponseHours',
      'medianHandlingHours',
      'p90HandlingHours',
      'p95HandlingHours',
    ]) {
      assertNullableNumber(rec[key], ep, `agencies[].${key}`);
    }
  }
  return data as KasiOpdPerformanceResponse;
}

export function assertKasiSlaAnalyticsResponse(data: unknown): KasiSlaAnalyticsResponse {
  const ep = '/api/v1/kasi/sla/analytics';
  const root = assertRecord(data, ep, 'root');
  assertString(root.refreshedAt, ep, 'refreshedAt');
  assertBoolean(root.statutoryComplianceIndependent, ep, 'statutoryComplianceIndependent');

  const summary = assertRecord(root.summary, ep, 'summary');
  for (const key of [
    'evaluatedCount',
    'compliantCount',
    'breachedCount',
    'activeTotal',
    'activeBreached',
    'approachingCount',
    'withinLimitCount',
  ]) {
    assertNumber(summary[key], ep, `summary.${key}`);
  }
  assertNullableNumber(summary.complianceRatePct, ep, 'summary.complianceRatePct');

  for (const item of assertArray(root.byPolicy, ep, 'byPolicy')) {
    const rec = assertRecord(item, ep, 'byPolicy[]');
    assertString(rec.policyCode, ep, 'byPolicy[].policyCode');
    assertNumber(rec.totalCount, ep, 'byPolicy[].totalCount');
    assertNumber(rec.compliantCount, ep, 'byPolicy[].compliantCount');
    assertNumber(rec.breachedCount, ep, 'byPolicy[].breachedCount');
    assertNullableNumber(rec.complianceRatePct, ep, 'byPolicy[].complianceRatePct');
  }

  const dist = assertRecord(root.riskDistribution, ep, 'riskDistribution');
  for (const key of ['withinLimit', 'approaching', 'critical', 'overdue']) {
    assertNumber(dist[key], ep, `riskDistribution.${key}`);
  }

  for (const item of assertArray(root.highRiskComplaints, ep, 'highRiskComplaints')) {
    const rec = assertRecord(item, ep, 'highRiskComplaints[]');
    assertString(rec.id, ep, 'highRiskComplaints[].id');
    assertString(rec.officialNumber, ep, 'highRiskComplaints[].officialNumber');
    assertString(rec.title, ep, 'highRiskComplaints[].title');
    assertString(rec.workflowStage, ep, 'highRiskComplaints[].workflowStage');
    assertString(rec.categoryLabel, ep, 'highRiskComplaints[].categoryLabel');
    assertString(rec.agencyLabel, ep, 'highRiskComplaints[].agencyLabel');
    assertString(rec.slaStatus, ep, 'highRiskComplaints[].slaStatus');
    assertString(rec.slaDueAt, ep, 'highRiskComplaints[].slaDueAt');
    assertNumber(rec.priorityScore, ep, 'highRiskComplaints[].priorityScore');
    assertNumber(rec.minutesRemaining, ep, 'highRiskComplaints[].minutesRemaining');
  }

  return data as KasiSlaAnalyticsResponse;
}

export function assertKasiTrendsResponse(data: unknown): KasiTrendsResponse {
  const ep = '/api/v1/kasi/trends';
  const root = assertRecord(data, ep, 'root');
  assertString(root.refreshedAt, ep, 'refreshedAt');
  if (
    root.granularity !== 'daily' &&
    root.granularity !== 'weekly' &&
    root.granularity !== 'monthly'
  ) {
    contractMismatch(ep, `granularity tidak valid: ${String(root.granularity)}`);
  }

  for (const item of assertArray(root.series, ep, 'series')) {
    const rec = assertRecord(item, ep, 'series[]');
    assertString(rec.bucketStart, ep, 'series[].bucketStart');
    assertNumber(rec.inflow, ep, 'series[].inflow');
    assertNumber(rec.resolved, ep, 'series[].resolved');
    assertNumber(rec.rejected, ep, 'series[].rejected');
  }

  for (const item of assertArray(root.stageBottlenecks, ep, 'stageBottlenecks')) {
    const rec = assertRecord(item, ep, 'stageBottlenecks[]');
    assertString(rec.stage, ep, 'stageBottlenecks[].stage');
    assertString(rec.label, ep, 'stageBottlenecks[].label');
    assertNumber(rec.wip, ep, 'stageBottlenecks[].wip');
    assertNumber(rec.sampleSize, ep, 'stageBottlenecks[].sampleSize');
    assertNullableNumber(rec.medianHours, ep, 'stageBottlenecks[].medianHours');
    assertNullableNumber(rec.p90Hours, ep, 'stageBottlenecks[].p90Hours');
    assertNullableNumber(rec.p95Hours, ep, 'stageBottlenecks[].p95Hours');
  }

  const age = assertRecord(root.openAgeDistribution, ep, 'openAgeDistribution');
  for (const key of ['lt24h', 'd1to3', 'd3to7', 'gt7d']) {
    assertNumber(age[key], ep, `openAgeDistribution.${key}`);
  }

  for (const note of assertArray(root.dataAvailabilityNotes, ep, 'dataAvailabilityNotes')) {
    assertString(note, ep, 'dataAvailabilityNotes[]');
  }

  return data as KasiTrendsResponse;
}

export type FeedbackAspectKey =
  | 'response_speed'
  | 'resolution_effectiveness'
  | 'staff_professionalism'
  | 'communication_quality'
  | 'procedural_accessibility'
  | 'transparency'
  | 'resolution_durability'
  | 'fairness';

export type FeedbackSentimentKey =
  | 'positive'
  | 'negative'
  | 'neutral'
  | 'mixed'
  | 'not_mentioned';

export interface FeedbackFilterParams extends KasiFilterParams {
  aspect?: FeedbackAspectKey | '';
  sentiment?: Exclude<FeedbackSentimentKey, 'not_mentioned'> | '';
}

export interface KasiFeedbackOverviewResponse {
  municipalityId: string;
  municipalityName: string;
  periodFrom: string;
  periodTo: string;
  timezone: string;
  minSampleThreshold: number;
  insufficientSample: boolean;
  totalResolvedComplaints: number;
  totalFeedback: number;
  responseRatePct: number | null;
  serviceRating: {
    count: number;
    mean: number | null;
    median: number | null;
    distribution: Record<string, number>;
  };
  speedRating: {
    count: number;
    mean: number | null;
    median: number | null;
    distribution: Record<string, number>;
  };
  absaCoverage: {
    absaEnabled: boolean;
    totalWithComment: number;
    analyzedCount: number;
    pendingCount: number;
    processingCount: number;
    failedCount: number;
    skippedCount: number;
    disabledCount: number;
    coverageRatePct: number | null;
  };
  alignedSlaComparison: {
    evaluatedInstances: number;
    compliantInstances: number;
    breachedInstances: number;
    complianceRatePct: number | null;
  };
  aiDisclosure: string;
}

export interface KasiFeedbackTrendsResponse {
  granularity: 'daily' | 'weekly' | 'monthly';
  timezone: string;
  minSampleThreshold: number;
  series: Array<{
    bucketKey: string;
    responseCount: number;
    avgServiceRating: number | null;
    avgSpeedRating: number | null;
    mentionedAspectCount: number;
    negativeAspectCount: number;
    negativeAspectRatePct: number | null;
    insufficientSample: boolean;
  }>;
}

export interface KasiFeedbackOpdResponse {
  minSampleThreshold: number;
  aiDisclosure: string;
  items: Array<{
    responsibleOpdId: string | null;
    responsibleOpdLabel: string;
    resolvedComplaints: number;
    feedbackCount: number;
    responseRatePct: number | null;
    avgServiceRating: number | null;
    avgSpeedRating: number | null;
    alignedSlaCompliancePct: number | null;
    alignedSlaEvaluated: number;
    topNegativeAspect: FeedbackAspectKey | null;
    topNegativeAspectLabel: string | null;
    insufficientSample: boolean;
  }>;
}

export interface KasiFeedbackAspectItem {
  aspect: FeedbackAspectKey;
  aspectLabel: string;
  analyzedFeedbackCount: number;
  mentionedCount: number;
  notMentionedCount: number;
  mentionFrequencyPct: number | null;
  positiveCount: number;
  negativeCount: number;
  neutralCount: number;
  mixedCount: number;
  positivePct: number | null;
  negativePct: number | null;
  neutralPct: number | null;
  mixedPct: number | null;
  insufficientSample: boolean;
}

export interface KasiFeedbackAspectsResponse {
  taxonomyVersion: string;
  promptVersion: string;
  minSampleThreshold: number;
  analyzedFeedbackCount: number;
  aiDisclosure: string;
  aspects: KasiFeedbackAspectItem[];
  topDissatisfactionFactors: KasiFeedbackAspectItem[];
}

export interface KasiFeedbackExcerptsResponse {
  total: number;
  limit: number;
  offset: number;
  items: Array<{
    analysisId: string;
    feedbackId: string;
    aspect: FeedbackAspectKey;
    aspectLabel: string;
    sentiment: FeedbackSentimentKey;
    evidenceExcerpt: string;
    responsibleOpdLabel: string;
    categoryLabel: string;
    serviceRating: number;
    speedRating: number;
    modelId: string;
    promptVersion: string;
    createdAt: string;
  }>;
}

export function assertKasiFeedbackOverviewResponse(
  data: unknown
): KasiFeedbackOverviewResponse {
  const ep = '/api/v1/kasi/feedback/overview';
  const root = assertRecord(data, ep, 'root');
  assertString(root.municipalityId, ep, 'municipalityId');
  assertNumber(root.minSampleThreshold, ep, 'minSampleThreshold');
  assertBoolean(root.insufficientSample, ep, 'insufficientSample');
  assertNumber(root.totalResolvedComplaints, ep, 'totalResolvedComplaints');
  assertNumber(root.totalFeedback, ep, 'totalFeedback');
  assertNullableNumber(root.responseRatePct, ep, 'responseRatePct');
  const svc = assertRecord(root.serviceRating, ep, 'serviceRating');
  assertNumber(svc.count, ep, 'serviceRating.count');
  assertNullableNumber(svc.mean, ep, 'serviceRating.mean');
  assertNullableNumber(svc.median, ep, 'serviceRating.median');
  const spd = assertRecord(root.speedRating, ep, 'speedRating');
  assertNumber(spd.count, ep, 'speedRating.count');
  assertNullableNumber(spd.mean, ep, 'speedRating.mean');
  assertNullableNumber(spd.median, ep, 'speedRating.median');
  assertString(root.aiDisclosure, ep, 'aiDisclosure');
  return data as KasiFeedbackOverviewResponse;
}

export function assertKasiFeedbackAspectsResponse(
  data: unknown
): KasiFeedbackAspectsResponse {
  const ep = '/api/v1/kasi/feedback/aspects';
  const root = assertRecord(data, ep, 'root');
  assertString(root.taxonomyVersion, ep, 'taxonomyVersion');
  assertString(root.promptVersion, ep, 'promptVersion');
  assertNumber(root.analyzedFeedbackCount, ep, 'analyzedFeedbackCount');
  assertString(root.aiDisclosure, ep, 'aiDisclosure');
  const aspects = assertArray(root.aspects, ep, 'aspects');
  for (const item of aspects) {
    const row = assertRecord(item, ep, 'aspects[]');
    assertString(row.aspect, ep, 'aspects[].aspect');
    assertNumber(row.mentionedCount, ep, 'aspects[].mentionedCount');
    assertNullableNumber(row.positivePct, ep, 'aspects[].positivePct');
    assertNullableNumber(row.negativePct, ep, 'aspects[].negativePct');
    assertBoolean(row.insufficientSample, ep, 'aspects[].insufficientSample');
  }
  return data as KasiFeedbackAspectsResponse;
}

export const kasiApi = {
  getDashboard: async (filters?: KasiFilterParams, signal?: AbortSignal) =>
    assertKasiDashboardResponse(
      await apiFetch<unknown>(`/api/v1/kasi/dashboard${buildKasiFilterQuery(filters)}`, { signal })
    ),

  getComplaints: (
    filters?: KasiFilterParams,
    opts?: {
      tab?: string;
      search?: string;
      operatorSubject?: string;
      sortBy?: string;
      limit?: number;
      offset?: number;
    },
    signal?: AbortSignal
  ) =>
    apiFetch<KasiComplaintsResponse>(
      `/api/v1/kasi/complaints${buildKasiFilterQuery(filters, opts)}`,
      { signal }
    ),

  getOperatorPerformance: async (filters?: KasiFilterParams, signal?: AbortSignal) =>
    assertKasiOperatorPerformanceResponse(
      await apiFetch<unknown>(
        `/api/v1/kasi/operators/performance${buildKasiFilterQuery(filters)}`,
        { signal }
      )
    ),

  getOpdPerformance: async (filters?: KasiFilterParams, signal?: AbortSignal) =>
    assertKasiOpdPerformanceResponse(
      await apiFetch<unknown>(`/api/v1/kasi/opd/performance${buildKasiFilterQuery(filters)}`, {
        signal,
      })
    ),

  getSlaAnalytics: async (filters?: KasiFilterParams, signal?: AbortSignal) =>
    assertKasiSlaAnalyticsResponse(
      await apiFetch<unknown>(`/api/v1/kasi/sla/analytics${buildKasiFilterQuery(filters)}`, {
        signal,
      })
    ),

  getWorkload: (signal?: AbortSignal) =>
    apiFetch<KasiWorkloadResponse>('/api/v1/kasi/workload', { signal }),

  getReassignmentOptions: (complaintId: string, signal?: AbortSignal) =>
    apiFetch<KasiReassignmentOptionsResponse>(
      `/api/v1/kasi/complaints/${complaintId}/reassignment-options`,
      { signal }
    ),

  reassignOperator: (complaintId: string, payload: KasiReassignPayload) =>
    apiFetch<KasiReassignResponse>(`/api/v1/kasi/complaints/${complaintId}/reassign`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getTrends: async (filters?: KasiFilterParams, signal?: AbortSignal) =>
    assertKasiTrendsResponse(
      await apiFetch<unknown>(`/api/v1/kasi/trends${buildKasiFilterQuery(filters)}`, { signal })
    ),

  getGeospatial: (
    filters?: KasiFilterParams,
    opts?: { bbox?: string; publicOnly?: boolean },
    signal?: AbortSignal
  ) =>
    apiFetch<KasiGeospatialResponse>(
      `/api/v1/kasi/geospatial${buildKasiFilterQuery(filters, opts)}`,
      { signal }
    ),

  getViral: (
    filters?: KasiFilterParams,
    opts?: { limit?: number; offset?: number },
    signal?: AbortSignal
  ) =>
    apiFetch<KasiViralResponse>(`/api/v1/kasi/viral${buildKasiFilterQuery(filters, opts)}`, {
      signal,
    }),

  getInterventions: (
    opts?: { outcome?: string; interventionType?: string; limit?: number; offset?: number },
    signal?: AbortSignal
  ) =>
    apiFetch<KasiInterventionsResponse>(
      `/api/v1/kasi/interventions${buildKasiFilterQuery({}, opts)}`,
      { signal }
    ),

  getFeedbackOverview: async (filters?: FeedbackFilterParams, signal?: AbortSignal) =>
    assertKasiFeedbackOverviewResponse(
      await apiFetch<unknown>(
        `/api/v1/kasi/feedback/overview${buildKasiFilterQuery(filters, {
          aspect: filters?.aspect,
          sentiment: filters?.sentiment,
        })}`,
        { signal }
      )
    ),

  getFeedbackTrends: (filters?: FeedbackFilterParams, signal?: AbortSignal) =>
    apiFetch<KasiFeedbackTrendsResponse>(
      `/api/v1/kasi/feedback/trends${buildKasiFilterQuery(filters, {
        aspect: filters?.aspect,
        sentiment: filters?.sentiment,
      })}`,
      { signal }
    ),

  getFeedbackOpd: (filters?: FeedbackFilterParams, signal?: AbortSignal) =>
    apiFetch<KasiFeedbackOpdResponse>(
      `/api/v1/kasi/feedback/opd${buildKasiFilterQuery(filters, {
        aspect: filters?.aspect,
        sentiment: filters?.sentiment,
      })}`,
      { signal }
    ),

  getFeedbackAspects: async (filters?: FeedbackFilterParams, signal?: AbortSignal) =>
    assertKasiFeedbackAspectsResponse(
      await apiFetch<unknown>(
        `/api/v1/kasi/feedback/aspects${buildKasiFilterQuery(filters, {
          aspect: filters?.aspect,
          sentiment: filters?.sentiment,
        })}`,
        { signal }
      )
    ),

  getFeedbackExcerpts: (
    filters?: FeedbackFilterParams,
    opts?: { limit?: number; offset?: number },
    signal?: AbortSignal
  ) =>
    apiFetch<KasiFeedbackExcerptsResponse>(
      `/api/v1/kasi/feedback/excerpts${buildKasiFilterQuery(filters, {
        aspect: filters?.aspect,
        sentiment: filters?.sentiment,
        ...opts,
      })}`,
      { signal }
    ),
};
