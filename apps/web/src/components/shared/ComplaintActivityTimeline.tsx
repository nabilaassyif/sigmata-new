import { History, ShieldCheck } from 'lucide-react';
import type { TimelineAuditEvent } from '../../api/lifecycle';

interface ComplaintActivityTimelineProps {
  timeline: TimelineAuditEvent[];
  loading?: boolean;
}

const EVENT_LABELS: Record<string, string> = {
  complaint_submitted: 'Pengaduan resmi dikirim warga',
  complaint_approved: 'Laporan lolos verifikasi operator',
  complaint_rejected: 'Laporan ditolak pada tahap verifikasi',
  classification_confirmed: 'Kategori resmi dikonfirmasi sesuai saran AI',
  classification_overridden: 'Klasifikasi AI disesuaikan secara manual (Override)',
  classification_manual: 'Kategori resmi ditetapkan manual',
  opd_assigned: 'Laporan didisposisikan ke OPD tujuan',
  assignment_accepted: 'OPD menerima penugasan laporan',
  assignment_returned: 'Penugasan dikembalikan oleh OPD ke Operator',
  operator_reassigned: 'Penanggung jawab operator tiket dialihkan',
  rfi_issued: 'Permintaan Informasi (RFI) diterbitkan',
  rfi_response_submitted: 'Warga mengirim respons RFI',
  rfi_reviewed: 'Respons RFI ditinjau oleh petugas',
  rfi_cancelled: 'Permintaan Informasi (RFI) dibatalkan',
  resolution_submitted: 'OPD menyerahkan laporan penyelesaian',
  resolution_approve: 'Operator menyetujui penyelesaian laporan',
  resolution_request_revision: 'Operator meminta perbaikan hasil kerja OPD',
  resolution_close: 'Laporan ditutup secara resmi',
};

const ROLE_LABELS: Record<string, string> = {
  citizen: 'Pelapor (Warga)',
  operator: 'Operator Pusat',
  opdStaff: 'Petugas OPD',
  admin: 'Administrator',
  system: 'Sistem',
};

export function ComplaintActivityTimeline({ timeline, loading = false }: ComplaintActivityTimelineProps) {
  if (loading && timeline.length === 0) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-14 animate-pulse-subtle rounded-lg bg-neutral-100" />
        ))}
      </div>
    );
  }

  if (!timeline || timeline.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-neutral-300 bg-neutral-50 p-6 text-center text-xs text-neutral-600">
        Belum ada catatan audit aktivitas pada pengaduan ini.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-900">
          <History className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
          Riwayat Audit &amp; Transisi Status ({timeline.length})
        </h3>
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500">
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
          Catatan kronologis berurut
        </span>
      </div>

      <ol className="relative ml-2.5 space-y-3 border-l-2 border-[var(--primary-border)] pl-4">
        {timeline.map((ev) => {
          const prevStage = (ev.previousState as { workflowStage?: string } | null)?.workflowStage;
          const nextStage = (ev.newState as { workflowStage?: string } | null)?.workflowStage;
          const metaReason = (ev.metadata as { reason?: string; note?: string } | null)?.reason ||
            (ev.metadata as { note?: string } | null)?.note;

          return (
            <li key={ev.id} className="relative rounded-md border border-neutral-200 bg-white p-3 text-xs">
              <span
                className="absolute -left-[22px] top-3.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--primary)] bg-white"
                aria-hidden="true"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-neutral-900">
                  {EVENT_LABELS[ev.eventType] || ev.eventType}
                </span>
                <span className="text-[11px] text-neutral-500">
                  {new Date(ev.createdAt).toLocaleString('id-ID')}
                </span>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-neutral-600">
                <span>
                  Aktor: <strong>{ROLE_LABELS[ev.actorRole] || ev.actorRole}</strong>
                </span>
                {(prevStage || nextStage) && (
                  <span className="rounded bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--primary)]">
                    {prevStage || '-'} → {nextStage || '-'}
                  </span>
                )}
              </div>

              {metaReason && (
                <p className="mt-1.5 rounded-md bg-neutral-50 px-2.5 py-1.5 text-[11.5px] text-neutral-700">
                  Catatan: {metaReason}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
