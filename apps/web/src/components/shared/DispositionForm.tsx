import { useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, CornerUpLeft, Search, Send, Truck, Users } from 'lucide-react';
import type {
  AssignmentRecord,
  AvailableOperatorItem,
  RoutingCatalog,
  WorkflowStage,
} from '../../api/lifecycle';

interface DispositionFormProps {
  workflowStage: WorkflowStage;
  catalog: RoutingCatalog;
  assignments: AssignmentRecord[];
  operators: AvailableOperatorItem[];
  currentAgency?: string | null;
  suggestedAgency?: string | null;
  assignedOperatorSubject?: string | null;
  assignedOperatorName?: string | null;
  assignedOpdStaffName?: string | null;
  canTransferOperator?: boolean;
  submittingAssign: boolean;
  submittingReassignOp: boolean;
  noEligibleOfficerWarning: boolean;
  onAssignOpd: (agency: string, note: string) => Promise<void>;
  onReassignOperator: (operatorSubject: string, reason: string) => Promise<void>;
}

export function DispositionForm({
  workflowStage,
  catalog,
  assignments,
  operators,
  currentAgency,
  suggestedAgency,
  assignedOperatorSubject,
  assignedOperatorName,
  assignedOpdStaffName,
  canTransferOperator = true,
  submittingAssign,
  submittingReassignOp,
  noEligibleOfficerWarning,
  onAssignOpd,
  onReassignOperator,
}: DispositionFormProps) {
  const [agencyFilter, setAgencyFilter] = useState('');
  const [selectedAgency, setSelectedAgency] = useState(
    () => currentAgency || suggestedAgency || catalog.agencies[0] || ''
  );
  const [note, setNote] = useState('');

  const [targetOperator, setTargetOperator] = useState(
    () => assignedOperatorSubject || 'auto'
  );
  const [opReason, setOpReason] = useState('');

  const filteredAgencies = useMemo(() => {
    const q = agencyFilter.trim().toLowerCase();
    if (!q) return catalog.agencies;
    return catalog.agencies.filter((a) => a.toLowerCase().includes(q));
  }, [catalog.agencies, agencyFilter]);

  const returnedAssignments = assignments.filter((a) => a.status === 'returned');
  const latestReturned = returnedAssignments[0];

  const canDisposeOpd =
    workflowStage === 'pending_disposition' ||
    workflowStage === 'pending_verification' ||
    workflowStage === 'pending_opd_acceptance';

  const effectiveAgency = selectedAgency || currentAgency || suggestedAgency || '';

  const handleAssignSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!effectiveAgency || submittingAssign) return;
    await onAssignOpd(effectiveAgency, note.trim());
    setNote('');
  };

  const handleOperatorTransfer = async (e: FormEvent) => {
    e.preventDefault();
    if (!targetOperator || submittingReassignOp) return;
    await onReassignOperator(targetOperator, opReason.trim());
    setOpReason('');
  };

  return (
    <section
      aria-label="Disposisi & Penugasan OPD"
      className="space-y-4 rounded-md border border-neutral-200 bg-white p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-3">
        <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-neutral-900">
          <Truck className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
          Disposisi OPD &amp; Redistribusi Penugasan
        </h3>
        {currentAgency && (
          <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
            OPD Aktif: {currentAgency}
            {assignedOpdStaffName ? ` (${assignedOpdStaffName})` : ''}
          </span>
        )}
      </div>

      {/* Returned Assignment Warning */}
      {latestReturned && workflowStage === 'pending_disposition' && (
        <div className="rounded-md border border-orange-300 bg-orange-50 p-3.5 text-xs text-orange-950">
          <div className="flex items-center gap-1.5 font-bold">
            <CornerUpLeft className="h-4 w-4 text-orange-700" aria-hidden="true" />
            Penugasan Dikembalikan oleh {latestReturned.agencyLabel}
          </div>
          {latestReturned.returnReason && (
            <p className="mt-1">
              <strong>Alasan Pengembalian:</strong> {latestReturned.returnReason}
            </p>
          )}
          <p className="mt-1 text-[11px] text-orange-800">
            Pengembalian penugasan OPD bukan merupakan penolakan laporan. Tinjau ulang klasifikasi dan redistribusikan ke OPD yang tepat (tenggat SLA historis tetap dipertahankan).
          </p>
        </div>
      )}

      {noEligibleOfficerWarning && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <span>
            Disposisi OPD tersimpan, tetapi <strong>belum ada petugas OPD aktif</strong> yang tersedia pada dinas tujuan untuk penyeimbangan otomatis. Antrean dinas tetap menerima tiket ini untuk ditindaklanjuti.
          </span>
        </div>
      )}

      {canDisposeOpd ? (
        <form onSubmit={(e) => void handleAssignSubmit(e)} className="space-y-3">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-neutral-700">
              OPD Tujuan Penanganan *
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-neutral-400" aria-hidden="true" />
              <input
                type="text"
                value={agencyFilter}
                onChange={(e) => setAgencyFilter(e.target.value)}
                placeholder="Cari nama dinas / OPD..."
                className="w-full rounded-t-lg border border-b-0 border-neutral-300 bg-neutral-50 py-1.5 pl-8 pr-2.5 text-[11px] focus:border-[var(--primary)] focus:bg-white focus:outline-none"
              />
            </div>
            <select
              required
              value={effectiveAgency}
              onChange={(e) => setSelectedAgency(e.target.value)}
              className="w-full rounded-b-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs focus:border-[var(--primary)] focus:outline-none"
            >
              <option value="">-- Pilih OPD tujuan --</option>
              {filteredAgencies.map((ag) => (
                <option key={ag} value={ag}>
                  {ag}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700">
              Catatan Disposisi / Instruksi ke OPD
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contoh: Mohon verifikasi lapangan dalam 24 jam..."
              className="mt-1 w-full rounded-lg border border-neutral-300 p-2 text-xs focus:border-[var(--primary)] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submittingAssign || !effectiveAgency}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-55"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {submittingAssign
              ? 'Mendisposisikan...'
              : assignments.length > 0
                ? 'Redistribusi ke OPD'
                : 'Disposisikan ke OPD'}
          </button>
        </form>
      ) : (
        <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-700">
          Disposisi OPD hanya tersedia saat laporan menunggu verifikasi, menunggu disposisi, atau menunggu penerimaan OPD.
        </div>
      )}

      {/* Operator Ticket Balancing / Transfer */}
      {operators.length > 0 && workflowStage !== 'closed' && workflowStage !== 'rejected' && (
        <form
          onSubmit={(e) => void handleOperatorTransfer(e)}
          className="space-y-2.5 border-t border-neutral-100 pt-3"
        >
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-neutral-800">
              <Users className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
              Pengalihan PIC Operator
            </span>
            <span className="text-[11px] text-neutral-600">
              PIC Saat Ini: <strong>{assignedOperatorName || 'Belum ditetapkan'}</strong>
            </span>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <select
              value={targetOperator}
              disabled={!canTransferOperator}
              onChange={(e) => setTargetOperator(e.target.value)}
              className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs disabled:bg-neutral-100"
            >
              <option value="auto">Otomatis (Operator Tersedia Beban Terkecil)</option>
              {operators.map((op) => (
                <option key={op.subject} value={op.subject}>
                  {op.fullName} — {op.activeTicketCount} tiket aktif
                  {op.isAvailable === false ? ' (Tidak Tersedia)' : ''}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={opReason}
              disabled={!canTransferOperator}
              onChange={(e) => setOpReason(e.target.value)}
              placeholder="Alasan pengalihan (opsional)..."
              className="rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs disabled:bg-neutral-100"
            />
          </div>

          {!canTransferOperator ? (
            <p className="text-[11px] text-amber-800">
              Pengaduan ini ditugaskan ke operator lain. Pengalihan lintas operator merupakan kewenangan Kepala Seksi (Kasi).
            </p>
          ) : (
            <button
              type="submit"
              disabled={submittingReassignOp}
              className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 disabled:opacity-55"
            >
              {submittingReassignOp ? 'Mengalihkan...' : 'Alihkan Penanggung Jawab Operator'}
            </button>
          )}
        </form>
      )}

      {/* Assignment History */}
      {assignments.length > 0 && (
        <div className="border-t border-neutral-100 pt-3">
          <h4 className="text-xs font-bold text-neutral-700">
            Riwayat Penugasan OPD ({assignments.length})
          </h4>
          <div className="mt-1.5 max-h-40 space-y-1.5 overflow-y-auto">
            {assignments.map((a) => (
              <div
                key={a.assignmentId}
                className="rounded-lg border border-neutral-200 p-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-neutral-900">{a.agencyLabel}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                      a.status === 'returned'
                        ? 'bg-orange-100 text-orange-900'
                        : a.status === 'completed' || a.status === 'accepted'
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-sky-100 text-sky-900'
                    }`}
                  >
                    {a.status}
                  </span>
                </div>
                {a.assignmentNote && (
                  <p className="mt-1 text-[11px] text-neutral-600">Catatan: {a.assignmentNote}</p>
                )}
                {a.returnReason && (
                  <p className="mt-1 text-[11px] font-medium text-orange-800">
                    Alasan Kembali: {a.returnReason}
                  </p>
                )}
                <div className="mt-1 text-[10.5px] text-neutral-500">
                  Dibuat: {new Date(a.createdAt).toLocaleString('id-ID')}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
