import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftIcon,
  ShareIcon,
  LocationPinIconSolid,
  UpvoteIcon,
  UploadTrayIcon,
  CloseIcon,
  UserIcon,
  AlertCircleIcon,
} from '../components/icons/Icons';
import { ThemeToggleButton } from '../components/common/ThemeToggleButton';
import { ImageViewerModal } from '../components/common/ImageViewerModal';
import { UpvoteBottomSheet } from '../components/common/UpvoteBottomSheet';
import { ComplaintChatPanel } from '../components/messaging/ComplaintChatPanel';
import { useAccessibleDialog } from '../hooks/useAccessibleDialog';
import { useComplaintFeedback } from '../hooks/useComplaintFeedback';
import { api, buildTrackingSteps, formatDeadlineCountdown, formatSlaCountdown, getPriorityMeta, statusLabel } from '../api';

const RFI_STATUS_LABEL = {
  open: 'Menunggu Jawaban Anda',
  follow_up_required: 'Perlu Klarifikasi Lanjutan',
  responded: 'Menunggu Tinjauan Petugas',
  under_review: 'Sedang Ditinjau Petugas',
  accepted: 'Diterima sebagai Konteks Efektif',
  rejected: 'Ditolak Petugas',
  expired: 'Kedaluwarsa',
  cancelled: 'Dibatalkan',
};

const AUDIT_EVENT_LABEL = {
  complaint_submitted: 'Laporan Resmi Dikirim',
  complaint_approved: 'Laporan Lolos Verifikasi',
  complaint_rejected: 'Laporan Ditolak',
  rfi_issued: 'Petugas Meminta Informasi Tambahan (RFI)',
  rfi_responded: 'Warga Mengirim Jawaban RFI',
  rfi_reviewed: 'Petugas Meninjau Jawaban RFI',
  rfi_cancelled: 'RFI Dibatalkan',
  classification_decided: 'Klasifikasi Resmi Ditetapkan',
  opd_assigned: 'Disposisi Diteruskan ke OPD',
  assignment_accepted: 'OPD Menerima Penugasan',
  assignment_returned: 'OPD Mengembalikan Disposisi ke Operator',
  resolution_submitted: 'OPD Mengirim Bukti Penyelesaian',
  resolution_approve: 'Penyelesaian Diverifikasi Selesai',
  resolution_close: 'Laporan Ditutup Resmi',
  resolution_request_revision: 'Petugas Meminta Perbaikan Penyelesaian',
};

export function DetailLaporanPage({ report, onBack, onShowToast, initialTab = 'chat', initialFormalRfi = null, variant = 'default' }) {
  const primaryImage = report?.image || report?.images?.[0] || null;
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [viewerImages, setViewerImages] = useState(() => (primaryImage ? [primaryImage] : ['placeholder']));
  const [isUpvoteSheetOpen, setIsUpvoteSheetOpen] = useState(false);
  const [showConfirmUpvoteModal, setShowConfirmUpvoteModal] = useState(false);

  const [liveSla, setLiveSla] = useState(report?.slaSummary || null);
  const [originalData, setOriginalData] = useState(null);
  const [effectiveData, setEffectiveData] = useState(null);
  const [rfis, setRfis] = useState([]);
  const [timeline, setTimeline] = useState([]);
  const [lifecycleLoading, setLifecycleLoading] = useState(true);
  const [lifecycleError, setLifecycleError] = useState('');
  const [viewMode, setViewMode] = useState('effective'); // effective | original
  const [activeTab, setActiveTab] = useState(initialTab); // chat | detail
  const [rfiReferencedMessageIds, setRfiReferencedMessageIds] = useState([]);

  // RFI Response Modal State
  const [activeRfi, setActiveRfi] = useState(initialFormalRfi);
  const [rfiDraftValues, setRfiDraftValues] = useState(() =>
    Object.fromEntries((initialFormalRfi?.responseDraft?.items || []).map((item) => [item.fieldKey, item]))
  );
  const [rfiSummaryNote, setRfiSummaryNote] = useState(initialFormalRfi?.responseDraft?.summaryNote || '');
  const [rfiDraftStatus, setRfiDraftStatus] = useState(initialFormalRfi?.responseDraft ? 'saved' : 'idle');
  const [rfiSubmitting, setRfiSubmitting] = useState(false);
  const [rfiUploadingField, setRfiUploadingField] = useState('');
  const [rfiConfirmSubmit, setRfiConfirmSubmit] = useState(false);

  // Citizen Satisfaction Feedback State (shared authoritative hook)
  const {
    eligibility: feedbackEligibility,
    submittedFeedback,
    submitting: feedbackSubmitting,
    error: feedbackError,
    applyEligibilityResponse,
    submitFeedback,
  } = useComplaintFeedback(report?.id);
  const [serviceRating, setServiceRating] = useState(0);
  const [speedRating, setSpeedRating] = useState(0);
  const [feedbackComment, setFeedbackComment] = useState('');

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [upvotesCount, setUpvotesCount] = useState(
    () => report?.numericUpvotes ?? (parseInt((report?.upvotes || '1').replace(/\D/g, ''), 10) || 1)
  );
  const [viewerUpvoted, setViewerUpvoted] = useState(() => Boolean(report?.viewerUpvoted));
  const [priorityScore, setPriorityScore] = useState(() => report?.priorityScore ?? 1);
  const rfiDirtyRef = useRef(false);
  const reportId = report?.id;

  const rfiDialogRef = useAccessibleDialog({
    isOpen: Boolean(activeRfi),
    onClose: () => { if (!rfiSubmitting) setActiveRfi(null); },
    closeOnEscape: !rfiSubmitting,
  });
  const confirmUpvoteDialogRef = useAccessibleDialog({
    isOpen: showConfirmUpvoteModal,
    onClose: () => setShowConfirmUpvoteModal(false),
  });

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const loadLifecycleDetails = useCallback(async () => {
    if (!reportId) return;
    try {
      const [slaRes, origRes, effRes, rfiRes, tlRes, fbRes] = await Promise.allSettled([
        api.getComplaintSLA ? api.getComplaintSLA(reportId) : Promise.resolve(null),
        api.getComplaintOriginal ? api.getComplaintOriginal(reportId) : Promise.resolve(null),
        api.getComplaintEffective ? api.getComplaintEffective(reportId) : Promise.resolve(null),
        api.listComplaintRfis ? api.listComplaintRfis(reportId) : Promise.resolve([]),
        api.getComplaintTimeline ? api.getComplaintTimeline(reportId) : Promise.resolve([]),
        api.getFeedbackEligibility ? api.getFeedbackEligibility(reportId) : Promise.resolve(null),
      ]);
      if (slaRes.status === 'fulfilled' && slaRes.value) setLiveSla(slaRes.value);
      if (origRes.status === 'fulfilled' && origRes.value) setOriginalData(origRes.value);
      if (effRes.status === 'fulfilled' && effRes.value) setEffectiveData(effRes.value);
      if (rfiRes.status === 'fulfilled' && Array.isArray(rfiRes.value)) setRfis(rfiRes.value);
      if (tlRes.status === 'fulfilled' && Array.isArray(tlRes.value)) setTimeline(tlRes.value);
      if (fbRes.status === 'fulfilled' && fbRes.value) {
        applyEligibilityResponse(fbRes.value);
      }

      if (origRes.status === 'rejected' && origRes.reason?.status === 403) {
        setLifecycleError('Anda tidak memiliki izin untuk melihat detail lengkap laporan ini.');
      }
    } catch {
      setLifecycleError('Gagal memuat detail siklus laporan. Menampilkan data terakhir.');
    } finally {
      setLifecycleLoading(false);
    }
  }, [reportId, applyEligibilityResponse]);

  useEffect(() => {
    if (!reportId) return undefined;
    let active = true;
    (async () => {
      try {
        const [slaRes, origRes, effRes, rfiRes, tlRes, fbRes] = await Promise.allSettled([
          api.getComplaintSLA ? api.getComplaintSLA(reportId) : Promise.resolve(null),
          api.getComplaintOriginal ? api.getComplaintOriginal(reportId) : Promise.resolve(null),
          api.getComplaintEffective ? api.getComplaintEffective(reportId) : Promise.resolve(null),
          api.listComplaintRfis ? api.listComplaintRfis(reportId) : Promise.resolve([]),
          api.getComplaintTimeline ? api.getComplaintTimeline(reportId) : Promise.resolve([]),
          api.getFeedbackEligibility ? api.getFeedbackEligibility(reportId) : Promise.resolve(null),
        ]);
        if (!active) return;
        if (slaRes.status === 'fulfilled' && slaRes.value) setLiveSla(slaRes.value);
        if (origRes.status === 'fulfilled' && origRes.value) setOriginalData(origRes.value);
        if (effRes.status === 'fulfilled' && effRes.value) setEffectiveData(effRes.value);
        if (rfiRes.status === 'fulfilled' && Array.isArray(rfiRes.value)) setRfis(rfiRes.value);
        if (tlRes.status === 'fulfilled' && Array.isArray(tlRes.value)) setTimeline(tlRes.value);
        if (fbRes.status === 'fulfilled' && fbRes.value) {
          applyEligibilityResponse(fbRes.value);
        }
        if (origRes.status === 'rejected' && origRes.reason?.status === 403) {
          setLifecycleError('Anda tidak memiliki izin untuk melihat detail lengkap laporan ini.');
        }
      } catch {
        if (active) setLifecycleError('Gagal memuat detail siklus laporan. Menampilkan data terakhir.');
      } finally {
        if (active) setLifecycleLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [reportId, applyEligibilityResponse]);

  const activeSla = liveSla || report?.slaSummary || null;
  const slaInfo = formatSlaCountdown(report?.slaDueAt || null, report?.status || 'Dalam Proses', nowMs, activeSla);
  const corroborationCount = report?.corroborationCount ?? 0;
  const priorityInfo = getPriorityMeta(priorityScore, upvotesCount, corroborationCount);
  const effectiveStage = effectiveData?.workflowStage || report?.workflowStage || 'pending_verification';

  const trackingSteps = buildTrackingSteps({
    rawStatus: report?.rawStatus,
    status: statusLabel(report?.rawStatus, effectiveStage),
    category: report?.category,
    agency: report?.agency || activeSla?.responsibleAgency,
    district: effectiveData?.effectiveDistrict || report?.district,
    slaSummary: activeSla,
  });

  const openActionableRfi = rfis.find((r) => r.status === 'open' || r.status === 'follow_up_required');
  const pendingReviewRfi = rfis.find((r) => r.status === 'responded' || r.status === 'under_review');

  const openRfiResponseModal = (rfi) => {
    setActiveRfi(rfi);
    setRfiConfirmSubmit(false);
    setRfiDraftStatus(rfi.responseDraft ? 'saved' : 'idle');
    setRfiSummaryNote(rfi.responseDraft?.summaryNote || '');
    const initialMap = {};
    for (const item of rfi.responseDraft?.items || []) {
      initialMap[item.fieldKey] = item;
    }
    setRfiDraftValues(initialMap);
    rfiDirtyRef.current = false;
  };

  // Build strict requested-fields payload (prevents sending any unrequested fields)
  const buildRfiItemsPayload = useCallback(
    (rfi, mapValues) => {
      if (!rfi?.items) return [];
      const out = [];
      for (const reqItem of rfi.items) {
        const entry = mapValues[reqItem.fieldKey];
        if (!entry) continue;
        const clean = { fieldKey: reqItem.fieldKey };
        if (entry.textValue != null && String(entry.textValue).trim() !== '') {
          clean.textValue = String(entry.textValue);
        }
        if (entry.proposedDistrict) clean.proposedDistrict = entry.proposedDistrict;
        if (entry.proposedCity) clean.proposedCity = entry.proposedCity;
        if (entry.proposedLatitude != null && entry.proposedLongitude != null) {
          clean.proposedLatitude = Number(entry.proposedLatitude);
          clean.proposedLongitude = Number(entry.proposedLongitude);
        }
        if (entry.evidenceId) clean.evidenceId = entry.evidenceId;
        out.push(clean);
      }
      return out;
    },
    []
  );

  // Debounced autosave for RFI response draft
  useEffect(() => {
    if (!activeRfi || !rfiDirtyRef.current || !api.saveRfiResponseDraft) return undefined;
    const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
    const timer = setTimeout(async () => {
      if (isOfflineNow) {
        setRfiDraftStatus('offline');
        return;
      }
      setRfiDraftStatus('saving');
      try {
        await api.saveRfiResponseDraft(activeRfi.rfiId, {
          summaryNote: rfiSummaryNote,
          items: buildRfiItemsPayload(activeRfi, rfiDraftValues),
          attachmentEvidenceIds: Object.values(rfiDraftValues)
            .map((v) => v?.evidenceId)
            .filter(Boolean),
        });
        setRfiDraftStatus('saved');
        rfiDirtyRef.current = false;
      } catch {
        setRfiDraftStatus('error');
      }
    }, isOfflineNow ? 0 : 1000);
    return () => clearTimeout(timer);
  }, [activeRfi, rfiSummaryNote, rfiDraftValues, buildRfiItemsPayload]);

  const updateRfiField = (fieldKey, patch) => {
    rfiDirtyRef.current = true;
    setRfiDraftValues((prev) => ({
      ...prev,
      [fieldKey]: { ...(prev[fieldKey] || { fieldKey }), ...patch },
    }));
  };

  const handleRfiEvidenceUpload = async (fieldKey, file) => {
    if (!file || !activeRfi) return;
    setRfiUploadingField(fieldKey);
    try {
      const ev = await api.uploadRfiAttachment(activeRfi.rfiId, file);
      updateRfiField(fieldKey, { evidenceId: ev.evidenceId, fileName: ev.fileName || file.name });
      onShowToast?.('Lampiran RFI berhasil diunggah ke draf respons.');
    } catch (err) {
      alert(err?.message || 'Gagal mengunggah bukti tambahan.');
    } finally {
      setRfiUploadingField('');
    }
  };

  const handleSubmitRfiResponse = async () => {
    if (!activeRfi || rfiSubmitting) return;
    setRfiSubmitting(true);
    try {
      await api.submitRfiResponse(activeRfi.rfiId, {
        summaryNote: rfiSummaryNote.trim(),
        items: buildRfiItemsPayload(activeRfi, rfiDraftValues),
        referencedMessageIds: rfiReferencedMessageIds,
      });
      setActiveRfi(null);
      setRfiConfirmSubmit(false);
      setRfiReferencedMessageIds([]);
      onShowToast?.('Jawaban RFI resmi berhasil dikirim & dikunci.');
      await loadLifecycleDetails();
    } catch (err) {
      alert(err?.message || 'Gagal mengirim jawaban RFI. Pastikan semua kolom wajib terisi.');
    } finally {
      setRfiSubmitting(false);
    }
  };

  const handleShare = () => {
    const shareTitle = `Laporan Sigmata #${effectiveData?.officialNumber || report?.id}`;
    if (navigator.share) {
      navigator.share({ title: shareTitle, text: report?.description, url: window.location.href }).catch(() => {});
    } else {
      navigator.clipboard?.writeText(window.location.href);
      onShowToast?.('Tautan laporan berhasil disalin!');
    }
  };

  const handleSheetUpvote = async (targetId) => {
    try {
      const res = await api.toggleUpvote(targetId || report?.id);
      if (targetId === report?.id || !targetId) {
        if (typeof res?.upvoted === 'boolean') setViewerUpvoted(res.upvoted);
        if (typeof res?.upvoteCount === 'number') setUpvotesCount(res.upvoteCount);
        if (typeof res?.priorityScore === 'number') setPriorityScore(res.priorityScore);
      }
      onShowToast?.(res?.upvoted === false ? 'Upvote dibatalkan.' : 'Upvote berhasil diberikan!');
    } catch {
      const next = !viewerUpvoted;
      setViewerUpvoted(next);
      setUpvotesCount((prev) => Math.max(0, prev + (next ? 1 : -1)));
      onShowToast?.('Upvote berhasil diberikan!');
    }
  };

  const officialNumber = effectiveData?.officialNumber || originalData?.officialNumber || report?.officialNumber || `ID-${String(report?.id || '').slice(0, 10)}`;
  const contextVersion = effectiveData?.contextVersion || report?.effectiveContextVersion || 1;
  const acceptedAmendments = effectiveData?.acceptedAmendments || [];

  const displayTitle =
    viewMode === 'original'
      ? originalData?.title || report?.title || ''
      : effectiveData?.effectiveTitle || report?.title || '';
  const displayDesc =
    viewMode === 'original'
      ? originalData?.description || report?.description || ''
      : effectiveData?.effectiveDescription || report?.description || '';
  const displayDistrict =
    viewMode === 'original'
      ? originalData?.district || report?.district || ''
      : effectiveData?.effectiveDistrict || report?.district || '';
  const displayCity =
    viewMode === 'original'
      ? originalData?.city || report?.city || ''
      : effectiveData?.effectiveCity || report?.city || '';
  const displayLocation = [displayDistrict, displayCity].filter(Boolean).join(', ') || report?.location || 'Kota Tangerang';

  const mergedTimeline = timeline.length
    ? timeline.map((ev) => ({
        id: `audit-${ev.id}`,
        title: AUDIT_EVENT_LABEL[ev.eventType] || ev.eventType,
        time: new Date(ev.createdAt).toLocaleString('id-ID'),
        desc: `Dicatat oleh peran: ${ev.actorRole || 'sistem'}`,
        status: 'done',
      }))
    : (activeSla?.events?.length ? activeSla.events : report?.events || []).map((ev, idx) => ({
        id: `ev-${idx}`,
        title: ev.eventType || 'Pembaruan Status',
        time: ev.occurredAt || ev.createdAt ? new Date(ev.occurredAt || ev.createdAt).toLocaleString('id-ID') : '',
        desc: ev.legalBasis ? `${ev.legalBasis} • Aktor: ${ev.actor || 'sistem'}` : `Dicatat oleh ${ev.actor || 'sistem'}`,
        status: 'done',
      }));

  if (variant === 'beranda') {
    const authorName = report?.username || 'Anonymous';
    const formattedAuthor =
      authorName.startsWith('@') ||
      authorName === 'Anonymous' ||
      authorName === 'Whistleblower' ||
      authorName.includes(' ')
        ? authorName
        : `@${authorName}`;

    return (
      <div className="sig-detail-page">
        <header className="sig-detail-header">
          <button type="button" className="sig-detail-header__btn" onClick={onBack} aria-label="Kembali">
            <ArrowLeftIcon size={20} color="var(--teal-normal)" />
          </button>
          <h1 className="sig-detail-header__title">Detail Laporan</h1>
          <button type="button" className="sig-detail-header__btn" onClick={handleShare} aria-label="Bagikan">
            <ShareIcon size={18} color="var(--teal-normal)" />
          </button>
        </header>

        <main className="sig-detail-content">
          <section className="sig-detail-card">
            <div className="sig-beranda-detail-author">
              <div className="sig-beranda-detail-author__left">
                <div className="sig-sender-avatar" style={{ overflow: 'hidden' }}>
                  {report?.authorAvatarUrl ? (
                    <img
                      src={report.authorAvatarUrl}
                      alt={authorName}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }}
                    />
                  ) : (
                    <UserIcon size={20} color="#ffffff" />
                  )}
                </div>
                <div className="sig-sender-meta">
                  <span className="sig-sender-name">{formattedAuthor}</span>
                  <span className="sig-sender-date">{report?.date || 'Baru saja'}</span>
                </div>
              </div>
              <AlertCircleIcon size={20} color="#ef4444" />
            </div>

            <div className="sig-detail-card__top">
              <span className="sig-detail-category">[{report?.category || 'LAPORAN WARGA'}]</span>
              <span className="sig-detail-status-pill">• {statusLabel(report?.rawStatus, effectiveStage)}</span>
            </div>

            <div className="sig-detail-location-row">
              <LocationPinIconSolid size={15} color="var(--teal-normal)" />
              <span className="sig-detail-location-text">{displayLocation}</span>
            </div>

            {displayTitle && <h2 style={{ fontSize: 15, fontWeight: 700, margin: '4px 0 0' }}>{displayTitle}</h2>}
            <p className="sig-detail-desc">{displayDesc}</p>

            <div
              className="sig-detail-thumbnail"
              style={{ height: 220 }}
              onClick={() => {
                setViewerImages(report?.images?.length ? report.images : primaryImage ? [primaryImage] : ['placeholder']);
                setIsViewerOpen(true);
              }}
              role="button"
              tabIndex={0}
              title="Ketuk untuk memperbesar foto"
            >
              {primaryImage && !String(primaryImage).startsWith('placeholder') ? (
                <img src={primaryImage} alt="Foto laporan" />
              ) : (
                <div className="sig-detail-checkerboard" />
              )}
              <span className="sig-detail-thumbnail__hint">Ketuk untuk memperbesar foto</span>
            </div>

            <div
              className="sig-detail-upvote-wrap"
              onClick={() => setShowConfirmUpvoteModal(true)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setShowConfirmUpvoteModal(true);
                }
              }}
              style={{ cursor: 'pointer' }}
            >
              <div className="sig-detail-upvote-header">
                <span className="sig-detail-upvote-count">
                  Total Upvote: {upvotesCount.toLocaleString('id-ID')}
                </span>
                <span className="sig-detail-upvote-pct">
                  Skor prioritas antrean: {Number(priorityScore).toFixed(1)}
                </span>
              </div>
              <span className="sig-detail-urgency-hint">
                Konfirmasi warga sekitar: <strong>{Number(report?.corroborationCount ?? 0).toLocaleString('id-ID')} warga</strong>
              </span>
            </div>

            <div className="sig-beranda-detail-actions">
              <button
                type="button"
                className="sig-button sig-button--secondary sig-button--md"
                style={{ flex: 1, gap: 6 }}
                onClick={handleShare}
              >
                <ShareIcon size={16} color="var(--teal-normal)" />
                <span>Bagikan</span>
              </button>
              <button
                type="button"
                className="sig-button sig-button--primary sig-button--md"
                style={{ flex: 1.4, gap: 6 }}
                onClick={() => setShowConfirmUpvoteModal(true)}
              >
                <UpvoteIcon size={16} filled color="#ffffff" />
                <span>{viewerUpvoted ? 'Didukung ✓' : 'Upvote'}</span>
              </button>
            </div>

            {submittedFeedback && (
              <section
                className="sig-detail-timeline-card"
                aria-label="Penilaian Kepuasan Masyarakat"
                style={{ marginTop: 14 }}
              >
                <h2 className="sig-detail-timeline-title">Penilaian Kepuasan Masyarakat</h2>
                <div style={{ fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>Kepuasan terhadap Pelayanan</span>
                    <strong style={{ color: 'var(--teal-dark)' }}>{submittedFeedback.serviceRating} / 5 ★</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>Kepuasan terhadap Kecepatan</span>
                    <strong style={{ color: '#d97706' }}>{submittedFeedback.speedRating} / 5 ★</strong>
                  </div>
                  {submittedFeedback.comment && (
                    <p
                      style={{
                        margin: '4px 0 0',
                        padding: 10,
                        borderRadius: 8,
                        background: 'var(--surface-subtle, rgba(0,0,0,0.04))',
                        color: 'var(--text-primary)',
                        fontSize: 12,
                      }}
                    >
                      &ldquo;{submittedFeedback.comment}&rdquo;
                    </p>
                  )}
                  <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--text-secondary)' }}>
                    Terima kasih. Penilaian Anda telah tersimpan secara permanen dan tidak dapat diubah.
                  </p>
                </div>
              </section>
            )}
          </section>
        </main>

        <ImageViewerModal
          isOpen={isViewerOpen}
          onClose={() => setIsViewerOpen(false)}
          images={viewerImages}
          initialIndex={0}
          title={`Dokumentasi: ${report?.category || 'Laporan'}`}
          subtitle={displayLocation}
        />

        {showConfirmUpvoteModal && (
          <div
            className="sig-modal-backdrop"
            onClick={() => setShowConfirmUpvoteModal(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="sig-beranda-confirm-upvote-title"
          >
            <div ref={confirmUpvoteDialogRef} className="sig-confirm-modal" onClick={(e) => e.stopPropagation()}>
              <div className="sig-confirm-modal__header">
                <h3 id="sig-beranda-confirm-upvote-title" className="sig-confirm-modal__title">
                  Apakah Anda benar mengalami keluhan ini?
                </h3>
                <button
                  type="button"
                  className="sig-confirm-modal__close"
                  onClick={() => setShowConfirmUpvoteModal(false)}
                  aria-label="Tutup"
                >
                  <CloseIcon size={16} color="var(--text-muted)" />
                </button>
              </div>
              <p className="sig-confirm-modal__body">
                Pastikan laporan ini benar terjadi di lokasi yang dilaporkan.
              </p>
              <div className="sig-confirm-modal__actions">
                <button
                  type="button"
                  className="sig-confirm-modal__btn"
                  onClick={() => {
                    setShowConfirmUpvoteModal(false);
                    if (viewerUpvoted) {
                      onShowToast?.('Anda sudah memberikan upvote.');
                    } else {
                      void handleSheetUpvote(report?.id);
                    }
                  }}
                >
                  Ya, konfirmasi
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`sig-detail-page ${activeTab === 'chat' ? 'is-chat-tab' : 'is-detail-tab'}`}>
      <header className="sig-detail-header">
        <button type="button" className="sig-detail-header__btn" onClick={onBack} aria-label="Kembali">
          <ArrowLeftIcon size={20} color="var(--teal-normal)" />
        </button>
        <h1 className="sig-detail-header__title">Detail Laporan</h1>
        <div className="sig-navbar__actions">
          <ThemeToggleButton variant="icon" />
          <button type="button" className="sig-detail-header__btn" onClick={handleShare} aria-label="Bagikan">
            <ShareIcon size={18} color="var(--teal-normal)" />
          </button>
        </div>
      </header>

      <main className={`sig-detail-content ${activeTab === 'chat' ? 'is-chat-tab' : ''}`}>
        {lifecycleError && (
          <div style={{ padding: 12, borderRadius: 12, background: '#fee2e2', color: '#991b1b', fontSize: 12.5, marginBottom: 12 }}>
            {lifecycleError}
          </div>
        )}

        {/* Active RFI Alert Banner */}
        {openActionableRfi && (
          <section
            style={{
              padding: 14,
              borderRadius: 14,
              background: 'rgba(245, 158, 11, 0.14)',
              border: '1.5px solid #d97706',
              marginBottom: 12,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <strong style={{ fontSize: 13.5, color: '#b45309' }}>
                Permintaan Informasi Tambahan (RFI #{openActionableRfi.sequenceNumber})
              </strong>
              <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: '#fef3c7', color: '#92400e' }}>
                {RFI_STATUS_LABEL[openActionableRfi.status]}
              </span>
            </div>
            <p style={{ fontSize: 12.5, margin: '6px 0', color: 'var(--text-primary)' }}>
              <strong>Diminta oleh:</strong> {openActionableRfi.requestedByAgency || 'Petugas Verifikator'} — {openActionableRfi.reason}
            </p>
            {openActionableRfi.citizenInstructions && (
              <p style={{ fontSize: 12, margin: '4px 0', color: 'var(--text-secondary)' }}>
                Instruksi: {openActionableRfi.citizenInstructions}
              </p>
            )}
            {openActionableRfi.dueAt && (
              <p style={{ fontSize: 11.5, fontWeight: 700, color: '#b45309', margin: '4px 0 8px' }}>
                Batas respon: {formatDeadlineCountdown(openActionableRfi.dueAt, 'active', nowMs).text} (
                {new Date(openActionableRfi.dueAt).toLocaleString('id-ID')})
              </p>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
              {(openActionableRfi.items || []).map((it) => (
                <span
                  key={it.itemId}
                  style={{
                    fontSize: 11,
                    padding: '2px 8px',
                    borderRadius: 999,
                    border: '1px solid rgba(217,119,6,0.4)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {it.label} {it.required ? '*' : ''}
                </span>
              ))}
            </div>
            {openActionableRfi.dueAt && new Date(openActionableRfi.dueAt).getTime() < nowMs ? (
              <div style={{ fontSize: 12, color: '#dc2626', fontWeight: 700 }}>
                Batas waktu RFI telah berakhir.
              </div>
            ) : (
              <button
                type="button"
                className="sig-button sig-button--primary sig-button--md sig-button--full"
                onClick={() => openRfiResponseModal(openActionableRfi)}
              >
                Lengkapi &amp; Kirim Jawaban RFI
              </button>
            )}
          </section>
        )}

        {!openActionableRfi && pendingReviewRfi && (
          <section
            style={{
              padding: 12,
              borderRadius: 12,
              background: 'rgba(13, 148, 136, 0.08)',
              border: '1px solid var(--teal-normal)',
              marginBottom: 12,
              fontSize: 12.5,
            }}
          >
            <strong>Jawaban RFI #{pendingReviewRfi.sequenceNumber} Sedang Ditinjau</strong>
            <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)' }}>
              Jawaban Anda telah dikunci dan menunggu tinjauan petugas sebelum memperbarui konteks efektif laporan.
            </p>
          </section>
        )}

        {/* Eligible Citizen Satisfaction Prompt Banner */}
        {feedbackEligibility?.eligible && !submittedFeedback && (
          <section
            style={{
              padding: 12,
              borderRadius: 12,
              background: 'rgba(13, 148, 136, 0.1)',
              border: '1px solid var(--teal-normal)',
              marginBottom: 12,
              fontSize: 12.5,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <div>
              <strong>Laporan Telah Selesai</strong>
              <p style={{ margin: '2px 0 0', color: 'var(--text-secondary)', fontSize: 11.5 }}>
                Bantu peningkatan layanan dengan menilai kualitas pelayanan &amp; kecepatan (opsional).
              </p>
            </div>
            {activeTab !== 'detail' && (
              <button
                type="button"
                className="sig-button sig-button--primary"
                style={{ padding: '6px 12px', fontSize: 11.5, borderRadius: 999, flexShrink: 0 }}
                onClick={() => setActiveTab('detail')}
              >
                Beri Nilai
              </button>
            )}
          </section>
        )}

        {/* Official Number & Context Version Banner */}
        <div className="sig-detail-meta-card">
          <div className="sig-detail-meta-row">
            <span className="sig-detail-id-label">Nomor Resmi:</span>
            <span className="sig-detail-id-val">{officialNumber}</span>
          </div>
          <span className="sig-detail-date">
            Dikirim: {report?.date || '-'} • Konteks Efektif v{contextVersion}
          </span>
        </div>

        <div className="sig-detail-tabs">
          <button
            type="button"
            className={`sig-detail-tab-btn ${activeTab === 'chat' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('chat')}
          >
            Pesan &amp; RFI {openActionableRfi ? '• Aktif' : ''}
          </button>
          <button
            type="button"
            className={`sig-detail-tab-btn ${activeTab === 'detail' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('detail')}
          >
            Detail &amp; SLA
          </button>
        </div>

        {activeTab === 'chat' ? (
          <ComplaintChatPanel
            complaintId={report?.id}
            officialNumber={officialNumber}
            stageLabel={statusLabel(report?.rawStatus, effectiveStage)}
            assignedAgency={effectiveData?.assignedAgency || report?.agency || activeSla?.responsibleAgency}
            rfis={rfis}
            hasActionableRfi={Boolean(openActionableRfi)}
            onOpenFormalRfi={(rfiObj) =>
              openRfiResponseModal(
                rfis.find((r) => r.rfiId === rfiObj?.rfiId) || openActionableRfi || rfiObj
              )
            }
            onSelectRfiReferences={(msgId) =>
              setRfiReferencedMessageIds((prev) =>
                prev.includes(msgId) ? prev.filter((x) => x !== msgId) : [...prev, msgId]
              )
            }
            selectedReferenceIds={rfiReferencedMessageIds}
            onLifecycleSignal={loadLifecycleDetails}
            onShowToast={onShowToast}
          />
        ) : (
          <>
        {/* Read-only Original vs Effective Switcher */}
        <section className="sig-detail-card">
          <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`sig-mode-btn ${viewMode === 'effective' ? 'is-active' : ''}`}
              onClick={() => setViewMode('effective')}
            >
              Konteks Efektif (v{contextVersion})
            </button>
            <button
              type="button"
              className={`sig-mode-btn ${viewMode === 'original' ? 'is-active' : ''}`}
              onClick={() => setViewMode('original')}
            >
              Pengajuan Asli (Terkunci Permanen)
            </button>
          </div>

          <div className="sig-detail-card__top">
            <span className="sig-detail-category">[{report?.category || 'MENUNGGU VERIFIKASI'}]</span>
            <span className={`sig-priority-pill sig-priority-pill--${priorityInfo.level}`}>
              {priorityInfo.label}
            </span>
          </div>

          <div className="sig-detail-location-row">
            <LocationPinIconSolid size={15} color="var(--teal-normal)" />
            <span className="sig-detail-location-text">{displayLocation}</span>
            <span className="sig-detail-status-pill">• {statusLabel(report?.rawStatus, effectiveStage)}</span>
            <span className={`sig-sla-pill sig-sla-pill--${slaInfo.tone}`}>SLA: {slaInfo.text}</span>
          </div>

          {displayTitle && <h2 style={{ fontSize: 15, fontWeight: 700, margin: '8px 0 4px' }}>{displayTitle}</h2>}
          <p className="sig-detail-desc">{displayDesc}</p>

          {viewMode === 'original' && (
            <p style={{ fontSize: 11.5, color: 'var(--text-secondary)', fontStyle: 'italic', marginTop: 4 }}>
              Arsip pengajuan asli tidak dapat diubah oleh siapa pun setelah pengiriman resmi.
            </p>
          )}

          {viewMode === 'effective' && acceptedAmendments.length > 0 && (
            <div style={{ marginTop: 10, padding: 10, borderRadius: 10, background: 'var(--bg-subtle)', border: '1px solid var(--border-default)', color: 'var(--text-primary)' }}>
              <strong style={{ fontSize: 12 }}>Informasi Tambahan Terverifikasi ({acceptedAmendments.length}):</strong>
              <ul style={{ margin: '6px 0 0 16px', padding: 0, fontSize: 12, color: 'var(--text-secondary)' }}>
                {acceptedAmendments.map((am) => (
                  <li key={am.amendmentId} style={{ marginBottom: 4 }}>
                    <strong>{am.fieldKey}:</strong>{' '}
                    {am.textValue || [am.proposedDistrict, am.proposedCity].filter(Boolean).join(', ') || 'Lampiran bukti diterima'}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Media Thumbnail */}
          <div
            className="sig-detail-thumbnail"
            onClick={() => {
              setViewerImages(primaryImage ? [primaryImage] : ['placeholder']);
              setIsViewerOpen(true);
            }}
            role="button"
            tabIndex={0}
            title="Lihat foto lampiran asli"
          >
            {primaryImage ? <img src={primaryImage} alt="Foto bukti asli" /> : <div className="sig-detail-checkerboard" />}
            <span className="sig-detail-thumbnail__hint">Ketuk untuk memperbesar foto asli</span>
          </div>

          {/* Evidence Gallery from RFI / Resolution */}
          {effectiveData?.evidence?.length > 1 && (
            <div style={{ marginTop: 10 }}>
              <strong style={{ fontSize: 12 }}>Lampiran Tambahan Terverifikasi:</strong>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                {effectiveData.evidence
                  .filter((ev) => !ev.isOriginal)
                  .map((ev) => (
                    <a
                      key={ev.evidenceId}
                      href={api.evidenceUrl(report.id, ev.evidenceId)}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        fontSize: 11.5,
                        padding: '6px 10px',
                        borderRadius: 8,
                        border: '1px solid var(--border-default)',
                        color: 'var(--teal-normal)',
                        textDecoration: 'none',
                        fontWeight: 600,
                      }}
                    >
                      {ev.fileName || ev.sourceType}
                    </a>
                  ))}
              </div>
            </div>
          )}

          <div className="sig-detail-upvote-wrap">
            <div className="sig-detail-upvote-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <UpvoteIcon size={16} filled color="var(--teal-normal)" />
                <span className="sig-detail-upvote-count">Total Upvote: {upvotesCount}</span>
              </div>
              <span className="sig-detail-urgency-hint">Konfirmasi Tetangga: {corroborationCount}</span>
            </div>
            <span className="sig-detail-urgency-hint">
              Skor prioritas antrean saat ini: <strong>{Number(priorityScore || 1).toFixed(1)}</strong> ({priorityInfo.label})
            </span>
            <button
              type="button"
              className="sig-button sig-button--primary"
              style={{
                marginTop: 8,
                width: '100%',
                minHeight: 42,
                fontSize: 13,
                borderRadius: 999,
                fontWeight: 700,
                gap: 6,
              }}
              onClick={() => setShowConfirmUpvoteModal(true)}
            >
              <UpvoteIcon size={16} filled color="#ffffff" />
              <span>{viewerUpvoted ? 'Laporan Didukung ✓' : 'Dukung & Upvote Laporan Ini'}</span>
            </button>
          </div>
        </section>

        {/* Agency & SLA Policy Box */}
        <section className="sig-detail-officer-box">
          <div className="sig-detail-officer-badge">
            {activeSla?.responsibleAgency || report?.agency || 'Dalam Penanganan Sistem'}
          </div>
          <p className="sig-detail-officer-text">
            {activeSla
              ? `Kebijakan ${activeSla.policyCode} (v${activeSla.policyVersion}) — Tahap SLA: ${activeSla.currentStage}. Penanggung jawab: ${activeSla.responsibleAgency || activeSla.responsibleActor}.`
              : 'Laporan sedang diproses sesuai alur verifikasi dan SLA daerah.'}
          </p>
        </section>

        {/* RFI History Section */}
        {rfis.length > 0 && (
          <section className="sig-detail-timeline-card">
            <h2 className="sig-detail-timeline-title">Riwayat Permintaan Informasi (RFI)</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {rfis.map((rfi) => (
                <div
                  key={rfi.rfiId}
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    border: '1px solid var(--border-default)',
                    fontSize: 12.5,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <strong>RFI #{rfi.sequenceNumber}</strong>
                    <span style={{ fontWeight: 700, fontSize: 11.5 }}>{RFI_STATUS_LABEL[rfi.status] || rfi.status}</span>
                  </div>
                  <p style={{ margin: '4px 0', color: 'var(--text-secondary)' }}>{rfi.reason}</p>
                  {rfi.reviewNote && (
                    <p style={{ margin: '4px 0', fontSize: 11.5, color: 'var(--teal-dark)' }}>
                      Catatan Tinjauan: {rfi.reviewNote}
                    </p>
                  )}
                  {(rfi.responses || []).map((resp) => (
                    <div key={resp.responseId} style={{ marginTop: 6, paddingTop: 6, borderTop: '1px dashed var(--border-default)', fontSize: 11.5 }}>
                      <div>
                        <strong>Jawaban Anda (Percobaan #{resp.attemptNumber})</strong> • {new Date(resp.submittedAt).toLocaleString('id-ID')}
                      </div>
                      {resp.summaryNote && <div style={{ color: 'var(--text-secondary)' }}>{resp.summaryNote}</div>}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Citizen Satisfaction Feedback Card (Two Independent Dimensions + Optional Comment) */}
        {(submittedFeedback || feedbackEligibility?.eligible || feedbackEligibility?.ineligibilityCode === 'ADMINISTRATIVELY_CLOSED') && (
          <section
            className="sig-detail-timeline-card"
            aria-label="Penilaian Kepuasan Masyarakat"
            style={{ marginBottom: 14 }}
          >
            <h2 className="sig-detail-timeline-title">Penilaian Kepuasan Masyarakat</h2>

            {submittedFeedback ? (
              <div style={{ fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Kepuasan terhadap Pelayanan</span>
                  <strong style={{ color: 'var(--teal-dark)' }}>{submittedFeedback.serviceRating} / 5 ★</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Kepuasan terhadap Kecepatan</span>
                  <strong style={{ color: '#d97706' }}>{submittedFeedback.speedRating} / 5 ★</strong>
                </div>
                {submittedFeedback.comment && (
                  <p
                    style={{
                      margin: '4px 0 0',
                      padding: 10,
                      borderRadius: 8,
                      background: 'var(--surface-subtle, rgba(0,0,0,0.04))',
                      color: 'var(--text-primary)',
                      fontSize: 12,
                    }}
                  >
                    &ldquo;{submittedFeedback.comment}&rdquo;
                  </p>
                )}
                <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--text-secondary)' }}>
                  Terima kasih. Penilaian Anda telah tersimpan pada{' '}
                  {new Date(submittedFeedback.createdAt).toLocaleString('id-ID')} dan tidak dapat diubah.
                </p>
              </div>
            ) : feedbackEligibility?.eligible ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await submitFeedback({
                      serviceRating,
                      speedRating,
                      comment: feedbackComment,
                    });
                    onShowToast?.('Terima kasih atas penilaian Anda.');
                  } catch {
                    // Error state set in shared hook
                  }
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <p style={{ margin: 0, fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  Penilaian ini bersifat opsional dan tidak memengaruhi status penutupan laporan Anda.
                </p>

                <div>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>
                    1. Kepuasan terhadap Pelayanan <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <div style={{ display: 'flex', gap: 6 }} role="group" aria-label="Kepuasan terhadap Pelayanan">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        aria-label={`Pelayanan ${star} bintang`}
                        aria-pressed={serviceRating === star}
                        onClick={() => setServiceRating(star)}
                        style={{
                          flex: 1,
                          padding: '8px 0',
                          borderRadius: 8,
                          border:
                            star <= serviceRating
                              ? '1.5px solid var(--teal-normal)'
                              : '1px solid var(--border-default)',
                          background: star <= serviceRating ? 'rgba(13, 148, 136, 0.14)' : 'transparent',
                          color: star <= serviceRating ? 'var(--teal-dark)' : 'var(--text-secondary)',
                          fontWeight: 700,
                          fontSize: 13,
                          cursor: 'pointer',
                        }}
                      >
                        {star} ★
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>
                    2. Kepuasan terhadap Kecepatan <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <div style={{ display: 'flex', gap: 6 }} role="group" aria-label="Kepuasan terhadap Kecepatan">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        aria-label={`Kecepatan ${star} bintang`}
                        aria-pressed={speedRating === star}
                        onClick={() => setSpeedRating(star)}
                        style={{
                          flex: 1,
                          padding: '8px 0',
                          borderRadius: 8,
                          border:
                            star <= speedRating ? '1.5px solid #d97706' : '1px solid var(--border-default)',
                          background: star <= speedRating ? 'rgba(245, 158, 11, 0.16)' : 'transparent',
                          color: star <= speedRating ? '#b45309' : 'var(--text-secondary)',
                          fontWeight: 700,
                          fontSize: 13,
                          cursor: 'pointer',
                        }}
                      >
                        {star} ★
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                    <label htmlFor="citizen-feedback-comment" style={{ fontWeight: 600 }}>
                      Komentar Tambahan (Opsional)
                    </label>
                    <span style={{ color: 'var(--text-secondary)', fontSize: 11 }}>
                      {[...feedbackComment].length} / {feedbackEligibility?.maxCommentLength || 2000}
                    </span>
                  </div>
                  <textarea
                    id="citizen-feedback-comment"
                    rows={3}
                    maxLength={feedbackEligibility?.maxCommentLength || 2000}
                    placeholder="Ceritakan pengalaman Anda (hindari mencantumkan NIK atau nomor telepon pribadi)..."
                    value={feedbackComment}
                    onChange={(e) => setFeedbackComment(e.target.value)}
                    style={{
                      width: '100%',
                      borderRadius: 10,
                      border: '1px solid var(--border-default)',
                      padding: 10,
                      fontSize: 12.5,
                      background: 'transparent',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                {feedbackError && (
                  <div role="alert" style={{ fontSize: 12, color: '#dc2626', fontWeight: 600 }}>
                    {feedbackError}
                  </div>
                )}

                <button
                  type="submit"
                  className="sig-button sig-button--primary sig-button--md sig-button--full"
                  disabled={feedbackSubmitting}
                >
                  {feedbackSubmitting ? 'Mengirim Penilaian...' : 'Kirim Penilaian Kepuasan'}
                </button>
              </form>
            ) : (
              <p style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary)' }}>
                {feedbackEligibility?.reason}
              </p>
            )}
          </section>
        )}

        {/* Unified Audit Timeline */}
        <section className="sig-detail-timeline-card">
          <h2 className="sig-detail-timeline-title">
            Linimasa Audit &amp; Status {lifecycleLoading ? '(Memuat...)' : ''}
          </h2>
          <div className="sig-detail-timeline-list">
            {(mergedTimeline.length > 0 ? mergedTimeline : trackingSteps.map((s, idx) => ({
              id: s.key || `step-${idx}`,
              title: s.label,
              time: s.state === 'done' ? 'Selesai' : 'Tahap alur',
              desc: s.desc,
              status: s.state === 'active' ? 'in_progress' : s.state,
            }))).map((item, idx, arr) => (
              <div key={item.id || idx} className={`sig-detail-timeline-item is-${item.status}`}>
                <div className="sig-detail-timeline-track">
                  <div className={`sig-detail-timeline-node is-${item.status}`}>
                    {item.status === 'done' ? (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    ) : (
                      <div className="sig-detail-timeline-dot" />
                    )}
                  </div>
                  {idx !== arr.length - 1 && <div className="sig-detail-timeline-line" />}
                </div>
                <div className="sig-detail-timeline-body">
                  <div className="sig-detail-timeline-header">
                    <span className="sig-detail-timeline-item-title">{item.title}</span>
                    <span className="sig-detail-timeline-time">{item.time}</span>
                  </div>
                  <p className="sig-detail-timeline-desc">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
          </>
        )}
      </main>

      <ImageViewerModal
        isOpen={isViewerOpen}
        onClose={() => setIsViewerOpen(false)}
        images={viewerImages}
        initialIndex={0}
        title={`Dokumentasi Asli: ${officialNumber}`}
        subtitle={displayLocation}
      />

      {/* Requested-fields-only RFI Response Modal */}
      {activeRfi && (
        <div
          className="sig-modal-backdrop"
          onClick={() => !rfiSubmitting && setActiveRfi(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="sig-rfi-dialog-title"
        >
          <div ref={rfiDialogRef} className="sig-modal sig-detail-modal" style={{ maxHeight: '88vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <h3 id="sig-rfi-dialog-title" className="sig-modal__title" style={{ margin: 0 }}>Jawab RFI #{activeRfi.sequenceNumber}</h3>
              <button type="button" className="sig-pwa-banner__close" aria-label="Tutup modal RFI" onClick={() => setActiveRfi(null)}>
                <CloseIcon size={16} color="var(--teal-normal)" />
              </button>
            </div>

            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginBottom: 10 }}>
              Hanya kolom yang diminta petugas yang dapat diisi.{' '}
              <strong>
                {rfiDraftStatus === 'saving'
                  ? 'Menyimpan draf respons...'
                  : rfiDraftStatus === 'saved'
                    ? 'Draf respons tersimpan'
                    : rfiDraftStatus === 'offline'
                      ? 'Offline'
                      : ''}
              </strong>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {(activeRfi.items || []).map((reqItem) => {
                const val = rfiDraftValues[reqItem.fieldKey] || {};
                const isLocation = reqItem.fieldKey === 'incident_location';
                const isFileField = reqItem.fieldKey === 'additional_photo' || reqItem.fieldKey === 'missing_document';
                return (
                  <div key={reqItem.itemId} style={{ padding: 10, borderRadius: 10, border: '1px solid var(--border-default)' }}>
                    <label style={{ fontSize: 12.5, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                      {reqItem.label} {reqItem.required && <span style={{ color: '#dc2626' }}>*</span>}
                    </label>
                    {reqItem.instructions && (
                      <p style={{ fontSize: 11.5, color: 'var(--text-secondary)', margin: '0 0 6px' }}>{reqItem.instructions}</p>
                    )}

                    {isLocation ? (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <input
                          type="text"
                          placeholder="Kecamatan usulan"
                          value={val.proposedDistrict || ''}
                          onChange={(e) => updateRfiField(reqItem.fieldKey, { proposedDistrict: e.target.value })}
                          style={{ padding: 8, borderRadius: 8, border: '1px solid var(--border-default)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: 12.5 }}
                        />
                        <input
                          type="text"
                          placeholder="Kota usulan"
                          value={val.proposedCity || ''}
                          onChange={(e) => updateRfiField(reqItem.fieldKey, { proposedCity: e.target.value })}
                          style={{ padding: 8, borderRadius: 8, border: '1px solid var(--border-default)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: 12.5 }}
                        />
                        <input
                          type="number"
                          step="0.000001"
                          placeholder="Latitude (opsional)"
                          value={val.proposedLatitude ?? ''}
                          onChange={(e) => updateRfiField(reqItem.fieldKey, { proposedLatitude: e.target.value ? Number(e.target.value) : null })}
                          style={{ padding: 8, borderRadius: 8, border: '1px solid var(--border-default)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: 12.5 }}
                        />
                        <input
                          type="number"
                          step="0.000001"
                          placeholder="Longitude (opsional)"
                          value={val.proposedLongitude ?? ''}
                          onChange={(e) => updateRfiField(reqItem.fieldKey, { proposedLongitude: e.target.value ? Number(e.target.value) : null })}
                          style={{ padding: 8, borderRadius: 8, border: '1px solid var(--border-default)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: 12.5 }}
                        />
                      </div>
                    ) : (
                      <textarea
                        rows={3}
                        placeholder={`Isi ${reqItem.label.toLowerCase()}...`}
                        value={val.textValue || ''}
                        onChange={(e) => updateRfiField(reqItem.fieldKey, { textValue: e.target.value })}
                        style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid var(--border-default)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: 12.5 }}
                      />
                    )}

                    {isFileField && (
                      <label className="sig-detail-upload-box" style={{ marginTop: 8 }}>
                        <input
                          type="file"
                          accept="image/*,application/pdf"
                          style={{ display: 'none' }}
                          onChange={(e) => handleRfiEvidenceUpload(reqItem.fieldKey, e.target.files?.[0])}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'center', padding: 8 }}>
                          <UploadTrayIcon size={18} color="var(--teal-normal)" />
                          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--teal-normal)' }}>
                            {rfiUploadingField === reqItem.fieldKey
                              ? 'Mengunggah...'
                              : val.fileName
                                ? `Terlampir: ${val.fileName}`
                                : 'Unggah foto / dokumen PDF'}
                          </span>
                        </div>
                      </label>
                    )}
                  </div>
                );
              })}

              <div>
                <label htmlFor="sig-rfi-summary-note" style={{ fontSize: 12, fontWeight: 600 }}>Ringkasan Catatan Jawaban (Opsional)</label>
                <textarea
                  id="sig-rfi-summary-note"
                  rows={2}
                  value={rfiSummaryNote}
                  onChange={(e) => {
                    rfiDirtyRef.current = true;
                    setRfiSummaryNote(e.target.value);
                  }}
                  placeholder="Ringkasan tambahan untuk petugas..."
                  style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid var(--border-default)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: 12.5, marginTop: 4 }}
                />
              </div>

              {rfiReferencedMessageIds.length > 0 && (
                <div style={{ padding: 8, borderRadius: 8, background: 'rgba(13,148,136,0.08)', border: '1px solid var(--teal-normal)', fontSize: 11.5 }}>
                  <strong>Rujukan Pesan Percakapan ({rfiReferencedMessageIds.length}):</strong>{' '}
                  {rfiReferencedMessageIds.map((id) => id.slice(0, 8)).join(', ')}
                </div>
              )}

              {!rfiConfirmSubmit ? (
                <button
                  type="button"
                  className="sig-button sig-button--primary sig-button--full"
                  onClick={() => setRfiConfirmSubmit(true)}
                >
                  Kirim Jawaban RFI
                </button>
              ) : (
                <div style={{ padding: 10, borderRadius: 10, background: 'rgba(245,158,11,0.12)', border: '1px solid #d97706' }}>
                  <p style={{ fontSize: 12, margin: '0 0 8px' }}>
                    <strong>Konfirmasi:</strong> Jawaban RFI yang sudah dikirim dikunci permanen dan akan ditinjau oleh petugas.
                  </p>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="sig-button sig-button--secondary"
                      style={{ flex: 1 }}
                      disabled={rfiSubmitting}
                      onClick={() => setRfiConfirmSubmit(false)}
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      className="sig-button sig-button--primary"
                      style={{ flex: 1 }}
                      disabled={rfiSubmitting}
                      onClick={handleSubmitRfiResponse}
                    >
                      {rfiSubmitting ? 'Mengirim...' : 'Konfirmasi & Kirim'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Pop-up Konfirmasi Upvote */}
      {showConfirmUpvoteModal && (
        <div
          className="sig-modal-backdrop"
          onClick={() => setShowConfirmUpvoteModal(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="sig-confirm-upvote-title"
        >
          <div ref={confirmUpvoteDialogRef} className="sig-confirm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="sig-confirm-modal__header">
              <h3 id="sig-confirm-upvote-title" className="sig-confirm-modal__title">
                Apakah Anda benar mengalami keluhan ini?
              </h3>
              <button
                type="button"
                className="sig-confirm-modal__close"
                onClick={() => setShowConfirmUpvoteModal(false)}
                aria-label="Tutup"
              >
                <CloseIcon size={16} color="var(--text-muted)" />
              </button>
            </div>
            <p className="sig-confirm-modal__body">
              Pastikan laporan ini benar terjadi di lokasi yang dilaporkan.
            </p>
            <div className="sig-confirm-modal__actions">
              <button
                type="button"
                className="sig-confirm-modal__btn"
                onClick={() => {
                  setShowConfirmUpvoteModal(false);
                  if (viewerUpvoted) {
                    onShowToast?.('Anda sudah memberikan upvote.');
                  } else {
                    void handleSheetUpvote(report?.id);
                  }
                }}
              >
                Ya, konfirmasi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upvote Bottom Sheet */}
      <UpvoteBottomSheet
        isOpen={isUpvoteSheetOpen}
        onClose={() => setIsUpvoteSheetOpen(false)}
        report={{
          id: report?.id,
          category: report?.category || 'LAPORAN WARGA',
          location: displayLocation,
          status: statusLabel(report?.rawStatus, effectiveStage),
          slaDueAt: report?.slaDueAt,
          slaSummary: activeSla,
          description: displayDesc,
          initialUpvotes: upvotesCount,
          viewerUpvoted,
          images: primaryImage ? [primaryImage] : null,
        }}
        onUpvote={handleSheetUpvote}
      />
    </div>
  );
}
