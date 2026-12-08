import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CornerUpLeft,
  FileSearch,
  MessageSquareWarning,
  RotateCcw,
  Truck,
  XCircle,
} from 'lucide-react';
import type {
  AssignmentRecord,
  RFIRecord,
  TimelineAuditEvent,
  WorkflowStage,
} from '../../api/lifecycle';

interface Props {
  workflowStage: WorkflowStage | string;
  rfis?: RFIRecord[];
  assignments?: AssignmentRecord[];
  timeline?: TimelineAuditEvent[];
  rejectedReason?: string | null;
}

const PRIMARY_STEPS: Array<{ key: WorkflowStage; label: string }> = [
  { key: 'pending_verification', label: 'Verifikasi' },
  { key: 'pending_disposition', label: 'Disposisi OPD' },
  { key: 'pending_opd_acceptance', label: 'Penerimaan OPD' },
  { key: 'in_progress', label: 'Penanganan OPD' },
  { key: 'pending_resolution_review', label: 'Review Selesai' },
  { key: 'resolved', label: 'Selesai' },
  { key: 'closed', label: 'Ditutup' },
];

const STAGE_ORDER: Record<string, number> = {
  pending_verification: 0,
  pending_disposition: 1,
  pending_opd_acceptance: 2,
  in_progress: 3,
  pending_resolution_review: 4,
  resolved: 5,
  closed: 6,
};

function findStageTimestamp(stage: WorkflowStage, timeline: TimelineAuditEvent[]): string | null {
  for (let i = timeline.length - 1; i >= 0; i -= 1) {
    const ev = timeline[i];
    const ns = ev.newState as { workflowStage?: string } | null | undefined;
    if (ns?.workflowStage === stage) {
      return ev.createdAt;
    }
    if (stage === 'pending_verification' && ev.eventType === 'complaint_submitted') {
      return ev.createdAt;
    }
  }
  return null;
}

export function ComplaintWorkflowStepper({
  workflowStage,
  rfis = [],
  assignments = [],
  timeline = [],
  rejectedReason,
}: Props) {
  const isRejected = workflowStage === 'rejected';
  const currentIdx = isRejected ? 0 : STAGE_ORDER[workflowStage] ?? 0;

  const returnedCount = assignments.filter((a) => a.status === 'returned').length;
  const revisionCount = timeline.filter((e) => e.eventType === 'resolution_request_revision').length;
  const openRfiCount = rfis.filter((r) => r.status === 'open' || r.status === 'follow_up_required').length;
  const respondedRfiCount = rfis.filter((r) => r.status === 'responded' || r.status === 'under_review').length;

  return (
    <div className="rounded-md border border-neutral-200 bg-white p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
        <span className="text-xs font-bold text-neutral-900">Alur &amp; Cabang Status Penanganan</span>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {isRejected && (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-800">
              <XCircle className="h-3 w-3" /> Laporan Ditolak
            </span>
          )}
          {returnedCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-orange-300 bg-orange-50 px-2.5 py-0.5 font-semibold text-orange-900">
              <CornerUpLeft className="h-3 w-3" /> {returnedCount}x Dikembalikan OPD
            </span>
          )}
          {revisionCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-purple-300 bg-purple-50 px-2.5 py-0.5 font-semibold text-purple-900">
              <RotateCcw className="h-3 w-3" /> {revisionCount}x Revisi Penyelesaian
            </span>
          )}
          {(openRfiCount > 0 || respondedRfiCount > 0) && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-900">
              <MessageSquareWarning className="h-3 w-3" />
              {respondedRfiCount > 0 ? `${respondedRfiCount} Respons RFI Siap Tinjau` : `${openRfiCount} RFI Terbuka`}
            </span>
          )}
        </div>
      </div>

      {/* Primary stage track */}
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7" aria-label="Tahapan alur laporan">
        {PRIMARY_STEPS.map((step, idx) => {
          const isCurrent = !isRejected && workflowStage === step.key;
          const isDone = !isRejected && idx < currentIdx;
          const ts = findStageTimestamp(step.key, timeline);
          return (
            <li
              key={step.key}
              className={`rounded-lg border px-2.5 py-2 text-[11px] transition ${
                isCurrent
                  ? 'border-[var(--primary)] bg-[var(--primary-subtle)] text-[var(--primary)] ring-1 ring-[var(--primary)]/30'
                  : isDone
                    ? 'border-emerald-200 bg-emerald-50/60 text-emerald-900'
                    : 'border-neutral-200 bg-neutral-50 text-neutral-500'
              }`}
            >
              <div className="flex items-center gap-1.5 font-bold">
                {isDone ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                ) : isCurrent ? (
                  step.key === 'pending_verification' ? (
                    <FileSearch className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" aria-hidden="true" />
                  ) : step.key === 'pending_opd_acceptance' ? (
                    <Truck className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" aria-hidden="true" />
                  ) : step.key === 'pending_resolution_review' ? (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" aria-hidden="true" />
                  ) : (
                    <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" aria-hidden="true" />
                  )
                ) : (
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-neutral-300 text-[11px]">
                    {idx + 1}
                  </span>
                )}
                <span className="truncate">{step.label}</span>
              </div>
              <div className="mt-1 truncate text-[11px] opacity-80">
                {ts
                  ? new Date(ts).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
                  : isCurrent
                    ? 'Tahap Aktif'
                    : isDone
                      ? 'Selesai'
                      : 'Menunggu'}
              </div>
            </li>
          );
        })}
      </ol>

      {isRejected && rejectedReason && (
        <div className="mt-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
          <strong>Alasan Penolakan:</strong> {rejectedReason}
        </div>
      )}
    </div>
  );
}
