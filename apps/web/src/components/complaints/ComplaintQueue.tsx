import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileSearch,
  MessageSquare,
  MessageSquareWarning,
  RefreshCw,
  Search,
  Truck,
  XCircle,
} from 'lucide-react';
import {
  lifecycleApi,
  WORKFLOW_STAGE_META,
  type InternalQueueComplaint,
  type StaffActorScope,
} from '../../api/lifecycle';
import { messagingApi, type ConversationSummary } from '../../api/messaging';

interface Props {
  onSelectComplaint: (complaintId: string) => void;
}

function StageIcon({ kind }: { kind: string }) {
  switch (kind) {
    case 'check':
      return <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'x':
      return <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'alert':
      return <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'truck':
      return <Truck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'search':
      return <FileSearch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    default:
      return <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
}

export function ComplaintQueue({ onSelectComplaint }: Props) {
  const [items, setItems] = useState<InternalQueueComplaint[]>([]);
  const [conversationsByComplaint, setConversationsByComplaint] = useState<Record<string, ConversationSummary>>({});
  const [scope, setScope] = useState<StaffActorScope | null>(null);
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [activeRfiOnly, setActiveRfiOnly] = useState(false);
  const [assignedToMeOnly, setAssignedToMeOnly] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [res, convList] = await Promise.all([
        lifecycleApi.getInternalQueue(stageFilter, activeRfiOnly, assignedToMeOnly ? 'me' : 'all'),
        messagingApi.listConversations().catch(() => [] as ConversationSummary[]),
      ]);
      setItems(res.complaints || []);
      setScope(res.actorScope || null);
      const convMap: Record<string, ConversationSummary> = {};
      for (const conv of convList) {
        if (conv?.complaintId) convMap[conv.complaintId] = conv;
      }
      setConversationsByComplaint(convMap);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat antrean pengaduan');
    } finally {
      setLoading(false);
    }
  }, [stageFilter, activeRfiOnly, assignedToMeOnly]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((c) => {
      if (unreadOnly && (conversationsByComplaint[c.complaintId]?.unreadCount || 0) <= 0) {
        return false;
      }
      if (!q) return true;
      return (
        (c.officialNumber || '').toLowerCase().includes(q) ||
        (c.effectiveTitle || c.title || '').toLowerCase().includes(q) ||
        (c.effectiveDescription || c.description || '').toLowerCase().includes(q) ||
        (c.effectiveDistrict || c.district || '').toLowerCase().includes(q) ||
        (c.category || c.suggestedCategory || '').toLowerCase().includes(q) ||
        (c.agency || c.suggestedAgency || '').toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, unreadOnly, conversationsByComplaint]);

  const stageTabs = [
    { key: 'all', label: 'Semua Tahap' },
    { key: 'pending_verification', label: 'Verifikasi' },
    { key: 'pending_disposition', label: 'Disposisi Operator' },
    { key: 'pending_opd_acceptance', label: 'Menunggu OPD' },
    { key: 'in_progress', label: 'Ditangani' },
    { key: 'pending_resolution_review', label: 'Tinjau Selesai' },
    { key: 'resolved', label: 'Selesai' },
  ];

  return (
    <section className="mt-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-lg font-bold text-neutral-900">Antrean Siklus Pengaduan</h2>
          <p className="text-xs text-neutral-600">
            {scope
              ? `Cakupan Aktif: ${scope.primaryRole} • ${scope.agencyLabel || 'Operator Pusat'} • Wilayah ${scope.municipalityCode || '36.71'}`
              : 'Memuat cakupan otorisasi petugas...'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-neutral-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nomor, isi, wilayah..."
              aria-label="Cari pengaduan"
              className="rounded-lg border border-neutral-300 py-1.5 pl-8 pr-3 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-800">
            <input
              type="checkbox"
              checked={assignedToMeOnly}
              onChange={(e) => setAssignedToMeOnly(e.target.checked)}
            />
            Tiket Saya
          </label>

          <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-800">
            <input
              type="checkbox"
              checked={activeRfiOnly}
              onChange={(e) => setActiveRfiOnly(e.target.checked)}
            />
            RFI Aktif Saja
          </label>

          <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-800">
            <input
              type="checkbox"
              checked={unreadOnly}
              onChange={(e) => setUnreadOnly(e.target.checked)}
            />
            Ada Pesan Belum Dibaca
          </label>

          <button
            type="button"
            onClick={() => void loadQueue()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
        </div>
      </div>

      {/* Stage Filter Pills */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter tahap pengaduan">
        {stageTabs.map((tab) => {
          const active = stageFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setStageFilter(tab.key)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? 'border-teal-700 bg-teal-700 text-white'
                  : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600">
          Memuat antrean pengaduan...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600">
          Tidak ada pengaduan pada filter atau cakupan instansi ini.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const meta = WORKFLOW_STAGE_META[item.workflowStage] || WORKFLOW_STAGE_META.pending_verification;
            const overdue = new Date(item.slaDueAt).getTime() < Date.now();
            const conv = conversationsByComplaint[item.complaintId];
            return (
              <button
                key={item.complaintId}
                type="button"
                onClick={() => onSelectComplaint(item.complaintId)}
                className="w-full rounded-xl border border-neutral-200 bg-white p-4 text-left shadow-sm transition hover:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-teal-800">
                      {item.officialNumber || item.complaintId.slice(0, 8)}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
                    >
                      <StageIcon kind={meta.icon} />
                      {meta.label}
                    </span>
                    <span className="rounded-full border border-neutral-300 bg-neutral-50 px-2 py-0.5 text-xs font-medium text-neutral-700">
                      Konteks v{item.effectiveContextVersion}
                    </span>
                    {item.activeRfiCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900">
                        <MessageSquareWarning className="h-3 w-3" />
                        {item.activeRfiCount} RFI Aktif
                      </span>
                    )}
                    {(conv?.unreadCount || 0) > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-teal-500 bg-teal-600 px-2 py-0.5 text-xs font-bold text-white">
                        <MessageSquare className="h-3 w-3" />
                        {conv.unreadCount} Belum Dibaca
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-neutral-700">
                      Prioritas: {item.priorityScore.toFixed(1)}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-semibold ${
                        overdue
                          ? 'border-red-300 bg-red-50 text-red-800'
                          : 'border-teal-200 bg-teal-50 text-teal-900'
                      }`}
                    >
                      {overdue ? 'Melewati Batas SLA' : `SLA: ${new Date(item.slaDueAt).toLocaleDateString('id-ID')}`}
                    </span>
                  </div>
                </div>

                {item.effectiveTitle && (
                  <p className="mt-2 text-sm font-bold text-neutral-900">{item.effectiveTitle}</p>
                )}
                <p className="mt-1 line-clamp-2 text-sm text-neutral-700">
                  {item.effectiveDescription || item.description}
                </p>

                {conv?.lastMessagePreview && (
                  <p className="mt-2 truncate rounded bg-teal-50/70 px-2.5 py-1 text-xs text-teal-900">
                    <strong>Pesan terakhir:</strong> {conv.lastMessagePreview}
                    {conv.lastMessageAt ? ` • ${new Date(conv.lastMessageAt).toLocaleString('id-ID')}` : ''}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-2 text-xs text-neutral-600">
                  <div className="flex flex-wrap gap-3">
                    <span>
                      <strong>Lokasi:</strong> {item.effectiveDistrict || item.district}, {item.effectiveCity || item.city}
                    </span>
                    <span>
                      <strong>Kategori Resmi:</strong>{' '}
                      {item.category ? (
                        <span className="font-semibold text-emerald-800">{item.category}</span>
                      ) : (
                        <span className="italic text-amber-800">
                          Belum ditetapkan (AI: {item.suggestedCategory || '-'})
                        </span>
                      )}
                    </span>
                    <span>
                      <strong>OPD:</strong> {item.agency || (item.suggestedAgency ? `Saran AI: ${item.suggestedAgency}` : 'Belum didisposisi')}
                    </span>
                    <span>
                      <strong>PIC Operator:</strong>{' '}
                      {item.assignedOperatorName || <span className="text-neutral-400">Belum ditetapkan</span>}
                    </span>
                    {item.assignedOpdStaffName && (
                      <span>
                        <strong>PIC OPD:</strong> {item.assignedOpdStaffName}
                      </span>
                    )}
                  </div>
                  <span className="font-semibold text-teal-700">Buka Meja Kerja →</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
