import type { LucideIcon } from 'lucide-react';
import { ArrowUpRight } from 'lucide-react';

interface OperationalSummaryCardProps {
  title: string;
  count: number;
  subtitle: string;
  Icon: LucideIcon;
  tone: 'teal' | 'amber' | 'rose' | 'sky' | 'indigo' | 'orange' | 'purple' | 'emerald';
  onClick: () => void;
}

const TONE_MAP: Record<OperationalSummaryCardProps['tone'], { iconWrap: string; badge: string }> = {
  teal: { iconWrap: 'bg-[#e6f5f5] text-[#007a7a]', badge: 'text-[#007a7a]' },
  amber: { iconWrap: 'bg-amber-50 text-amber-800', badge: 'text-amber-800' },
  rose: { iconWrap: 'bg-rose-50 text-rose-700', badge: 'text-rose-700' },
  sky: { iconWrap: 'bg-sky-50 text-sky-700', badge: 'text-sky-700' },
  indigo: { iconWrap: 'bg-indigo-50 text-indigo-700', badge: 'text-indigo-700' },
  orange: { iconWrap: 'bg-orange-50 text-orange-800', badge: 'text-orange-800' },
  purple: { iconWrap: 'bg-purple-50 text-purple-700', badge: 'text-purple-700' },
  emerald: { iconWrap: 'bg-emerald-50 text-emerald-700', badge: 'text-emerald-700' },
};

export function OperationalSummaryCard({
  title,
  count,
  subtitle,
  Icon,
  tone,
  onClick,
}: OperationalSummaryCardProps) {
  const styles = TONE_MAP[tone];

  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full flex-col justify-between rounded-xl border border-neutral-200 bg-white p-3.5 text-left shadow-2xs transition hover:border-[#007a7a] hover:bg-[#f9fcfc] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007a7a]"
    >
      <div className="flex items-start justify-between gap-2">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${styles.iconWrap}`}>
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <ArrowUpRight
          className="h-3.5 w-3.5 text-neutral-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#007a7a]"
          aria-hidden="true"
        />
      </div>

      <div className="mt-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-2xl font-bold tracking-tight text-neutral-900">
            {count.toLocaleString('id-ID')}
          </span>
        </div>
        <div className="mt-0.5 text-xs font-bold text-neutral-800">{title}</div>
        <div className={`mt-0.5 text-[11px] font-medium ${count > 0 ? styles.badge : 'text-neutral-500'}`}>
          {subtitle}
        </div>
      </div>
    </button>
  );
}
