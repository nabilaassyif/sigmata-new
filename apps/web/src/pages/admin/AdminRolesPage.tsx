import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, ShieldCheck, UserCheck } from 'lucide-react';
import type { StaffRole } from '../../api/admin';
import { adminPortalApi } from '../../api/adminPortal';
import { adminKeys } from '../../lib/queryKeys';
import { AdministrativeConfirmationDialog } from '../../components/admin/AdministrativeConfirmationDialog';
import { ResourceStatusBadge } from '../../components/admin/ResourceStatusBadge';

export function AdminRolesPage() {
  const queryClient = useQueryClient();
  const rolesQuery = useQuery({
    queryKey: adminKeys.roles(),
    queryFn: ({ signal }) => adminPortalApi.getRoles(signal),
  });

  const staffQuery = useQuery({
    queryKey: adminKeys.staff({ page: 1, pageSize: 100 }),
    queryFn: ({ signal }) => adminPortalApi.listStaff({ page: 1, pageSize: 100 }, signal),
  });

  const orgsQuery = useQuery({
    queryKey: adminKeys.organizations({ page: 1, pageSize: 200, status: 'active' }),
    queryFn: ({ signal }) => adminPortalApi.listOrganizations({ page: 1, pageSize: 200, status: 'active' }, signal),
  });

  const [selectedUserId, setSelectedUserId] = useState('');
  const [targetRole, setTargetRole] = useState<StaffRole>('operator');
  const [targetAgencyId, setTargetAgencyId] = useState('');
  const [confirmAssign, setConfirmAssign] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const selectedStaff = (staffQuery.data?.items || []).find((s) => s.id === selectedUserId) || null;

  const assignMut = useMutation({
    mutationFn: (reason: string) =>
      adminPortalApi.updateStaff(selectedUserId, {
        role: targetRole,
        agencyId: targetAgencyId || undefined,
        reason,
      }),
    onSuccess: () => {
      setConfirmAssign(false);
      setFeedback({
        kind: 'ok',
        text: 'Penugasan peran staf dan lingkup organisasi berhasil diperbarui pada penyedia identitas.',
      });
      void queryClient.invalidateQueries({ queryKey: adminKeys.roles() });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'staff'] });
    },
    onError: (err) => {
      setConfirmAssign(false);
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal mengubah peran staf' });
    },
  });

  if (rolesQuery.isLoading) {
    return <div className="h-64 animate-pulse-subtle rounded-md bg-neutral-200" />;
  }

  const data = rolesQuery.data;
  if (!data) {
    return (
      <div role="alert" className="rounded-md border border-rose-200 bg-rose-50 p-5 text-xs text-rose-800">
        Gagal memuat inventaris peran dan matriks hak akses.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          role={feedback.kind === 'err' ? 'alert' : 'status'}
          className={`rounded-md border px-4 py-2.5 text-xs font-medium ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* 4 Canonical Roles Inventory */}
      <section aria-label="Inventaris empat peran resmi" className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {data.roles.map((r) => (
          <div key={r.id} className="flex flex-col justify-between rounded-md border border-neutral-200 bg-white p-4">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                  <h2 className="text-xs font-bold text-neutral-900">{r.name}</h2>
                </div>
                <ResourceStatusBadge status={r.status} />
              </div>
              <p className="mt-2 text-[11.5px] leading-relaxed text-neutral-600">{r.description}</p>
            </div>

            <div className="mt-3 space-y-1 border-t border-neutral-100 pt-2.5 text-[11px] text-neutral-600">
              <div>
                Staf Terdaftar: <strong className="text-neutral-900">{r.assignedStaff}</strong>
              </div>
              <div className="text-neutral-500">Lingkup: {r.organizationalScope}</div>
            </div>
          </div>
        ))}
      </section>

      {/* Authoritative Read-Only 17-Domain Permission Matrix */}
      <section className="overflow-hidden rounded-md border border-neutral-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 bg-neutral-50 px-4 py-3">
          <div>
            <h2 className="text-sm font-bold text-neutral-900">Matriks Batas Wewenang 17 Domain</h2>
            <p className="text-[11px] text-neutral-500">
              Ditegakkan secara statis pada layanan otorisasi backend dan peran penyedia identitas.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-neutral-600">
            <Lock className="h-3 w-3" aria-hidden="true" />
            Baca Saja (Authoritative Go Authz)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-neutral-200 text-left text-xs">
            <thead className="bg-neutral-50 text-[11px] font-bold uppercase text-neutral-500">
              <tr>
                <th className="px-4 py-2.5">Domain Kapabilitas</th>
                <th className="px-4 py-2.5">Operator (OPR)</th>
                <th className="px-4 py-2.5">Kepala Seksi (Kasi)</th>
                <th className="px-4 py-2.5">Petugas OPD</th>
                <th className="px-4 py-2.5">Administrator (ADM)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {data.permissionMatrix.map((row) => (
                <tr key={row.key} className="hover:bg-neutral-50/70">
                  <td className="px-4 py-2.5 font-semibold text-neutral-900">{row.domain}</td>
                  {[row.operator, row.sectionHead, row.opdStaff, row.admin].map((cell, idx) => {
                    const isNone = cell === 'Tidak Ada';
                    const isFull = cell.startsWith('Penuh');
                    return (
                      <td key={idx} className="px-4 py-2.5">
                        <span
                          className={`inline-flex rounded px-2 py-0.5 text-[11px] font-semibold ${
                            isFull
                              ? 'bg-[var(--primary-subtle)] text-[var(--primary)]'
                              : isNone
                                ? 'bg-neutral-100 text-neutral-400'
                                : 'bg-sky-50 text-sky-800'
                          }`}
                        >
                          {cell}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Predefined Role Assignment Workflow */}
      <section className="rounded-md border border-neutral-200 bg-white p-4">
        <h2 className="flex items-center gap-1.5 text-sm font-bold text-neutral-900">
          <UserCheck className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
          Penugasan Peran Staf Terkendali
        </h2>
        <p className="mt-0.5 text-xs text-neutral-500">
          Tetapkan salah satu peran standar non-admin ke akun staf beserta lingkup organisasi efektifnya.
        </p>

        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <label className="block text-xs font-semibold text-neutral-700">
            Pilih Akun Staf
            <select
              value={selectedUserId}
              onChange={(e) => {
                const uid = e.target.value;
                setSelectedUserId(uid);
                const found = (staffQuery.data?.items || []).find((s) => s.id === uid);
                if (found) {
                  setTargetRole(found.primaryRole === 'admin' ? 'operator' : found.primaryRole);
                  setTargetAgencyId(found.agencyId || '');
                }
              }}
              className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
            >
              <option value="">-- Pilih Staf --</option>
              {(staffQuery.data?.items || [])
                .filter((s) => s.primaryRole !== 'admin')
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName || s.email} ({s.primaryRole})
                  </option>
                ))}
            </select>
          </label>

          <label className="block text-xs font-semibold text-neutral-700">
            Peran Target
            <select
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value as StaffRole)}
              className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
            >
              <option value="operator">Operator (OPR)</option>
              <option value="sectionHead">Kepala Seksi (Kasi)</option>
              <option value="opdStaff">Petugas OPD</option>
            </select>
          </label>

          <label className="block text-xs font-semibold text-neutral-700">
            OPD Unit Kerja {targetRole === 'opdStaff' ? '*' : '(Opsional)'}
            <select
              value={targetAgencyId}
              onChange={(e) => setTargetAgencyId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
            >
              <option value="">-- Lintas OPD / Tidak Terikat --</option>
              {(orgsQuery.data?.items || []).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {selectedStaff && (
          <div className="mt-3 rounded-md border border-[var(--primary-border)] bg-[var(--primary-subtle)] p-3 text-xs text-neutral-700">
            <div>
              <strong>Lingkup Efektif:</strong>{' '}
              {targetRole === 'opdStaff'
                ? `Terisolasi pada pengaduan yang didisposisikan ke OPD terpilih (${selectedStaff.municipalityName || '36.71'}).`
                : targetRole === 'sectionHead'
                  ? `Pengawasan & analitik SLA lintas OPD pada wilayah ${selectedStaff.municipalityName || 'Kota Tangerang'}.`
                  : `Eksekusi verifikasi, klasifikasi, disposisi, dan RFI pada wilayah ${selectedStaff.municipalityName || 'Kota Tangerang'}.`}
            </div>
          </div>
        )}

        <div className="mt-3 flex justify-end">
          <button
            type="button"
            disabled={!selectedUserId || (targetRole === 'opdStaff' && !targetAgencyId)}
            onClick={() => setConfirmAssign(true)}
            className="rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-40"
          >
            Terapkan Penugasan Peran
          </button>
        </div>
      </section>

      <AdministrativeConfirmationDialog
        open={confirmAssign}
        title="Konfirmasi Perubahan Peran Staf"
        description={`Anda akan menetapkan peran ${targetRole} pada akun ${selectedStaff?.email}. Perubahan dicatat ke audit log administratif.`}
        confirmLabel="Simpan Peran"
        tone="primary"
        requireReason
        busy={assignMut.isPending}
        onCancel={() => setConfirmAssign(false)}
        onConfirm={(reason) => assignMut.mutate(reason)}
      />
    </div>
  );
}
