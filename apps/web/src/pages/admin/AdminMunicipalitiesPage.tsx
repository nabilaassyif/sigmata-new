import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Landmark, Plus } from 'lucide-react';
import { adminPortalApi, type AdminMunicipalityItem } from '../../api/adminPortal';
import { adminKeys } from '../../lib/queryKeys';
import { AdminDataTable, type AdminColumnDef } from '../../components/admin/AdminDataTable';
import { AdminTableFilters } from '../../components/admin/AdminTableFilters';
import { AdministrativeConfirmationDialog } from '../../components/admin/AdministrativeConfirmationDialog';
import { DependencyImpactPanel } from '../../components/admin/DependencyImpactPanel';
import { ResourceDetailSheet } from '../../components/admin/ResourceDetailSheet';
import { ResourceStatusBadge } from '../../components/admin/ResourceStatusBadge';
import { formatAdminActionLabel } from '../../components/admin/AdministrativeActivityFeed';

export function AdminMunicipalitiesPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminMunicipalityItem | null>(null);
  const [confirmDeact, setConfirmDeact] = useState<AdminMunicipalityItem | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [province, setProvince] = useState('');
  const [description, setDescription] = useState('');
  const [timezone, setTimezone] = useState('Asia/Jakarta');
  const [defaultCalId, setDefaultCalId] = useState('');
  const [boundaryRef, setBoundaryRef] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [isActive, setIsActive] = useState(true);

  const listQuery = useQuery({
    queryKey: adminKeys.municipalities(search, statusFilter),
    queryFn: ({ signal }) => adminPortalApi.listMunicipalities(search, statusFilter, signal),
  });

  const detailQuery = useQuery({
    queryKey: adminKeys.municipalityDetail(selectedCode || ''),
    queryFn: ({ signal }) => adminPortalApi.getMunicipalityDetail(selectedCode || '', signal),
    enabled: Boolean(selectedCode),
  });

  const calendarsQuery = useQuery({
    queryKey: adminKeys.calendars(),
    queryFn: ({ signal }) => adminPortalApi.listCalendars(signal),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'municipalities'] });
    if (selectedCode) void queryClient.invalidateQueries({ queryKey: adminKeys.municipalityDetail(selectedCode) });
    void queryClient.invalidateQueries({ queryKey: adminKeys.dashboard() });
  };

  const saveMut = useMutation({
    mutationFn: async (): Promise<unknown> =>
      editing
        ? adminPortalApi.updateMunicipality(editing.code, {
            name,
            province,
            description,
            timezone,
            defaultCalendarId: defaultCalId || null,
            boundaryReference: boundaryRef || null,
            contactEmail: contactEmail || null,
            contactPhone: contactPhone || null,
            isActive,
          })
        : adminPortalApi.createMunicipality({
            code,
            name,
            province,
            description,
            timezone,
            defaultCalendarId: defaultCalId || null,
            boundaryReference: boundaryRef || null,
            contactEmail: contactEmail || null,
            contactPhone: contactPhone || null,
            isActive,
          }),
    onSuccess: () => {
      setFormOpen(false);
      setToast({ kind: 'ok', text: editing ? 'Data pemerintah daerah diperbarui.' : 'Pemerintah daerah baru ditambahkan.' });
      refresh();
    },
    onError: (err) => setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal menyimpan pemda' }),
  });

  const deactMut = useMutation({
    mutationFn: ({ targetCode, reason }: { targetCode: string; reason: string }) =>
      adminPortalApi.deactivateMunicipality(targetCode, reason),
    onSuccess: () => {
      setConfirmDeact(null);
      setToast({ kind: 'ok', text: 'Pemerintah daerah dinonaktifkan tanpa menghapus data historis.' });
      refresh();
    },
    onError: (err) => setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Penonaktifan ditolak' }),
  });

  const openModal = (item: AdminMunicipalityItem | null) => {
    setEditing(item);
    setCode(item?.code || '');
    setName(item?.name || '');
    setProvince(item?.province || '');
    setDescription(item?.description || '');
    setTimezone(item?.timezone || 'Asia/Jakarta');
    setDefaultCalId(item?.defaultCalendarId || '');
    setBoundaryRef(item?.boundaryReference || '');
    setContactEmail(item?.contactEmail || '');
    setContactPhone(item?.contactPhone || '');
    setIsActive(item?.isActive ?? true);
    setFormOpen(true);
  };

  const columns: AdminColumnDef<AdminMunicipalityItem>[] = [
    {
      key: 'code',
      header: 'Kode & Nama Pemda',
      render: (m) => (
        <div>
          <div className="font-bold text-neutral-900">{m.name}</div>
          <div className="font-mono text-[11px] text-neutral-500">Kode Kemendagri: {m.code}</div>
        </div>
      ),
    },
    { key: 'province', header: 'Provinsi', render: (m) => m.province || '-' },
    {
      key: 'status',
      header: 'Status',
      render: (m) => <ResourceStatusBadge status={m.isActive ? 'active' : 'inactive'} />,
    },
    { key: 'opds', header: 'OPD', render: (m) => <span className="font-semibold">{m.registeredOpds}</span> },
    { key: 'staff', header: 'Staf', render: (m) => <span className="font-semibold">{m.assignedStaff}</span> },
    {
      key: 'sla',
      header: 'Kebijakan SLA Aktif',
      render: (m) =>
        m.activeSlaPolicy ? (
          <span className="font-mono text-[11px] font-semibold text-[var(--primary)]">{m.activeSlaPolicy}</span>
        ) : (
          <ResourceStatusBadge status="partial" label="Belum Ada" />
        ),
    },
    {
      key: 'completeness',
      header: 'Kelengkapan',
      render: (m) => <ResourceStatusBadge status={m.configComplete ? 'active' : 'partial'} label={m.configComplete ? 'Lengkap' : 'Perlu Lengkapi'} />,
    },
    {
      key: 'updatedAt',
      header: 'Diperbarui',
      defaultHidden: true,
      render: (m) => new Date(m.updatedAt).toLocaleDateString('id-ID'),
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (m) => (
        <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => openModal(m)}
            className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-semibold hover:border-[var(--primary)]"
          >
            Ubah
          </button>
          <button
            type="button"
            onClick={() => setSelectedCode(m.code)}
            className="rounded-lg bg-[var(--primary-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--primary)]"
          >
            Detail
          </button>
        </div>
      ),
    },
  ];

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    saveMut.mutate();
  };

  return (
    <div className="space-y-4">
      {toast && (
        <div role={toast.kind === 'err' ? 'alert' : 'status'} className={`rounded-md border px-4 py-2.5 text-xs font-medium ${toast.kind === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`}>
          {toast.text}
        </div>
      )}

      <AdminTableFilters
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari kode pemda, nama kota/kabupaten, atau provinsi..."
        actions={
          <button
            type="button"
            onClick={() => openModal(null)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Tambah Pemda
          </button>
        }
      >
        <select
          aria-label="Filter status pemda"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="">Semua Status</option>
          <option value="active">Aktif</option>
          <option value="inactive">Nonaktif</option>
        </select>
      </AdminTableFilters>

      <AdminDataTable
        rows={listQuery.data?.items || []}
        columns={columns}
        getRowId={(m) => m.code}
        loading={listQuery.isLoading}
        error={listQuery.isError ? 'Gagal memuat daftar pemerintah daerah' : null}
        onRetry={() => void listQuery.refetch()}
        onRowClick={(m) => setSelectedCode(m.code)}
      />

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Formulir Pemerintah Daerah">
          <form onSubmit={handleSubmit} className="w-full max-w-lg rounded-lg border border-neutral-200 bg-white p-5 shadow-xl">
            <div className="flex items-center gap-2 border-b border-neutral-100 pb-3">
              <Landmark className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
              <h2 className="text-sm font-bold text-neutral-900">
                {editing ? `Ubah Pemerintah Daerah (${editing.code})` : 'Tambah Pemerintah Daerah'}
              </h2>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-neutral-700">
                Kode Resmi Wilayah *
                <input required disabled={Boolean(editing)} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Contoh: 36.71" className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs disabled:bg-neutral-100" />
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                Nama Pemerintah Daerah *
                <input required value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs" />
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                Provinsi *
                <input required value={province} onChange={(e) => setProvince(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs" />
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                Zona Waktu (IANA) *
                <select value={timezone} onChange={(e) => setTimezone(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs">
                  <option value="Asia/Jakarta">Asia/Jakarta (WIB)</option>
                  <option value="Asia/Makassar">Asia/Makassar (WITA)</option>
                  <option value="Asia/Jayapura">Asia/Jayapura (WIT)</option>
                </select>
              </label>
              <label className="block text-xs font-semibold text-neutral-700 sm:col-span-2">
                Kalender Kerja Default
                <select value={defaultCalId} onChange={(e) => setDefaultCalId(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs">
                  <option value="">-- Belum ditautkan --</option>
                  {(calendarsQuery.data?.items || []).map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                Email Resmi Pemda
                <input type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs" />
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                Telepon Resmi
                <input value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs" />
              </label>
              <label className="block text-xs font-semibold text-neutral-700 sm:col-span-2">
                Referensi Batas Wilayah (Opsional)
                <input value={boundaryRef} onChange={(e) => setBoundaryRef(e.target.value)} placeholder="Referensi dokumen/kode geospasial resmi" className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs" />
              </label>
              <label className="block text-xs font-semibold text-neutral-700 sm:col-span-2">
                Deskripsi Administratif
                <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs" />
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setFormOpen(false)} className="rounded-lg border border-neutral-300 px-3.5 py-2 text-xs font-semibold text-neutral-700">
                Batal
              </button>
              <button type="submit" disabled={saveMut.isPending} className="rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]">
                {saveMut.isPending ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ResourceDetailSheet
        open={Boolean(selectedCode)}
        title={detailQuery.data?.municipality.name || `Pemda ${selectedCode}`}
        subtitle={detailQuery.data ? `Kode ${detailQuery.data.municipality.code} · ${detailQuery.data.municipality.timezone}` : undefined}
        onClose={() => setSelectedCode(null)}
        footer={
          detailQuery.data?.municipality.isActive && (
            <button
              type="button"
              onClick={() => setConfirmDeact(detailQuery.data.municipality)}
              className="rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
            >
              Nonaktifkan Pemda
            </button>
          )
        }
      >
        {detailQuery.isLoading && <div className="h-48 animate-pulse-subtle rounded-md bg-neutral-200" />}
        {detailQuery.data && (
          <div className="space-y-4">
            <DependencyImpactPanel
              title="Pemeriksaan Dependensi Penonaktifan"
              safeToDeactivate={detailQuery.data.dependencies.safeToDeactivate}
              items={[
                { label: 'Staf Aktif', count: detailQuery.data.dependencies.activeStaffCount },
                { label: 'OPD Aktif', count: detailQuery.data.dependencies.activeOpdCount },
                { label: 'Pengaduan Aktif', count: detailQuery.data.dependencies.activeComplaintCount },
                { label: 'Routing Aktif', count: detailQuery.data.dependencies.activeRoutingMappingCount },
                { label: 'SLA Aktif', count: detailQuery.data.dependencies.activeSlaPolicyCount },
              ]}
            />

            <div className="rounded-md border border-neutral-200 p-4 text-xs">
              <h3 className="font-bold uppercase tracking-wide text-neutral-500">Distribusi Staf per Peran</h3>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {Object.entries(detailQuery.data.staffDistribution).map(([role, count]) => (
                  <div key={role} className="rounded-lg bg-neutral-50 px-2.5 py-2">
                    <div className="text-[10.5px] text-neutral-500">{role}</div>
                    <div className="text-base font-bold text-neutral-900">{count}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-md border border-neutral-200 p-4 text-xs">
              <h3 className="font-bold uppercase tracking-wide text-neutral-500">Kebijakan SLA & Kalender</h3>
              <dl className="mt-2 space-y-1">
                <div className="flex justify-between gap-2"><dt className="text-neutral-500">Kebijakan SLA Aktif</dt><dd className="font-semibold">{detailQuery.data.activeSlaPolicy?.policyCode || 'Belum ada'}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-neutral-500">Kalender Default</dt><dd className="font-semibold">{detailQuery.data.municipality.defaultCalendar || 'Belum ditautkan'}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-neutral-500">Kategori / Routing Aktif</dt><dd className="font-semibold">{detailQuery.data.activeCategoryCount} / {detailQuery.data.activeMappingCount}</dd></div>
              </dl>
            </div>

            <div className="rounded-md border border-neutral-200 p-4 text-xs">
              <h3 className="font-bold uppercase tracking-wide text-neutral-500">OPD Terdaftar ({detailQuery.data.opds.length})</h3>
              <div className="mt-2 max-h-44 space-y-1 overflow-y-auto">
                {detailQuery.data.opds.map((o) => (
                  <div key={o.id} className="flex items-center justify-between rounded border border-neutral-100 px-2.5 py-1.5">
                    <span className="truncate font-medium">{o.label}</span>
                    <ResourceStatusBadge status={o.enabled ? 'active' : 'inactive'} />
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-md border border-neutral-200 p-4 text-xs">
              <h3 className="font-bold uppercase tracking-wide text-neutral-500">Riwayat Audit Pemda</h3>
              <div className="mt-2 space-y-1.5">
                {detailQuery.data.auditHistory.length === 0 ? (
                  <p className="text-neutral-500">Belum ada perubahan tercatat.</p>
                ) : (
                  detailQuery.data.auditHistory.map((h) => (
                    <div key={h.id} className="rounded bg-neutral-50 px-2.5 py-1.5 text-[11px]">
                      <div className="flex justify-between font-semibold"><span>{formatAdminActionLabel(h.action)}</span><span>{new Date(h.createdAt).toLocaleString('id-ID')}</span></div>
                      <div className="text-neutral-500">{h.actorName} {h.reason ? `· ${h.reason}` : ''}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </ResourceDetailSheet>

      <AdministrativeConfirmationDialog
        open={Boolean(confirmDeact)}
        title="Konfirmasi Penonaktifan Pemerintah Daerah"
        description={`Penonaktifan ${confirmDeact?.name} akan ditolak apabila masih terdapat staf aktif, OPD aktif, pengaduan aktif, atau kebijakan SLA aktif.`}
        confirmLabel="Nonaktifkan Pemda"
        tone="danger"
        requireReason
        busy={deactMut.isPending}
        error={deactMut.error instanceof Error ? deactMut.error.message : null}
        onCancel={() => setConfirmDeact(null)}
        onConfirm={(reason) => {
          if (!confirmDeact) return;
          deactMut.mutate({ targetCode: confirmDeact.code, reason });
        }}
      />
    </div>
  );
}
