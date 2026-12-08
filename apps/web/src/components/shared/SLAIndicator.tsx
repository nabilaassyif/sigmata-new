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
      badgeClass: 'border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]',
      remainingText: 'Tenggat selesai',
    };
  }

  const dueMs = new Date(dueAtIso).getTime();
  if (!Number.isFinite(dueMs)) {
    return {
      status: 'not_applicable',
      label: 'Tidak Berlaku',
      badgeClass: 'border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]',
      remainingText: '-',
    };
  }

  const diffSec = Math.floor((dueMs - nowMs) / 1000);
  if (diffSec <= 0) {
    const overdueSec = Math.abs(diffSec);
    return {
      status: 'overdue',
      label: 'Melewati Tenggat',
      badgeClass: 'border-[var(--danger-border)] bg-[var(--danger-subtle)] text-[var(--danger)]',
      remainingText: `Terlewat ${formatCompactDuration(overdueSec)}`,
    };
  }

  if (diffSec <= 6 * 3600) {
    return {
      status: 'critical',
      label: 'Kritis',
      badgeClass: 'border-[var(--warning-border)] bg-[var(--warning-subtle)] text-[var(--warning)]',
      remainingText: `Sisa ${formatCompactDuration(diffSec)}`,
    };
  }

  if (diffSec <= 24 * 3600) {
    return {
      status: 'approaching',
      label: 'Mendekati Tenggat',
      badgeClass: 'border-[var(--warning-border)] bg-[var(--warning-subtle)] text-[var(--warning)]',
      remainingText: `Sisa ${formatCompactDuration(diffSec)}`,
    };
  }

  return {
    status: 'within_limit',
    label: 'Dalam Batas Waktu',
    badgeClass: 'border-[var(--success-border)] bg-[var(--success-subtle)] text-[var(--success)]',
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
      className={`inline-flex items-center gap-1 rounded border font-medium whitespace-nowrap ${info.badgeClass} ${
        compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.5 text-xs'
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
        <span className="font-data text-[11px] opacity-90">({info.remainingText})</span>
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
      <div className="rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs text-[var(--ink-secondary)]">
        Informasi tenggat SLA resmi sedang dimuat atau belum tersedia untuk pengaduan ini.
      </div>
    );
  }

  const primaryClock =
    sla.activeClocks?.[0] || sla.responseDeadline || sla.resolutionDeadline || sla.clocks?.[0];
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
    <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-[var(--ink)]">Pemantauan SLA Resmi</span>
          <span className="font-data rounded border border-[var(--primary-border)] bg-[var(--primary-subtle)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--primary)]">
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
        <div className="text-xs text-[var(--ink-secondary)]">
          Penanggung Jawab Jam:{' '}
          <strong className="text-[var(--ink)]">
            {sla.responsibleAgency || sla.responsibleActor || '-'}
          </strong>
        </div>
      </div>

      {primaryClock ? (
        <div className="mt-2.5 grid gap-2.5 border-t border-[var(--border)] pt-2.5 text-xs text-[var(--ink-secondary)] sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="text-[11px] text-[var(--ink-muted)]">Aturan &amp; Dasar Hukum</div>
            <div className="font-semibold text-[var(--ink)]">{primaryClock.ruleName}</div>
            <div className="text-[11px]">
              {primaryClock.articleReference || primaryClock.legalBasis}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[var(--ink-muted)]">Mulai Jam &amp; Satuan</div>
            <div className="font-data font-medium text-[var(--ink)]">
              {new Date(primaryClock.startedAt).toLocaleString('id-ID')}
            </div>
            <div className="text-[11px]">
              {primaryClock.durationValue}{' '}
              {TIME_UNIT_LABEL[primaryClock.timeUnit] || primaryClock.timeUnit}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[var(--ink-muted)]">Tenggat Berlaku</div>
            <div className="font-data font-semibold text-[var(--ink)]">
              {new Date(primaryClock.dueAt).toLocaleString('id-ID')}
            </div>
            {primaryClock.originalDueAt !== primaryClock.dueAt && (
              <div className="font-data text-[11px] text-[var(--ink-muted)]">
                Asli: {new Date(primaryClock.originalDueAt).toLocaleDateString('id-ID')}
              </div>
            )}
          </div>
          <div>
            <div className="text-[11px] text-[var(--ink-muted)]">Status Jam SLA</div>
            <div className="inline-flex items-center gap-1 font-semibold text-[var(--ink)]">
              {primaryClock.status === 'paused' && (
                <PauseCircle className="h-3.5 w-3.5 text-[var(--warning)]" />
              )}
              {CLOCK_STATUS_LABEL[primaryClock.status] || primaryClock.status}
            </div>
            <div className="text-[11px]">{primaryClock.remainingDisplay}</div>
          </div>
        </div>
      ) : (
        <p className="mt-2 text-xs text-[var(--ink-muted)]">Tidak ada jam SLA aktif pada tahap ini.</p>
      )}
    </div>
  );
}
