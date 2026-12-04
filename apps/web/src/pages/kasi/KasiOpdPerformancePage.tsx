import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { kasiApi, type KasiFilterParams } from '../../api/kasi';
import { kasiKeys } from '../../lib/queryKeys';
import { KasiGlobalFilterBar } from '../../components/kasi/KasiGlobalFilterBar';
import { formatKasiMetric } from '../../components/kasi/KasiKpiCard';
import { KasiHorizontalBarChart } from '../../components/kasi/KasiAnalyticalCharts';

export function KasiOpdPerformancePage() {
  const [filters, setFilters] = useState<KasiFilterParams>({ preset: '30d' });

  const query = useQuery({
    queryKey: kasiKeys.opdPerformance(filters as Record<string, unknown>),
    queryFn: ({ signal }) => kasiApi.getOpdPerformance(filters, signal),
  });

  const agencies = query.data?.agencies || [];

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
            Gagal memuat performa OPD:{' '}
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

      <section className="rounded-xl border border-neutral-200 bg-white p-4 shadow-xs">
        <h2 className="text-sm font-bold text-neutral-900">
          Volume Disposisi &amp; Pelanggaran SLA per OPD
        </h2>
        <div className="mt-3">
          <KasiHorizontalBarChart
            items={agencies.map((ag) => ({
              label: ag.agencyLabel,
              value: ag.assignedTotal,
              secondaryValue: ag.slaBreachCount,
              hint: `Aktif: ${ag.activeOpenCount} · Selesai: ${ag.resolvedCount} · Dikembalikan: ${ag.returnedCount}`,
            }))}
            secondaryLabel="lewat SLA"
          />
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-50 text-[11px] uppercase text-neutral-500">
              <tr className="border-b border-neutral-200">
                <th className="px-4 py-2.5">OPD</th>
                <th className="px-3 py-2.5">Disposisi</th>
                <th className="px-3 py-2.5">Tingkat Terima</th>
                <th className="px-3 py-2.5">Tingkat Retur</th>
                <th className="px-3 py-2.5">Respon Awal (Med / P90)</th>
                <th className="px-3 py-2.5">Durasi Teknis (Med / P90)</th>
                <th className="px-4 py-2.5">Kepatuhan SLA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {query.isLoading && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-neutral-500">
                    Memuat metrik performa OPD...
                  </td>
                </tr>
              )}
              {!query.isLoading && agencies.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-neutral-500">
                    Belum ada OPD aktif terdaftar.
                  </td>
                </tr>
              )}
              {agencies.map((ag) => (
                <tr key={ag.agencyId} className="hover:bg-neutral-50">
                  <td className="px-4 py-2.5">
                    <div className="font-semibold text-neutral-900">{ag.agencyLabel}</div>
                    <div className="text-[11px] text-neutral-500">
                      Aktif {ag.activeOpenCount} · Selesai {ag.resolvedCount}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 font-bold text-neutral-900">{ag.assignedTotal}</td>
                  <td className="px-3 py-2.5">
                    <span className="font-semibold text-emerald-800">
                      {formatKasiMetric(ag.acceptanceRatePct, '%')}
                    </span>
                    <div className="text-[11px] text-neutral-500">
                      ({ag.acceptedCount} diterima)
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`font-semibold ${
                        (ag.returnRatePct ?? 0) >= 20 ? 'text-rose-700' : 'text-neutral-800'
                      }`}
                    >
                      {formatKasiMetric(ag.returnRatePct, '%')}
                    </span>
                    <div className="text-[11px] text-neutral-500">
                      ({ag.returnedCount} dikembalikan)
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div>
                      {formatKasiMetric(ag.medianResponseHours, ' j')} /{' '}
                      {formatKasiMetric(ag.p90ResponseHours, ' j')}
                    </div>
                    <div className="text-[11px] text-neutral-500">n = {ag.responseSampleSize}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div>
                      {formatKasiMetric(ag.medianHandlingHours, ' j')} /{' '}
                      {formatKasiMetric(ag.p90HandlingHours, ' j')}
                    </div>
                    <div className="text-[11px] text-neutral-500">n = {ag.handlingSampleSize}</div>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="font-bold text-neutral-900">
                      {formatKasiMetric(ag.slaCompliancePct, '%')}
                    </div>
                    <div className="text-[11px] text-neutral-500">
                      {ag.slaBreachCount} breach / n={ag.slaEvaluatedCount}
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
