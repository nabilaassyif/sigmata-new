import { AlertTriangle, FileText, Flame, Image as ImageIcon, ThumbsUp, Users } from 'lucide-react';
import { lifecycleApi, type EvidenceRecord, type OperationalUrgencyLevel } from '../../api/lifecycle';

interface ComplaintSummaryPanelProps {
  complaintId: string;
  title: string;
  description: string;
  category?: string | null;
  suggestedCategory?: string | null;
  evidence: EvidenceRecord[];
  isPublic: boolean;
  upvoteCount?: number;
  corroborationCount?: number;
  urgencyLevel?: OperationalUrgencyLevel;
  onOpenEvidenceTab: () => void;
}

export function ComplaintSummaryPanel({
  complaintId,
  title,
  description,
  category,
  suggestedCategory,
  evidence,
  isPublic,
  upvoteCount = 0,
  corroborationCount = 0,
  urgencyLevel,
  onOpenEvidenceTab,
}: ComplaintSummaryPanelProps) {
  const imageThumbs = evidence.filter((ev) => ev.mimeType.startsWith('image/')).slice(0, 3);

  return (
    <section
      aria-label="Panel Ringkasan Laporan"
      className="flex flex-col justify-between rounded-md border border-neutral-200 bg-white p-3.5"
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-900">
            <FileText className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
            Ringkasan Laporan
          </h3>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {urgencyLevel === 'critical' || urgencyLevel === 'high' ? (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold ${
                  urgencyLevel === 'critical'
                    ? 'border-rose-300 bg-rose-50 text-rose-800'
                    : 'border-amber-300 bg-amber-50 text-amber-900'
                }`}
              >
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                {urgencyLevel === 'critical' ? 'Urgensi Kritis' : 'Urgensi Tinggi'}
              </span>
            ) : null}
          </div>
        </div>

        <div>
          {title && <div className="text-sm font-bold text-neutral-900">{title}</div>}
          <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-neutral-700">{description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
          <span className="rounded-md bg-[var(--surface-subtle)] px-2 py-0.5 font-medium text-neutral-700">
            Kategori:{' '}
            <strong className="text-neutral-900">
              {category || (suggestedCategory ? `Saran AI: ${suggestedCategory}` : 'Belum ditetapkan')}
            </strong>
          </span>
          {isPublic && (
            <>
              <span className="inline-flex items-center gap-1 rounded-md bg-neutral-100 px-2 py-0.5 font-semibold text-neutral-700">
                <ThumbsUp className="h-3 w-3 text-[var(--primary)]" aria-hidden="true" />
                {upvoteCount} Dukungan
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-neutral-100 px-2 py-0.5 font-semibold text-neutral-700">
                <Users className="h-3 w-3 text-[var(--primary)]" aria-hidden="true" />
                {corroborationCount} Koroborasi Warga
              </span>
              {(upvoteCount >= 10 || corroborationCount >= 3) && (
                <span className="inline-flex items-center gap-1 rounded-md bg-orange-50 px-2 py-0.5 font-semibold text-orange-800">
                  <Flame className="h-3 w-3" aria-hidden="true" /> Viral
                </span>
              )}
            </>
          )}
        </div>
      </div>

      {/* Evidence thumbnail strip */}
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-neutral-100 pt-2.5">
        <div className="flex items-center gap-1.5">
          {imageThumbs.length > 0 ? (
            imageThumbs.map((ev) => (
              <button
                key={ev.evidenceId}
                type="button"
                onClick={onOpenEvidenceTab}
                className="h-10 w-12 overflow-hidden rounded-md border border-neutral-200 hover:border-[var(--primary)]"
              >
                <img
                  src={lifecycleApi.evidenceUrl(complaintId, ev.evidenceId)}
                  alt={ev.fileName}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </button>
            ))
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] text-neutral-500">
              <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" /> Tidak ada pratinjau gambar
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenEvidenceTab}
          className="text-[11.5px] font-semibold text-[var(--primary)] hover:underline"
        >
          {evidence.length} Lampiran →
        </button>
      </div>
    </section>
  );
}
