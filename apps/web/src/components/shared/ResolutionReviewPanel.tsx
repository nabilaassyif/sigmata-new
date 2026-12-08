import { useState } from 'react';
import { CheckCircle2, Lock, RotateCcw, ShieldCheck } from 'lucide-react';
import {
  lifecycleApi,
  type AssignmentRecord,
  type EvidenceRecord,
  type TimelineAuditEvent,
  type WorkflowStage,
} from '../../api/lifecycle';

interface ResolutionReviewPanelProps {
  complaintId: string;
  workflowStage: WorkflowStage;
  assignments: AssignmentRecord[];
  evidence: EvidenceRecord[];
  timeline: TimelineAuditEvent[];
  assignedOpdStaffName?: string | null;
  submitting: boolean;
  onVerifyResolution: (decision: 'approve' | 'request_revision' | 'close', note: string) => Promise<void>;
}

export function ResolutionReviewPanel({
  complaintId,
  workflowStage,
  assignments,
  evidence,
  timeline,
  assignedOpdStaffName,
  submitting,
  onVerifyResolution,
}: ResolutionReviewPanelProps) {
  const [note, setNote] = useState('');
  const [confirmMode, setConfirmMode] = useState<'approve' | 'request_revision' | 'close' | null>(null);
  const [validationErr, setValidationErr] = useState('');

  const completedAssignments = assignments.filter(
    (a) => a.status === 'completed' || Boolean(a.resolutionNote)
  );
  const latestResolution = completedAssignments[0];
  const revisionHistory = timeline.filter((e) => e.eventType === 'resolution_request_revision');

  const beforeImages = evidence.filter(
    (e) => e.sourceType === 'original_submission' && e.mimeType.startsWith('image/')
  );
  const afterEvidence = evidence.filter((e) => e.sourceType === 'resolution_evidence');

  if (
    completedAssignments.length === 0 &&
    workflowStage !== 'pending_resolution_review' &&
    workflowStage !== 'resolved' &&
    workflowStage !== 'closed'
  ) {
    return null;
  }

  const canReview = workflowStage === 'pending_resolution_review' || workflowStage === 'resolved';

  const handleConfirm = async () => {
    if (!confirmMode || submitting) return;
    if (confirmMode === 'request_revision' && !note.trim()) {
      setValidationErr('Alasan permintaan revisi ke OPD wajib diisi.');
      return;
    }
    setValidationErr('');
    await onVerifyResolution(
      confirmMode,
      note.trim() ||
        (confirmMode === 'approve'
          ? 'Penyelesaian OPD disetujui oleh operator.'
          : confirmMode === 'close'
            ? 'Laporan ditutup resmi setelah penyelesaian diverifikasi.'
            : 'Diminta perbaikan hasil penanganan oleh OPD.')
    );
    setConfirmMode(null);
    setNote('');
  };

  return (
    <section
      aria-label="Review Penyelesaian OPD"
      className="space-y-4 rounded-md border border-purple-200 bg-white p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-100 pb-3">
        <div>
          <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-neutral-900">
            <ShieldCheck className="h-4 w-4 text-purple-700" aria-hidden="true" />
            Review Penyelesaian OPD
          </h3>
          {latestResolution && (
            <p className="mt-0.5 text-[11px] text-neutral-600">
              OPD Pelaksana: <strong>{latestResolution.agencyLabel}</strong>
              {assignedOpdStaffName ? ` • Petugas: ${assignedOpdStaffName}` : ''} •{' '}
              Dikirim: {new Date(latestResolution.updatedAt).toLocaleString('id-ID')}
            </p>
          )}
        </div>
      </div>

      {latestResolution?.resolutionNote ? (
        <div className="rounded-md border border-purple-100 bg-purple-50/40 p-3 text-xs text-neutral-800">
          <div className="font-bold text-purple-950">Deskripsi Penyelesaian Terbaru</div>
          <p className="mt-1 whitespace-pre-wrap">{latestResolution.resolutionNote}</p>
        </div>
      ) : (
        <p className="text-xs text-neutral-600">Belum ada uraian penyelesaian yang diserahkan oleh OPD.</p>
      )}

      {/* Before / After Comparison */}
      {(beforeImages.length > 0 || afterEvidence.length > 0) && (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-neutral-200 p-3">
            <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-neutral-500">
              Kondisi Awal (Sebelum Penanganan)
            </div>
            {beforeImages.length > 0 ? (
              <div className="grid grid-cols-2 gap-2">
                {beforeImages.map((ev) => (
                  <a
                    key={ev.evidenceId}
                    href={lifecycleApi.evidenceUrl(complaintId, ev.evidenceId)}
                    target="_blank"
                    rel="noreferrer"
                    className="overflow-hidden rounded-lg border border-neutral-200"
                  >
                    <img
                      src={lifecycleApi.evidenceUrl(complaintId, ev.evidenceId)}
                      alt={ev.fileName}
                      loading="lazy"
                      className="h-28 w-full object-cover"
                    />
                  </a>
                ))}
              </div>
            ) : (
              <p className="text-xs text-neutral-500">Tidak ada foto kondisi awal.</p>
            )}
          </div>

          <div className="rounded-lg border border-emerald-200 bg-emerald-50/30 p-3">
            <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-emerald-800">
              Bukti Sesudah Penanganan (OPD)
            </div>
            {afterEvidence.length > 0 ? (
              <div className="grid grid-cols-2 gap-2">
                {afterEvidence.map((ev) => (
                  <a
                    key={ev.evidenceId}
                    href={lifecycleApi.evidenceUrl(complaintId, ev.evidenceId)}
                    target="_blank"
                    rel="noreferrer"
                    className="overflow-hidden rounded-lg border border-emerald-200 bg-white"
                  >
                    {ev.mimeType.startsWith('image/') ? (
                      <img
                        src={lifecycleApi.evidenceUrl(complaintId, ev.evidenceId)}
                        alt={ev.fileName}
                        loading="lazy"
                        className="h-28 w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-28 items-center justify-center p-2 text-xs font-semibold text-emerald-900">
                        {ev.fileName}
                      </div>
                    )}
                  </a>
                ))}
              </div>
            ) : (
              <p className="text-xs text-neutral-500">Belum ada bukti foto setelah penanganan.</p>
            )}
          </div>
        </div>
      )}

      {/* Historical resolution & revision records (preserved append-only) */}
      {(completedAssignments.length > 1 || revisionHistory.length > 0) && (
        <div className="space-y-2 border-t border-neutral-100 pt-2.5 text-xs">
          {revisionHistory.length > 0 && (
            <div>
              <div className="font-bold text-neutral-800">
                Riwayat Permintaan Revisi ({revisionHistory.length})
              </div>
              <div className="mt-1 space-y-1">
                {revisionHistory.map((rev) => {
                  const revNote = (rev.metadata as { note?: string } | null)?.note;
                  return (
                    <div key={rev.id} className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px]">
                      <strong>{new Date(rev.createdAt).toLocaleString('id-ID')}:</strong>{' '}
                      {revNote || 'Diminta revisi oleh operator'}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Actions */}
      {canReview && (
        <div className="space-y-2.5 border-t border-purple-100 pt-3">
          {confirmMode ? (
            <div className="space-y-2 rounded-md border border-neutral-300 bg-neutral-50 p-3 text-xs">
              <div className="font-bold text-neutral-900">
                {confirmMode === 'approve'
                  ? 'Konfirmasi Persetujuan Penyelesaian'
                  : confirmMode === 'request_revision'
                    ? 'Permintaan Revisi Penyelesaian OPD'
                    : 'Konfirmasi Penutupan Laporan Resmi'}
              </div>
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  confirmMode === 'request_revision'
                    ? 'Wajib tuliskan alasan dan perbaikan yang harus dilakukan OPD...'
                    : 'Catatan verifikasi akhir (opsional)...'
                }
                className="w-full rounded-lg border border-neutral-300 bg-white p-2 text-xs"
              />
              {validationErr && <p className="font-semibold text-rose-700">{validationErr}</p>}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleConfirm()}
                  className="rounded-lg bg-[var(--primary)] px-3 py-1.5 font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-55"
                >
                  {submitting ? 'Memproses...' : 'Konfirmasi Keputusan'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmMode(null);
                    setValidationErr('');
                  }}
                  className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 font-semibold text-neutral-700"
                >
                  Batal
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {workflowStage === 'pending_resolution_review' && (
                <>
                  <button
                    type="button"
                    onClick={() => setConfirmMode('approve')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Setujui Penyelesaian
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmMode('request_revision')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Minta Revisi OPD
                  </button>
                </>
              )}
              {(workflowStage === 'pending_resolution_review' || workflowStage === 'resolved') && (
                <button
                  type="button"
                  onClick={() => setConfirmMode('close')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-neutral-900"
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Tutup Laporan Resmi
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
