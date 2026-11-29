import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon, LocationPinIconSolid } from '../icons/Icons';
import { ImageViewerModal } from './ImageViewerModal';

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

  // Recommendations carousel items (matching Image 1)
  const items = useMemo(() => {
    if (reports && reports.length > 0) return reports;
    return [
      {
        id: report?.id || 1,
        category: report?.category || '[Kategori/Kata Kunci]',
        location: report?.location || 'Lokasi',
        status: report?.status || '[Status laporan]',
        daysLeft: 'X',
        description:
          report?.description ||
          'Lorem ipsum dolor sit amet consectetur. Ideu iaculis ultricies eget imperdiet. Id nunc odio ornare d...Lihat semua',
        currentUpvotes: report?.initialUpvotes ?? report?.upvotes ?? 'XXX',
        targetUpvotes: report?.targetUpvotes ?? 'XXX',
        image: report?.images?.[0] || report?.image || null,
      },
      {
        id: 2,
        category: 'INFRASTRUKTUR JALAN',
        location: 'Kec. Cicendo, Kota Bandung',
        status: 'Dalam Peninjauan',
        daysLeft: 3,
        description:
          'Perbaikan lampu penerangan jalan umum dan marka jalan belum tuntas sejak pekan lalu. Warga mengharapkan penanganan segera.',
        currentUpvotes: 180,
        targetUpvotes: 250,
        image:
          'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=800&q=80',
      },
      {
        id: 3,
        category: 'PENERANGAN UMUM',
        location: 'Kec. Cipondoh, Tangerang',
        status: 'Menunggu Tindakan',
        daysLeft: 5,
        description:
          'Lampu PJU padam di sepanjang jalan lingkar barat, sangat gelap dan rawan kecelakaan di malam hari.',
        currentUpvotes: 95,
        targetUpvotes: 150,
        image:
          'https://images.unsplash.com/photo-1517649763962-0c623266ddc0?auto=format&fit=crop&w=800&q=80',
      },
    ];
  }, [reports, report]);

  // Reset/sync currentIndex ONLY when sheet is opened or target report changes
  useEffect(() => {
    if (isOpen) {
      setIsClosing(false);
      setExpandedDesc(false);
      setIsViewerOpen(false);
      if (report?.id) {
        const foundIdx = items.findIndex((it) => it.id === report.id);
        setCurrentIndex(foundIdx !== -1 ? foundIdx : 0);
      } else {
        setCurrentIndex(0);
      }
      // Lock body scroll while modal is active
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
      setIsViewerOpen(false);
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen, report?.id]); // Note: DO NOT include items to prevent resetting currentIndex on re-renders

  if (!isOpen && !isClosing) return null;
  if (typeof document === 'undefined') return null;

  const currentItem = items[currentIndex % items.length] || items[0];
  const isItemUpvoted = upvotedIds.has(currentItem.id);
  const numericCurrent =
    typeof currentItem.currentUpvotes === 'number'
      ? currentItem.currentUpvotes + (isItemUpvoted ? 1 : 0)
      : currentItem.currentUpvotes;
  const targetLabel = currentItem.targetUpvotes || 'XXX';

  const handleSmoothClose = () => {
    setIsClosing(true);
    setTimeout(() => {
      setIsClosing(false);
      onClose?.();
    }, 280);
  };

  const handleNext = () => {
    setExpandedDesc(false);
    setCurrentIndex((prev) => (prev + 1) % items.length);
  };

  const handleUpvoteClick = () => {
    if (!isItemUpvoted) {
      setUpvotedIds((prev) => new Set(prev).add(currentItem.id));
      onUpvote?.(currentItem.id);
    }
    setTimeout(() => {
      handleNext();
    }, 350);
  };

  const viewerImages = currentItem.image
    ? Array.isArray(currentItem.image)
      ? currentItem.image
      : [currentItem.image]
    : ['placeholder'];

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
        {/* Top Close Button (X in top right matching Image 1) */}
        <button
          type="button"
          className="sig-upvote-sheet__close-btn"
          onClick={handleSmoothClose}
          aria-label="Tutup popup"
        >
          <CloseIcon size={22} color="#64748b" />
        </button>

        {/* Header Text */}
        <div className="sig-upvote-sheet__header">
          <h2 className="sig-upvote-sheet__title">
            Bantu Orang di Sekitarmu<br />
            Mendapatkan Perhatian
          </h2>
          <p className="sig-upvote-sheet__subtitle">
            Kami memilih berdasarkan lokasimu saat ini
          </p>
        </div>

        {/* Central White Card (Exact replica of Image 1) */}
        <div className="sig-upvote-sheet__card">
          {/* Media / Checkerboard Transparent Container (Clickable -> Fullscreen) */}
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
            {currentItem.image &&
            typeof currentItem.image === 'string' &&
            (currentItem.image.startsWith('http') ||
              currentItem.image.startsWith('blob:') ||
              currentItem.image.startsWith('data:')) ? (
              <img
                src={currentItem.image}
                alt="Lampiran laporan"
                className="sig-upvote-sheet__img"
              />
            ) : (
              <div className="sig-upvote-sheet__checkerboard" />
            )}

            {/* Tap to expand hint badge */}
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

          {/* Category & Time Remaining */}
          <div className="sig-upvote-sheet__row-category">
            <span className="sig-upvote-sheet__category-text">
              [{currentItem.category || 'Kategori/Kata Kunci'}]
            </span>
            <span className="sig-upvote-sheet__countdown">
              {currentItem.daysLeft || 'X'} hari lagi
            </span>
          </div>

          {/* Location & Status Pill */}
          <div className="sig-upvote-sheet__row-meta">
            <div className="sig-upvote-sheet__location-chip">
              <LocationPinIconSolid size={14} color="#069494" />
              <span>{currentItem.location || 'Lokasi'}</span>
            </div>
            <div className="sig-upvote-sheet__status-badge">
              <span className="sig-upvote-sheet__status-dot" />
              <span>{currentItem.status || '[Status laporan]'}</span>
            </div>
          </div>

          {/* Description */}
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
                {currentItem.description?.length > 115
                  ? `${currentItem.description.slice(0, 115)}...`
                  : currentItem.description}
                {currentItem.description?.length > 115 && (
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

          {/* Progress Bar Urgensi */}
          <div className="sig-upvote-sheet__progress-wrap">
            <div className="sig-upvote-sheet__progress-track">
              <div
                className="sig-upvote-sheet__progress-fill"
                style={{
                  width:
                    typeof numericCurrent === 'number' &&
                    typeof targetLabel === 'number'
                      ? `${Math.min(
                          100,
                          Math.round((numericCurrent / targetLabel) * 100)
                        )}%`
                      : '54%',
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
                  Target urgensi menjadi <strong>Important</strong>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Carousel Indicators (Pill + Dots matching items length) */}
        <div className="sig-upvote-sheet__indicators">
          {items.map((_, idx) => (
            <button
              key={idx}
              type="button"
              className={`sig-upvote-sheet__dot ${
                (currentIndex % items.length) === idx ? 'is-active' : ''
              }`}
              onClick={() => {
                setExpandedDesc(false);
                setCurrentIndex(idx);
              }}
              aria-label={`Pindah ke rekomendasi ${idx + 1}`}
            />
          ))}
        </div>

        {/* Action Buttons: Lewati & Upvote! */}
        <div className="sig-upvote-sheet__actions">
          <button
            type="button"
            className="sig-upvote-sheet__btn-skip"
            onClick={handleNext}
          >
            Lewati
          </button>
          <button
            type="button"
            className={`sig-upvote-sheet__btn-upvote ${
              isItemUpvoted ? 'is-upvoted' : ''
            }`}
            onClick={handleUpvoteClick}
          >
            {isItemUpvoted ? 'Upvoted!' : 'Upvote!'}
          </button>
        </div>
      </div>

      {/* Fullscreen Photo Modal */}
      <ImageViewerModal
        isOpen={isViewerOpen}
        onClose={() => setIsViewerOpen(false)}
        images={viewerImages}
        title={currentItem.category ? `Dokumentasi: ${currentItem.category}` : 'Dokumentasi Laporan'}
        subtitle={currentItem.location || ''}
      />
    </div>
  );

  return createPortal(sheetContent, document.body);
}
