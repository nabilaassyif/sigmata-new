import { Filter, RotateCcw } from 'lucide-react';
import type { KasiFilterParams, KasiPeriodPreset } from '../../api/kasi';

interface KasiGlobalFilterBarProps {
  filters: KasiFilterParams;
  onChange: (next: KasiFilterParams) => void;
  onReset: () => void;
  categories?: string[];
  districts?: string[];
  agencies?: Array<{ id: string; label: string }>;
  showStageFilter?: boolean;
  showPriorityFilter?: boolean;
  showGranularity?: boolean;
  compact?: boolean;
}

const PRESETS: Array<{ value: KasiPeriodPreset; label: string }> = [
  { value: 'today', label: 'Hari Ini' },
  { value: '7d', label: '7 Hari' },
  { value: '30d', label: '30 Hari' },
  { value: 'month', label: 'Bulan Ini' },
  { value: 'custom', label: 'Kustom' },
];

const STAGES: Array<{ value: string; label: string }> = [
  { value: '', label: 'Semua Tahap' },
  { value: 'pending_verification', label: 'Menunggu Verifikasi' },
  { value: 'pending_disposition', label: 'Menunggu Disposisi' },
  { value: 'pending_opd_acceptance', label: 'Menunggu Penerimaan OPD' },
  { value: 'in_progress', label: 'Dalam Penanganan' },
  { value: 'pending_resolution_review', label: 'Review Penyelesaian' },
  { value: 'resolved', label: 'Selesai' },
  { value: 'closed', label: 'Ditutup' },
  { value: 'rejected', label: 'Ditolak' },
];

export function KasiGlobalFilterBar({
  filters,
  onChange,
  onReset,
  categories = [],
  districts = [],
  agencies = [],
  showStageFilter = true,
  showPriorityFilter = true,
  showGranularity = false,
  compact = false,
}: KasiGlobalFilterBarProps) {
  const activePreset = filters.preset || '30d';

  return (
    <section
      aria-label="Filter Analisis Kasi"
      className="rounded-xl border border-neutral-200 bg-white p-3.5 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 pr-1 text-xs font-semibold text-neutral-600">
            <Filter className="h-3.5 w-3.5 text-[#007a7a]" /> Periode WIB:
          </span>
          {PRESETS.map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => onChange({ ...filters, preset: p.value })}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                activePreset === p.value
                  ? 'bg-[#007a7a] text-white'
                  : 'border border-neutral-200 bg-neutral-50 text-neutral-700 hover:bg-neutral-100'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 px-2.5 py-1 text-xs font-medium text-neutral-600 hover:bg-neutral-50"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Atur Ulang Filter
        </button>
      </div>

      {activePreset === 'custom' && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-2.5 text-xs">
          <label className="flex items-center gap-1.5 text-neutral-600">
            Dari:
            <input
              type="date"
              value={filters.from || ''}
              onChange={(e) => onChange({ ...filters, from: e.target.value })}
              className="rounded-lg border border-neutral-300 px-2 py-1 text-xs"
            />
          </label>
          <label className="flex items-center gap-1.5 text-neutral-600">
            Sampai:
            <input
              type="date"
              value={filters.to || ''}
              onChange={(e) => onChange({ ...filters, to: e.target.value })}
              className="rounded-lg border border-neutral-300 px-2 py-1 text-xs"
            />
          </label>
        </div>
      )}

      {!compact && (
        <div className="mt-2.5 grid gap-2 border-t border-neutral-100 pt-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <select
            aria-label="Filter Kategori"
            value={filters.category || ''}
            onChange={(e) => onChange({ ...filters, category: e.target.value || undefined })}
            className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800"
          >
            <option value="">Semua Kategori</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter OPD"
            value={filters.agencyId || ''}
            onChange={(e) => onChange({ ...filters, agencyId: e.target.value || undefined })}
            className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800"
          >
            <option value="">Semua OPD</option>
            {agencies.map((ag) => (
              <option key={ag.id} value={ag.id}>
                {ag.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter Kecamatan"
            value={filters.district || ''}
            onChange={(e) => onChange({ ...filters, district: e.target.value || undefined })}
            className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800"
          >
            <option value="">Semua Kecamatan</option>
            {districts.map((dist) => (
              <option key={dist} value={dist}>
                {dist}
              </option>
            ))}
          </select>

          {showStageFilter && (
            <select
              aria-label="Filter Tahap"
              value={filters.stage || ''}
              onChange={(e) => onChange({ ...filters, stage: e.target.value || undefined })}
              className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800"
            >
              {STAGES.map((st) => (
                <option key={st.value || 'all'} value={st.value}>
                  {st.label}
                </option>
              ))}
            </select>
          )}

          {showPriorityFilter && (
            <select
              aria-label="Filter Prioritas"
              value={filters.priority || ''}
              onChange={(e) =>
                onChange({
                  ...filters,
                  priority: (e.target.value as KasiFilterParams['priority']) || undefined,
                })
              }
              className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800"
            >
              <option value="">Semua Prioritas</option>
              <option value="critical">Kritis (&le; 6 jam / Skor &ge; 15)</option>
              <option value="high">Tinggi / Pengawasan</option>
              <option value="normal">Normal</option>
            </select>
          )}

          {showGranularity && (
            <select
              aria-label="Granularitas Waktu"
              value={filters.granularity || 'daily'}
              onChange={(e) =>
                onChange({
                  ...filters,
                  granularity: e.target.value as KasiFilterParams['granularity'],
                })
              }
              className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800"
            >
              <option value="daily">Harian (WIB)</option>
              <option value="weekly">Mingguan</option>
              <option value="monthly">Bulanan</option>
            </select>
          )}
        </div>
      )}
    </section>
  );
}
