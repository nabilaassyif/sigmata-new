import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { kasiApi, type KasiFilterParams } from '../../api/kasi';
import { kasiKeys } from '../../lib/queryKeys';
import { KasiGlobalFilterBar } from '../../components/kasi/KasiGlobalFilterBar';
import { formatKasiMetric } from '../../components/kasi/KasiKpiCard';
import { KasiHorizontalBarChart } from '../../components/kasi/KasiAnalyticalCharts';

export function KasiOperatorPerformancePage() {
  const [filters, setFilters] = useState<KasiFilterParams>({ preset: '30d' });
  const [sortKey, setSortKey] = useState<'activeWorkload' | 'medianVerificationMin' | 'operatorSlaCompliancePct'>('activeWorkload');

  const query = useQuery({
    queryKey: kasiKeys.operatorPerformance(filters as Record<string, unknown>),
    queryFn: ({ signal }) => kasiApi.getOperatorPerformance(filters, signal),
  });

  const ops = [...(query.data?.operators || [])].sort((a, b) => {
    if (sortKey === 'activeWorkload') return b.activeWorkload - a.activeWorkload;
    if (sortKey === 'medianVerificationMin') {
      return (b.medianVerificationMin ?? -1) - (a.medianVerificationMin ?? -1);
    }
    return (a.operatorSlaCompliancePct ?? 999) - (b.operatorSlaCompliancePct ?? 999);
  });

  return (
    <div className="space-y-4">
      <KasiGlobalFilterBar
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters({ preset: '30d' })}
        showStageFilter={false}
        showPriorityFilter={false}
        compact={true}
      />

      {query.isError && (
        <div role="alert" className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
          <span>
            Gagal memuat metrik kinerja operator:{' '}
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

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
        <span>
          Rata-rata beban aktif pemda:{' '}
          <strong className="text-neutral-900">
            {query.data ? query.data.meanActiveWorkload.toFixed(1) : '-'} tiket/operator
          </strong>{' '}
          (metrik persentil hanya dihitung jika sampel &gt; 0).
        </span>
        <select
          aria-label="Urutkan operator"
          value={sortKey}
          onChange={(e) => setSortKey(e.target.value as typeof sortKey)}
          className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="activeWorkload">Urut: Beban Aktif Tertinggi</option>
          <option value="medianVerificationMin">Urut: Median Verifikasi Terlama</option>
          <option value="operatorSlaCompliancePct">Urut: Kepatuhan SLA Terendah</option>
        </select>
      </div>

      <section className="rounded-xl border border-neutral-200 bg-white p-4 shadow-xs">
        <h2 className="text-sm font-bold text-neutral-900">Perbandingan Beban Kerja Aktif Operator</h2>
        <div className="mt-3">
          <KasiHorizontalBarChart
            items={ops.map((o) => ({
              label: `${o.fullName} (${o.isAvailable ? 'Tersedia' : 'Tidak Tersedia'})`,
              value: o.activeWorkload,
              hint: `Verifikasi selesai: ${o.completedVerifications} · Disposisi selesai: ${o.completedDispositions} · Chat warga belum dibalas: ${o.unansweredChats}`,
            }))}
          />
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-50 text-[11px] uppercase text-neutral-500">
              <tr className="border-b border-neutral-200">
                <th className="px-4 py-2.5">Operator</th>
                <th className="px-3 py-2.5">Ketersediaan</th>
                <th className="px-3 py-2.5">Beban Aktif</th>
                <th className="px-3 py-2.5">Verifikasi (Med / P90)</th>
                <th className="px-3 py-2.5">Disposisi (Med / P90)</th>
                <th className="px-3 py-2.5">Kepatuhan SLA</th>
                <th className="px-4 py-2.5">Keseimbangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {query.isLoading && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-neutral-500">
                    Memuat metrik kinerja operator...
                  </td>
                </tr>
              )}
              {!query.isLoading && ops.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-neutral-500">
                    Tidak ada operator aktif terdaftar pada pemerintah daerah ini.
                  </td>
                </tr>
              )}
              {ops.map((o) => (
                <tr key={o.subject} className="hover:bg-neutral-50">
                  <td className="px-4 py-2.5">
                    <div className="font-semibold text-neutral-900">{o.fullName}</div>
                    <div className="text-[11px] text-neutral-500">
                      {o.employeeNumber || '-'} · {o.email}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        o.isAvailable
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-neutral-200 text-neutral-700'
                      }`}
                    >
                      {o.isAvailable ? 'Tersedia' : 'Tidak Tersedia'}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-bold text-neutral-900">{o.activeWorkload}</div>
                    <div className="text-[11px] text-neutral-500">
                      Ver {o.pendingVerification} · Disp {o.pendingDisposition} · Rev {o.pendingResolutionReview}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div>
                      {formatKasiMetric(o.medianVerificationMin, ' m')} /{' '}
                      {formatKasiMetric(o.p90VerificationMin, ' m')}
                    </div>
                    <div className="text-[11px] text-neutral-500">n = {o.verificationSampleSize}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div>
                      {formatKasiMetric(o.medianDispositionMin, ' m')} /{' '}
                      {formatKasiMetric(o.p90DispositionMin, ' m')}
                    </div>
                    <div className="text-[11px] text-neutral-500">n = {o.dispositionSampleSize}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-neutral-900">
                      {formatKasiMetric(o.operatorSlaCompliancePct, '%')}
                    </div>
                    <div className="text-[11px] text-neutral-500">n = {o.operatorSlaSampleSize}</div>
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        o.imbalanceStatus === 'overload'
                          ? 'bg-rose-100 text-rose-800'
                          : o.imbalanceStatus === 'kapasitas_tersedia'
                            ? 'bg-teal-100 text-teal-800'
                            : 'bg-neutral-100 text-neutral-700'
                      }`}
                    >
                      {o.imbalanceStatus}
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
