import { useState } from 'react';
import { Download, FileText, ImageOff, Lock, Maximize2, X } from 'lucide-react';
import { lifecycleApi, type EvidenceRecord } from '../../api/lifecycle';

interface ComplaintEvidenceGalleryProps {
  complaintId: string;
  evidence: EvidenceRecord[];
}

const SOURCE_LABELS: Record<EvidenceRecord['sourceType'], { title: string; badge: string }> = {
  original_submission: {
    title: 'Bukti Asli Pelapor (Tidak Dapat Diubah)',
    badge: 'Asli Terkunci',
  },
  rfi_response: {
    title: 'Lampiran Tambahan dari Respons RFI',
    badge: 'Lampiran RFI',
  },
  resolution_evidence: {
    title: 'Bukti Penyelesaian oleh OPD',
    badge: 'Bukti Penyelesaian',
  },
};

export function ComplaintEvidenceGallery({ complaintId, evidence }: ComplaintEvidenceGalleryProps) {
  const [lightboxItem, setLightboxItem] = useState<EvidenceRecord | null>(null);

  if (!evidence || evidence.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-neutral-300 bg-neutral-50 p-10 text-center">
        <ImageOff className="mb-2 h-6 w-6 text-neutral-400" aria-hidden="true" />
        <p className="text-sm font-semibold text-neutral-800">Tidak ada bukti atau lampiran tersedia</p>
        <p className="mt-1 text-xs text-neutral-500">
          Pelapor maupun petugas belum melampirkan berkas pendukung untuk laporan ini.
        </p>
      </div>
    );
  }

  const groups: EvidenceRecord['sourceType'][] = [
    'original_submission',
    'rfi_response',
    'resolution_evidence',
  ];

  return (
    <div className="space-y-5">
      {groups.map((groupKey) => {
        const groupItems = evidence.filter((ev) => ev.sourceType === groupKey);
        if (groupItems.length === 0) return null;
        const meta = SOURCE_LABELS[groupKey];

        return (
          <section key={groupKey} className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-900">
                {groupKey === 'original_submission' && <Lock className="h-3.5 w-3.5 text-neutral-500" />}
                {meta.title} ({groupItems.length})
              </h3>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {groupItems.map((ev) => {
                const url = lifecycleApi.evidenceUrl(complaintId, ev.evidenceId);
                const isImage = ev.mimeType.startsWith('image/');
                return (
                  <div
                    key={ev.evidenceId}
                    className="flex flex-col overflow-hidden rounded-md border border-neutral-200 bg-white"
                  >
                    {isImage ? (
                      <button
                        type="button"
                        onClick={() => setLightboxItem(ev)}
                        className="group relative h-36 w-full overflow-hidden bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                      >
                        <img
                          src={url}
                          alt={ev.fileName || meta.badge}
                          loading="lazy"
                          className="h-full w-full object-cover transition group-hover:scale-105"
                        />
                        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-black/65 px-2 py-0.5 text-[10.5px] font-semibold text-white">
                          <Maximize2 className="h-3 w-3" /> Perbesar
                        </span>
                      </button>
                    ) : (
                      <div className="flex h-36 flex-col items-center justify-center bg-neutral-50 p-3 text-xs font-semibold text-neutral-700">
                        <FileText className="mb-1.5 h-6 w-6 text-[var(--primary)]" />
                        <span className="uppercase">{ev.mimeType.split('/')[1] || 'Berkas'}</span>
                      </div>
                    )}

                    <div className="flex flex-1 flex-col justify-between gap-2 p-2.5 text-xs">
                      <div>
                        <div className="truncate font-semibold text-neutral-900">
                          {ev.fileName || 'Lampiran Pengaduan'}
                        </div>
                        <div className="mt-0.5 text-[11px] text-neutral-500">
                          {meta.badge} •{' '}
                          {ev.isOriginal
                            ? 'Asli'
                            : ev.sourceType === 'rfi_response'
                              ? ev.isAccepted
                                ? 'Diterima'
                                : 'Menunggu / Ditolak'
                              : 'Resmi OPD'}
                        </div>
                      </div>

                      <div className="flex items-center justify-between border-t border-neutral-100 pt-1.5 text-[11px]">
                        <span className="text-neutral-500">
                          {(ev.sizeBytes / 1024).toFixed(0)} KB
                        </span>
                        <a
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-[var(--primary)] hover:underline"
                        >
                          <Download className="h-3 w-3" /> Buka
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      {lightboxItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Pratinjau ${lightboxItem.fileName}`}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4"
          onClick={() => setLightboxItem(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-lg bg-white p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between gap-4 px-1">
              <span className="truncate text-xs font-bold text-neutral-900">
                {lightboxItem.fileName}
              </span>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                aria-label="Tutup pratinjau"
                className="rounded-lg border border-neutral-200 p-1 text-neutral-600 hover:bg-neutral-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={lifecycleApi.evidenceUrl(complaintId, lightboxItem.evidenceId)}
              alt={lightboxItem.fileName}
              className="max-h-[78vh] w-auto rounded-md object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
