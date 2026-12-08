import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileWarning,
  Flame,
  Inbox,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { kasiApi, type KasiFilterParams } from '../../api/kasi';
import { kasiKeys } from '../../lib/queryKeys';
import { KasiGlobalFilterBar } from '../../components/kasi/KasiGlobalFilterBar';
import { KasiKpiCard, formatKasiMetric } from '../../components/kasi/KasiKpiCard';
import { KasiHorizontalBarChart } from '../../components/kasi/KasiAnalyticalCharts';

interface KasiDashboardPageProps {
  onInspectComplaint: (id: string) => void;
  onRequestReassign: (id: string) => void;
}

const STAGE_LABEL_MAP: Record<string, string> = {
  pending_verification: 'Menunggu Verifikasi',
  pending_disposition: 'Menunggu Disposisi',
  pending_opd_acceptance: 'Menunggu Penerimaan OPD',
  in_progress: 'Dalam Penanganan',
  pending_resolution_review: 'Review Penyelesaian',
  resolved: 'Selesai',
  closed: 'Ditutup',
  rejected: 'Ditolak',
};

export function KasiDashboardPage({
  onInspectComplaint,
  onRequestReassign: _onRequestReassign,
}: KasiDashboardPageProps) {
  const navigate = useNavigate();
  const [filters, setFilters] = useState<KasiFilterParams>({ preset: '30d' });

  const dashQuery = useQuery({
    queryKey: kasiKeys.dashboard(filters as Record<string, unknown>),
    queryFn: ({ signal }) => kasiApi.getDashboard(filters, signal),
    refetchInterval: 60_000,
  });

  const d = dashQuery.data;
  const k = d?.kpis;

  return (
    <div className="space-y-4">
      <KasiGlobalFilterBar
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters({ preset: '30d' })}
        categories={d?.filterOptions.categories}
        districts={d?.filterOptions.districts}
        agencies={d?.filterOptions.agencies}
      />

      {dashQuery.isError && (
        <div className="rounded-md border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
          Gagal memuat ringkasan Kasi:{' '}
          {dashQuery.error instanceof Error ? dashQuery.error.message : 'Terjadi kesalahan'}
        </div>
      )}

      {d && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500">
          <span>
            Wilayah Yurisdiksi:{' '}
            <strong className="text-neutral-800">
              {d.municipality.name} ({d.municipality.code})
            </strong>{' '}
            · Jendela WIB: {new Date(d.period.from).toLocaleDateString('id-ID')} –{' '}
            {new Date(d.period.to).toLocaleDateString('id-ID')}
          </span>
          <button
            type="button"
            onClick={() => void dashQuery.refetch()}
            className="inline-flex items-center gap-1 rounded border border-neutral-200 bg-white px-2.5 py-1 font-medium text-neutral-700 hover:bg-neutral-50"
          >
            <RefreshCw className={`h-3 w-3 ${dashQuery.isFetching ? 'animate-spin' : ''}`} /> Segarkan
          </button>
        </div>
      )}

      {/* Unified Datadog Executive Telemetry Strip (8 metrics, hairline grid) */}
      <div className="grid grid-cols-1 gap-px overflow-hidden rounded-md border border-[var(--border)] bg-[var(--border)] sm:grid-cols-2 lg:grid-cols-4">
        <KasiKpiCard
          variant="strip"
          title="Volume Pengaduan Masuk"
          value={k ? k.totalComplaints : null}
          deltaPct={k?.volumeDeltaPct}
          subtitle={k ? `${k.resolvedCount} selesai` : undefined}
          tone="teal"
          icon={<Inbox className="h-4 w-4" />}
          onClick={() => navigate('/pengaduan')}
        />
        <KasiKpiCard
          variant="strip"
          title="Kepatuhan SLA Statutoris"
          value={k && k.slaCompliancePct !== null ? k.slaCompliancePct : null}
          unit="%"
          sampleSize={k?.slaEvaluatedCount}
          tone={
            k?.slaCompliancePct === null || k?.slaCompliancePct === undefined
              ? 'neutral'
              : k.slaCompliancePct >= 85
                ? 'emerald'
                : 'amber'
          }
          icon={<CheckCircle2 className="h-4 w-4" />}
          onClick={() => navigate('/sla')}
        />
        <KasiKpiCard
          variant="strip"
          title="Backlog Lewat Tenggat SLA"
          value={k ? k.overdueCount : null}
          subtitle={k ? `${k.approachingSlaCount} mendekati batas (< 24j)` : undefined}
          tone={k && k.overdueCount > 0 ? 'rose' : 'neutral'}
          icon={<AlertTriangle className="h-4 w-4" />}
          onClick={() => navigate('/sla')}
        />
        <KasiKpiCard
          variant="strip"
          title="Pengaduan Belum Ditugaskan"
          value={k ? k.unassignedCount : null}
          subtitle={k ? `${k.openBacklog} total aktif terbuka` : undefined}
          tone={k && k.unassignedCount > 0 ? 'amber' : 'neutral'}
          icon={<Users className="h-4 w-4" />}
          onClick={() => navigate('/beban-kerja')}
        />
        <KasiKpiCard
          variant="strip"
          title="Median Waktu Verifikasi"
          value={k ? k.medianVerificationMin : null}
          unit="menit"
          subtitle="Saat masuk -> terverifikasi"
          icon={<Clock className="h-4 w-4" />}
          onClick={() => navigate('/kinerja-operator')}
        />
        <KasiKpiCard
          variant="strip"
          title="Median Waktu Disposisi"
          value={k ? k.medianDispositionMin : null}
          unit="menit"
          subtitle="Terverifikasi -> disposisi OPD"
          icon={<Clock className="h-4 w-4" />}
          onClick={() => navigate('/kinerja-operator')}
        />
        <KasiKpiCard
          variant="strip"
          title="Kesiapan Operator"
          value={k ? `${k.availableOperatorsCount} / ${k.activeOperatorsCount}` : null}
          subtitle={
            k && k.overloadedOperatorsCount > 0
              ? `${k.overloadedOperatorsCount} operator overload`
              : 'Beban terdistribusi'
          }
          tone={k && k.overloadedOperatorsCount > 0 ? 'amber' : 'neutral'}
          icon={<Users className="h-4 w-4" />}
          onClick={() => navigate('/beban-kerja')}
        />
        <KasiKpiCard
          variant="strip"
          title="Laporan Viral Publik"
          value={k ? k.viralPublicCount : null}
          subtitle="Dukungan/koroborasi tinggi"
          tone={k && k.viralPublicCount > 0 ? 'teal' : 'neutral'}
          icon={<Flame className="h-4 w-4" />}
          onClick={() => navigate('/viral')}
        />
      </div>

      {/* Alerts + Bottlenecks */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="min-w-0 rounded-md border border-neutral-200 bg-white p-4 lg:col-span-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-neutral-900">Peringatan Supervisi Aktif</h2>
            <ShieldAlert className="h-4 w-4 text-[var(--primary)]" />
          </div>
          <div className="mt-3 space-y-2.5">
            {(!d?.alerts || d.alerts.length === 0) && (
              <div className="rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                Tidak ada kondisi kritis (overdue, antrean unassigned, atau operator overload) saat ini.
              </div>
            )}
            {d?.alerts.map((al) => (
              <button
                key={al.id}
                type="button"
                onClick={() => navigate(al.targetPath)}
                className="flex w-full items-start justify-between gap-2 rounded-md border border-neutral-200 bg-neutral-50/70 p-3 text-left transition hover:border-[var(--primary)] hover:bg-teal-50/40"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase text-rose-700">{al.category}</div>
                  <div className="mt-0.5 text-xs font-semibold text-neutral-900">{al.title}</div>
                  <div className="mt-0.5 text-[11px] text-neutral-600">{al.detail}</div>
                </div>
                <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-neutral-400" />
              </button>
            ))}
          </div>
        </section>

        <section className="min-w-0 rounded-md border border-neutral-200 bg-white p-4 lg:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-neutral-900">
              Antrean &amp; Bottleneck Tahap Aktif (WIP vs Lewat SLA)
            </h2>
            <button
              type="button"
              onClick={() => navigate('/tren')}
              className="text-xs font-semibold text-[var(--primary)] hover:underline"
            >
              Analisis Mendalam &rarr;
            </button>
          </div>
          <div className="mt-3">
            <KasiHorizontalBarChart
              items={(d?.bottlenecks || []).map((b) => ({
                label: b.label || STAGE_LABEL_MAP[b.stage] || b.stage,
                value: b.wip,
                secondaryValue: b.overdue,
              }))}
              secondaryLabel="lewat SLA"
              onSelectLabel={() => navigate('/pengaduan')}
            />
          </div>
        </section>
      </div>

      {/* Category & District Snapshots */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="min-w-0 rounded-md border border-neutral-200 bg-white p-4">
          <h2 className="text-sm font-bold text-neutral-900">Top Kategori Pengaduan</h2>
          <div className="mt-3">
            <KasiHorizontalBarChart
              items={(d?.topCategories || []).map((c) => ({ label: c.label, value: c.count }))}
              onSelectLabel={(cat) => setFilters((prev) => ({ ...prev, category: cat }))}
            />
          </div>
        </section>

        <section className="min-w-0 rounded-md border border-neutral-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-neutral-900">Top Kecamatan / Wilayah</h2>
            <button
              type="button"
              onClick={() => navigate('/geospasial')}
              className="text-xs font-semibold text-[var(--primary)] hover:underline"
            >
              Buka Peta Sebaran &rarr;
            </button>
          </div>
          <div className="mt-3">
            <KasiHorizontalBarChart
              items={(d?.topDistricts || []).map((dist) => ({
                label: dist.label,
                value: dist.count,
              }))}
              onSelectLabel={(dist) => setFilters((prev) => ({ ...prev, district: dist }))}
            />
          </div>
        </section>
      </div>

      {/* Recent Supervisory Interventions */}
      <section className="rounded-md border border-neutral-200 bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-neutral-900">Intervensi Supervisi Terbaru</h2>
            <p className="text-[11px] text-neutral-500">
              Catatan permanen penugasan ulang &amp; eskalasi oleh Kepala Seksi
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/intervensi')}
            className="text-xs font-semibold text-[var(--primary)] hover:underline"
          >
            Semua Log Intervensi &rarr;
          </button>
        </div>

        <div className="mt-3 overflow-x-auto">
          {!d?.recentInterventions || d.recentInterventions.length === 0 ? (
            <div className="flex items-center gap-2 rounded bg-neutral-50 p-3 text-xs text-neutral-500">
              <FileWarning className="h-4 w-4" /> Belum ada riwayat intervensi supervisi tercatat pada pemerintah daerah ini.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200 text-[11px] uppercase text-neutral-500">
                  <th className="py-2 pr-3">Tiket</th>
                  <th className="py-2 pr-3">Aktor</th>
                  <th className="py-2 pr-3">Jenis</th>
                  <th className="py-2 pr-3">Alasan</th>
                  <th className="py-2 pr-3">Hasil</th>
                  <th className="py-2">Waktu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {d.recentInterventions.map((iv) => (
                  <tr key={iv.id} className="hover:bg-neutral-50">
                    <td className="py-2 pr-3">
                      <button
                        type="button"
                        onClick={() => onInspectComplaint(iv.complaintId)}
                        className="font-mono font-semibold text-[var(--primary)] hover:underline"
                      >
                        {iv.officialNumber || iv.complaintId.slice(0, 8)}
                      </button>
                    </td>
                    <td className="py-2 pr-3 text-neutral-800">{iv.actorName || '-'}</td>
                    <td className="py-2 pr-3 font-medium text-neutral-700">{iv.interventionType}</td>
                    <td className="max-w-xs truncate py-2 pr-3 text-neutral-600">{iv.reason}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          iv.outcome === 'succeeded'
                            ? 'bg-emerald-100 text-emerald-800'
                            : iv.outcome === 'conflict'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {iv.outcome}
                      </span>
                    </td>
                    <td className="py-2 text-neutral-500">
                      {new Date(iv.createdAt).toLocaleString('id-ID')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {k && (
          <div className="mt-3 border-t border-neutral-100 pt-2.5 text-[11px] text-neutral-500">
            Ringkasan durasi penyelesaian (median):{' '}
            <strong>{formatKasiMetric(k.medianResolutionHours, ' jam')}</strong>.
          </div>
        )}
      </section>
    </div>
  );
}
