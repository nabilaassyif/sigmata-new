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
        className="flex flex-col items-center justify-center gap-2 rounded-md border border-[var(--danger-border)] bg-[var(--danger-subtle)] p-5 text-center text-xs text-[var(--danger)]"
      >
        <p className="font-semibold">{error}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex h-7 items-center gap-1.5 rounded border border-[var(--danger-border)] bg-[var(--surface)] px-2.5 font-medium text-[var(--danger)] hover:bg-[var(--surface-hover)]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Muat Ulang
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)]">
      {/* Column Visibility Bar */}
      <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
        <span className="font-data">
          Menampilkan <strong className="text-[var(--ink)]">{rows.length}</strong> dari{' '}
          <strong className="text-[var(--ink)]">{totalCount}</strong> entri
        </span>

        <div className="relative">
          <button
            type="button"
            onClick={() => setColMenuOpen((p) => !p)}
            aria-expanded={colMenuOpen}
            className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--primary)]"
          >
            <Columns3 className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
            Kolom
          </button>
          {colMenuOpen && (
            <div className="absolute right-0 z-20 mt-1 w-52 rounded-md border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-md">
              <div className="mb-1 px-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Tampilkan Kolom
              </div>
              {columns.map((c) => (
                <label
                  key={c.key}
                  className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs text-[var(--ink)] hover:bg-[var(--surface-hover)]"
                >
                  <input
                    type="checkbox"
                    checked={!hiddenCols[c.key]}
                    onChange={(e) =>
                      setHiddenCols((prev) => ({ ...prev, [c.key]: !e.target.checked }))
                    }
                    className="rounded border-[var(--border-strong)] text-[var(--primary)]"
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
        <table className="min-w-full divide-y divide-[var(--border)] text-left text-[13px]">
          <thead className="bg-[var(--surface-subtle)] text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
            <tr className="h-9">
              {visibleColumns.map((col) => {
                const isSorted = col.sortKey && sortBy === col.sortKey;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    className={`whitespace-nowrap px-3 py-2 ${col.align === 'right' ? 'text-right' : ''}`}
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
                        className="inline-flex items-center gap-1 font-semibold uppercase hover:text-[var(--ink)]"
                      >
                        <span>{col.header}</span>
                        {isSorted &&
                          (sortDir === 'asc' ? (
                            <ArrowUp className="h-3 w-3 text-[var(--primary)]" />
                          ) : (
                            <ArrowDown className="h-3 w-3 text-[var(--primary)]" />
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

          <tbody className="divide-y divide-[var(--border)] bg-[var(--surface)]">
            {loading ? (
              Array.from({ length: 6 }).map((_, idx) => (
                <tr key={`skeleton-${idx}`} className="h-10">
                  {visibleColumns.map((col) => (
                    <td key={col.key} className="px-3 py-2">
                      <div className="h-3 w-full animate-pulse-subtle rounded bg-[var(--surface-hover)]" />
                    </td>
                  ))}
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td
                  colSpan={visibleColumns.length}
                  className="px-4 py-8 text-center text-xs text-[var(--ink-muted)]"
                >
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
                      ? 'cursor-pointer transition-colors hover:bg-[var(--surface-hover)]'
                      : 'transition-colors hover:bg-[var(--surface-subtle)]'
                  }
                >
                  {visibleColumns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-3 py-2 align-middle text-xs ${col.align === 'right' ? 'text-right' : ''}`}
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
        <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
          <span className="font-data">
            Halaman <strong className="text-[var(--ink)]">{page}</strong> dari{' '}
            <strong className="text-[var(--ink)]">{totalPages}</strong>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Sebelumnya
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
            >
              Berikutnya <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
