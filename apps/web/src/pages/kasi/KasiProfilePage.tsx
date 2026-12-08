import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ShieldCheck, Upload, User } from 'lucide-react';
import type { GovernmentOperatorProfile } from '../../api/operator';
import type { StaffActorScope } from '../../api/lifecycle';
import { ResourceStatusBadge } from '../../components/admin/ResourceStatusBadge';

interface KasiProfilePageProps {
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

export function KasiProfilePage({
  profile,
  identity,
  actorScope,
  municipalityName,
  onRefreshContext,
}: KasiProfilePageProps) {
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
        throw new Error(msg || 'Gagal memperbarui profil Kepala Seksi');
      }
      return resp.json();
    },
    onSuccess: async () => {
      setFeedback({ kind: 'ok', text: 'Profil Kepala Seksi (Kasi) berhasil diperbarui.' });
      await onRefreshContext();
    },
    onError: (err) => {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui profil.',
      });
    },
  });

  const handleAvatarUpload = async (file: File) => {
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
      if (!resp.ok) {
        throw new Error((await resp.text()).trim() || 'Gagal mengunggah avatar');
      }
      const data = (await resp.json()) as { avatarUrl: string };
      setAvatarUrl(data.avatarUrl);
      setFeedback({
        kind: 'ok',
        text: 'Foto profil berhasil diunggah. Simpan perubahan untuk menerapkan.',
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunggah avatar',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    saveMut.mutate();
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="rounded-md border border-neutral-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 pb-4">
          <div className="flex items-center gap-3">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={fullName}
                className="h-14 w-14 rounded-full border border-neutral-200 object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--primary)] text-white">
                <User className="h-6 w-6" />
              </div>
            )}
            <div>
              <h2 className="text-base font-bold text-neutral-900">
                {profile?.fullName || identity.name || 'Kepala Seksi'}
              </h2>
              <p className="text-xs text-neutral-500">
                {profile?.email || identity.email} · {municipalityName}
              </p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                <ResourceStatusBadge status="active" label="Kepala Seksi (Supervisi)" />
                <ResourceStatusBadge status="published" label="Cakupan Pemda Terikat" />
              </div>
            </div>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50">
            <Upload className="h-3.5 w-3.5" />
            {uploading ? 'Mengunggah...' : 'Unggah Foto'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              disabled={uploading}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleAvatarUpload(f);
              }}
            />
          </label>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="kasi-profile-full-name" className="mb-1 block text-xs font-semibold text-neutral-700">
                Nama Lengkap *
              </label>
              <input
                id="kasi-profile-full-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-[var(--primary)] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="kasi-profile-employee-number" className="mb-1 block text-xs font-semibold text-neutral-700">
                NIP / Nomor Pegawai
              </label>
              <input
                id="kasi-profile-employee-number"
                type="text"
                value={employeeNumber}
                onChange={(e) => setEmployeeNumber(e.target.value)}
                placeholder="NIP / Kode Kepegawaian"
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-[var(--primary)] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="kasi-profile-position" className="mb-1 block text-xs font-semibold text-neutral-700">
                Jabatan Struktural
              </label>
              <input
                id="kasi-profile-position"
                type="text"
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                placeholder="Kepala Seksi Layanan Pengaduan"
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-[var(--primary)] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="kasi-profile-official-phone" className="mb-1 block text-xs font-semibold text-neutral-700">
                Telepon Dinas
              </label>
              <input
                id="kasi-profile-official-phone"
                type="text"
                value={officialPhone}
                onChange={(e) => setOfficialPhone(e.target.value)}
                placeholder="021-..."
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-[var(--primary)] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-md border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-700">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
            <div>
              <div>
                <strong>Peran Keycloak Aktif:</strong>{' '}
                <span className="font-mono">{(actorScope.roles || []).join(', ')}</span>
              </div>
              <div className="mt-0.5 text-[11px] text-neutral-500">
                Kontrol ketersediaan antrean tiket operator tidak berlaku untuk peran Kepala Seksi.
              </div>
            </div>
          </div>

          {feedback && (
            <div
              className={`rounded-lg px-3 py-2 text-xs font-medium ${
                feedback.kind === 'ok'
                  ? 'bg-emerald-50 text-emerald-800'
                  : 'bg-rose-50 text-rose-800'
              }`}
            >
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
      </div>
    </div>
  );
}
