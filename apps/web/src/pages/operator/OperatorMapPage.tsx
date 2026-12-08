import { lazy, Suspense, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye, Info, MapPinOff, RefreshCw } from 'lucide-react';
import {
  lifecycleApi,
  WORKFLOW_STAGE_META,
  type ComplaintQueryParams,
} from '../../api/lifecycle';
import { operatorApi } from '../../api/operator';
import { operatorKeys } from '../../lib/queryKeys';
import { SLAIndicator } from '../../components/shared/SLAIndicator';

const LazyComplaintMap = lazy(() =>
  import('../../components/operator/ComplaintMap').then((m) => ({ default: m.ComplaintMap }))
);

interface OperatorMapPageProps {
  municipalityCode: string;
  municipalityName: string;
  onOpenComplaint: (complaintId: string) => void;
}

export function OperatorMapPage({
  municipalityCode,
  municipalityName,
  onOpenComplaint,
}: OperatorMapPageProps) {
  const [category, setCategory] = useState('all');
  const [stage, setStage] = useState('all');
  const [slaStatus, setSlaStatus] = useState<ComplaintQueryParams['slaStatus']>('all');
  const [urgency, setUrgency] = useState<ComplaintQueryParams['urgency']>('all');
  const [viewportFilter, setViewportFilter] = useState(false);
  const [bbox, setBbox] = useState('');
  const [showMissingCoordsOnly, setShowMissingCoordsOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { data: catalog = { categories: [], agencies: [] } } = useQuery({
    queryKey: operatorKeys.catalog(),
    queryFn: () => lifecycleApi.getRoutingCatalog(),
    staleTime: 5 * 60_000,
  });

  const queryParams: ComplaintQueryParams = useMemo(
    () => ({
      category,
      stage,
      slaStatus,
      urgency,
      bbox: viewportFilter && bbox ? bbox : undefined,
      page: 1,
      pageSize: 200,
    }),
    [category, stage, slaStatus, urgency, viewportFilter, bbox]
  );

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: operatorKeys.mapComplaints(queryParams),
    queryFn: ({ signal }) => operatorApi.getComplaints(queryParams, signal),
    placeholderData: (prev) => prev,
  });

  const complaints = useMemo(() => data?.complaints || [], [data]);
  const withCoordsCount = useMemo(
    () =>
      complaints.filter(
        (c) =>
          typeof (c.effectiveLatitude ?? c.latitude) === 'number' &&
          typeof (c.effectiveLongitude ?? c.longitude) === 'number'
      ).length,
    [complaints]
  );
  const missingCoordsCount = complaints.length - withCoordsCount;

  const sideList = useMemo(() => {
    if (!showMissingCoordsOnly) return complaints;
    return complaints.filter(
      (c) =>
        typeof (c.effectiveLatitude ?? c.latitude) !== 'number' ||
        typeof (c.effectiveLongitude ?? c.longitude) !== 'number'
    );
  }, [complaints, showMissingCoordsOnly]);

  return (
    <div className="space-y-3.5">
      {/* Top Filters & Limitation Notice */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-md border border-[var(--border)] bg-[var(--surface)] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter kategori peta"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-8 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs font-medium text-[var(--ink)]"
          >
            <option value="all">Semua Kategori</option>
            {catalog.categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter tahap alur peta"
            value={stage}
            onChange={(e) => setStage(e.target.value)}
            className="h-8 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs font-medium text-[var(--ink)]"
          >
            <option value="all">Semua Tahap</option>
            <option value="pending_verification">Menunggu Verifikasi</option>
            <option value="pending_disposition">Menunggu Disposisi</option>
            <option value="pending_opd_acceptance">Menunggu Penerimaan OPD</option>
            <option value="in_progress">Sedang Ditangani</option>
            <option value="pending_resolution_review">Review Penyelesaian</option>
          </select>

          <select
            aria-label="Filter SLA peta"
            value={slaStatus}
            onChange={(e) => setSlaStatus(e.target.value as ComplaintQueryParams['slaStatus'])}
            className="h-8 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs font-medium text-[var(--ink)]"
          >
            <option value="all">Semua Status SLA</option>
            <option value="overdue">Melewati Tenggat</option>
            <option value="critical">Kritis</option>
            <option value="approaching">Mendekati Tenggat</option>
            <option value="within_limit">Dalam Batas Waktu</option>
          </select>

          <select
            aria-label="Filter urgensi peta"
            value={urgency}
            onChange={(e) => setUrgency(e.target.value as ComplaintQueryParams['urgency'])}
            className="h-8 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs font-medium text-[var(--ink)]"
          >
            <option value="all">Semua Urgensi</option>
            <option value="critical">Kritis</option>
            <option value="high">Tinggi</option>
            <option value="normal">Normal</option>
          </select>

          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)]">
            <input
              type="checkbox"
              checked={viewportFilter}
              onChange={(e) => {
                setViewportFilter(e.target.checked);
                if (!e.target.checked) setBbox('');
              }}
            />
            Filter Area Peta (Viewport)
          </label>
        </div>

        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="inline-flex h-8 items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          Segarkan
        </button>
      </div>

      {/* Authoritative boundary disclosure */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--info-border)] bg-[var(--info-subtle)] px-3.5 py-2 text-xs text-[var(--info)]">
        <span className="inline-flex items-center gap-1.5">
          <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Menampilkan <strong className="font-data">{withCoordsCount}</strong> titik lokasi resmi di {municipalityName}. Layer batas wilayah administratif belum dibundel sehingga tidak ditampilkan secara sintetis.
          </span>
        </span>
        {missingCoordsCount > 0 && (
          <button
            type="button"
            onClick={() => setShowMissingCoordsOnly((p) => !p)}
            className={`inline-flex h-6 items-center gap-1 rounded border px-2 text-[11px] font-medium ${
              showMissingCoordsOnly
                ? 'border-[var(--warning)] bg-[var(--warning)] text-white'
                : 'border-[var(--warning-border)] bg-[var(--surface)] text-[var(--warning)]'
            }`}
          >
            <MapPinOff className="h-3 w-3" aria-hidden="true" />
            {missingCoordsCount} Tanpa Koordinat
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-md border border-[var(--danger-border)] bg-[var(--danger-subtle)] p-3 text-xs text-[var(--danger)]">
          Gagal memuat data peta pengaduan.{' '}
          <button type="button" onClick={() => void refetch()} className="font-semibold underline">
            Muat ulang
          </button>
        </div>
      )}

      {/* Split Layout: Interactive Map + Synchronized Operational List */}
      <div className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
        <Suspense
          fallback={
            <div className="flex h-[540px] items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--ink-muted)]">
              Memuat komponen peta operasional...
            </div>
          }
        >
          <LazyComplaintMap
            complaints={complaints}
            municipalityCode={municipalityCode}
            selectedComplaintId={selectedId}
            viewportFilterEnabled={viewportFilter}
            onViewportChange={setBbox}
            onSelectMarker={setSelectedId}
            onOpenComplaint={onOpenComplaint}
          />
        </Suspense>

        <section
          aria-label="Daftar laporan tersinkronisasi dengan peta"
          className="flex h-[540px] flex-col overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)] lg:h-[640px]"
        >
          <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5">
            <h2 className="text-xs font-semibold text-[var(--ink)]">
              {showMissingCoordsOnly
                ? `Laporan Tanpa Koordinat (${sideList.length})`
                : `Daftar Laporan Area (${sideList.length})`}
            </h2>
            {showMissingCoordsOnly && (
              <button
                type="button"
                onClick={() => setShowMissingCoordsOnly(false)}
                className="text-xs font-medium text-[var(--primary)] hover:underline"
              >
                Tampilkan Semua
              </button>
            )}
          </div>

          <div className="flex-1 divide-y divide-[var(--border)] overflow-y-auto">
            {isLoading && sideList.length === 0 ? (
              <div className="space-y-2 p-3">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-14 animate-pulse-subtle rounded bg-[var(--surface-hover)]" />
                ))}
              </div>
            ) : sideList.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--ink-muted)]">
                Tidak ada pengaduan yang sesuai dengan filter atau area peta saat ini.
              </div>
            ) : (
              sideList.map((item) => {
                const stageMeta =
                  WORKFLOW_STAGE_META[item.workflowStage] || WORKFLOW_STAGE_META.pending_verification;
                const hasCoords =
                  typeof (item.effectiveLatitude ?? item.latitude) === 'number' &&
                  typeof (item.effectiveLongitude ?? item.longitude) === 'number';
                const isSelected = selectedId === item.complaintId;

                return (
                  <div
                    key={item.complaintId}
                    onClick={() => setSelectedId(item.complaintId)}
                    className={`cursor-pointer space-y-1.5 px-3.5 py-2.5 transition-colors ${
                      isSelected ? 'bg-[var(--primary-subtle)]' : 'hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-data text-xs font-semibold text-[var(--primary)]">
                        {item.officialNumber || item.complaintId.slice(0, 8)}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${stageMeta.badgeClass}`}
                      >
                        {stageMeta.label}
                      </span>
                    </div>

                    <div className="line-clamp-2 text-[13px] font-medium text-[var(--ink)]">
                      {item.effectiveTitle || item.title || item.effectiveDescription || item.description}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-secondary)]">
                      <span>{item.effectiveDistrict || item.district || 'Lokasi tidak tercatat'}</span>
                      {!hasCoords && (
                        <span className="inline-flex items-center gap-1 rounded border border-[var(--warning-border)] bg-[var(--warning-subtle)] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--warning)]">
                          <MapPinOff className="h-3 w-3" /> Tanpa GPS
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <SLAIndicator
                        dueAt={item.slaDueAt}
                        workflowStage={item.workflowStage}
                        backendStatus={item.slaStatus}
                        compact
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenComplaint(item.complaintId);
                        }}
                        className="inline-flex h-7 items-center gap-1 rounded bg-[var(--primary)] px-2.5 text-xs font-medium text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)]"
                      >
                        <Eye className="h-3 w-3" /> Tinjau
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
