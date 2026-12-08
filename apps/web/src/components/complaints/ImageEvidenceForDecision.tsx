import { useEffect, useMemo, useState } from 'react';
import { lifecycleApi, type EvidenceRecord } from '../../api/lifecycle';

type Props = { complaintId: string; complaintText: string; evidence: EvidenceRecord[] };

// Photo descriptions are advisory evidence, not an agreement score or a routing decision.
export function ImageEvidenceForDecision({ complaintId, complaintText, evidence }: Props) {
  const photos = useMemo(() => evidence.filter(item =>
    item.mimeType.startsWith('image/') && (item.isOriginal || (item.sourceType === 'rfi_response' && item.isAccepted))
  ), [evidence]);
  const [selectedId, setSelectedId] = useState('');
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [review, setReview] = useState<{category: string; agency: string; confidence: number; reason: string; modelVersion: string} | null>(null);
  const [reviewError, setReviewError] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const photo = photos.find(item => item.evidenceId === selectedId) || photos[0];

  useEffect(() => {
    setSelectedId('');
    setCaption('');
    setError('');
    setReview(null);
    setReviewError('');
  }, [complaintId, complaintText]);

  async function reviewIndependently() {
    if (!photo || reviewBusy) return;
    setReviewBusy(true); setReview(null); setReviewError('');
    try {
      const response = await fetch(`/api/v1/complaints/${encodeURIComponent(complaintId)}/featherless-review`, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ evidenceId: photo.evidenceId }),
      });
      if (!response.ok) throw new Error('Analisis independen tidak tersedia untuk laporan ini.');
      const result = await response.json();
      if (!result.advisoryOnly) throw new Error('Hasil analisis tidak valid.');
      setReview(result);
    } catch (err) { setReviewError(err instanceof Error ? err.message : 'Analisis independen tidak tersedia.'); }
    finally { setReviewBusy(false); }
  }

  async function describe() {
    if (!photo || busy) return;
    setBusy(true);
    setError('');
    setCaption('');
    try {
      const response = await fetch(`/api/v1/complaints/${encodeURIComponent(complaintId)}/image-description`, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ evidenceId: photo.evidenceId }),
      });
      if (!response.ok) throw new Error('Deskripsi foto tidak tersedia. Keputusan tetap dapat dibuat secara manual.');
      const result = await response.json() as { caption?: string; advisoryOnly?: boolean };
      if (!result.advisoryOnly || !result.caption?.trim()) throw new Error('Deskripsi foto tidak tersedia. Keputusan tetap dapat dibuat secara manual.');
      setCaption(result.caption);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deskripsi foto tidak tersedia.');
    } finally { setBusy(false); }
  }

  return <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs space-y-2">
    <h3 className="font-bold text-neutral-900">Bukti untuk keputusan ini</h3>
    <p className="whitespace-pre-wrap text-neutral-700"><strong>Isi laporan:</strong> {complaintText}</p>
    {photo ? <>
      {photos.length > 1 && <label className="block text-neutral-700">Pilih foto
        <select value={photo.evidenceId} disabled={busy || reviewBusy} onChange={event => { setSelectedId(event.target.value); setCaption(''); setError(''); setReview(null); setReviewError(''); }} className="mt-1 block w-full rounded border border-neutral-300 bg-white p-2">
          {photos.map(item => <option key={item.evidenceId} value={item.evidenceId}>{item.fileName || (item.isOriginal ? 'Foto asli' : 'Foto RFI diterima')}</option>)}
        </select>
      </label>}
      <a href={lifecycleApi.evidenceUrl(complaintId, photo.evidenceId)} target="_blank" rel="noreferrer" className="block max-w-64">
        <img src={lifecycleApi.evidenceUrl(complaintId, photo.evidenceId)} alt={photo.fileName || 'Foto bukti pengaduan'} className="max-h-40 w-full rounded object-contain" />
      </a>
      <button type="button" disabled={busy} onClick={() => void describe()} className="rounded border border-indigo-700 px-3 py-1.5 font-semibold text-indigo-800 disabled:opacity-50">
        {busy ? 'Menganalisis foto…' : caption ? 'Analisis foto lagi' : 'Analisis foto dengan AI'}
      </button>
      {caption && <p><strong>Deskripsi foto AI:</strong> {caption}</p>}
      {error && <p role="alert" className="text-amber-800">{error}</p>}
      <div className="space-y-2 border-t border-neutral-200 pt-2">
        <p className="text-neutral-600">Analisis ini mengirim teks laporan dan foto terpilih ke layanan eksternal Featherless. Tersedia untuk laporan publik non-pengawasan.</p>
        <button type="button" disabled={reviewBusy} onClick={() => void reviewIndependently()} className="rounded border border-indigo-700 px-3 py-1.5 font-semibold text-indigo-800 disabled:opacity-50">
          {reviewBusy ? 'Menganalisis…' : 'Minta saran independen Featherless'}
        </button>
        {review && <div><p><strong>Saran Featherless ({review.modelVersion}):</strong></p><p>Kategori: {review.category || 'Tidak yakin'}</p><p>OPD: {review.agency || 'Tidak yakin'}</p><p>Skor model: {Math.round(review.confidence * 100)}% (bukan probabilitas terkalibrasi)</p><p>{review.reason}</p></div>}
        {reviewError && <p role="alert" className="text-amber-800">{reviewError}</p>}
      </div>
      <p className="text-neutral-600">Deskripsi foto adalah petunjuk; AI dapat melewatkan detail. Saran kategori dan OPD di atas berasal dari teks dan tidak otomatis diverifikasi oleh foto.</p>
    </> : <p className="text-neutral-600">Tidak ada foto asli atau foto RFI yang diterima. Foto percakapan tersedia di linimasa kasus.</p>}
  </div>;
}
