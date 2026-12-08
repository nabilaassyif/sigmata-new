import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Eye, RefreshCw, ShieldAlert, Users } from 'lucide-react';
import { kasiApi } from '../../api/kasi';
import { kasiKeys } from '../../lib/queryKeys';
import { KasiKpiCard } from '../../components/kasi/KasiKpiCard';

interface KasiWorkloadReassignmentPageProps {
  onInspectComplaint: (id: string) => void;
  onRequestReassign: (id: string) => void;
}

export function KasiWorkloadReassignmentPage({
  onInspectComplaint,
  onRequestReassign,
}: KasiWorkloadReassignmentPageProps) {
  const query = useQuery({
    queryKey: kasiKeys.workload(),
    queryFn: ({ signal }) => kasiApi.getWorkload(signal),
  });

  const s = query.data?.summary;
  const unassigned = query.data?.unassignedComplaints || [];
  const operators = query.data?.operators || [];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KasiKpiCard
          title="Tiket Belum Ditugaskan"
          value={s ? s.unassignedCount : null}
          tone={s && s.unassignedCount > 0 ? 'amber' : 'neutral'}
          icon={<AlertTriangle className="h-4 w-4" />}
        />
        <KasiKpiCard
          title="Total Beban Aktif"
          value={s ? s.totalActiveWorkload : null}
          subtitle={s ? `Rata-rata ${s.meanActiveWorkload} per operator` : undefined}
          tone="teal"
          icon={<Users className="h-4 w-4" />}
        />
        <KasiKpiCard
          title="Operator Tersedia"
          value={s ? `${s.availableOperators} / ${s.totalOperators}` : null}
          icon={<Users className="h-4 w-4" />}
        />
        <KasiKpiCard
          title="Operator Overload"
          value={s ? s.overloadedOperators : null}
          tone={s && s.overloadedOperators > 0 ? 'rose' : 'emerald'}
          icon={<ShieldAlert className="h-4 w-4" />}
        />
      </div>

      {/* Unassigned Queue */}
      <section className="overflow-hidden rounded-md border border-neutral-200 bg-white">
        <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
          <div>
            <h2 className="text-sm font-bold text-neutral-900">
              Antrean Pengaduan Tanpa Operator Penanggung Jawab ({unassigned.length})
            </h2>
            <p className="text-[11px] text-neutral-500">
              Diurutkan berdasarkan tenggat SLA paling mendesak dan prioritas tertinggi.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 px-2.5 py-1 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${query.isFetching ? 'animate-spin' : ''}`} /> Segarkan
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-50 text-[11px] uppercase text-neutral-500">
              <tr className="border-b border-neutral-200">
                <th className="px-4 py-2.5">Pengaduan</th>
                <th className="px-3 py-2.5">Tahap &amp; Kategori</th>
                <th className="px-3 py-2.5">SLA</th>
                <th className="px-3 py-2.5">Prioritas</th>
                <th className="px-4 py-2.5 text-right">Intervensi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {query.isLoading && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-neutral-500">
                    Memuat antrean belum ditugaskan...
                  </td>
                </tr>
              )}
              {!query.isLoading && unassigned.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-emerald-700">
                    Seluruh pengaduan aktif sudah memiliki operator penanggung jawab.
                  </td>
                </tr>
              )}
              {unassigned.map((c) => (
                <tr key={c.id} className="hover:bg-neutral-50">
                  <td className="px-4 py-2.5">
                    <div className="font-mono font-bold text-[var(--primary)]">
                      {c.officialNumber || c.id.slice(0, 8)}
                    </div>
                    <div className="font-semibold text-neutral-900">{c.title}</div>
                    <div className="text-[11px] text-neutral-500">Kec. {c.effectiveDistrict || '-'}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div>{c.workflowStage}</div>
                    <div className="text-[11px] text-neutral-500">{c.categoryLabel}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        c.slaStatus === 'overdue'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {c.slaStatus}
                    </span>
                    <div className="mt-0.5 text-[11px] text-neutral-500">
                      {new Date(c.slaDueAt).toLocaleString('id-ID')}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 font-bold">{c.priorityScore}</td>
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
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary)] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[var(--primary-hover)]"
                      >
                        Tugaskan Operator
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Operator Availability & Workload */}
      <section className="overflow-hidden rounded-md border border-neutral-200 bg-white">
        <div className="border-b border-neutral-200 px-4 py-3">
          <h2 className="text-sm font-bold text-neutral-900">
            Matriks Beban Kerja &amp; Ketersediaan Operator
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-50 text-[11px] uppercase text-neutral-500">
              <tr className="border-b border-neutral-200">
                <th className="px-4 py-2.5">Nama Operator</th>
                <th className="px-3 py-2.5">Ketersediaan</th>
                <th className="px-3 py-2.5">Tiket Aktif</th>
                <th className="px-3 py-2.5">Lewat SLA</th>
                <th className="px-3 py-2.5">Mendekati SLA</th>
                <th className="px-3 py-2.5">Rincian Antrean</th>
                <th className="px-4 py-2.5">Status Beban</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {operators.map((op) => (
                <tr key={op.subject} className="hover:bg-neutral-50">
                  <td className="px-4 py-2.5">
                    <div className="font-semibold text-neutral-900">{op.fullName}</div>
                    <div className="text-[11px] text-neutral-500">{op.email}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        op.isAvailable
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-neutral-200 text-neutral-700'
                      }`}
                    >
                      {op.isAvailable ? 'Tersedia' : 'Tidak Tersedia'}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-bold text-neutral-900">{op.activeWorkload}</td>
                  <td className="px-3 py-2.5 font-semibold text-rose-700">{op.overdueCount}</td>
                  <td className="px-3 py-2.5 font-semibold text-amber-700">
                    {op.approachingCount}
                  </td>
                  <td className="px-3 py-2.5 text-[11px] text-neutral-600">
                    Verifikasi {op.pendingVerification} · Disposisi {op.pendingDisposition} · Review{' '}
                    {op.pendingResolutionReview}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        op.imbalanceStatus === 'overload'
                          ? 'bg-rose-100 text-rose-800'
                          : op.imbalanceStatus === 'kapasitas_tersedia'
                            ? 'bg-teal-100 text-teal-800'
                            : 'bg-neutral-100 text-neutral-700'
                      }`}
                    >
                      {op.imbalanceStatus}
                    </span>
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
