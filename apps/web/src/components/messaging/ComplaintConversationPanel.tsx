import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  FileText,
  Lock,
  MapPin,
  MessageSquare,
  Paperclip,
  RefreshCw,
  Reply,
  RotateCw,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  createConversationSocket,
  messagingApi,
  type ConversationMessage,
  type MessageAttachment,
  type MessageReceipt,
  type MessageVisibility,
} from '../../api/messaging';
import type { RFIRecord, StaffActorScope } from '../../api/lifecycle';

interface Props {
  complaintId: string;
  actorScope: StaffActorScope;
  rfis: RFIRecord[];
  onOpenCreateRfi?: () => void;
  onQuickReviewRfi?: (
    rfi: RFIRecord,
    decision: 'accepted' | 'rejected' | 'follow_up_required'
  ) => Promise<void> | void;
  onLifecycleSignal?: () => void;
}

const ROLE_LABEL: Record<string, string> = {
  citizen: 'Pelapor (Warga)',
  operator: 'Operator Verifikator',
  opdStaff: 'Petugas OPD',
  admin: 'Admin Sistem',
  system: 'Sistem SIGMATA',
};

const SYSTEM_CARD_TITLE: Record<string, string> = {
  rfiRequest: 'Permintaan Informasi Resmi (RFI)',
  rfiResponse: 'Jawaban Resmi Warga untuk RFI',
  rfiAccepted: 'RFI Diterima — Konteks Efektif Diperbarui',
  rfiRejected: 'Jawaban RFI Ditolak',
  rfiFollowUp: 'Klarifikasi Lanjutan RFI Diminta',
  classificationUpdated: 'Pembaruan Klasifikasi & AI',
  assignmentUpdated: 'Pembaruan Disposisi OPD',
  statusUpdated: 'Pembaruan Tahap Laporan',
  slaUpdated: 'Pembaruan Jam SLA Hukum',
  resolutionSubmitted: 'Bukti Penyelesaian Dikirim OPD',
};

const LIFECYCLE_MESSAGE_TYPES = new Set([
  'rfiRequest',
  'rfiResponse',
  'rfiAccepted',
  'rfiRejected',
  'rfiFollowUp',
  'classificationUpdated',
  'assignmentUpdated',
  'statusUpdated',
  'slaUpdated',
  'resolutionSubmitted',
]);

function formatDateHeading(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function ComplaintConversationPanel({
  complaintId,
  actorScope,
  rfis,
  onOpenCreateRfi,
  onQuickReviewRfi,
  onLifecycleSignal,
}: Props) {
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [receipts, setReceipts] = useState<MessageReceipt[]>([]);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState('');

  const [channelFilter, setChannelFilter] = useState<'all' | MessageVisibility>('all');
  const [composeVisibility, setComposeVisibility] = useState<MessageVisibility>('public_participants');
  const [draftBody, setDraftBody] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<MessageAttachment[]>([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [sending, setSending] = useState(false);
  const [failedDrafts, setFailedDrafts] = useState<
    Array<{
      idempotencyKey: string;
      body: string;
      messageType: 'text' | 'attachment';
      visibility: MessageVisibility;
      replyToMessageId: string | null;
      attachmentIds: string[];
      error: string;
    }>
  >([]);

  const [replyTarget, setReplyTarget] = useState<ConversationMessage | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState('');
  const [wsStatus, setWsStatus] = useState<'connecting' | 'connected' | 'reconnecting' | 'revoked'>('connecting');
  const [revokedNotice, setRevokedNotice] = useState('');
  const [previewImageUrl, setPreviewImageUrl] = useState('');
  const [reviewingRfiId, setReviewingRfiId] = useState('');

  const lastSeqRef = useRef(0);
  const messageNodeMapRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const streamRef = useRef<HTMLDivElement | null>(null);
  const socketRef = useRef<ReturnType<typeof createConversationSocket> | null>(null);

  const isAdmin = actorScope.roles.includes('admin');
  const effectiveVisibility: MessageVisibility =
    replyTarget?.visibility === 'internal_only' ? 'internal_only' : composeVisibility;

  const mergeSortedMessages = useCallback((incoming: ConversationMessage[]) => {
    if (!incoming?.length) return;
    setMessages((prev) => {
      const byId = new Map(prev.map((m) => [m.messageId, m]));
      for (const m of incoming) {
        byId.set(m.messageId, m);
      }
      const next = Array.from(byId.values()).sort((a, b) => a.seq - b.seq);
      const maxSeq = next.length ? next[next.length - 1].seq : 0;
      if (maxSeq > lastSeqRef.current) lastSeqRef.current = maxSeq;
      return next;
    });
  }, []);

  const ackRead = useCallback(
    async (seq: number) => {
      if (!seq || seq <= 0) return;
      socketRef.current?.sendReceiptAck(seq, seq);
      try {
        await messagingApi.updateReceipts(complaintId, { lastDeliveredSeq: seq, lastReadSeq: seq });
      } catch {
        // Non-fatal
      }
    },
    [complaintId]
  );

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError('');
    setRevokedNotice('');
    lastSeqRef.current = 0;
    try {
      const res = await messagingApi.listMessages(complaintId, { limit: 50, visibility: channelFilter });
      const list = (res.messages || []).slice().sort((a, b) => a.seq - b.seq);
      setMessages(list);
      setReceipts(res.receipts || []);
      setHasMoreOlder(Boolean(res.hasMoreOlder));
      const maxSeq = list.length ? list[list.length - 1].seq : res.lastMessageSeq || 0;
      lastSeqRef.current = maxSeq;
      if (maxSeq > 0) {
        void ackRead(maxSeq);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat percakapan pengaduan.');
    } finally {
      setLoading(false);
    }
  }, [complaintId, channelFilter, ackRead]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    const controller = createConversationSocket(complaintId, {
      getAfterSeq: () => lastSeqRef.current,
      onStatusChange: (status) => setWsStatus(status),
      onRevoked: (reason) => setRevokedNotice(reason),
      onEvent: (ev) => {
        if (ev.eventType === 'message.created' && ev.payload) {
          const msg = ev.payload as unknown as ConversationMessage;
          mergeSortedMessages([msg]);
          if (msg.seq > 0) void ackRead(msg.seq);
          if (LIFECYCLE_MESSAGE_TYPES.has(msg.messageType)) {
            onLifecycleSignal?.();
          }
        } else if (ev.eventType === 'receipt.updated' && ev.payload) {
          const updated = ev.payload as unknown as MessageReceipt;
          setReceipts((prev) => {
            const idx = prev.findIndex((r) => r.participantSubject === updated.participantSubject);
            if (idx === -1) return [...prev, updated];
            const copy = prev.slice();
            copy[idx] = updated;
            return copy;
          });
        } else if (ev.eventType === 'message.redacted' && ev.payload) {
          const red = ev.payload as { messageId?: string; body?: string };
          if (red.messageId) {
            setMessages((prev) =>
              prev.map((m) =>
                m.messageId === red.messageId
                  ? { ...m, isRedacted: true, body: red.body || '[Pesan ini telah diredaksi untuk kepatuhan data]' }
                  : m
              )
            );
          }
        } else if (ev.eventType === 'participant.scopeChanged') {
          onLifecycleSignal?.();
        }
      },
    });
    socketRef.current = controller;
    return () => {
      controller.close();
      socketRef.current = null;
    };
  }, [complaintId, mergeSortedMessages, ackRead, onLifecycleSignal]);

  const handleLoadOlder = async () => {
    if (!messages.length || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const oldestSeq = messages[0].seq;
      const res = await messagingApi.listMessages(complaintId, {
        beforeSeq: oldestSeq,
        limit: 40,
        visibility: channelFilter,
      });
      mergeSortedMessages(res.messages || []);
      setHasMoreOlder(Boolean(res.hasMoreOlder));
    } finally {
      setLoadingOlder(false);
    }
  };

  const jumpToMessage = async (targetMessageId: string) => {
    if (!targetMessageId) return;
    let node = messageNodeMapRef.current.get(targetMessageId);
    if (!node) {
      try {
        const res = await messagingApi.listMessages(complaintId, {
          aroundMessageId: targetMessageId,
          limit: 50,
          visibility: 'all',
        });
        mergeSortedMessages(res.messages || []);
        await new Promise((r) => setTimeout(r, 80));
        node = messageNodeMapRef.current.get(targetMessageId);
      } catch {
        // Fall through
      }
    }
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMsgId(targetMessageId);
      setTimeout(() => {
        setHighlightedMsgId((prev) => (prev === targetMessageId ? '' : prev));
      }, 2000);
    }
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingFile(true);
    setError('');
    try {
      const att = await messagingApi.uploadMessageAttachment(complaintId, file);
      setPendingAttachments((prev) => [...prev, att]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunggah lampiran.');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleSend = async () => {
    const trimmed = draftBody.trim();
    if ((!trimmed && pendingAttachments.length === 0) || sending || wsStatus === 'revoked') return;

    const idempotencyKey =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `web-msg-${crypto.randomUUID()}`
        : `web-msg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const payload = {
      idempotencyKey,
      body: trimmed,
      messageType: (pendingAttachments.length > 0 && !trimmed ? 'attachment' : 'text') as 'text' | 'attachment',
      visibility: effectiveVisibility,
      replyToMessageId: replyTarget?.messageId || null,
      attachmentIds: pendingAttachments.map((a) => a.attachmentId),
    };

    setSending(true);
    setError('');
    try {
      const res = await messagingApi.sendMessage(complaintId, payload);
      if (res?.message) {
        mergeSortedMessages([res.message]);
      }
      setDraftBody('');
      setPendingAttachments([]);
      setReplyTarget(null);
      requestAnimationFrame(() => {
        if (streamRef.current) streamRef.current.scrollTop = streamRef.current.scrollHeight;
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Gagal mengirim pesan.';
      setError(errMsg);
      setFailedDrafts((prev) => [...prev, { ...payload, error: errMsg }]);
      setDraftBody('');
      setPendingAttachments([]);
      setReplyTarget(null);
    } finally {
      setSending(false);
    }
  };

  const handleRetryFailed = async (failedItem: (typeof failedDrafts)[number]) => {
    setSending(true);
    setError('');
    try {
      const res = await messagingApi.sendMessage(complaintId, {
        idempotencyKey: failedItem.idempotencyKey,
        body: failedItem.body,
        messageType: failedItem.messageType,
        visibility: failedItem.visibility,
        replyToMessageId: failedItem.replyToMessageId,
        attachmentIds: failedItem.attachmentIds,
      });
      if (res?.message) {
        mergeSortedMessages([res.message]);
      }
      setFailedDrafts((prev) => prev.filter((x) => x.idempotencyKey !== failedItem.idempotencyKey));
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Pengiriman ulang gagal.';
      setFailedDrafts((prev) =>
        prev.map((x) =>
          x.idempotencyKey === failedItem.idempotencyKey ? { ...x, error: errMsg } : x
        )
      );
    } finally {
      setSending(false);
    }
  };

  const handleRedact = async (msg: ConversationMessage) => {
    const reason = window.prompt('Alasan redaksi legal (UU PDP / kepatuhan data):', 'Permintaan redaksi data pribadi');
    if (!reason || !reason.trim()) return;
    try {
      await messagingApi.redactMessage(complaintId, msg.messageId, reason.trim());
      setMessages((prev) =>
        prev.map((m) =>
          m.messageId === msg.messageId
            ? { ...m, isRedacted: true, body: '[Pesan ini telah diredaksi untuk kepatuhan data]' }
            : m
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal meredaksi pesan.');
    }
  };

  const visibleMessages = useMemo(() => {
    if (channelFilter === 'all') return messages;
    return messages.filter((m) => m.visibility === channelFilter);
  }, [messages, channelFilter]);

  const citizenReceipt = useMemo(
    () => receipts.find((r) => r.participantRole === 'citizen'),
    [receipts]
  );

  const rfiById = useMemo(() => new Map(rfis.map((r) => [r.rfiId, r])), [rfis]);

  return (
    <section className="rounded-md border border-teal-200 bg-white p-5 space-y-4">
      {/* Header & Channel Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 pb-3">
        <div>
          <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-neutral-900">
            <MessageSquare className="h-4 w-4 text-teal-700" /> Percakapan Resmi Pengaduan &amp; RFI
          </h2>
          <p className="text-xs text-neutral-600">
            Komunikasi terikat ID laporan. Pesan biasa tidak mengubah konteks pengaduan ataupun SLA.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-neutral-300 bg-neutral-50 p-0.5 text-xs">
            {(
              [
                { key: 'all', label: 'Semua' },
                { key: 'public_participants', label: 'Warga' },
                { key: 'internal_only', label: 'Internal' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setChannelFilter(tab.key)}
                className={`rounded-md px-2.5 py-1 font-semibold transition ${
                  channelFilter === tab.key
                    ? 'bg-teal-700 text-white'
                    : 'text-neutral-700 hover:bg-neutral-200/70'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {onOpenCreateRfi && (
            <button
              type="button"
              onClick={onOpenCreateRfi}
              disabled={wsStatus === 'revoked'}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              + Buat RFI dari Percakapan
            </button>
          )}

          <span
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
              wsStatus === 'connected'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : wsStatus === 'revoked'
                  ? 'border-red-300 bg-red-50 text-red-800'
                  : 'border-amber-300 bg-amber-50 text-amber-800'
            }`}
          >
            {wsStatus === 'connected'
              ? '● Live'
              : wsStatus === 'revoked'
                ? 'Akses Dicabut'
                : 'Menyinkronkan...'}
          </span>
        </div>
      </div>

      {revokedNotice && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-xs font-semibold text-red-900">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{revokedNotice}</span>
        </div>
      )}

      {wsStatus === 'reconnecting' && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
        >
          <span>Koneksi real-time terputus. Mencoba menyambungkan ulang otomatis...</span>
          <button
            type="button"
            onClick={() => void loadInitial()}
            className="inline-flex items-center gap-1 rounded-md border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
          >
            <RefreshCw className="h-3 w-3" /> Sinkronkan Pesan
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900">
          {error}
        </div>
      )}

      {/* Timeline Stream */}
      <div
        ref={streamRef}
        className="flex max-h-[460px] min-h-[260px] flex-col gap-2.5 overflow-y-auto rounded-md border border-neutral-200 bg-neutral-50/70 p-3.5"
      >
        {hasMoreOlder && (
          <button
            type="button"
            onClick={() => void handleLoadOlder()}
            disabled={loadingOlder}
            className="self-center rounded-lg border border-neutral-300 bg-white px-3 py-1 text-xs font-semibold text-neutral-700 hover:bg-neutral-100"
          >
            {loadingOlder ? 'Memuat pesan lama...' : 'Muat pesan lebih lama'}
          </button>
        )}

        {loading && visibleMessages.length === 0 ? (
          <p className="my-8 text-center text-xs text-neutral-500">Memuat riwayat percakapan...</p>
        ) : visibleMessages.length === 0 ? (
          <p className="my-8 text-center text-xs text-neutral-500">
            Belum ada pesan pada saluran ini.
          </p>
        ) : (
          visibleMessages.map((msg, idx) => {
            const dateHeading = formatDateHeading(msg.createdAt);
            const showDateHeading = idx === 0 || formatDateHeading(visibleMessages[idx - 1].createdAt) !== dateHeading;
            const isInternal = msg.visibility === 'internal_only';
            const isStaffMessage = !msg.isSystem && msg.senderRole !== 'citizen';
            const linkedRfi = msg.rfiId ? rfiById.get(msg.rfiId) : undefined;
            const canQuickReview =
              msg.messageType === 'rfiResponse' &&
              linkedRfi &&
              (linkedRfi.status === 'responded' || linkedRfi.status === 'under_review') &&
              onQuickReviewRfi;

            const isHighlighted = highlightedMsgId === msg.messageId;
            const readByCitizen = citizenReceipt && citizenReceipt.lastReadSeq >= msg.seq;
            const deliveredToCitizen = citizenReceipt && citizenReceipt.lastDeliveredSeq >= msg.seq;

            return (
              <div key={msg.messageId}>
                {showDateHeading && dateHeading && (
                  <div className="my-1.5 text-center">
                    <span className="rounded-full bg-neutral-200/80 px-2.5 py-0.5 text-[10.5px] font-semibold text-neutral-700">
                      {dateHeading}
                    </span>
                  </div>
                )}

                <div
                  ref={(el) => {
                    if (el) messageNodeMapRef.current.set(msg.messageId, el);
                    else messageNodeMapRef.current.delete(msg.messageId);
                  }}
                  data-message-id={msg.messageId}
                  className={`flex flex-col ${isStaffMessage ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[84%] rounded-md border p-3 text-xs transition-all duration-300 ${
                      isHighlighted
                        ? 'ring-2 ring-amber-500 bg-amber-50'
                        : isInternal
                          ? 'border-amber-300 bg-amber-50/90 text-amber-950'
                          : msg.isSystem
                            ? 'border-teal-200 bg-teal-50/80 text-neutral-900'
                            : isStaffMessage
                              ? 'border-teal-700 bg-teal-700 text-white'
                              : 'border-neutral-200 bg-white text-neutral-900'
                    }`}
                  >
                    {/* Top Meta Bar */}
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                      <span className={`font-bold ${isStaffMessage && !isInternal && !isHighlighted ? 'text-teal-100' : 'text-teal-800'}`}>
                        {ROLE_LABEL[msg.senderRole] || msg.senderRole}
                        {msg.senderAgencyLabel ? ` • ${msg.senderAgencyLabel}` : ''}
                      </span>

                      <div className="flex items-center gap-1.5">
                        {isInternal && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-amber-200 px-1.5 py-0.5 text-[11px] font-bold text-amber-950">
                            <Lock className="h-2.5 w-2.5" /> INTERNAL ONLY
                          </span>
                        )}
                        {!msg.isRedacted && wsStatus !== 'revoked' && (
                          <button
                            type="button"
                            onClick={() => setReplyTarget(msg)}
                            className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-semibold ${
                              isStaffMessage && !isInternal && !isHighlighted
                                ? 'bg-white/15 text-white hover:bg-white/25'
                                : 'border border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100'
                            }`}
                          >
                            <Reply className="h-2.5 w-2.5" /> Balas
                          </button>
                        )}
                        {isAdmin && !msg.isRedacted && !msg.isSystem && (
                          <button
                            type="button"
                            onClick={() => void handleRedact(msg)}
                            title="Redaksi pesan untuk kepatuhan UU PDP"
                            className="inline-flex items-center rounded border border-red-300 bg-red-50 px-1 py-0.5 text-red-700 hover:bg-red-100"
                          >
                            <Trash2 className="h-2.5 w-2.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Quoted Reply Context Block */}
                    {msg.replyTo && (
                      <button
                        type="button"
                        onClick={() => void jumpToMessage(msg.replyTo!.messageId)}
                        className={`mb-2 w-full rounded border px-2.5 py-1.5 text-left text-[11px] ${
                          isStaffMessage && !isInternal && !isHighlighted
                            ? 'border-teal-200/40 bg-black/20 text-teal-50 hover:bg-black/30'
                            : 'border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--ink)] hover:bg-[var(--surface-hover)]'
                        }`}
                      >
                        <div className="font-bold">
                          Membalas {ROLE_LABEL[msg.replyTo.senderRole || ''] || msg.replyTo.senderRole || 'Pesan'}
                        </div>
                        <div className="truncate opacity-90">
                          {msg.replyTo.isRedacted
                            ? 'Pesan yang dikutip telah diredaksi untuk kepatuhan data'
                            : msg.replyTo.isUnavailable
                              ? 'Pesan yang dikutip tidak tersedia'
                              : msg.replyTo.previewText || (msg.replyTo.hasAttachment ? 'Lampiran' : 'Pesan terstruktur')}
                        </div>
                      </button>
                    )}

                    {/* Structured Card Header */}
                    {msg.isSystem && (
                      <div className="mb-1 flex items-center gap-1.5 font-bold text-teal-900">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                        <span>{SYSTEM_CARD_TITLE[msg.messageType] || msg.messageType}</span>
                      </div>
                    )}

                    {/* Body */}
                    <p className={`whitespace-pre-wrap leading-relaxed ${msg.isRedacted ? 'italic opacity-75' : ''}`}>
                      {msg.body}
                    </p>

                    {/* Location Payload */}
                    {!msg.isRedacted && msg.locationPayload && (
                      <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-[11px] text-neutral-800">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--primary)]" aria-hidden="true" />
                        <div>
                          <div className="font-semibold">
                            {msg.locationPayload.label ||
                              [msg.locationPayload.district, msg.locationPayload.city].filter(Boolean).join(', ') ||
                              'Lampiran Lokasi'}
                          </div>
                          {msg.locationPayload.latitude != null && msg.locationPayload.longitude != null && (
                            <div className="font-mono text-[10.5px] text-neutral-600">
                              {msg.locationPayload.latitude.toFixed(5)}, {msg.locationPayload.longitude.toFixed(5)}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Attachments */}
                    {!msg.isRedacted && (msg.attachments || []).length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {msg.attachments.map((att) => {
                          const url = messagingApi.messageAttachmentUrl(complaintId, att.attachmentId);
                          const isImg = att.mimeType?.startsWith('image/');
                          return isImg ? (
                            <button
                              key={att.attachmentId}
                              type="button"
                              onClick={() => setPreviewImageUrl(url)}
                              className="overflow-hidden rounded-lg border border-neutral-300 bg-white"
                            >
                              <img src={url} alt={att.fileName} className="h-24 w-32 object-cover" />
                            </button>
                          ) : (
                            <a
                              key={att.attachmentId}
                              href={url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-neutral-50"
                            >
                              <FileText className="h-3.5 w-3.5" /> {att.fileName || 'Unduh Dokumen'}
                            </a>
                          );
                        })}
                      </div>
                    )}

                    {/* Inline Quick Review Controls on RFI Response Cards */}
                    {canQuickReview && linkedRfi && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-teal-200 pt-2">
                        <button
                          type="button"
                          disabled={reviewingRfiId === linkedRfi.rfiId}
                          onClick={async () => {
                            setReviewingRfiId(linkedRfi.rfiId);
                            try {
                              await onQuickReviewRfi(linkedRfi, 'accepted');
                            } finally {
                              setReviewingRfiId('');
                            }
                          }}
                          className="rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                        >
                          Terima Jawaban RFI
                        </button>
                        <button
                          type="button"
                          disabled={reviewingRfiId === linkedRfi.rfiId}
                          onClick={async () => {
                            setReviewingRfiId(linkedRfi.rfiId);
                            try {
                              await onQuickReviewRfi(linkedRfi, 'follow_up_required');
                            } finally {
                              setReviewingRfiId('');
                            }
                          }}
                          className="rounded border border-amber-500 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900"
                        >
                          Minta Klarifikasi
                        </button>
                        <button
                          type="button"
                          disabled={reviewingRfiId === linkedRfi.rfiId}
                          onClick={async () => {
                            setReviewingRfiId(linkedRfi.rfiId);
                            try {
                              await onQuickReviewRfi(linkedRfi, 'rejected');
                            } finally {
                              setReviewingRfiId('');
                            }
                          }}
                          className="rounded border border-red-400 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-800"
                        >
                          Tolak
                        </button>
                      </div>
                    )}

                    {/* Timestamp + Citizen Delivery/Read Receipts */}
                    <div
                      className={`mt-1 flex items-center justify-end gap-1 text-[11px] ${
                        isStaffMessage && !isInternal && !isHighlighted ? 'text-teal-100' : 'text-neutral-500'
                      }`}
                    >
                      <span>#{msg.seq}</span>
                      <span>•</span>
                      <span>{formatTime(msg.createdAt)}</span>
                      {isStaffMessage && !isInternal && (
                        <span>
                          {readByCitizen ? (
                            <CheckCheck className="inline h-3 w-3 text-sky-200" aria-label="Dibaca pelapor" />
                          ) : deliveredToCitizen ? (
                            <CheckCheck className="inline h-3 w-3 opacity-80" aria-label="Terkirim ke pelapor" />
                          ) : (
                            <Check className="inline h-3 w-3 opacity-80" aria-label="Tersimpan di server" />
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Failed Outbound Messages Queue (Idempotent Retry) */}
      {failedDrafts.length > 0 && (
        <div className="space-y-1.5 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs">
          <div className="font-bold text-rose-900">
            Pesan Gagal Terkirim ({failedDrafts.length})
          </div>
          {failedDrafts.map((f) => (
            <div
              key={f.idempotencyKey}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-white px-2.5 py-2"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold text-neutral-900">{f.body || '[Lampiran]'}</div>
                <div className="text-[11px] text-rose-700">{f.error}</div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void handleRetryFailed(f)}
                  className="inline-flex items-center gap-1 rounded-md bg-rose-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-800"
                >
                  <RotateCw className="h-3 w-3" /> Kirim Ulang
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFailedDrafts((prev) => prev.filter((x) => x.idempotencyKey !== f.idempotencyKey))
                  }
                  className="rounded-md border border-neutral-300 px-2 py-1 text-[11px] font-semibold text-neutral-600"
                >
                  Hapus
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Composer */}
      <div className="space-y-2 rounded-md border border-neutral-200 bg-neutral-50 p-3">
        {/* Reply Preview Bar */}
        {replyTarget && (
          <div className="flex items-start justify-between gap-2 rounded border border-[var(--primary-border)] bg-[var(--surface)] px-3 py-2 text-xs">
            <div className="min-w-0">
              <div className="font-bold text-teal-800">
                Membalas {ROLE_LABEL[replyTarget.senderRole] || replyTarget.senderRole}
                {replyTarget.visibility === 'internal_only' && ' (Saluran Internal Terkunci)'}
              </div>
              <div className="truncate text-neutral-600">
                {replyTarget.body || 'Lampiran / Pesan terstruktur'}
              </div>
            </div>
            <button
              type="button"
              aria-label="Batalkan balasan"
              onClick={() => setReplyTarget(null)}
              className="rounded p-0.5 text-neutral-500 hover:bg-neutral-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Visibility Channel Selector */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-neutral-700">Tujuan Pesan:</span>
            <button
              type="button"
              disabled={replyTarget?.visibility === 'internal_only'}
              onClick={() => setComposeVisibility('public_participants')}
              className={`rounded-full border px-2.5 py-0.5 font-semibold ${
                effectiveVisibility === 'public_participants'
                  ? 'border-teal-700 bg-teal-700 text-white'
                  : 'border-neutral-300 bg-white text-neutral-700 disabled:opacity-50'
              }`}
            >
              Percakapan Warga (Terlihat Pelapor)
            </button>
            <button
              type="button"
              onClick={() => setComposeVisibility('internal_only')}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-semibold ${
                effectiveVisibility === 'internal_only'
                  ? 'border-amber-600 bg-amber-600 text-white'
                  : 'border-neutral-300 bg-white text-neutral-700'
              }`}
            >
              <Lock className="h-3 w-3" /> Catatan Internal Petugas
            </button>
          </div>
        </div>

        {/* Pending Attachments */}
        {pendingAttachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {pendingAttachments.map((att) => (
              <span
                key={att.attachmentId}
                className="inline-flex items-center gap-1 rounded-full border border-teal-300 bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-900"
              >
                {att.fileName}
                <button
                  type="button"
                  onClick={() =>
                    setPendingAttachments((prev) => prev.filter((x) => x.attachmentId !== att.attachmentId))
                  }
                  className="text-teal-700 hover:text-red-700"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-100">
            <Paperclip className="h-4 w-4" />
            <span>{uploadingFile ? '...' : 'Lampiran'}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="hidden"
              disabled={uploadingFile || wsStatus === 'revoked'}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                void handleFileUpload(f);
              }}
            />
          </label>

          <textarea
            rows={2}
            value={draftBody}
            disabled={wsStatus === 'revoked'}
            onChange={(e) => setDraftBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder={
              effectiveVisibility === 'internal_only'
                ? 'Tulis catatan internal petugas (terisolasi dari warga)...'
                : 'Tulis pesan resmi ke pelapor / OPD terkait...'
            }
            className="flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs focus:border-teal-600 focus:outline-none disabled:bg-neutral-100"
          />

          <button
            type="button"
            disabled={sending || wsStatus === 'revoked' || (!draftBody.trim() && pendingAttachments.length === 0)}
            onClick={() => void handleSend()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" /> {sending ? 'Mengirim...' : 'Kirim'}
          </button>
        </div>
      </div>

      {previewImageUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setPreviewImageUrl('')}
        >
          <div className="max-h-[90vh] max-w-3xl overflow-auto rounded-md bg-white p-2" onClick={(e) => e.stopPropagation()}>
            <img src={previewImageUrl} alt="Pratinjau lampiran" className="max-h-[82vh] w-auto rounded-lg" />
          </div>
        </div>
      )}
    </section>
  );
}
