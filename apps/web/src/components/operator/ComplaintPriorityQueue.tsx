import { AlertTriangle, Eye, Flame, MessageSquare, ShieldAlert } from 'lucide-react';
import { WORKFLOW_STAGE_META, type InternalQueueComplaint } from '../../api/lifecycle';
import { SLAIndicator } from '../shared/SLAIndicator';

interface ComplaintPriorityQueueProps {
  items: InternalQueueComplaint[];
  loading: boolean;
  onReview: (complaintId: string) => void;
}

const URGENCY_BADGE: Record<string, { label: string; cls: string }> = {
  critical: { label: 'Kritis', cls: 'border-rose-300 bg-rose-50 text-rose-800' },
  high: { label: 'Tinggi', cls: 'border-amber-300 bg-amber-50 text-amber-900' },
  medium: { label: 'Sedang', cls: 'border-sky-300 bg-sky-50 text-sky-800' },
  normal: { label: 'Normal', cls: 'border-neutral-200 bg-neutral-100 text-neutral-700' },
};

export function ComplaintPriorityQueue({ items, loading, onReview }: ComplaintPriorityQueueProps) {
  if (loading && items.length === 0) {
    return (
      <div className="space-y-2.5">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-20 animate-pulse rounded-xl border border-neutral-200 bg-neutral-100" />
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-6 text-center text-xs text-neutral-600">
        Tidak ada pengaduan aktif yang menunggu tindakan operator saat ini.
      </div>
    );
  }

  return (
    <div className="divide-y divide-neutral-100 overflow-hidden rounded-xl border border-neutral-200 bg-white">
      {items.map((item) => {
        const stageMeta = WORKFLOW_STAGE_META[item.workflowStage] || WORKFLOW_STAGE_META.pending_verification;
        const urgency = URGENCY_BADGE[item.urgencyLevel || 'normal'] || URGENCY_BADGE.normal;
        const unread = item.unreadCount || 0;

        return (
          <div
            key={item.complaintId}
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition hover:bg-[#f9fcfc]"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-xs font-bold text-[#007a7a]">
                  {item.officialNumber || item.complaintId.slice(0, 8)}
                </span>
                <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${stageMeta.badgeClass}`}>
                  {stageMeta.label}
                </span>
                <span className="rounded-md bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold text-neutral-800">
                  Aksi: {item.requiredAction || 'Tinjau Laporan'}
                </span>
                <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${urgency.cls}`}>
                  {item.urgencyLevel === 'critical' && <AlertTriangle className="h-3 w-3" aria-hidden="true" />}
                  {urgency.label}
                </span>
                {item.isPublic === false && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-neutral-300 bg-neutral-100 px-2 py-0.5 text-[10.5px] font-semibold text-neutral-700">
                    <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                    Rahasia
                  </span>
                )}
                {item.isViral && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-orange-300 bg-orange-50 px-2 py-0.5 text-[10.5px] font-semibold text-orange-800">
                    <Flame className="h-3 w-3" aria-hidden="true" />
                    Viral
                  </span>
                )}
                {unread > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#007a7a] px-2 py-0.5 text-[10.5px] font-bold text-white">
                    <MessageSquare className="h-3 w-3" aria-hidden="true" />
                    {unread} Baru
                  </span>
                )}
              </div>

              <div className="truncate text-sm font-semibold text-neutral-900">
                {item.effectiveTitle || item.title || item.effectiveDescription || item.description}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-600">
                <span>
                  Lokasi: <strong>{item.effectiveDistrict || item.district || '-'}</strong>
                </span>
                {item.agency && (
                  <span>
                    OPD: <strong>{item.agency}</strong>
                  </span>
                )}
                {item.returnedFromOpd && item.lastReturnReason && (
                  <span className="text-orange-800">
                    Alasan Kembali: {item.lastReturnReason}
                  </span>
                )}
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2.5">
              <SLAIndicator
                dueAt={item.slaDueAt}
                workflowStage={item.workflowStage}
                backendStatus={item.slaStatus}
                compact
              />
              <button
                type="button"
                onClick={() => onReview(item.complaintId)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#007a7a] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#006262] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007a7a]"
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
