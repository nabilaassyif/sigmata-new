import { useCallback, useEffect, useState } from 'react';

type RelatedComplaint = {
  complaintId: string;
  officialNumber: string;
  description: string;
  stage: string;
  sameReporter: boolean;
  distanceMeters?: number;
  similarity: number;
  linked: boolean;
  caseMember: boolean;
};
type DismissedComplaint = { complaintId: string; officialNumber: string; description: string };

type CaseEntry = {
  complaintId: string; officialNumber: string; kind: string; text: string; at: string;
  messageId?: string; canReview: boolean; included: boolean;
  attachments: Array<{ attachmentId?: string; evidenceId?: string; fileName: string; mimeType: string }>;
};

export function RelatedComplaints({ complaintId }: { complaintId: string }) {
  const [items, setItems] = useState<RelatedComplaint[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [loading, setLoading] = useState(true);
  const [similarityUnavailable, setSimilarityUnavailable] = useState(false);
  const [dismissed, setDismissed] = useState<DismissedComplaint[]>([]);
  const [timeline, setTimeline] = useState<CaseEntry[]>([]);
  const [cursor, setCursor] = useState<{ at: string; key: string } | null>(null);
  const [descriptions, setDescriptions] = useState<Record<string, string>>({});
  const url = `/api/v1/complaints/${encodeURIComponent(complaintId)}/related-complaints`;
  const load = useCallback(async () => {
    const [res, timelineRes, dismissedRes] = await Promise.all([fetch(url, { credentials: 'same-origin', cache: 'no-store' }), fetch(`/api/v1/complaints/${encodeURIComponent(complaintId)}/case-timeline`, { credentials: 'same-origin', cache: 'no-store' }), fetch(`/api/v1/complaints/${encodeURIComponent(complaintId)}/dismissed-related`, { credentials: 'same-origin', cache: 'no-store' })]);
    if (!res.ok || !timelineRes.ok || !dismissedRes.ok) throw new Error('Tidak dapat memuat laporan terkait.');
    const body = await res.json() as { complaints: RelatedComplaint[]; similarityUnavailable: boolean };
    const hidden = await dismissedRes.json() as { complaints: DismissedComplaint[] };
    const timelineBody = await timelineRes.json() as { timeline: CaseEntry[]; nextCursor: { at: string; key: string } | null };
    setItems(body.complaints);
    setSimilarityUnavailable(body.similarityUnavailable);
    setDismissed(hidden.complaints);
    setTimeline(timelineBody.timeline);
    setCursor(timelineBody.nextCursor);
    setDescriptions({});
  }, [url, complaintId]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setItems([]);
    load().catch(() => { if (active) setError('Tidak dapat memuat laporan terkait.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [load]);

  async function change(item: RelatedComplaint) {
    setBusy(item.complaintId);
    setError('');
    try {
      const res = await fetch(url, { method: item.linked ? 'DELETE' : 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ complaintId: item.complaintId }) });
      if (res.status === 409) throw new Error('Hapus pesan terpilih dari konteks AI sebelum memisahkan laporan ini.');
      if (!res.ok) throw new Error('Gagal menyimpan hubungan laporan. Coba lagi.');
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal menyimpan hubungan laporan. Coba lagi.'); }
    finally { setBusy(''); }
  }

  async function dismiss(item: DismissedComplaint, restore = false) {
    setBusy(item.complaintId); setError('');
    try {
      const res = await fetch(`/api/v1/complaints/${encodeURIComponent(complaintId)}/dismissed-related`, { method: restore ? 'DELETE' : 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ complaintId: item.complaintId }) });
      if (!res.ok) throw new Error('Tidak dapat memperbarui saran.');
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Tidak dapat memperbarui saran.'); }
    finally { setBusy(''); }
  }

  async function confirmRemaining() {
    const complaintIds = items.filter(item => !item.caseMember).map(item => item.complaintId);
    if (!complaintIds.length) return;
    setBusy('group'); setError('');
    try {
      const res = await fetch(`/api/v1/complaints/${encodeURIComponent(complaintId)}/related-group`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ complaintIds }) });
      if (!res.ok) throw new Error('Tidak dapat menghubungkan kelompok. Muat ulang dan coba lagi.');
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Tidak dapat menghubungkan kelompok.'); }
    finally { setBusy(''); }
  }

  async function reviewChat(entry: CaseEntry) {
    if (!entry.messageId) return;
    setBusy(entry.messageId);
    setError('');
    try {
      const res = await fetch(`/api/v1/complaints/${encodeURIComponent(complaintId)}/reviewed-chat`, { method: entry.included ? 'DELETE' : 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messageId: entry.messageId }) });
      if (!res.ok) throw new Error();
      await load();
    } catch { setError('Gagal memperbarui konteks AI. Coba lagi.'); }
    finally { setBusy(''); }
  }

  async function loadOlder() {
    if (!cursor) return;
    setBusy('older'); setError('');
    try {
      const params = new URLSearchParams({ beforeAt: cursor.at, beforeKey: cursor.key });
      const res = await fetch(`/api/v1/complaints/${encodeURIComponent(complaintId)}/case-timeline?${params}`, { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error();
      const body = await res.json() as { timeline: CaseEntry[]; nextCursor: { at: string; key: string } | null };
      setTimeline(current => [...current, ...body.timeline]); setCursor(body.nextCursor);
    } catch { setError('Gagal memuat pembaruan sebelumnya.'); }
    finally { setBusy(''); }
  }

  async function describeImage(entry: CaseEntry, att: CaseEntry['attachments'][number]) {
    const id = att.evidenceId || att.attachmentId;
    if (!id) return;
    setBusy(id); setError('');
    try {
      const res = await fetch(`/api/v1/complaints/${encodeURIComponent(entry.complaintId)}/image-description`, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(att.evidenceId ? { evidenceId: id } : { attachmentId: id }),
      });
      if (!res.ok) throw new Error('Deskripsi gambar belum tersedia.');
      const body = await res.json() as { caption: string };
      setDescriptions(current => ({ ...current, [id]: body.caption }));
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal memproses gambar.'); }
    finally { setBusy(''); }
  }

  return <section className="rounded-xl border border-neutral-200 bg-white p-4 space-y-3">
    <h2 className="font-semibold text-neutral-900">Laporan terkait</h2>
    <p className="text-sm text-neutral-600">Saran kelompok dibuat dari kemiripan teks dan lokasi atau pelapor. Saran belum menjadi kasus resmi; periksa sebelum menghubungkan. Setiap laporan dan SLA tetap terpisah.</p>
    <p className="text-xs text-neutral-600">Pemeriksaan ini memakai paling banyak 24 kandidat terbaru yang memenuhi lokasi atau pelapor; laporan lain mungkin belum tercakup.</p>
    {similarityUnavailable && <p role="status" className="text-sm text-amber-800">Saran kemiripan sementara tidak tersedia. Laporan yang sudah terhubung tetap ditampilkan.</p>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {!loading && items.some(item => !item.caseMember) && <button type="button" disabled={!!busy} onClick={() => void confirmRemaining()} className="rounded bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">Hubungkan semua saran tersisa ({items.filter(item => !item.caseMember).length})</button>}
    {loading ? <p className="text-sm">Memuat…</p> : items.length === 0 ? <p className="text-sm text-neutral-600">Belum ada laporan terkait atau saran yang cocok.</p> :
      <ul className="space-y-3">{items.map(item => <li key={item.complaintId} className="rounded-lg border border-neutral-200 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className="text-sm">{item.officialNumber || item.complaintId}</strong>
          <span className="text-xs text-neutral-600">{item.caseMember ? 'Satu kasus' : 'Saran kelompok sementara'} · {item.stage}</span>
        </div>
        <p className="mt-2 whitespace-pre-wrap text-sm">{item.description}</p>
        <p className="mt-2 text-xs text-neutral-600">{item.sameReporter ? 'Pelapor sama' : 'Pelapor berbeda'}{item.distanceMeters != null ? ` · ${Math.round(item.distanceMeters)} m` : ''}</p>
        <button type="button" disabled={!!busy} onClick={() => void change(item)} className="mt-2 rounded border border-teal-700 px-3 py-1 text-sm text-teal-800 disabled:opacity-50">{item.linked ? 'Lepaskan hubungan langsung' : item.caseMember ? 'Tambahkan hubungan langsung' : 'Hubungkan laporan'}</button>
        {!item.caseMember && <button type="button" disabled={!!busy} onClick={() => void dismiss(item)} className="ml-2 mt-2 rounded border border-neutral-400 px-3 py-1 text-sm disabled:opacity-50">Bukan laporan terkait</button>}
      </li>)}</ul>}
    {dismissed.length > 0 && <details><summary className="cursor-pointer text-sm text-neutral-700">Saran yang disembunyikan ({dismissed.length})</summary><ul className="mt-2 space-y-2">{dismissed.map(item => <li key={item.complaintId} className="rounded border border-neutral-200 p-2 text-sm"><strong>{item.officialNumber || item.complaintId}</strong><p>{item.description}</p><button type="button" disabled={!!busy} onClick={() => void dismiss(item, true)} className="mt-1 text-teal-700 underline disabled:opacity-50">Pulihkan saran</button></li>)}</ul></details>}
    <h3 className="pt-3 font-semibold text-neutral-900">Linimasa kasus</h3>
    <p className="text-xs text-neutral-600">Melepas satu hubungan mungkin tidak memisahkan laporan jika masih terhubung melalui laporan lain. Pesan warga yang dipilih disiapkan untuk klasifikasi ulang; jalankan klasifikasi ulang untuk menggunakannya.</p>
    <ol className="space-y-2">{timeline.map((entry, index) => <li key={`${entry.complaintId}-${entry.kind}-${entry.at}-${index}`} className="rounded-lg border border-neutral-200 p-3 text-sm">
      <p className="text-xs text-neutral-600">{entry.officialNumber || entry.complaintId} · {entry.kind} · {new Date(entry.at).toLocaleString('id-ID')}</p>
      {entry.text && <p className="mt-1 whitespace-pre-wrap">{entry.text}</p>}
      {entry.attachments.map((att, i) => {
        const id = att.evidenceId || att.attachmentId || '';
        return <div key={id || i} className="mt-2">
          <a className="mr-3 text-teal-700 underline" target="_blank" rel="noreferrer" href={att.evidenceId ? `/api/v1/complaints/${encodeURIComponent(entry.complaintId)}/evidence/${encodeURIComponent(att.evidenceId)}` : `/api/v1/complaints/${encodeURIComponent(entry.complaintId)}/messages/attachments/${encodeURIComponent(att.attachmentId || '')}`}>{att.fileName || 'Lampiran'}</a>
          {att.mimeType.startsWith('image/') && <button type="button" disabled={!!busy} onClick={() => void describeImage(entry, att)} className="rounded border border-teal-700 px-2 py-1 text-xs text-teal-800 disabled:opacity-50">{busy === id ? 'Memproses gambar…' : 'Deskripsikan gambar dengan AI'}</button>}
          {descriptions[id] && <p className="mt-1 text-xs text-neutral-700">Saran deskripsi (periksa gambar; tidak mengubah klasifikasi): {descriptions[id]}</p>}
        </div>;
      })}
      {entry.canReview && <button type="button" disabled={!!busy} onClick={() => void reviewChat(entry)} className="mt-2 block rounded border border-teal-700 px-3 py-1 text-sm text-teal-800 disabled:opacity-50">{entry.included ? 'Hapus dari konteks AI' : 'Gunakan untuk konteks AI'}</button>}
    </li>)}</ol>
    {cursor && <button type="button" disabled={!!busy} onClick={() => void loadOlder()} className="rounded border border-teal-700 px-3 py-1 text-sm text-teal-800 disabled:opacity-50">Muat pembaruan sebelumnya</button>}
  </section>;
}
