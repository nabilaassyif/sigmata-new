import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navbar } from '../components/common/Navbar';
import { Button } from '../components/common/Button';
import { ComplaintChatPanel } from '../components/messaging/ComplaintChatPanel';
import { DetailLaporanPage } from './DetailLaporanPage';
import { useAccessibleDialog } from '../hooks/useAccessibleDialog';
import {
  ArrowUpRightIcon,
  CloseIcon,
  QuestionBareIcon,
  UserIcon,
} from '../components/icons/Icons';
import { api, statusLabel } from '../api';

function formatShortTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace(':', '.');
}

function formatDdMmYyyy(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

export function ChatPage({
  onOpenMenu,
  onOpenSearch,
  onLogoClick,
  myReports = [],
  userLocation = 'Kota Tangerang',
  unreadChatCount = 0,
  onRefreshConversations,
  onShowToast,
}) {
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedConv, setSelectedConv] = useState(null);
  const [showDetailReport, setShowDetailReport] = useState(null);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const helpDialogRef = useAccessibleDialog({
    isOpen: showHelpModal,
    onClose: () => setShowHelpModal(false),
  });

  const loadConversations = useCallback(async () => {
    if (!api.listConversations) {
      setLoading(false);
      return;
    }
    try {
      const list = await api.listConversations();
      setConversations(Array.isArray(list) ? list : []);
    } catch {
      // Keep previous list on transient error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    if (!api.listConversations) {
      const id = setTimeout(() => { if (active) setLoading(false); }, 0);
      return () => { active = false; clearTimeout(id); };
    }
    api.listConversations()
      .then((list) => {
        if (active) setConversations(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        // Keep previous list on transient error
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const myReportMap = useMemo(() => {
    const map = new Map();
    for (const r of myReports) {
      if (r?.id) map.set(r.id, r);
    }
    return map;
  }, [myReports]);

  const enrichedConversations = useMemo(() => {
    return conversations.map((conv) => {
      const linked = myReportMap.get(conv.complaintId);
      const operatorName = conv.operatorName || 'Petugas Verifikator';
      const agencyLabel = conv.agency || linked?.agency || 'Operator SIGMATA';
      const siteLabel =
        conv.siteLabel ||
        [linked?.district, linked?.city].filter(Boolean).join(', ') ||
        userLocation ||
        'SIGMATA';
      const officialNumber =
        conv.officialNumber ||
        linked?.officialNumber ||
        `ID-${String(conv.complaintId || '').slice(0, 8)}`;
      const category = (conv.category || linked?.category || 'LAPORAN WARGA').toUpperCase();
      const description = conv.description || linked?.effectiveDescription || linked?.description || conv.title || '';
      const district = conv.district || linked?.district || '';
      const city = conv.city || linked?.city || '';
      const locationText = [district, city].filter(Boolean).join(', ') || linked?.location || siteLabel;
      const createdAt = linked?.createdAt || conv.lastMessageAt || new Date().toISOString();
      const image = linked?.image || (linked?.images?.[0] ?? null);

      return {
        ...conv,
        linkedReport: linked || {
          id: conv.complaintId,
          officialNumber,
          title: conv.title || '',
          category,
          description,
          district: district || siteLabel,
          city,
          location: locationText,
          agency: agencyLabel,
          rawStatus: 'pending',
          workflowStage: conv.workflowStage || 'pending_verification',
          status: statusLabel(null, conv.workflowStage),
          date: formatDdMmYyyy(createdAt),
          createdAt,
          slaDueAt: conv.slaDueAt || null,
          image,
        },
        operatorName,
        agencyLabel,
        siteLabel,
        officialNumber,
        category,
        description,
        locationText,
        createdAt,
        image,
      };
    });
  }, [conversations, myReportMap, userLocation]);

  const activeConv = useMemo(() => {
    if (!selectedConv) return null;
    return (
      enrichedConversations.find((c) => c.complaintId === selectedConv.complaintId) ||
      selectedConv
    );
  }, [enrichedConversations, selectedConv]);

  if (showDetailReport) {
    return (
      <DetailLaporanPage
        report={showDetailReport}
        initialTab="detail"
        onBack={() => {
          setShowDetailReport(null);
          void loadConversations();
          void onRefreshConversations?.();
        }}
        onShowToast={onShowToast}
      />
    );
  }

  if (activeConv) {
    const hasRenderablePhoto =
      typeof activeConv.image === 'string' &&
      (activeConv.image.startsWith('http') ||
        activeConv.image.startsWith('blob:') ||
        activeConv.image.startsWith('data:') ||
        activeConv.image.startsWith('/api/'));

    const contextCard = (
      <div className="sig-chat-context-card">
        <div className="sig-chat-context-card__category">[{activeConv.category}]</div>
        <div className="sig-chat-context-card__body">
          <p className="sig-chat-context-card__desc">{activeConv.description}</p>
          <div className="sig-chat-context-card__thumb">
            {hasRenderablePhoto ? (
              <img src={activeConv.image} alt="Foto laporan" />
            ) : (
              <div className="sig-chat-context-card__checkerboard" />
            )}
          </div>
        </div>
        <div className="sig-chat-context-card__divider" />
        <div className="sig-chat-context-card__footer">
          <div className="sig-chat-context-card__meta">
            <strong>{activeConv.locationText}</strong>
            <span>{formatDdMmYyyy(activeConv.createdAt)}</span>
          </div>
          <button
            type="button"
            className="sig-chat-context-card__detail-btn"
            onClick={() => setShowDetailReport(activeConv.linkedReport)}
          >
            <span>Buka Detail</span>
            <ArrowUpRightIcon size={14} color="var(--teal-normal)" />
          </button>
        </div>
      </div>
    );

    return (
      <div className="sig-page sig-chat-room-page">
        <header className="sig-chat-room__header">
          <div className="sig-chat-room__topbar">
            <button
              type="button"
              className="sig-chat-room__icon-btn"
              onClick={() => {
                setSelectedConv(null);
                void loadConversations();
                void onRefreshConversations?.();
              }}
              aria-label="Kembali ke daftar chat"
            >
              <CloseIcon size={20} color="#ffffff" />
            </button>
            <h1 className="sig-chat-room__title">Chat</h1>
            <button
              type="button"
              className="sig-chat-room__icon-btn"
              onClick={() => setShowHelpModal(true)}
              aria-label="Bantuan chat"
            >
              <QuestionBareIcon size={20} color="#ffffff" />
            </button>
          </div>

          <div className="sig-chat-room__operator">
            <div className="sig-chat-room__avatar">
              <UserIcon size={22} color="#045959" />
            </div>
            <div className="sig-chat-room__operator-meta">
              <div className="sig-chat-room__operator-name">
                <strong>{activeConv.operatorName}</strong>
                <span> • {activeConv.agencyLabel}</span>
              </div>
              <div className="sig-chat-room__operator-sub">
                {activeConv.siteLabel} | {activeConv.officialNumber}
              </div>
            </div>
          </div>
        </header>

        <div className="sig-chat-room__sheet">
          <ComplaintChatPanel
            variant="room"
            complaintId={activeConv.complaintId}
            officialNumber={activeConv.officialNumber}
            stageLabel={statusLabel(null, activeConv.workflowStage)}
            assignedAgency={activeConv.agencyLabel}
            contextCard={contextCard}
            onReceiptsUpdated={() => {
              void loadConversations();
              void onRefreshConversations?.();
            }}
            onShowToast={onShowToast}
          />
        </div>

        {showHelpModal && (
          <div
            className="sig-modal-backdrop"
            onClick={() => setShowHelpModal(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="sig-chat-help-title"
          >
            <div ref={helpDialogRef} className="sig-modal" onClick={(e) => e.stopPropagation()}>
              <h3 id="sig-chat-help-title" className="sig-modal__title">Tentang Fitur Chat Laporan</h3>
              <p className="sig-modal__body" style={{ lineHeight: 1.55 }}>
                Ruang chat ini terhubung langsung dengan laporan{' '}
                <strong>{activeConv.officialNumber}</strong> untuk koordinasi tindak lanjut bersama operator atau petugas OPD terkait.
                <br />
                <br />
                Ketuk <strong>Buka Detail</strong> untuk melihat progres SLA, linimasa audit, dan formulir RFI resmi.
              </p>
              <Button variant="primary" size="md" fullWidth onClick={() => setShowHelpModal(false)}>
                Mengerti
              </Button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="sig-page sig-page--chat">
      <Navbar
        onMenuClick={onOpenMenu}
        onSearchClick={onOpenSearch}
        onLogoClick={onLogoClick}
        hasUnreadChat={unreadChatCount > 0}
      />

      <section className="sig-filter-bar sig-chat-list-header" aria-label="Header percakapan">
        <div className="sig-filter-bar__top-row" style={{ marginBottom: 0 }}>
          <h1 className="sig-filter-bar__title">Chat</h1>
        </div>
      </section>

      <main className="sig-page__content">
        {loading ? (
          <div className="sig-empty-state" style={{ textAlign: 'center', padding: '40px 20px', borderRadius: 16 }}>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Memuat daftar percakapan...</p>
          </div>
        ) : enrichedConversations.length === 0 ? (
          <div className="sig-empty-state" style={{ textAlign: 'center', padding: '40px 20px', borderRadius: 16 }}>
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 6 }}>
              Belum ada percakapan laporan.
            </p>
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Percakapan dengan operator &amp; petugas OPD akan muncul di sini setelah Anda mengirim laporan.
            </p>
          </div>
        ) : (
          <div className="sig-chat-list">
            {enrichedConversations.map((conv) => (
              <button
                key={conv.conversationId || conv.complaintId}
                type="button"
                className="sig-chat-list-item"
                onClick={() => setSelectedConv(conv)}
              >
                <div className="sig-chat-list-item__avatar">
                  <UserIcon size={22} color="#045959" />
                </div>

                <div className="sig-chat-list-item__body">
                  <div className="sig-chat-list-item__top">
                    <span className="sig-chat-list-item__title">
                      <strong>{conv.operatorName}</strong>
                      <span> • {conv.agencyLabel}</span>
                    </span>
                    <span className="sig-chat-list-item__time">
                      {formatShortTime(conv.lastMessageAt)}
                    </span>
                  </div>

                  <div className="sig-chat-list-item__bottom">
                    <span className="sig-chat-list-item__preview">
                      {conv.lastMessagePreview || 'Ketuk untuk melihat percakapan laporan.'}
                    </span>
                    {conv.unreadCount > 0 && (
                      <span className="sig-chat-list-item__badge">
                        {conv.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
