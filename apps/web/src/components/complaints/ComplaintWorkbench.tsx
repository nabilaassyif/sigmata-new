import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  Clock,
  FileText,
  History,
  Lock,
  MessageSquarePlus,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Undo2,
  UserCheck,
} from 'lucide-react';
import {
  lifecycleApi,
  WORKFLOW_STAGE_META,
  type AssignmentRecord,
  type AvailableOperatorItem,
  type ClassificationDecisionRecord,
  type EffectiveContextResponse,
  type InferenceJobRecord,
  type PredictionRecord,
  type RFIFieldKey,
  type RFIRecord,
  type RoutingCatalog,
  type SLASummary,
  type StaffActorScope,
  type TimelineAuditEvent,
} from '../../api/lifecycle';
import { ComplaintConversationPanel } from '../messaging/ComplaintConversationPanel';
import { RelatedComplaints } from './RelatedComplaints';
import { ImageEvidenceForDecision } from './ImageEvidenceForDecision';

interface Props {
  complaintId: string;
  actorScope: StaffActorScope;
  onBack: () => void;
}

const RFI_FIELD_OPTIONS: Array<{ key: RFIFieldKey; label: string }> = [
  { key: 'narrative_clarification', label: 'Klarifikasi Narasi Kejadian' },
  { key: 'incident_location', label: 'Koreksi Lokasi Kejadian (Kecamatan/Kota/GPS)' },
  { key: 'incident_details', label: 'Detail Kejadian Tambahan' },
  { key: 'additional_photo', label: 'Foto Bukti Tambahan' },
  { key: 'missing_document', label: 'Dokumen Pendukung yang Kurang' },
  { key: 'other', label: 'Informasi Lainnya' },
];

export function ComplaintWorkbench({ complaintId, actorScope, onBack }: Props) {
  const [effective, setEffective] = useState<EffectiveContextResponse | null>(null);
  const [sla, setSla] = useState<SLASummary | null>(null);
  const [rfis, setRfis] = useState<RFIRecord[]>([]);
  const [predictions, setPredictions] = useState<PredictionRecord[]>([]);
  const [jobs, setJobs] = useState<InferenceJobRecord[]>([]);
  const [classHistory, setClassHistory] = useState<ClassificationDecisionRecord[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [timeline, setTimeline] = useState<TimelineAuditEvent[]>([]);
  const [catalog, setCatalog] = useState<RoutingCatalog>({ categories: [], agencies: [] });
  const [operators, setOperators] = useState<AvailableOperatorItem[]>([]);
  const [assignedOperatorName, setAssignedOperatorName] = useState<string>('');
  const [targetOperatorSubject, setTargetOperatorSubject] = useState<string>('');
  const [operatorAssignReason, setOperatorAssignReason] = useState<string>('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busyAction, setBusyAction] = useState('');

  // Create RFI Form
  const [showCreateRfi, setShowCreateRfi] = useState(false);
  const [rfiReason, setRfiReason] = useState('');
  const [rfiInstructions, setRfiInstructions] = useState('');
  const [selectedRfiFields, setSelectedRfiFields] = useState<Record<RFIFieldKey, boolean>>({
    narrative_clarification: false,
    incident_location: true,
    incident_details: false,
    additional_photo: false,
    missing_document: false,
    other: false,
  });

  // Review RFI Form
  const [reviewRfiNote, setReviewRfiNote] = useState('');
  const [triggerReclassAfterRfi, setTriggerReclassAfterRfi] = useState(true);
  const [itemDecisionOverrides, setItemDecisionOverrides] = useState<Record<string, 'accepted' | 'rejected'>>({});

  // Classification Decision Form
  const [decCategory, setDecCategory] = useState('');
  const [decAgency, setDecAgency] = useState('');
  const [decType, setDecType] = useState<'confirm_ai' | 'override_ai' | 'manual_classification'>('confirm_ai');
  const [overrideReason, setOverrideReason] = useState('');

  // Workflow / OPD Actions
  const [verifyReason, setVerifyReason] = useState('');
  const [assignAgency, setAssignAgency] = useState('');
  const [assignNote, setAssignNote] = useState('');
  const [returnReason, setReturnReason] = useState('');
  const [resolutionNote, setResolutionNote] = useState('');
  const [resolutionEvidenceIds, setResolutionEvidenceIds] = useState<string[]>([]);
  const [verifyResNote, setVerifyResNote] = useState('');

  const isOperatorOrAdmin = actorScope.roles.includes('operator') || actorScope.roles.includes('admin');
  const isOpdStaff = actorScope.roles.includes('opdStaff');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [effRes, slaRes, rfiRes, predRes, histRes, assignRes, tlRes, catRes, opsRes, qRes] = await Promise.all([
        lifecycleApi.getEffectiveContext(complaintId),
        lifecycleApi.getComplaintSLA(complaintId),
        lifecycleApi.getRfis(complaintId),
        lifecycleApi.getPredictions(complaintId),
        lifecycleApi.getClassificationHistory(complaintId),
        lifecycleApi.getAssignments(complaintId),
        lifecycleApi.getTimeline(complaintId),
        lifecycleApi.getRoutingCatalog(),
        isOperatorOrAdmin ? lifecycleApi.listAvailableOperators().catch(() => [] as AvailableOperatorItem[]) : Promise.resolve([] as AvailableOperatorItem[]),
        isOperatorOrAdmin ? lifecycleApi.getInternalQueue('all', false).catch(() => null) : Promise.resolve(null),
      ]);
      setEffective(effRes);
      setSla(slaRes);
      setRfis(rfiRes);
      setPredictions(predRes.predictions || []);
      setJobs(predRes.jobs || []);
      setClassHistory(histRes);
      setAssignments(assignRes);
      setTimeline(tlRes);
      setCatalog(catRes);
      setOperators(opsRes);
      const matchedTicket = qRes?.complaints?.find((c) => c.complaintId === complaintId);
      setAssignedOperatorName(matchedTicket?.assignedOperatorName || '');
      if (matchedTicket?.assignedOperatorSubject) {
        setTargetOperatorSubject(matchedTicket.assignedOperatorSubject);
      } else if (opsRes.length > 0) {
        setTargetOperatorSubject((prev) => prev || opsRes[0].subject);
      }

      const latestPred = (predRes.predictions || []).find((p) => !p.isStale) || (predRes.predictions || [])[0];
      if (!decCategory) {
        setDecCategory(latestPred?.predictedCategory || catRes.categories[0] || '');
      }
      if (!decAgency) {
        setDecAgency(latestPred?.predictedAgency || catRes.agencies[0] || '');
      }
      if (!assignAgency) {
        setAssignAgency(latestPred?.predictedAgency || catRes.agencies[0] || '');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat meja kerja pengaduan');
    } finally {
      setLoading(false);
    }
  }, [complaintId, assignAgency, decAgency, decCategory, isOperatorOrAdmin]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Auto-poll when an inference job is queued/running
  useEffect(() => {
    const hasRunningJob = jobs.some((j) => j.status === 'queued' || j.status === 'running' || j.status === 'retrying');
    if (!hasRunningJob) return;
    const timer = setInterval(() => {
      void loadAll();
    }, 3000);
    return () => clearInterval(timer);
  }, [jobs, loadAll]);

  const runAction = async (key: string, fn: () => Promise<unknown>, okMessage: string) => {
    setBusyAction(key);
    setToast(null);
    try {
      await fn();
      setToast({ kind: 'ok', text: okMessage });
      await loadAll();
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Operasi gagal dijalankan' });
    } finally {
      setBusyAction('');
    }
  };

  if (loading && !effective) {
    return <div className="mt-8 rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm">Memuat meja kerja pengaduan...</div>;
  }

  if (error || !effective) {
    return (
      <div className="mt-8 space-y-4">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:underline">
          <ArrowLeft className="h-4 w-4" /> Kembali ke Antrean
        </button>
        <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">{error || 'Pengaduan tidak ditemukan atau akses ditolak.'}</div>
      </div>
    );
  }

  const orig = effective.original;
  const stageMeta = WORKFLOW_STAGE_META[effective.workflowStage] || WORKFLOW_STAGE_META.pending_verification;
  const currentPrediction = predictions.find((p) => !p.isStale && p.contextVersion === effective.contextVersion);
  const activeJob = jobs[0];
  const latestAssignment = assignments[0];
  const pendingProposals = effective.pendingProposals || [];
  const locationChanged =
    orig.district !== effective.effectiveDistrict ||
    orig.city !== effective.effectiveCity ||
    orig.latitude !== effective.effectiveLatitude ||
    orig.longitude !== effective.effectiveLongitude;

  return (
    <div className="mt-6 space-y-6 pb-16">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold hover:bg-neutral-50"
          >
            <ArrowLeft className="h-4 w-4" /> Antrean
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-teal-800">{effective.officialNumber}</span>
              <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${stageMeta.badgeClass}`}>
                {stageMeta.label}
              </span>
              <span className="rounded-full border border-neutral-300 bg-neutral-100 px-2.5 py-0.5 text-xs font-semibold">
                Konteks Efektif v{effective.contextVersion}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-neutral-600">
              ID: {effective.complaintId} • Dikirim: {new Date(orig.submittedAt).toLocaleString('id-ID')}
              {orig.reconstructedFromLegacy && ' • Arsip Legacy'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold hover:bg-neutral-100"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Muat Ulang
        </button>
      </div>

      {toast && (
        <div
          role="status"
          className={`rounded-xl border p-3.5 text-sm font-medium ${
            toast.kind === 'ok' ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* 1. Original vs Effective Side-by-Side Comparison + Evidence */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2 border-b border-neutral-100 pb-3">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-neutral-900">
              <Lock className="h-4 w-4 text-neutral-600" /> Pengajuan Asli Warga (Immutable)
            </h2>
            <span className="rounded bg-neutral-100 px-2 py-0.5 font-mono text-[11px] text-neutral-700">
              SHA: {orig.contentSha256.slice(0, 10)}…
            </span>
          </div>
          <div className="mt-3 space-y-2 text-sm">
            {orig.title && <p className="font-bold text-neutral-900">{orig.title}</p>}
            <p className="whitespace-pre-wrap text-neutral-800">{orig.description}</p>
            <div className="rounded-lg bg-neutral-50 p-2.5 text-xs text-neutral-700">
              <div><strong>Lokasi Asli:</strong> {orig.district || '-'}, {orig.city || '-'}</div>
              <div>
                <strong>Koordinat Asli:</strong>{' '}
                {orig.latitude != null ? `${orig.latitude}, ${orig.longitude}` : 'Tidak disematkan'}
              </div>
              <div><strong>Tipe:</strong> {orig.complaintType} • <strong>Publik:</strong> {orig.isPublic ? 'Ya' : 'Privat/Whistleblower'}</div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-teal-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2 border-b border-teal-100 pb-3">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-teal-900">
              <FileText className="h-4 w-4 text-teal-700" /> Konteks Efektif Saat Ini (v{effective.contextVersion})
            </h2>
            <span className="rounded bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-800">
              {effective.acceptedAmendments.length} Amandemen Diterima
            </span>
          </div>

          <div className="mt-3 space-y-2 text-sm">
            {effective.effectiveTitle && <p className="font-bold text-neutral-900">{effective.effectiveTitle}</p>}
            <p className="whitespace-pre-wrap text-neutral-800">{effective.effectiveDescription}</p>
            <div className={`rounded-lg p-2.5 text-xs ${locationChanged ? 'border border-amber-300 bg-amber-50 text-amber-950' : 'bg-neutral-50 text-neutral-700'}`}>
              <div>
                <strong>Lokasi Efektif:</strong> {effective.effectiveDistrict || '-'}, {effective.effectiveCity || '-'}{' '}
                {locationChanged && <span className="font-bold text-amber-800">(Diperbarui dari Asli)</span>}
              </div>
              <div>
                <strong>Koordinat Efektif:</strong>{' '}
                {effective.effectiveLatitude != null
                  ? `${effective.effectiveLatitude}, ${effective.effectiveLongitude}`
                  : 'Tidak disematkan'}
              </div>
            </div>

            {effective.acceptedAmendments.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <p className="text-xs font-bold uppercase tracking-wide text-teal-800">Tambahan Terverifikasi (Diterima)</p>
                {effective.acceptedAmendments.map((am) => (
                  <div key={am.amendmentId} className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2 text-xs text-emerald-950">
                    <strong>{am.fieldKey}:</strong>{' '}
                    {am.textValue || [am.proposedDistrict, am.proposedCity].filter(Boolean).join(', ') || 'Bukti terlampir'}
                    {am.isActiveForField && <span className="ml-2 font-semibold text-emerald-800">• Aktif</span>}
                  </div>
                ))}
              </div>
            )}

            {pendingProposals.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <p className="text-xs font-bold uppercase tracking-wide text-amber-800">
                  Usulan Belum Ditinjau ({pendingProposals.length} — belum mengubah konteks efektif)
                </p>
                {pendingProposals.map((p) => (
                  <div key={p.responseItemId} className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-950">
                    <strong>{p.fieldKey}:</strong>{' '}
                    {p.textValue || [p.proposedDistrict, p.proposedCity].filter(Boolean).join(', ') || 'Bukti menunggu tinjauan'}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Evidence Viewer */}
      <section className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-bold text-neutral-900">Bukti &amp; Lampiran Terproteksi ({effective.evidence.length})</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3 md:grid-cols-4">
          {effective.evidence.map((ev) => (
            <a
              key={ev.evidenceId}
              href={lifecycleApi.evidenceUrl(complaintId, ev.evidenceId)}
              target="_blank"
              rel="noreferrer"
              className="group block overflow-hidden rounded-lg border border-neutral-200 p-2 hover:border-teal-600"
            >
              {ev.mimeType.startsWith('image/') ? (
                <img
                  src={lifecycleApi.evidenceUrl(complaintId, ev.evidenceId)}
                  alt={ev.fileName}
                  className="h-28 w-full rounded object-cover"
                />
              ) : (
                <div className="flex h-28 items-center justify-center rounded bg-neutral-100 text-xs font-semibold text-neutral-700">
                  {ev.mimeType}
                </div>
              )}
              <div className="mt-1.5 text-xs">
                <div className="truncate font-semibold text-neutral-900">{ev.fileName || ev.sourceType}</div>
                <div className="text-[11px] text-neutral-600">
                  {ev.isOriginal ? 'Bukti Asli (Terkunci)' : ev.sourceType === 'resolution_evidence' ? 'Bukti Penyelesaian' : ev.isAccepted ? 'RFI (Diterima)' : 'RFI (Belum/Ditolak)'}
                </div>
              </div>
            </a>
          ))}
        </div>
      </section>

      {actorScope.roles.includes('operator') && <RelatedComplaints complaintId={complaintId} />}

      {/* Complaint-Scoped Real-Time Messaging & Interactive RFI Timeline */}
      <ComplaintConversationPanel
        complaintId={complaintId}
        actorScope={actorScope}
        rfis={rfis}
        onOpenCreateRfi={() => {
          setShowCreateRfi(true);
          document.getElementById('workbench-rfi-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
        onQuickReviewRfi={async (rfi, decision) => {
          await runAction(
            `quickRfi-${rfi.rfiId}`,
            () =>
              lifecycleApi.reviewRfi(rfi.rfiId, {
                decision,
                reviewNote:
                  decision === 'accepted'
                    ? 'Diterima melalui panel percakapan'
                    : decision === 'follow_up_required'
                      ? 'Mohon klarifikasi lanjutan pada jawaban RFI'
                      : 'Ditolak melalui panel percakapan',
                triggerReclassification: decision === 'accepted',
              }),
            `Tinjauan RFI #${rfi.sequenceNumber} berhasil disimpan.`
          );
        }}
        onLifecycleSignal={() => void loadAll()}
      />

      {/* 2. AI Recommendation & Reclassification + Human Classification Decision */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-3">
            <div>
              <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-neutral-900">
                <Bot className="h-4 w-4 text-indigo-700" /> Saran dan Bukti untuk Keputusan
              </h2>
              <p className="text-[11px] text-neutral-600">
                AI tidak pernah mengubah kategori resmi atau disposisi OPD secara otomatis.
              </p>
            </div>
            <button
              type="button"
              disabled={busyAction === 'reclassify'}
              onClick={() =>
                void runAction(
                  'reclassify',
                  async () => {
                    await lifecycleApi.triggerReclassification(
                      complaintId,
                      isOpdStaff && !isOperatorOrAdmin ? 'manual_opd' : 'manual_operator',
                      'Permintaan klasifikasi ulang dari meja kerja'
                    );
                  },
                  'Klasifikasi ulang AI telah dijadwalkan.'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-60"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {busyAction === 'reclassify' ? 'Menjadwalkan...' : 'Klasifikasi Ulang (Reclassify)'}
            </button>
          </div>

          {activeJob && (
            <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span><strong>Status Pekerjaan Terakhir:</strong> {activeJob.status.toUpperCase()}</span>
                <span>Konteks v{activeJob.contextVersion} • Pemicu: {activeJob.triggerType}</span>
              </div>
              {activeJob.lastError && <p className="mt-1 text-red-700">Error: {activeJob.lastError}</p>}
            </div>
          )}

          {currentPrediction ? (
            <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-indigo-950">Prediksi Terkini (Konteks v{currentPrediction.contextVersion})</span>
                <span className="rounded bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-900">Terkini</span>
              </div>
              <div><strong>Saran Kategori:</strong> {currentPrediction.predictedCategory || '-'}</div>
              <div><strong>Saran OPD:</strong> {currentPrediction.predictedAgency || '-'}</div>
              <div>
                <strong>Skor model:</strong> {currentPrediction.confidence != null ? `${(currentPrediction.confidence * 100).toFixed(1)}%` : '-'}{' '}
                • <strong>Model:</strong> {currentPrediction.modelVersion} ({currentPrediction.engine})
              </div>
              {currentPrediction.engine === 'grace' && currentPrediction.categoryConfidence != null && currentPrediction.agencyConfidence != null && (
                <div>
                  Kategori: {(currentPrediction.categoryConfidence * 100).toFixed(1)}% · OPD: {(currentPrediction.agencyConfidence * 100).toFixed(1)}%
                  <p>Skor gabungan adalah nilai terendah dari keduanya; skor model belum tentu probabilitas ketepatan yang terkalibrasi.</p>
                </div>
              )}
              {currentPrediction.resolutionRiskLabel && (
                <div className="mt-1 rounded border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-950">
                  <strong>Estimasi Risiko Penyelesaian (&gt;7 Hari):</strong> {currentPrediction.resolutionRiskLabel}{' '}
                  ({currentPrediction.resolutionRiskGt7d != null ? `${(currentPrediction.resolutionRiskGt7d * 100).toFixed(1)}%` : '-'})
                  — <em>Terpisah dari tenggat SLA hukum daerah.</em>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
              Belum ada prediksi AI terkini untuk Konteks Efektif v{effective.contextVersion}. Anda dapat memicu klasifikasi ulang atau menetapkan klasifikasi manual.
            </div>
          )}

          {actorScope.roles.includes('operator') && <ImageEvidenceForDecision key={`${complaintId}:${effective.contextVersion}`} complaintId={complaintId} complaintText={effective.effectiveDescription} evidence={effective.evidence} />}

          {predictions.length > 0 && (
            <div>
              <h3 className="text-xs font-bold text-neutral-700">Riwayat Prediksi Model ({predictions.length})</h3>
              <div className="mt-2 max-h-44 space-y-1.5 overflow-y-auto">
                {predictions.map((p) => (
                  <div key={p.predictionId} className="flex items-center justify-between gap-2 rounded border border-neutral-200 p-2 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-semibold">
                        v{p.contextVersion}: {p.predictedCategory || '-'} → {p.predictedAgency || '-'}
                      </div>
                      <div className="text-[11px] text-neutral-600">
                        {p.modelVersion} • {p.triggerType} • {new Date(p.createdAt).toLocaleString('id-ID')}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        p.isStale ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900'
                      }`}
                    >
                      {p.isStale ? 'Usang (Stale)' : 'Terkini'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Human Classification Form & Audit History */}
        <div className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm space-y-4">
          <h2 className="inline-flex items-center gap-1.5 border-b border-neutral-100 pb-3 text-sm font-bold text-neutral-900">
            <UserCheck className="h-4 w-4 text-teal-700" /> Keputusan Klasifikasi Resmi (Human Authority)
          </h2>

          {isOperatorOrAdmin ? (
            <form
              className="space-y-3"
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                void runAction(
                  'classify',
                  async () => {
                    await lifecycleApi.submitClassificationDecision(complaintId, {
                      decisionType: decType,
                      category: decCategory,
                      agency: decAgency || undefined,
                      predictionId: currentPrediction?.predictionId || null,
                      overrideReason: decType === 'override_ai' ? overrideReason : undefined,
                    });
                  },
                  'Keputusan klasifikasi resmi berhasil disimpan ke audit trail.'
                );
              }}
            >
              <div className="grid gap-2 sm:grid-cols-3">
                {(['confirm_ai', 'override_ai', 'manual_classification'] as const).map((t) => (
                  <label key={t} className={`cursor-pointer rounded-lg border p-2 text-xs font-semibold ${decType === t ? 'border-teal-700 bg-teal-50 text-teal-900' : 'border-neutral-300'}`}>
                    <input
                      type="radio"
                      name="decType"
                      value={t}
                      checked={decType === t}
                      onChange={() => setDecType(t)}
                      className="mr-1.5"
                    />
                    {t === 'confirm_ai' ? 'Konfirmasi AI' : t === 'override_ai' ? 'Override AI' : 'Klasifikasi Manual'}
                  </label>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-neutral-700">Kategori Resmi *</label>
                  <select
                    value={decCategory}
                    onChange={(e) => setDecCategory(e.target.value)}
                    required
                    className="mt-1 w-full rounded-lg border border-neutral-300 px-2.5 py-2 text-xs"
                  >
                    <option value="">Pilih kategori...</option>
                    {catalog.categories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-neutral-700">Rencana OPD Tujuan</label>
                  <select
                    value={decAgency}
                    onChange={(e) => setDecAgency(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-neutral-300 px-2.5 py-2 text-xs"
                  >
                    <option value="">Belum dipilih</option>
                    {catalog.agencies.map((a) => (
                      <option key={a} value={a}>{a}</option>
                    ))}
                  </select>
                </div>
              </div>

              {decType === 'override_ai' && (
                <div>
                  <label className="text-xs font-semibold text-neutral-700">Alasan Override AI *</label>
                  <textarea
                    rows={2}
                    required
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Wajib jelaskan alasan mengesampingkan rekomendasi AI..."
                    className="mt-1 w-full rounded-lg border border-neutral-300 p-2 text-xs"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={busyAction === 'classify'}
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {busyAction === 'classify' ? 'Menyimpan...' : 'Tetapkan Klasifikasi Resmi'}
              </button>
            </form>
          ) : (
            <p className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-700">
              Sesuai tata kelola Kota Tangerang, penetapan kategori resmi &amp; override AI berada pada kewenangan Operator Pusat. OPD dapat memicu klasifikasi ulang atau mengembalikan disposisi.
            </p>
          )}

          {classHistory.length > 0 && (
            <div>
              <h3 className="text-xs font-bold text-neutral-700">Riwayat Keputusan Klasifikasi</h3>
              <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto">
                {classHistory.map((ch) => (
                  <div key={ch.decisionId} className="rounded border border-neutral-200 p-2 text-xs">
                    <div className="flex justify-between font-semibold">
                      <span>{ch.officialCategory} ({ch.decisionType})</span>
                      <span className="text-neutral-500">v{ch.contextVersion}</span>
                    </div>
                    {ch.overrideReason && <div className="text-amber-900">Alasan: {ch.overrideReason}</div>}
                    <div className="text-[11px] text-neutral-500">Oleh: {ch.decidedByRole} • {new Date(ch.decidedAt).toLocaleString('id-ID')}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 3. RFI Management & Response Review */}
      <section id="workbench-rfi-section" className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-3">
          <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-neutral-900">
            <MessageSquarePlus className="h-4 w-4 text-amber-700" /> Permintaan Informasi (RFI) ({rfis.length})
          </h2>
          <button
            type="button"
            onClick={() => setShowCreateRfi((prev) => !prev)}
            className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
          >
            {showCreateRfi ? 'Tutup Form RFI' : '+ Buat RFI Baru'}
          </button>
        </div>

        {showCreateRfi && (
          <form
            className="rounded-lg border border-amber-300 bg-amber-50/60 p-4 space-y-3"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              const items = RFI_FIELD_OPTIONS.filter((opt) => selectedRfiFields[opt.key]).map((opt) => ({
                fieldKey: opt.key,
                label: opt.label,
                required: true,
              }));
              if (items.length === 0) {
                setToast({ kind: 'err', text: 'Pilih minimal 1 kolom informasi yang diminta.' });
                return;
              }
              void runAction(
                'createRfi',
                async () => {
                  await lifecycleApi.createRfi(complaintId, {
                    reason: rfiReason,
                    citizenInstructions: rfiInstructions,
                    items,
                  });
                  setShowCreateRfi(false);
                  setRfiReason('');
                  setRfiInstructions('');
                },
                'RFI resmi berhasil dikirim ke pelapor.'
              );
            }}
          >
            <div>
              <label className="text-xs font-semibold text-neutral-800">Pilih Kolom yang Diminta dari Warga *</label>
              <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                {RFI_FIELD_OPTIONS.map((opt) => (
                  <label key={opt.key} className="flex items-center gap-2 rounded border border-amber-200 bg-white px-2.5 py-1.5 text-xs">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedRfiFields[opt.key])}
                      onChange={(e) => setSelectedRfiFields((prev) => ({ ...prev, [opt.key]: e.target.checked }))}
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-neutral-800">Alasan Permintaan Informasi *</label>
                <input
                  type="text"
                  required
                  value={rfiReason}
                  onChange={(e) => setRfiReason(e.target.value)}
                  placeholder="Contoh: Lokasi kejadian masih belum spesifik"
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-neutral-800">Instruksi untuk Pelapor</label>
                <input
                  type="text"
                  value={rfiInstructions}
                  onChange={(e) => setRfiInstructions(e.target.value)}
                  placeholder="Contoh: Mohon sematkan kecamatan & koordinat patokan terdekat"
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busyAction === 'createRfi'}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800"
            >
              <Send className="h-3.5 w-3.5" /> Kirim RFI ke Warga
            </button>
          </form>
        )}

        {rfis.length === 0 ? (
          <p className="text-xs text-neutral-600">Belum ada RFI yang diterbitkan untuk pengaduan ini.</p>
        ) : (
          <div className="space-y-3">
            {rfis.map((rfi) => {
              const latestResp = rfi.responses?.[0];
              const canReview = rfi.status === 'responded' || rfi.status === 'under_review';
              const canCancel = rfi.status === 'open' || rfi.status === 'follow_up_required';
              return (
                <div key={rfi.rfiId} className="rounded-lg border border-neutral-200 p-4 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-neutral-900">RFI #{rfi.sequenceNumber}</span> •{' '}
                      <span className="font-semibold text-teal-800">{rfi.status}</span>
                      {rfi.dueAt && <span className="ml-2 text-neutral-600">Tenggat: {new Date(rfi.dueAt).toLocaleString('id-ID')}</span>}
                    </div>
                    {canCancel && (
                      <button
                        type="button"
                        onClick={() =>
                          void runAction(
                            `cancel-${rfi.rfiId}`,
                            () => lifecycleApi.cancelRfi(rfi.rfiId, 'Dibatalkan oleh petugas'),
                            'RFI dibatalkan.'
                          )
                        }
                        className="rounded border border-red-300 px-2.5 py-1 font-semibold text-red-700 hover:bg-red-50"
                      >
                        Batalkan RFI
                      </button>
                    )}
                  </div>
                  <p className="text-neutral-700"><strong>Alasan:</strong> {rfi.reason}</p>

                  {latestResp && (
                    <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-3 space-y-2">
                      <div className="font-bold text-sky-950">
                        Respons Warga (Percobaan #{latestResp.attemptNumber}) • {new Date(latestResp.submittedAt).toLocaleString('id-ID')}
                      </div>
                      {latestResp.summaryNote && <p>Catatan Warga: {latestResp.summaryNote}</p>}
                      <div className="space-y-1.5">
                        {latestResp.items.map((it) => (
                          <div key={it.responseItemId} className="flex flex-wrap items-center justify-between gap-2 rounded bg-white p-2 border border-sky-100">
                            <div>
                              <strong>{it.fieldKey}:</strong>{' '}
                              {it.textValue || [it.proposedDistrict, it.proposedCity].filter(Boolean).join(', ') || ''}
                              {it.proposedLatitude != null && ` (${it.proposedLatitude}, ${it.proposedLongitude})`}
                              {it.evidenceId && (
                                <a
                                  href={lifecycleApi.evidenceUrl(complaintId, it.evidenceId)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="ml-2 font-semibold text-teal-700 underline"
                                >
                                  Lihat Lampiran
                                </a>
                              )}
                            </div>
                            {canReview && (
                              <select
                                value={itemDecisionOverrides[it.responseItemId] || 'accepted'}
                                onChange={(e) =>
                                  setItemDecisionOverrides((prev) => ({
                                    ...prev,
                                    [it.responseItemId]: e.target.value as 'accepted' | 'rejected',
                                  }))
                                }
                                className="rounded border border-neutral-300 px-2 py-1 text-xs"
                              >
                                <option value="accepted">Terima Item</option>
                                <option value="rejected">Tolak Item</option>
                              </select>
                            )}
                          </div>
                        ))}
                      </div>

                      {canReview && (
                        <div className="space-y-2 border-t border-sky-200 pt-2">
                          <input
                            type="text"
                            value={reviewRfiNote}
                            onChange={(e) => setReviewRfiNote(e.target.value)}
                            placeholder="Catatan tinjauan (wajib jika menolak/tindak lanjut)..."
                            className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                          <label className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={triggerReclassAfterRfi}
                              onChange={(e) => setTriggerReclassAfterRfi(e.target.checked)}
                            />
                            Picu klasifikasi ulang AI otomatis jika ada item diterima
                          </label>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                void runAction(
                                  'reviewRfi',
                                  () =>
                                    lifecycleApi.reviewRfi(rfi.rfiId, {
                                      decision: 'accepted',
                                      reviewNote: reviewRfiNote || 'Diterima petugas',
                                      triggerReclassification: triggerReclassAfterRfi,
                                      itemDecisions: latestResp.items.map((it) => ({
                                        responseItemId: it.responseItemId,
                                        decision: itemDecisionOverrides[it.responseItemId] || 'accepted',
                                      })),
                                    }),
                                  'Respons RFI ditinjau & konteks efektif diperbarui.'
                                )
                              }
                              className="rounded bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800"
                            >
                              Terima ke Konteks Efektif
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void runAction(
                                  'reviewRfiReject',
                                  () =>
                                    lifecycleApi.reviewRfi(rfi.rfiId, {
                                      decision: 'rejected',
                                      reviewNote: reviewRfiNote || 'Informasi belum memadai',
                                    }),
                                  'Respons RFI ditolak tanpa mengubah konteks efektif.'
                                )
                              }
                              className="rounded border border-red-300 bg-white px-3 py-1.5 font-semibold text-red-700 hover:bg-red-50"
                            >
                              Tolak Respons
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void runAction(
                                  'reviewRfiFollowUp',
                                  () =>
                                    lifecycleApi.reviewRfi(rfi.rfiId, {
                                      decision: 'follow_up_required',
                                      reviewNote: reviewRfiNote || 'Perlu klarifikasi lanjutan',
                                    }),
                                  'Status diubah menjadi perlu tindak lanjut.'
                                )
                              }
                              className="rounded border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-800 hover:bg-amber-50"
                            >
                              Minta Tindak Lanjut
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Role-Scoped Workflow & OPD Disposition / Return / Resolution */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-neutral-900 border-b border-neutral-100 pb-3">
            Kendali Alur Kerja &amp; Disposisi OPD
          </h2>

          {/* Operator Verification / Rejection */}
          {isOperatorOrAdmin && effective.workflowStage === 'pending_verification' && (
            <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 space-y-2 text-xs">
              <div className="font-bold">Tahap Verifikasi Pengaduan</div>
              <input
                type="text"
                value={verifyReason}
                onChange={(e) => setVerifyReason(e.target.value)}
                placeholder="Catatan verifikasi atau alasan penolakan (wajib jika ditolak)..."
                className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void runAction(
                      'verifyApprove',
                      () => lifecycleApi.verifyComplaint(complaintId, 'approve', verifyReason),
                      'Pengaduan lolos verifikasi ke tahap disposisi.'
                    )
                  }
                  className="rounded bg-teal-700 px-3 py-1.5 font-semibold text-white hover:bg-teal-800"
                >
                  Verifikasi Lolos
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void runAction(
                      'verifyReject',
                      () => lifecycleApi.verifyComplaint(complaintId, 'reject', verifyReason),
                      'Pengaduan ditolak resmi.'
                    )
                  }
                  className="rounded border border-red-300 bg-white px-3 py-1.5 font-semibold text-red-700 hover:bg-red-50"
                >
                  Tolak Pengaduan
                </button>
              </div>
            </div>
          )}

          {/* Operator Ticket Ownership & Auto-Balance Reassignment */}
          {isOperatorOrAdmin && (
            <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-teal-950">Penugasan Operator (Ticketing)</div>
                <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-teal-800 border border-teal-200">
                  PIC: {assignedOperatorName || 'Belum ditetapkan'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={targetOperatorSubject}
                  onChange={(e) => setTargetOperatorSubject(e.target.value)}
                  className="flex-1 min-w-[200px] rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                >
                  <option value="">Pilih operator tujuan...</option>
                  {operators.map((op) => (
                    <option key={op.subject} value={op.subject}>
                      {op.fullName} ({op.activeTicketCount} tiket aktif)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!targetOperatorSubject || busyAction === 'reassignOp'}
                  onClick={() =>
                    void runAction(
                      'reassignOp',
                      async () => {
                        const res = await lifecycleApi.reassignOperator(
                          complaintId,
                          targetOperatorSubject,
                          operatorAssignReason
                        );
                        setAssignedOperatorName(res.assignedOperatorName);
                        setOperatorAssignReason('');
                      },
                      'Penanggung jawab operator tiket berhasil dialihkan.'
                    )
                  }
                  className="rounded bg-teal-700 px-3 py-1.5 font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  Alihkan Operator
                </button>
                <button
                  type="button"
                  disabled={operators.length === 0 || busyAction === 'autoBalanceOp'}
                  onClick={() =>
                    void runAction(
                      'autoBalanceOp',
                      async () => {
                        const res = await lifecycleApi.reassignOperator(
                          complaintId,
                          'auto',
                          operatorAssignReason || 'Auto-balance beban tiket'
                        );
                        setAssignedOperatorName(res.assignedOperatorName);
                        setTargetOperatorSubject(res.assignedOperatorSubject);
                        setOperatorAssignReason('');
                      },
                      'Tiket otomatis dialihkan ke operator dengan beban paling ringan.'
                    )
                  }
                  className="rounded border border-teal-600 bg-white px-3 py-1.5 font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-60"
                >
                  Auto-Balance
                </button>
              </div>
              <input
                type="text"
                value={operatorAssignReason}
                onChange={(e) => setOperatorAssignReason(e.target.value)}
                placeholder="Catatan pengalihan operator (opsional)..."
                className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5"
              />
            </div>
          )}

          {/* Operator Assign / Reassign OPD */}
          {isOperatorOrAdmin &&
            (effective.workflowStage === 'pending_disposition' ||
              effective.workflowStage === 'pending_verification' ||
              effective.workflowStage === 'pending_opd_acceptance') && (
              <form
                className="rounded-lg border border-sky-200 bg-sky-50/50 p-3 space-y-2 text-xs"
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  void runAction(
                    'assignOpd',
                    () => lifecycleApi.assignOpd(complaintId, assignAgency, assignNote),
                    'Disposisi OPD disimpan (tenggat SLA historis tetap dipertahankan).'
                  );
                }}
              >
                <div className="font-bold text-sky-950">Disposisi / Redistribusi ke OPD</div>
                <select
                  value={assignAgency}
                  onChange={(e) => setAssignAgency(e.target.value)}
                  required
                  className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                >
                  <option value="">Pilih OPD Tujuan...</option>
                  {catalog.agencies.map((a) => (
                    <option key={a} value={a}>{a}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={assignNote}
                  onChange={(e) => setAssignNote(e.target.value)}
                  placeholder="Catatan disposisi untuk OPD..."
                  className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                />
                <button type="submit" className="rounded bg-sky-700 px-3 py-1.5 font-semibold text-white hover:bg-sky-800">
                  Teruskan ke OPD
                </button>
              </form>
            )}

          {/* OPD Accept / Return Assignment */}
          {(isOpdStaff || actorScope.roles.includes('admin')) &&
            latestAssignment &&
            (effective.workflowStage === 'pending_opd_acceptance' || effective.workflowStage === 'in_progress') && (
              <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-3 space-y-2 text-xs">
                <div className="font-bold text-indigo-950">Tindakan OPD ({latestAssignment.agencyLabel})</div>
                {effective.workflowStage === 'pending_opd_acceptance' && (
                  <button
                    type="button"
                    onClick={() =>
                      void runAction(
                        'acceptAssign',
                        () => lifecycleApi.acceptAssignment(complaintId, latestAssignment.assignmentId),
                        'Penugasan OPD diterima.'
                      )
                    }
                    className="mr-2 rounded bg-teal-700 px-3 py-1.5 font-semibold text-white hover:bg-teal-800"
                  >
                    Terima Penugasan OPD
                  </button>
                )}
                <div className="mt-2 space-y-1.5 border-t border-indigo-200 pt-2">
                  <label className="inline-flex items-center gap-1 font-semibold text-amber-900">
                    <Undo2 className="h-3.5 w-3.5" /> Kembalikan ke Operator (Bukan Penolakan Laporan)
                  </label>
                  <input
                    type="text"
                    value={returnReason}
                    onChange={(e) => setReturnReason(e.target.value)}
                    placeholder="Wajib jelaskan alasan pengembalian kewenangan OPD..."
                    className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void runAction(
                        'returnAssign',
                        () => lifecycleApi.returnAssignment(complaintId, latestAssignment.assignmentId, returnReason),
                        'Penugasan dikembalikan ke antrean Disposisi Operator tanpa menolak laporan.'
                      )
                    }
                    className="rounded border border-amber-400 bg-white px-3 py-1.5 font-semibold text-amber-900 hover:bg-amber-50"
                  >
                    Kembalikan Disposisi
                  </button>
                </div>
              </div>
            )}

          {/* OPD Submit Resolution */}
          {(isOpdStaff || actorScope.roles.includes('admin')) &&
            (effective.workflowStage === 'in_progress' || effective.workflowStage === 'pending_opd_acceptance') && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 space-y-2 text-xs">
                <div className="font-bold text-emerald-950">Kirim Bukti &amp; Laporan Penyelesaian OPD</div>
                <textarea
                  rows={2}
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder="Jelaskan tindakan penanganan lapangan yang telah selesai..."
                  className="w-full rounded border border-neutral-300 bg-white p-2"
                />
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    void runAction(
                      'uploadResEv',
                      async () => {
                        const ev = await lifecycleApi.uploadResolutionEvidence(complaintId, f);
                        setResolutionEvidenceIds((prev) => [...prev, ev.evidenceId]);
                      },
                      'Bukti penyelesaian diunggah.'
                    );
                  }}
                />
                {resolutionEvidenceIds.length > 0 && (
                  <div className="text-emerald-800">{resolutionEvidenceIds.length} bukti penyelesaian terlampir.</div>
                )}
                <button
                  type="button"
                  onClick={() =>
                    void runAction(
                      'submitRes',
                      () => lifecycleApi.submitResolution(complaintId, resolutionNote, resolutionEvidenceIds),
                      'Penyelesaian dikirim untuk verifikasi akhir.'
                    )
                  }
                  className="rounded bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800"
                >
                  Ajukan Verifikasi Penyelesaian
                </button>
              </div>
            )}

          {/* Operator Resolution Verification */}
          {isOperatorOrAdmin &&
            (effective.workflowStage === 'pending_resolution_review' || effective.workflowStage === 'resolved') && (
              <div className="rounded-lg border border-purple-200 bg-purple-50/50 p-3 space-y-2 text-xs">
                <div className="font-bold text-purple-950">Verifikasi Akhir Penyelesaian</div>
                <input
                  type="text"
                  value={verifyResNote}
                  onChange={(e) => setVerifyResNote(e.target.value)}
                  placeholder="Catatan verifikasi akhir..."
                  className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5"
                />
                <div className="flex flex-wrap gap-2">
                  {effective.workflowStage === 'pending_resolution_review' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void runAction(
                            'verResApprove',
                            () => lifecycleApi.verifyResolution(complaintId, 'approve', verifyResNote),
                            'Laporan dinyatakan selesai.'
                          )
                        }
                        className="rounded bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800"
                      >
                        <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" /> Sahkan Selesai
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void runAction(
                            'verResRev',
                            () => lifecycleApi.verifyResolution(complaintId, 'request_revision', verifyResNote),
                            'Dikembalikan ke OPD untuk perbaikan penyelesaian.'
                          )
                        }
                        className="rounded border border-amber-400 bg-white px-3 py-1.5 font-semibold text-amber-900"
                      >
                        Minta Perbaikan OPD
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void runAction(
                        'verResClose',
                        () => lifecycleApi.verifyResolution(complaintId, 'close', verifyResNote),
                        'Pengaduan ditutup secara resmi.'
                      )
                    }
                    className="rounded border border-neutral-400 bg-white px-3 py-1.5 font-semibold text-neutral-800"
                  >
                    Tutup Arsip Laporan
                  </button>
                </div>
              </div>
            )}
        </div>

        {/* SLA Monitoring & Audit Timeline */}
        <div className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm space-y-4">
          <h2 className="inline-flex items-center gap-1.5 border-b border-neutral-100 pb-3 text-sm font-bold text-neutral-900">
            <Clock className="h-4 w-4 text-teal-700" /> Pemantauan SLA Hukum &amp; Audit
          </h2>

          {sla && (
            <div className="space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-neutral-50 p-2.5">
                <span><strong>Kebijakan:</strong> {sla.policyCode} (v{sla.policyVersion})</span>
                <span className={`inline-flex items-center gap-1 font-bold ${sla.overdue ? 'text-red-700' : 'text-teal-800'}`}>
                  {sla.overdue && <ShieldAlert className="h-3.5 w-3.5" />}
                  {sla.overallComplianceStatus}
                </span>
              </div>
              {sla.clocks.map((clk) => (
                <div key={clk.instanceId} className="rounded border border-neutral-200 p-2.5">
                  <div className="flex justify-between font-semibold">
                    <span>{clk.ruleName} ({clk.deadlineKind})</span>
                    <span className={clk.overdue ? 'text-red-700' : 'text-teal-800'}>{clk.status}</span>
                  </div>
                  <div className="text-[11px] text-neutral-600">
                    {clk.legalBasis} ({clk.articleReference}) • {clk.remainingDisplay}
                  </div>
                  <div className="text-[11px] text-neutral-500">
                    Tenggat Asli: {new Date(clk.originalDueAt).toLocaleString('id-ID')} • Aktif: {new Date(clk.dueAt).toLocaleString('id-ID')}
                  </div>
                </div>
              ))}
              {sla.gracePrediction && (
                <div className="rounded border border-neutral-200 bg-neutral-50 p-2 text-[11px] text-neutral-700">
                  <AlertTriangle className="mr-1 inline h-3 w-3 text-amber-700" />
                  {sla.gracePrediction.note}
                </div>
              )}
            </div>
          )}

          <div>
            <h3 className="inline-flex items-center gap-1 text-xs font-bold text-neutral-700">
              <History className="h-3.5 w-3.5" /> Linimasa Audit ({timeline.length})
            </h3>
            <div
              className="mt-2 max-h-56 space-y-1.5 overflow-y-auto"
              tabIndex={0}
              role="region"
              aria-label="Linimasa Audit Pengaduan"
            >
              {timeline.map((ev) => (
                <div key={ev.id} className="rounded border border-neutral-200 p-2 text-xs">
                  <div className="flex justify-between font-semibold">
                    <span>{ev.eventType} ({ev.entityType})</span>
                    <span className="text-neutral-500">{ev.actorRole}</span>
                  </div>
                  <div className="text-[11px] text-neutral-500">{new Date(ev.createdAt).toLocaleString('id-ID')}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
