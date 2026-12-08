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

  let classes =
    'border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]';
  let Icon = HelpCircle;
  let defaultLabel = label || status;

  if (
    norm === 'active' ||
    norm === 'aktif' ||
    norm === 'operational' ||
    norm === 'operasional' ||
    norm === 'synced' ||
    norm === 'success'
  ) {
    classes =
      'border-[var(--success-border)] bg-[var(--success-subtle)] text-[var(--success)]';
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
    classes =
      'border-[var(--primary-border)] bg-[var(--primary-subtle)] text-[var(--primary)]';
    Icon = CheckCircle2;
    defaultLabel = label || 'Dipublikasikan';
  } else if (norm === 'draft' || norm === 'pending_onboarding') {
    classes = 'border-[var(--info-border)] bg-[var(--info-subtle)] text-[var(--info)]';
    Icon = FileEdit;
    defaultLabel = label || (norm === 'draft' ? 'Draft' : 'Menunggu Profil');
  } else if (
    norm === 'degraded' ||
    norm === 'terdegradasi' ||
    norm === 'partial' ||
    norm === 'parsial' ||
    norm === 'stale' ||
    norm === 'usang'
  ) {
    classes =
      'border-[var(--warning-border)] bg-[var(--warning-subtle)] text-[var(--warning)]';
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
    classes =
      'border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]';
    Icon = norm === 'archived' || norm === 'superseded' ? Archive : PauseCircle;
    defaultLabel =
      label ||
      (norm === 'superseded'
        ? 'Digantikan'
        : norm === 'archived'
          ? 'Diarsipkan'
          : 'Nonaktif');
  } else if (
    norm === 'unavailable' ||
    norm === 'tidak_tersedia' ||
    norm === 'failed' ||
    norm === 'gagal' ||
    norm === 'error'
  ) {
    classes = 'border-[var(--danger-border)] bg-[var(--danger-subtle)] text-[var(--danger)]';
    Icon = XCircle;
    defaultLabel = label || (norm === 'unavailable' ? 'Tidak Tersedia' : 'Gagal');
  } else if (norm === 'unknown') {
    classes =
      'border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--ink-muted)]';
    Icon = HelpCircle;
    defaultLabel = label || 'Tidak Diketahui';
  }

  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] font-medium ${classes}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{defaultLabel}</span>
    </span>
  );
}
