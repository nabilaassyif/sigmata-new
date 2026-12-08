import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { useSearchParams } from 'react-router';
import {
  adminPortalApi,
  type AdminAuditLogEntry,
  type AdminAuditQueryParams,
} from '../../api/adminPortal';
import { adminKeys } from '../../lib/queryKeys';
import { AdminDataTable, type AdminColumnDef } from '../../components/admin/AdminDataTable';
import { AdminTableFilters } from '../../components/admin/AdminTableFilters';
import { ConfigurationDiffViewer } from '../../components/admin/ConfigurationDiffViewer';
import { ResourceDetailSheet } from '../../components/admin/ResourceDetailSheet';
import { ResourceStatusBadge } from '../../components/admin/ResourceStatusBadge';
import { formatAdminActionLabel } from '../../components/admin/AdministrativeActivityFeed';

export function AdminAuditLogsPage() {
  const [searchParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [resourceType, setResourceType] = useState('');
  const [resultFilter, setResultFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selected, setSelected] = useState<AdminAuditLogEntry | null>(null);

  const resourceIdParam = searchParams.get('resourceId') || '';

  const params: AdminAuditQueryParams = {
    page,
    pageSize: 25,
    q: search,
    resourceType,
    resourceId: resourceIdParam,
    result: resultFilter,
    from: fromDate,
    to: toDate,
  };

  const query = useQuery({
    queryKey: adminKeys.auditLogs(params),
    queryFn: ({ signal }) => adminPortalApi.listAuditLogs(params, signal),
  });

  const columns: AdminColumnDef<AdminAuditLogEntry>[] = [
    {
      key: 'createdAt',
      header: 'Waktu Kejadian',
      render: (e) => (
        <span className="whitespace-nowrap font-mono text-[11px] text-neutral-700">
          {new Date(e.createdAt).toLocaleString('id-ID')}
        </span>
      ),
    },
    {
      key: 'actor',
      header: 'Aktor & Peran',
      render: (e) => (
        <div>
          <div className="font-semibold text-neutral-900">{e.actorName || e.actorSubject}</div>
          <div className="text-[11px] text-neutral-500">{e.actorRole}</div>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Aksi Administratif',
      render: (e) => <span className="font-semibold text-neutral-900">{formatAdminActionLabel(e.action)}</span>,
    },
    {
      key: 'resource',
      header: 'Sumber Daya',
      render: (e) => (
        <div className="font-mono text-[11px]">
          <span className="font-semibold text-[var(--primary)]">{e.resourceType}</span>:{e.resourceId.slice(0, 18)}
        </div>
      ),
    },
    { key: 'municipality', header: 'Pemda', render: (e) => e.municipalityCode || '-' },
    { key: 'result', header: 'Hasil', render: (e) => <ResourceStatusBadge status={e.result} /> },
    {
      key: 'requestId',
      header: 'ID Korelasi',
      defaultHidden: true,
      render: (e) => <span className="font-mono text-[10.5px] text-neutral-500">{e.requestId}</span>,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-md border border-neutral-200 bg-white px-4 py-2.5 text-[11.5px] text-neutral-600">
        <span>
          Rekam audit bersifat <strong>append-only (hanya baca)</strong>. Kredensial dan token sensitif disunting otomatis sebelum penyimpanan.
        </span>
        <span className="inline-flex items-center gap-1 rounded bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold text-neutral-700">
          <Lock className="h-3 w-3" /> Baca Saja
        </span>
      </div>

      <AdminTableFilters
        searchValue={search}
        onSearchChange={(v) => { setSearch(v); setPage(1); }}
        searchPlaceholder="Cari aktor, aksi, alasan, atau ID korelasi..."
      >
        <select aria-label="Filter tipe sumber daya" value={resourceType} onChange={(e) => { setResourceType(e.target.value); setPage(1); }} className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs">
          <option value="">Semua Sumber Daya</option>
          <option value="staff">Staf</option>
          <option value="municipality">Pemda</option>
          <option value="organization">OPD / Organisasi</option>
          <option value="category">Kategori</option>
          <option value="routing_mapping">Routing OPD</option>
          <option value="sla_policy">Kebijakan SLA</option>
          <option value="sla_policy_version">Versi SLA</option>
          <option value="sla_calendar">Kalender Kerja</option>
        </select>
        <select aria-label="Filter hasil" value={resultFilter} onChange={(e) => { setResultFilter(e.target.value); setPage(1); }} className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs">
          <option value="">Semua Hasil</option>
          <option value="success">Berhasil</option>
          <option value="failure">Gagal</option>
          <option value="partial">Parsial</option>
        </select>
        <input type="date" aria-label="Dari tanggal" value={fromDate} onChange={(e) => { setFromDate(e.target.value); setPage(1); }} className="rounded-lg border border-neutral-300 px-2 py-1.5 text-xs" />
        <input type="date" aria-label="Sampai tanggal" value={toDate} onChange={(e) => { setToDate(e.target.value); setPage(1); }} className="rounded-lg border border-neutral-300 px-2 py-1.5 text-xs" />
      </AdminTableFilters>

      <AdminDataTable
        rows={query.data?.items || []}
        columns={columns}
        getRowId={(r) => r.id}
        loading={query.isLoading}
        error={query.isError ? 'Gagal memuat log audit administratif' : null}
        onRetry={() => void query.refetch()}
        page={page}
        pageSize={25}
        total={query.data?.total ?? 0}
        onPageChange={setPage}
        onRowClick={setSelected}
      />

      <ResourceDetailSheet
        open={Boolean(selected)}
        title={selected ? formatAdminActionLabel(selected.action) : 'Detail Audit'}
        subtitle={selected ? `${new Date(selected.createdAt).toLocaleString('id-ID')} · ID ${selected.requestId}` : undefined}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-4 text-xs">
            <div className="grid gap-2 rounded-md border border-neutral-200 bg-neutral-50 p-3.5 sm:grid-cols-2">
              <div><span className="text-neutral-500">Aktor:</span> <strong>{selected.actorName}</strong> ({selected.actorRole})</div>
              <div><span className="text-neutral-500">Hasil:</span> <ResourceStatusBadge status={selected.result} /></div>
              <div><span className="text-neutral-500">Sumber Daya:</span> <span className="font-mono">{selected.resourceType}:{selected.resourceId}</span></div>
              <div><span className="text-neutral-500">Wilayah:</span> {selected.municipalityCode || '-'}</div>
              {selected.reason && (
                <div className="sm:col-span-2"><span className="text-neutral-500">Alasan:</span> {selected.reason}</div>
              )}
            </div>

            <div>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-neutral-500">
                Perbandingan Konfigurasi Sebelum & Sesudah
              </h3>
              <ConfigurationDiffViewer
                previousState={selected.previousState}
                newState={selected.newState}
                changedFields={selected.changedFields}
              />
            </div>
          </div>
        )}
      </ResourceDetailSheet>
    </div>
  );
}
