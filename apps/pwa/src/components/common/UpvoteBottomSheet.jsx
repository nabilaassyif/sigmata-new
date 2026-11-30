import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon, LocationPinIconSolid } from '../icons/Icons';
import { ImageViewerModal } from './ImageViewerModal';
import { formatSlaCountdown } from '../../api';

function normalizeSheetItem(item) {
  const currentUpvotes =
    typeof item?.initialUpvotes === 'number'
      ? item.initialUpvotes
      : typeof item?.currentUpvotes === 'number'
        ? item.currentUpvotes
        : typeof item?.numericUpvotes === 'number'
          ? item.numericUpvotes
          : parseInt(String(item?.upvotes ?? '1').replace(/\D/g, ''), 10) || 1;
  const targetUpvotes = item?.targetUpvotes ?? Math.max(25, Math.ceil((currentUpvotes + 10) / 25) * 25);
  const slaInfo = formatSlaCountdown(item?.slaDueAt || null, item?.status || 'Dalam Proses', Date.now(), item?.slaSummary || null);
  return {
    id: item?.id,
    category: item?.category || 'LAPORAN WARGA',
    location: item?.location || ([item?.district, item?.city].filter(Boolean).join(', ') || 'Lokasi Warga'),
    status: item?.status || 'Dalam Proses',
    slaLabel: slaInfo.text,
    description: item?.description || '',
    currentUpvotes,
    targetUpvotes,
    viewerUpvoted: Boolean(item?.viewerUpvoted),
    image: item?.images?.[0] || item?.image || null,
  };
}

export function UpvoteBottomSheet({
  isOpen,
  onClose,
  report,
  reports = [],
  onUpvote,
}) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [upvotedIds, setUpvotedIds] = useState(new Set());
  const [expandedDesc, setExpandedDesc] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [isViewerOpen, setIsViewerOpen] = useState(false);

  const items = useMemo(() => {
    const source = [];
    if (report) source.push(report);
    for (const r of reports) {
      if (!r || (report?.id && r.id === report.id)) continue;
      source.push(r);
    }
    return source.map(normalizeSheetItem);
  }, [reports, report]);

  // Reset/sync currentIndex ONLY when sheet is opened or target report changes
  useEffect(() => {
    if (isOpen) {
      setIsClosing(false);
      setExpandedDesc(false);
      setIsViewerOpen(false);
      setUpvotedIds(new Set());
      setCurrentIndex(0);
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
      setIsViewerOpen(false);
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen, report?.id]);

  if ((!isOpen && !isClosing) || items.length === 0) return null;
  if (typeof document === 'undefined') return null;

  const currentItem = items[currentIndex % items.length] || items[0];
  const locallyUpvoted = upvotedIds.has(currentItem.id);
  const isItemUpvoted = Boolean(currentItem.viewerUpvoted) || locallyUpvoted;
  const numericCurrent =
    currentItem.currentUpvotes + (!currentItem.viewerUpvoted && locallyUpvoted ? 1 : 0);
  const targetLabel = currentItem.targetUpvotes;

  const handleSmoothClose = () => {
    setIsClosing(true);
    setTimeout(() => {
      setIsClosing(false);
      onClose?.();
    }, 260);
  };

  const handleNext = () => {
    if (items.length <= 1) {
      handleSmoothClose();
      return;
    }
    setExpandedDesc(false);
    setCurrentIndex((prev) => (prev + 1) % items.length);
  };

  const handleUpvoteClick = () => {
    if (isItemUpvoted) return;
    setUpvotedIds((prev) => new Set(prev).add(currentItem.id));
    onUpvote?.(currentItem.id);
    setTimeout(() => {
      if (items.length <= 1) {
        handleSmoothClose();
      } else {
        handleNext();
      }
    }, 320);
  };

  const viewerImages = currentItem.image
    ? Array.isArray(currentItem.image)
      ? currentItem.image
      : [currentItem.image]
    : ['placeholder'];

  const hasRenderablePhoto =
    typeof currentItem.image === 'string' &&
    (currentItem.image.startsWith('http') ||
      currentItem.image.startsWith('blob:') ||
      currentItem.image.startsWith('data:') ||
      currentItem.image.startsWith('/api/'));

  const sheetContent = (
    <div
      className={`sig-upvote-sheet-backdrop ${isClosing ? 'is-closing' : ''}`}
      onClick={handleSmoothClose}
    >
      <div
        className={`sig-upvote-sheet ${isClosing ? 'is-closing' : ''}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Bantu Orang di Sekitarmu Mendapatkan Perhatian"
      >
        <button
          type="button"
          className="sig-upvote-sheet__close-btn"
          onClick={handleSmoothClose}
          aria-label="Tutup popup"
        >
          <CloseIcon size={22} color="var(--text-secondary)" />
        </button>

        <div className="sig-upvote-sheet__header">
          <h2 className="sig-upvote-sheet__title">
            Bantu Orang di Sekitarmu<br />
            Mendapatkan Perhatian
          </h2>
          <p className="sig-upvote-sheet__subtitle">
            Dukung laporan publik sekitar agar mendapat prioritas penanganan
          </p>
        </div>

        <div className="sig-upvote-sheet__card">
          <div
            className="sig-upvote-sheet__media-box"
            onClick={(e) => {
              e.stopPropagation();
              setIsViewerOpen(true);
            }}
            role="button"
            tabIndex={0}
            title="Ketuk foto untuk melihat layar penuh"
            aria-label="Lihat foto layar penuh"
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.stopPropagation();
                setIsViewerOpen(true);
              }
            }}
          >
            {hasRenderablePhoto ? (
              <img
                src={currentItem.image}
                alt="Lampiran laporan"
                className="sig-upvote-sheet__img"
              />
            ) : (
              <div className="sig-upvote-sheet__checkerboard" />
            )}

            <div className="sig-upvote-sheet__media-zoom-badge">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
                <line x1="11" y1="8" x2="11" y2="14" />
                <line x1="8" y1="11" x2="14" y2="11" />
              </svg>
              <span>Perbesar Foto</span>
            </div>
          </div>

          <div className="sig-upvote-sheet__row-category">
            <span className="sig-upvote-sheet__category-text">
              [{currentItem.category}]
            </span>
            <span className="sig-upvote-sheet__countdown">
              {currentItem.slaLabel}
            </span>
          </div>

          <div className="sig-upvote-sheet__row-meta">
            <div className="sig-upvote-sheet__location-chip">
              <LocationPinIconSolid size={14} color="var(--teal-normal)" />
              <span>{currentItem.location}</span>
            </div>
            <div className="sig-upvote-sheet__status-badge">
              <span className="sig-upvote-sheet__status-dot" />
              <span>{currentItem.status}</span>
            </div>
          </div>

          <p className="sig-upvote-sheet__desc">
            {expandedDesc ? (
              <>
                {currentItem.description}
                <button
                  type="button"
                  className="sig-upvote-sheet__more-link"
                  onClick={() => setExpandedDesc(false)}
                >
                  {' '}Sembunyikan
                </button>
              </>
            ) : (
              <>
                {currentItem.description.length > 115
                  ? `${currentItem.description.slice(0, 115)}...`
                  : currentItem.description}
                {currentItem.description.length > 115 && (
                  <button
                    type="button"
                    className="sig-upvote-sheet__more-link"
                    onClick={() => setExpandedDesc(true)}
                  >
                    Lihat semua
                  </button>
                )}
              </>
            )}
          </p>

          <div className="sig-upvote-sheet__progress-wrap">
            <div className="sig-upvote-sheet__progress-track">
              <div
                className="sig-upvote-sheet__progress-fill"
                style={{
                  width: `${Math.min(100, Math.round((numericCurrent / targetLabel) * 100))}%`,
                }}
              />
            </div>
            <div className="sig-upvote-sheet__progress-labels">
              <div className="sig-upvote-sheet__progress-col">
                <span className="sig-upvote-sheet__metric-num">{numericCurrent}</span>
                <span className="sig-upvote-sheet__metric-label">Upvote terkumpul</span>
              </div>
              <div className="sig-upvote-sheet__progress-col sig-upvote-sheet__progress-col--right">
                <span className="sig-upvote-sheet__metric-num">{targetLabel}</span>
                <span className="sig-upvote-sheet__metric-label">
                  Target dukungan tahap berikutnya
                </span>
              </div>
            </div>
          </div>
        </div>

        {items.length > 1 && (
          <div className="sig-upvote-sheet__indicators">
            {items.map((item, idx) => (
              <button
                key={item.id || idx}
                type="button"
                className={`sig-upvote-sheet__dot ${
                  currentIndex % items.length === idx ? 'is-active' : ''
                }`}
                onClick={() => {
                  setExpandedDesc(false);
                  setCurrentIndex(idx);
                }}
                aria-label={`Pindah ke laporan ${idx + 1}`}
              />
            ))}
          </div>
        )}

        <div className="sig-upvote-sheet__actions">
          <button
            type="button"
            className="sig-upvote-sheet__btn-skip"
            onClick={handleNext}
          >
            {items.length > 1 ? 'Lewati' : 'Tutup'}
          </button>
          <button
            type="button"
            className={`sig-upvote-sheet__btn-upvote ${
              isItemUpvoted ? 'is-upvoted' : ''
            }`}
            disabled={isItemUpvoted}
            onClick={handleUpvoteClick}
          >
            {isItemUpvoted ? 'Sudah Di-upvote!' : 'Upvote!'}
          </button>
        </div>
      </div>

      <ImageViewerModal
        isOpen={isViewerOpen}
        onClose={() => setIsViewerOpen(false)}
        images={viewerImages}
        title={`Dokumentasi: ${currentItem.category}`}
        subtitle={currentItem.location}
      />
    </div>
  );

  return createPortal(sheetContent, document.body);
}
