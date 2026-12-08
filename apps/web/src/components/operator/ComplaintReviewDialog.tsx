import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  History,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  MessageSquarePlus,
  RefreshCw,
  ShieldAlert,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import {
  lifecycleApi,
  WORKFLOW_STAGE_META,
  type AvailableOperatorItem,
  type RFIRecord,
  type StaffActorScope,
} from '../../api/lifecycle';
import { operatorApi } from '../../api/operator';
import { operatorKeys } from '../../lib/queryKeys';
import { ComplaintLocationPanel } from '../shared/ComplaintLocationPanel';
import { ComplaintSummaryPanel } from '../shared/ComplaintSummaryPanel';
import { ReporterInformationPanel } from '../shared/ReporterInformationPanel';
import { ComplaintWorkflowStepper } from '../shared/ComplaintWorkflowStepper';
import { SLADetailStrip, computeClientSLADisplay } from '../shared/SLAIndicator';
import { ComplaintEvidenceGallery } from '../shared/ComplaintEvidenceGallery';
import { AIRecommendationPanel } from '../shared/AIRecommendationPanel';
import { ClassificationForm } from '../shared/ClassificationForm';
import { DispositionForm } from '../shared/DispositionForm';
import { RFIPanel } from '../shared/RFIPanel';
import { ResolutionReviewPanel } from '../shared/ResolutionReviewPanel';
import { ComplaintActivityTimeline } from '../shared/ComplaintActivityTimeline';
import { ComplaintConversationPanel } from '../messaging/ComplaintConversationPanel';
import { RelatedComplaints } from '../complaints/RelatedComplaints';
import { ImageEvidenceForDecision } from '../complaints/ImageEvidenceForDecision';

export type ReviewModalTab = 'detail' | 'evidence' | 'classification' | 'chat_rfi' | 'activity';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function getVisibleFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.hasAttribute('disabled')) return false;
    if (el.closest('.hidden, [hidden], [aria-hidden="true"]')) return false;
    if (el.offsetParent === null && window.getComputedStyle(el).position !== 'fixed') {
      return false;
    }
    return true;
  });
}

interface ComplaintReviewDialogProps {
  complaintId: string | null;
  initialTab?: ReviewModalTab;
  actorScope: StaffActorScope;
  currentOperatorSubject?: string;
  onClose: () => void;
  readOnlySupervisory?: boolean;
  onRequestSupervisoryReassign?: (complaintId: string) => void;
}

export function ComplaintReviewDialog({
  complaintId,
  initialTab = 'detail',
  actorScope,
  currentOperatorSubject,
  onClose,
  readOnlySupervisory = false,
  onRequestSupervisoryReassign,
}: ComplaintReviewDialogProps) {
  const queryClient = useQueryClient();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [activeTab, setActiveTab] = useState<ReviewModalTab>(initialTab);
  const [busyKey, setBusyKey] = useState('');
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [showCreateRfi, setShowCreateRfi] = useState(false);
  const [noEligibleOfficerWarning, setNoEligibleOfficerWarning] = useState(false);

  // Destructive/confirm footer prompt state
  const [footerConfirm, setFooterConfirm] = useState<
    null | { kind: 'reject' | 'approve_verify' | 'close_complaint' | 'request_revision' }
  >(null);
  const [footerReason, setFooterReason] = useState('');
  const [rejectionCategory, setRejectionCategory] = useState('di_luar_kewenangan');

  useEffect(() => {
    setActiveTab(initialTab);
    setToast(null);
    setFooterConfirm(null);
    setFooterReason('');
    setNoEligibleOfficerWarning(false);
  }, [complaintId, initialTab]);

  const isOpen = Boolean(complaintId);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const focusFirstOrDialog = () => {
      const container = dialogRef.current;
      if (!container) return;
      const closeBtn = closeButtonRef.current;
      if (closeBtn && closeBtn.offsetParent !== null) {
        closeBtn.focus();
        return;
      }
      const focusables = getVisibleFocusableElements(container);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        container.focus();
      }
    };

    const rafId = window.requestAnimationFrame(focusFirstOrDialog);
    return () => {
      window.cancelAnimationFrame(rafId);
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && prev.isConnected) {
        prev.focus();
      }
    };
  }, [isOpen]);

  useEffect(() => {
    if (!complaintId) return;
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
        return;
      }
      if (ev.key === 'Tab') {
        const outer = dialogRef.current;
        if (!outer) return;
        const nestedDialog = outer.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
        const trapRoot = nestedDialog || outer;
        const focusables = getVisibleFocusableElements(trapRoot);
        if (focusables.length === 0) {
          ev.preventDefault();
          trapRoot.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;

        if (ev.shiftKey) {
          if (!active || !trapRoot.contains(active) || active === first || active === trapRoot) {
            ev.preventDefault();
            last.focus();
          }
        } else {
          if (!active || !trapRoot.contains(active) || active === last) {
            ev.preventDefault();
            first.focus();
          }
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [complaintId, onClose]);

  const cid = complaintId || '';
  const enabled = Boolean(complaintId);
  const isOperatorOrAdmin =
    !readOnlySupervisory &&
    (actorScope.roles.includes('operator') || actorScope.roles.includes('admin'));
  const isOperatorInteractive = !readOnlySupervisory && actorScope.roles.includes('operator');

  const effectiveQuery = useQuery({
    queryKey: operatorKeys.effective(cid),
    queryFn: ({ signal }) => operatorApi.getEffectiveContext(cid, signal),
    enabled,
  });

  const slaQuery = useQuery({
    queryKey: operatorKeys.sla(cid),
    queryFn: ({ signal }) => operatorApi.getComplaintSLA(cid, signal),
    enabled,
  });

  const rfisQuery = useQuery({
    queryKey: operatorKeys.rfis(cid),
    queryFn: ({ signal }) => operatorApi.getRfis(cid, signal),
    enabled,
  });

  const predictionsQuery = useQuery({
    queryKey: operatorKeys.predictions(cid),
    queryFn: ({ signal }) => operatorApi.getPredictions(cid, signal),
    enabled,
    refetchInterval: (q) => {
      const jobs = q.state.data?.jobs || [];
      return jobs.some((j) => j.status === 'queued' || j.status === 'running' || j.status === 'retrying')
        ? 3000
        : false;
    },
  });

  const classHistQuery = useQuery({
    queryKey: operatorKeys.classificationHistory(cid),
    queryFn: ({ signal }) => operatorApi.getClassificationHistory(cid, signal),
    enabled,
  });

  const assignmentsQuery = useQuery({
    queryKey: operatorKeys.assignments(cid),
    queryFn: ({ signal }) => operatorApi.getAssignments(cid, signal),
    enabled,
  });

  const timelineQuery = useQuery({
    queryKey: operatorKeys.timeline(cid),
    queryFn: ({ signal }) => operatorApi.getTimeline(cid, signal),
    enabled,
  });

  const catalogQuery = useQuery({
    queryKey: operatorKeys.catalog(),
    queryFn: () => lifecycleApi.getRoutingCatalog(),
    enabled: enabled && isOperatorOrAdmin,
    staleTime: 5 * 60_000,
  });

  const operatorsQuery = useQuery({
    queryKey: operatorKeys.operators(),
    queryFn: () => lifecycleApi.listAvailableOperators().catch(() => [] as AvailableOperatorItem[]),
    enabled: enabled && isOperatorOrAdmin,
    staleTime: 60_000,
  });

  const invalidateAll = useCallback(async () => {
    if (!cid) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: operatorKeys.complaintRoot(cid) }),
      queryClient.invalidateQueries({ queryKey: operatorKeys.dashboard() }),
      queryClient.invalidateQueries({ queryKey: ['operator', 'complaints'] }),
      queryClient.invalidateQueries({ queryKey: ['operator', 'mapComplaints'] }),
    ]);
  }, [cid, queryClient]);

  const runAction = async (key: string, fn: () => Promise<void>, okMessage: string) => {
    setBusyKey(key);
    setToast(null);
    try {
      await fn();
      setToast({ kind: 'ok', text: okMessage });
      await invalidateAll();
    } catch (err) {
      setToast({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Operasi gagal dijalankan.',
      });
    } finally {
      setBusyKey('');
    }
  };

  if (!complaintId) return null;

  const effective = effectiveQuery.data;
  const sla = slaQuery.data;
  const rfis = rfisQuery.data || [];
  const predictions = predictionsQuery.data?.predictions || [];
  const jobs = predictionsQuery.data?.jobs || [];
  const classHistory = classHistQuery.data || [];
  const assignments = assignmentsQuery.data || [];
  const timeline = timelineQuery.data || [];
  const catalog = catalogQuery.data || { categories: [], agencies: [] };
  const operators = operatorsQuery.data || [];

  const isInitialLoading = effectiveQuery.isLoading && !effective;
  const isFetchingAny =
    effectiveQuery.isFetching ||
    slaQuery.isFetching ||
    rfisQuery.isFetching ||
    assignmentsQuery.isFetching;

  const workflowStage = effective?.workflowStage || 'pending_verification';
  const stageMeta = WORKFLOW_STAGE_META[workflowStage] || WORKFLOW_STAGE_META.pending_verification;
  const orig = effective?.original;
  const currentPrediction = predictions.find(
    (p) => !p.isStale && p.contextVersion === effective?.contextVersion && p.executionStatus === 'succeeded'
  );
  const locationChanged = Boolean(
    effective &&
      orig &&
      (orig.district !== effective.effectiveDistrict ||
        orig.city !== effective.effectiveCity ||
        orig.latitude !== effective.effectiveLatitude ||
        orig.longitude !== effective.effectiveLongitude)
  );
  const primaryClock = sla?.activeClocks?.[0] || sla?.responseDeadline || sla?.resolutionDeadline;
  const urgencyLevel = primaryClock
    ? computeClientSLADisplay(primaryClock.dueAt, workflowStage, Date.now()).status === 'overdue' ||
      computeClientSLADisplay(primaryClock.dueAt, workflowStage, Date.now()).status === 'critical'
      ? 'critical'
      : (effective?.priorityScore ?? 0) >= 12 || orig?.complaintType === 'oversight'
        ? 'high'
        : 'normal'
    : 'normal';

  const returnedAssignments = assignments.filter((a) => a.status === 'returned');

  const tabs: Array<{ key: ReviewModalTab; label: string; Icon: typeof FileText; badge?: number }> = [
    { key: 'detail', label: 'Detail Laporan', Icon: FileText },
    {
      key: 'evidence',
      label: 'Bukti & Lampiran',
      Icon: ImageIcon,
      badge: effective?.evidence?.length || 0,
    },
    { key: 'classification', label: 'Klasifikasi & Disposisi AI', Icon: Bot },
    {
      key: 'chat_rfi',
      label: 'Chat & RFI',
      Icon: MessageSquare,
      badge: rfis.filter((r) => r.status === 'responded' || r.status === 'open').length || undefined,
    },
    { key: 'activity', label: 'Riwayat Aktivitas', Icon: History },
  ];

  const handleConfirmFooterAction = async () => {
    if (!footerConfirm || busyKey) return;
    if (
      (footerConfirm.kind === 'reject' || footerConfirm.kind === 'request_revision') &&
      !footerReason.trim()
    ) {
      setToast({ kind: 'err', text: 'Alasan wajib diisi sebelum mengonfirmasi tindakan ini.' });
      return;
    }

    if (footerConfirm.kind === 'approve_verify') {
      await runAction(
        'verifyApprove',
        async () => {
          await lifecycleApi.verifyComplaint(
            cid,
            'approve',
            footerReason.trim(),
            '',
            effective?.updatedAt
          );
        },
        'Laporan lolos verifikasi dan siap untuk disposisi OPD.'
      );
    } else if (footerConfirm.kind === 'reject') {
      await runAction(
        'verifyReject',
        async () => {
          await lifecycleApi.verifyComplaint(
            cid,
            'reject',
            footerReason.trim(),
            rejectionCategory,
            effective?.updatedAt
          );
        },
        'Laporan ditolak dan dihentikan secara resmi.'
      );
    } else if (footerConfirm.kind === 'request_revision') {
      await runAction(
        'reviseRes',
        async () => {
          await lifecycleApi.verifyResolution(
            cid,
            'request_revision',
            footerReason.trim(),
            effective?.updatedAt
          );
        },
        'Permintaan revisi penyelesaian telah dikirim ke OPD.'
      );
    } else if (footerConfirm.kind === 'close_complaint') {
      await runAction(
        'closeComplaint',
        async () => {
          await lifecycleApi.verifyResolution(
            cid,
            'close',
            footerReason.trim() || 'Ditutup resmi oleh operator setelah verifikasi.',
            effective?.updatedAt
          );
        },
        'Pengaduan ditutup secara resmi.'
      );
    }
    setFooterConfirm(null);
    setFooterReason('');
  };

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Modal Tinjauan Pengaduan Terpadu"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex h-[94vh] w-full max-w-[1620px] flex-col overflow-hidden rounded-lg border border-neutral-200 bg-[var(--canvas)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-neutral-200 bg-white px-5 py-3.5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-[var(--primary)]">
                {effective?.officialNumber || cid.slice(0, 8)}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${stageMeta.badgeClass}`}
              >
                {stageMeta.label}
              </span>
              {orig && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                    orig.isPublic
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-amber-300 bg-amber-50 text-amber-900'
                  }`}
                >
                  {!orig.isPublic && <ShieldAlert className="h-3 w-3" aria-hidden="true" />}
                  {orig.isPublic ? 'Publik' : 'Rahasia / Privat'}
                </span>
              )}
              {effective?.agency && (
                <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-900">
                  <Truck className="h-3 w-3" aria-hidden="true" />
                  {effective.agency}
                </span>
              )}
              {effective?.assignedOperatorName && (
                <span className="rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-0.5 text-[11px] font-medium text-neutral-700">
                  PIC Operator: {effective.assignedOperatorName}
                </span>
              )}
            </div>

            <h2 className="mt-1 truncate text-sm font-bold text-neutral-900">
              {effective?.effectiveTitle || effective?.effectiveDescription || 'Memuat rincian pengaduan...'}
            </h2>
            {orig && (
              <p className="text-[11px] text-neutral-500">
                Masuk: {new Date(orig.submittedAt).toLocaleString('id-ID')} • Konteks Efektif v
                {effective?.contextVersion}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void invalidateAll()}
              disabled={isFetchingAny}
              className="inline-flex items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isFetchingAny ? 'animate-spin' : ''}`} />
              Segarkan
            </button>

            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label="Tutup modal tinjauan pengaduan"
              className="inline-flex items-center gap-1 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Tutup
            </button>
          </div>
        </header>

        {/* Scrollable Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 lg:p-5 space-y-4">
          {toast && (
            <div
              role="status"
              className={`flex items-center justify-between gap-2 rounded-md border px-3.5 py-2.5 text-xs font-semibold ${
                toast.kind === 'ok'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : 'border-rose-300 bg-rose-50 text-rose-900'
              }`}
            >
              <span>{toast.text}</span>
              <div className="flex items-center gap-2">
                {toast.kind === 'err' && (
                  <button
                    type="button"
                    onClick={() => {
                      setToast(null);
                      void invalidateAll();
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-rose-800 hover:bg-rose-100"
                  >
                    <RefreshCw className="h-3 w-3" /> Muat Ulang Data
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setToast(null)}
                  aria-label="Tutup notifikasi"
                  className="rounded p-0.5 hover:bg-black/5"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {isInitialLoading ? (
            <div className="space-y-4">
              <div className="grid gap-4 lg:grid-cols-3">
                <div className="h-48 animate-pulse-subtle rounded-md bg-neutral-200" />
                <div className="h-48 animate-pulse-subtle rounded-md bg-neutral-200" />
                <div className="h-48 animate-pulse-subtle rounded-md bg-neutral-200" />
              </div>
              <div className="h-28 animate-pulse-subtle rounded-md bg-neutral-200" />
              <div className="h-64 animate-pulse-subtle rounded-md bg-neutral-200" />
            </div>
          ) : effectiveQuery.error || !effective || !orig ? (
            <div className="rounded-md border border-rose-300 bg-rose-50 p-6 text-sm text-rose-900">
              <div className="font-bold">Tidak Dapat Membuka Detail Pengaduan</div>
              <p className="mt-1 text-xs">
                {effectiveQuery.error instanceof Error
                  ? effectiveQuery.error.message
                  : 'Pengaduan tidak ditemukan atau akses ditolak untuk cakupan wilayah Anda.'}
              </p>
              <button
                type="button"
                onClick={() => void effectiveQuery.refetch()}
                className="mt-3 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Coba Lagi
              </button>
            </div>
          ) : (
            <>
              {/* Top 3 Compact Panels (OPR-03) */}
              <div className="grid gap-4 lg:grid-cols-3">
                <ComplaintLocationPanel
                  district={effective.effectiveDistrict}
                  city={effective.effectiveCity}
                  latitude={effective.effectiveLatitude}
                  longitude={effective.effectiveLongitude}
                  locationCorrected={locationChanged}
                  originalLocationLabel={[orig.district, orig.city].filter(Boolean).join(', ')}
                />

                <ComplaintSummaryPanel
                  complaintId={cid}
                  title={effective.effectiveTitle}
                  description={effective.effectiveDescription}
                  category={effective.category}
                  suggestedCategory={currentPrediction?.predictedCategory}
                  evidence={effective.evidence}
                  isPublic={orig.isPublic}
                  upvoteCount={effective.upvoteCount}
                  corroborationCount={effective.corroborationCount}
                  urgencyLevel={urgencyLevel}
                  onOpenEvidenceTab={() => setActiveTab('evidence')}
                />

                <ReporterInformationPanel
                  reporter={effective.reporter}
                  isPublic={orig.isPublic}
                  complaintType={orig.complaintType}
                />
              </div>

              {/* Workflow Stepper & Authoritative SLA Section */}
              <div className="space-y-3">
                <ComplaintWorkflowStepper
                  workflowStage={workflowStage}
                  rfis={rfis}
                  assignments={assignments}
                  timeline={timeline}
                  rejectedReason={effective.rejectedReason}
                />
                <SLADetailStrip sla={sla} />
              </div>

              {/* Navigation Tabs (State Preserved) */}
              <div
                role="tablist"
                aria-label="Bagian rincian pengaduan"
                className="flex flex-wrap gap-1.5 border-b border-neutral-200 pb-2"
              >
                {tabs.map(({ key, label, Icon, badge }) => {
                  const isActive = activeTab === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveTab(key)}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] ${
                        isActive
                          ? 'bg-[var(--primary)] text-white'
                          : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{label}</span>
                      {typeof badge === 'number' && badge > 0 && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${
                            isActive ? 'bg-white/20 text-white' : 'bg-[var(--primary-subtle)] text-[var(--primary)]'
                          }`}
                        >
                          {badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Tab 1: Detail Laporan */}
              <div className={activeTab === 'detail' ? 'space-y-4' : 'hidden'}>
                {returnedAssignments.length > 0 && workflowStage === 'pending_disposition' && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-orange-300 bg-orange-50 p-3.5 text-xs text-orange-950">
                    <div>
                      <div className="font-bold">
                        Dikembalikan OPD ({returnedAssignments[0].agencyLabel})
                      </div>
                      <p className="mt-0.5">
                        Alasan: {returnedAssignments[0].returnReason || 'Tidak dicantumkan'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('classification')}
                      className="rounded-lg bg-orange-700 px-3 py-1.5 font-semibold text-white hover:bg-orange-800"
                    >
                      Tinjau &amp; Redistribusi →
                    </button>
                  </div>
                )}

                <div className="grid gap-4 lg:grid-cols-2">
                  {/* Immutable Original Submission */}
                  <section className="rounded-md border border-neutral-200 bg-white p-4">
                    <div className="flex items-center justify-between gap-2 border-b border-neutral-100 pb-2.5">
                      <h3 className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-900">
                        <Lock className="h-3.5 w-3.5 text-neutral-500" aria-hidden="true" />
                        Pengajuan Asli Warga (Immutable)
                      </h3>
                      <span className="rounded bg-neutral-100 px-2 py-0.5 font-mono text-[10.5px] text-neutral-600">
                        SHA: {orig.contentSha256.slice(0, 10)}…
                      </span>
                    </div>
                    <div className="mt-3 space-y-2 text-xs">
                      {orig.title && <div className="text-sm font-bold text-neutral-900">{orig.title}</div>}
                      <p className="whitespace-pre-wrap leading-relaxed text-neutral-800">
                        {orig.description}
                      </p>
                      <div className="rounded-lg bg-neutral-50 p-2.5 text-[11px] text-neutral-700">
                        <div>
                          <strong>Lokasi Asli:</strong> {orig.district || '-'}, {orig.city || '-'}
                        </div>
                        <div>
                          <strong>Koordinat Asli:</strong>{' '}
                          {orig.latitude != null
                            ? `${orig.latitude.toFixed(5)}, ${orig.longitude?.toFixed(5)}`
                            : 'Tidak disematkan'}
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* Current Effective Context */}
                  <section className="rounded-md border border-[var(--primary-border)] bg-[var(--surface)] p-4">
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-2.5">
                      <h3 className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--primary)]">
                        <FileText className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
                        Konteks Efektif Saat Ini (v{effective.contextVersion})
                      </h3>
                      <span className="rounded bg-[var(--primary-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--primary)]">
                        {effective.acceptedAmendments.length} Amandemen Diterima
                      </span>
                    </div>

                    <div className="mt-3 space-y-2.5 text-xs">
                      {effective.effectiveTitle && (
                        <div className="text-sm font-bold text-neutral-900">
                          {effective.effectiveTitle}
                        </div>
                      )}
                      <p className="whitespace-pre-wrap leading-relaxed text-neutral-800">
                        {effective.effectiveDescription}
                      </p>

                      {effective.acceptedAmendments.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--primary)]">
                            Informasi Tambahan Terverifikasi
                          </div>
                          {effective.acceptedAmendments.map((am) => (
                            <div
                              key={am.amendmentId}
                              className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2 text-[11.5px] text-emerald-950"
                            >
                              <strong>{am.fieldKey}:</strong>{' '}
                              {am.textValue ||
                                [am.proposedDistrict, am.proposedCity].filter(Boolean).join(', ') ||
                                'Lampiran terverifikasi'}
                            </div>
                          ))}
                        </div>
                      )}

                      {(effective.pendingProposals || []).length > 0 && (
                        <div className="space-y-1">
                          <div className="text-[11px] font-bold uppercase tracking-wide text-amber-800">
                            Usulan Menunggu Tinjauan RFI ({effective.pendingProposals!.length})
                          </div>
                          {effective.pendingProposals!.map((p) => (
                            <div
                              key={p.responseItemId}
                              className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11.5px] text-amber-950"
                            >
                              <strong>{p.fieldKey}:</strong>{' '}
                              {p.textValue ||
                                [p.proposedDistrict, p.proposedCity].filter(Boolean).join(', ') ||
                                'Lampiran menunggu tinjauan'}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>
                </div>

                {/* Context Version History */}
                {effective.versions && effective.versions.length > 0 && (
                  <section className="rounded-md border border-neutral-200 bg-white p-3.5">
                    <button
                      type="button"
                      onClick={() => setShowVersionHistory((p) => !p)}
                      className="flex w-full items-center justify-between text-xs font-bold text-neutral-800"
                    >
                      <span>Riwayat Versi Konteks ({effective.versions.length})</span>
                      {showVersionHistory ? (
                        <ChevronUp className="h-4 w-4 text-neutral-500" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-neutral-500" />
                      )}
                    </button>
                    {showVersionHistory && (
                      <div className="mt-2.5 space-y-2 border-t border-neutral-100 pt-2.5 text-xs">
                        {effective.versions.map((v) => (
                          <div
                            key={v.version}
                            className="rounded-lg border border-neutral-200 bg-neutral-50 p-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                              <span>
                                Versi v{v.version} — {v.sourceEvent}
                              </span>
                              <span className="text-[11px] text-neutral-500">
                                {new Date(v.createdAt).toLocaleString('id-ID')}
                              </span>
                            </div>
                            <p className="mt-1 line-clamp-2 text-[11.5px] text-neutral-700">
                              {v.effectiveDescription}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {/* OPD Resolution Review Panel (OPR-07) */}
                {!readOnlySupervisory && (
                  <ResolutionReviewPanel
                    complaintId={cid}
                    workflowStage={workflowStage}
                    assignments={assignments}
                    evidence={effective.evidence}
                    timeline={timeline}
                    assignedOpdStaffName={effective.assignedOpdStaffName}
                    submitting={busyKey === 'verifyResolution'}
                    onVerifyResolution={async (decision, resNote) => {
                      await runAction(
                        'verifyResolution',
                        async () => {
                          await lifecycleApi.verifyResolution(
                            cid,
                            decision,
                            resNote,
                            effective?.updatedAt
                          );
                        },
                        decision === 'approve'
                          ? 'Penyelesaian OPD disetujui.'
                          : decision === 'close'
                            ? 'Pengaduan ditutup secara resmi.'
                            : 'Permintaan revisi dikirim ke OPD.'
                      );
                    }}
                  />
                )}
                {isOperatorInteractive && <RelatedComplaints complaintId={cid} />}
              </div>

              {/* Tab 2: Bukti dan Lampiran */}
              <div className={activeTab === 'evidence' ? 'block' : 'hidden'}>
                <ComplaintEvidenceGallery complaintId={cid} evidence={effective.evidence} />
              </div>

              {/* Tab 3: Klasifikasi AI & Disposisi OPD (OPR-04) */}
              <div className={activeTab === 'classification' ? 'space-y-4' : 'hidden'}>
                <div className="grid gap-4 lg:grid-cols-2">
                  <AIRecommendationPanel
                    contextVersion={effective.contextVersion}
                    predictions={predictions}
                    jobs={jobs}
                    canReclassify={
                      isOperatorOrAdmin && workflowStage !== 'closed' && workflowStage !== 'rejected'
                    }
                    reclassifying={busyKey === 'reclassify'}
                    onTriggerReclassify={() =>
                      void runAction(
                        'reclassify',
                        async () => {
                          await lifecycleApi.triggerReclassification(
                            cid,
                            'manual_operator',
                            'Permintaan klasifikasi ulang dari modal tinjauan operator'
                          );
                        },
                        'Klasifikasi ulang AI dijadwalkan.'
                      )
                    }
                  />

                  <ClassificationForm
                    catalog={catalog}
                    currentCategory={effective.category}
                    currentAgency={effective.agency}
                    currentPrediction={currentPrediction}
                    history={classHistory}
                    canEdit={
                      isOperatorOrAdmin && workflowStage !== 'closed' && workflowStage !== 'rejected'
                    }
                    submitting={busyKey === 'classification'}
                    onSubmitDecision={async (payload) => {
                      await runAction(
                        'classification',
                        async () => {
                          await lifecycleApi.submitClassificationDecision(cid, {
                            ...payload,
                            expectedUpdatedAt: effective?.updatedAt,
                          });
                        },
                        'Keputusan klasifikasi resmi berhasil disimpan.'
                      );
                    }}
                  />
                </div>

                {isOperatorInteractive && (
                  <ImageEvidenceForDecision
                    key={`${cid}:${effective.contextVersion}`}
                    complaintId={cid}
                    complaintText={effective.effectiveDescription}
                    evidence={effective.evidence}
                  />
                )}

                {readOnlySupervisory ? (
                  <section className="rounded-md border border-neutral-200 bg-white p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-bold uppercase tracking-wide text-neutral-700">
                        Status Penugasan Operator &amp; Disposisi OPD (Baca Saja)
                      </h4>
                      <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-semibold text-neutral-700">
                        <Lock className="h-3 w-3" /> Supervisi Kasi
                      </span>
                    </div>
                    <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-3">
                      <div className="rounded-lg bg-neutral-50 p-2.5">
                        <dt className="text-[11px] text-neutral-500">Operator Penanggung Jawab</dt>
                        <dd className="mt-0.5 font-semibold text-neutral-900">
                          {effective.assignedOperatorName || 'Belum Ditugaskan'}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-neutral-50 p-2.5">
                        <dt className="text-[11px] text-neutral-500">OPD Tujuan</dt>
                        <dd className="mt-0.5 font-semibold text-neutral-900">
                          {effective.agency || 'Belum Didisposisikan'}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-neutral-50 p-2.5">
                        <dt className="text-[11px] text-neutral-500">Petugas OPD</dt>
                        <dd className="mt-0.5 font-semibold text-neutral-900">
                          {effective.assignedOpdStaffName || 'Menunggu Penetapan OPD'}
                        </dd>
                      </div>
                    </dl>
                    {assignments.length > 0 && (
                      <div className="mt-3 space-y-1.5 border-t border-neutral-100 pt-2.5">
                        <div className="text-[11px] font-semibold text-neutral-600">
                          Riwayat Disposisi OPD ({assignments.length})
                        </div>
                        {assignments.map((a) => (
                          <div
                            key={a.assignmentId}
                            className="flex items-center justify-between rounded-lg border border-neutral-200 px-3 py-1.5 text-xs"
                          >
                            <span className="font-medium text-neutral-900">{a.agencyLabel}</span>
                            <span className="text-[11px] text-neutral-600">
                              Status: <strong>{a.status}</strong> · {new Date(a.createdAt).toLocaleString('id-ID')}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                ) : (
                  <DispositionForm
                    workflowStage={workflowStage}
                    catalog={catalog}
                    assignments={assignments}
                    operators={operators}
                    currentAgency={effective.agency}
                    suggestedAgency={currentPrediction?.predictedAgency}
                    assignedOperatorSubject={effective.assignedOperatorSubject}
                    assignedOperatorName={effective.assignedOperatorName}
                    assignedOpdStaffName={effective.assignedOpdStaffName}
                    canTransferOperator={
                      !effective.assignedOperatorSubject ||
                      !currentOperatorSubject ||
                      effective.assignedOperatorSubject === currentOperatorSubject
                    }
                    submittingAssign={busyKey === 'assignOpd'}
                    submittingReassignOp={busyKey === 'reassignOp'}
                    noEligibleOfficerWarning={noEligibleOfficerWarning}
                    onAssignOpd={async (agency, note) => {
                      await runAction(
                        'assignOpd',
                        async () => {
                          const res = (await lifecycleApi.assignOpd(
                            cid,
                            agency,
                            note,
                            effective?.updatedAt
                          )) as {
                            noEligibleOpdOfficer?: boolean;
                          };
                          setNoEligibleOfficerWarning(Boolean(res?.noEligibleOpdOfficer));
                        },
                        `Pengaduan didisposisikan ke ${agency}.`
                      );
                    }}
                    onReassignOperator={async (operatorSubject, reason) => {
                      await runAction(
                        'reassignOp',
                        async () => {
                          await lifecycleApi.reassignOperator(cid, operatorSubject, reason);
                        },
                        'Penanggung jawab operator berhasil diperbarui.'
                      );
                    }}
                  />
                )}
              </div>

              {/* Tab 4: Chat dan RFI (OPR-05) */}
              <div className={activeTab === 'chat_rfi' ? 'space-y-4' : 'hidden'}>
                {readOnlySupervisory ? (
                  <section className="rounded-md border border-neutral-200 bg-white p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-bold uppercase tracking-wide text-neutral-700">
                        Ringkasan RFI &amp; Komunikasi Operasional (Baca Saja)
                      </h4>
                      <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-semibold text-neutral-700">
                        <Lock className="h-3 w-3" /> Supervisi Kasi
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-neutral-600">
                      Kasi memantau riwayat Permintaan Informasi (RFI) dan status komunikasi secara baca saja. Penerbitan atau balasan RFI dikelola oleh Operator / OPD.
                    </p>
                    {rfis.length === 0 ? (
                      <div className="mt-3 rounded-lg bg-neutral-50 p-3 text-xs text-neutral-500">
                        Belum ada RFI yang diterbitkan untuk pengaduan ini.
                      </div>
                    ) : (
                      <div className="mt-3 space-y-2">
                        {rfis.map((rfi) => (
                          <div key={rfi.rfiId} className="rounded-lg border border-neutral-200 p-3 text-xs">
                            <div className="flex items-center justify-between font-semibold text-neutral-900">
                              <span>RFI #{rfi.sequenceNumber} — {rfi.reason || 'Permintaan Klarifikasi'}</span>
                              <span className="rounded bg-neutral-100 px-2 py-0.5 text-[11px]">{rfi.status}</span>
                            </div>
                            <p className="mt-1 text-neutral-600">{rfi.citizenInstructions}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                ) : (
                  <>
                    <RFIPanel
                      complaintId={cid}
                      workflowStage={workflowStage}
                      rfis={rfis}
                      showCreateForm={showCreateRfi}
                      onToggleCreateForm={setShowCreateRfi}
                      busyKey={busyKey}
                      onCreateRfi={async (payload) => {
                        await runAction(
                          'createRfi',
                          async () => {
                            await lifecycleApi.createRfi(cid, payload);
                          },
                          'Permintaan Informasi (RFI) resmi dikirim ke pelapor.'
                        );
                      }}
                      onReviewRfi={async (rfiId, payload) => {
                        await runAction(
                          `reviewRfi-${rfiId}`,
                          async () => {
                            await lifecycleApi.reviewRfi(rfiId, payload);
                          },
                          'Tinjauan jawaban RFI tersimpan.'
                        );
                      }}
                      onCancelRfi={async (rfiId, reason) => {
                        await runAction(
                          `cancelRfi-${rfiId}`,
                          async () => {
                            await lifecycleApi.cancelRfi(rfiId, reason);
                          },
                          'Permintaan Informasi (RFI) dibatalkan.'
                        );
                      }}
                    />

                    <ComplaintConversationPanel
                      complaintId={cid}
                      actorScope={actorScope}
                      rfis={rfis}
                      onOpenCreateRfi={() => {
                        setShowCreateRfi(true);
                        document.getElementById('opr-rfi-section')?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      onQuickReviewRfi={async (rfi: RFIRecord, decision) => {
                        await runAction(
                          `reviewRfi-${rfi.rfiId}`,
                          async () => {
                            await lifecycleApi.reviewRfi(rfi.rfiId, {
                              decision,
                              reviewNote:
                                decision === 'accepted'
                                  ? 'Diterima melalui percakapan resmi'
                                  : decision === 'follow_up_required'
                                    ? 'Mohon klarifikasi lanjutan'
                                    : 'Ditolak karena belum memadai',
                              triggerReclassification: decision === 'accepted',
                            });
                          },
                          `Tinjauan RFI #${rfi.sequenceNumber} berhasil disimpan.`
                        );
                      }}
                      onLifecycleSignal={() => void invalidateAll()}
                    />
                  </>
                )}
              </div>

              {/* Tab 5: Riwayat Aktivitas */}
              <div className={activeTab === 'activity' ? 'block' : 'hidden'}>
                <ComplaintActivityTimeline timeline={timeline} loading={timelineQuery.isLoading} />
              </div>
            </>
          )}
        </div>

        {/* Persistent State-Aware Action Footer */}
        {effective && (
          <footer className="shrink-0 border-t border-neutral-200 bg-white px-5 py-3">
            {footerConfirm ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-neutral-900">
                    {footerConfirm.kind === 'approve_verify'
                      ? 'Konfirmasi Setujui Verifikasi:'
                      : footerConfirm.kind === 'reject'
                        ? 'Kategori & Alasan Penolakan *:'
                        : footerConfirm.kind === 'request_revision'
                          ? 'Alasan Revisi Penyelesaian OPD *:'
                          : 'Konfirmasi Penutupan Laporan Resmi:'}
                  </span>
                  {footerConfirm.kind === 'reject' && (
                    <select
                      aria-label="Kategori alasan penolakan"
                      value={rejectionCategory}
                      onChange={(e) => setRejectionCategory(e.target.value)}
                      className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800"
                    >
                      <option value="di_luar_kewenangan">Di Luar Kewenangan Pemda</option>
                      <option value="duplikat">Laporan Duplikat</option>
                      <option value="tidak_lengkap_atau_spam">Data Palsu / Spam</option>
                      <option value="lainnya">Alasan Resmi Lainnya</option>
                    </select>
                  )}
                  <input
                    type="text"
                    value={footerReason}
                    onChange={(e) => setFooterReason(e.target.value)}
                    placeholder={
                      footerConfirm.kind === 'reject' || footerConfirm.kind === 'request_revision'
                        ? 'Wajib tuliskan alasan resmi...'
                        : 'Catatan tambahan (opsional)...'
                    }
                    className="min-w-[240px] flex-1 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs focus:border-[var(--primary)] focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={Boolean(busyKey)}
                    onClick={() => void handleConfirmFooterAction()}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-55 ${
                      footerConfirm.kind === 'reject'
                        ? 'bg-rose-700 hover:bg-rose-800'
                        : 'bg-[var(--primary)] hover:bg-[var(--primary-hover)]'
                    }`}
                  >
                    {busyKey ? 'Memproses...' : 'Ya, Jalankan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFooterConfirm(null);
                      setFooterReason('');
                    }}
                    className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700"
                  >
                    Batal
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-neutral-600">
                  Tahap Saat Ini: <strong className="text-neutral-900">{stageMeta.label}</strong>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {readOnlySupervisory && (
                    <>
                      <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-3 py-1 text-xs font-semibold text-neutral-700">
                        <Lock className="h-3.5 w-3.5" /> Mode Supervisi Baca Saja (Kasi)
                      </span>
                      {onRequestSupervisoryReassign &&
                        workflowStage !== 'resolved' &&
                        workflowStage !== 'closed' &&
                        workflowStage !== 'rejected' && (
                          <button
                            type="button"
                            onClick={() => onRequestSupervisoryReassign(cid)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
                          >
                            <RefreshCw className="h-3.5 w-3.5" /> Alihkan Operator (Supervisi)
                          </button>
                        )}
                    </>
                  )}

                  {workflowStage === 'pending_verification' && isOperatorOrAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => setFooterConfirm({ kind: 'approve_verify' })}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Setujui Verifikasi
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('chat_rfi');
                          setShowCreateRfi(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                      >
                        <MessageSquarePlus className="h-3.5 w-3.5" /> Terbitkan RFI
                      </button>
                      <button
                        type="button"
                        onClick={() => setFooterConfirm({ kind: 'reject' })}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Tolak Laporan
                      </button>
                    </>
                  )}

                  {workflowStage === 'pending_disposition' && isOperatorOrAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => setActiveTab('classification')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
                      >
                        <Truck className="h-3.5 w-3.5" />
                        {returnedAssignments.length > 0 ? 'Redistribusi OPD' : 'Klasifikasi & Disposisi OPD'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('chat_rfi');
                          setShowCreateRfi(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                      >
                        <MessageSquarePlus className="h-3.5 w-3.5" /> Terbitkan RFI
                      </button>
                      <button
                        type="button"
                        onClick={() => setFooterConfirm({ kind: 'reject' })}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Tolak Laporan
                      </button>
                    </>
                  )}

                  {(workflowStage === 'pending_opd_acceptance' || workflowStage === 'in_progress') &&
                    isOperatorOrAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => setActiveTab('chat_rfi')}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
                        >
                          <MessageSquare className="h-3.5 w-3.5" /> Chat &amp; RFI
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('classification')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-50"
                        >
                          <Bot className="h-3.5 w-3.5" /> Tinjau Klasifikasi / PIC
                        </button>
                      </>
                    )}

                  {workflowStage === 'pending_resolution_review' && isOperatorOrAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void runAction(
                            'verifyResolution',
                            async () => {
                              await lifecycleApi.verifyResolution(
                                cid,
                                'approve',
                                'Penyelesaian OPD disetujui oleh operator.'
                              );
                            },
                            'Penyelesaian OPD disetujui.'
                          )
                        }
                        disabled={busyKey === 'verifyResolution'}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Setujui Penyelesaian
                      </button>
                      <button
                        type="button"
                        onClick={() => setFooterConfirm({ kind: 'request_revision' })}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" /> Minta Revisi OPD
                      </button>
                      <button
                        type="button"
                        onClick={() => setFooterConfirm({ kind: 'close_complaint' })}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-neutral-900"
                      >
                        <Lock className="h-3.5 w-3.5" /> Tutup Resmi
                      </button>
                    </>
                  )}

                  {workflowStage === 'resolved' && isOperatorOrAdmin && (
                    <button
                      type="button"
                      onClick={() => setFooterConfirm({ kind: 'close_complaint' })}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-neutral-900"
                    >
                      <Lock className="h-3.5 w-3.5" /> Tutup Laporan Resmi
                    </button>
                  )}

                  {(workflowStage === 'closed' || workflowStage === 'rejected') && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-3 py-1 text-xs font-semibold text-neutral-600">
                      <Lock className="h-3.5 w-3.5" /> Mode Baca Saja ({stageMeta.label})
                    </span>
                  )}
                </div>
              </div>
            )}
          </footer>
        )}
      </div>
    </div>
  );
}
