import { Filter, RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import type {
  ComplaintQueryParams,
  OperatorDashboardCounters,
  OperatorQuickFilter,
  RoutingCatalog,
} from '../../api/lifecycle';

interface ComplaintFiltersProps {
  params: ComplaintQueryParams;
  searchInput: string;
  onSearchInputChange: (value: string) => void;
  onUpdateParams: (patch: Partial<ComplaintQueryParams>) => void;
  onResetAll: () => void;
  counters?: OperatorDashboardCounters;
  catalog: RoutingCatalog;
  municipalities: Array<{ code: string; name: string }>;
}

const QUICK_FILTER_CHIPS: Array<{
  key: OperatorQuickFilter;
  label: string;
  countKey?: keyof OperatorDashboardCounters;
}> = [
  { key: 'all', label: 'Semua Laporan' },
  { key: 'perlu_verifikasi', label: 'Perlu Verifikasi', countKey: 'perluVerifikasi' },
  { key: 'perlu_disposisi', label: 'Perlu Disposisi', countKey: 'perluDisposisi' },
  { key: 'sla_mendekati', label: 'SLA Mendekati Batas', countKey: 'slaMendekati' },
  { key: 'sla_terlampaui', label: 'SLA Terlampaui', countKey: 'slaTerlampaui' },
  { key: 'chat_belum_dibalas', label: 'Chat Belum Dibalas', countKey: 'chatBelumDibalas' },
  { key: 'respons_rfi', label: 'Respons RFI', countKey: 'responsRfi' },
  { key: 'dikembalikan_opd', label: 'Dikembalikan OPD', countKey: 'dikembalikanOpd' },
  { key: 'review_penyelesaian', label: 'Review Penyelesaian', countKey: 'reviewPenyelesaian' },
  { key: 'laporan_viral', label: 'Laporan Viral', countKey: 'laporanViral' },
];

export function ComplaintFilters({
  params,
  searchInput,
  onSearchInputChange,
  onUpdateParams,
  onResetAll,
  counters,
  catalog,
  municipalities,
}: ComplaintFiltersProps) {
  const [showAdvanced, setShowAdvanced] = useState(
    Boolean(
      params.category ||
        params.stage ||
        params.agency ||
        params.dateFrom ||
        params.dateTo ||
        params.slaStatus ||
        params.urgency ||
        params.visibility ||
        params.pendingAction ||
        params.municipality ||
        params.district ||
        params.aiStatus
    )
  );

  const activeQuick = params.quickFilter || 'all';

  return (
    <div className="space-y-3 rounded-xl border border-neutral-200 bg-white p-4 shadow-2xs">
      {/* One-click Quick Filter Chips */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter cepat laporan">
        {QUICK_FILTER_CHIPS.map((chip) => {
          const isActive = activeQuick === chip.key;
          const cnt = chip.countKey && counters ? counters[chip.countKey] : undefined;
          return (
            <button
              key={chip.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onUpdateParams({ quickFilter: chip.key, page: 1 })}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007a7a] ${
                isActive
                  ? 'border-[#007a7a] bg-[#007a7a] text-white'
                  : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50'
              }`}
            >
              <span>{chip.label}</span>
              {typeof cnt === 'number' && (
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                    isActive ? 'bg-white/20 text-white' : 'bg-neutral-100 text-neutral-700'
                  }`}
                >
                  {cnt}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {activeQuick === 'laporan_viral' && (
        <p className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-1.5 text-[11px] font-medium text-orange-900">
          Catatan: Kategori perhatian <strong>Laporan Viral</strong> hanya menampilkan aduan publik dengan dukungan tinggi. Popularitas tidak menggantikan urutan tenggat SLA resmi.
        </p>
      )}

      {/* Search + Sort + Toggle Row */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-neutral-400" aria-hidden="true" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => onSearchInputChange(e.target.value)}
            placeholder="Cari nomor laporan, judul, isi, lokasi, kategori, atau OPD..."
            aria-label="Cari laporan"
            className="w-full rounded-lg border border-neutral-300 py-1.5 pl-8 pr-3 text-xs focus:border-[#007a7a] focus:outline-none"
          />
        </div>

        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50">
          <input
            type="checkbox"
            checked={params.assignedTo === 'me'}
            onChange={(e) => onUpdateParams({ assignedTo: e.target.checked ? 'me' : 'all', page: 1 })}
          />
          Tugas Saya
        </label>

        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50">
          <input
            type="checkbox"
            checked={Boolean(params.unreadOnly)}
            onChange={(e) => onUpdateParams({ unreadOnly: e.target.checked, page: 1 })}
          />
          Pesan Belum Dibaca
        </label>

        <div className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs">
          <Filter className="h-3.5 w-3.5 text-neutral-500" aria-hidden="true" />
          <select
            aria-label="Urutan daftar laporan"
            value={params.sortBy || 'default'}
            onChange={(e) =>
              onUpdateParams({
                sortBy: e.target.value as ComplaintQueryParams['sortBy'],
                page: 1,
              })
            }
            className="bg-transparent font-semibold text-neutral-800 focus:outline-none"
          >
            <option value="default">Prioritas Tindakan &amp; SLA</option>
            <option value="sla_due_at">Tenggat SLA Terdekat</option>
            <option value="created_at">Tanggal Masuk Terbaru</option>
            <option value="updated_at">Pembaruan Terakhir</option>
            <option value="priority_score">Skor Dukungan Publik</option>
          </select>
        </div>

        <button
          type="button"
          aria-expanded={showAdvanced}
          onClick={() => setShowAdvanced((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
            showAdvanced
              ? 'border-[#007a7a] bg-[#e6f5f5] text-[#007a7a]'
              : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          Filter Lanjutan
        </button>

        <button
          type="button"
          onClick={onResetAll}
          className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs font-semibold text-neutral-600 hover:bg-neutral-100"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset
        </button>
      </div>

      {/* Collapsible Advanced Filters */}
      {showAdvanced && (
        <div className="grid gap-3 border-t border-neutral-100 pt-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
          <label className="block text-[11px] font-semibold text-neutral-700">
            Tahap Alur
            <select
              value={params.stage || 'all'}
              onChange={(e) => onUpdateParams({ stage: e.target.value, page: 1 })}
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="all">Semua Tahap</option>
              <option value="pending_verification">Menunggu Verifikasi</option>
              <option value="pending_disposition">Menunggu Disposisi</option>
              <option value="pending_opd_acceptance">Menunggu Penerimaan OPD</option>
              <option value="in_progress">Sedang Ditangani OPD</option>
              <option value="pending_resolution_review">Review Penyelesaian</option>
              <option value="resolved">Selesai</option>
              <option value="closed">Ditutup</option>
              <option value="rejected">Ditolak</option>
            </select>
          </label>

          <label className="block text-[11px] font-semibold text-neutral-700">
            Kategori
            <select
              value={params.category || 'all'}
              onChange={(e) => onUpdateParams({ category: e.target.value, page: 1 })}
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="all">Semua Kategori</option>
              {catalog.categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-[11px] font-semibold text-neutral-700">
            OPD Tujuan
            <select
              value={params.agency || 'all'}
              onChange={(e) => onUpdateParams({ agency: e.target.value, page: 1 })}
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="all">Semua OPD</option>
              <option value="__unassigned__">Belum Didisposisi</option>
              {catalog.agencies.map((ag) => (
                <option key={ag} value={ag}>
                  {ag}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-[11px] font-semibold text-neutral-700">
            Status SLA
            <select
              value={params.slaStatus || 'all'}
              onChange={(e) =>
                onUpdateParams({
                  slaStatus: e.target.value as ComplaintQueryParams['slaStatus'],
                  page: 1,
                })
              }
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="all">Semua Status SLA</option>
              <option value="overdue">Melewati Tenggat</option>
              <option value="critical">Kritis (&le; 6 jam)</option>
              <option value="approaching">Mendekati Tenggat (&le; 24 jam)</option>
              <option value="within_limit">Dalam Batas Waktu</option>
              <option value="not_applicable">Tidak Berlaku (Selesai/Ditolak)</option>
            </select>
          </label>

          <label className="block text-[11px] font-semibold text-neutral-700">
            Tingkat Urgensi
            <select
              value={params.urgency || 'all'}
              onChange={(e) =>
                onUpdateParams({
                  urgency: e.target.value as ComplaintQueryParams['urgency'],
                  page: 1,
                })
              }
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="all">Semua Urgensi</option>
              <option value="critical">Kritis</option>
              <option value="high">Tinggi</option>
              <option value="normal">Normal</option>
            </select>
          </label>

          <label className="block text-[11px] font-semibold text-neutral-700">
            Visibilitas Laporan
            <select
              value={params.visibility || 'all'}
              onChange={(e) =>
                onUpdateParams({
                  visibility: e.target.value as ComplaintQueryParams['visibility'],
                  page: 1,
                })
              }
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="all">Publik &amp; Rahasia</option>
              <option value="public">Laporan Publik</option>
              <option value="confidential">Laporan Rahasia / Privat</option>
            </select>
          </label>

          <label className="block text-[11px] font-semibold text-neutral-700">
            Tindakan Operator Tertunda
            <select
              value={params.pendingAction || 'all'}
              onChange={(e) => onUpdateParams({ pendingAction: e.target.value, page: 1 })}
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="all">Semua Tindakan</option>
              <option value="verify">Verifikasi Laporan</option>
              <option value="classify_dispose">Klasifikasi &amp; Disposisi</option>
              <option value="review_rfi">Tinjau Respons RFI</option>
              <option value="redistribute">Redistribusi OPD</option>
              <option value="review_resolution">Review Penyelesaian</option>
              <option value="reply_chat">Balas Chat Belum Dibaca</option>
            </select>
          </label>

          <label className="block text-[11px] font-semibold text-neutral-700">
            Wilayah Kota
            <select
              value={params.municipality || 'all'}
              onChange={(e) => onUpdateParams({ municipality: e.target.value, page: 1 })}
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="all">Sesuai Cakupan Wilayah</option>
              {municipalities.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.name} ({m.code})
                </option>
              ))}
            </select>
          </label>

          <label className="block text-[11px] font-semibold text-neutral-700">
            Status Inferensi AI
            <select
              value={params.aiStatus || 'all'}
              onChange={(e) =>
                onUpdateParams({
                  aiStatus: e.target.value as ComplaintQueryParams['aiStatus'],
                  page: 1,
                })
              }
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="all">Semua Status AI</option>
              <option value="pending">Menunggu Antrean (Pending)</option>
              <option value="processing">Sedang Diproses</option>
              <option value="completed">Selesai (Terkini)</option>
              <option value="failed">Gagal</option>
              <option value="stale">Usang (Context Berubah)</option>
              <option value="unavailable">Belum Tersedia</option>
            </select>
          </label>

          <label className="block text-[11px] font-semibold text-neutral-700">
            Kecamatan / Wilayah Lokal
            <input
              type="text"
              value={params.district || ''}
              onChange={(e) => onUpdateParams({ district: e.target.value, page: 1 })}
              placeholder="Contoh: Cipondoh..."
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </label>

          <label className="block text-[11px] font-semibold text-neutral-700">
            Dari Tanggal
            <input
              type="date"
              value={params.dateFrom || ''}
              onChange={(e) => onUpdateParams({ dateFrom: e.target.value, page: 1 })}
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </label>

          <label className="block text-[11px] font-semibold text-neutral-700">
            Sampai Tanggal
            <input
              type="date"
              value={params.dateTo || ''}
              onChange={(e) => onUpdateParams({ dateTo: e.target.value, page: 1 })}
              className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </label>
        </div>
      )}
    </div>
  );
}
