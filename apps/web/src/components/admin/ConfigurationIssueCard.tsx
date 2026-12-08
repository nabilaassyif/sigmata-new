import { Link } from 'react-router';
import { AlertCircle, AlertTriangle, ArrowUpRight, Info } from 'lucide-react';
import type { ConfigCompletenessIssue } from '../../api/adminPortal';

interface ConfigurationIssueCardProps {
  issue: ConfigCompletenessIssue;
}

export function ConfigurationIssueCard({ issue }: ConfigurationIssueCardProps) {
  const isHigh = issue.severity === 'high';
  const isMed = issue.severity === 'medium';

  const borderClass = isHigh
    ? 'border-rose-200 bg-rose-50/60'
    : isMed
      ? 'border-amber-200 bg-amber-50/60'
      : 'border-sky-200 bg-sky-50/50';

  const badgeClass = isHigh
    ? 'bg-rose-100 text-rose-800'
    : isMed
      ? 'bg-amber-100 text-amber-800'
      : 'bg-sky-100 text-sky-800';

  const Icon = isHigh ? AlertCircle : isMed ? AlertTriangle : Info;

  return (
    <div className={`flex flex-col justify-between gap-2 rounded-md border p-3 sm:flex-row sm:items-center ${borderClass}`}>
      <div className="flex min-w-0 items-start gap-2.5">
        <Icon
          className={`mt-0.5 h-4 w-4 shrink-0 ${
            isHigh ? 'text-rose-700' : isMed ? 'text-amber-700' : 'text-sky-700'
          }`}
          aria-hidden="true"
        />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded px-1.5 py-0.5 text-[11px] font-bold uppercase ${badgeClass}`}>
              {isHigh ? 'Prioritas Tinggi' : isMed ? 'Perlu Perhatian' : 'Informasi'}
            </span>
            <span className="text-[11px] font-medium text-neutral-500">{issue.category}</span>
          </div>
          <p className="mt-0.5 text-xs font-bold text-neutral-900">{issue.title}</p>
          <p className="text-[11.5px] text-neutral-700">{issue.detail}</p>
        </div>
      </div>

      <Link
        to={issue.targetPath}
        className="inline-flex shrink-0 items-center gap-1 rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-neutral-800 transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
      >
        Tinjau ({issue.count})
        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </div>
  );
}
