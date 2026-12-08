import { useEffect, useState, type FormEvent } from 'react';
import { Bell, Lock, Save, ShieldCheck, User } from 'lucide-react';
import type {
  GovernmentOperatorProfile,
  OperatorNotificationPreferences,
} from '../../api/operator';
import type { StaffActorScope } from '../../api/lifecycle';
import { operatorApi } from '../../api/operator';

interface OperatorProfileFormProps {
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
  onSaved: () => void;
}

const DEFAULT_PREFS: OperatorNotificationPreferences = {
  inApp: true,
  slaAlerts: true,
  rfiAlerts: true,
  chatAlerts: true,
  opdReturnAlerts: true,
};

export function OperatorProfileForm({
  profile,
  identity,
  actorScope,
  municipalityName,
  onSaved,
}: OperatorProfileFormProps) {
  const [fullName, setFullName] = useState(profile?.fullName || identity.name || '');
  const [position, setPosition] = useState(profile?.position || '');
  const [phone, setPhone] = useState(profile?.officialPhoneNumber || '');
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatarUrl || '');
  const [prefs, setPrefs] = useState<OperatorNotificationPreferences>(
    profile?.notificationPreferences || DEFAULT_PREFS
  );
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.fullName || identity.name || '');
    setPosition(profile.position || '');
    setPhone(profile.officialPhoneNumber || '');
    setAvatarUrl(profile.avatarUrl || '');
    setPrefs(profile.notificationPreferences || DEFAULT_PREFS);
  }, [profile, identity.name]);

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingAvatar(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append('avatar', file);
      const resp = await fetch('/api/internal/profile/avatar', {
        method: 'POST',
        credentials: 'same-origin',
        body: formData,
      });
      if (!resp.ok) {
        throw new Error((await resp.text()).trim() || 'Gagal mengunggah foto profil');
      }
      const data = await resp.json();
      if (data.avatarUrl) setAvatarUrl(data.avatarUrl);
      setFeedback({ kind: 'ok', text: 'Foto profil berhasil diperbarui.' });
      onSaved();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunggah foto profil.',
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      await operatorApi.updateProfile({
        fullName: fullName.trim(),
        email: profile?.email || identity.email,
        employeeNumber: profile?.employeeNumber || null,
        agencyId: '',
        municipalityCode: profile?.municipalityCode || actorScope.municipalityCode || '36.71',
        departmentId: null,
        position: position.trim() || null,
        officialPhoneNumber: phone.trim() || null,
        avatarUrl: avatarUrl || null,
        accountStatus: profile?.accountStatus || 'active',
        notificationPreferences: prefs,
      });
      setFeedback({ kind: 'ok', text: 'Perubahan profil dan preferensi notifikasi disimpan.' });
      onSaved();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan profil.',
      });
    } finally {
      setSaving(false);
    }
  };

  const prefItems: Array<{ key: keyof OperatorNotificationPreferences; label: string }> = [
    { key: 'inApp', label: 'Notifikasi di dalam aplikasi portal operator' },
    { key: 'slaAlerts', label: 'Peringatan laporan mendekati atau melewati SLA' },
    { key: 'rfiAlerts', label: 'Pemberitahuan jawaban RFI dari pelapor' },
    { key: 'chatAlerts', label: 'Pemberitahuan pesan masuk belum dibalas' },
    { key: 'opdReturnAlerts', label: 'Pemberitahuan pengembalian penugasan oleh OPD' },
  ];

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-5 rounded-md border border-neutral-200 bg-white p-5"
    >
      {/* Authoritative Read-Only Identity & Scope */}
      <div className="space-y-3 border-b border-neutral-100 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-neutral-900">
            <ShieldCheck className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
            Identitas &amp; Wewenang Akun Petugas
          </h2>
          <span className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-0.5 text-[11px] font-semibold text-neutral-600">
            <Lock className="h-3 w-3" aria-hidden="true" /> Dikelola Administrasi Sistem
          </span>
        </div>

        <div className="grid gap-3 rounded-md border border-neutral-200 bg-[var(--surface-subtle)] p-3.5 text-xs sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <div className="text-[11px] text-neutral-500">ID / NIP Pegawai</div>
            <div className="mt-0.5 font-mono font-bold text-neutral-900">
              {profile?.employeeNumber || '-'}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-neutral-500">Email Dinas</div>
            <div className="mt-0.5 font-semibold text-neutral-900">
              {profile?.email || identity.email}
              {identity.emailVerified && (
                <span className="ml-1.5 text-[10.5px] font-bold text-emerald-700">(Terverifikasi)</span>
              )}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-neutral-500">Peran &amp; Status Akun</div>
            <div className="mt-0.5 font-bold text-[var(--primary)]">
              Operator Pusat • {profile?.accountStatus || 'active'}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-neutral-500">Wilayah Penugasan</div>
            <div className="mt-0.5 font-semibold text-neutral-900">
              {municipalityName} ({profile?.municipalityCode || actorScope.municipalityCode})
            </div>
          </div>
          <div>
            <div className="text-[11px] text-neutral-500">Unit Organisasi</div>
            <div className="mt-0.5 font-semibold text-neutral-900">
              {profile?.agencyLabel || 'Pusat Layanan Pengaduan Daerah'}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-neutral-500">ID Subjek Akun</div>
            <div className="mt-0.5 truncate font-mono text-[11px] text-neutral-600">
              {identity.subject}
            </div>
          </div>
        </div>
      </div>

      {/* Permitted Editable Profile Fields */}
      <div className="space-y-4">
        <h3 className="text-sm font-bold text-neutral-900">Informasi yang Dapat Diperbarui</h3>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-xs font-semibold text-neutral-700">
            Nama Lengkap *
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs focus:border-[var(--primary)] focus:outline-none"
            />
          </label>

          <label className="block text-xs font-semibold text-neutral-700">
            Jabatan Operasional
            <input
              type="text"
              value={position}
              onChange={(e) => setPosition(e.target.value)}
              placeholder="Contoh: Operator Verifikator Pengaduan"
              className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs focus:border-[var(--primary)] focus:outline-none"
            />
          </label>

          <label className="block text-xs font-semibold text-neutral-700">
            Nomor Telepon Resmi Dinas
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="(021) 555-xxxx"
              className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs focus:border-[var(--primary)] focus:outline-none"
            />
          </label>

          <div className="text-xs font-semibold text-neutral-700">
            Foto Profil (JPEG/PNG, maks 5 MB)
            <div className="mt-1.5 flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-neutral-300 bg-[var(--primary-subtle)] text-[var(--primary)]">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="Foto profil" className="h-full w-full object-cover" />
                ) : (
                  <User className="h-5 w-5" />
                )}
              </div>
              <input
                type="file"
                accept="image/png, image/jpeg, image/jpg"
                disabled={uploadingAvatar}
                onChange={(e) => void handleAvatarUpload(e.target.files?.[0])}
                className="text-xs file:mr-2 file:rounded file:border-0 file:bg-[var(--primary-subtle)] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[var(--primary)] hover:file:bg-[var(--surface-hover)]"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Notification Preferences */}
      <div className="space-y-2.5 border-t border-neutral-100 pt-4">
        <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-neutral-900">
          <Bell className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
          Preferensi Notifikasi Operasional
        </h3>
        <div className="grid gap-2 sm:grid-cols-2">
          {prefItems.map((item) => (
            <label
              key={String(item.key)}
              className="flex cursor-pointer items-center gap-2 rounded-lg border border-neutral-200 px-3 py-2 text-xs text-neutral-800 hover:bg-neutral-50"
            >
              <input
                type="checkbox"
                checked={prefs[item.key]}
                onChange={(e) =>
                  setPrefs((prev) => ({ ...prev, [item.key]: e.target.checked }))
                }
              />
              <span>{item.label}</span>
            </label>
          ))}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
            feedback.kind === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-rose-300 bg-rose-50 text-rose-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-55"
        >
          <Save className="h-3.5 w-3.5" aria-hidden="true" />
          {saving ? 'Menyimpan...' : 'Simpan Perubahan Profil'}
        </button>
      </div>
    </form>
  );
}
