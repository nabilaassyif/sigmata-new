import { useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Eye,
  Flame,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import {
  WORKFLOW_STAGE_META,
  type InternalQueueComplaint,
  type PaginationMeta,
} from '../../api/lifecycle';
import { SLAIndicator } from '../shared/SLAIndicator';

export type ColumnKey =
  | 'category'
  | 'location'
  | 'requiredAction'
  | 'agency'
  | 'urgency'
  | 'unread'
  | 'submittedAt';

const COLUMN_OPTIONS: Array<{ key: ColumnKey; label: string }> = [
  { key: 'category', label: 'Kategori' },
  { key: 'location', label: 'Lokasi' },
  { key: 'requiredAction', label: 'Tindakan Diperlukan' },
  { key: 'agency', label: 'OPD Tujuan' },
  { key: 'urgency', label: 'Urgensi' },
  { key: 'unread', label: 'Pesan' },
  { key: 'submittedAt', label: 'Waktu Masuk' },
];

interface ComplaintTableProps {
  items: InternalQueueComplaint[];
  pagination: PaginationMeta;
  loading: boolean;
  fetching: boolean;
  error: string;
  onRetry: () => void;
  onPageChange: (page: number) => void;
  onReview: (complaintId: string) => void;
  onResetFilters: () => void;
}

export function ComplaintTable({
  items,
  pagination,
  loading,
  fetching,
  error,
  onRetry,
  onPageChange,
  onReview,
  onResetFilters,
}: ComplaintTableProps) {
  const [visibleCols, setVisibleCols] = useState<Record<ColumnKey, boolean>>({
    category: true,
    location: true,
    requiredAction: true,
    agency: true,
    urgency: true,
    unread: true,
    submittedAt: true,
  });
  const [colMenuOpen, setColMenuOpen] = useState(false);

  if (error) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-900">
        <div className="font-bold">Gagal Memuat Daftar Laporan</div>
        <p className="mt-1 text-xs">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Muat Ulang
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Table toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
        <div>
          Menampilkan <strong>{items.length}</strong> dari <strong>{pagination.total}</strong> laporan
          {fetching && !loading && (
            <span className="ml-2 inline-flex items-center gap-1 font-medium text-[#007a7a]">
              <RefreshCw className="h-3 w-3 animate-spin" /> Menyegarkan...
            </span>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setColMenuOpen((p) => !p)}
            aria-expanded={colMenuOpen}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
          >
            <Columns3 className="h-3.5 w-3.5" aria-hidden="true" />
            Kolom Tabel
          </button>

          {colMenuOpen && (
            <div className="absolute right-0 z-20 mt-1.5 w-52 rounded-xl border border-neutral-200 bg-white p-2 shadow-lg">
              <div className="mb-1.5 px-1.5 text-[11px] font-bold text-neutral-500">
                Tampilkan Kolom
              </div>
              {COLUMN_OPTIONS.map((col) => (
                <label
                  key={col.key}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
                >
                  <input
                    type="checkbox"
                    checked={visibleCols[col.key]}
                    onChange={(e) =>
                      setVisibleCols((prev) => ({ ...prev, [col.key]: e.target.checked }))
                    }
                  />
                  {col.label}
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      {loading && items.length === 0 ? (
        <div className="space-y-2 rounded-xl border border-neutral-200 bg-white p-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-12 animate-pulse rounded-lg bg-neutral-100" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 bg-white p-10 text-center">
          <p className="text-sm font-semibold text-neutral-800">
            Tidak ada pengaduan yang sesuai dengan filter saat ini.
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            Ubah kata kunci pencarian atau atur ulang filter lanjutan untuk melihat laporan lainnya.
          </p>
          <button
            type="button"
            onClick={onResetFilters}
            className="mt-4 rounded-lg bg-[#007a7a] px-4 py-2 text-xs font-semibold text-white hover:bg-[#006262]"
          >
            Tampilkan Semua Laporan
          </button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200 bg-[#f4f8f8] text-[11px] font-bold uppercase tracking-wide text-neutral-600">
                  <th className="px-3.5 py-2.5">Nomor &amp; Judul Laporan</th>
                  {visibleCols.category && <th className="px-3 py-2.5">Kategori</th>}
                  {visibleCols.location && <th className="px-3 py-2.5">Lokasi</th>}
                  <th className="px-3 py-2.5">Status Alur</th>
                  {visibleCols.requiredAction && <th className="px-3 py-2.5">Tindakan</th>}
                  {visibleCols.agency && <th className="px-3 py-2.5">OPD Tujuan</th>}
                  <th className="px-3 py-2.5">Sisa SLA</th>
                  {visibleCols.urgency && <th className="px-3 py-2.5">Urgensi</th>}
                  {visibleCols.unread && <th className="px-3 py-2.5">Pesan</th>}
                  {visibleCols.submittedAt && <th className="px-3 py-2.5">Masuk</th>}
                  <th className="px-3.5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {items.map((item) => {
                  const stageMeta =
                    WORKFLOW_STAGE_META[item.workflowStage] || WORKFLOW_STAGE_META.pending_verification;
                  const unread = item.unreadCount || 0;
                  return (
                    <tr
                      key={item.complaintId}
                      className="transition hover:bg-[#f9fcfc]"
                    >
                      <td className="max-w-[270px] px-3.5 py-3 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-bold text-[#007a7a]">
                            {item.officialNumber || item.complaintId.slice(0, 8)}
                          </span>
                          {item.isPublic === false && (
                            <span
                              title="Laporan Rahasia"
                              className="inline-flex items-center gap-0.5 rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-700"
                            >
                              <ShieldAlert className="h-3 w-3" /> Rahasia
                            </span>
                          )}
                          {item.isViral && (
                            <span
                              title="Dukungan publik tinggi"
                              className="inline-flex items-center gap-0.5 rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-800"
                            >
                              <Flame className="h-3 w-3" /> Viral
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 line-clamp-2 font-semibold text-neutral-900">
                          {item.effectiveTitle || item.title || item.effectiveDescription || item.description}
                        </div>
                      </td>

                      {visibleCols.category && (
                        <td className="px-3 py-3 align-top">
                          {item.category ? (
                            <span className="font-medium text-neutral-800">{item.category}</span>
                          ) : (
                            <span className="italic text-amber-800">
                              {item.suggestedCategory ? `Saran: ${item.suggestedCategory}` : 'Belum ditetapkan'}
                            </span>
                          )}
                        </td>
                      )}

                      {visibleCols.location && (
                        <td className="px-3 py-3 align-top text-neutral-700">
                          <div>{item.effectiveDistrict || item.district || '-'}</div>
                          <div className="text-[11px] text-neutral-500">
                            {item.effectiveCity || item.city || ''}
                          </div>
                        </td>
                      )}

                      <td className="px-3 py-3 align-top">
                        <span
                          className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${stageMeta.badgeClass}`}
                        >
                          {stageMeta.label}
                        </span>
                      </td>

                      {visibleCols.requiredAction && (
                        <td className="px-3 py-3 align-top font-semibold text-neutral-800">
                          {item.requiredAction || 'Tinjau'}
                        </td>
                      )}

                      {visibleCols.agency && (
                        <td className="max-w-[180px] px-3 py-3 align-top text-neutral-700">
                          <span className="line-clamp-2">
                            {item.agency || (item.suggestedAgency ? `Saran: ${item.suggestedAgency}` : 'Belum didisposisi')}
                          </span>
                        </td>
                      )}

                      <td className="px-3 py-3 align-top">
                        <SLAIndicator
                          dueAt={item.slaDueAt}
                          workflowStage={item.workflowStage}
                          backendStatus={item.slaStatus}
                          compact
                        />
                      </td>

                      {visibleCols.urgency && (
                        <td className="px-3 py-3 align-top">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              item.urgencyLevel === 'critical'
                                ? 'border-rose-300 bg-rose-50 text-rose-800'
                                : item.urgencyLevel === 'high'
                                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                                  : 'border-neutral-200 bg-neutral-50 text-neutral-700'
                            }`}
                          >
                            {item.urgencyLevel === 'critical' && (
                              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            )}
                            {item.urgencyLevel === 'critical'
                              ? 'Kritis'
                              : item.urgencyLevel === 'high'
                                ? 'Tinggi'
                                : item.urgencyLevel === 'medium'
                                  ? 'Sedang'
                                  : 'Normal'}
                          </span>
                        </td>
                      )}

                      {visibleCols.unread && (
                        <td className="px-3 py-3 align-top">
                          {unread > 0 ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#007a7a] px-2 py-0.5 text-[11px] font-bold text-white">
                              <MessageSquare className="h-3 w-3" aria-hidden="true" />
                              {unread}
                            </span>
                          ) : (
                            <span className="text-neutral-400">-</span>
                          )}
                        </td>
                      )}

                      {visibleCols.submittedAt && (
                        <td className="whitespace-nowrap px-3 py-3 align-top text-[11px] text-neutral-600">
                          {new Date(item.createdAt).toLocaleDateString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </td>
                      )}

                      <td className="px-3.5 py-3 text-right align-top">
                        <button
                          type="button"
                          onClick={() => onReview(item.complaintId)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#007a7a] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#006262] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007a7a]"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          Tinjau
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200 bg-[#f9fcfc] px-4 py-2.5 text-xs text-neutral-700">
            <div>
              Halaman <strong>{pagination.page}</strong> dari <strong>{pagination.totalPages}</strong>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => onPageChange(pagination.page - 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 py-1 font-semibold hover:bg-neutral-50 disabled:opacity-45"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Sebelumnya
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => onPageChange(pagination.page + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 py-1 font-semibold hover:bg-neutral-50 disabled:opacity-45"
              >
                Berikutnya <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
