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
import { EmptyState, ErrorBanner, SkeletonRows } from '../ui/primitives';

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
  selectedId?: string | null;
  onSelectRow?: (complaintId: string) => void;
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
  selectedId,
  onSelectRow,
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
      <ErrorBanner
        title="Gagal Memuat Daftar Laporan"
        message={error}
        onRetry={onRetry}
      />
    );
  }

  return (
    <div className="space-y-2.5">
      {/* Compact table toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-secondary)]">
        <div className="font-data">
          Menampilkan <strong className="text-[var(--ink)]">{items.length}</strong> dari{' '}
          <strong className="text-[var(--ink)]">{pagination.total}</strong> laporan
          {fetching && !loading && (
            <span className="ml-2 inline-flex items-center gap-1 font-sans font-medium text-[var(--primary)]">
              <RefreshCw className="h-3 w-3 animate-spin" /> Menyegarkan...
            </span>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setColMenuOpen((p) => !p)}
            aria-expanded={colMenuOpen}
            className="inline-flex h-7 items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)]"
          >
            <Columns3 className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
            Kolom Tabel
          </button>

          {colMenuOpen && (
            <div className="absolute right-0 z-20 mt-1 w-52 rounded-md border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-md">
              <div className="mb-1 px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Tampilkan Kolom
              </div>
              {COLUMN_OPTIONS.map((col) => (
                <label
                  key={col.key}
                  className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs text-[var(--ink)] hover:bg-[var(--surface-hover)]"
                >
                  <input
                    type="checkbox"
                    checked={visibleCols[col.key]}
                    onChange={(e) =>
                      setVisibleCols((prev) => ({ ...prev, [col.key]: e.target.checked }))
                    }
                    className="rounded border-[var(--border-strong)] text-[var(--primary)]"
                  />
                  {col.label}
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      {loading && items.length === 0 ? (
        <SkeletonRows rows={6} />
      ) : items.length === 0 ? (
        <EmptyState
          title="Tidak ada pengaduan yang sesuai dengan filter saat ini."
          description="Ubah kata kunci pencarian atau atur ulang filter lanjutan untuk melihat laporan lainnya."
          actionLabel="Tampilkan Semua Laporan"
          onAction={onResetFilters}
        />
      ) : (
        <div className="overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)]">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="h-9 border-b border-[var(--border)] bg-[var(--surface-subtle)] text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                  <th className="px-3 py-2">Nomor &amp; Judul Laporan</th>
                  {visibleCols.category && <th className="px-3 py-2">Kategori</th>}
                  {visibleCols.location && <th className="px-3 py-2">Lokasi</th>}
                  <th className="px-3 py-2">Status Alur</th>
                  {visibleCols.requiredAction && <th className="px-3 py-2">Tindakan</th>}
                  {visibleCols.agency && <th className="px-3 py-2">OPD Tujuan</th>}
                  <th className="px-3 py-2">Sisa SLA</th>
                  {visibleCols.urgency && <th className="px-3 py-2">Urgensi</th>}
                  {visibleCols.unread && <th className="px-3 py-2">Pesan</th>}
                  {visibleCols.submittedAt && <th className="px-3 py-2">Masuk</th>}
                  <th className="px-3 py-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {items.map((item) => {
                  const stageMeta =
                    WORKFLOW_STAGE_META[item.workflowStage] || WORKFLOW_STAGE_META.pending_verification;
                  const unread = item.unreadCount || 0;
                  const isSelected = selectedId === item.complaintId;
                  return (
                    <tr
                      key={item.complaintId}
                      aria-selected={isSelected || undefined}
                      onClick={() => onSelectRow?.(item.complaintId)}
                      className={`transition-colors ${onSelectRow ? 'cursor-pointer ' : ''}${
                        isSelected
                          ? 'bg-[var(--primary-subtle)]'
                          : 'hover:bg-[var(--surface-hover)]'
                      }`}
                    >
                      <td className="max-w-[260px] px-3 py-2 align-middle">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-data text-xs font-semibold text-[var(--primary)]">
                            {item.officialNumber || item.complaintId.slice(0, 8)}
                          </span>
                          {item.isPublic === false && (
                            <span
                              title="Laporan Rahasia"
                              className="inline-flex items-center gap-0.5 rounded border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-1 py-0 text-[10.5px] font-medium text-[var(--ink-secondary)]"
                            >
                              <ShieldAlert className="h-3 w-3" /> Rahasia
                            </span>
                          )}
                          {item.isViral && (
                            <span
                              title="Dukungan publik tinggi"
                              className="inline-flex items-center gap-0.5 rounded border border-[var(--warning-border)] bg-[var(--warning-subtle)] px-1 py-0 text-[10.5px] font-medium text-[var(--warning)]"
                            >
                              <Flame className="h-3 w-3" /> Viral
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 truncate text-xs font-medium text-[var(--ink)]">
                          {item.effectiveTitle || item.title || item.effectiveDescription || item.description}
                        </div>
                      </td>

                      {visibleCols.category && (
                        <td className="px-3 py-2 align-middle text-xs">
                          {item.category ? (
                            <span className="font-medium text-[var(--ink)]">{item.category}</span>
                          ) : (
                            <span className="text-[var(--warning)]">
                              {item.suggestedCategory ? `Saran: ${item.suggestedCategory}` : 'Belum ditetapkan'}
                            </span>
                          )}
                        </td>
                      )}

                      {visibleCols.location && (
                        <td className="px-3 py-2 align-middle text-xs text-[var(--ink-secondary)]">
                          <div className="truncate font-medium text-[var(--ink)]">
                            {item.effectiveDistrict || item.district || '-'}
                          </div>
                          {(item.effectiveCity || item.city) && (
                            <div className="truncate text-[11px] text-[var(--ink-muted)]">
                              {item.effectiveCity || item.city}
                            </div>
                          )}
                        </td>
                      )}

                      <td className="px-3 py-2 align-middle">
                        <span
                          className={`inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] font-medium ${stageMeta.badgeClass}`}
                        >
                          {stageMeta.label}
                        </span>
                      </td>

                      {visibleCols.requiredAction && (
                        <td className="px-3 py-2 align-middle text-xs font-medium text-[var(--ink)]">
                          {item.requiredAction || 'Tinjau'}
                        </td>
                      )}

                      {visibleCols.agency && (
                        <td className="max-w-[175px] px-3 py-2 align-middle text-xs text-[var(--ink-secondary)]">
                          <span className="line-clamp-2">
                            {item.agency ||
                              (item.suggestedAgency ? `Saran: ${item.suggestedAgency}` : 'Belum didisposisi')}
                          </span>
                        </td>
                      )}

                      <td className="px-3 py-2 align-middle">
                        <SLAIndicator
                          dueAt={item.slaDueAt}
                          workflowStage={item.workflowStage}
                          backendStatus={item.slaStatus}
                          compact
                        />
                      </td>

                      {visibleCols.urgency && (
                        <td className="px-3 py-2 align-middle">
                          <span
                            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium ${
                              item.urgencyLevel === 'critical'
                                ? 'border-[var(--danger-border)] bg-[var(--danger-subtle)] text-[var(--danger)]'
                                : item.urgencyLevel === 'high'
                                  ? 'border-[var(--warning-border)] bg-[var(--warning-subtle)] text-[var(--warning)]'
                                  : 'border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]'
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
                        <td className="px-3 py-2 align-middle text-xs">
                          {unread > 0 ? (
                            <span className="font-data inline-flex items-center gap-1 rounded bg-[var(--primary)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--primary-foreground)]">
                              <MessageSquare className="h-3 w-3" aria-hidden="true" />
                              {unread}
                            </span>
                          ) : (
                            <span className="text-[var(--ink-muted)]">-</span>
                          )}
                        </td>
                      )}

                      {visibleCols.submittedAt && (
                        <td className="font-data whitespace-nowrap px-3 py-2 align-middle text-[11px] text-[var(--ink-secondary)]">
                          {new Date(item.createdAt).toLocaleDateString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </td>
                      )}

                      <td className="px-3 py-2 text-right align-middle">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onReview(item.complaintId);
                          }}
                          className="inline-flex h-7 items-center gap-1 rounded bg-[var(--primary)] px-2.5 text-xs font-medium text-[var(--primary-foreground)] transition-colors hover:bg-[var(--primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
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

          {/* Compact Pagination Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2 text-xs text-[var(--ink-secondary)]">
            <div className="font-data">
              Halaman <strong className="text-[var(--ink)]">{pagination.page}</strong> dari{' '}
              <strong className="text-[var(--ink)]">{pagination.totalPages}</strong>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => onPageChange(pagination.page - 1)}
                className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] disabled:opacity-45"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Sebelumnya
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => onPageChange(pagination.page + 1)}
                className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] disabled:opacity-45"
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
