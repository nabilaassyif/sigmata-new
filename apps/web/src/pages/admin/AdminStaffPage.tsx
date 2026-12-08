import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, ShieldAlert, UserPlus, Users } from 'lucide-react';
import { useSearchParams } from 'react-router';
import type { StaffRole } from '../../api/admin';
import {
  adminPortalApi,
  type AdminStaffQueryParams,
  type RichStaffAccountItem,
} from '../../api/adminPortal';
import { adminKeys } from '../../lib/queryKeys';
import { AdminDataTable, type AdminColumnDef } from '../../components/admin/AdminDataTable';
import { AdminTableFilters } from '../../components/admin/AdminTableFilters';
import { AdministrativeConfirmationDialog } from '../../components/admin/AdministrativeConfirmationDialog';
import { ResourceDetailSheet } from '../../components/admin/ResourceDetailSheet';
import { ResourceStatusBadge } from '../../components/admin/ResourceStatusBadge';
import { formatAdminActionLabel } from '../../components/admin/AdministrativeActivityFeed';

const ROLE_LABELS: Record<StaffRole, string> = {
  operator: 'Operator',
  sectionHead: 'Kepala Seksi',
  opdStaff: 'Petugas OPD',
  admin: 'Administrator',
};

export function AdminStaffPage({ currentSubject }: { currentSubject: string }) {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<AdminStaffQueryParams['sortBy']>('email');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const roleParam = searchParams.get('role') || '';
  const statusParam = (searchParams.get('status') as 'active' | 'inactive' | '') || '';
  const incompleteParam = searchParams.get('filter') === 'incomplete';
  const munFilter = searchParams.get('municipality') || '';

  const queryParams: AdminStaffQueryParams = {
    page,
    pageSize: 20,
    q: search,
    role: roleParam,
    status: statusParam,
    incompleteProfile: incompleteParam || undefined,
    municipality: munFilter,
    sortBy,
    sortDir,
  };

  const staffQuery = useQuery({
    queryKey: adminKeys.staff(queryParams),
    queryFn: ({ signal }) => adminPortalApi.listStaff(queryParams, signal),
  });

  const munsQuery = useQuery({
    queryKey: adminKeys.municipalities(),
    queryFn: ({ signal }) => adminPortalApi.listMunicipalities(undefined, 'active', signal),
  });

  const orgsQuery = useQuery({
    queryKey: adminKeys.organizations({ page: 1, pageSize: 200, status: 'active' }),
    queryFn: ({ signal }) =>
      adminPortalApi.listOrganizations({ page: 1, pageSize: 200, status: 'active' }, signal),
  });

  const [selectedStaff, setSelectedStaff] = useState<RichStaffAccountItem | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Create form state
  const [cEmail, setCEmail] = useState('');
  const [cFirstName, setCFirstName] = useState('');
  const [cLastName, setCLastName] = useState('');
  const [cPassword, setCPassword] = useState('');
  const [cRole, setCRole] = useState<StaffRole>('operator');
  const [cMunCode, setCMunCode] = useState('36.71');
  const [cAgencyId, setCAgencyId] = useState('');
  const [cEmpNum, setCEmpNum] = useState('');
  const [cPosition, setCPosition] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cEnabled, setCEnabled] = useState(true);

  // Edit detail state
  const [eFirstName, setEFirstName] = useState('');
  const [eLastName, setELastName] = useState('');
  const [eRole, setERole] = useState<StaffRole>('operator');
  const [eMunCode, setEMunCode] = useState('36.71');
  const [eAgencyId, setEAgencyId] = useState('');
  const [eEmpNum, setEEmpNum] = useState('');
  const [ePosition, setEPosition] = useState('');
  const [ePhone, setEPhone] = useState('');
  const [tempPassword, setTempPassword] = useState('');

  const [confirmToggle, setConfirmToggle] = useState<RichStaffAccountItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<RichStaffAccountItem | null>(null);

  const staffAuditQuery = useQuery({
    queryKey: adminKeys.auditLogs({ resourceType: 'staff', resourceId: selectedStaff?.id || '', page: 1, pageSize: 10 }),
    queryFn: ({ signal }) =>
      adminPortalApi.listAuditLogs(
        { resourceType: 'staff', resourceId: selectedStaff?.id || '', page: 1, pageSize: 10 },
        signal
      ),
    enabled: Boolean(selectedStaff),
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'staff'] });
    void queryClient.invalidateQueries({ queryKey: adminKeys.dashboard() });
  };

  const createMut = useMutation({
    mutationFn: () =>
      adminPortalApi.createStaff({
        email: cEmail.trim().toLowerCase(),
        firstName: cFirstName.trim(),
        lastName: cLastName.trim(),
        password: cPassword,
        role: cRole,
        enabled: cEnabled,
        municipalityCode: cMunCode,
        agencyId: cAgencyId || undefined,
        employeeNumber: cEmpNum.trim() || undefined,
        position: cPosition.trim() || undefined,
        officialPhoneNumber: cPhone.trim() || undefined,
      }),
    onSuccess: (res) => {
      setShowCreateModal(false);
      setCEmail('');
      setCFirstName('');
      setCLastName('');
      setCPassword('');
      setCEmpNum('');
      setCPosition('');
      setCPhone('');
      setToast({
        kind: 'ok',
        text: `Akun staf ${res.user.email} berhasil diprovisikan (${res.provisioningStatus}).`,
      });
      invalidateAll();
    },
    onError: (err) => {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal membuat akun staf' });
    },
  });

  const updateMut = useMutation({
    mutationFn: (payload: Parameters<typeof adminPortalApi.updateStaff>[1] & { id: string }) => {
      const { id, ...rest } = payload;
      return adminPortalApi.updateStaff(id, rest);
    },
    onSuccess: () => {
      setToast({ kind: 'ok', text: 'Perubahan akun dan lingkup organisasi staf tersimpan.' });
      setConfirmToggle(null);
      setSelectedStaff(null);
      invalidateAll();
    },
    onError: (err) => {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal memperbarui staf' });
    },
  });

  const resetPwMut = useMutation({
    mutationFn: ({ id, pw }: { id: string; pw: string }) =>
      adminPortalApi.resetStaffPassword(id, pw, 'Reset kata sandi administratif melalui portal'),
    onSuccess: () => {
      setTempPassword('');
      setToast({
        kind: 'ok',
        text: 'Kata sandi sementara berhasil diatur pada penyedia identitas.',
      });
    },
    onError: (err) => {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal mereset kata sandi' });
    },
  });

  const deleteMut = useMutation({
    mutationFn: (userId: string) => adminPortalApi.deactivateOrDeleteStaff(userId),
    onSuccess: (res) => {
      setConfirmDelete(null);
      setSelectedStaff(null);
      setToast({
        kind: 'ok',
        text: res.deactivated
          ? `Akun dinonaktifkan untuk menjaga ${res.historicalReferences ?? 0} rekam historis operasional.`
          : 'Akun staf tanpa riwayat operasional telah dihapus.',
      });
      invalidateAll();
    },
    onError: (err) => {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal memproses penonaktifan akun' });
    },
  });

  const openDetail = (row: RichStaffAccountItem) => {
    setSelectedStaff(row);
    setEFirstName(row.firstName || '');
    setELastName(row.lastName || '');
    setERole(row.primaryRole);
    setEMunCode(row.municipalityCode || '36.71');
    setEAgencyId(row.agencyId || '');
    setEEmpNum(row.employeeNumber || '');
    setEPosition(row.position || '');
    setEPhone(row.officialPhoneNumber || '');
    setTempPassword('');
  };

  const applySummaryTab = (next: { role?: string; status?: string; incomplete?: boolean }) => {
    const sp = new URLSearchParams(searchParams);
    sp.delete('role');
    sp.delete('status');
    sp.delete('filter');
    if (next.role) sp.set('role', next.role);
    if (next.status) sp.set('status', next.status);
    if (next.incomplete) sp.set('filter', 'incomplete');
    setSearchParams(sp);
    setPage(1);
  };

  const summary = staffQuery.data?.summary;

  const columns: AdminColumnDef<RichStaffAccountItem>[] = [
    {
      key: 'fullName',
      header: 'Nama & Identitas',
      sortKey: 'fullName',
      render: (r) => (
        <div>
          <div className="font-bold text-neutral-900">{r.fullName || r.username}</div>
          <div className="text-[11px] text-neutral-500">{r.email}</div>
          <div className="font-mono text-[11px] text-neutral-400">{r.id.slice(0, 12)}…</div>
        </div>
      ),
    },
    {
      key: 'employeeNumber',
      header: 'NIP / ID Pegawai',
      render: (r) => <span className="font-mono text-[11px] text-neutral-700">{r.employeeNumber || '-'}</span>,
    },
    {
      key: 'primaryRole',
      header: 'Peran',
      sortKey: 'role',
      render: (r) => (
        <span className="inline-flex rounded border border-[var(--primary-border)] bg-[var(--primary-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--primary)]">
          {ROLE_LABELS[r.primaryRole] || r.primaryRole}
        </span>
      ),
    },
    {
      key: 'organization',
      header: 'Pemda & Unit Organisasi',
      render: (r) => (
        <div className="text-[11.5px]">
          <div className="font-semibold text-neutral-800">{r.municipalityName || r.municipalityCode || '-'}</div>
          <div className="text-neutral-500">{r.agencyLabel || 'Lintas OPD / Pusat'}</div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status Akun',
      render: (r) => (
        <div className="space-y-1">
          <ResourceStatusBadge status={r.effectiveActive ? 'active' : 'inactive'} />
          <div>
            <ResourceStatusBadge status={r.provisioningStatus} />
          </div>
        </div>
      ),
    },
    {
      key: 'completeness',
      header: 'Kelengkapan Profil',
      render: (r) =>
        r.profileComplete ? (
          <ResourceStatusBadge status="active" label="Lengkap" />
        ) : (
          <div className="space-y-0.5">
            <ResourceStatusBadge status="partial" label="Belum Lengkap" />
            <div className="max-w-[180px] text-[10.5px] text-amber-800">{r.missingFields[0]}</div>
          </div>
        ),
    },
    {
      key: 'createdAtMs',
      header: 'Dibuat',
      sortKey: 'createdAt',
      defaultHidden: true,
      render: (r) =>
        r.createdAtMs
          ? new Date(r.createdAtMs).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
          : '-',
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (r) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openDetail(r);
          }}
          className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-neutral-700 hover:border-[var(--primary)] hover:text-[var(--primary)]"
        >
          Kelola
        </button>
      ),
    },
  ];

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    createMut.mutate();
  };

  return (
    <div className="space-y-4">
      {toast && (
        <div
          role={toast.kind === 'err' ? 'alert' : 'status'}
          className={`flex items-center justify-between rounded-md border px-4 py-2.5 text-xs font-medium ${
            toast.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="font-bold underline">
            Tutup
          </button>
        </div>
      )}

      {/* Summary Filter Tabs */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter ringkasan staf">
        {[
          { key: 'all', label: `Semua Staf (${summary?.all ?? 0})`, active: !roleParam && !statusParam && !incompleteParam, onClick: () => applySummaryTab({}) },
          { key: 'operator', label: `Operator (${summary?.operator ?? 0})`, active: roleParam === 'operator', onClick: () => applySummaryTab({ role: 'operator' }) },
          { key: 'sectionHead', label: `Kepala Seksi (${summary?.sectionHead ?? 0})`, active: roleParam === 'sectionHead', onClick: () => applySummaryTab({ role: 'sectionHead' }) },
          { key: 'opdStaff', label: `Petugas OPD (${summary?.opdStaff ?? 0})`, active: roleParam === 'opdStaff', onClick: () => applySummaryTab({ role: 'opdStaff' }) },
          { key: 'admin', label: `Administrator (${summary?.admin ?? 0})`, active: roleParam === 'admin', onClick: () => applySummaryTab({ role: 'admin' }) },
          { key: 'active', label: `Aktif (${summary?.active ?? 0})`, active: statusParam === 'active', onClick: () => applySummaryTab({ status: 'active' }) },
          { key: 'inactive', label: `Nonaktif (${summary?.inactive ?? 0})`, active: statusParam === 'inactive', onClick: () => applySummaryTab({ status: 'inactive' }) },
          { key: 'incomplete', label: `Profil Belum Lengkap (${summary?.incompleteProfile ?? 0})`, active: incompleteParam, onClick: () => applySummaryTab({ incomplete: true }) },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={tab.active}
            onClick={tab.onClick}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              tab.active
                ? 'border-[var(--primary)] bg-[var(--primary-subtle)] text-[var(--primary)]'
                : 'border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filters & Provision CTA */}
      <AdminTableFilters
        searchValue={search}
        onSearchChange={(next) => {
          setSearch(next);
          setPage(1);
        }}
        searchPlaceholder="Cari nama, email, NIP, atau OPD..."
        actions={
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
          >
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Provisi Akun Staf
          </button>
        }
      >
        <select
          aria-label="Filter pemerintah daerah"
          value={munFilter}
          onChange={(e) => {
            const sp = new URLSearchParams(searchParams);
            if (e.target.value) sp.set('municipality', e.target.value);
            else sp.delete('municipality');
            setSearchParams(sp);
            setPage(1);
          }}
          className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="">Semua Pemda</option>
          {(munsQuery.data?.items || []).map((m) => (
            <option key={m.code} value={m.code}>
              {m.code} — {m.name}
            </option>
          ))}
        </select>
      </AdminTableFilters>

      {/* Notice for IAM-only Administrator accounts */}
      <div className="flex items-start gap-2 rounded-md border border-neutral-200 bg-white px-3.5 py-2.5 text-[11.5px] text-neutral-600">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
        <span>
          Akun dengan peran <strong>Administrator</strong> hanya dapat dibuat atau ditingkatkan hak aksesnya langsung melalui konsol penyedia identitas untuk mencegah eskalasi hak akses tidak sah.
        </span>
      </div>

      {/* Data Table */}
      <AdminDataTable
        rows={staffQuery.data?.items || []}
        columns={columns}
        getRowId={(r) => r.id}
        loading={staffQuery.isLoading}
        error={staffQuery.isError ? (staffQuery.error instanceof Error ? staffQuery.error.message : 'Gagal memuat daftar staf') : null}
        onRetry={() => void staffQuery.refetch()}
        sortBy={sortBy}
        sortDir={sortDir}
        onSortChange={(by, dir) => {
          setSortBy(by as AdminStaffQueryParams['sortBy']);
          setSortDir(dir);
        }}
        page={page}
        pageSize={20}
        total={staffQuery.data?.total ?? 0}
        onPageChange={setPage}
        onRowClick={openDetail}
      />

      {/* Staff Provisioning Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Provisi Akun Staf Baru"
        >
          <form
            onSubmit={handleCreateSubmit}
            className="w-full max-w-xl rounded-lg border border-neutral-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                <h2 className="text-sm font-bold text-neutral-900">Provisi Akun Staf Baru</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-xs font-semibold text-neutral-500 hover:text-neutral-900"
              >
                Tutup
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-neutral-700">
                Nama Depan *
                <input
                  required
                  value={cFirstName}
                  onChange={(e) => setCFirstName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
                />
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                Nama Belakang
                <input
                  value={cLastName}
                  onChange={(e) => setCLastName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
                />
              </label>
              <label className="block text-xs font-semibold text-neutral-700 sm:col-span-2">
                Email Dinas Resmi *
                <input
                  type="email"
                  required
                  value={cEmail}
                  onChange={(e) => setCEmail(e.target.value)}
                  placeholder="nama.petugas@tangerangkota.go.id"
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
                />
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                Peran Staf *
                <select
                  value={cRole}
                  onChange={(e) => setCRole(e.target.value as StaffRole)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
                >
                  <option value="operator">Operator (OPR)</option>
                  <option value="sectionHead">Kepala Seksi (Kasi)</option>
                  <option value="opdStaff">Petugas OPD</option>
                </select>
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                Pemerintah Daerah *
                <select
                  value={cMunCode}
                  onChange={(e) => setCMunCode(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
                >
                  {(munsQuery.data?.items || []).map((m) => (
                    <option key={m.code} value={m.code}>
                      {m.code} — {m.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-neutral-700 sm:col-span-2">
                OPD / Unit Organisasi {cRole === 'opdStaff' ? '*' : '(Opsional)'}
                <select
                  required={cRole === 'opdStaff'}
                  value={cAgencyId}
                  onChange={(e) => setCAgencyId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
                >
                  <option value="">-- Tidak terikat ke satu OPD --</option>
                  {(orgsQuery.data?.items || [])
                    .filter((o) => o.municipalityCode === cMunCode)
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                NIP / Nomor Pegawai *
                <input
                  required
                  value={cEmpNum}
                  onChange={(e) => setCEmpNum(e.target.value)}
                  placeholder="199203042020121002"
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
                />
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                Jabatan
                <input
                  value={cPosition}
                  onChange={(e) => setCPosition(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
                />
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                Telepon Dinas
                <input
                  value={cPhone}
                  onChange={(e) => setCPhone(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
                />
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                Kata Sandi Awal (min. 8 karakter) *
                <input
                  type="password"
                  required
                  minLength={8}
                  value={cPassword}
                  onChange={(e) => setCPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
                />
              </label>
            </div>

            <label className="mt-3 flex items-center gap-2 text-xs text-neutral-700">
              <input
                type="checkbox"
                checked={cEnabled}
                onChange={(e) => setCEnabled(e.target.checked)}
              />
              Aktifkan akun segera setelah provisi selesai
            </label>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg border border-neutral-300 px-3.5 py-2 text-xs font-semibold text-neutral-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={createMut.isPending}
                className="rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
              >
                {createMut.isPending ? 'Memprovisikan...' : 'Simpan & Provisikan Akun'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Detail & Edit Drawer */}
      <ResourceDetailSheet
        open={Boolean(selectedStaff)}
        title={selectedStaff?.fullName || selectedStaff?.email || 'Detail Staf'}
        subtitle={selectedStaff ? `${selectedStaff.email} · ID ${selectedStaff.id}` : undefined}
        onClose={() => setSelectedStaff(null)}
        footer={
          selectedStaff &&
          selectedStaff.primaryRole !== 'admin' && (
            <>
              <button
                type="button"
                onClick={() => setConfirmToggle(selectedStaff)}
                className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
              >
                {selectedStaff.effectiveActive ? 'Nonaktifkan Akun' : 'Aktifkan Akun'}
              </button>
              <button
                type="button"
                disabled={selectedStaff.id === currentSubject}
                onClick={() => setConfirmDelete(selectedStaff)}
                className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-40"
              >
                Arsipkan / Hapus
              </button>
            </>
          )
        }
      >
        {selectedStaff && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <ResourceStatusBadge status={selectedStaff.effectiveActive ? 'active' : 'inactive'} />
              <ResourceStatusBadge status={selectedStaff.provisioningStatus} />
              <span className="rounded-md bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold text-neutral-700">
                Peran: {ROLE_LABELS[selectedStaff.primaryRole]}
              </span>
            </div>

            {selectedStaff.primaryRole === 'admin' ? (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                Akun Administrator dilindungi dari pengubahan peran, kata sandi, atau penghapusan melalui API portal dan hanya dikelola di konsol penyedia identitas.
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  updateMut.mutate({
                    id: selectedStaff.id,
                    firstName: eFirstName,
                    lastName: eLastName,
                    role: eRole,
                    municipalityCode: eMunCode,
                    agencyId: eAgencyId || undefined,
                    employeeNumber: eEmpNum || undefined,
                    position: ePosition || undefined,
                    officialPhoneNumber: ePhone || undefined,
                  });
                }}
                className="space-y-3 rounded-md border border-neutral-200 p-4"
              >
                <h3 className="text-xs font-bold uppercase tracking-wide text-neutral-500">
                  Perbarui Profil & Lingkup Organisasi
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-semibold text-neutral-700">
                    Nama Depan
                    <input
                      value={eFirstName}
                      onChange={(e) => setEFirstName(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-neutral-700">
                    Nama Belakang
                    <input
                      value={eLastName}
                      onChange={(e) => setELastName(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-neutral-700">
                    Peran
                    <select
                      value={eRole}
                      onChange={(e) => setERole(e.target.value as StaffRole)}
                      className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
                    >
                      <option value="operator">Operator</option>
                      <option value="sectionHead">Kepala Seksi</option>
                      <option value="opdStaff">Petugas OPD</option>
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-neutral-700">
                    Pemerintah Daerah
                    <select
                      value={eMunCode}
                      onChange={(e) => setEMunCode(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
                    >
                      {(munsQuery.data?.items || []).map((m) => (
                        <option key={m.code} value={m.code}>
                          {m.code} — {m.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-neutral-700 sm:col-span-2">
                    Unit OPD {eRole === 'opdStaff' ? '*' : ''}
                    <select
                      required={eRole === 'opdStaff'}
                      value={eAgencyId}
                      onChange={(e) => setEAgencyId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
                    >
                      <option value="">-- Tidak terikat ke satu OPD --</option>
                      {(orgsQuery.data?.items || [])
                        .filter((o) => o.municipalityCode === eMunCode)
                        .map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-neutral-700">
                    NIP / Nomor Pegawai
                    <input
                      value={eEmpNum}
                      onChange={(e) => setEEmpNum(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-neutral-700">
                    Jabatan
                    <input
                      value={ePosition}
                      onChange={(e) => setEPosition(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-neutral-700 sm:col-span-2">
                    Telepon Dinas
                    <input
                      value={ePhone}
                      onChange={(e) => setEPhone(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
                    />
                  </label>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={updateMut.isPending}
                    className="rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
                  >
                    {updateMut.isPending ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </button>
                </div>
              </form>
            )}

            {/* Password Reset Card */}
            {selectedStaff.primaryRole !== 'admin' && (
              <div className="rounded-md border border-neutral-200 p-4">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-neutral-500">
                  <KeyRound className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
                  Reset Kata Sandi Sementara
                </h3>
                <p className="mt-1 text-[11px] text-neutral-500">
                  Kata sandi tidak disimpan di basis data aplikasi dan langsung diterapkan ke penyedia identitas.
                </p>
                <div className="mt-2.5 flex gap-2">
                  <input
                    type="password"
                    minLength={8}
                    value={tempPassword}
                    onChange={(e) => setTempPassword(e.target.value)}
                    placeholder="Kata sandi sementara (min. 8 karakter)"
                    className="flex-1 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={tempPassword.length < 8 || resetPwMut.isPending}
                    onClick={() => resetPwMut.mutate({ id: selectedStaff.id, pw: tempPassword })}
                    className="rounded-lg border border-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-[var(--primary)] hover:bg-[var(--primary-subtle)] disabled:opacity-40"
                  >
                    Terapkan Reset
                  </button>
                </div>
              </div>
            )}

            {/* Account Audit History */}
            <div className="rounded-md border border-neutral-200 p-4">
              <h3 className="text-xs font-bold uppercase tracking-wide text-neutral-500">
                Riwayat Audit Akun
              </h3>
              <div className="mt-2 space-y-2">
                {(staffAuditQuery.data?.items || []).length === 0 ? (
                  <p className="text-xs text-neutral-500">Belum ada catatan audit administratif untuk akun ini.</p>
                ) : (
                  staffAuditQuery.data!.items.map((ev) => (
                    <div key={ev.id} className="rounded-lg border border-neutral-100 bg-neutral-50 px-3 py-2 text-[11px]">
                      <div className="flex items-center justify-between font-semibold text-neutral-800">
                        <span>{formatAdminActionLabel(ev.action)}</span>
                        <span className="text-neutral-500">
                          {new Date(ev.createdAt).toLocaleString('id-ID')}
                        </span>
                      </div>
                      <div className="text-neutral-600">
                        Oleh {ev.actorName || ev.actorRole} {ev.reason ? `· ${ev.reason}` : ''}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </ResourceDetailSheet>

      {/* Activate / Deactivate Confirmation */}
      <AdministrativeConfirmationDialog
        open={Boolean(confirmToggle)}
        title={confirmToggle?.effectiveActive ? 'Nonaktifkan Akun Staf' : 'Aktifkan Kembali Akun Staf'}
        description={`Apakah Anda yakin ingin ${
          confirmToggle?.effectiveActive ? 'menonaktifkan' : 'mengaktifkan'
        } akun ${confirmToggle?.email}? Rekam tugas operasional historis akan tetap terjaga.`}
        confirmLabel={confirmToggle?.effectiveActive ? 'Nonaktifkan' : 'Aktifkan'}
        tone={confirmToggle?.effectiveActive ? 'amber' : 'primary'}
        requireReason
        busy={updateMut.isPending}
        onCancel={() => setConfirmToggle(null)}
        onConfirm={(reason) => {
          if (!confirmToggle) return;
          updateMut.mutate({
            id: confirmToggle.id,
            enabled: !confirmToggle.effectiveActive,
            reason,
          });
        }}
      />

      {/* Safe Deactivate / Delete Confirmation */}
      <AdministrativeConfirmationDialog
        open={Boolean(confirmDelete)}
        title="Hapus atau Nonaktifkan Permanen Akun Staf"
        description={`Sistem akan otomatis beralih ke penonaktifan lunak apabila ${confirmDelete?.email} telah memiliki rekam penanganan pengaduan historis.`}
        confirmLabel="Proses Penonaktifan"
        tone="danger"
        busy={deleteMut.isPending}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (!confirmDelete) return;
          deleteMut.mutate(confirmDelete.id);
        }}
      />
    </div>
  );
}
