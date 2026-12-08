import type { ComponentType, ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';

export type SemanticTone = 'neutral' | 'primary' | 'danger' | 'warning' | 'success' | 'info';

const CHIP_TONE_CLASSES: Record<SemanticTone, string> = {
  neutral: 'border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]',
  primary: 'border-[var(--primary-border)] bg-[var(--primary-subtle)] text-[var(--primary)]',
  danger: 'border-[var(--danger-border)] bg-[var(--danger-subtle)] text-[var(--danger)]',
  warning: 'border-[var(--warning-border)] bg-[var(--warning-subtle)] text-[var(--warning)]',
  success: 'border-[var(--success-border)] bg-[var(--success-subtle)] text-[var(--success)]',
  info: 'border-[var(--info-border)] bg-[var(--info-subtle)] text-[var(--info)]',
};

const PANEL_TONE_CLASSES: Record<SemanticTone, string> = {
  neutral: 'border-[var(--border)] bg-[var(--surface)]',
  primary: 'border-[var(--primary-border)] bg-[var(--primary-subtle)]',
  danger: 'border-[var(--danger-border)] bg-[var(--danger-subtle)]',
  warning: 'border-[var(--warning-border)] bg-[var(--warning-subtle)]',
  success: 'border-[var(--success-border)] bg-[var(--success-subtle)]',
  info: 'border-[var(--info-border)] bg-[var(--info-subtle)]',
};

export function OpsPanel({
  title,
  description,
  actions,
  tone = 'neutral',
  noPadding = false,
  className,
  children,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  tone?: SemanticTone;
  noPadding?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        'rounded-md border transition-colors',
        PANEL_TONE_CLASSES[tone],
        !noPadding && 'p-3.5',
        className
      )}
    >
      {(title || actions) && (
        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-2',
            noPadding ? 'border-b border-[var(--border)] px-3.5 py-2.5' : 'mb-3'
          )}
        >
          <div className="min-w-0">
            {title && (
              <h2 className="truncate text-[13px] font-semibold text-[var(--ink)]">{title}</h2>
            )}
            {description && (
              <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">{description}</p>
            )}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function StatusChip({
  tone = 'neutral',
  Icon,
  label,
  mono = false,
  className,
}: {
  tone?: SemanticTone;
  Icon?: ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  label: ReactNode;
  mono?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium leading-4 whitespace-nowrap',
        CHIP_TONE_CLASSES[tone],
        mono && 'font-data',
        className
      )}
    >
      {Icon && <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />}
      <span>{label}</span>
    </span>
  );
}

export function MetricTile({
  label,
  value,
  unit,
  meta,
  tone = 'neutral',
  Icon,
  onClick,
  active = false,
}: {
  label: string;
  value: string | number | null;
  unit?: string;
  meta?: ReactNode;
  tone?: SemanticTone;
  Icon?: ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  onClick?: () => void;
  active?: boolean;
}) {
  const isEmpty = value === null || value === undefined;
  const display = isEmpty
    ? 'Belum ada data'
    : typeof value === 'number'
      ? `${value.toLocaleString('id-ID')}${unit ? ` ${unit}` : ''}`
      : `${value}${unit ? ` ${unit}` : ''}`;

  const valueTone =
    isEmpty
      ? 'text-xs font-medium text-[var(--ink-muted)]'
      : tone === 'danger'
        ? 'text-lg font-semibold text-[var(--danger)] font-data'
        : tone === 'warning'
          ? 'text-lg font-semibold text-[var(--warning)] font-data'
          : tone === 'success'
            ? 'text-lg font-semibold text-[var(--success)] font-data'
            : tone === 'primary'
              ? 'text-lg font-semibold text-[var(--primary)] font-data'
              : 'text-lg font-semibold text-[var(--ink)] font-data';

  const content = (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-1.5">
        <span className="truncate text-[11.5px] font-medium text-[var(--ink-secondary)]">
          {label}
        </span>
        {Icon && (
          <Icon
            className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]"
            aria-hidden="true"
          />
        )}
      </div>
      <div className={cn('leading-tight tracking-tight', valueTone)}>{display}</div>
      {meta && <div className="text-[11px] text-[var(--ink-muted)]">{meta}</div>}
    </div>
  );

  const baseClass = cn(
    'rounded-md border px-3 py-2.5 text-left transition-colors duration-150',
    active
      ? 'border-[var(--primary)] bg-[var(--primary-subtle)]'
      : tone === 'danger'
        ? 'border-[var(--danger-border)] bg-[var(--surface)]'
        : tone === 'warning'
          ? 'border-[var(--warning-border)] bg-[var(--surface)]'
          : 'border-[var(--border)] bg-[var(--surface)]',
    onClick &&
      'w-full cursor-pointer hover:border-[var(--primary)] hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]'
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={baseClass}>
        {content}
      </button>
    );
  }
  return <div className={baseClass}>{content}</div>;
}

export function SkeletonRows({ rows = 6 }: { rows?: number }) {
  return (
    <div
      className="divide-y divide-[var(--border)] rounded-md border border-[var(--border)] bg-[var(--surface)]"
      aria-busy="true"
      aria-label="Memuat data"
    >
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex h-10 items-center gap-3 px-3">
          <div className="h-3 w-20 animate-pulse-subtle rounded bg-[var(--surface-hover)]" />
          <div className="h-3 flex-1 animate-pulse-subtle rounded bg-[var(--surface-hover)]" />
          <div className="h-3 w-24 animate-pulse-subtle rounded bg-[var(--surface-hover)]" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-6 py-8 text-center">
      <p className="text-[13px] font-semibold text-[var(--ink)]">{title}</p>
      {description && (
        <p className="mx-auto mt-1 max-w-md text-xs text-[var(--ink-secondary)]">{description}</p>
      )}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-3 inline-flex h-8 items-center gap-1.5 rounded bg-[var(--primary)] px-3 text-xs font-medium text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)]"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function ErrorBanner({
  title = 'Gagal Memuat Data',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--danger-border)] bg-[var(--danger-subtle)] px-3.5 py-2.5 text-xs text-[var(--danger)]"
    >
      <div>
        <span className="font-semibold">{title}:</span> <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex h-7 items-center gap-1.5 rounded border border-[var(--danger-border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--danger)] hover:bg-[var(--surface-hover)]"
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          Muat Ulang
        </button>
      )}
    </div>
  );
}
