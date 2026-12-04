import type { ReactNode } from 'react';
import { useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns3, RefreshCw } from 'lucide-react';

export interface AdminColumnDef<T> {
  key: string;
  header: string;
  sortKey?: string;
  defaultHidden?: boolean;
  align?: 'left' | 'right';
  render: (row: T) => ReactNode;
}

interface AdminDataTableProps<T> {
  rows: T[];
  columns: AdminColumnDef<T>[];
  getRowId: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyMessage?: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  onSortChange?: (sortBy: string, sortDir: 'asc' | 'desc') => void;
  page?: number;
  pageSize?: number;
  total?: number;
  onPageChange?: (page: number) => void;
  onRowClick?: (row: T) => void;
}

export function AdminDataTable<T>({
  rows,
  columns,
  getRowId,
  loading = false,
  error = null,
  onRetry,
  emptyMessage = 'Tidak ada data yang sesuai dengan filter saat ini.',
  sortBy,
  sortDir = 'asc',
  onSortChange,
  page = 1,
  pageSize = 25,
  total,
  onPageChange,
  onRowClick,
}: AdminDataTableProps<T>) {
  const [hiddenCols, setHiddenCols] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const c of columns) {
      if (c.defaultHidden) init[c.key] = true;
    }
    return init;
  });
  const [colMenuOpen, setColMenuOpen] = useState(false);

  const visibleColumns = columns.filter((c) => !hiddenCols[c.key]);
  const totalCount = total ?? rows.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  if (error) {
    return (
      <div
        role="alert"
        className="flex flex-col items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-6 text-center text-xs text-rose-800"
      >
        <p className="font-semibold">{error}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 font-semibold text-rose-800 hover:bg-rose-100"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Muat Ulang
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-2xs">
      {/* Column Visibility Bar */}
      <div className="flex items-center justify-between border-b border-neutral-100 bg-neutral-50/70 px-3.5 py-2 text-[11px] text-neutral-600">
        <span>
          Menampilkan <strong>{rows.length}</strong> dari <strong>{totalCount}</strong> entri
        </span>

        <div className="relative">
          <button
            type="button"
            onClick={() => setColMenuOpen((p) => !p)}
            aria-expanded={colMenuOpen}
            className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-neutral-700 hover:border-[#007a7a]"
          >
            <Columns3 className="h-3.5 w-3.5" aria-hidden="true" />
            Kolom
          </button>
          {colMenuOpen && (
            <div className="absolute right-0 z-20 mt-1 w-52 rounded-xl border border-neutral-200 bg-white p-2 shadow-lg">
              <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                Tampilkan Kolom
              </div>
              {columns.map((c) => (
                <label
                  key={c.key}
                  className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs text-neutral-700 hover:bg-neutral-100"
                >
                  <input
                    type="checkbox"
                    checked={!hiddenCols[c.key]}
                    onChange={(e) =>
                      setHiddenCols((prev) => ({ ...prev, [c.key]: !e.target.checked }))
                    }
                    className="rounded border-neutral-300 text-[#007a7a] focus:ring-[#007a7a]"
                  />
                  <span className="truncate">{c.header}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-neutral-200 text-left text-xs">
          <thead className="bg-neutral-50 text-[11px] font-bold uppercase tracking-wide text-neutral-500">
            <tr>
              {visibleColumns.map((col) => {
                const isSorted = col.sortKey && sortBy === col.sortKey;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    className={`whitespace-nowrap px-3.5 py-2.5 ${col.align === 'right' ? 'text-right' : ''}`}
                  >
                    {col.sortKey && onSortChange ? (
                      <button
                        type="button"
                        onClick={() =>
                          onSortChange(
                            col.sortKey!,
                            isSorted && sortDir === 'asc' ? 'desc' : 'asc'
                          )
                        }
                        className="inline-flex items-center gap-1 font-bold uppercase hover:text-neutral-900"
                      >
                        <span>{col.header}</span>
                        {isSorted &&
                          (sortDir === 'asc' ? (
                            <ArrowUp className="h-3 w-3 text-[#007a7a]" />
                          ) : (
                            <ArrowDown className="h-3 w-3 text-[#007a7a]" />
                          ))}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-neutral-100 bg-white">
            {loading ? (
              Array.from({ length: 6 }).map((_, idx) => (
                <tr key={`skeleton-${idx}`}>
                  {visibleColumns.map((col) => (
                    <td key={col.key} className="px-3.5 py-3">
                      <div className="h-3.5 w-full animate-pulse rounded bg-neutral-200" />
                    </td>
                  ))}
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={visibleColumns.length} className="px-4 py-10 text-center text-xs text-neutral-500">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={getRowId(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={
                    onRowClick
                      ? 'cursor-pointer transition hover:bg-[#f4f8f8]'
                      : 'transition hover:bg-neutral-50/70'
                  }
                >
                  {visibleColumns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-3.5 py-2.5 align-top ${col.align === 'right' ? 'text-right' : ''}`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      {onPageChange && totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-neutral-100 bg-neutral-50/60 px-3.5 py-2 text-xs text-neutral-600">
          <span>
            Halaman <strong>{page}</strong> dari <strong>{totalPages}</strong>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-semibold disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Sebelumnya
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-semibold disabled:opacity-40"
            >
              Berikutnya <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
