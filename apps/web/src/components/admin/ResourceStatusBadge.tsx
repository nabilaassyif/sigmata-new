import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  FileEdit,
  HelpCircle,
  PauseCircle,
  XCircle,
} from 'lucide-react';

export type BadgeTone =
  | 'active'
  | 'inactive'
  | 'draft'
  | 'published'
  | 'superseded'
  | 'archived'
  | 'operational'
  | 'degraded'
  | 'unavailable'
  | 'unknown'
  | 'stale'
  | 'partial'
  | 'failed'
  | 'success';

interface ResourceStatusBadgeProps {
  status: string;
  label?: string;
}

export function ResourceStatusBadge({ status, label }: ResourceStatusBadgeProps) {
  const norm = status.toLowerCase();

  let classes = 'border-neutral-200 bg-neutral-100 text-neutral-700';
  let Icon = HelpCircle;
  let defaultLabel = label || status;

  if (norm === 'active' || norm === 'aktif' || norm === 'operational' || norm === 'operasional' || norm === 'synced' || norm === 'success') {
    classes = 'border-emerald-200 bg-emerald-50 text-emerald-800';
    Icon = CheckCircle2;
    defaultLabel =
      label ||
      (norm === 'operational'
        ? 'Operasional'
        : norm === 'synced'
          ? 'Tersinkron'
          : norm === 'success'
            ? 'Berhasil'
            : 'Aktif');
  } else if (norm === 'published' || norm === 'dipublikasikan' || norm === 'verified') {
    classes = 'border-[#b3e0e0] bg-[#e6f5f5] text-[#005f5f]';
    Icon = CheckCircle2;
    defaultLabel = label || 'Dipublikasikan';
  } else if (norm === 'draft' || norm === 'pending_onboarding') {
    classes = 'border-sky-200 bg-sky-50 text-sky-800';
    Icon = FileEdit;
    defaultLabel = label || (norm === 'draft' ? 'Draft' : 'Menunggu Profil');
  } else if (norm === 'degraded' || norm === 'terdegradasi' || norm === 'partial' || norm === 'parsial' || norm === 'stale' || norm === 'usang') {
    classes = 'border-amber-200 bg-amber-50 text-amber-800';
    Icon = norm === 'stale' || norm === 'usang' ? Clock : AlertTriangle;
    defaultLabel =
      label ||
      (norm === 'degraded'
        ? 'Terdegradasi'
        : norm === 'partial'
          ? 'Parsial'
          : norm === 'stale'
            ? 'Usang'
            : status);
  } else if (
    norm === 'inactive' ||
    norm === 'nonaktif' ||
    norm === 'deactivated' ||
    norm === 'superseded' ||
    norm === 'archived'
  ) {
    classes = 'border-neutral-300 bg-neutral-100 text-neutral-700';
    Icon = norm === 'archived' || norm === 'superseded' ? Archive : PauseCircle;
    defaultLabel =
      label ||
      (norm === 'superseded'
        ? 'Digantikan'
        : norm === 'archived'
          ? 'Diarsipkan'
          : 'Nonaktif');
  } else if (norm === 'unavailable' || norm === 'failed' || norm === 'failure' || norm === 'tidak tersedia') {
    classes = 'border-rose-200 bg-rose-50 text-rose-800';
    Icon = XCircle;
    defaultLabel = label || (norm === 'unavailable' ? 'Tidak Tersedia' : 'Gagal');
  } else if (norm === 'unknown' || norm === 'tidak diketahui') {
    classes = 'border-neutral-200 bg-neutral-50 text-neutral-600';
    Icon = HelpCircle;
    defaultLabel = label || 'Tidak Diketahui';
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${classes}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{defaultLabel}</span>
    </span>
  );
}
