import type { ReactNode } from 'react';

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
}

const TONE_MAP: Record<NonNullable<KasiKpiCardProps['tone']>, string> = {
  teal: 'border-[#007a7a]/20 bg-white',
  neutral: 'border-neutral-200 bg-white',
  amber: 'border-amber-200 bg-amber-50/40',
  rose: 'border-rose-200 bg-rose-50/50',
  emerald: 'border-emerald-200 bg-emerald-50/40',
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
}: KasiKpiCardProps) {
  const isEmpty = value === null || value === undefined;
  const formatted = isEmpty
    ? 'Belum ada data'
    : typeof value === 'number'
      ? `${value.toLocaleString('id-ID')}${unit ? ` ${unit}` : ''}`
      : `${value}${unit ? ` ${unit}` : ''}`;

  const body = (
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
          {title}
        </div>
        <div
          className={`mt-1.5 font-bold tracking-tight ${
            isEmpty ? 'text-sm text-neutral-400' : 'text-2xl text-neutral-900'
          }`}
        >
          {formatted}
        </div>
        {(subtitle || deltaPct !== undefined || sampleSize !== undefined) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-neutral-600">
            {deltaPct !== null && deltaPct !== undefined && (
              <span
                className={`rounded-full px-1.5 py-0.5 font-semibold ${
                  deltaPct > 0
                    ? 'bg-amber-100 text-amber-800'
                    : deltaPct < 0
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-neutral-100 text-neutral-700'
                }`}
              >
                {deltaPct > 0 ? `+${deltaPct}%` : `${deltaPct}%`} vs periode lalu
              </span>
            )}
            {sampleSize !== undefined && (
              <span className="text-neutral-500">n = {sampleSize}</span>
            )}
            {subtitle && <span className="text-neutral-500">{subtitle}</span>}
          </div>
        )}
      </div>
      {icon && (
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#007a7a]/10 text-[#007a7a]">
          {icon}
        </div>
      )}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`w-full rounded-xl border p-4 text-left shadow-xs transition hover:border-[#007a7a]/50 hover:shadow-sm ${TONE_MAP[tone]}`}
      >
        {body}
      </button>
    );
  }

  return <div className={`rounded-xl border p-4 shadow-xs ${TONE_MAP[tone]}`}>{body}</div>;
}

export function formatKasiMetric(value: number | null | undefined, suffix = ''): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return 'Belum ada data';
  }
  return `${value.toLocaleString('id-ID', { maximumFractionDigits: 1 })}${suffix}`;
}
