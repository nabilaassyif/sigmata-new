import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calculator, Clock3, CopyPlus, Lock, Plus, Send } from 'lucide-react';
import {
  adminPortalApi,
  type AdminSLAPolicyVersionItem,
  type AdminSLAPreviewResponse,
  type AdminSLARule,
} from '../../api/adminPortal';
import { adminKeys } from '../../lib/queryKeys';
import { AdministrativeConfirmationDialog } from '../../components/admin/AdministrativeConfirmationDialog';
import { ResourceStatusBadge } from '../../components/admin/ResourceStatusBadge';

export function AdminSLAPoliciesPage() {
  const queryClient = useQueryClient();
  const policiesQuery = useQuery({
    queryKey: adminKeys.slaPolicies(),
    queryFn: ({ signal }) => adminPortalApi.listSLAPolicies(signal),
  });
  const calendarsQuery = useQuery({
    queryKey: adminKeys.calendars(),
    queryFn: ({ signal }) => adminPortalApi.listCalendars(signal),
  });
  const munsQuery = useQuery({
    queryKey: adminKeys.municipalities(),
    queryFn: ({ signal }) => adminPortalApi.listMunicipalities(undefined, 'active', signal),
  });

  const [selectedId, setSelectedId] = useState<string>('');
  const [draftRules, setDraftRules] = useState<AdminSLARule[] | null>(null);
  const [draftEffectiveFrom, setDraftEffectiveFrom] = useState('');
  const [draftCalId, setDraftCalId] = useState('');

  const [previewTime, setPreviewTime] = useState('2026-08-14T09:00');
  const [previewType, setPreviewType] = useState('non_oversight');
  const [previewResult, setPreviewResult] = useState<AdminSLAPreviewResponse | null>(null);

  const [confirmPublish, setConfirmPublish] = useState<AdminSLAPolicyVersionItem | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newMunCode, setNewMunCode] = useState('36.71');
  const [newCode, setNewCode] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newRegNum, setNewRegNum] = useState('');
  const [newCalId, setNewCalId] = useState('');
  const [newEffDate, setNewEffDate] = useState('2026-12-01');
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const items = policiesQuery.data?.items || [];
  const selected = items.find((p) => p.policyVersionId === selectedId) || items[0] || null;

  const selectPolicy = (pv: AdminSLAPolicyVersionItem) => {
    setSelectedId(pv.policyVersionId);
    setDraftRules(pv.status === 'draft' ? pv.rules.map((r) => ({ ...r })) : null);
    setDraftEffectiveFrom(pv.effectiveFrom);
    setDraftCalId(pv.calendarId);
    setPreviewResult(null);
  };

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: adminKeys.slaPolicies() });
    void queryClient.invalidateQueries({ queryKey: adminKeys.dashboard() });
  };

  const cloneMut = useMutation({
    mutationFn: (pv: AdminSLAPolicyVersionItem) =>
      adminPortalApi.cloneSLAPolicyVersion(pv.policyId, { sourceVersionId: pv.policyVersionId }),
    onSuccess: (res) => {
      setSelectedId(res.policyVersionId);
      setToast({ kind: 'ok', text: `Versi Draft v${res.versionNumber} dibuat. Versi sebelumnya tetap tidak berubah.` });
      refresh();
    },
    onError: (err) => setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal membuat versi Draft' }),
  });

  const saveDraftMut = useMutation({
    mutationFn: () =>
      adminPortalApi.updateSLADraftVersion(selected!.policyVersionId, {
        calendarId: draftCalId || selected!.calendarId,
        effectiveFrom: draftEffectiveFrom || selected!.effectiveFrom,
        rules: draftRules || selected!.rules,
      }),
    onSuccess: () => {
      setToast({ kind: 'ok', text: 'Perubahan aturan pada versi Draft berhasil disimpan.' });
      refresh();
    },
    onError: (err) => setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Validasi aturan SLA gagal' }),
  });

  const publishMut = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      adminPortalApi.publishSLAPolicyVersion(id, reason),
    onSuccess: () => {
      setConfirmPublish(null);
      setDraftRules(null);
      setToast({ kind: 'ok', text: 'Versi kebijakan SLA dipublikasikan dan diaktifkan. Instans SLA historis tetap mempertahankan versi sebelumnya.' });
      refresh();
    },
    onError: (err) => {
      setConfirmPublish(null);
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal mempublikasikan SLA' });
    },
  });

  const archiveMut = useMutation({
    mutationFn: (id: string) => adminPortalApi.archiveSLAPolicyVersion(id),
    onSuccess: () => {
      setToast({ kind: 'ok', text: 'Versi kebijakan SLA diarsipkan.' });
      refresh();
    },
    onError: (err) => setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal mengarsipkan' }),
  });

  const previewMut = useMutation({
    mutationFn: () =>
      adminPortalApi.previewSLAPolicy({
        policyVersionId: selected!.policyVersionId,
        submittedAt: previewTime,
        complaintType: previewType,
      }),
    onSuccess: (res) => setPreviewResult(res),
    onError: (err) => setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal menghitung pratinjau SLA' }),
  });

  const createPolicyMut = useMutation({
    mutationFn: () =>
      adminPortalApi.createSLAPolicy({
        municipalityCode: newMunCode,
        policyCode: newCode,
        regulationTitle: newTitle,
        regulationNumber: newRegNum,
        sourceUrl: '',
        calendarId: newCalId || calendarsQuery.data?.items[0]?.id,
        effectiveFrom: newEffDate,
        rules: [
          {
            ruleCode: `${newCode.replace(/[^A-Z0-9]/gi, '').slice(0, 8)}_VERIFY`,
            ruleName: 'Verifikasi Awal Pengaduan',
            complaintType: 'all',
            workflowStage: 'verification',
            deadlineKind: 'response',
            responsibleActor: 'operator',
            durationValue: 3,
            timeUnit: 'working_days',
            startEvent: 'complaint_received',
            completionEvent: 'verification_completed',
            legalBasis: newRegNum,
            articleReference: 'Pasal 1',
            warningThresholdPct: 75,
            criticalThresholdPct: 90,
            verificationStatus: 'draft',
          },
        ],
      }),
    onSuccess: (res) => {
      setCreateOpen(false);
      setSelectedId(res.policyVersionId);
      setToast({ kind: 'ok', text: 'Kebijakan SLA baru dibuat dalam status Draft.' });
      refresh();
    },
    onError: (err) => setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal membuat kebijakan SLA' }),
  });

  if (policiesQuery.isLoading) {
    return <div className="h-64 animate-pulse-subtle rounded-md bg-neutral-200" />;
  }

  const activeRules = selected
    ? selected.status === 'draft' && draftRules && selected.policyVersionId === selectedId
      ? draftRules
      : selected.rules
    : [];

  return (
    <div className="space-y-4">
      {toast && (
        <div role={toast.kind === 'err' ? 'alert' : 'status'} className={`rounded-md border px-4 py-2.5 text-xs font-medium ${toast.kind === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`}>
          {toast.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-neutral-600">
          Versi kebijakan SLA yang sudah dipublikasikan/aktif bersifat tidak dapat diubah (immutable). Buat versi Draft baru untuk melakukan revisi.
        </p>
        <button
          type="button"
          onClick={() => {
            setNewCalId(calendarsQuery.data?.items[0]?.id || '');
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Buat Kebijakan SLA Baru
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Version Inventory List */}
        <aside className="space-y-2 rounded-md border border-neutral-200 bg-white p-3 lg:col-span-4">
          <h2 className="px-1 text-xs font-bold uppercase tracking-wide text-neutral-500">
            Inventaris Versi Kebijakan ({items.length})
          </h2>
          <div className="space-y-2">
            {items.map((pv) => {
              const isSel = selected?.policyVersionId === pv.policyVersionId;
              return (
                <button
                  key={pv.policyVersionId}
                  type="button"
                  onClick={() => selectPolicy(pv)}
                  className={`w-full rounded-md border p-3 text-left transition ${
                    isSel ? 'border-[var(--primary)] bg-[var(--primary-subtle)]' : 'border-neutral-200 hover:bg-neutral-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-neutral-900">
                        {pv.policyCode} · v{pv.versionNumber}
                      </div>
                      <div className="text-[11px] font-semibold text-neutral-700">{pv.municipalityName}</div>
                    </div>
                    <ResourceStatusBadge status={pv.status} />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-neutral-500">
                    <span>{pv.ruleCount} aturan · Efektif {pv.effectiveFrom}</span>
                    <span>{pv.activeInstances} instans SLA</span>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Version Detail & Rule Editor + Non-Mutating Preview */}
        <section className="space-y-4 lg:col-span-8">
          {selected && (
            <>
              <div className="rounded-md border border-neutral-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-100 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-bold text-neutral-900">
                        {selected.policyCode} — Versi {selected.versionNumber}
                      </h2>
                      <ResourceStatusBadge status={selected.status} />
                      {selected.status !== 'draft' && (
                        <span className="inline-flex items-center gap-1 rounded bg-neutral-100 px-2 py-0.5 text-[10.5px] font-semibold text-neutral-600">
                          <Lock className="h-3 w-3" /> Versi Terkunci (Imutabel)
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-neutral-600">
                      {selected.regulationNumber} · Pemda: <strong>{selected.municipalityName}</strong> · Diubah oleh: {selected.modifiedBy}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={cloneMut.isPending}
                      onClick={() => cloneMut.mutate(selected)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--primary)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--primary)] hover:bg-[var(--primary-subtle)]"
                    >
                      <CopyPlus className="h-3.5 w-3.5" /> Buat Versi Draft Baru
                    </button>
                    {(selected.status === 'draft' || selected.status === 'published') && (
                      <button
                        type="button"
                        onClick={() => setConfirmPublish(selected)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
                      >
                        <Send className="h-3.5 w-3.5" /> Publikasikan & Aktifkan
                      </button>
                    )}
                    {!selected.isActive && selected.status !== 'archived' && (
                      <button
                        type="button"
                        onClick={() => archiveMut.mutate(selected.policyVersionId)}
                        className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-700"
                      >
                        Arsipkan
                      </button>
                    )}
                  </div>
                </div>

                {/* Draft Version Metadata Controls */}
                {selected.status === 'draft' && (
                  <div className="mt-3 flex flex-wrap items-end gap-3 rounded-md border border-sky-200 bg-sky-50/50 p-3 text-xs">
                    <label className="block font-semibold text-neutral-700">
                      Kalender Kerja
                      <select
                        value={draftCalId || selected.calendarId}
                        onChange={(e) => setDraftCalId(e.target.value)}
                        className="mt-1 block rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        {(calendarsQuery.data?.items || []).map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </label>
                    <label className="block font-semibold text-neutral-700">
                      Tanggal Efektif
                      <input
                        type="date"
                        value={draftEffectiveFrom || selected.effectiveFrom}
                        onChange={(e) => setDraftEffectiveFrom(e.target.value)}
                        className="mt-1 block rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={saveDraftMut.isPending}
                      onClick={() => saveDraftMut.mutate()}
                      className="rounded-lg bg-[var(--primary)] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
                    >
                      {saveDraftMut.isPending ? 'Menyimpan...' : 'Simpan Draft'}
                    </button>
                  </div>
                )}

                {/* Rules Table */}
                <div className="mt-3 overflow-x-auto">
                  <table className="min-w-full divide-y divide-neutral-200 text-left text-xs">
                    <thead className="bg-neutral-50 text-[10.5px] font-bold uppercase text-neutral-500">
                      <tr>
                        <th className="px-3 py-2">Kode & Nama Aturan</th>
                        <th className="px-3 py-2">Tipe / Pemicu</th>
                        <th className="px-3 py-2">Durasi</th>
                        <th className="px-3 py-2">Ambang</th>
                        <th className="px-3 py-2">Dasar Hukum</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {activeRules.map((rl, idx) => (
                        <tr key={rl.ruleCode}>
                          <td className="px-3 py-2">
                            <div className="font-mono font-bold text-neutral-900">{rl.ruleCode}</div>
                            <div className="text-[11px] text-neutral-600">{rl.ruleName}</div>
                          </td>
                          <td className="px-3 py-2 text-[11px]">
                            <div>Tipe: <strong>{rl.complaintType}</strong></div>
                            <div className="text-neutral-500">{rl.startEvent}</div>
                          </td>
                          <td className="px-3 py-2">
                            {selected.status === 'draft' && draftRules ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  min={1}
                                  value={rl.durationValue}
                                  onChange={(e) => {
                                    const next = [...draftRules];
                                    next[idx] = { ...rl, durationValue: Math.max(1, Number(e.target.value) || 1) };
                                    setDraftRules(next);
                                  }}
                                  className="w-14 rounded border border-neutral-300 px-1.5 py-0.5 text-xs"
                                />
                                <select
                                  value={rl.timeUnit}
                                  onChange={(e) => {
                                    const next = [...draftRules];
                                    next[idx] = { ...rl, timeUnit: e.target.value as AdminSLARule['timeUnit'] };
                                    setDraftRules(next);
                                  }}
                                  className="rounded border border-neutral-300 px-1.5 py-0.5 text-xs"
                                >
                                  <option value="working_days">hari kerja</option>
                                  <option value="calendar_days">hari kalender</option>
                                  <option value="hours">jam</option>
                                </select>
                              </div>
                            ) : (
                              <span className="font-semibold text-[var(--primary)]">
                                {rl.durationValue} {rl.timeUnit}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px]">
                            {rl.warningThresholdPct}% / {rl.criticalThresholdPct}%
                          </td>
                          <td className="px-3 py-2 text-[11px]">
                            <div>{rl.articleReference}</div>
                            <ResourceStatusBadge status={rl.verificationStatus} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Non-Mutating Backend SLA Preview */}
              <div className="rounded-md border border-neutral-200 bg-white p-4">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-neutral-600">
                  <Calculator className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                  Pratinjau Perhitungan Batas Waktu SLA (Non-Mutasi Backend)
                </h3>
                <p className="mt-0.5 text-[11px] text-neutral-500">
                  Menggunakan mesin perhitungan SLA produksi dengan mempertimbangkan akhir pekan & hari libur kalender terpasang.
                </p>

                <div className="mt-3 flex flex-wrap items-end gap-2.5 text-xs">
                  <label className="block font-semibold text-neutral-700">
                    Waktu Masuk Hipotetis (WIB)
                    <input
                      type="datetime-local"
                      value={previewTime}
                      onChange={(e) => setPreviewTime(e.target.value)}
                      className="mt-1 block rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="block font-semibold text-neutral-700">
                    Tipe Pengaduan
                    <select
                      value={previewType}
                      onChange={(e) => setPreviewType(e.target.value)}
                      className="mt-1 block rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs"
                    >
                      <option value="non_oversight">Non-Pengawasan (Umum)</option>
                      <option value="oversight">Berkadar Pengawasan (APIP)</option>
                      <option value="normative">Normatif</option>
                      <option value="no_field_investigation">Tanpa Pemeriksaan Lapangan</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    disabled={previewMut.isPending}
                    onClick={() => previewMut.mutate()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
                  >
                    <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                    {previewMut.isPending ? 'Menghitung...' : 'Hitung Pratinjau'}
                  </button>
                </div>

                {previewResult && (
                  <div className="mt-3 space-y-2 rounded-md border border-[var(--primary-border)] bg-[var(--primary-subtle)] p-3 text-xs">
                    <div className="flex flex-wrap justify-between text-[11px] text-neutral-700">
                      <span>Masuk: <strong>{previewResult.submittedAtLocal}</strong></span>
                      <span>Kalender: <strong>{previewResult.calendarCode}</strong> ({previewResult.timezone})</span>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {previewResult.calculatedRules.map((cr) => (
                        <div key={cr.ruleCode} className="rounded-lg border border-neutral-200 bg-white p-2.5">
                          <div className="font-mono text-[11px] font-bold text-[var(--primary)]">{cr.ruleCode}</div>
                          <div className="text-xs font-semibold text-neutral-900">{cr.ruleName}</div>
                          <div className="mt-1 text-[11px] text-neutral-700">
                            Jatuh Tempo: <strong>{cr.dueAtLocal}</strong>
                          </div>
                          <div className="text-[10.5px] text-neutral-500">
                            {cr.durationValue} {cr.timeUnit} · {cr.articleReference}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Buat Kebijakan SLA Baru">
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); createPolicyMut.mutate(); }} className="w-full max-w-md rounded-lg border border-neutral-200 bg-white p-5 shadow-xl">
            <h2 className="text-sm font-bold text-neutral-900">Buat Kebijakan SLA Baru (Versi Draft)</h2>
            <div className="mt-3 space-y-2.5 text-xs">
              <label className="block font-semibold text-neutral-700">
                Pemerintah Daerah *
                <select value={newMunCode} onChange={(e) => setNewMunCode(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs">
                  {(munsQuery.data?.items || []).map((m) => (
                    <option key={m.code} value={m.code}>{m.code} — {m.name}</option>
                  ))}
                </select>
              </label>
              <label className="block font-semibold text-neutral-700">
                Kode Kebijakan *
                <input required value={newCode} onChange={(e) => setNewCode(e.target.value)} placeholder="Contoh: TNG-PERWALI-2026" className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs" />
              </label>
              <label className="block font-semibold text-neutral-700">
                Judul Regulasi *
                <input required value={newTitle} onChange={(e) => setNewTitle(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs" />
              </label>
              <label className="block font-semibold text-neutral-700">
                Nomor Peraturan *
                <input required value={newRegNum} onChange={(e) => setNewRegNum(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs" />
              </label>
              <label className="block font-semibold text-neutral-700">
                Kalender Kerja *
                <select value={newCalId} onChange={(e) => setNewCalId(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs">
                  {(calendarsQuery.data?.items || []).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </label>
              <label className="block font-semibold text-neutral-700">
                Tanggal Efektif *
                <input type="date" required value={newEffDate} onChange={(e) => setNewEffDate(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs" />
              </label>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-neutral-300 px-3.5 py-1.5 text-xs font-semibold">Batal</button>
              <button type="submit" disabled={createPolicyMut.isPending} className="rounded-lg bg-[var(--primary)] px-4 py-1.5 text-xs font-semibold text-white">Simpan Draft</button>
            </div>
          </form>
        </div>
      )}

      <AdministrativeConfirmationDialog
        open={Boolean(confirmPublish)}
        title="Publikasikan & Aktifkan Versi Kebijakan SLA"
        description={`Mengaktifkan ${confirmPublish?.policyCode} v${confirmPublish?.versionNumber} akan menggantikan versi aktif sebelumnya untuk pengaduan baru, tanpa mengubah tenggat pengaduan historis.`}
        confirmLabel="Publikasikan Sekarang"
        tone="primary"
        requireReason
        busy={publishMut.isPending}
        onCancel={() => setConfirmPublish(null)}
        onConfirm={(reason) => confirmPublish && publishMut.mutate({ id: confirmPublish.policyVersionId, reason })}
      />
    </div>
  );
}
