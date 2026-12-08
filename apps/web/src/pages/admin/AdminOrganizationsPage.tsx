import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Plus } from 'lucide-react';
import { adminPortalApi, type AdminOrganizationItem } from '../../api/adminPortal';
import { adminKeys } from '../../lib/queryKeys';
import { AdminDataTable, type AdminColumnDef } from '../../components/admin/AdminDataTable';
import { AdminTableFilters } from '../../components/admin/AdminTableFilters';
import { AdministrativeConfirmationDialog } from '../../components/admin/AdministrativeConfirmationDialog';
import { DependencyImpactPanel } from '../../components/admin/DependencyImpactPanel';
import { ResourceDetailSheet } from '../../components/admin/ResourceDetailSheet';
import { ResourceStatusBadge } from '../../components/admin/ResourceStatusBadge';

export function AdminOrganizationsPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [munFilter, setMunFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive' | ''>('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminOrganizationItem | null>(null);
  const [confirmDeact, setConfirmDeact] = useState<AdminOrganizationItem | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [code, setCode] = useState('');
  const [label, setLabel] = useState('');
  const [abbr, setAbbr] = useState('');
  const [orgType, setOrgType] = useState('opd');
  const [munCode, setMunCode] = useState('36.71');
  const [desc, setDesc] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cPhone, setCPhone] = useState('');

  // Dept / Staff association forms inside Detail Drawer
  const [deptCode, setDeptCode] = useState('');
  const [deptName, setDeptName] = useState('');
  const [assocSubject, setAssocSubject] = useState('');

  const orgsQuery = useQuery({
    queryKey: adminKeys.organizations({ page, pageSize: 25, q: search, municipality: munFilter, status: statusFilter }),
    queryFn: ({ signal }) =>
      adminPortalApi.listOrganizations({ page, pageSize: 25, q: search, municipality: munFilter, status: statusFilter }, signal),
  });

  const munsQuery = useQuery({
    queryKey: adminKeys.municipalities(),
    queryFn: ({ signal }) => adminPortalApi.listMunicipalities(undefined, 'active', signal),
  });

  const detailQuery = useQuery({
    queryKey: adminKeys.organizationDetail(selectedId || ''),
    queryFn: ({ signal }) => adminPortalApi.getOrganizationDetail(selectedId || '', signal),
    enabled: Boolean(selectedId),
  });

  const staffCandidatesQuery = useQuery({
    queryKey: adminKeys.staff({ page: 1, pageSize: 100 }),
    queryFn: ({ signal }) => adminPortalApi.listStaff({ page: 1, pageSize: 100 }, signal),
    enabled: Boolean(selectedId),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'organizations'] });
    if (selectedId) void queryClient.invalidateQueries({ queryKey: adminKeys.organizationDetail(selectedId) });
    void queryClient.invalidateQueries({ queryKey: adminKeys.dashboard() });
  };

  const saveMut = useMutation({
    mutationFn: () =>
      editing
        ? adminPortalApi.updateOrganization(editing.id, {
            code,
            label,
            abbreviation: abbr,
            orgType,
            municipalityCode: munCode,
            description: desc,
            contactEmail: cEmail || null,
            contactPhone: cPhone || null,
          })
        : adminPortalApi.createOrganization({
            code,
            label,
            abbreviation: abbr,
            orgType,
            municipalityCode: munCode,
            description: desc,
            contactEmail: cEmail || null,
            contactPhone: cPhone || null,
            enabled: true,
          }),
    onSuccess: () => {
      setFormOpen(false);
      setToast({ kind: 'ok', text: editing ? 'Data OPD diperbarui.' : 'OPD baru berhasil ditambahkan.' });
      refresh();
    },
    onError: (err) => setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal menyimpan OPD' }),
  });

  const deactMut = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      adminPortalApi.deactivateOrganization(id, reason),
    onSuccess: () => {
      setConfirmDeact(null);
      setToast({ kind: 'ok', text: 'OPD dinonaktifkan dengan mempertahankan riwayat penugasan.' });
      refresh();
    },
    onError: (err) => setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Penonaktifan OPD ditolak' }),
  });

  const deptMut = useMutation({
    mutationFn: () => adminPortalApi.createDepartment(selectedId!, deptCode, deptName),
    onSuccess: () => {
      setDeptCode('');
      setDeptName('');
      setToast({ kind: 'ok', text: 'Bidang / sub-unit kerja ditambahkan.' });
      refresh();
    },
    onError: (err) => setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal menambah bidang' }),
  });

  const assocMut = useMutation({
    mutationFn: () => adminPortalApi.associateOrganizationStaff(selectedId!, assocSubject),
    onSuccess: () => {
      setAssocSubject('');
      setToast({ kind: 'ok', text: 'Staf berhasil diasosiasikan ke OPD ini.' });
      refresh();
    },
    onError: (err) => setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal mengasosiasikan staf' }),
  });

  const openModal = (item: AdminOrganizationItem | null) => {
    setEditing(item);
    setCode(item?.code || '');
    setLabel(item?.label || '');
    setAbbr(item?.abbreviation || '');
    setOrgType(item?.orgType || 'opd');
    setMunCode(item?.municipalityCode || '36.71');
    setDesc(item?.description || '');
    setCEmail(item?.contactEmail || '');
    setCPhone(item?.contactPhone || '');
    setFormOpen(true);
  };

  const columns: AdminColumnDef<AdminOrganizationItem>[] = [
    {
      key: 'label',
      header: 'Nama & Kode OPD',
      render: (o) => (
        <div>
          <div className="font-bold text-neutral-900">{o.label}</div>
          <div className="text-[11px] text-neutral-500">
            {o.code ? `Kode: ${o.code}` : 'Tanpa kode'} · {o.orgType.toUpperCase()}
            {!o.isModelSupported && (
              <span className="ml-1.5 rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold text-sky-700">
                Baru (Non-Model)
              </span>
            )}
          </div>
        </div>
      ),
    },
    { key: 'municipality', header: 'Pemda', render: (o) => o.municipalityName || o.municipalityCode },
    { key: 'staff', header: 'Staf Terdaftar / OPD Aktif', render: (o) => <span>{o.assignedStaffCount} / <strong className="text-[var(--primary)]">{o.eligibleActiveStaffCount}</strong></span> },
    { key: 'cats', header: 'Kategori Terpetakan', render: (o) => <strong>{o.mappedCategoryCount}</strong> },
    { key: 'status', header: 'Status', render: (o) => <ResourceStatusBadge status={o.enabled ? 'active' : 'inactive'} /> },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (o) => (
        <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => openModal(o)} className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-semibold">Ubah</button>
          <button type="button" onClick={() => setSelectedId(o.id)} className="rounded-lg bg-[var(--primary-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--primary)]">Detail</button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {toast && (
        <div role={toast.kind === 'err' ? 'alert' : 'status'} className={`rounded-md border px-4 py-2.5 text-xs font-medium ${toast.kind === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`}>
          {toast.text}
        </div>
      )}

      <AdminTableFilters
        searchValue={search}
        onSearchChange={(v) => { setSearch(v); setPage(1); }}
        searchPlaceholder="Cari nama, kode, atau singkatan OPD..."
        actions={
          <button type="button" onClick={() => openModal(null)} className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Tambah OPD / Unit
          </button>
        }
      >
        <select aria-label="Filter pemda" value={munFilter} onChange={(e) => { setMunFilter(e.target.value); setPage(1); }} className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs">
          <option value="">Semua Pemda</option>
          {(munsQuery.data?.items || []).map((m) => (
            <option key={m.code} value={m.code}>{m.code} — {m.name}</option>
          ))}
        </select>
        <select aria-label="Filter status" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value as 'active' | 'inactive' | ''); setPage(1); }} className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs">
          <option value="">Semua Status</option>
          <option value="active">Aktif</option>
          <option value="inactive">Nonaktif</option>
        </select>
      </AdminTableFilters>

      <AdminDataTable
        rows={orgsQuery.data?.items || []}
        columns={columns}
        getRowId={(o) => o.id}
        loading={orgsQuery.isLoading}
        error={orgsQuery.isError ? 'Gagal memuat daftar OPD' : null}
        onRetry={() => void orgsQuery.refetch()}
        page={page}
        pageSize={25}
        total={orgsQuery.data?.total ?? 0}
        onPageChange={setPage}
        onRowClick={(o) => setSelectedId(o.id)}
      />

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Formulir OPD">
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); saveMut.mutate(); }} className="w-full max-w-lg rounded-lg border border-neutral-200 bg-white p-5 shadow-xl">
            <div className="flex items-center gap-2 border-b border-neutral-100 pb-3">
              <Building2 className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
              <h2 className="text-sm font-bold text-neutral-900">{editing ? 'Ubah Data OPD' : 'Tambah OPD / Unit Organisasi'}</h2>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-neutral-700 sm:col-span-2">
                Nama Resmi OPD / Instansi *
                <input required value={label} onChange={(e) => setLabel(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs" />
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                Kode Unit (Opsional)
                <input value={code} onChange={(e) => setCode(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs" />
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                Singkatan
                <input value={abbr} onChange={(e) => setAbbr(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs" />
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                Jenis Organisasi
                <select value={orgType} onChange={(e) => setOrgType(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs">
                  <option value="opd">Dinas / Badan (OPD)</option>
                  <option value="kecamatan">Kecamatan</option>
                  <option value="upt">UPT</option>
                  <option value="bumd">BUMD / Mitra Layanan</option>
                </select>
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                Pemerintah Daerah *
                <select value={munCode} onChange={(e) => setMunCode(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs">
                  {(munsQuery.data?.items || []).map((m) => (
                    <option key={m.code} value={m.code}>{m.code} — {m.name}</option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                Email Instansi
                <input type="email" value={cEmail} onChange={(e) => setCEmail(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs" />
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                Telepon Instansi
                <input value={cPhone} onChange={(e) => setCPhone(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs" />
              </label>
              <label className="block text-xs font-semibold text-neutral-700 sm:col-span-2">
                Deskripsi & Yurisdiksi
                <textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs" />
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setFormOpen(false)} className="rounded-lg border border-neutral-300 px-3.5 py-2 text-xs font-semibold">Batal</button>
              <button type="submit" disabled={saveMut.isPending} className="rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white">Simpan</button>
            </div>
          </form>
        </div>
      )}

      <ResourceDetailSheet
        open={Boolean(selectedId)}
        title={detailQuery.data?.organization.label || 'Detail OPD'}
        subtitle={detailQuery.data ? `${detailQuery.data.organization.municipalityName} · ${detailQuery.data.organization.orgType.toUpperCase()}` : undefined}
        onClose={() => setSelectedId(null)}
        footer={
          detailQuery.data?.organization.enabled && (
            <button type="button" onClick={() => setConfirmDeact(detailQuery.data.organization)} className="rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-800">
              Nonaktifkan OPD
            </button>
          )
        }
      >
        {detailQuery.isLoading && <div className="h-48 animate-pulse-subtle rounded-md bg-neutral-200" />}
        {detailQuery.data && (
          <div className="space-y-4 text-xs">
            <DependencyImpactPanel
              title="Dampak Penonaktifan OPD"
              safeToDeactivate={detailQuery.data.dependencies.safeToDeactivate}
              items={[
                { label: 'Staf Aktif', count: detailQuery.data.dependencies.activeStaffCount },
                { label: 'Pengaduan Aktif', count: detailQuery.data.dependencies.activeComplaintAssignments },
                { label: 'Pemetaan Kategori', count: detailQuery.data.dependencies.activeRoutingMappings },
                { label: 'Unit Turunan', count: detailQuery.data.dependencies.childOrganizationCount },
                { label: 'Bidang Aktif', count: detailQuery.data.dependencies.activeDepartmentCount },
              ]}
            />

            {/* Sub-departments */}
            <div className="rounded-md border border-neutral-200 p-4">
              <h3 className="font-bold uppercase tracking-wide text-neutral-500">Bidang / Unit Kerja ({detailQuery.data.departments.length})</h3>
              <div className="mt-2 space-y-1.5">
                {detailQuery.data.departments.map((d) => (
                  <div key={d.id} className="flex items-center justify-between rounded bg-neutral-50 px-2.5 py-1.5">
                    <span><strong>{d.code}</strong> — {d.name}</span>
                    <ResourceStatusBadge status={d.enabled ? 'active' : 'inactive'} />
                  </div>
                ))}
              </div>
              <div className="mt-3 flex gap-2">
                <input value={deptCode} onChange={(e) => setDeptCode(e.target.value)} placeholder="Kode Bidang" className="w-28 rounded-lg border border-neutral-300 px-2.5 py-1 text-xs" />
                <input value={deptName} onChange={(e) => setDeptName(e.target.value)} placeholder="Nama Bidang Baru" className="flex-1 rounded-lg border border-neutral-300 px-2.5 py-1 text-xs" />
                <button type="button" disabled={!deptCode || !deptName || deptMut.isPending} onClick={() => deptMut.mutate()} className="rounded-lg bg-[var(--primary)] px-3 py-1 text-xs font-semibold text-white disabled:opacity-40">
                  Tambah
                </button>
              </div>
            </div>

            {/* Staff Association */}
            <div className="rounded-md border border-neutral-200 p-4">
              <h3 className="font-bold uppercase tracking-wide text-neutral-500">Staf Terasosiasi ({detailQuery.data.staff.length})</h3>
              <div className="mt-2 space-y-1.5">
                {detailQuery.data.staff.map((s) => (
                  <div key={s.subject} className="flex items-center justify-between rounded bg-neutral-50 px-2.5 py-1.5">
                    <div>
                      <div className="font-semibold text-neutral-900">{s.fullName}</div>
                      <div className="text-[11px] text-neutral-500">{s.email} · {s.staffRole}</div>
                    </div>
                    <ResourceStatusBadge status={s.accountStatus} />
                  </div>
                ))}
              </div>
              <div className="mt-3 flex gap-2">
                <select value={assocSubject} onChange={(e) => setAssocSubject(e.target.value)} className="flex-1 rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs">
                  <option value="">-- Asosiasikan Petugas OPD / Operator ke Unit Ini --</option>
                  {(staffCandidatesQuery.data?.items || [])
                    .filter((s) => s.primaryRole === 'opdStaff' || s.primaryRole === 'operator')
                    .map((s) => (
                      <option key={s.id} value={s.id}>{s.fullName || s.email} ({s.primaryRole})</option>
                    ))}
                </select>
                <button type="button" disabled={!assocSubject || assocMut.isPending} onClick={() => assocMut.mutate()} className="rounded-lg bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40">
                  Asosiasikan
                </button>
              </div>
            </div>

            {/* Mapped Categories */}
            <div className="rounded-md border border-neutral-200 p-4">
              <h3 className="font-bold uppercase tracking-wide text-neutral-500">Kategori Pengaduan Terpetakan ({detailQuery.data.mappings.length})</h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {detailQuery.data.mappings.length === 0 ? (
                  <p className="text-neutral-500">Belum ada pemetaan kategori menuju OPD ini.</p>
                ) : (
                  detailQuery.data.mappings.map((m) => (
                    <span key={m.id} className="rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1 text-[11px] font-semibold">
                      {m.categoryLabel} (P{m.priority})
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </ResourceDetailSheet>

      <AdministrativeConfirmationDialog
        open={Boolean(confirmDeact)}
        title="Konfirmasi Penonaktifan OPD"
        description={`Penonaktifan ${confirmDeact?.label} diblokir otomatis bila masih terdapat staf OPD aktif, penugasan laporan berjalan, atau pemetaan kategori aktif.`}
        confirmLabel="Nonaktifkan OPD"
        tone="danger"
        requireReason
        busy={deactMut.isPending}
        error={deactMut.error instanceof Error ? deactMut.error.message : null}
        onCancel={() => setConfirmDeact(null)}
        onConfirm={(reason) => confirmDeact && deactMut.mutate({ id: confirmDeact.id, reason })}
      />
    </div>
  );
}
