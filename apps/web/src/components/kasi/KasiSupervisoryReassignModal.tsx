import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Clock, RefreshCw, ShieldCheck, Users, X } from 'lucide-react';
import { kasiApi, type KasiReassignResponse } from '../../api/kasi';
import { kasiKeys } from '../../lib/queryKeys';
import { ApiRequestError } from '../../api/lifecycle';

interface KasiSupervisoryReassignModalProps {
  complaintId: string | null;
  onClose: () => void;
  onSuccess?: (res: KasiReassignResponse) => void;
}

export function KasiSupervisoryReassignModal({
  complaintId,
  onClose,
  onSuccess,
}: KasiSupervisoryReassignModalProps) {
  const queryClient = useQueryClient();
  const [selectedOp, setSelectedOp] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isConflict, setIsConflict] = useState(false);

  useEffect(() => {
    setSelectedOp('');
    setReason('');
    setErrorMsg(null);
    setIsConflict(false);
  }, [complaintId]);

  useEffect(() => {
    if (!complaintId) return;
    const handleEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [complaintId, onClose]);

  const optionsQuery = useQuery({
    queryKey: kasiKeys.reassignmentOptions(complaintId || ''),
    queryFn: ({ signal }) => kasiApi.getReassignmentOptions(complaintId || '', signal),
    enabled: Boolean(complaintId),
  });

  const reassignMut = useMutation({
    mutationFn: async () => {
      if (!complaintId || !optionsQuery.data) {
        throw new Error('Data pengaduan belum siap.');
      }
      return kasiApi.reassignOperator(complaintId, {
        targetOperatorSubject: selectedOp,
        reason: reason.trim(),
        expectedUpdatedAt: optionsQuery.data.complaint.updatedAt,
        expectedCurrentOperator: optionsQuery.data.complaint.assignedOperatorSubject,
      });
    },
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: kasiKeys.all });
      onSuccess?.(res);
      onClose();
    },
    onError: (err) => {
      if (err instanceof ApiRequestError && err.status === 409) {
        setIsConflict(true);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengalihkan penanggung jawab operator.');
    },
  });

  if (!complaintId) return null;

  const comp = optionsQuery.data?.complaint;
  const candidates = optionsQuery.data?.candidates || [];
  const eligibleCount = candidates.filter((c) => c.eligible).length;
  const canSubmit =
    Boolean(selectedOp) && reason.trim().length >= 5 && !reassignMut.isPending && !optionsQuery.isLoading;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--surface-overlay)] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kasi-reassign-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)] shadow-xl">
        <header className="flex items-start justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3">
          <div>
            <h2 id="kasi-reassign-title" className="text-sm font-semibold text-[var(--ink)]">
              Intervensi Supervisi: Penugasan Ulang Operator
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
              Setiap penugasan ulang dicatat permanen (append-only) beserta alasan dan snapshot kondisi.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="rounded p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5">
          {optionsQuery.isLoading && (
            <div className="space-y-2.5">
              <div className="h-16 animate-pulse-subtle rounded-md bg-[var(--surface-hover)]" />
              <div className="h-32 animate-pulse-subtle rounded-md bg-[var(--surface-hover)]" />
            </div>
          )}

          {optionsQuery.isError && (
            <div className="rounded-md border border-[var(--danger-border)] bg-[var(--danger-subtle)] p-3 text-xs text-[var(--danger)]">
              Gagal memuat kandidat operator:{' '}
              {optionsQuery.error instanceof Error ? optionsQuery.error.message : 'Kesalahan tidak diketahui'}
            </div>
          )}

          {comp && (
            <>
              <div className="rounded-md border border-neutral-200 bg-neutral-50 p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[var(--primary)]">
                    {comp.officialNumber || comp.id.slice(0, 8)}
                  </span>
                  <span className="rounded-full bg-white px-2.5 py-0.5 font-semibold text-neutral-700 ring-1 ring-neutral-200">
                    Tahap: {comp.workflowStage}
                  </span>
                </div>
                <div className="mt-1 font-semibold text-neutral-900">{comp.title || '(Tanpa Judul)'}</div>
                <div className="mt-2 grid gap-2 text-[11px] text-neutral-600 sm:grid-cols-3">
                  <div>
                    Operator Saat Ini:{' '}
                    <strong className="text-neutral-900">
                      {comp.assignedOperatorName || 'Belum Ditugaskan'}
                    </strong>
                  </div>
                  <div>
                    Kategori: <strong className="text-neutral-900">{comp.categoryLabel}</strong>
                  </div>
                  <div className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3 text-amber-600" />
                    SLA: <strong className="text-neutral-900">{new Date(comp.slaDueAt).toLocaleString('id-ID')}</strong>
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-md border border-teal-200 bg-teal-50/70 p-3 text-xs text-teal-900">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                <span>
                  <strong>Integritas SLA Statutoris:</strong> Mengalihkan operator{' '}
                  <strong>tidak</strong> mengubah atau me-reset tenggat waktu SLA yang sedang berjalan.
                </span>
              </div>

              {errorMsg && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                  {isConflict && (
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        setIsConflict(false);
                        void optionsQuery.refetch();
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-2.5 py-1 font-semibold text-white hover:bg-rose-800"
                    >
                      <RefreshCw className="h-3 w-3" /> Muat Ulang Status Terbaru
                    </button>
                  )}
                </div>
              )}

              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-neutral-800">
                    Pilih Operator Tujuan (Pemda Sama · {eligibleCount} Tersedia)
                  </label>
                  <button
                    type="button"
                    disabled={eligibleCount === 0}
                    onClick={() => setSelectedOp('auto')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      selectedOp === 'auto'
                        ? 'bg-[var(--primary)] text-white'
                        : 'border border-[var(--primary)] bg-teal-50 text-[var(--primary)] hover:bg-teal-100 disabled:opacity-45'
                    }`}
                  >
                    <Users className="h-3 w-3" /> Auto-Balance (Beban Terendah)
                  </button>
                </div>

                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {candidates.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-neutral-300 p-4 text-center text-xs text-neutral-500">
                      Tidak ada operator terdaftar di pemerintah daerah ini.
                    </div>
                  ) : (
                    candidates.map((cand) => {
                      const active = selectedOp === cand.subject;
                      return (
                        <button
                          key={cand.subject}
                          type="button"
                          disabled={!cand.eligible}
                          onClick={() => setSelectedOp(cand.subject)}
                          className={`flex w-full items-center justify-between gap-3 rounded-md border p-3 text-left text-xs transition ${
                            !cand.eligible
                              ? 'cursor-not-allowed border-neutral-200 bg-neutral-50 opacity-60'
                              : active
                                ? 'border-[var(--primary)] bg-teal-50/70 ring-1 ring-[var(--primary)]'
                                : 'border-neutral-200 bg-white hover:border-[var(--primary)]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-neutral-900">{cand.fullName}</span>
                              {cand.employeeNumber && (
                                <span className="font-mono text-[11px] text-neutral-500">
                                  ({cand.employeeNumber})
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 text-[11px] text-neutral-500">{cand.email}</div>
                            {cand.ineligibleReason && (
                              <div className="mt-1 text-[11px] font-semibold text-rose-700">
                                Tidak memenuhi syarat: {cand.ineligibleReason}
                              </div>
                            )}
                          </div>

                          <div className="shrink-0 text-right">
                            <div className="font-bold text-neutral-900">
                              {cand.activeWorkload} aktif
                            </div>
                            <div className="text-[11px] text-neutral-500">
                              {cand.overdueCount} lewat SLA
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="kasi-reassign-reason"
                  className="mb-1.5 block text-xs font-bold text-neutral-800"
                >
                  Alasan Supervisi (Wajib, minimal 5 karakter) *
                </label>
                <textarea
                  id="kasi-reassign-reason"
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Contoh: Operator sebelumnya sedang overload (12 tiket aktif), dialihkan agar verifikasi tidak melewati batas SLA."
                  className="w-full rounded-md border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-[var(--primary)] focus:outline-none"
                />
                <div className="mt-1 text-[11px] text-neutral-500">
                  Tercatat {reason.trim().length} karakter (minimum 5).
                </div>
              </div>
            </>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-neutral-200 bg-neutral-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => {
              setErrorMsg(null);
              reassignMut.mutate();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {reassignMut.isPending ? 'Menyimpan Intervensi...' : 'Simpan & Alihkan Operator'}
          </button>
        </footer>
      </div>
    </div>
  );
}
