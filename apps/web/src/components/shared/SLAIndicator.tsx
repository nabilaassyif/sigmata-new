import { useEffect, useState } from 'react';
import { AlertOctagon, AlertTriangle, CheckCircle2, Clock, MinusCircle, PauseCircle } from 'lucide-react';
import type { OperationalSLAStatus, SLASummary } from '../../api/lifecycle';

export interface SLAStatusDisplay {
  status: OperationalSLAStatus;
  label: string;
  badgeClass: string;
  remainingText: string;
}

const INACTIVE_STAGES = new Set(['resolved', 'closed', 'rejected']);

export function computeClientSLADisplay(
  dueAtIso: string,
  workflowStage: string,
  nowMs: number,
  backendStatus?: OperationalSLAStatus
): SLAStatusDisplay {
  if (INACTIVE_STAGES.has(workflowStage) || backendStatus === 'not_applicable') {
    return {
      status: 'not_applicable',
      label: 'Tidak Berlaku',
      badgeClass: 'border-neutral-300 bg-neutral-100 text-neutral-700',
      remainingText: 'Tenggat selesai',
    };
  }

  const dueMs = new Date(dueAtIso).getTime();
  if (!Number.isFinite(dueMs)) {
    return {
      status: 'not_applicable',
      label: 'Tidak Berlaku',
      badgeClass: 'border-neutral-300 bg-neutral-100 text-neutral-700',
      remainingText: '-',
    };
  }

  const diffSec = Math.floor((dueMs - nowMs) / 1000);
  if (diffSec <= 0) {
    const overdueSec = Math.abs(diffSec);
    return {
      status: 'overdue',
      label: 'Melewati Tenggat',
      badgeClass: 'border-rose-300 bg-rose-50 text-rose-800',
      remainingText: `Terlewat ${formatCompactDuration(overdueSec)}`,
    };
  }

  if (diffSec <= 6 * 3600) {
    return {
      status: 'critical',
      label: 'Kritis',
      badgeClass: 'border-amber-400 bg-amber-50 text-amber-900',
      remainingText: `Sisa ${formatCompactDuration(diffSec)}`,
    };
  }

  if (diffSec <= 24 * 3600) {
    return {
      status: 'approaching',
      label: 'Mendekati Tenggat',
      badgeClass: 'border-yellow-300 bg-yellow-50 text-yellow-900',
      remainingText: `Sisa ${formatCompactDuration(diffSec)}`,
    };
  }

  return {
    status: 'within_limit',
    label: 'Dalam Batas Waktu',
    badgeClass: 'border-emerald-300 bg-emerald-50 text-emerald-800',
    remainingText: `Sisa ${formatCompactDuration(diffSec)}`,
  };
}

export function formatCompactDuration(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (days > 0) return `${days}h ${hours}j`;
  if (hours > 0) return `${hours}j ${mins}m`;
  if (mins > 0) return `${mins}m ${remSec}d`;
  return `${remSec}d`;
}

function StatusIcon({ status }: { status: OperationalSLAStatus }) {
  switch (status) {
    case 'overdue':
      return <AlertOctagon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'critical':
      return <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'approaching':
      return <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'within_limit':
      return <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    default:
      return <MinusCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
}

interface SLAIndicatorProps {
  dueAt: string;
  workflowStage: string;
  backendStatus?: OperationalSLAStatus;
  compact?: boolean;
  showRemaining?: boolean;
}

export function SLAIndicator({
  dueAt,
  workflowStage,
  backendStatus,
  compact = false,
  showRemaining = true,
}: SLAIndicatorProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const dueMs = new Date(dueAt).getTime();
    const withinHour = Number.isFinite(dueMs) && Math.abs(dueMs - Date.now()) < 3600_000;
    const interval = setInterval(() => setNowMs(Date.now()), withinHour ? 1000 : 30_000);
    return () => clearInterval(interval);
  }, [dueAt]);

  const info = computeClientSLADisplay(dueAt, workflowStage, nowMs, backendStatus);

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold ${info.badgeClass} ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      }`}
      title={
        info.status === 'not_applicable'
          ? 'Batas waktu SLA tidak aktif pada tahap akhir ini'
          : `Tenggat resmi: ${new Date(dueAt).toLocaleString('id-ID')}`
      }
    >
      <StatusIcon status={info.status} />
      <span>{info.label}</span>
      {showRemaining && info.status !== 'not_applicable' && (
        <span className="font-mono text-[10.5px] opacity-90">({info.remainingText})</span>
      )}
    </span>
  );
}

const TIME_UNIT_LABEL: Record<string, string> = {
  working_days: 'Hari Kerja',
  calendar_days: 'Hari Kalender',
  hours: 'Jam',
};

const CLOCK_STATUS_LABEL: Record<string, string> = {
  active: 'Berjalan',
  paused: 'Dijeda',
  completed: 'Selesai',
  breached: 'Terlewati',
  administratively_closed: 'Ditutup Administratif',
};

export function SLADetailStrip({ sla }: { sla: SLASummary | null | undefined }) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  if (!sla) {
    return (
      <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-600">
        Informasi tenggat SLA resmi sedang dimuat atau belum tersedia untuk pengaduan ini.
      </div>
    );
  }

  const primaryClock = sla.activeClocks?.[0] || sla.responseDeadline || sla.resolutionDeadline || sla.clocks?.[0];
  const displayStatus: OperationalSLAStatus = sla.overdue
    ? 'overdue'
    : INACTIVE_STAGES.has(sla.currentStage)
      ? 'not_applicable'
      : sla.approachingDeadlineWarning
        ? 'critical'
        : primaryClock
          ? computeClientSLADisplay(primaryClock.dueAt, sla.currentStage, nowMs).status
          : 'within_limit';

  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-3.5 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-neutral-900">Pemantauan SLA Resmi</span>
          <span className="rounded-md bg-[#e6f5f5] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#007a7a]">
            {sla.policyCode} (v{sla.policyVersion})
          </span>
          {primaryClock && (
            <SLAIndicator
              dueAt={primaryClock.dueAt}
              workflowStage={sla.currentStage}
              backendStatus={displayStatus}
            />
          )}
        </div>
        <div className="text-[11px] text-neutral-600">
          Penanggung Jawab Jam:{' '}
          <strong className="text-neutral-900">
            {sla.responsibleAgency || sla.responsibleActor || '-'}
          </strong>
        </div>
      </div>

      {primaryClock ? (
        <div className="mt-2.5 grid gap-2 border-t border-neutral-100 pt-2.5 text-[11.5px] text-neutral-700 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="text-[10.5px] text-neutral-500">Aturan &amp; Dasar Hukum</div>
            <div className="font-semibold text-neutral-900">{primaryClock.ruleName}</div>
            <div className="text-[10.5px] text-neutral-600">{primaryClock.articleReference || primaryClock.legalBasis}</div>
          </div>
          <div>
            <div className="text-[10.5px] text-neutral-500">Mulai Jam &amp; Satuan</div>
            <div className="font-medium">{new Date(primaryClock.startedAt).toLocaleString('id-ID')}</div>
            <div className="text-[10.5px] text-neutral-600">
              {primaryClock.durationValue} {TIME_UNIT_LABEL[primaryClock.timeUnit] || primaryClock.timeUnit}
            </div>
          </div>
          <div>
            <div className="text-[10.5px] text-neutral-500">Tenggat Berlaku</div>
            <div className="font-semibold text-neutral-900">{new Date(primaryClock.dueAt).toLocaleString('id-ID')}</div>
            {primaryClock.originalDueAt !== primaryClock.dueAt && (
              <div className="text-[10.5px] text-neutral-500">
                Asli: {new Date(primaryClock.originalDueAt).toLocaleDateString('id-ID')}
              </div>
            )}
          </div>
          <div>
            <div className="text-[10.5px] text-neutral-500">Status Jam SLA</div>
            <div className="inline-flex items-center gap-1 font-semibold text-neutral-900">
              {primaryClock.status === 'paused' && <PauseCircle className="h-3.5 w-3.5 text-amber-600" />}
              {CLOCK_STATUS_LABEL[primaryClock.status] || primaryClock.status}
            </div>
            <div className="text-[10.5px] text-neutral-600">{primaryClock.remainingDisplay}</div>
          </div>
        </div>
      ) : (
        <p className="mt-2 text-xs text-neutral-500">Tidak ada jam SLA aktif pada tahap ini.</p>
      )}
    </div>
  );
}
