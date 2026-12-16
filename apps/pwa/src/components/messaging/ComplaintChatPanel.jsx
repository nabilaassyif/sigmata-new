import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api';
import { UploadTrayIcon, CloseIcon, PlusIcon, SendPlaneIcon } from '../icons/Icons';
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
  hasActionableRfi = false,
  onOpenFormalRfi,
  onSelectRfiReferences,
  selectedReferenceIds = [],
  onLifecycleSignal,
  onReceiptsUpdated,
  onShowToast,
  variant = 'embedded', // 'embedded' | 'room'
  contextCard = null,
}) {
  const [messages, setMessages] = useState([]);
  const [receipts, setReceipts] = useState([]);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [wsStatus, setWsStatus] = useState('connecting'); // connecting | connected | reconnecting | local | offline
  const [composerText, setComposerText] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [replyTarget, setReplyTarget] = useState(null);
  const [highlightedId, setHighlightedId] = useState(null);
  const [queuedOffline, setQueuedOffline] = useState([]);
  const [previewAttachment, setPreviewAttachment] = useState(null);
  const [fallbackWeekday] = useState(() => new Date().toLocaleDateString('id-ID', { weekday: 'long' }));

  const latestSeqRef = useRef(0);
  const msgRefs = useRef(new Map());
  const touchStartX = useRef(null);
  const bottomRef = useRef(null);
  const initialScrolledRef = useRef(false);
  const onLifecycleSignalRef = useRef(onLifecycleSignal);
  const onReceiptsUpdatedRef = useRef(onReceiptsUpdated);

  useEffect(() => {
    onLifecycleSignalRef.current = onLifecycleSignal;
  }, [onLifecycleSignal]);

  useEffect(() => {
    onReceiptsUpdatedRef.current = onReceiptsUpdated;
  }, [onReceiptsUpdated]);

  const mergeMessages = useCallback((incoming) => {
    setMessages((prev) => {
      const map = new Map(prev.map((m) => [m.messageId, m]));
      for (const m of incoming) {
        map.set(m.messageId, m);
      }
      const next = Array.from(map.values()).sort((a, b) => a.seq - b.seq);
      if (next.length > 0) {
        latestSeqRef.current = Math.max(latestSeqRef.current, next[next.length - 1].seq);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (!complaintId || !api.listMessages) return undefined;
    let active = true;
    initialScrolledRef.current = false;
    api.listMessages(complaintId, { limit: 40 })
      .then((res) => {
        if (!active) return;
        const list = res?.messages || [];
        setMessages(list);
        setReceipts(res?.receipts || []);
        setHasMoreOlder(Boolean(res?.hasMoreOlder));
        if (list.length > 0) {
          const maxSeq = list[list.length - 1].seq;
          latestSeqRef.current = maxSeq;
          void api.updateReceipts?.(complaintId, { lastDeliveredSeq: maxSeq, lastReadSeq: maxSeq })
            .then(() => onReceiptsUpdatedRef.current?.())
            .catch(() => {});
        }
      })
      .catch(() => {
        // keep state
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [complaintId]);

  useEffect(() => {
    if (!loading && messages.length > 0 && !initialScrolledRef.current) {
      initialScrolledRef.current = true;
      bottomRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
    }
  }, [loading, messages.length]);

  // WebSocket real-time connection with automatic reconnect & afterSeq catch-up
  useEffect(() => {
    if (!complaintId || !api.conversationWsUrl) {
      const id = setTimeout(() => {
        setWsStatus(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'local');
      }, 0);
      return () => clearTimeout(id);
    }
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
        setWsStatus('local');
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
              })
                .then(() => onReceiptsUpdatedRef.current?.())
                .catch(() => {});
            }
            if (parsed.payload.isSystem) {
              onLifecycleSignalRef.current?.();
            }
            setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 40);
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
      mergeMessages(res?.messages || []);
      setHasMoreOlder(Boolean(res?.hasMoreOlder));
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleJumpToMessage = async (targetMessageId) => {
    if (!targetMessageId) return;
    const el = msgRefs.current.get(targetMessageId);
    if (!el && api.listMessages) {
      try {
        const res = await api.listMessages(complaintId, { aroundMessageId: targetMessageId, limit: 40 });
        if (res?.messages?.length) {
          mergeMessages(res.messages);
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
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 30);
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

  const statusPillLabel =
    wsStatus === 'connected'
      ? '● Live'
      : wsStatus === 'local'
        ? '● Terhubung'
        : wsStatus === 'offline'
          ? 'Offline'
          : 'Menyinkronkan...';

  const statusPillTone =
    wsStatus === 'connected' || wsStatus === 'local'
      ? 'is-online'
      : wsStatus === 'offline'
        ? 'is-offline'
        : 'is-syncing';

  const isRoom = variant === 'room';

  const formatWibTime = (iso) => {
    const t = new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace(':', '.');
    return `${t} WIB`;
  };

  const formatSize = (bytes = 0) => {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  };

  return (
    <div className={`sig-chat-panel ${isRoom ? 'sig-chat-panel--room' : ''}`}>
      {/* Conversation Header (hidden in full-room view where teal header is shown above) */}
      {!isRoom && (
        <div className="sig-chat-header">
          <div className="sig-chat-header__meta">
            <div className="sig-chat-header__title">
              {officialNumber} • {stageLabel}
            </div>
            <div className="sig-chat-header__sub">
              {assignedAgency || 'Operator Verifikator SIGMATA'}
            </div>
          </div>
          <span className={`sig-chat-status-pill ${statusPillTone}`}>
            {statusPillLabel}
          </span>
        </div>
      )}

      {/* Message Stream */}
      <div className={`sig-chat-stream ${isRoom ? 'is-room' : ''}`}>
        {hasMoreOlder && (
          <button
            type="button"
            className="sig-button sig-button--secondary sig-button--sm sig-chat-load-older"
            onClick={handleLoadOlder}
            disabled={loadingOlder}
          >
            {loadingOlder ? 'Memuat pesan lama...' : 'Muat pesan lebih lama'}
          </button>
        )}

        {isRoom && contextCard && (
          <>
            {messages.length === 0 && (
              <div className="sig-chat-date-divider">
                <span className="sig-chat-date-pill">
                  {fallbackWeekday}
                </span>
              </div>
            )}
            {messages.length > 0 && (
              <div className="sig-chat-date-divider">
                <span className="sig-chat-date-pill">
                  {new Date(messages[0].createdAt).toLocaleDateString('id-ID', { weekday: 'long' })}
                </span>
              </div>
            )}
            {contextCard}
          </>
        )}

        {loading && messages.length === 0 ? (
          <div className="sig-chat-empty">Memuat percakapan laporan...</div>
        ) : messages.length === 0 ? (
          <div className="sig-chat-empty">
            Belum ada pesan tindak lanjut. Kirim pesan untuk berkomunikasi dengan petugas.
          </div>
        ) : (
          <div className="sig-chat-messages">
            {messages.map((m, idx) => {
              const dLabel = groupDateLabel(m.createdAt);
              const showDate = isRoom
                ? idx > 0 && groupDateLabel(messages[idx - 1].createdAt) !== dLabel
                : idx === 0 || groupDateLabel(messages[idx - 1].createdAt) !== dLabel;
              const isOwnCitizen = m.senderRole === 'citizen' && !m.isSystem;
              const isRfiCard = m.messageType === 'rfiRequest';
              const isSystemCard = m.isSystem && !isRfiCard;
              const linkedRfi = isRfiCard ? rfis.find((r) => r.rfiId === m.rfiId) : null;
              const isHighlighted = highlightedId === m.messageId;
              const isRefChecked = selectedReferenceIds.includes(m.messageId);

              const rowClass = isSystemCard
                ? 'is-system'
                : isOwnCitizen
                  ? 'is-citizen'
                  : 'is-staff';

              const bubbleClass = [
                'sig-chat-bubble',
                isRoom ? 'is-room' : '',
                isRfiCard ? 'is-rfi' : isSystemCard ? 'is-system' : isOwnCitizen ? 'is-citizen' : 'is-staff',
                isHighlighted ? 'is-highlighted' : '',
              ]
                .filter(Boolean)
                .join(' ');

              return (
                <div key={m.messageId} className="sig-chat-item-group">
                  {showDate && (
                    <div className="sig-chat-date-divider">
                      <span className="sig-chat-date-pill">{dLabel}</span>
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
                    className={`sig-chat-row ${rowClass}`}
                  >
                    <div className={bubbleClass}>
                      {(!isRoom || isSystemCard || isRfiCard) && (
                        <div className="sig-chat-bubble__header">
                          <span className={`sig-chat-bubble__sender ${isRfiCard ? 'is-rfi' : ''}`}>
                            {m.isSystem ? TYPE_LABEL[m.messageType] || 'Sistem' : m.senderDisplayName}
                            {m.senderAgencyLabel ? ` (${m.senderAgencyLabel})` : ''}
                          </span>
                          {!m.isRedacted && (
                            <button
                              type="button"
                              onClick={() => setReplyTarget(m)}
                              aria-label={`Balas pesan ${m.seq}`}
                              className="sig-chat-bubble__reply-btn"
                            >
                              Balas
                            </button>
                          )}
                        </div>
                      )}

                      {m.replyTo && (
                        <button
                          type="button"
                          onClick={() => void handleJumpToMessage(m.replyTo.messageId)}
                          className="sig-chat-quote"
                        >
                          <div className="sig-chat-quote__sender">
                            {m.replyTo.isUnavailable ? 'Pesan Tidak Tersedia' : m.replyTo.senderDisplayName || m.replyTo.senderRole}
                          </div>
                          <div className="sig-chat-quote__preview">
                            {m.replyTo.hasAttachment ? `Lampiran: ${m.replyTo.attachmentFileName || 'Berkas'} — ` : ''}
                            {m.replyTo.previewText}
                          </div>
                        </button>
                      )}

                      {m.body && (
                        <p className={`sig-chat-bubble__body ${m.isRedacted ? 'is-redacted' : ''}`}>
                          {m.body}
                        </p>
                      )}

                      {!m.isRedacted && m.attachments?.length > 0 && (
                        <div className="sig-chat-attachments">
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
                                  className="sig-chat-att-img-btn"
                                  aria-label={`Lihat gambar ${att.fileName}`}
                                >
                                  <img
                                    src={attUrl}
                                    alt={att.fileName || 'Lampiran gambar'}
                                    loading="lazy"
                                    className="sig-chat-att-img"
                                  />
                                  <span className="sig-chat-att-meta">
                                    {att.fileName} ({formatSize(att.sizeBytes)})
                                  </span>
                                </button>
                              );
                            }
                            const isPdf = att.mimeType === 'application/pdf' || /\.pdf$/i.test(att.fileName || '');
                            if (isRoom) {
                              return (
                                <a
                                  key={att.attachmentId}
                                  href={attUrl || '#'}
                                  target={attUrl ? '_blank' : undefined}
                                  rel={attUrl ? 'noreferrer' : undefined}
                                  onClick={(e) => {
                                    if (!attUrl) e.preventDefault();
                                  }}
                                  className="sig-chat-file-card"
                                >
                                  <span className="sig-chat-file-card__badge">
                                    {isPdf ? 'PDF' : 'FILE'}
                                  </span>
                                  <span className="sig-chat-file-card__info">
                                    <strong>{att.fileName || 'Judul file'}</strong>
                                    <small>{formatSize(att.sizeBytes)}</small>
                                  </span>
                                </a>
                              );
                            }
                            return (
                              <a
                                key={att.attachmentId}
                                href={attUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="sig-chat-att-link"
                              >
                                {att.fileName} ({formatSize(att.sizeBytes)})
                              </a>
                            );
                          })}
                        </div>
                      )}

                      {isRfiCard && m.rfiId && (
                        <div className="sig-chat-rfi-box">
                          {m.structuredPayload?.citizenInstructions && (
                            <div className="sig-chat-rfi-box__instructions">
                              Instruksi: {String(m.structuredPayload.citizenInstructions)}
                            </div>
                          )}
                          <div className="sig-chat-rfi-box__status">
                            Status RFI: {linkedRfi?.status || String(m.structuredPayload?.status || 'open')} • Membalas pesan biasa tidak menyelesaikan RFI.
                          </div>
                          {onOpenFormalRfi && (!linkedRfi || linkedRfi.status === 'open' || linkedRfi.status === 'follow_up_required') && (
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

                      {hasActionableRfi && onSelectRfiReferences && !m.isRedacted && (
                        <label className="sig-chat-rfi-ref">
                          <input
                            type="checkbox"
                            checked={isRefChecked}
                            onChange={() => onSelectRfiReferences(m.messageId)}
                          />
                          <span>Rujuk untuk RFI (#{m.seq})</span>
                        </label>
                      )}

                      {!isRoom && (
                        <div className="sig-chat-bubble__footer">
                          <span>
                            #{m.seq} • {new Date(m.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                          {isOwnCitizen && (
                            <span aria-label={staffMaxReadSeq >= m.seq ? 'Dibaca petugas' : 'Terkirim'}>
                              {staffMaxReadSeq >= m.seq ? '✓✓' : '✓'}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {isRoom && !isSystemCard && (
                      <div className={`sig-chat-room-time ${isOwnCitizen ? 'is-citizen' : 'is-staff'}`}>
                        <span>{formatWibTime(m.createdAt)}</span>
                        {!m.isRedacted && (
                          <button
                            type="button"
                            onClick={() => setReplyTarget(m)}
                            className="sig-chat-room-reply-trigger"
                          >
                            Balas
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Offline retry banner */}
      {queuedOffline.length > 0 && (
        <div className="sig-chat-offline-queue">
          <span>{queuedOffline.length} pesan menunggu dikirim ulang</span>
          <button type="button" className="sig-button sig-button--primary sig-button--sm" onClick={retryQueuedOffline}>
            Kirim Ulang
          </button>
        </div>
      )}

      {/* Quoted Reply Banner Above Composer */}
      {replyTarget && (
        <div className="sig-chat-reply-banner">
          <div className="sig-chat-reply-banner__copy">
            <strong>Membalas {replyTarget.senderDisplayName}</strong>
            <div>{replyTarget.body}</div>
          </div>
          <button
            type="button"
            onClick={() => setReplyTarget(null)}
            aria-label="Batalkan balasan"
            className="sig-chat-reply-banner__close"
          >
            <CloseIcon size={14} color="var(--text-secondary)" />
          </button>
        </div>
      )}

      {/* Pending attachments preview */}
      {pendingAttachments.length > 0 && (
        <div className="sig-chat-pending-atts">
          {pendingAttachments.map((att) => (
            <span key={att.attachmentId} className="sig-chat-pending-chip">
              <span>{att.fileName}</span>
              <button
                type="button"
                onClick={() => setPendingAttachments((prev) => prev.filter((a) => a.attachmentId !== att.attachmentId))}
                aria-label={`Hapus lampiran ${att.fileName}`}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Message Composer */}
      <form onSubmit={handleSend} className={`sig-chat-composer ${isRoom ? 'is-room' : ''}`}>
        <label
          className={`sig-chat-composer__attach ${isRoom ? 'is-room' : ''}`}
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
          {isRoom ? (
            <PlusIcon size={17} color="var(--teal-normal)" />
          ) : (
            <UploadTrayIcon size={18} color="var(--teal-normal)" />
          )}
        </label>

        <input
          type="text"
          value={composerText}
          onChange={(e) => setComposerText(e.target.value)}
          aria-label="Ketik pesan percakapan"
          placeholder={uploading ? 'Mengunggah lampiran...' : isRoom ? 'Tulis pesan...' : 'Tulis pesan tindak lanjut...'}
          className="sig-chat-composer__input"
        />

        {isRoom ? (
          <button
            type="submit"
            className="sig-chat-composer__send-icon-btn"
            aria-label="Kirim pesan"
            disabled={sending || uploading || (!composerText.trim() && pendingAttachments.length === 0)}
          >
            <SendPlaneIcon size={22} color="var(--teal-normal)" />
          </button>
        ) : (
          <button
            type="submit"
            className="sig-button sig-button--primary sig-button--sm sig-chat-composer__send"
            disabled={sending || uploading || (!composerText.trim() && pendingAttachments.length === 0)}
          >
            {sending ? '...' : 'Kirim'}
          </button>
        )}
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
