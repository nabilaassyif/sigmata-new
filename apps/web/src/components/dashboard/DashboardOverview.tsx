import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  ChevronDown,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { MOTION_DURATION, MOTION_EASE } from '../../lib/motion';
import {
  lifecycleApi,
  type InternalQueueComplaint,
  type RoutingCatalog,
  type StaffActorScope,
} from '../../api/lifecycle';
import { adminApi, type KpiAnalyticsResponse } from '../../api/admin';
import { messagingApi, type ConversationSummary } from '../../api/messaging';
import { DashboardMap } from './DashboardMap';

interface Props {
  actorScope: StaffActorScope;
  municipalityName: string;
  onSelectComplaint: (complaintId: string) => void;
  onNavigateTab: (tab: 'laporan' | 'timeline' | 'kpi') => void;
}

type PeriodOption = '7d' | '30d' | '6m' | 'all';

const PERIOD_LABELS: Record<PeriodOption, string> = {
  '7d': '7 hari terakhir',
  '30d': '30 hari terakhir',
  '6m': '6 bulan terakhir',
  all: 'Semua waktu',
};

const RESOLVED_STAGES = new Set(['resolved', 'closed']);

function isUrgentComplaint(c: InternalQueueComplaint, nowMs: number): boolean {
  const overdue = new Date(c.slaDueAt).getTime() < nowMs && !RESOLVED_STAGES.has(c.workflowStage);
  return overdue || c.priorityScore >= 10 || c.activeRfiCount > 0;
}

function formatDateRangeLabel(period: PeriodOption, items: InternalQueueComplaint[]): string {
  const fmt = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  const end = new Date();
  if (period === 'all') {
    if (items.length === 0) return `${fmt.format(end)} - ${fmt.format(end)}`;
    const minMs = Math.min(...items.map((i) => new Date(i.createdAt).getTime()));
    return `${fmt.format(new Date(minMs))} - ${fmt.format(end)}`;
  }
  const start = new Date(end);
  if (period === '7d') start.setDate(end.getDate() - 7);
  else if (period === '30d') start.setDate(end.getDate() - 30);
  else start.setMonth(end.getMonth() - 5);
  return `${fmt.format(start)} - ${fmt.format(end)}`;
}

export function DashboardOverview({
  actorScope,
  municipalityName,
  onSelectComplaint,
  onNavigateTab,
}: Props) {
  const [complaints, setComplaints] = useState<InternalQueueComplaint[]>([]);
  const [catalog, setCatalog] = useState<RoutingCatalog>({ categories: [], agencies: [] });
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [kpiData, setKpiData] = useState<KpiAnalyticsResponse | null>(null);
  const [period, setPeriod] = useState<PeriodOption>('6m');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hoverBucketIdx, setHoverBucketIdx] = useState<number | null>(null);
  const [anchorNowMs, setAnchorNowMs] = useState(() => Date.now());

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [queueRes, catRes, convRes, kpiRes] = await Promise.all([
        lifecycleApi.getInternalQueue('all', false),
        lifecycleApi.getRoutingCatalog().catch(() => ({ categories: [], agencies: [] })),
        messagingApi.listConversations().catch(() => [] as ConversationSummary[]),
        adminApi.getKpiAnalytics().catch(() => null),
      ]);
      setComplaints(queueRes.complaints || []);
      setCatalog(catRes);
      setConversations(convRes);
      setKpiData(kpiRes);
      setAnchorNowMs(Date.now());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat ringkasan dasbor.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const periodFiltered = useMemo(() => {
    if (period === 'all') return complaints;
    const cutoff = new Date(anchorNowMs);
    if (period === '7d') cutoff.setDate(cutoff.getDate() - 7);
    else if (period === '30d') cutoff.setDate(cutoff.getDate() - 30);
    else cutoff.setMonth(cutoff.getMonth() - 6);
    const cutoffMs = cutoff.getTime();
    return complaints.filter((c) => new Date(c.createdAt).getTime() >= cutoffMs);
  }, [complaints, period, anchorNowMs]);

  const kpis = useMemo(() => {
    const total = periodFiltered.length;
    const distinctCategories = new Set(
      periodFiltered.map((c) => c.category || c.suggestedCategory).filter(Boolean)
    ).size;
    const urgentCount = periodFiltered.filter((c) => isUrgentComplaint(c, anchorNowMs)).length;
    const resolvedCount = periodFiltered.filter((c) => RESOLVED_STAGES.has(c.workflowStage)).length;
    const unreadMsgs = conversations.reduce((sum, cv) => sum + (cv.unreadCount || 0), 0);
    const resolutionRate = total > 0 ? Math.round((resolvedCount / total) * 100) : 0;
    return {
      total,
      distinctCategories,
      urgentCount,
      resolvedCount,
      unreadMsgs,
      resolutionRate,
    };
  }, [periodFiltered, anchorNowMs, conversations]);

  // Build 6 chart buckets (6 months ending current month, or 6 sub-buckets for 7d/30d)
  const chartSeries = useMemo(() => {
    const monthFmt = new Intl.DateTimeFormat('en-US', { month: 'short' });
    const dayFmt = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short' });
    const now = new Date(anchorNowMs);

    const buckets: Array<{ label: string; startMs: number; endMs: number; incoming: number; resolved: number }> = [];

    if (period === '7d' || period === '30d') {
      const spanDays = period === '7d' ? 7 : 30;
      const stepMs = (spanDays * 86400_000) / 6;
      const startBase = now.getTime() - spanDays * 86400_000;
      for (let i = 0; i < 6; i += 1) {
        const s = startBase + i * stepMs;
        const e = i === 5 ? now.getTime() + 60_000 : startBase + (i + 1) * stepMs;
        buckets.push({
          label: dayFmt.format(new Date(s)),
          startMs: s,
          endMs: e,
          incoming: 0,
          resolved: 0,
        });
      }
    } else {
      for (let i = 5; i >= 0; i -= 1) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const nextD = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
        buckets.push({
          label: monthFmt.format(d),
          startMs: d.getTime(),
          endMs: nextD.getTime(),
          incoming: 0,
          resolved: 0,
        });
      }
    }

    for (const c of periodFiltered) {
      const createdMs = new Date(c.createdAt).getTime();
      const bucket = buckets.find((b) => createdMs >= b.startMs && createdMs < b.endMs) || buckets[buckets.length - 1];
      if (bucket) {
        bucket.incoming += 1;
        if (RESOLVED_STAGES.has(c.workflowStage)) {
          bucket.resolved += 1;
        }
      }
    }

    const maxVal = Math.max(5, ...buckets.map((b) => Math.max(b.incoming, b.resolved)));
    const yCeil = Math.ceil(maxVal / 5) * 5;
    return { buckets, yCeil };
  }, [periodFiltered, period, anchorNowMs]);

  const categoryBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of periodFiltered) {
      const cat = c.category || c.suggestedCategory || 'Menunggu Klasifikasi';
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [periodFiltered]);

  const opdRanking = useMemo(() => {
    const map = new Map<string, { agency: string; total: number; resolved: number; urgent: number; topComplaintId?: string }>();
    for (const ag of catalog.agencies || []) {
      map.set(ag, { agency: ag, total: 0, resolved: 0, urgent: 0 });
    }
    for (const c of periodFiltered) {
      const agName = c.agency || (c.suggestedAgency ? `Saran AI: ${c.suggestedAgency}` : 'Belum Didisposisi');
      const cur = map.get(agName) || { agency: agName, total: 0, resolved: 0, urgent: 0 };
      cur.total += 1;
      if (RESOLVED_STAGES.has(c.workflowStage)) cur.resolved += 1;
      if (isUrgentComplaint(c, anchorNowMs)) cur.urgent += 1;
      if (!cur.topComplaintId) cur.topComplaintId = c.complaintId;
      map.set(agName, cur);
    }
    return Array.from(map.values())
      .filter((row) => row.total > 0 || (catalog.agencies || []).includes(row.agency))
      .sort((a, b) => {
        const rateA = a.total > 0 ? a.resolved / a.total : -1;
        const rateB = b.total > 0 ? b.resolved / b.total : -1;
        if (b.resolved !== a.resolved) return b.resolved - a.resolved;
        if (b.total !== a.total) return b.total - a.total;
        return rateB - rateA;
      });
  }, [periodFiltered, catalog.agencies, anchorNowMs]);

  // Chart geometry helpers
  const chartW = 540;
  const chartH = 210;
  const padL = 34;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;

  const pointX = (idx: number) =>
    padL + (chartSeries.buckets.length <= 1 ? innerW / 2 : (idx / (chartSeries.buckets.length - 1)) * innerW);
  const pointY = (val: number) => padT + innerH - (val / chartSeries.yCeil) * innerH;

  const incomingPath = chartSeries.buckets
    .map((b, i) => `${i === 0 ? 'M' : 'L'} ${pointX(i).toFixed(1)} ${pointY(b.incoming).toFixed(1)}`)
    .join(' ');
  const resolvedPath = chartSeries.buckets
    .map((b, i) => `${i === 0 ? 'M' : 'L'} ${pointX(i).toFixed(1)} ${pointY(b.resolved).toFixed(1)}`)
    .join(' ');

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.24fr_1fr]">
        {/* Left Analytics Column */}
        <div className="min-w-0 space-y-4">
          {/* Date Range + Period Filter Row matching screenshot */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 rounded-md border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-600">
                <Calendar className="h-3.5 w-3.5 text-neutral-400" />
                <span>{formatDateRangeLabel(period, periodFiltered)}</span>
              </div>

              <div className="relative">
                <select
                  aria-label="Rentang waktu statistik"
                  value={period}
                  onChange={(e) => setPeriod(e.target.value as PeriodOption)}
                  className="appearance-none rounded-md border border-neutral-200 bg-white py-2 pl-3 pr-8 text-xs font-semibold text-neutral-800 focus:border-teal-600 focus:outline-none"
                >
                  {(Object.keys(PERIOD_LABELS) as PeriodOption[]).map((key) => (
                    <option key={key} value={key}>
                      {PERIOD_LABELS[key]}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-neutral-500" />
              </div>
            </div>

            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Segarkan
            </button>
          </div>

          {/* 3 KPI Cards matching screenshot */}
          <div className="grid gap-3 sm:grid-cols-3">
            {/* Card 1: Laporan Masuk */}
            <div className="rounded-lg border border-neutral-200 bg-white p-4">
              <div className="text-xs font-medium text-neutral-600">Laporan Masuk</div>
              <div className="mt-2 flex items-center gap-2">
                <span className="text-3xl font-bold tracking-tight text-neutral-900">
                  {kpis.total.toLocaleString('id-ID')}
                </span>
                <span className="inline-flex items-center gap-1 rounded bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800">
                  {kpis.resolutionRate}% tuntas
                  <TrendingUp className="h-3 w-3" />
                </span>
              </div>
              <div className="mt-1.5 text-[11px] text-neutral-500">
                {kpis.resolvedCount > 0
                  ? `${kpis.resolvedCount} laporan telah diselesaikan`
                  : 'Terbuka dalam cakupan antrean'}
              </div>
            </div>

            {/* Card 2: Berdasarkan Kategori */}
            <div className="rounded-lg border border-neutral-200 bg-white p-4">
              <div className="text-xs font-medium text-neutral-600">Berdasarkan Kategori</div>
              <div className="mt-2 flex items-center gap-2">
                <span className="text-3xl font-bold tracking-tight text-neutral-900">
                  {kpis.distinctCategories}
                </span>
                <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                  {catalog.categories.length || kpis.distinctCategories} katalog
                  <TrendingDown className="h-3 w-3" />
                </span>
              </div>
              <div className="mt-1.5 text-[11px] text-neutral-500">Ragam isu yang muncul</div>
            </div>

            {/* Card 3: Urgensi Tinggi */}
            <div className="rounded-lg border border-neutral-200 bg-white p-4">
              <div className="text-xs font-medium text-neutral-600">Urgensi Tinggi</div>
              <div className="mt-2 flex items-center gap-2">
                <span className="text-3xl font-bold tracking-tight text-neutral-900">
                  {kpis.urgentCount.toLocaleString('id-ID')}
                </span>
                <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                  <AlertTriangle className="h-3 w-3" />
                  {kpis.unreadMsgs > 0 ? `${kpis.unreadMsgs} pesan` : 'Prioritas'}
                </span>
              </div>
              <div className="mt-1.5 text-[11px] text-neutral-500">Perlu ditangani segera</div>
            </div>
          </div>

          {/* Dual-Line Resolution Chart matching screenshot */}
          <div className="rounded-lg border border-neutral-200 bg-white p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-neutral-900">
                Grafik Penyelesaian Laporan di {municipalityName}
              </h2>
              {hoverBucketIdx != null && chartSeries.buckets[hoverBucketIdx] && (
                <span className="rounded-lg bg-neutral-100 px-2.5 py-1 text-[11px] font-semibold text-neutral-700">
                  {chartSeries.buckets[hoverBucketIdx].label}:{' '}
                  {chartSeries.buckets[hoverBucketIdx].incoming} masuk •{' '}
                  {chartSeries.buckets[hoverBucketIdx].resolved} selesai
                </span>
              )}
            </div>

            <div className="w-full overflow-x-auto">
              <svg viewBox={`0 0 ${chartW} ${chartH}`} className="h-52 w-full">
                {/* Horizontal gridlines */}
                {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                  const val = Math.round(chartSeries.yCeil * ratio);
                  const y = pointY(val);
                  return (
                    <g key={ratio}>
                      <line
                        x1={padL}
                        y1={y}
                        x2={chartW - padR}
                        y2={y}
                        stroke="var(--chart-grid)"
                        strokeDasharray="3 3"
                        strokeWidth="1"
                      />
                      <text x={padL - 8} y={y + 3.5} textAnchor="end" fontSize="10" fill="var(--chart-axis)">
                        {val}
                      </text>
                    </g>
                  );
                })}

                {hoverBucketIdx !== null && chartSeries.buckets[hoverBucketIdx] && (
                  <line
                    x1={pointX(hoverBucketIdx)}
                    y1={padT}
                    x2={pointX(hoverBucketIdx)}
                    y2={padT + innerH}
                    stroke="var(--border-strong)"
                    strokeDasharray="2 2"
                    strokeWidth="1"
                  />
                )}

                {/* Incoming line (Teal) */}
                <motion.path
                  d={incomingPath}
                  fill="none"
                  stroke="var(--chart-1)"
                  strokeWidth="2.2"
                  initial={{ pathLength: 0, opacity: 0.4 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: MOTION_DURATION.chart, ease: MOTION_EASE.standard }}
                />
                {/* Resolved line (Blue) */}
                <motion.path
                  d={resolvedPath}
                  fill="none"
                  stroke="var(--chart-2)"
                  strokeWidth="2.2"
                  initial={{ pathLength: 0, opacity: 0.4 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: MOTION_DURATION.chart, delay: 0.08, ease: MOTION_EASE.standard }}
                />

                {/* Data nodes + month labels */}
                {chartSeries.buckets.map((b, i) => {
                  const cx = pointX(i);
                  const cyIn = pointY(b.incoming);
                  const cyRes = pointY(b.resolved);
                  return (
                    <g
                      key={b.label + i}
                      onMouseEnter={() => setHoverBucketIdx(i)}
                      onMouseLeave={() => setHoverBucketIdx(null)}
                      className="cursor-pointer"
                    >
                      <circle cx={cx} cy={cyIn} r={hoverBucketIdx === i ? 5 : 3.5} fill="var(--surface)" stroke="var(--chart-1)" strokeWidth="2" />
                      <circle cx={cx} cy={cyRes} r={hoverBucketIdx === i ? 5 : 3.5} fill="var(--surface)" stroke="var(--chart-2)" strokeWidth="2" />
                      <text x={cx} y={chartH - 6} textAnchor="middle" fontSize="10.5" fill="var(--chart-axis)">
                        {b.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="mt-2 flex items-center justify-center gap-5 text-xs text-neutral-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full border-2 border-teal-500 bg-white" />
                Laporan masuk
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full border-2 border-blue-500 bg-white" />
                Laporan diselesaikan
              </span>
            </div>
          </div>

          {/* Bottom 2-Card Row: Category Distribution & OPD Performance Ranking */}
          <div className="grid gap-3 md:grid-cols-2">
            {/* Left Bottom Card: Category / Quick Access */}
            <div className="flex flex-col justify-between rounded-lg border border-neutral-200 bg-white p-4">
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-neutral-900">Sebaran Kategori Isu</h3>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('laporan')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-900"
                  >
                    Semua Laporan <ArrowRight className="h-3 w-3" />
                  </button>
                </div>

                <div className="mt-3 space-y-2.5">
                  {categoryBreakdown.length === 0 ? (
                    <p className="py-6 text-center text-xs text-neutral-500">
                      Belum ada pengaduan dalam periode ini.
                    </p>
                  ) : (
                    categoryBreakdown.map((cat) => {
                      const pct = kpis.total > 0 ? Math.round((cat.count / kpis.total) * 100) : 0;
                      return (
                        <div key={cat.name} className="space-y-1 text-xs">
                          <div className="flex justify-between gap-2">
                            <span className="truncate font-medium text-neutral-800">{cat.name}</span>
                            <span className="shrink-0 font-semibold text-neutral-600">
                              {cat.count} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-neutral-100">
                            <div
                              className="h-full rounded-full bg-teal-500"
                              style={{ width: `${Math.max(4, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-neutral-100 pt-2.5 text-[11px] text-neutral-500">
                <span>Cakupan: {actorScope.primaryRole}</span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('timeline')}
                  className="font-semibold text-teal-700 hover:underline"
                >
                  Lihat Timeline →
                </button>
              </div>
            </div>

            {/* Right Bottom Card: Role-scoped KPI/SLA target (Admin sees all OPDs; Operator/OPD see own target only) */}
            {actorScope.primaryRole === 'admin' || actorScope.primaryRole === 'sectionHead' ? (
              <div className="rounded-lg border border-neutral-200 bg-white p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-neutral-900">Performa OPD</h3>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('kpi')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:underline"
                  >
                    Detail KPI &amp; SLO →
                  </button>
                </div>

                <div className="mt-3 max-h-52 space-y-2.5 overflow-y-auto pr-1">
                  {opdRanking.length === 0 ? (
                    <p className="py-6 text-center text-xs text-neutral-500">
                      Belum ada data disposisi OPD.
                    </p>
                  ) : (
                    opdRanking.map((row, idx) => {
                      const pct = row.total > 0 ? Math.round((row.resolved / row.total) * 100) : 0;
                      return (
                        <div
                          key={row.agency}
                          className="rounded-md border border-neutral-100 bg-neutral-50/70 p-2.5 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-100 text-[11px] font-bold text-teal-800">
                                {idx + 1}
                              </span>
                              <span className="truncate font-semibold text-neutral-900">{row.agency}</span>
                            </div>
                            <span className="shrink-0 font-mono text-[11px] font-bold text-teal-800">
                              {row.resolved}/{row.total} ({pct}%)
                            </span>
                          </div>
                          <div className="mt-1.5 flex items-center gap-2">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-200">
                              <div
                                className="h-full rounded-full bg-teal-600"
                                style={{ width: `${row.total > 0 ? Math.max(4, pct) : 0}%` }}
                              />
                            </div>
                            {row.topComplaintId && (
                              <button
                                type="button"
                                onClick={() => onSelectComplaint(row.topComplaintId!)}
                                className="shrink-0 text-[10.5px] font-semibold text-teal-700 hover:underline"
                              >
                                Tinjau
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : actorScope.primaryRole === 'operator' ? (
              <div className="rounded-lg border border-neutral-200 bg-white p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-neutral-900">Target KPI &amp; SLA Saya</h3>
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                      kpiData?.myTarget?.meetsSloTarget ?? true
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    SLO {kpiData?.slo.slaComplianceTargetPct ?? 90}%
                  </span>
                </div>

                {kpiData?.myTarget ? (
                  <div className="mt-3 space-y-3 text-xs">
                    <div className="rounded-md border border-neutral-100 bg-neutral-50 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-neutral-600">Kepatuhan SLA Tugas Saya</span>
                        <span className="font-mono text-sm font-extrabold text-teal-800">
                          {kpiData.myTarget.onTimePct}%
                        </span>
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-200">
                        <div
                          className={`h-full rounded-full ${
                            kpiData.myTarget.meetsSloTarget ? 'bg-teal-600' : 'bg-rose-500'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(4, kpiData.myTarget.onTimePct))}%` }}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-md bg-neutral-50 p-2.5">
                        <div className="text-[11px] text-neutral-500">Verifikasi</div>
                        <div className="text-base font-bold text-neutral-900">{kpiData.myTarget.verifications}</div>
                      </div>
                      <div className="rounded-md bg-neutral-50 p-2.5">
                        <div className="text-[11px] text-neutral-500">Klasifikasi</div>
                        <div className="text-base font-bold text-neutral-900">{kpiData.myTarget.decisionsMade}</div>
                      </div>
                      <div className="rounded-md bg-neutral-50 p-2.5">
                        <div className="text-[11px] text-neutral-500">RFI Ditangani</div>
                        <div className="text-base font-bold text-neutral-900">
                          {kpiData.myTarget.rfisIssued + kpiData.myTarget.rfisReviewed}
                        </div>
                      </div>
                      <div className="rounded-md bg-rose-50 p-2.5">
                        <div className="text-[11px] text-rose-700">Lewat SLA</div>
                        <div className="text-base font-bold text-rose-800">{kpiData.myTarget.handledOverdue}</div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="py-6 text-center text-xs text-neutral-500">Memuat target pribadi...</p>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-neutral-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="truncate text-sm font-bold text-neutral-900">
                    Target KPI &amp; SLA OPD Saya
                  </h3>
                  <span
                    className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-semibold ${
                      kpiData?.myOpdTarget?.meetsSloTarget ?? true
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    SLO {kpiData?.slo.slaComplianceTargetPct ?? 90}%
                  </span>
                </div>

                {kpiData?.myOpdTarget ? (
                  <div className="mt-3 space-y-3 text-xs">
                    <div className="truncate font-semibold text-teal-800">
                      {kpiData.myOpdTarget.agencyLabel || actorScope.agencyLabel || 'OPD Anda'}
                    </div>
                    <div className="rounded-md border border-neutral-100 bg-neutral-50 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-neutral-600">Kepatuhan SLA OPD</span>
                        <span className="font-mono text-sm font-extrabold text-teal-800">
                          {kpiData.myOpdTarget.onTimePct}%
                        </span>
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-200">
                        <div
                          className={`h-full rounded-full ${
                            kpiData.myOpdTarget.meetsSloTarget ? 'bg-teal-600' : 'bg-rose-500'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(4, kpiData.myOpdTarget.onTimePct))}%` }}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-md bg-neutral-50 p-2.5">
                        <div className="text-[11px] text-neutral-500">Disposisi Masuk</div>
                        <div className="text-base font-bold text-neutral-900">{kpiData.myOpdTarget.totalAssigned}</div>
                      </div>
                      <div className="rounded-md bg-emerald-50 p-2.5">
                        <div className="text-[11px] text-emerald-700">Selesai</div>
                        <div className="text-base font-bold text-emerald-800">{kpiData.myOpdTarget.resolvedCount}</div>
                      </div>
                      <div className="rounded-md bg-neutral-50 p-2.5">
                        <div className="text-[11px] text-neutral-500">Dalam Proses</div>
                        <div className="text-base font-bold text-neutral-900">{kpiData.myOpdTarget.inProgressCount}</div>
                      </div>
                      <div className="rounded-md bg-rose-50 p-2.5">
                        <div className="text-[11px] text-rose-700">Lewat SLA</div>
                        <div className="text-base font-bold text-rose-800">{kpiData.myOpdTarget.overdueCount}</div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="py-6 text-center text-xs text-neutral-500">Memuat target OPD...</p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Half: Interactive MapLibre Hotspot Map */}
        <DashboardMap
          complaints={periodFiltered}
          municipalityCode={actorScope.municipalityCode || '36.71'}
          municipalityName={municipalityName}
          onSelectComplaint={onSelectComplaint}
        />
      </div>
    </div>
  );
}
