import type { ComponentType } from 'react';
import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';

interface AdminSummaryCardProps {
  title: string;
  value: number | string;
  subtitle: string;
  to: string;
  Icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  highlight?: 'default' | 'teal' | 'amber';
}

export function AdminSummaryCard({
  title,
  value,
  subtitle,
  to,
  Icon,
  highlight = 'default',
}: AdminSummaryCardProps) {
  const accent =
    highlight === 'teal'
      ? 'border-[var(--primary-border)] hover:border-[var(--primary)]'
      : highlight === 'amber'
        ? 'border-[var(--warning-border)] hover:border-[var(--warning)]'
        : 'border-[var(--border)] hover:border-[var(--primary)]';

  return (
    <Link
      to={to}
      className={`group flex flex-col justify-between rounded-md border bg-[var(--surface)] px-3.5 py-2.5 transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] ${accent}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-medium text-[var(--ink-secondary)]">{title}</span>
        <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
      </div>

      <p className="font-data mt-1 text-xl font-semibold tracking-tight text-[var(--ink)]">
        {value}
      </p>

      <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-1.5 text-[11px] text-[var(--ink-muted)]">
        <span className="truncate">{subtitle}</span>
        <ArrowRight
          className="h-3 w-3 shrink-0 text-[var(--ink-muted)] transition-colors group-hover:text-[var(--primary)]"
          aria-hidden="true"
        />
      </div>
    </Link>
  );
}
