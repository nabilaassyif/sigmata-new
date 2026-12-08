import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { Eye, X } from 'lucide-react';
import { MOTION_EASE } from '../../lib/motion';
import {
  lifecycleApi,
  WORKFLOW_STAGE_META,
  type ComplaintQueryParams,
  type OperatorQuickFilter,
} from '../../api/lifecycle';
import { operatorApi } from '../../api/operator';
import { operatorKeys } from '../../lib/queryKeys';
import { SLAIndicator } from '../../components/shared/SLAIndicator';
import { ComplaintFilters } from '../../components/operator/ComplaintFilters';
import { ComplaintTable } from '../../components/operator/ComplaintTable';

interface OperatorComplaintsPageProps {
  municipalities: Array<{ code: string; name: string }>;
  onOpenComplaint: (complaintId: string) => void;
}

export function OperatorComplaintsPage({
  municipalities,
  onOpenComplaint,
}: OperatorComplaintsPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQ = searchParams.get('q') || '';
  const [searchInput, setSearchInput] = useState(urlQ);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSearchInput(urlQ);
  }, [urlQ]);

  // Debounced URL query sync for search box (300ms)
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === urlQ) return;
    const timer = setTimeout(() => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (trimmed) next.set('q', trimmed);
          else next.delete('q');
          next.set('page', '1');
          return next;
        },
        { replace: true }
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, urlQ, setSearchParams]);

  const queryParams: ComplaintQueryParams = useMemo(() => {
    const pageRaw = Number(searchParams.get('page') || '1');
    return {
      quickFilter: (searchParams.get('quickFilter') as OperatorQuickFilter) || 'all',
      stage: searchParams.get('stage') || 'all',
      assignedTo: searchParams.get('assignedTo') === 'me' ? 'me' : 'all',
      q: searchParams.get('q') || '',
      category: searchParams.get('category') || 'all',
      municipality: searchParams.get('municipality') || 'all',
      district: searchParams.get('district') || '',
      agency: searchParams.get('agency') || 'all',
      aiStatus: (searchParams.get('aiStatus') as ComplaintQueryParams['aiStatus']) || 'all',
      dateFrom: searchParams.get('dateFrom') || '',
      dateTo: searchParams.get('dateTo') || '',
      slaStatus: (searchParams.get('slaStatus') as ComplaintQueryParams['slaStatus']) || 'all',
      urgency: (searchParams.get('urgency') as ComplaintQueryParams['urgency']) || 'all',
      visibility: (searchParams.get('visibility') as ComplaintQueryParams['visibility']) || 'all',
      unreadOnly: searchParams.get('unreadOnly') === 'true',
      pendingAction: searchParams.get('pendingAction') || 'all',
      sortBy: (searchParams.get('sortBy') as ComplaintQueryParams['sortBy']) || 'default',
      page: Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1,
      pageSize: 20,
    };
  }, [searchParams]);

  const updateParams = (patch: Partial<ComplaintQueryParams>) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined || v === '' || v === 'all' || v === false || v === 'default') {
          next.delete(k);
        } else {
          next.set(k, String(v));
        }
      }
      return next;
    });
  };

  const resetAll = () => {
    setSearchInput('');
    setSearchParams(new URLSearchParams());
  };

  const { data: dashboardData } = useQuery({
    queryKey: operatorKeys.dashboard(),
    queryFn: ({ signal }) => operatorApi.getDashboard(signal),
  });

  const { data: catalog = { categories: [], agencies: [] } } = useQuery({
    queryKey: operatorKeys.catalog(),
    queryFn: () => lifecycleApi.getRoutingCatalog(),
    staleTime: 5 * 60_000,
  });

  const {
    data: complaintsRes,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery({
    queryKey: operatorKeys.complaints(queryParams),
    queryFn: ({ signal }) => operatorApi.getComplaints(queryParams, signal),
    placeholderData: (prev) => prev,
  });

  const items = complaintsRes?.complaints || [];
  const pagination = complaintsRes?.pagination || {
    page: queryParams.page || 1,
    pageSize: 20,
    total: items.length,
    totalPages: 1,
  };

  const selectedItem = useMemo(
    () => items.find((it) => it.complaintId === selectedId) || null,
    [items, selectedId]
  );

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = ev.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }

      if (ev.key === '/') {
        ev.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (ev.key === 'Escape' && selectedId) {
        ev.preventDefault();
        setSelectedId(null);
        return;
      }

      if ((ev.key === 'j' || ev.key === 'ArrowDown') && items.length > 0) {
        ev.preventDefault();
        const curIdx = selectedId ? items.findIndex((x) => x.complaintId === selectedId) : -1;
        const nextIdx = curIdx < 0 ? 0 : Math.min(items.length - 1, curIdx + 1);
        setSelectedId(items[nextIdx].complaintId);
        return;
      }

      if ((ev.key === 'k' || ev.key === 'ArrowUp') && items.length > 0) {
        ev.preventDefault();
        const curIdx = selectedId ? items.findIndex((x) => x.complaintId === selectedId) : 0;
        const prevIdx = Math.max(0, curIdx - 1);
        setSelectedId(items[prevIdx].complaintId);
        return;
      }

      if (ev.key === 'Enter' && selectedItem) {
        ev.preventDefault();
        onOpenComplaint(selectedItem.complaintId);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [items, selectedId, selectedItem, onOpenComplaint]);

  return (
    <div className="space-y-3">
      <ComplaintFilters
        params={queryParams}
        searchInput={searchInput}
        onSearchInputChange={setSearchInput}
        onUpdateParams={updateParams}
        onResetAll={resetAll}
        counters={dashboardData?.counters}
        catalog={catalog}
        municipalities={municipalities}
        searchInputRef={searchInputRef}
      />

      <div className="hidden items-center justify-end gap-3 text-[11px] text-[var(--ink-muted)] xl:flex">
        <span>
          <kbd className="font-data rounded border border-[var(--border)] bg-[var(--surface)] px-1 py-0">/</kbd> Cari
        </span>
        <span>
          <kbd className="font-data rounded border border-[var(--border)] bg-[var(--surface)] px-1 py-0">j</kbd>{' '}
          <kbd className="font-data rounded border border-[var(--border)] bg-[var(--surface)] px-1 py-0">k</kbd> Pilih baris
        </span>
        <span>
          <kbd className="font-data rounded border border-[var(--border)] bg-[var(--surface)] px-1 py-0">Enter</kbd> Tinjau
        </span>
      </div>

      <div
        className={
          selectedItem
            ? 'grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_340px]'
            : ''
        }
      >
        <div className="min-w-0">
          <ComplaintTable
            items={items}
            pagination={pagination}
            loading={isLoading}
            fetching={isFetching}
            error={error instanceof Error ? error.message : error ? 'Gagal memuat daftar laporan.' : ''}
            onRetry={() => void refetch()}
            onPageChange={(page) => updateParams({ page })}
            onReview={(cid) => onOpenComplaint(cid)}
            onResetFilters={resetAll}
            selectedId={selectedId}
            onSelectRow={(cid) => setSelectedId((prev) => (prev === cid ? null : cid))}
          />
        </div>

        <AnimatePresence>
          {selectedItem && (
            <motion.aside
              key={selectedItem.complaintId}
              initial={{ opacity: 0, x: 14 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 14 }}
              transition={{ duration: 0.18, ease: MOTION_EASE.standard }}
              aria-label="Inspektur cepat pengaduan terpilih"
              className="sticky top-[60px] space-y-3 rounded-md border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs"
            >
            <div className="flex items-start justify-between gap-2 border-b border-[var(--border)] pb-2.5">
              <div className="min-w-0">
                <div className="font-data text-xs font-semibold text-[var(--primary)]">
                  {selectedItem.officialNumber || selectedItem.complaintId.slice(0, 8)}
                </div>
                <div className="mt-1">
                  <span
                    className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium ${
                      (
                        WORKFLOW_STAGE_META[selectedItem.workflowStage] ||
                        WORKFLOW_STAGE_META.pending_verification
                      ).badgeClass
                    }`}
                  >
                    {(
                      WORKFLOW_STAGE_META[selectedItem.workflowStage] ||
                      WORKFLOW_STAGE_META.pending_verification
                    ).label}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Tutup pratinjau cepat"
                className="rounded p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div>
              <h2 className="text-[13px] font-semibold text-[var(--ink)]">
                {selectedItem.effectiveTitle || selectedItem.title || 'Laporan Pengaduan'}
              </h2>
              <p className="mt-1 line-clamp-4 text-xs leading-relaxed text-[var(--ink-secondary)]">
                {selectedItem.effectiveDescription || selectedItem.description}
              </p>
            </div>

            <div className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5">
              <div className="mb-1 text-[11px] font-medium text-[var(--ink-muted)]">Status SLA</div>
              <SLAIndicator
                dueAt={selectedItem.slaDueAt}
                workflowStage={selectedItem.workflowStage}
                backendStatus={selectedItem.slaStatus}
              />
            </div>

            <dl className="space-y-1.5 border-t border-[var(--border)] pt-2.5 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--ink-muted)]">Lokasi</dt>
                <dd className="text-right font-medium text-[var(--ink)]">
                  {selectedItem.effectiveDistrict || selectedItem.district || '-'}
                  {selectedItem.effectiveCity || selectedItem.city
                    ? `, ${selectedItem.effectiveCity || selectedItem.city}`
                    : ''}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--ink-muted)]">Kategori</dt>
                <dd className="text-right font-medium text-[var(--ink)]">
                  {selectedItem.category ||
                    (selectedItem.suggestedCategory
                      ? `Saran: ${selectedItem.suggestedCategory}`
                      : 'Belum ditetapkan')}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--ink-muted)]">OPD Tujuan</dt>
                <dd className="text-right font-medium text-[var(--ink)]">
                  {selectedItem.agency ||
                    (selectedItem.suggestedAgency
                      ? `Saran: ${selectedItem.suggestedAgency}`
                      : 'Belum didisposisi')}
                </dd>
              </div>
              {selectedItem.score != null && (
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--ink-muted)]">Skor Relatif Model</dt>
                  <dd className="font-data text-right font-medium text-[var(--primary)]">
                    {(selectedItem.score * 100).toFixed(1)}%
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--ink-muted)]">Skor Prioritas</dt>
                <dd className="font-data text-right font-medium text-[var(--ink)]">
                  {selectedItem.priorityScore.toFixed(1)}
                </dd>
              </div>
            </dl>

            <button
              type="button"
              onClick={() => onOpenComplaint(selectedItem.complaintId)}
              className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded bg-[var(--primary)] px-3 text-xs font-medium text-[var(--primary-foreground)] transition-colors hover:bg-[var(--primary-hover)]"
            >
              <Eye className="h-3.5 w-3.5" />
              Buka Tinjauan Lengkap
            </button>
          </motion.aside>
        )}
        </AnimatePresence>
      </div>
    </div>
  );
}
