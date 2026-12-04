import { useState, type FormEvent } from 'react';
import { CheckCircle2, Clock, MessageSquarePlus, Send, XCircle } from 'lucide-react';
import { lifecycleApi, type RFIFieldKey, type RFIRecord, type WorkflowStage } from '../../api/lifecycle';

const RFI_FIELD_OPTIONS: Array<{ key: RFIFieldKey; label: string }> = [
  { key: 'narrative_clarification', label: 'Klarifikasi Narasi Kejadian' },
  { key: 'incident_location', label: 'Koreksi Lokasi Kejadian (Kecamatan/Kota/GPS)' },
  { key: 'incident_details', label: 'Detail Kejadian Tambahan' },
  { key: 'additional_photo', label: 'Foto Bukti Tambahan' },
  { key: 'missing_document', label: 'Dokumen Pendukung yang Kurang' },
  { key: 'other', label: 'Informasi Lainnya' },
];

const RFI_STATUS_META: Record<string, { label: string; cls: string }> = {
  open: { label: 'Menunggu Pelapor', cls: 'border-amber-300 bg-amber-50 text-amber-900' },
  responded: { label: 'Respons Diterima', cls: 'border-sky-300 bg-sky-50 text-sky-900' },
  under_review: { label: 'Sedang Ditinjau', cls: 'border-indigo-300 bg-indigo-50 text-indigo-900' },
  accepted: { label: 'Diterima', cls: 'border-emerald-300 bg-emerald-50 text-emerald-900' },
  rejected: { label: 'Ditolak', cls: 'border-rose-300 bg-rose-50 text-rose-900' },
  follow_up_required: { label: 'Perlu Klarifikasi Ulang', cls: 'border-orange-300 bg-orange-50 text-orange-900' },
  expired: { label: 'Kedaluwarsa', cls: 'border-neutral-300 bg-neutral-100 text-neutral-700' },
  cancelled: { label: 'Dibatalkan', cls: 'border-neutral-300 bg-neutral-100 text-neutral-700' },
};

interface RFIPanelProps {
  complaintId: string;
  workflowStage: WorkflowStage;
  rfis: RFIRecord[];
  showCreateForm: boolean;
  onToggleCreateForm: (open: boolean) => void;
  busyKey: string;
  onCreateRfi: (payload: {
    reason: string;
    citizenInstructions: string;
    items: Array<{ fieldKey: RFIFieldKey; label?: string; instructions?: string; required?: boolean }>;
  }) => Promise<void>;
  onReviewRfi: (
    rfiId: string,
    payload: {
      decision: 'accepted' | 'rejected' | 'follow_up_required';
      reviewNote: string;
      triggerReclassification?: boolean;
      itemDecisions?: Array<{ responseItemId: string; decision: 'accepted' | 'rejected'; reason?: string }>;
    }
  ) => Promise<void>;
  onCancelRfi: (rfiId: string, reason: string) => Promise<void>;
}

export function RFIPanel({
  complaintId,
  workflowStage,
  rfis,
  showCreateForm,
  onToggleCreateForm,
  busyKey,
  onCreateRfi,
  onReviewRfi,
  onCancelRfi,
}: RFIPanelProps) {
  const [reason, setReason] = useState('');
  const [instructions, setInstructions] = useState('');
  const [selectedFields, setSelectedFields] = useState<Record<RFIFieldKey, boolean>>({
    narrative_clarification: false,
    incident_location: true,
    incident_details: false,
    additional_photo: false,
    missing_document: false,
    other: false,
  });
  const [formErr, setFormErr] = useState('');

  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [itemDecisions, setItemDecisions] = useState<Record<string, 'accepted' | 'rejected'>>({});
  const [triggerReclass, setTriggerReclass] = useState(true);

  const canIssueRfi = workflowStage !== 'closed' && workflowStage !== 'rejected';

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const items = RFI_FIELD_OPTIONS.filter((opt) => selectedFields[opt.key]).map((opt) => ({
      fieldKey: opt.key,
      label: opt.label,
      required: true,
    }));
    if (items.length === 0) {
      setFormErr('Pilih minimal satu jenis informasi yang dibutuhkan dari pelapor.');
      return;
    }
    setFormErr('');
    await onCreateRfi({
      reason: reason.trim(),
      citizenInstructions: instructions.trim(),
      items,
    });
    setReason('');
    setInstructions('');
    onToggleCreateForm(false);
  };

  return (
    <section
      id="opr-rfi-section"
      aria-label="Permintaan Informasi Resmi (RFI)"
      className="space-y-3 rounded-xl border border-amber-200 bg-white p-4 shadow-2xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-2.5">
        <div>
          <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-neutral-900">
            <MessageSquarePlus className="h-4 w-4 text-amber-700" aria-hidden="true" />
            Permintaan Informasi Resmi / RFI ({rfis.length})
          </h3>
          <p className="text-[11px] text-neutral-600">
            Hanya jawaban RFI yang disetujui operator yang memperbarui konteks efektif dan dapat memicu klasifikasi ulang.
          </p>
        </div>

        {canIssueRfi && (
          <button
            type="button"
            onClick={() => onToggleCreateForm(!showCreateForm)}
            className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
          >
            {showCreateForm ? 'Tutup Form RFI' : '+ Terbitkan RFI Baru'}
          </button>
        )}
      </div>

      {showCreateForm && canIssueRfi && (
        <form
          onSubmit={(e) => void handleCreateSubmit(e)}
          className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/70 p-3.5"
        >
          <div>
            <div className="text-xs font-bold text-neutral-800">Informasi yang Diminta dari Pelapor *</div>
            <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
              {RFI_FIELD_OPTIONS.map((opt) => (
                <label
                  key={opt.key}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(selectedFields[opt.key])}
                    onChange={(e) =>
                      setSelectedFields((prev) => ({ ...prev, [opt.key]: e.target.checked }))
                    }
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-neutral-800">
              Alasan Penerbitan RFI *
              <input
                type="text"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Contoh: Alamat dan titik koordinat kejadian belum spesifik"
                className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </label>
            <label className="block text-xs font-semibold text-neutral-800">
              Instruksi untuk Pelapor
              <input
                type="text"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Contoh: Mohon unggah foto patokan jalan terdekat"
                className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </label>
          </div>

          {formErr && <p className="text-xs font-semibold text-rose-700">{formErr}</p>}

          <button
            type="submit"
            disabled={busyKey === 'createRfi'}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-55"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {busyKey === 'createRfi' ? 'Mengirim RFI...' : 'Kirim RFI Resmi ke Pelapor'}
          </button>
        </form>
      )}

      {rfis.length === 0 ? (
        <p className="rounded-lg bg-neutral-50 p-3 text-xs text-neutral-600">
          Belum ada Permintaan Informasi (RFI) yang diterbitkan untuk pengaduan ini.
        </p>
      ) : (
        <div className="space-y-3">
          {rfis.map((rfi) => {
            const st = RFI_STATUS_META[rfi.status] || {
              label: rfi.status,
              cls: 'border-neutral-300 bg-neutral-100 text-neutral-700',
            };
            const latestResp = rfi.responses?.[0];
            const canReview = rfi.status === 'responded' || rfi.status === 'under_review';
            const canCancel = rfi.status === 'open' || rfi.status === 'follow_up_required';
            const noteVal = reviewNotes[rfi.rfiId] || '';

            return (
              <div
                key={rfi.rfiId}
                className="space-y-2.5 rounded-xl border border-neutral-200 bg-neutral-50/40 p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-neutral-900">RFI #{rfi.sequenceNumber}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}>
                      {st.label}
                    </span>
                    {rfi.dueAt && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-neutral-600">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        Tenggat: {new Date(rfi.dueAt).toLocaleString('id-ID')}
                      </span>
                    )}
                  </div>

                  {canCancel && (
                    <button
                      type="button"
                      disabled={busyKey === `cancelRfi-${rfi.rfiId}`}
                      onClick={() => void onCancelRfi(rfi.rfiId, 'Dibatalkan oleh operator')}
                      className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      Batalkan RFI
                    </button>
                  )}
                </div>

                <div className="space-y-0.5 text-neutral-700">
                  <div>
                    <strong>Alasan:</strong> {rfi.reason}
                  </div>
                  {rfi.citizenInstructions && (
                    <div>
                      <strong>Instruksi Pelapor:</strong> {rfi.citizenInstructions}
                    </div>
                  )}
                  <div className="text-[11px] text-neutral-500">
                    Peminta: {rfi.requestedByRole} • Dibuat: {new Date(rfi.createdAt).toLocaleString('id-ID')}
                  </div>
                </div>

                {/* RFI Response Review Card */}
                {latestResp && (
                  <div className="space-y-2 rounded-lg border border-sky-200 bg-sky-50/70 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-sky-950">
                        Jawaban Pelapor (Percobaan #{latestResp.attemptNumber})
                      </span>
                      <span className="text-[11px] text-sky-900">
                        {new Date(latestResp.submittedAt).toLocaleString('id-ID')}
                      </span>
                    </div>

                    {latestResp.summaryNote && (
                      <p className="text-neutral-800">
                        <strong>Catatan Pelapor:</strong> {latestResp.summaryNote}
                      </p>
                    )}

                    <div className="space-y-1.5">
                      {latestResp.items.map((it) => (
                        <div
                          key={it.responseItemId}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-100 bg-white p-2"
                        >
                          <div>
                            <strong className="text-neutral-900">{it.fieldKey}:</strong>{' '}
                            {it.textValue || [it.proposedDistrict, it.proposedCity].filter(Boolean).join(', ') || ''}
                            {it.proposedLatitude != null &&
                              ` (${it.proposedLatitude.toFixed(5)}, ${it.proposedLongitude?.toFixed(5)})`}
                            {it.evidenceId && (
                              <a
                                href={lifecycleApi.evidenceUrl(complaintId, it.evidenceId)}
                                target="_blank"
                                rel="noreferrer"
                                className="ml-2 font-semibold text-[#007a7a] underline"
                              >
                                Lihat Lampiran
                              </a>
                            )}
                          </div>

                          {canReview && (
                            <select
                              value={itemDecisions[it.responseItemId] || 'accepted'}
                              onChange={(e) =>
                                setItemDecisions((prev) => ({
                                  ...prev,
                                  [it.responseItemId]: e.target.value as 'accepted' | 'rejected',
                                }))
                              }
                              className="rounded-md border border-neutral-300 bg-white px-2 py-1 text-[11px] font-semibold"
                            >
                              <option value="accepted">Terima Item</option>
                              <option value="rejected">Tolak Item</option>
                            </select>
                          )}
                        </div>
                      ))}
                    </div>

                    {canReview && (
                      <div className="space-y-2 border-t border-sky-200 pt-2.5">
                        <input
                          type="text"
                          value={noteVal}
                          onChange={(e) =>
                            setReviewNotes((prev) => ({ ...prev, [rfi.rfiId]: e.target.value }))
                          }
                          placeholder="Catatan tinjauan operator (wajib jika menolak / minta klarifikasi)..."
                          className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
                        />

                        <label className="flex cursor-pointer items-center gap-2 text-[11px] font-medium text-neutral-800">
                          <input
                            type="checkbox"
                            checked={triggerReclass}
                            onChange={(e) => setTriggerReclass(e.target.checked)}
                          />
                          Jadwalkan klasifikasi ulang AI jika amandemen diterima (konteks efektif naik versi)
                        </label>

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busyKey === `reviewRfi-${rfi.rfiId}`}
                            onClick={() =>
                              void onReviewRfi(rfi.rfiId, {
                                decision: 'accepted',
                                reviewNote: noteVal.trim() || 'Jawaban RFI diterima dan memperbarui konteks efektif',
                                triggerReclassification: triggerReclass,
                                itemDecisions: latestResp.items.map((it) => ({
                                  responseItemId: it.responseItemId,
                                  decision: itemDecisions[it.responseItemId] || 'accepted',
                                })),
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Terima Jawaban
                          </button>

                          <button
                            type="button"
                            disabled={busyKey === `reviewRfi-${rfi.rfiId}`}
                            onClick={() =>
                              void onReviewRfi(rfi.rfiId, {
                                decision: 'follow_up_required',
                                reviewNote: noteVal.trim() || 'Mohon klarifikasi tambahan pada jawaban RFI',
                                triggerReclassification: false,
                              })
                            }
                            className="rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                          >
                            Minta Klarifikasi Lanjutan
                          </button>

                          <button
                            type="button"
                            disabled={busyKey === `reviewRfi-${rfi.rfiId}`}
                            onClick={() =>
                              void onReviewRfi(rfi.rfiId, {
                                decision: 'rejected',
                                reviewNote: noteVal.trim() || 'Jawaban RFI ditolak karena tidak memadai',
                                triggerReclassification: false,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                          >
                            <XCircle className="h-3.5 w-3.5" /> Tolak Jawaban
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {rfi.reviewNote && !canReview && (
                  <div className="rounded-md bg-white px-2.5 py-1.5 text-[11px] text-neutral-700">
                    <strong>Catatan Tinjauan:</strong> {rfi.reviewNote}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
