import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ShieldCheck, Upload, User } from 'lucide-react';
import type { GovernmentOperatorProfile } from '../../api/operator';
import type { StaffActorScope } from '../../api/lifecycle';
import { ResourceStatusBadge } from '../../components/admin/ResourceStatusBadge';

interface AdminProfilePageProps {
  profile: GovernmentOperatorProfile | null;
  identity: {
    subject: string;
    email: string;
    emailVerified: boolean;
    name: string;
    preferredUsername: string;
    roles: string[] | null;
  };
  actorScope: StaffActorScope;
  municipalityName: string;
  onRefreshContext: () => Promise<void>;
}

export function AdminProfilePage({
  profile,
  identity,
  actorScope,
  municipalityName,
  onRefreshContext,
}: AdminProfilePageProps) {
  const [fullName, setFullName] = useState(profile?.fullName || identity.name || '');
  const [employeeNumber, setEmployeeNumber] = useState(profile?.employeeNumber || '');
  const [position, setPosition] = useState(profile?.position || '');
  const [officialPhone, setOfficialPhone] = useState(profile?.officialPhoneNumber || '');
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatarUrl || '');
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const saveMut = useMutation({
    mutationFn: async () => {
      const resp = await fetch('/api/internal/profile', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: profile?.email || identity.email,
          employeeNumber: employeeNumber.trim() || null,
          municipalityCode: profile?.municipalityCode || actorScope.municipalityCode || '36.71',
          position: position.trim() || null,
          officialPhoneNumber: officialPhone.trim() || null,
          avatarUrl: avatarUrl || null,
        }),
      });
      if (!resp.ok) {
        const msg = (await resp.text()).trim();
        throw new Error(msg || 'Gagal memperbarui profil administrator');
      }
      return resp.json();
    },
    onSuccess: async () => {
      await onRefreshContext();
      setFeedback({ kind: 'ok', text: 'Profil administrator berhasil diperbarui.' });
    },
    onError: (err) => {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal menyimpan profil' });
    },
  });

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append('avatar', file);
      const resp = await fetch('/api/internal/profile/avatar', {
        method: 'POST',
        credentials: 'same-origin',
        body: fd,
      });
      if (!resp.ok) throw new Error((await resp.text()).trim() || 'Gagal mengunggah avatar');
      const data = (await resp.json()) as { avatarUrl?: string };
      if (data.avatarUrl) setAvatarUrl(data.avatarUrl);
      await onRefreshContext();
      setFeedback({ kind: 'ok', text: 'Foto profil administrator diperbarui.' });
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal mengunggah avatar' });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      <section className="rounded-md border border-neutral-200 bg-white p-5 lg:col-span-7">
        <div className="border-b border-neutral-100 pb-3">
          <h2 className="text-sm font-bold text-neutral-900">Informasi Pribadi Administrator</h2>
          <p className="text-xs text-neutral-500">
            Perubahan hak akses atau kredensial dikelola secara terpusat melalui penyedia identitas, bukan dari formulir profil.
          </p>
        </div>

        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            setFeedback(null);
            saveMut.mutate();
          }}
          className="mt-4 space-y-4"
        >
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border border-neutral-200 bg-[var(--primary-subtle)] text-[var(--primary)]">
              {avatarUrl ? (
                <img src={avatarUrl} alt={fullName} className="h-full w-full object-cover" />
              ) : (
                <User className="h-6 w-6" aria-hidden="true" />
              )}
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:border-[var(--primary)]">
              <Upload className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
              {uploading ? 'Mengunggah...' : 'Unggah Foto (JPG/PNG)'}
              <input
                type="file"
                accept="image/png, image/jpeg, image/jpg"
                disabled={uploading}
                onChange={(e) => void handleAvatarUpload(e.target.files?.[0])}
                className="sr-only"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-neutral-700">
              Nama Lengkap *
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
              />
            </label>
            <label className="block text-xs font-semibold text-neutral-700">
              Email Dinas Resmi
              <input
                readOnly
                value={profile?.email || identity.email}
                className="mt-1 w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-600"
              />
            </label>
            <label className="block text-xs font-semibold text-neutral-700">
              NIP / ID Pegawai (Opsional)
              <input
                value={employeeNumber}
                onChange={(e) => setEmployeeNumber(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
              />
            </label>
            <label className="block text-xs font-semibold text-neutral-700">
              Jabatan
              <input
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
              />
            </label>
            <label className="block text-xs font-semibold text-neutral-700 sm:col-span-2">
              Telepon Resmi Dinas
              <input
                value={officialPhone}
                onChange={(e) => setOfficialPhone(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
              />
            </label>
          </div>

          {feedback && (
            <div role={feedback.kind === 'err' ? 'alert' : 'status'} className={`rounded-lg border px-3 py-2 text-xs font-medium ${feedback.kind === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`}>
              {feedback.text}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saveMut.isPending}
              className="rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
            >
              {saveMut.isPending ? 'Menyimpan...' : 'Simpan Perubahan Profil'}
            </button>
          </div>
        </form>
      </section>

      <aside className="space-y-4 lg:col-span-5">
        <section className="rounded-md border border-neutral-200 bg-white p-5 text-xs">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-neutral-900">
            <ShieldCheck className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
            Wewenang & Lingkup Administratif (Baca Saja)
          </h2>
          <dl className="mt-3 space-y-2.5">
            <div className="flex justify-between gap-2 border-b border-neutral-100 pb-1.5">
              <dt className="text-neutral-500">ID Subjek Staf</dt>
              <dd className="font-mono text-[11px] text-neutral-800">{identity.subject}</dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-neutral-100 pb-1.5">
              <dt className="text-neutral-500">Peran Aktif</dt>
              <dd className="font-semibold text-[var(--primary)]">{(identity.roles || ['admin']).join(', ')}</dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-neutral-100 pb-1.5">
              <dt className="text-neutral-500">Status Akun</dt>
              <dd><ResourceStatusBadge status={profile?.accountStatus || 'active'} /></dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-neutral-100 pb-1.5">
              <dt className="text-neutral-500">Wilayah Administratif</dt>
              <dd className="font-semibold text-neutral-900">{municipalityName}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-neutral-500">Unit Organisasi</dt>
              <dd className="font-semibold text-neutral-900">{profile?.agencyLabel || 'Administrasi Sistem Pusat'}</dd>
            </div>
          </dl>
        </section>
      </aside>
    </div>
  );
}
