import type { ReactNode } from 'react';
import { AnimatedNumber } from '../ui/motion';

interface KasiKpiCardProps {
  title: string;
  value: string | number | null;
  unit?: string;
  subtitle?: string;
  deltaPct?: number | null;
  sampleSize?: number;
  tone?: 'teal' | 'neutral' | 'amber' | 'rose' | 'emerald';
  icon?: ReactNode;
  onClick?: () => void;
  variant?: 'card' | 'strip';
}

const TONE_MAP: Record<NonNullable<KasiKpiCardProps['tone']>, string> = {
  teal: 'border-[var(--primary-border)] bg-[var(--surface)]',
  neutral: 'border-[var(--border)] bg-[var(--surface)]',
  amber: 'border-[var(--warning-border)] bg-[var(--surface)]',
  rose: 'border-[var(--danger-border)] bg-[var(--surface)]',
  emerald: 'border-[var(--success-border)] bg-[var(--surface)]',
};

const VALUE_TONE_MAP: Record<NonNullable<KasiKpiCardProps['tone']>, string> = {
  teal: 'text-[var(--primary)]',
  neutral: 'text-[var(--ink)]',
  amber: 'text-[var(--warning)]',
  rose: 'text-[var(--danger)]',
  emerald: 'text-[var(--success)]',
};

export function KasiKpiCard({
  title,
  value,
  unit,
  subtitle,
  deltaPct,
  sampleSize,
  tone = 'neutral',
  icon,
  onClick,
  variant = 'card',
}: KasiKpiCardProps) {
  const isEmpty = value === null || value === undefined;
  const isNumeric = !isEmpty && typeof value === 'number' && Number.isFinite(value);
  const formatted = isEmpty
    ? 'Belum ada data'
    : typeof value === 'number'
      ? `${value.toLocaleString('id-ID')}${unit ? ` ${unit}` : ''}`
      : `${value}${unit ? ` ${unit}` : ''}`;

  const body = (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[11.5px] font-medium text-[var(--ink-secondary)]">
          {title}
        </span>
        {icon && <span className="shrink-0 text-[var(--ink-muted)]">{icon}</span>}
      </div>
      <div
        className={`leading-tight tracking-tight ${
          isEmpty
            ? 'text-xs font-medium text-[var(--ink-muted)]'
            : `font-data text-xl font-semibold ${VALUE_TONE_MAP[tone]}`
        }`}
      >
        {isNumeric ? (
          <AnimatedNumber
            value={value as number}
            decimals={Number.isInteger(value) ? 0 : 1}
            suffix={unit ? ` ${unit}` : ''}
          />
        ) : (
          formatted
        )}
      </div>
      {(subtitle || deltaPct !== undefined || sampleSize !== undefined) && (
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--ink-secondary)]">
          {deltaPct !== null && deltaPct !== undefined && (
            <span
              className={`font-data rounded border px-1 py-0 text-[10.5px] font-medium ${
                deltaPct > 0
                  ? 'border-[var(--warning-border)] bg-[var(--warning-subtle)] text-[var(--warning)]'
                  : deltaPct < 0
                    ? 'border-[var(--success-border)] bg-[var(--success-subtle)] text-[var(--success)]'
                    : 'border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]'
              }`}
            >
              {deltaPct > 0 ? `+${deltaPct}%` : `${deltaPct}%`} vs lalu
            </span>
          )}
          {sampleSize !== undefined && (
            <span className="font-data text-[var(--ink-muted)]">n={sampleSize}</span>
          )}
          {subtitle && <span className="truncate text-[var(--ink-muted)]">{subtitle}</span>}
        </div>
      )}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={
          variant === 'strip'
            ? 'h-full w-full bg-[var(--surface)] px-3.5 py-3 text-left transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--primary)]'
            : `w-full rounded-md border px-3 py-2.5 text-left transition-colors hover:border-[var(--primary)] hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] ${TONE_MAP[tone]}`
        }
      >
        {body}
      </button>
    );
  }

  return (
    <div
      className={
        variant === 'strip'
          ? 'h-full bg-[var(--surface)] px-3.5 py-3'
          : `rounded-md border px-3 py-2.5 ${TONE_MAP[tone]}`
      }
    >
      {body}
    </div>
  );
}

export function formatKasiMetric(value: number | null | undefined, suffix = ''): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return 'Belum ada data';
  }
  return `${value.toLocaleString('id-ID', { maximumFractionDigits: 1 })}${suffix}`;
}
