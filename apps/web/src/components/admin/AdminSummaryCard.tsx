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
      ? 'border-[#b8e2e2] hover:border-[#007a7a]'
      : highlight === 'amber'
        ? 'border-amber-200 hover:border-amber-400'
        : 'border-neutral-200 hover:border-[#007a7a]';

  return (
    <Link
      to={to}
      className={`group flex flex-col justify-between rounded-xl border bg-white p-3.5 shadow-2xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007a7a] ${accent}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-neutral-500">{title}</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-neutral-900">{value}</p>
        </div>
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#e6f5f5] text-[#007a7a]">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </div>
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-neutral-100 pt-2 text-[11px] text-neutral-500">
        <span className="truncate">{subtitle}</span>
        <ArrowRight
          className="h-3.5 w-3.5 shrink-0 text-neutral-400 transition group-hover:translate-x-0.5 group-hover:text-[#007a7a]"
          aria-hidden="true"
        />
      </div>
    </Link>
  );
}
