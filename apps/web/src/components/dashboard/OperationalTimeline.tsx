import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  MessageSquare,
  MessageSquareWarning,
  RefreshCw,
} from 'lucide-react';
import {
  lifecycleApi,
  WORKFLOW_STAGE_META,
  type InternalQueueComplaint,
} from '../../api/lifecycle';
import { messagingApi, type ConversationSummary } from '../../api/messaging';

interface Props {
  onSelectComplaint: (complaintId: string) => void;
}

type TimelineFilter = 'all' | 'urgent' | 'rfi' | 'unread' | 'resolved';

export function OperationalTimeline({ onSelectComplaint }: Props) {
  const [items, setItems] = useState<InternalQueueComplaint[]>([]);
  const [convs, setConvs] = useState<Record<string, ConversationSummary>>({});
  const [filter, setFilter] = useState<TimelineFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [anchorNowMs, setAnchorNowMs] = useState(() => Date.now());

  const loadTimeline = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [queueRes, convList] = await Promise.all([
        lifecycleApi.getInternalQueue('all', false),
        messagingApi.listConversations().catch(() => [] as ConversationSummary[]),
      ]);
      const sorted = (queueRes.complaints || [])
        .slice()
        .sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
      setItems(sorted);
      const map: Record<string, ConversationSummary> = {};
      for (const c of convList) {
        if (c?.complaintId) map[c.complaintId] = c;
      }
      setConvs(map);
      setAnchorNowMs(Date.now());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat timeline operasional.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTimeline();
  }, [loadTimeline]);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      const overdue = new Date(item.slaDueAt).getTime() < anchorNowMs;
      const unread = (convs[item.complaintId]?.unreadCount || 0) > 0;
      const resolved = item.workflowStage === 'resolved' || item.workflowStage === 'closed';
      if (filter === 'urgent') return (overdue || item.priorityScore >= 10) && !resolved;
      if (filter === 'rfi') return item.activeRfiCount > 0;
      if (filter === 'unread') return unread;
      if (filter === 'resolved') return resolved;
      return true;
    });
  }, [items, convs, filter, anchorNowMs]);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: 'all', label: `Semua Aktivitas (${items.length})` },
              { key: 'urgent', label: 'Urgensi / SLA' },
              { key: 'rfi', label: 'RFI Aktif' },
              { key: 'unread', label: 'Pesan Belum Dibaca' },
              { key: 'resolved', label: 'Tuntas / Ditutup' },
            ] as const
          ).map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                filter === f.key
                  ? 'border-teal-700 bg-teal-700 text-white'
                  : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:bg-neutral-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadTimeline()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Segarkan
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500">
          Memuat linimasa operasional...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500">
          Tidak ada aktivitas pengaduan pada filter ini.
        </div>
      ) : (
        <div className="relative space-y-3 pl-5 before:absolute before:bottom-3 before:left-2 before:top-3 before:w-0.5 before:bg-teal-200">
          {filtered.map((item) => {
            const meta = WORKFLOW_STAGE_META[item.workflowStage] || WORKFLOW_STAGE_META.pending_verification;
            const overdue = new Date(item.slaDueAt).getTime() < anchorNowMs &&
              item.workflowStage !== 'resolved' &&
              item.workflowStage !== 'closed';
            const conv = convs[item.complaintId];
            return (
              <div
                key={item.complaintId}
                className="relative rounded-2xl border border-neutral-200 bg-white p-4 shadow-2xs transition hover:border-teal-500"
              >
                <span className="absolute -left-[18px] top-5 h-3 w-3 rounded-full border-2 border-white bg-teal-600 shadow" />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-teal-800">
                      {item.officialNumber || item.complaintId.slice(0, 8)}
                    </span>
                    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}>
                      {meta.label}
                    </span>
                    {overdue && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                        <AlertTriangle className="h-3 w-3" /> SLA Terlewat
                      </span>
                    )}
                    {item.activeRfiCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                        <MessageSquareWarning className="h-3 w-3" /> {item.activeRfiCount} RFI Aktif
                      </span>
                    )}
                    {(conv?.unreadCount || 0) > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-teal-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                        <MessageSquare className="h-3 w-3" /> {conv.unreadCount} Belum Dibaca
                      </span>
                    )}
                  </div>

                  <span className="inline-flex items-center gap-1 text-[11px] text-neutral-500">
                    <Clock className="h-3 w-3" />
                    Diperbarui {new Date(item.updatedAt || item.createdAt).toLocaleString('id-ID')}
                  </span>
                </div>

                <p className="mt-2 text-sm font-semibold text-neutral-900">
                  {item.effectiveTitle || item.effectiveDescription || item.description}
                </p>

                {conv?.lastMessagePreview && (
                  <p className="mt-1.5 rounded-lg bg-teal-50/70 px-2.5 py-1.5 text-xs text-teal-900">
                    <strong>Aktivitas percakapan:</strong> {conv.lastMessagePreview}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
                  <div className="flex flex-wrap gap-3">
                    <span>
                      <strong>Wilayah:</strong> {item.effectiveDistrict || item.district}, {item.effectiveCity || item.city}
                    </span>
                    <span>
                      <strong>OPD:</strong> {item.agency || (item.suggestedAgency ? `Saran AI: ${item.suggestedAgency}` : 'Belum didisposisi')}
                    </span>
                    <span>
                      <strong>Prioritas:</strong> {item.priorityScore.toFixed(1)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectComplaint(item.complaintId)}
                    className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    Buka Meja Kerja <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
