import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { KeyRound, Plus, RefreshCw, Search, Trash2, UserCheck, UserX } from 'lucide-react';
import { adminApi, type AdminAgencyItem, type StaffAccountItem, type StaffRole } from '../../api/admin';

interface Props {
  currentUserId: string;
}

const ROLE_LABELS: Record<StaffRole, string> = {
  operator: 'Operator',
  sectionHead: 'Kepala Seksi (Kasi)',
  opdStaff: 'Staf OPD',
  admin: 'Admin',
};

export function AdminStaffPanel({ currentUserId }: Props) {
  const [staff, setStaff] = useState<StaffAccountItem[]>([]);
  const [agencies, setAgencies] = useState<AdminAgencyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | StaffRole>('all');

  // Create form state
  const [showCreate, setShowCreate] = useState(false);
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<StaffRole>('operator');
  const [agencyId, setAgencyId] = useState('');
  const [employeeNumber, setEmployeeNumber] = useState('');
  const [creating, setCreating] = useState(false);

  // Edit / Password Reset inline state
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [staffRes, catRes] = await Promise.all([
        adminApi.listStaffAccounts(),
        adminApi.listAdminCatalog(),
      ]);
      setStaff(staffRes.staff || []);
      setAgencies((catRes.agencies || []).filter((a) => a.enabled));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar akun petugas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staff.filter((u) => {
      if (roleFilter !== 'all' && u.primaryRole !== roleFilter) return false;
      if (
        q &&
        !u.email.toLowerCase().includes(q) &&
        !u.fullName.toLowerCase().includes(q) &&
        !(u.agencyLabel || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [staff, search, roleFilter]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    setError('');
    setFeedback('');
    try {
      await adminApi.createStaffAccount({
        email: email.trim(),
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        password,
        role,
        enabled: true,
        agencyId: agencyId || undefined,
        municipalityCode: '36.71',
        employeeNumber: employeeNumber.trim() || undefined,
      });
      setEmail('');
      setFirstName('');
      setLastName('');
      setPassword('');
      setEmployeeNumber('');
      setShowCreate(false);
      setFeedback('Akun petugas baru berhasil dibuat dan disinkronkan ke layanan identitas.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat akun petugas.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleEnabled = async (user: StaffAccountItem) => {
    setBusyId(user.id);
    setError('');
    setFeedback('');
    try {
      await adminApi.updateStaffAccount(user.id, { enabled: !user.enabled });
      setFeedback(`Akun ${user.email} kini ${!user.enabled ? 'aktif' : 'dinonaktifkan'}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui status akun.');
    } finally {
      setBusyId(null);
    }
  };

  const handleChangeRole = async (user: StaffAccountItem, nextRole: StaffRole) => {
    if (nextRole === user.primaryRole) return;
    setBusyId(user.id);
    setError('');
    setFeedback('');
    try {
      await adminApi.updateStaffAccount(user.id, { role: nextRole });
      setFeedback(`Peran ${user.email} diubah menjadi ${ROLE_LABELS[nextRole]}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah peran.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResetPassword = async (userId: string) => {
    if (newPassword.length < 8) {
      setError('Kata sandi baru minimal 8 karakter.');
      return;
    }
    setBusyId(userId);
    setError('');
    setFeedback('');
    try {
      await adminApi.updateStaffAccount(userId, { newPassword });
      setResetTargetId(null);
      setNewPassword('');
      setFeedback('Kata sandi petugas berhasil diperbarui.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mereset kata sandi.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (user: StaffAccountItem) => {
    if (user.id === currentUserId) return;
    if (!window.confirm(`Hapus akun petugas ${user.email} secara permanen?`)) return;
    setBusyId(user.id);
    setError('');
    setFeedback('');
    try {
      await adminApi.deleteStaffAccount(user.id);
      setFeedback(`Akun ${user.email} telah dihapus.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus akun.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-neutral-900">Manajemen Akun Petugas</h2>
          <p className="text-xs text-neutral-500">
            Tambah atau kelola akun <strong>Operator</strong>, <strong>Kepala Seksi (Kasi)</strong>, dan <strong>Staf OPD</strong>. Akun <strong>Admin</strong> hanya dapat ditambahkan atau diubah melalui konsol identitas sistem.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
          <button
            type="button"
            onClick={() => setShowCreate((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah Akun Petugas
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</div>
      )}
      {feedback && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{feedback}</div>
      )}

      {showCreate && (
        <form onSubmit={handleCreate} className="rounded-lg border border-teal-200 bg-white p-5 space-y-4">
          <h3 className="text-sm font-bold text-neutral-900">Buat Akun Petugas Baru</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block text-xs font-semibold text-neutral-700">
              Email Dinas *
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@pemda.go.id"
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
              />
            </label>
            <label className="block text-xs font-semibold text-neutral-700">
              Nama Depan *
              <input
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
              />
            </label>
            <label className="block text-xs font-semibold text-neutral-700">
              Nama Belakang
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
              />
            </label>
            <label className="block text-xs font-semibold text-neutral-700">
              Kata Sandi Awal (min. 8 karakter) *
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
              />
            </label>
            <label className="block text-xs font-semibold text-neutral-700">
              Peran *
              <select
                value={role}
                onChange={(e) => {
                  const next = e.target.value as StaffRole;
                  setRole(next);
                  if (next === 'operator' || next === 'sectionHead') setAgencyId('');
                }}
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
              >
                <option value="operator">Operator (Verifikasi, RFI, Reklasifikasi)</option>
                <option value="sectionHead">Kepala Seksi / Kasi (Manajemen Taktis &amp; KPI)</option>
                <option value="opdStaff">Staf OPD (Tindak Lanjut &amp; Resolusi OPD)</option>
              </select>
            </label>
            <label className="block text-xs font-semibold text-neutral-700">
              NIP / ID Pegawai (Opsional)
              <input
                type="text"
                value={employeeNumber}
                onChange={(e) => setEmployeeNumber(e.target.value)}
                placeholder="Contoh: OPR-001"
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
              />
            </label>
            {role === 'opdStaff' && (
              <label className="block text-xs font-semibold text-neutral-700 sm:col-span-2 lg:col-span-3">
                Instansi / Perangkat Daerah (OPD) *
                <select
                  required
                  value={agencyId}
                  onChange={(e) => setAgencyId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
                >
                  <option value="">-- Pilih OPD untuk Staf OPD --</option>
                  {agencies.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-semibold text-neutral-600 hover:bg-neutral-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-60"
            >
              {creating ? 'Menyimpan...' : 'Simpan Akun Petugas'}
            </button>
          </div>
        </form>
      )}

      <section className="rounded-lg border border-neutral-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 pb-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-neutral-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, email, atau OPD..."
              className="w-full rounded-lg border border-neutral-200 py-1.5 pr-3 pl-8 text-xs focus:border-teal-600 focus:outline-none"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'all' | StaffRole)}
            className="rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-semibold text-neutral-700"
          >
            <option value="all">Semua Peran ({staff.length})</option>
            <option value="admin">Admin</option>
            <option value="sectionHead">Kepala Seksi (Kasi)</option>
            <option value="operator">Operator</option>
            <option value="opdStaff">Staf OPD</option>
          </select>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-50 text-[11px] font-semibold text-neutral-600 uppercase">
              <tr>
                <th className="px-3 py-2.5">Petugas</th>
                <th className="px-3 py-2.5">Peran</th>
                <th className="px-3 py-2.5">OPD Terdaftar</th>
                <th className="px-3 py-2.5 text-center">Status</th>
                <th className="px-3 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-neutral-500">
                    {loading ? 'Memuat daftar petugas...' : 'Tidak ada akun petugas yang cocok.'}
                  </td>
                </tr>
              ) : (
                filtered.map((u) => {
                  const isSelf = u.id === currentUserId;
                  const isAdminRow = u.primaryRole === 'admin';
                  const locked = isSelf || isAdminRow;
                  const busy = busyId === u.id;
                  return (
                    <tr key={u.id} className="hover:bg-neutral-50/70">
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-neutral-900">
                          {u.fullName || u.email}
                          {isSelf && (
                            <span className="ml-2 rounded bg-teal-50 px-1.5 py-0.5 text-[11px] font-bold text-teal-800">
                              Anda
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-neutral-500">{u.email}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        {isAdminRow ? (
                          <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">
                            Admin (Konsol Identitas)
                          </span>
                        ) : (
                          <select
                            aria-label={`Ubah peran ${u.email}`}
                            disabled={busy || locked}
                            value={u.primaryRole}
                            onChange={(e) => void handleChangeRole(u, e.target.value as StaffRole)}
                            className="rounded-lg border border-neutral-200 bg-white px-2 py-1 text-xs font-semibold text-neutral-800 disabled:opacity-60"
                          >
                            <option value="operator">Operator</option>
                            <option value="sectionHead">Kepala Seksi (Kasi)</option>
                            <option value="opdStaff">Staf OPD</option>
                          </select>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-neutral-700">
                        {isAdminRow ? (
                          <span className="text-neutral-500">Lintas Sistem</span>
                        ) : u.primaryRole === 'sectionHead' ? (
                          <span className="text-neutral-500">Manajemen Wilayah</span>
                        ) : (
                          u.agencyLabel || <span className="text-neutral-400">Operator Pusat</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span
                          className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${
                            u.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {u.enabled ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {isAdminRow ? (
                          <span className="text-[11px] text-neutral-400">Dikelola konsol identitas</span>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            {resetTargetId === u.id ? (
                              <div className="inline-flex items-center gap-1">
                                <input
                                  type="password"
                                  minLength={8}
                                  value={newPassword}
                                  onChange={(e) => setNewPassword(e.target.value)}
                                  placeholder="Sandi baru..."
                                  className="w-28 rounded border border-neutral-300 px-2 py-1 text-[11px]"
                                />
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleResetPassword(u.id)}
                                  className="rounded bg-teal-700 px-2 py-1 text-[11px] font-semibold text-white"
                                >
                                  Simpan
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setResetTargetId(null);
                                    setNewPassword('');
                                  }}
                                  className="rounded border border-neutral-200 px-2 py-1 text-[11px]"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setResetTargetId(u.id);
                                  setNewPassword('');
                                }}
                                title="Reset kata sandi"
                                className="rounded-lg border border-neutral-200 p-1.5 text-neutral-600 hover:bg-neutral-100"
                              >
                                <KeyRound className="h-3.5 w-3.5" />
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={busy || locked}
                              onClick={() => void handleToggleEnabled(u)}
                              title={u.enabled ? 'Nonaktifkan akun' : 'Aktifkan akun'}
                              className="rounded-lg border border-neutral-200 p-1.5 text-neutral-600 hover:bg-neutral-100 disabled:opacity-40"
                            >
                              {u.enabled ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                            </button>

                            <button
                              type="button"
                              disabled={busy || locked}
                              onClick={() => void handleDelete(u)}
                              title="Hapus akun"
                              className="rounded-lg border border-rose-200 p-1.5 text-rose-700 hover:bg-rose-50 disabled:opacity-40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
