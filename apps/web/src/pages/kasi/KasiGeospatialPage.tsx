import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Info, ShieldAlert } from 'lucide-react';
import { kasiApi, type KasiFilterParams } from '../../api/kasi';
import { kasiKeys } from '../../lib/queryKeys';
import { KasiGlobalFilterBar } from '../../components/kasi/KasiGlobalFilterBar';
import { KasiGeospatialMap } from '../../components/kasi/KasiGeospatialMap';
import { KasiKpiCard } from '../../components/kasi/KasiKpiCard';

interface KasiGeospatialPageProps {
  onInspectComplaint: (id: string) => void;
}

export function KasiGeospatialPage({ onInspectComplaint }: KasiGeospatialPageProps) {
  const [filters, setFilters] = useState<KasiFilterParams>({ preset: '30d' });
  const [bbox, setBbox] = useState<string | undefined>(undefined);
  const [viewportFilterEnabled, setViewportFilterEnabled] = useState(false);

  const query = useQuery({
    queryKey: kasiKeys.geospatial({ filters, bbox: viewportFilterEnabled ? bbox : undefined }),
    queryFn: ({ signal }) =>
      kasiApi.getGeospatial(
        filters,
        { bbox: viewportFilterEnabled ? bbox : undefined },
        signal
      ),
  });

  const d = query.data;

  return (
    <div className="space-y-4">
      <KasiGlobalFilterBar
        filters={filters}
        onChange={setFilters}
        onReset={() => {
          setFilters({ preset: '30d' });
          setBbox(undefined);
        }}
        compact={true}
        showStageFilter={false}
        showPriorityFilter={false}
      />

      {/* Explicit governance & missing boundary disclosure */}
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950">
        <div className="flex items-start gap-2">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div className="space-y-1">
            <div className="font-bold">
              Cakupan Data Spasial &amp; Perlindungan Privasi Pengaduan Rahasia
            </div>
            <ul className="list-disc space-y-0.5 pl-4 text-[11px]">
              {(d?.dataGaps || []).map((g, idx) => (
                <li key={idx}>{g}</li>
              ))}
              <li>
                Pengaduan privat atau pengawasan (APIP/oversight) tidak pernah dipetakan sebagai pin titik di peta publik/analitik ({d?.suppressedSensitiveCount ?? 0} koordinat disembunyikan).
              </li>
            </ul>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KasiKpiCard
          title="Total Dianalisis"
          value={d ? d.totalComplaintsAnalyzed : null}
          tone="teal"
        />
        <KasiKpiCard
          title="Titik Publik Terpetakan"
          value={d ? d.mappedPublicPointsCount : null}
        />
        <KasiKpiCard
          title="Koordinat Sensitif Disembunyikan"
          value={d ? d.suppressedSensitiveCount : null}
          icon={<ShieldAlert className="h-4 w-4" />}
        />
        <KasiKpiCard
          title="Tanpa Koordinat GPS"
          value={d ? d.unmappedCount : null}
        />
      </div>

      <div className="flex items-center justify-between rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-xs">
        <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-neutral-800">
          <input
            type="checkbox"
            checked={viewportFilterEnabled}
            onChange={(e) => setViewportFilterEnabled(e.target.checked)}
            className="h-4 w-4 accent-[#007a7a]"
          />
          Sinkronkan agregat tabel kecamatan sesuai area peta yang terlihat (BBox)
        </label>
        {bbox && viewportFilterEnabled && (
          <span className="font-mono text-[11px] text-neutral-500">bbox: {bbox}</span>
        )}
      </div>

      <KasiGeospatialMap
        points={d?.points || []}
        heatmapGrid={d?.heatmapGrid || []}
        municipalityCode={d?.municipalityCode || '36.71'}
        onOpenComplaint={onInspectComplaint}
        onViewportBBoxChange={(nextBox) => setBbox(nextBox)}
      />

      {/* District Aggregation Table */}
      <section className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xs">
        <div className="border-b border-neutral-200 px-4 py-3">
          <h2 className="text-sm font-bold text-neutral-900">
            Rekapitulasi Pengaduan per Kecamatan / Wilayah
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-50 text-[11px] uppercase text-neutral-500">
              <tr className="border-b border-neutral-200">
                <th className="px-4 py-2.5">Kecamatan / Wilayah</th>
                <th className="px-3 py-2.5">Total</th>
                <th className="px-3 py-2.5">Aktif Terbuka</th>
                <th className="px-3 py-2.5">Lewat SLA</th>
                <th className="px-3 py-2.5">Rata-rata Prioritas</th>
                <th className="px-4 py-2.5">Memiliki GPS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {(!d?.districtSummary || d.districtSummary.length === 0) && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-neutral-500">
                    Tidak ada pengaduan pada area/periode terpilih.
                  </td>
                </tr>
              )}
              {d?.districtSummary.map((dist) => (
                <tr key={dist.district} className="hover:bg-neutral-50">
                  <td className="px-4 py-2.5 font-semibold text-neutral-900">{dist.district}</td>
                  <td className="px-3 py-2.5 font-bold">{dist.totalComplaints}</td>
                  <td className="px-3 py-2.5">{dist.activeOpen}</td>
                  <td className="px-3 py-2.5 font-semibold text-rose-700">{dist.overdueCount}</td>
                  <td className="px-3 py-2.5">{dist.avgPriority.toFixed(2)}</td>
                  <td className="px-4 py-2.5">{dist.geolocatedCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
