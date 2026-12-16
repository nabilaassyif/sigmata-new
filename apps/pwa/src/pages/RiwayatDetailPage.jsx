import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  ArrowUpRightIcon,
  ChatIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CloseIcon,
  QuestionBareIcon,
  StarIcon,
} from '../components/icons/Icons';
import { ImageViewerModal } from '../components/common/ImageViewerModal';
import { HasilLaporanModal } from '../components/common/HasilLaporanModal';
import { RiwayatReviewModal } from '../components/common/RiwayatReviewModal';
import { ComplaintChatPanel } from '../components/messaging/ComplaintChatPanel';
import { DetailLaporanPage } from './DetailLaporanPage';
import { useAccessibleDialog } from '../hooks/useAccessibleDialog';
import { useComplaintFeedback } from '../hooks/useComplaintFeedback';
import { api, IS_MOCK, statusLabel } from '../api';

const shortMonthFmt = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const timeFmt = new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function formatDmy(input) {
  if (!input) return 'DD-MM-YYYY';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return 'DD-MM-YYYY';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

function formatShortDate(input) {
  if (!input) return '-';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return '-';
  return shortMonthFmt.format(d);
}

function formatHm(input) {
  if (!input) return '';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  return timeFmt.format(d).replace('.', ':');
}

function formatDeadlineDisplay(input) {
  if (!input) return '';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return String(input);
  return `${shortMonthFmt.format(d)} ${formatHm(d)}`;
}

function formatNum(val, fallback = 0) {
  const num = typeof val === 'number' && !Number.isNaN(val) ? val : fallback;
  return num.toLocaleString('id-ID');
}

const TIMELINE_TITLE_MAP = {
  submitted: 'Laporan dibuat',
  complaint_submitted: 'Laporan dibuat',
  awaitingOperator: 'Dalam Pengecekan Operator',
  complaint_approved: 'Dalam Pengecekan Operator',
  classification_decided: 'Klasifikasi Ditetapkan',
  forwarded: 'Diteruskan ke Lembaga Terkait',
  opd_assigned: 'Diteruskan ke Lembaga Terkait',
  assignment_accepted: 'Dalam Penanganan Lembaga',
  rfi_issued: 'Update Data Diperlukan',
  rfi_responded: 'Data Tambahan Dikirim',
  rfi_reviewed: 'Data Tambahan Ditinjau',
  resolution_submitted: 'Penyelesaian Diajukan',
  resolution_approve: 'Laporan selesai',
  resolution_close: 'Laporan selesai',
  resolved: 'Laporan selesai',
  complaint_rejected: 'Laporan Ditolak',
};

export function RiwayatDetailPage({ report, onBack, onShowToast }) {
  const primaryImage = report?.image || report?.images?.[0] || null;
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [viewerImages, setViewerImages] = useState(() => (primaryImage ? [primaryImage] : ['placeholder']));
  const [viewerTitle, setViewerTitle] = useState('Dokumentasi Laporan');

  const [liveSla, setLiveSla] = useState(report?.slaSummary || null);
  const [effectiveData, setEffectiveData] = useState(null);
  const [rfis, setRfis] = useState([]);
  const [timeline, setTimeline] = useState([]);

  const [showHelpModal, setShowHelpModal] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [formalRfi, setFormalRfi] = useState(null);
  const [isHasilOpen, setIsHasilOpen] = useState(false);
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [hasConfirmedResolution, setHasConfirmedResolution] = useState(
    () => Boolean(report?.resolutionConfirmed)
  );
  const helpDialogRef = useAccessibleDialog({
    isOpen: showHelpModal,
    onClose: () => setShowHelpModal(false),
  });

  const {
    eligibility: feedbackEligibility,
    submittedFeedback,
    loading: feedbackLoading,
    submitting: feedbackSubmitting,
    error: feedbackError,
    setError: setFeedbackError,
    applyEligibilityResponse,
    submitFeedback,
  } = useComplaintFeedback(report?.id);

  const reportId = report?.id;

  const refreshLifecycleDetails = useCallback(async () => {
    if (!reportId || (!IS_MOCK && String(reportId).startsWith('mock-'))) return;
    try {
      const [slaRes, effRes, rfiRes, tlRes, fbRes] = await Promise.allSettled([
        api.getComplaintSLA ? api.getComplaintSLA(reportId) : Promise.resolve(null),
        api.getComplaintEffective ? api.getComplaintEffective(reportId) : Promise.resolve(null),
        api.listComplaintRfis ? api.listComplaintRfis(reportId) : Promise.resolve([]),
        api.getComplaintTimeline ? api.getComplaintTimeline(reportId) : Promise.resolve([]),
        api.getFeedbackEligibility ? api.getFeedbackEligibility(reportId) : Promise.resolve(null),
      ]);
      if (slaRes.status === 'fulfilled' && slaRes.value) setLiveSla(slaRes.value);
      if (effRes.status === 'fulfilled' && effRes.value) setEffectiveData(effRes.value);
      if (rfiRes.status === 'fulfilled' && Array.isArray(rfiRes.value)) setRfis(rfiRes.value);
      if (tlRes.status === 'fulfilled' && Array.isArray(tlRes.value)) setTimeline(tlRes.value);
      if (fbRes.status === 'fulfilled' && fbRes.value) applyEligibilityResponse(fbRes.value);
    } catch {
      // Keep fallback data from report prop
    }
  }, [reportId, applyEligibilityResponse]);

  useEffect(() => {
    if (!reportId || (!IS_MOCK && String(reportId).startsWith('mock-'))) return undefined;
    let active = true;
    (async () => {
      try {
        const [slaRes, effRes, rfiRes, tlRes, fbRes] = await Promise.allSettled([
          api.getComplaintSLA ? api.getComplaintSLA(reportId) : Promise.resolve(null),
          api.getComplaintEffective ? api.getComplaintEffective(reportId) : Promise.resolve(null),
          api.listComplaintRfis ? api.listComplaintRfis(reportId) : Promise.resolve([]),
          api.getComplaintTimeline ? api.getComplaintTimeline(reportId) : Promise.resolve([]),
          api.getFeedbackEligibility ? api.getFeedbackEligibility(reportId) : Promise.resolve(null),
        ]);
        if (!active) return;
        if (slaRes.status === 'fulfilled' && slaRes.value) setLiveSla(slaRes.value);
        if (effRes.status === 'fulfilled' && effRes.value) setEffectiveData(effRes.value);
        if (rfiRes.status === 'fulfilled' && Array.isArray(rfiRes.value)) setRfis(rfiRes.value);
        if (tlRes.status === 'fulfilled' && Array.isArray(tlRes.value)) setTimeline(tlRes.value);
        if (fbRes.status === 'fulfilled' && fbRes.value) applyEligibilityResponse(fbRes.value);
      } catch {
        // Keep fallback data from report prop
      }
    })();
    return () => {
      active = false;
    };
  }, [reportId, applyEligibilityResponse]);

  const activeSla = liveSla || report?.slaSummary || null;
  const effectiveStage = effectiveData?.workflowStage || report?.workflowStage || '';
  const openActionableRfi = rfis.find((r) => r.status === 'open' || r.status === 'follow_up_required');

  const isResolved =
    report?.rawStatus === 'resolved' ||
    report?.rawStatus === 'closed' ||
    effectiveStage === 'resolved' ||
    effectiveStage === 'closed' ||
    report?.status === 'Selesai' ||
    report?.status === 'Laporan selesai' ||
    activeSla?.resolutionState === 'substantively_resolved' ||
    activeSla?.resolutionState === 'administratively_closed';

  const isUpdateRequired =
    !isResolved &&
    (Boolean(openActionableRfi) ||
      Boolean(activeSla?.citizenActionRequired) ||
      report?.rawStatus === 'update_required' ||
      report?.status === 'Update Data Diperlukan');

  const [logExpandedOverride, setLogExpandedOverride] = useState(null);
  const isLogExpanded = logExpandedOverride !== null ? logExpandedOverride : !isResolved;

  const officialNumber =
    effectiveData?.officialNumber ||
    report?.officialNumber ||
    (report?.id ? String(report.id).slice(0, 12).toUpperCase() : '-');

  const createdAtSource = report?.createdAt || report?.numericTimestamp;
  const createdDateFormatted = formatDmy(createdAtSource);
  const resolvedDateSource = report?.resolvedAt || report?.updatedAt || createdAtSource;
  const resolvedDateFormatted = formatDmy(resolvedDateSource);

  const computedDurationDays = useMemo(() => {
    if (typeof report?.durationDays === 'number' && !Number.isNaN(report.durationDays)) {
      return report.durationDays;
    }
    if (!createdAtSource || !resolvedDateSource) return null;
    const startMs = new Date(createdAtSource).getTime();
    const endMs = new Date(resolvedDateSource).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return null;
    return Math.max(1, Math.ceil((endMs - startMs) / 86400000));
  }, [report?.durationDays, createdAtSource, resolvedDateSource]);

  const displayCategory =
    report?.title ||
    (report?.category && report.category !== 'MENUNGGU VERIFIKASI' ? report.category : null) ||
    'Laporan Masyarakat';

  const displayDistrict = effectiveData?.effectiveDistrict || report?.district || 'Kecamatan';
  const displayCity = effectiveData?.effectiveCity || report?.city || 'Kota';
  const displayLocation = [displayDistrict, displayCity].filter(Boolean).join(', ');
  const displayDesc = effectiveData?.effectiveDescription || report?.effectiveDescription || report?.description || '';

  const upvotesCount =
    report?.numericUpvotes ??
    (typeof report?.upvoteCount === 'number' ? report.upvoteCount : Number.parseInt(String(report?.upvotes || '0').replace(/\D/g, ''), 10) || 0);
  const corroborationCount =
    typeof report?.corroborationCount === 'number' && !Number.isNaN(report.corroborationCount)
      ? report.corroborationCount
      : 0;
  const priorityScore =
    typeof report?.priorityScore === 'number' && !Number.isNaN(report.priorityScore)
      ? report.priorityScore
      : null;

  const operatorNote =
    openActionableRfi?.citizenInstructions ||
    openActionableRfi?.reason ||
    report?.operatorNote ||
    '';

  const resolutionEvent = timeline.find((ev) => ev.eventType === 'resolution_submitted' || ev.eventType === 'resolution_approve');
  const resolutionSummary =
    report?.resolutionNote ||
    resolutionEvent?.structuredPayload?.resolutionNote ||
    resolutionEvent?.details?.resolutionNote ||
    'Laporan telah ditindaklanjuti oleh lembaga terkait.';

  const resolutionEvidenceList = effectiveData?.evidence;
  const resolutionAttachmentsProp = report?.resolutionAttachments;
  const resolutionEvidenceItems = useMemo(() => {
    const apiEvidence = (resolutionEvidenceList || [])
      .filter((ev) => ev.sourceType === 'resolution_evidence')
      .map((ev) => ({
        name: ev.fileName || 'dokumentasi_penanganan.jpg',
        url: api.evidenceUrl(reportId, ev.evidenceId),
      }));
    if (apiEvidence.length > 0) return apiEvidence;
    if (Array.isArray(resolutionAttachmentsProp) && resolutionAttachmentsProp.length > 0) {
      return resolutionAttachmentsProp.map((item, idx) =>
        typeof item === 'string'
          ? { name: `dokumentasi_penanganan_${idx + 1}.jpg`, url: item }
          : { name: item.name || `dokumentasi_penanganan_${idx + 1}.jpg`, url: item.url || 'placeholder' }
      );
    }
    return [];
  }, [resolutionEvidenceList, reportId, resolutionAttachmentsProp]);

  const resolutionAttachmentCount = resolutionEvidenceItems.length;

  const logEntries = useMemo(() => {
    // 1. Prefer explicit mock/custom log entries if provided
    if (Array.isArray(report?.statusLog) && report.statusLog.length > 0) {
      return report.statusLog;
    }

    // 2. Map backend audit timeline if available
    if (timeline.length > 0) {
      const sorted = [...timeline].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      return sorted.map((ev, idx) => {
        const isTop = idx === 0;
        const isDeadlineEvent = ev.eventType === 'rfi_issued' && openActionableRfi?.dueAt;
        const state = isTop
          ? isResolved
            ? 'final'
            : 'active'
          : 'done';
        return {
          id: ev.id || `tl-${idx}`,
          title: TIMELINE_TITLE_MAP[ev.eventType] || ev.eventType,
          subtitle:
            ev.eventType === 'complaint_submitted' || ev.eventType === 'submitted'
              ? `Diinisiasi pada ${formatShortDate(ev.createdAt)}`
              : isResolved && isTop
                ? `Pada ${formatShortDate(ev.createdAt)}`
                : `Diupdate pada ${formatShortDate(ev.createdAt)}`,
          time: isDeadlineEvent ? null : formatHm(ev.createdAt),
          deadlineText: isDeadlineEvent ? formatDeadlineDisplay(openActionableRfi.dueAt) : null,
          state,
        };
      });
    }

    // 3. Construct clean status log matching screenshots 2, 3, 4
    const createdDateStr = formatShortDate(createdAtSource);
    const createdTimeStr = formatHm(createdAtSource) || '16:46';

    if (isResolved) {
      return [
        {
          id: 'resolved-node',
          title: 'Laporan selesai',
          subtitle: `Pada ${formatShortDate(resolvedDateSource)}`,
          time: formatHm(resolvedDateSource) || '20:04',
          state: 'final',
        },
        {
          id: 'operator-node',
          title: 'Dalam Pengecekan Operator',
          subtitle: `Diupdate pada ${createdDateStr}`,
          time: formatHm(report?.operatorStartedAt || createdAtSource) || '16:56',
          state: 'done',
        },
        {
          id: 'created-node',
          title: 'Laporan dibuat',
          subtitle: `Diinisiasi pada ${createdDateStr}`,
          time: createdTimeStr,
          state: 'done',
        },
      ];
    }

    if (isUpdateRequired) {
      const dueSource = openActionableRfi?.dueAt || activeSla?.citizenActionDeadline?.dueAt || report?.actionDueAt;
      const updateDate = report?.updatedAt || createdAtSource;
      return [
        {
          id: 'update-req-node',
          title: 'Update Data Diperlukan',
          subtitle: `Diupdate pada ${formatShortDate(updateDate)}`,
          deadlineText: dueSource ? formatDeadlineDisplay(dueSource) : '26 Nov 2026 23:59',
          state: 'active',
        },
        {
          id: 'operator-node',
          title: 'Dalam Pengecekan Operator',
          subtitle: `Diupdate pada ${createdDateStr}`,
          time: formatHm(report?.operatorStartedAt || createdAtSource) || '16:56',
          state: 'done',
        },
        {
          id: 'created-node',
          title: 'Laporan dibuat',
          subtitle: `Diinisiasi pada ${createdDateStr}`,
          time: createdTimeStr,
          state: 'done',
        },
      ];
    }

    if (
      report?.rawStatus === 'forwarded' ||
      effectiveStage === 'pending_opd_acceptance' ||
      effectiveStage === 'in_progress' ||
      report?.status === 'Diteruskan' ||
      report?.status === 'Ditangani OPD' ||
      report?.status === 'Sedang Ditangani OPD'
    ) {
      return [
        {
          id: 'agency-node',
          title: report?.agency ? `Dalam Penanganan ${report.agency}` : 'Peninjauan Lembaga Terkait',
          subtitle: `Diupdate pada ${formatShortDate(report?.forwardedAt || createdAtSource)}`,
          time: formatHm(report?.forwardedAt || createdAtSource) || '17:15',
          state: 'active',
        },
        {
          id: 'operator-node',
          title: 'Dalam Pengecekan Operator',
          subtitle: `Diupdate pada ${createdDateStr}`,
          time: formatHm(report?.operatorStartedAt || createdAtSource) || '16:56',
          state: 'done',
        },
        {
          id: 'created-node',
          title: 'Laporan dibuat',
          subtitle: `Diinisiasi pada ${createdDateStr}`,
          time: createdTimeStr,
          state: 'done',
        },
      ];
    }

    // Default active / in verification (Image 2)
    const currentTitle =
      report?.status && report.status !== 'Dalam Proses'
        ? report.status
        : 'Dalam Pengecekan Operator';
    return [
      {
        id: 'current-node',
        title: currentTitle,
        subtitle: `Diupdate pada ${formatShortDate(report?.operatorStartedAt || createdAtSource)}`,
        time: formatHm(report?.operatorStartedAt || createdAtSource) || '16:56',
        state: 'active',
      },
      {
        id: 'created-node',
        title: 'Laporan dibuat',
        subtitle: `Diinisiasi pada ${createdDateStr}`,
        time: createdTimeStr,
        state: 'done',
      },
    ];
  }, [
    report,
    timeline,
    openActionableRfi,
    activeSla,
    effectiveStage,
    isResolved,
    isUpdateRequired,
    createdAtSource,
    resolvedDateSource,
  ]);

  const visibleLogEntries = isLogExpanded ? logEntries : logEntries.slice(0, 1);

  if (formalRfi) {
    return (
      <DetailLaporanPage
        report={report}
        initialFormalRfi={formalRfi}
        onBack={() => {
          setFormalRfi(null);
          void refreshLifecycleDetails();
        }}
        onShowToast={onShowToast}
      />
    );
  }

  if (isChatOpen) {
    return (
      <div className="sig-riwayat-detail-page is-chat-view">
        <header className="sig-riwayat-detail-header">
          <button
            type="button"
            className="sig-riwayat-detail-header__btn"
            onClick={() => setIsChatOpen(false)}
            aria-label="Kembali ke Detail Laporan"
          >
            <ArrowLeftIcon size={20} color="var(--text-primary)" />
          </button>
          <h1 className="sig-riwayat-detail-header__title">Chat Laporan</h1>
          <div style={{ width: 38 }} />
        </header>

        <div className="sig-riwayat-detail-chat-body">
          <ComplaintChatPanel
            complaintId={report?.id}
            officialNumber={officialNumber}
            stageLabel={statusLabel(report?.rawStatus, effectiveStage) || report?.status}
            assignedAgency={effectiveData?.assignedAgency || report?.agency || activeSla?.responsibleAgency}
            rfis={rfis}
            hasActionableRfi={Boolean(openActionableRfi)}
            onOpenFormalRfi={setFormalRfi}
            onLifecycleSignal={refreshLifecycleDetails}
            onShowToast={onShowToast}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="sig-riwayat-detail-page">
      <header className="sig-riwayat-detail-header">
        <button
          type="button"
          className="sig-riwayat-detail-header__btn"
          onClick={onBack}
          aria-label="Tutup detail laporan"
        >
          <CloseIcon size={20} color="var(--text-secondary)" />
        </button>
        <h1 className="sig-riwayat-detail-header__title">Detail Laporan</h1>
        <button
          type="button"
          className="sig-riwayat-detail-header__btn"
          onClick={() => setShowHelpModal(true)}
          aria-label="Informasi detail laporan"
        >
          <QuestionBareIcon size={20} color="var(--text-secondary)" />
        </button>
      </header>

      <main className="sig-riwayat-detail-content">
        {/* Report Number & Created Date Row */}
        <div className="sig-riwayat-detail-meta">
          <div className="sig-riwayat-detail-meta__left">
            <div className="sig-riwayat-detail-meta__no">
              Laporan No. <strong>{officialNumber}</strong>
            </div>
            <div className="sig-riwayat-detail-meta__date">
              Dibuat pada {createdDateFormatted}
            </div>
          </div>

          {isUpdateRequired && (
            <span
              className="sig-riwayat-detail-meta__alert"
              title="Tindakan / pembaruan data diperlukan"
              aria-label="Tindakan diperlukan"
            >
              <AlertCircleIcon size={22} color="#f59e0b" />
            </span>
          )}
        </div>

        {/* Main Report Card */}
        <section className="sig-riwayat-detail-card">
          <h2 className="sig-riwayat-detail-card__title">{displayCategory}</h2>
          <p className="sig-riwayat-detail-card__location">{displayLocation}</p>

          <div className="sig-riwayat-detail-card__body">
            <p className="sig-riwayat-detail-card__desc">{displayDesc}</p>
            <div
              className="sig-riwayat-detail-card__thumb"
              onClick={() => {
                setViewerImages(primaryImage ? [primaryImage] : ['placeholder']);
                setViewerIndex(0);
                setViewerTitle(`Dokumentasi: ${displayCategory}`);
                setIsViewerOpen(true);
              }}
              role="button"
              tabIndex={0}
              title="Ketuk untuk memperbesar foto"
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  setViewerImages(primaryImage ? [primaryImage] : ['placeholder']);
                  setViewerIndex(0);
                  setViewerTitle(`Dokumentasi: ${displayCategory}`);
                  setIsViewerOpen(true);
                }
              }}
            >
              {primaryImage ? (
                <img src={primaryImage} alt="Dokumentasi laporan" />
              ) : (
                <div className="sig-riwayat-card__placeholder-img" />
              )}
            </div>
          </div>

          <div className="sig-riwayat-detail-card__divider" />

          <div className="sig-riwayat-detail-stats">
            <div className="sig-riwayat-detail-stat-row">
              <span className="sig-riwayat-detail-stat-label">Total Upvote</span>
              <span className="sig-riwayat-detail-stat-val">
                <strong>{formatNum(upvotesCount)}</strong> akun
              </span>
            </div>
            <div className="sig-riwayat-detail-stat-row">
              <span className="sig-riwayat-detail-stat-label">Konfirmasi Warga Sekitar</span>
              <span className="sig-riwayat-detail-stat-val">
                <strong>{formatNum(corroborationCount)}</strong> warga
              </span>
            </div>
            {priorityScore != null && (
              <div className="sig-riwayat-detail-stat-row">
                <span className="sig-riwayat-detail-stat-label">Skor Prioritas Antrean</span>
                <span className="sig-riwayat-detail-stat-val">
                  <strong>{priorityScore.toFixed(1)}</strong>
                </span>
              </div>
            )}
            {typeof report?.shareCount === 'number' && (
              <div className="sig-riwayat-detail-stat-row">
                <span className="sig-riwayat-detail-stat-label">Total Share</span>
                <span className="sig-riwayat-detail-stat-val">
                  <strong>{formatNum(report.shareCount)}</strong> kali
                </span>
              </div>
            )}
          </div>
        </section>

        {/* Catatan Operator (only when real operator/RFI note is present) */}
        {isUpdateRequired && operatorNote && (
          <section className="sig-riwayat-callout-card">
            <h3 className="sig-riwayat-callout-card__title">Catatan Operator</h3>
            <div className="sig-riwayat-callout-card__quote">
              <span className="sig-riwayat-callout-card__bar" aria-hidden="true" />
              <p className="sig-riwayat-callout-card__text">{operatorNote}</p>
            </div>
          </section>
        )}

        {/* Hasil Laporan (Images 4 & 5) */}
        {isResolved && (
          <section className="sig-riwayat-callout-card">
            <h3 className="sig-riwayat-callout-card__title">Hasil Laporan</h3>
            <p className="sig-riwayat-callout-card__text">{resolutionSummary}</p>
            {resolutionAttachmentCount > 0 && (
              <button
                type="button"
                className="sig-riwayat-callout-card__attachment"
                onClick={() => setIsHasilOpen(true)}
              >
                <span>Lampiran: {resolutionAttachmentCount} dokumentasi</span>
                <ArrowUpRightIcon size={16} color="var(--teal-normal)" />
              </button>
            )}
          </section>
        )}

        {/* Log Status Laporan Card (Images 2, 3, 4) */}
        <section className="sig-riwayat-log-card">
          <button
            type="button"
            className="sig-riwayat-log-card__header"
            onClick={() => setLogExpandedOverride(!isLogExpanded)}
            aria-expanded={isLogExpanded}
          >
            <span className="sig-riwayat-log-card__title">Log Status Laporan</span>
            {isLogExpanded ? (
              <ChevronUpIcon size={18} color="var(--text-secondary)" />
            ) : (
              <ChevronDownIcon size={18} color="var(--text-secondary)" />
            )}
          </button>

          <div className="sig-riwayat-log-list">
            {visibleLogEntries.map((entry, idx) => {
              const hasNext = idx < visibleLogEntries.length - 1;
              const isDashedLine = entry.state === 'active';
              return (
                <div key={entry.id || idx} className="sig-riwayat-log-item">
                  <div className="sig-riwayat-log-track">
                    <div className={`sig-riwayat-log-node is-${entry.state}`}>
                      {entry.state === 'done' && <CheckIcon size={11} color="#ffffff" />}
                      {entry.state === 'final' && <span className="sig-riwayat-log-node__inner-dot" />}
                    </div>
                    {hasNext && (
                      <div className={`sig-riwayat-log-line ${isDashedLine ? 'is-dashed' : 'is-solid'}`} />
                    )}
                  </div>

                  <div className={`sig-riwayat-log-body ${hasNext ? '' : 'is-last'}`}>
                    <div className="sig-riwayat-log-row">
                      <span className="sig-riwayat-log-item-title">{entry.title}</span>
                      {entry.deadlineText ? (
                        <span className="sig-riwayat-log-deadline">
                          Tenggat: <strong>{entry.deadlineText}</strong>
                        </span>
                      ) : (
                        entry.time && <span className="sig-riwayat-log-time">{entry.time}</span>
                      )}
                    </div>
                    <span className="sig-riwayat-log-sub">{entry.subtitle}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Submitted Review Summary Badge (authoritative backend record, immutable) */}
        {submittedFeedback && (
          <section className="sig-riwayat-reviewed-pill" aria-label="Penilaian Terkirim">
            <div className="sig-riwayat-reviewed-pill__top">
              <strong>Penilaian Terkirim (Terkunci Permanen)</strong>
              <span>
                Layanan {submittedFeedback.serviceRating}/5 ★ • Kecepatan {submittedFeedback.speedRating}/5 ★
              </span>
            </div>
            {submittedFeedback.comment && (
              <p className="sig-riwayat-reviewed-pill__comment">&ldquo;{submittedFeedback.comment}&rdquo;</p>
            )}
          </section>
        )}

        {isResolved && !submittedFeedback && !feedbackLoading && feedbackEligibility && !feedbackEligibility.eligible && (
          <section className="sig-riwayat-callout-card" aria-label="Status Penilaian Masyarakat">
            <h3 className="sig-riwayat-callout-card__title">Penilaian Kepuasan Masyarakat</h3>
            <p className="sig-riwayat-callout-card__text">
              {feedbackEligibility.reason || 'Penilaian tidak tersedia untuk status penyelesaian laporan ini.'}
            </p>
          </section>
        )}
      </main>

      {/* Bottom Sticky CTA (Buka Chat for RFI | Tinjau Hasil Laporan | Berikan Penilaian when eligible) */}
      {(isUpdateRequired || isResolved) && (
        <div className="sig-riwayat-detail-bottom">
          {isUpdateRequired ? (
            <button
              type="button"
              className="sig-riwayat-cta-btn"
              onClick={() => setIsChatOpen(true)}
            >
              <ChatIcon size={18} color="#ffffff" />
              <span>Buka Chat</span>
            </button>
          ) : !hasConfirmedResolution ? (
            <button
              type="button"
              className="sig-riwayat-cta-btn"
              onClick={() => setIsHasilOpen(true)}
            >
              <span>Tinjau Hasil Laporan</span>
            </button>
          ) : feedbackEligibility?.eligible && !submittedFeedback ? (
            <button
              type="button"
              className="sig-riwayat-cta-btn"
              onClick={() => {
                setFeedbackError('');
                setIsReviewOpen(true);
              }}
            >
              <StarIcon size={18} filled={false} color="#ffffff" />
              <span>Berikan Penilaian</span>
            </button>
          ) : null}
        </div>
      )}

      <ImageViewerModal
        isOpen={isViewerOpen}
        onClose={() => setIsViewerOpen(false)}
        images={viewerImages}
        initialIndex={viewerIndex}
        title={viewerTitle}
        subtitle={displayLocation}
      />

      <HasilLaporanModal
        isOpen={isHasilOpen}
        onClose={() => setIsHasilOpen(false)}
        resolvedDate={resolvedDateFormatted}
        explanation={resolutionSummary}
        durationDays={computedDurationDays}
        agencyName={report?.agency || effectiveData?.assignedAgency || activeSla?.responsibleAgency || 'Instansi Terkait'}
        attachments={resolutionEvidenceItems}
        alreadyConfirmed={hasConfirmedResolution}
        onPreviewAttachment={(idx, items) => {
          setViewerImages(items.map((x) => x.url || 'placeholder'));
          setViewerIndex(idx);
          setViewerTitle('Lampiran Hasil Laporan');
          setIsViewerOpen(true);
        }}
        onConfirmComplete={() => {
          setHasConfirmedResolution(true);
          setIsHasilOpen(false);
          if (feedbackEligibility?.eligible && !submittedFeedback) {
            onShowToast?.('Hasil laporan ditinjau. Silakan berikan penilaian!');
          }
        }}
        onReportIssue={(note) => {
          setIsHasilOpen(false);
          if (note && report?.id && api.sendMessage) {
            void api.sendMessage(report.id, { body: `[Ketidaksesuaian Hasil Laporan] ${note}` }).catch(() => {});
          }
          onShowToast?.('Laporan ketidaksesuaian dikirim ke petugas melalui chat.');
          setIsChatOpen(true);
        }}
      />

      <RiwayatReviewModal
        isOpen={isReviewOpen}
        onClose={() => setIsReviewOpen(false)}
        officialNumber={officialNumber}
        resolvedDate={resolvedDateFormatted}
        agencyName={report?.agency || effectiveData?.assignedAgency || activeSla?.responsibleAgency || 'Instansi Terkait'}
        agencyProfile={
          report?.agencyProfile ||
          'Melayani penanganan pengaduan masyarakat serta tindak lanjut perbaikan fasilitas publik di wilayah Anda.'
        }
        agencyLogo={report?.agencyLogo || null}
        durationDays={computedDurationDays}
        maxCommentLength={feedbackEligibility?.maxCommentLength || 2000}
        submitting={feedbackSubmitting}
        serverError={feedbackError}
        onSubmit={async (reviewData) => {
          await submitFeedback(reviewData);
          setIsReviewOpen(false);
          onShowToast?.('Penilaian berhasil dikirim! Terima kasih atas masukan Anda.');
        }}
      />

      {showHelpModal && (
        <div
          className="sig-modal-backdrop"
          onClick={() => setShowHelpModal(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="sig-riwayat-help-title"
        >
          <div ref={helpDialogRef} className="sig-modal" onClick={(e) => e.stopPropagation()}>
            <h3 id="sig-riwayat-help-title" className="sig-modal__title">Tentang Detail Laporan</h3>
            <p className="sig-modal__body">
              Halaman ini menampilkan nomor resmi laporan, statistik dukungan warga, catatan dari operator,
              hasil penyelesaian lembaga, serta linimasa status penanganan laporan secara kronologis.
            </p>
            <button
              type="button"
              className="sig-button sig-button--primary sig-button--full"
              onClick={() => setShowHelpModal(false)}
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
