import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import {
  lifecycleApi,
  type ComplaintQueryParams,
  type OperatorQuickFilter,
} from '../../api/lifecycle';
import { operatorApi } from '../../api/operator';
import { operatorKeys } from '../../lib/queryKeys';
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

  return (
    <div className="space-y-4">
      <ComplaintFilters
        params={queryParams}
        searchInput={searchInput}
        onSearchInputChange={setSearchInput}
        onUpdateParams={updateParams}
        onResetAll={resetAll}
        counters={dashboardData?.counters}
        catalog={catalog}
        municipalities={municipalities}
      />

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
      />
    </div>
  );
}
