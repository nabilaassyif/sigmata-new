import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Clock, Eye, RefreshCw, ShieldCheck } from 'lucide-react';
import { kasiApi, type KasiFilterParams } from '../../api/kasi';
import { kasiKeys } from '../../lib/queryKeys';
import { KasiGlobalFilterBar } from '../../components/kasi/KasiGlobalFilterBar';
import { KasiKpiCard, formatKasiMetric } from '../../components/kasi/KasiKpiCard';

interface KasiSlaCompliancePageProps {
  onInspectComplaint: (id: string) => void;
  onRequestReassign: (id: string) => void;
}

export function KasiSlaCompliancePage({
  onInspectComplaint,
  onRequestReassign,
}: KasiSlaCompliancePageProps) {
  const [filters, setFilters] = useState<KasiFilterParams>({ preset: '30d' });

  const query = useQuery({
    queryKey: kasiKeys.slaAnalytics(filters as Record<string, unknown>),
    queryFn: ({ signal }) => kasiApi.getSlaAnalytics(filters, signal),
  });

  const s = query.data?.summary;
  const dist = query.data?.riskDistribution;

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-md border border-teal-200 bg-teal-50/70 px-4 py-2.5 text-xs text-teal-900">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
        <span>
          <strong>Kepatuhan SLA Statutoris Independen:</strong> Dihitung murni dari{' '}
          <code>complaint_sla_instances</code> dan kebijakan Perwali aktif (terpisah sepenuhnya dari prediksi risiko GRACE-LAKSA).
        </span>
      </div>

      <KasiGlobalFilterBar
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters({ preset: '30d' })}
        showStageFilter={false}
        showPriorityFilter={false}
        compact={true}
      />

      {query.isError && (
        <div role="alert" className="flex items-center justify-between gap-2 rounded-md border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
          <span>
            Gagal memuat analitik kepatuhan SLA:{' '}
            {query.error instanceof Error ? query.error.message : 'Terjadi kesalahan'}
          </span>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="shrink-0 rounded-lg border border-rose-300 bg-white px-2.5 py-1 font-semibold text-rose-800 hover:bg-rose-100"
          >
            Muat Ulang
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-px overflow-hidden rounded-md border border-[var(--border)] bg-[var(--border)] sm:grid-cols-2 lg:grid-cols-4">
        <KasiKpiCard
          variant="strip"
          title="Tingkat Kepatuhan SLA"
          value={s ? s.complianceRatePct : null}
          unit="%"
          sampleSize={s?.evaluatedCount}
          tone={
            s?.complianceRatePct === null || s?.complianceRatePct === undefined
              ? 'neutral'
              : s.complianceRatePct >= 85
                ? 'emerald'
                : 'amber'
          }
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <KasiKpiCard
          variant="strip"
          title="Tepat Waktu / Patuh"
          value={s ? s.compliantCount : null}
          subtitle={s ? `dari ${s.evaluatedCount} instansi terevaluasi` : undefined}
          tone="emerald"
          icon={<Clock className="h-4 w-4" />}
        />
        <KasiKpiCard
          variant="strip"
          title="Pelanggaran SLA (Breach)"
          value={s ? s.breachedCount : null}
          subtitle={s ? `${s.activeBreached} aktif masih terbuka` : undefined}
          tone={s && s.breachedCount > 0 ? 'rose' : 'neutral'}
          icon={<AlertTriangle className="h-4 w-4" />}
        />
        <KasiKpiCard
          variant="strip"
          title="Mendekati Batas (< 24j)"
          value={s ? s.approachingCount : null}
          subtitle={s ? `${s.activeTotal} tiket aktif` : undefined}
          tone={s && s.approachingCount > 0 ? 'amber' : 'neutral'}
          icon={<Clock className="h-4 w-4" />}
        />
      </div>

      {dist && (
        <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
          <h2 className="text-[13px] font-semibold text-[var(--ink)]">Distribusi Risiko Tiket Aktif</h2>
          <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-[var(--border)] bg-[var(--border)] sm:grid-cols-4">
            <div className="bg-[var(--surface)] p-3 text-xs">
              <div className="text-[var(--ink-secondary)]">Dalam Batas Aman</div>
              <div className="font-data mt-1 text-xl font-semibold text-[var(--success)]">{dist.withinLimit}</div>
            </div>
            <div className="bg-[var(--surface)] p-3 text-xs">
              <div className="text-[var(--ink-secondary)]">Mendekati (&le; 24 jam)</div>
              <div className="font-data mt-1 text-xl font-semibold text-[var(--warning)]">{dist.approaching}</div>
            </div>
            <div className="bg-[var(--surface)] p-3 text-xs">
              <div className="text-[var(--ink-secondary)]">Kritis (&le; 6 jam)</div>
              <div className="font-data mt-1 text-xl font-semibold text-[var(--warning)]">{dist.critical}</div>
            </div>
            <div className="bg-[var(--surface)] p-3 text-xs">
              <div className="text-[var(--ink-secondary)]">Sudah Lewat Tenggat</div>
              <div className="font-data mt-1 text-xl font-semibold text-[var(--danger)]">{dist.overdue}</div>
            </div>
          </div>
        </section>
      )}

      {/* Breakdown by Policy */}
      <section className="rounded-md border border-neutral-200 bg-white p-4">
        <h2 className="text-sm font-bold text-neutral-900">Kepatuhan per Kode Kebijakan SLA</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-200 text-[11px] uppercase text-neutral-500">
                <th className="py-2 pr-3">Kebijakan</th>
                <th className="py-2 pr-3">Terevaluasi</th>
                <th className="py-2 pr-3">Patuh</th>
                <th className="py-2 pr-3">Breach</th>
                <th className="py-2">Tingkat Kepatuhan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {(!query.data?.byPolicy || query.data.byPolicy.length === 0) && (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-neutral-500">
                    Belum ada data instansi SLA untuk periode ini.
                  </td>
                </tr>
              )}
              {query.data?.byPolicy.map((p) => (
                <tr key={p.policyCode}>
                  <td className="py-2 pr-3 font-mono font-semibold text-neutral-900">{p.policyCode}</td>
                  <td className="py-2 pr-3">{p.totalCount}</td>
                  <td className="py-2 pr-3 text-emerald-700">{p.compliantCount}</td>
                  <td className="py-2 pr-3 text-rose-700">{p.breachedCount}</td>
                  <td className="py-2 font-bold">{formatKasiMetric(p.complianceRatePct, '%')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Breached / Critical Open Complaints */}
      <section className="overflow-hidden rounded-md border border-neutral-200 bg-white">
        <div className="border-b border-neutral-200 px-4 py-3">
          <h2 className="text-sm font-bold text-neutral-900">
            Daftar Pengaduan Risiko Tinggi &amp; Lewat Tenggat SLA
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-50 text-[11px] uppercase text-neutral-500">
              <tr className="border-b border-neutral-200">
                <th className="px-4 py-2.5">Pengaduan</th>
                <th className="px-3 py-2.5">Tahap &amp; OPD</th>
                <th className="px-3 py-2.5">Operator</th>
                <th className="px-3 py-2.5">Sisa Waktu</th>
                <th className="px-4 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {(!query.data?.highRiskComplaints || query.data.highRiskComplaints.length === 0) && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-neutral-500">
                    Tidak ada pengaduan aktif yang mendekati atau melewati SLA.
                  </td>
                </tr>
              )}
              {query.data?.highRiskComplaints.map((c) => (
                <tr key={c.id} className="hover:bg-neutral-50">
                  <td className="px-4 py-2.5">
                    <div className="font-mono font-bold text-[var(--primary)]">
                      {c.officialNumber || c.id.slice(0, 8)}
                    </div>
                    <div className="font-semibold text-neutral-900">{c.title}</div>
                    <div className="text-[11px] text-neutral-500">{c.categoryLabel}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div>{c.workflowStage}</div>
                    <div className="text-[11px] text-neutral-500">{c.agencyLabel}</div>
                  </td>
                  <td className="px-3 py-2.5">{c.assignedOperatorName || 'Belum Ditugaskan'}</td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        c.minutesRemaining <= 0
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {c.minutesRemaining <= 0
                        ? `Terlambat ${Math.abs(c.minutesRemaining)} mnt`
                        : `Sisa ${c.minutesRemaining} mnt`}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => onInspectComplaint(c.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 px-2.5 py-1 text-[11px] font-semibold text-neutral-700"
                      >
                        <Eye className="h-3 w-3" /> Detail
                      </button>
                      <button
                        type="button"
                        onClick={() => onRequestReassign(c.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary)] px-2.5 py-1 text-[11px] font-semibold text-white"
                      >
                        <RefreshCw className="h-3 w-3" /> Alihkan
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
