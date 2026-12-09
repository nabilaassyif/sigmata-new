import { useState } from 'react';
import { StatusBadge } from '../common/Badge';
import { ImageViewerModal } from '../common/ImageViewerModal';

function formatUpvoteDisplay(upvotes, numericUpvotes) {
  if (typeof numericUpvotes === 'number' && !Number.isNaN(numericUpvotes)) {
    return numericUpvotes.toLocaleString('id-ID');
  }
  const raw = String(upvotes || '0').replace(/\./g, '');
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isNaN(parsed)) {
    return parsed.toLocaleString('id-ID');
  }
  return upvotes || '0';
}

export function RiwayatCard({
  category = '[CATEGORY BY SYSTEM]',
  date = '22 Nov 2026',
  description = '',
  image = null,
  status = 'Dalam Proses',
  rawStatus = 'pending',
  timestamp = '',
  district = '[Kecamatan]',
  city = '[Kota]',
  upvotes = '1',
  numericUpvotes,
  onClick,
}) {
  const [isViewerOpen, setIsViewerOpen] = useState(false);

  const handleThumbnailClick = (e) => {
    e.stopPropagation();
    setIsViewerOpen(true);
  };

  const badgeVariant = rawStatus === 'rejected' || status === 'Ditolak' ? 'danger' : 'teal';
  const displayUpvotes = formatUpvoteDisplay(upvotes, numericUpvotes);

  return (
    <>
      <article className="sig-riwayat-card" onClick={onClick} style={{ cursor: 'pointer' }}>
        <div className="sig-riwayat-card__header">
          <span className="sig-riwayat-card__category">{category}</span>
          <span className="sig-riwayat-card__date">{date}</span>
        </div>

        <div className="sig-riwayat-card__body">
          <p className="sig-riwayat-card__desc">{description}</p>
          <div
            className="sig-riwayat-card__thumbnail"
            onClick={handleThumbnailClick}
            role="button"
            tabIndex={0}
            title="Ketuk untuk melihat ukuran penuh"
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                handleThumbnailClick(e);
              }
            }}
          >
            {image ? (
              <img src={image} alt="Dokumentasi laporan" />
            ) : (
              <div className="sig-riwayat-card__placeholder-img" />
            )}
          </div>
        </div>

        <div className="sig-riwayat-card__divider" />

        <div className="sig-riwayat-card__footer">
          <div className="sig-riwayat-card__status-col">
            <StatusBadge status={status} variant={badgeVariant} />
            <span className="sig-riwayat-card__time">{timestamp}</span>
          </div>

          <div className="sig-riwayat-card__location-col">
            <span className="sig-riwayat-card__district">
              {district}
              {city ? ',' : ''}
            </span>
            {city && <span className="sig-riwayat-card__city">{city}</span>}
          </div>

          <div className="sig-riwayat-card__upvote-col">
            <span className="sig-riwayat-card__upvote-count">{displayUpvotes}</span>
            <span className="sig-riwayat-card__upvote-label">Total Upvote</span>
          </div>
        </div>
      </article>

      <ImageViewerModal
        isOpen={isViewerOpen}
        onClose={() => setIsViewerOpen(false)}
        images={image ? [image] : ['placeholder']}
        initialIndex={0}
        title={`Dokumentasi: ${category}`}
        subtitle={`${district}${city ? `, ${city}` : ''}`}
      />
    </>
  );
}
