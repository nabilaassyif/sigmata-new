import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api';
import { UploadTrayIcon, CloseIcon } from '../icons/Icons';
import { ImageViewerModal } from '../common/ImageViewerModal';

const TYPE_LABEL = {
  rfiRequest: 'Permintaan Informasi (RFI)',
  rfiResponse: 'Jawaban Resmi RFI',
  rfiAccepted: 'RFI Diterima',
  rfiRejected: 'RFI Ditolak',
  rfiFollowUp: 'RFI Perlu Klarifikasi',
  classificationUpdated: 'Klasifikasi Diperbarui',
  assignmentUpdated: 'Disposisi OPD',
  statusUpdated: 'Pembaruan Status',
  slaUpdated: 'Pembaruan SLA',
  resolutionSubmitted: 'Bukti Penyelesaian OPD',
};

function groupDateLabel(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export function ComplaintChatPanel({
  complaintId,
  officialNumber,
  stageLabel,
  assignedAgency,
  rfis = [],
  onOpenFormalRfi,
  onSelectRfiReferences,
  selectedReferenceIds = [],
  onLifecycleSignal,
  onShowToast,
}) {
  const [messages, setMessages] = useState([]);
  const [receipts, setReceipts] = useState([]);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [wsStatus, setWsStatus] = useState('connecting'); // connecting | connected | reconnecting | offline
  const [composerText, setComposerText] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [replyTarget, setReplyTarget] = useState(null);
  const [highlightedId, setHighlightedId] = useState(null);
  const [queuedOffline, setQueuedOffline] = useState([]);
  const [previewAttachment, setPreviewAttachment] = useState(null);

  const latestSeqRef = useRef(0);
  const msgRefs = useRef(new Map());
  const touchStartX = useRef(null);
  const bottomRef = useRef(null);
  const onLifecycleSignalRef = useRef(onLifecycleSignal);

  useEffect(() => {
    onLifecycleSignalRef.current = onLifecycleSignal;
  }, [onLifecycleSignal]);

  const mergeMessages = useCallback((incoming, prepend = false) => {
    setMessages((prev) => {
      const map = new Map(prev.map((m) => [m.messageId, m]));
      for (const m of incoming) {
        map.set(m.messageId, m);
      }
      const next = Array.from(map.values()).sort((a, b) => a.seq - b.seq);
      if (next.length > 0) {
        latestSeqRef.current = Math.max(latestSeqRef.current, next[next.length - 1].seq);
      }
      return prepend ? next : next;
    });
  }, []);

  const loadInitial = useCallback(async () => {
    if (!complaintId || !api.listMessages) return;
    setLoading(true);
    try {
      const res = await api.listMessages(complaintId, { limit: 40 });
      const list = res?.messages || [];
      setMessages(list);
      setReceipts(res?.receipts || []);
      setHasMoreOlder(Boolean(res?.hasMoreOlder));
      if (list.length > 0) {
        const maxSeq = list[list.length - 1].seq;
        latestSeqRef.current = maxSeq;
        void api.updateReceipts?.(complaintId, { lastDeliveredSeq: maxSeq, lastReadSeq: maxSeq }).catch(() => {});
      }
    } catch {
      // keep state
    } finally {
      setLoading(false);
    }
  }, [complaintId]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  // WebSocket real-time connection with automatic reconnect & afterSeq catch-up
  useEffect(() => {
    if (!complaintId || !api.conversationWsUrl) return;
    let cancelled = false;
    let socket = null;
    let reconnectTimer = null;
    let attempt = 0;

    const connect = () => {
      if (cancelled) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setWsStatus('offline');
        reconnectTimer = setTimeout(connect, 3000);
        return;
      }
      const url = api.conversationWsUrl(complaintId, latestSeqRef.current);
      if (!url) {
        setWsStatus('offline');
        return;
      }
      setWsStatus(attempt > 0 ? 'reconnecting' : 'connecting');
      socket = new WebSocket(url);

      socket.onopen = () => {
        attempt = 0;
        setWsStatus('connected');
      };

      socket.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(ev.data);
          if (parsed.eventType === 'message.created' && parsed.payload) {
            mergeMessages([parsed.payload]);
            if (parsed.payload.seq) {
              void api.updateReceipts?.(complaintId, {
                lastDeliveredSeq: parsed.payload.seq,
                lastReadSeq: parsed.payload.seq,
              }).catch(() => {});
            }
            if (parsed.payload.isSystem) {
              onLifecycleSignalRef.current?.();
            }
          } else if (parsed.eventType === 'receipt.updated' && parsed.payload) {
            setReceipts((prev) => {
              const others = prev.filter((r) => r.participantRole !== parsed.payload.participantRole);
              return [...others, parsed.payload];
            });
          } else if (parsed.eventType === 'message.redacted' && parsed.payload?.messageId) {
            setMessages((prev) =>
              prev.map((m) =>
                m.messageId === parsed.payload.messageId
                  ? { ...m, isRedacted: true, body: '[Pesan telah disembunyikan sesuai kebijakan privasi]', attachments: [] }
                  : m
              )
            );
          }
        } catch {
          // ignore malformed frame
        }
      };

      socket.onclose = () => {
        if (cancelled) return;
        attempt += 1;
        setWsStatus('reconnecting');
        reconnectTimer = setTimeout(connect, Math.min(8000, 1000 * attempt));
      };

      socket.onerror = () => {
        socket?.close();
      };
    };

    connect();
    return () => {
      cancelled = true;
      clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [complaintId, mergeMessages]);

  const handleLoadOlder = async () => {
    if (!messages.length || loadingOlder || !api.listMessages) return;
    setLoadingOlder(true);
    try {
      const res = await api.listMessages(complaintId, { beforeSeq: messages[0].seq, limit: 30 });
      mergeMessages(res?.messages || [], true);
      setHasMoreOlder(Boolean(res?.hasMoreOlder));
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleJumpToMessage = async (targetMessageId) => {
    if (!targetMessageId) return;
    let el = msgRefs.current.get(targetMessageId);
    if (!el && api.listMessages) {
      // Load window centered on referenced message outside current pagination page
      try {
        const res = await api.listMessages(complaintId, { aroundMessageId: targetMessageId, limit: 40 });
        if (res?.messages?.length) {
          mergeMessages(res.messages, true);
        }
      } catch {
        onShowToast?.('Pesan referensi sudah tidak tersedia.');
        return;
      }
      setTimeout(() => {
        const afterEl = msgRefs.current.get(targetMessageId);
        if (afterEl) {
          afterEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setHighlightedId(targetMessageId);
          setTimeout(() => setHighlightedId(null), 2000);
        }
      }, 80);
      return;
    }
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedId(targetMessageId);
      setTimeout(() => setHighlightedId(null), 2000);
    }
  };

  const handleUploadAttachment = async (file) => {
    if (!file || !api.uploadMessageAttachment) return;
    setUploading(true);
    try {
      const att = await api.uploadMessageAttachment(complaintId, file);
      setPendingAttachments((prev) => [...prev, att]);
    } catch (err) {
      onShowToast?.(err?.message || 'Gagal mengunggah lampiran.');
    } finally {
      setUploading(false);
    }
  };

  const sendPayloadNow = async (payload, idemKey) => {
    const res = await api.sendMessage(complaintId, payload, idemKey);
    if (res?.message) {
      mergeMessages([res.message]);
    }
    return res;
  };

  const handleSend = async (e) => {
    e?.preventDefault?.();
    const cleanText = composerText.trim();
    if ((!cleanText && pendingAttachments.length === 0) || sending) return;

    const payload = {
      messageType: pendingAttachments.length > 0 && !cleanText ? 'attachment' : 'text',
      body: cleanText,
      attachmentIds: pendingAttachments.map((a) => a.attachmentId),
      replyToMessageId: replyTarget?.messageId || null,
    };
    const idemKey = crypto.randomUUID();

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setQueuedOffline((prev) => [...prev, { payload, idemKey, id: idemKey }]);
      setComposerText('');
      setPendingAttachments([]);
      setReplyTarget(null);
      onShowToast?.('Sedang offline — pesan disimpan sementara untuk dikirim ulang.');
      return;
    }

    setSending(true);
    try {
      await sendPayloadNow(payload, idemKey);
      setComposerText('');
      setPendingAttachments([]);
      setReplyTarget(null);
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      if (err?.status === 0) {
        setQueuedOffline((prev) => [...prev, { payload, idemKey, id: idemKey }]);
        setComposerText('');
        setPendingAttachments([]);
        setReplyTarget(null);
        onShowToast?.('Koneksi terputus — ketuk Kirim Ulang saat online.');
      } else {
        onShowToast?.(err?.message || 'Gagal mengirim pesan.');
      }
    } finally {
      setSending(false);
    }
  };

  const retryQueuedOffline = async () => {
    if (queuedOffline.length === 0) return;
    const remaining = [];
    for (const item of queuedOffline) {
      try {
        await sendPayloadNow(item.payload, item.idemKey);
      } catch {
        remaining.push(item);
      }
    }
    setQueuedOffline(remaining);
    if (remaining.length === 0) onShowToast?.('Semua pesan tertunda berhasil terkirim!');
  };

  const staffMaxReadSeq = receipts
    .filter((r) => r.participantRole !== 'citizen')
    .reduce((acc, r) => Math.max(acc, r.lastReadSeq || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Conversation Header */}
      <div
        style={{
          padding: '10px 12px',
          borderRadius: 12,
          border: '1px solid var(--border-default)',
          background: 'var(--bg-card)',
          color: 'var(--text-primary)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--teal-dark)' }}>
            {officialNumber} • {stageLabel}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {assignedAgency || 'Operator Verifikator SIGMATA'}
          </div>
        </div>
        <span
          style={{
            fontSize: 10.5,
            fontWeight: 700,
            padding: '3px 8px',
            borderRadius: 999,
            background:
              wsStatus === 'connected'
                ? 'var(--teal-light)'
                : wsStatus === 'offline'
                  ? 'rgba(239,68,68,0.16)'
                  : 'rgba(245,158,11,0.16)',
            color: wsStatus === 'connected' ? 'var(--teal-dark)' : wsStatus === 'offline' ? '#ef4444' : '#f59e0b',
            border:
              wsStatus === 'connected'
                ? '1px solid var(--border-default)'
                : wsStatus === 'offline'
                  ? '1px solid rgba(239,68,68,0.4)'
                  : '1px solid rgba(245,158,11,0.4)',
            whiteSpace: 'nowrap',
          }}
        >
          {wsStatus === 'connected' ? '● Live' : wsStatus === 'offline' ? 'Offline' : 'Menyinkronkan...'}
        </span>
      </div>

      {/* Message Stream */}
      <div
        style={{
          border: '1px solid var(--border-default)',
          borderRadius: 14,
          padding: 10,
          minHeight: 280,
          maxHeight: 460,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          background: 'var(--bg-subtle)',
        }}
      >
        {hasMoreOlder && (
          <button
            type="button"
            className="sig-button sig-button--secondary sig-button--sm"
            onClick={handleLoadOlder}
            disabled={loadingOlder}
            style={{ alignSelf: 'center', marginBottom: 4 }}
          >
            {loadingOlder ? 'Memuat pesan lama...' : 'Muat pesan lebih lama'}
          </button>
        )}

        {loading && messages.length === 0 ? (
          <p style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-secondary)', margin: '24px 0' }}>
            Memuat percakapan laporan...
          </p>
        ) : (
          messages.map((m, idx) => {
            const dLabel = groupDateLabel(m.createdAt);
            const showDate = idx === 0 || groupDateLabel(messages[idx - 1].createdAt) !== dLabel;
            const isOwnCitizen = m.senderRole === 'citizen' && !m.isSystem;
            const isRfiCard = m.messageType === 'rfiRequest';
            const linkedRfi = isRfiCard ? rfis.find((r) => r.rfiId === m.rfiId) : null;
            const isHighlighted = highlightedId === m.messageId;
            const isRefChecked = selectedReferenceIds.includes(m.messageId);

            return (
              <div key={m.messageId}>
                {showDate && (
                  <div style={{ textAlign: 'center', margin: '6px 0' }}>
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 600,
                        padding: '2px 10px',
                        borderRadius: 999,
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border-default)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {dLabel}
                    </span>
                  </div>
                )}

                <div
                  ref={(el) => {
                    if (el) msgRefs.current.set(m.messageId, el);
                    else msgRefs.current.delete(m.messageId);
                  }}
                  onTouchStart={(e) => {
                    touchStartX.current = e.touches?.[0]?.clientX ?? null;
                  }}
                  onTouchEnd={(e) => {
                    if (touchStartX.current == null) return;
                    const deltaX = (e.changedTouches?.[0]?.clientX ?? touchStartX.current) - touchStartX.current;
                    touchStartX.current = null;
                    if (deltaX > 48 && !m.isRedacted) {
                      setReplyTarget(m);
                    }
                  }}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: m.isSystem && !isRfiCard ? 'center' : isOwnCitizen ? 'flex-end' : 'flex-start',
                    transition: 'box-shadow 0.25s ease',
                  }}
                >
                  <div
                    style={{
                      maxWidth: m.isSystem && !isRfiCard ? '94%' : '86%',
                      padding: '8px 11px',
                      borderRadius: 12,
                      border: isHighlighted
                        ? '2px solid var(--teal-normal)'
                        : isRfiCard
                          ? '1.5px solid #d97706'
                          : '1px solid var(--border-default)',
                      background: isRfiCard
                        ? 'rgba(245,158,11,0.16)'
                        : isOwnCitizen
                          ? 'var(--teal-light)'
                          : 'var(--bg-card)',
                      color: 'var(--text-primary)',
                      boxShadow: isHighlighted ? '0 0 0 4px rgba(13,148,136,0.22)' : 'var(--shadow-sm)',
                      fontSize: 12.5,
                    }}
                  >
                    {/* Header: Sender + Type badge */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 3 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: isRfiCard ? '#f59e0b' : 'var(--teal-dark)' }}>
                        {m.isSystem ? TYPE_LABEL[m.messageType] || 'Sistem' : m.senderDisplayName}
                        {m.senderAgencyLabel ? ` (${m.senderAgencyLabel})` : ''}
                      </span>
                      {!m.isRedacted && (
                        <button
                          type="button"
                          onClick={() => setReplyTarget(m)}
                          aria-label={`Balas pesan ${m.seq}`}
                          style={{
                            background: 'none',
                            border: 'none',
                            fontSize: 11,
                            fontWeight: 700,
                            color: 'var(--teal-normal)',
                            cursor: 'pointer',
                            padding: 0,
                          }}
                        >
                          Balas
                        </button>
                      )}
                    </div>

                    {/* Quoted Reply Preview Inside Bubble */}
                    {m.replyTo && (
                      <button
                        type="button"
                        onClick={() => void handleJumpToMessage(m.replyTo.messageId)}
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          marginBottom: 6,
                          padding: '5px 8px',
                          borderRadius: 8,
                          border: '1px solid var(--border-light)',
                          borderLeft: '3px solid var(--teal-normal)',
                          background: 'var(--bg-subtle)',
                          color: 'var(--text-primary)',
                          cursor: 'pointer',
                          fontSize: 11.5,
                        }}
                      >
                        <div style={{ fontWeight: 700, color: 'var(--teal-dark)' }}>
                          {m.replyTo.isUnavailable ? 'Pesan Tidak Tersedia' : m.replyTo.senderDisplayName || m.replyTo.senderRole}
                        </div>
                        <div style={{ color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {m.replyTo.hasAttachment ? `📎 ${m.replyTo.attachmentFileName || 'Lampiran'} — ` : ''}
                          {m.replyTo.previewText}
                        </div>
                      </button>
                    )}

                    {/* Message Body */}
                    <p style={{ margin: 0, whiteSpace: 'pre-wrap', fontStyle: m.isRedacted ? 'italic' : 'normal', color: m.isRedacted ? 'var(--text-secondary)' : 'var(--text-primary)' }}>
                      {m.body}
                    </p>

                    {/* Attachments */}
                    {!m.isRedacted && m.attachments?.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                        {m.attachments.map((att) => {
                          const attUrl = api.messageAttachmentUrl(complaintId, att.attachmentId);
                          const isImg =
                            att.mimeType?.startsWith('image/') ||
                            /\.(png|jpe?g|webp|gif)$/i.test(att.fileName || '');
                          if (isImg && attUrl) {
                            return (
                              <button
                                key={att.attachmentId}
                                type="button"
                                onClick={() =>
                                  setPreviewAttachment({
                                    url: attUrl,
                                    title: att.fileName || 'Lampiran Pesan',
                                  })
                                }
                                style={{
                                  display: 'flex',
                                  flexDirection: 'column',
                                  alignItems: 'flex-start',
                                  gap: 4,
                                  padding: 0,
                                  border: 'none',
                                  background: 'transparent',
                                  cursor: 'pointer',
                                  textAlign: 'left',
                                }}
                                aria-label={`Lihat gambar ${att.fileName}`}
                              >
                                <img
                                  src={attUrl}
                                  alt={att.fileName || 'Lampiran gambar'}
                                  loading="lazy"
                                  style={{
                                    width: '100%',
                                    maxWidth: 240,
                                    maxHeight: 220,
                                    objectFit: 'cover',
                                    borderRadius: 10,
                                    border: '1px solid var(--border-default)',
                                    display: 'block',
                                    background: 'var(--bg-subtle)',
                                  }}
                                />
                                <span style={{ fontSize: 10.5, color: 'var(--text-secondary)' }}>
                                  {att.fileName} ({Math.max(1, Math.round((att.sizeBytes || 0) / 1024))} KB)
                                </span>
                              </button>
                            );
                          }
                          return (
                            <a
                              key={att.attachmentId}
                              href={attUrl}
                              target="_blank"
                              rel="noreferrer"
                              style={{ fontSize: 11.5, color: 'var(--teal-normal)', fontWeight: 600, textDecoration: 'underline' }}
                            >
                              📎 {att.fileName} ({Math.max(1, Math.round((att.sizeBytes || 0) / 1024))} KB)
                            </a>
                          );
                        })}
                      </div>
                    )}

                    {/* Interactive RFI Card Action inside Conversation */}
                    {isRfiCard && m.rfiId && (
                      <div style={{ marginTop: 8, paddingTop: 6, borderTop: '1px dashed rgba(217,119,6,0.45)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {m.structuredPayload?.citizenInstructions && (
                          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                            Instruksi: {String(m.structuredPayload.citizenInstructions)}
                          </div>
                        )}
                        <div style={{ fontSize: 11, color: '#d97706', fontWeight: 600 }}>
                          Status RFI: {linkedRfi?.status || String(m.structuredPayload?.status || 'open')} • Catatan: membalas pesan biasa tidak menyelesaikan RFI.
                        </div>
                        {(!linkedRfi || linkedRfi.status === 'open' || linkedRfi.status === 'follow_up_required') && (
                          <button
                            type="button"
                            className="sig-button sig-button--primary sig-button--sm"
                            onClick={() => onOpenFormalRfi?.(linkedRfi || { rfiId: m.rfiId, sequenceNumber: m.structuredPayload?.sequenceNumber || 1, items: m.structuredPayload?.items || [] })}
                          >
                            Isi Formulir Resmi RFI
                          </button>
                        )}
                      </div>
                    )}

                    {/* Optional selector when citizen wants to cite this chat message in a formal RFI response */}
                    {onSelectRfiReferences && !m.isRedacted && (
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 4, fontSize: 10.5, color: 'var(--text-secondary)' }}>
                        <input
                          type="checkbox"
                          checked={isRefChecked}
                          onChange={() => onSelectRfiReferences(m.messageId)}
                        />
                        Rujuk untuk RFI (#{m.seq})
                      </label>
                    )}

                    {/* Timestamp & Read Receipts */}
                    <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 6, marginTop: 4, fontSize: 10, color: 'var(--text-secondary)' }}>
                      <span>#{m.seq} • {new Date(m.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>
                      {isOwnCitizen && (
                        <span aria-label={staffMaxReadSeq >= m.seq ? 'Dibaca petugas' : 'Terkirim'}>
                          {staffMaxReadSeq >= m.seq ? '✓✓' : '✓'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Offline retry banner */}
      {queuedOffline.length > 0 && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '6px 10px',
            borderRadius: 10,
            background: 'rgba(245,158,11,0.16)',
            border: '1px solid rgba(245,158,11,0.45)',
            color: 'var(--text-primary)',
            fontSize: 11.5,
          }}
        >
          <span>{queuedOffline.length} pesan menunggu dikirim ulang</span>
          <button type="button" className="sig-button sig-button--primary sig-button--sm" onClick={retryQueuedOffline}>
            Kirim Ulang
          </button>
        </div>
      )}

      {/* Quoted Reply Banner Above Composer */}
      {replyTarget && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            padding: '6px 10px',
            borderRadius: 10,
            border: '1px solid var(--border-default)',
            borderLeft: '3px solid var(--teal-normal)',
            background: 'var(--bg-card)',
            color: 'var(--text-primary)',
            fontSize: 11.5,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <strong style={{ color: 'var(--teal-dark)' }}>Membalas {replyTarget.senderDisplayName}</strong>
            <div style={{ color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {replyTarget.body}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReplyTarget(null)}
            aria-label="Batalkan balasan"
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}
          >
            <CloseIcon size={14} color="var(--text-secondary)" />
          </button>
        </div>
      )}

      {/* Pending attachments preview */}
      {pendingAttachments.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {pendingAttachments.map((att) => (
            <span
              key={att.attachmentId}
              style={{
                fontSize: 11,
                padding: '3px 8px',
                borderRadius: 8,
                background: 'var(--teal-light)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-default)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              📎 {att.fileName}
              <button
                type="button"
                onClick={() => setPendingAttachments((prev) => prev.filter((a) => a.attachmentId !== att.attachmentId))}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontWeight: 700, color: 'var(--text-secondary)' }}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Message Composer */}
      <form onSubmit={handleSend} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 38,
            height: 38,
            borderRadius: 999,
            border: '1px solid var(--border-default)',
            background: 'var(--bg-card)',
            cursor: 'pointer',
            flexShrink: 0,
          }}
          title="Lampirkan foto atau PDF"
        >
          <input
            type="file"
            accept="image/*,application/pdf"
            style={{ display: 'none' }}
            disabled={uploading}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadAttachment(f);
              e.target.value = '';
            }}
          />
          <UploadTrayIcon size={18} color="var(--teal-normal)" />
        </label>

        <input
          type="text"
          value={composerText}
          onChange={(e) => setComposerText(e.target.value)}
          placeholder={uploading ? 'Mengunggah lampiran...' : 'Tulis pesan tindak lanjut...'}
          style={{
            flex: 1,
            height: 38,
            borderRadius: 999,
            border: '1px solid var(--border-default)',
            background: 'var(--bg-card)',
            color: 'var(--text-primary)',
            padding: '0 14px',
            fontSize: 13,
          }}
        />

        <button
          type="submit"
          className="sig-button sig-button--primary sig-button--sm"
          disabled={sending || uploading || (!composerText.trim() && pendingAttachments.length === 0)}
          style={{ height: 38, borderRadius: 999, padding: '0 16px' }}
        >
          {sending ? '...' : 'Kirim'}
        </button>
      </form>

      <ImageViewerModal
        isOpen={Boolean(previewAttachment)}
        onClose={() => setPreviewAttachment(null)}
        images={previewAttachment ? [previewAttachment.url] : []}
        title={previewAttachment?.title || 'Lampiran Pesan'}
        subtitle={officialNumber}
      />
    </div>
  );
}
