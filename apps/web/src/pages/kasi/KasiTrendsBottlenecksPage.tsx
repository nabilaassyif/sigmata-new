import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Info } from 'lucide-react';
import { kasiApi, type KasiFilterParams } from '../../api/kasi';
import { kasiKeys } from '../../lib/queryKeys';
import { KasiGlobalFilterBar } from '../../components/kasi/KasiGlobalFilterBar';
import { KasiVolumeTrendChart, KasiHorizontalBarChart } from '../../components/kasi/KasiAnalyticalCharts';
import { formatKasiMetric } from '../../components/kasi/KasiKpiCard';

export function KasiTrendsBottlenecksPage() {
  const [filters, setFilters] = useState<KasiFilterParams>({
    preset: '30d',
    granularity: 'daily',
  });

  const dashOptsQuery = useQuery({
    queryKey: kasiKeys.dashboard({ preset: '30d' }),
    queryFn: ({ signal }) => kasiApi.getDashboard({ preset: '30d' }, signal),
    staleTime: 120_000,
  });

  const query = useQuery({
    queryKey: kasiKeys.trends(filters as Record<string, unknown>),
    queryFn: ({ signal }) => kasiApi.getTrends(filters, signal),
  });

  const d = query.data;

  return (
    <div className="space-y-4">
      <KasiGlobalFilterBar
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters({ preset: '30d', granularity: 'daily' })}
        categories={dashOptsQuery.data?.filterOptions.categories}
        districts={dashOptsQuery.data?.filterOptions.districts}
        agencies={dashOptsQuery.data?.filterOptions.agencies}
        showStageFilter={false}
        showPriorityFilter={false}
        showGranularity={true}
        compact={false}
      />

      {query.isError && (
        <div role="alert" className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
          <span>
            Gagal memuat tren &amp; bottleneck:{' '}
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
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-neutral-900">
              Tren Volume Pengaduan Masuk vs Penyelesaian ({d?.granularity || filters.granularity})
            </h2>
            <p className="text-[11px] text-neutral-500">
              Dikelompokkan berdasarkan zona waktu Asia/Jakarta (WIB).
            </p>
          </div>
        </div>
        <KasiVolumeTrendChart series={d?.series || []} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-neutral-200 bg-white p-4 shadow-xs">
          <h2 className="text-sm font-bold text-neutral-900">
            Latensi &amp; Bottleneck Tiap Tahap Alur Kerja
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200 text-[11px] uppercase text-neutral-500">
                  <th className="py-2 pr-2">Tahap</th>
                  <th className="py-2 pr-2">WIP</th>
                  <th className="py-2 pr-2">Median</th>
                  <th className="py-2 pr-2">P90</th>
                  <th className="py-2">Sampel</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {d?.stageBottlenecks.map((st) => (
                  <tr key={st.stage}>
                    <td className="py-2 pr-2 font-semibold text-neutral-900">{st.label}</td>
                    <td className="py-2 pr-2 font-bold text-[#007a7a]">{st.wip}</td>
                    <td className="py-2 pr-2">{formatKasiMetric(st.medianHours, ' jam')}</td>
                    <td className="py-2 pr-2">{formatKasiMetric(st.p90Hours, ' jam')}</td>
                    <td className="py-2 text-neutral-500">n = {st.sampleSize}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-xl border border-neutral-200 bg-white p-4 shadow-xs">
          <h2 className="text-sm font-bold text-neutral-900">Distribusi Usia Tiket Terbuka</h2>
          <div className="mt-3">
            {d && (
              <KasiHorizontalBarChart
                items={[
                  { label: '< 24 Jam', value: d.openAgeDistribution.lt24h },
                  { label: '1 - 3 Hari', value: d.openAgeDistribution.d1to3 },
                  { label: '3 - 7 Hari', value: d.openAgeDistribution.d3to7 },
                  { label: '> 7 Hari (Backlog Menua)', value: d.openAgeDistribution.gt7d },
                ]}
              />
            )}
          </div>
        </section>
      </div>

      {d && d.dataAvailabilityNotes.length > 0 && (
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 text-xs text-neutral-700">
          <div className="flex items-center gap-1.5 font-bold text-neutral-900">
            <Info className="h-4 w-4 text-[#007a7a]" /> Catatan Ketersediaan Data
          </div>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[11px]">
            {d.dataAvailabilityNotes.map((n, idx) => (
              <li key={idx}>{n}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
