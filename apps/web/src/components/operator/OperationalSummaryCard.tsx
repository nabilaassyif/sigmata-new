import type { LucideIcon } from 'lucide-react';
import { ArrowUpRight } from 'lucide-react';
import { AnimatedNumber } from '../ui/motion';

interface OperationalSummaryCardProps {
  title: string;
  count: number;
  subtitle: string;
  Icon: LucideIcon;
  tone: 'teal' | 'amber' | 'rose' | 'sky' | 'indigo' | 'orange' | 'purple' | 'emerald';
  onClick: () => void;
  variant?: 'card' | 'strip';
}

const TONE_STYLE: Record<
  OperationalSummaryCardProps['tone'],
  { border: string; countColor: string; subColor: string }
> = {
  rose: {
    border: 'border-[var(--danger-border)] hover:border-[var(--danger)]',
    countColor: 'text-[var(--danger)]',
    subColor: 'text-[var(--danger)]',
  },
  orange: {
    border: 'border-[var(--warning-border)] hover:border-[var(--warning)]',
    countColor: 'text-[var(--warning)]',
    subColor: 'text-[var(--warning)]',
  },
  amber: {
    border: 'border-[var(--warning-border)] hover:border-[var(--warning)]',
    countColor: 'text-[var(--warning)]',
    subColor: 'text-[var(--ink-secondary)]',
  },
  teal: {
    border: 'border-[var(--border)] hover:border-[var(--primary)]',
    countColor: 'text-[var(--primary)]',
    subColor: 'text-[var(--primary)]',
  },
  emerald: {
    border: 'border-[var(--border)] hover:border-[var(--success)]',
    countColor: 'text-[var(--success)]',
    subColor: 'text-[var(--success)]',
  },
  sky: {
    border: 'border-[var(--border)] hover:border-[var(--primary)]',
    countColor: 'text-[var(--ink)]',
    subColor: 'text-[var(--ink-secondary)]',
  },
  indigo: {
    border: 'border-[var(--border)] hover:border-[var(--primary)]',
    countColor: 'text-[var(--ink)]',
    subColor: 'text-[var(--ink-secondary)]',
  },
  purple: {
    border: 'border-[var(--border)] hover:border-[var(--primary)]',
    countColor: 'text-[var(--ink)]',
    subColor: 'text-[var(--ink-secondary)]',
  },
};

export function OperationalSummaryCard({
  title,
  count,
  subtitle,
  Icon,
  tone,
  onClick,
  variant = 'card',
}: OperationalSummaryCardProps) {
  const styles = TONE_STYLE[tone];
  const activeAlert = count > 0 && (tone === 'rose' || tone === 'orange' || tone === 'amber');

  const containerCls =
    variant === 'strip'
      ? 'group flex h-full w-full flex-col justify-between bg-[var(--surface)] px-3.5 py-3 text-left transition-colors duration-150 hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--primary)]'
      : `group flex w-full flex-col justify-between rounded-md border bg-[var(--surface)] px-3 py-2.5 text-left transition-colors duration-150 hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] ${
          activeAlert ? styles.border : 'border-[var(--border)] hover:border-[var(--primary)]'
        }`;

  return (
    <button type="button" onClick={onClick} className={containerCls}>
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 truncate text-xs font-medium text-[var(--ink-secondary)]">
          <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
          <span className="truncate">{title}</span>
        </span>
        <ArrowUpRight
          className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] transition-colors group-hover:text-[var(--primary)]"
          aria-hidden="true"
        />
      </div>

      <div className="mt-2 flex items-baseline justify-between gap-2">
        <span
          className={`font-data text-xl font-semibold tracking-tight ${
            count > 0 ? styles.countColor : 'text-[var(--ink)]'
          }`}
        >
          <AnimatedNumber value={count} />
        </span>
        <span
          className={`truncate text-[11px] ${
            count > 0 ? styles.subColor : 'text-[var(--ink-muted)]'
          }`}
        >
          {subtitle}
        </span>
      </div>
    </button>
  );
}
