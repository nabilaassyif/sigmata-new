import { AlertTriangle, Eye, Flame, MessageSquare, ShieldAlert } from 'lucide-react';
import { WORKFLOW_STAGE_META, type InternalQueueComplaint } from '../../api/lifecycle';
import { SLAIndicator } from '../shared/SLAIndicator';

interface ComplaintPriorityQueueProps {
  items: InternalQueueComplaint[];
  loading: boolean;
  onReview: (complaintId: string) => void;
}

const URGENCY_BADGE: Record<string, { label: string; cls: string }> = {
  critical: {
    label: 'Kritis',
    cls: 'border-[var(--danger-border)] bg-[var(--danger-subtle)] text-[var(--danger)]',
  },
  high: {
    label: 'Tinggi',
    cls: 'border-[var(--warning-border)] bg-[var(--warning-subtle)] text-[var(--warning)]',
  },
  medium: {
    label: 'Sedang',
    cls: 'border-[var(--info-border)] bg-[var(--info-subtle)] text-[var(--info)]',
  },
  normal: {
    label: 'Normal',
    cls: 'border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]',
  },
};

export function ComplaintPriorityQueue({ items, loading, onReview }: ComplaintPriorityQueueProps) {
  if (loading && items.length === 0) {
    return (
      <div className="divide-y divide-[var(--border)] rounded-md border border-[var(--border)] bg-[var(--surface)]">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-14 animate-pulse-subtle px-3 py-2.5" />
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-6 text-center text-xs text-[var(--ink-secondary)]">
        Tidak ada pengaduan aktif yang menunggu tindakan operator saat ini.
      </div>
    );
  }

  return (
    <div className="divide-y divide-[var(--border)] overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)]">
      {items.map((item) => {
        const stageMeta =
          WORKFLOW_STAGE_META[item.workflowStage] || WORKFLOW_STAGE_META.pending_verification;
        const urgency = URGENCY_BADGE[item.urgencyLevel || 'normal'] || URGENCY_BADGE.normal;
        const unread = item.unreadCount || 0;

        return (
          <div
            key={item.complaintId}
            className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 transition-colors hover:bg-[var(--surface-hover)]"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-data text-xs font-semibold text-[var(--primary)]">
                  {item.officialNumber || item.complaintId.slice(0, 8)}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium ${stageMeta.badgeClass}`}
                >
                  {stageMeta.label}
                </span>
                <span className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink)]">
                  Aksi: {item.requiredAction || 'Tinjau Laporan'}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium ${urgency.cls}`}
                >
                  {item.urgencyLevel === 'critical' && (
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  )}
                  {urgency.label}
                </span>
                {item.isPublic === false && (
                  <span className="inline-flex items-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                    <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                    Rahasia
                  </span>
                )}
                {item.isViral && (
                  <span className="inline-flex items-center gap-1 rounded border border-[var(--warning-border)] bg-[var(--warning-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--warning)]">
                    <Flame className="h-3 w-3" aria-hidden="true" />
                    Viral
                  </span>
                )}
                {unread > 0 && (
                  <span className="font-data inline-flex items-center gap-1 rounded bg-[var(--primary)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--primary-foreground)]">
                    <MessageSquare className="h-3 w-3" aria-hidden="true" />
                    {unread} Baru
                  </span>
                )}
              </div>

              <div className="truncate text-[13px] font-semibold text-[var(--ink)]">
                {item.effectiveTitle || item.title || item.effectiveDescription || item.description}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11.5px] text-[var(--ink-secondary)]">
                <span>
                  Lokasi: <strong className="font-medium text-[var(--ink)]">{item.effectiveDistrict || item.district || '-'}</strong>
                </span>
                {item.agency && (
                  <span>
                    OPD: <strong className="font-medium text-[var(--ink)]">{item.agency}</strong>
                  </span>
                )}
                {item.returnedFromOpd && item.lastReturnReason && (
                  <span className="text-[var(--warning)]">
                    Alasan Kembali: {item.lastReturnReason}
                  </span>
                )}
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <SLAIndicator
                dueAt={item.slaDueAt}
                workflowStage={item.workflowStage}
                backendStatus={item.slaStatus}
                compact
              />
              <button
                type="button"
                onClick={() => onReview(item.complaintId)}
                className="inline-flex h-7 items-center gap-1.5 rounded bg-[var(--primary)] px-2.5 text-xs font-medium text-[var(--primary-foreground)] transition-colors hover:bg-[var(--primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                Tinjau
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
