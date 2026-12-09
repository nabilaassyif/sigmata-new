import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarIcon, CloseIcon, InfoCircleIcon, StarIcon } from '../icons/Icons';

function StarRatingInput({ value, onChange, label }) {
  const [hovered, setHovered] = useState(0);
  const activeCount = hovered || value;

  return (
    <div
      className="sig-review-stars"
      role="radiogroup"
      aria-label={label}
      onMouseLeave={() => setHovered(0)}
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const isFilled = star <= activeCount;
        return (
          <button
            key={star}
            type="button"
            className={`sig-review-star-btn ${isFilled ? 'is-filled' : ''}`}
            role="radio"
            aria-checked={value === star}
            aria-label={`${star} dari 5 bintang`}
            onMouseEnter={() => setHovered(star)}
            onClick={() => onChange(star)}
          >
            <StarIcon
              size={34}
              filled={isFilled}
              color={isFilled ? '#f59e0b' : '#cbd5e1'}
            />
          </button>
        );
      })}
    </div>
  );
}

export function RiwayatReviewModal({
  isOpen,
  onClose,
  onSubmit,
  officialNumber = '1234567890',
  resolvedDate = 'DD-MM-YYYY',
  agencyName = 'Nama Lembaga',
  agencyProfile = 'Melayani penanganan laporan masyarakat dan tindak lanjut operasional sesuai standar pelayanan publik daerah.',
  agencyLogo = null,
  durationDays = 8,
  initialReview = null,
}) {
  const [serviceRating, setServiceRating] = useState(() => initialReview?.serviceRating || 0);
  const [speedRating, setSpeedRating] = useState(() => initialReview?.speedRating || 0);
  const [comment, setComment] = useState(() => initialReview?.comment || '');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setIsClosing(false);
      setServiceRating(initialReview?.serviceRating || 0);
      setSpeedRating(initialReview?.speedRating || 0);
      setComment(initialReview?.comment || '');
      setErrorMsg('');
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen, initialReview]);

  if (!isOpen && !isClosing) return null;
  if (typeof document === 'undefined') return null;

  const handleSmoothClose = () => {
    if (submitting) return;
    setIsClosing(true);
    setTimeout(() => {
      setIsClosing(false);
      onClose?.();
    }, 260);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (serviceRating < 1 || speedRating < 1) {
      setErrorMsg('Mohon berikan penilaian bintang untuk kepuasan layanan dan kecepatan penanganan.');
      return;
    }
    setErrorMsg('');
    setSubmitting(true);
    try {
      await onSubmit?.({
        serviceRating,
        speedRating,
        comment: comment.trim(),
        submittedAt: new Date().toISOString(),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const sheetContent = (
    <div
      className={`sig-review-sheet-backdrop ${isClosing ? 'is-closing' : ''}`}
      onClick={handleSmoothClose}
    >
      <form
        className={`sig-review-sheet ${isClosing ? 'is-closing' : ''}`}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sig-review-title"
      >
        <div className="sig-review-sheet__scroll">
          <div className="sig-review-topbar">
            <button
              type="button"
              className="sig-review-close-btn"
              onClick={handleSmoothClose}
              aria-label="Tutup halaman penilaian"
              disabled={submitting}
            >
              <CloseIcon size={22} color="var(--text-secondary)" />
            </button>
          </div>

          <div className="sig-review-header">
            <h1 id="sig-review-title" className="sig-review-heading">
              Beri nilai kepada Lembaga yang Menangani Laporan
            </h1>

            <div className="sig-review-meta">
              <span>
                Laporan No. <strong>{officialNumber}</strong>
              </span>
              <span className="sig-review-meta__sep">|</span>
              <span className="sig-review-meta__date">
                <CalendarIcon size={14} color="var(--text-muted)" />
                <span>Selesai pada {resolvedDate}</span>
              </span>
            </div>
          </div>

          <div className="sig-review-card">
            <div className="sig-review-agency">
              <div className="sig-review-agency__avatar">
                {agencyLogo ? (
                  <img src={agencyLogo} alt={agencyName} />
                ) : (
                  <div className="sig-review-agency__placeholder" />
                )}
              </div>
              <div className="sig-review-agency__info">
                <h2 className="sig-review-agency__name">{agencyName}</h2>
                <p className="sig-review-agency__desc">{agencyProfile}</p>
              </div>
            </div>

            <div className="sig-review-divider" />

            <div className="sig-review-section">
              <h3 className="sig-review-question">Beri nilai untuk kepuasan layanan lembaga</h3>
              <StarRatingInput
                value={serviceRating}
                onChange={(val) => {
                  setServiceRating(val);
                  if (errorMsg) setErrorMsg('');
                }}
                label="Kepuasan layanan lembaga"
              />
            </div>

            <div className="sig-review-divider" />

            <div className="sig-review-section">
              <h3 className="sig-review-question">
                Beri nilai untuk kepuasan terhadap kecepatan penanganan laporan
              </h3>
              <p className="sig-review-duration">
                Durasi pengerjaan laporan: <strong>{durationDays} hari</strong>
              </p>
              <StarRatingInput
                value={speedRating}
                onChange={(val) => {
                  setSpeedRating(val);
                  if (errorMsg) setErrorMsg('');
                }}
                label="Kecepatan penanganan laporan"
              />

              <div className="sig-review-info-box">
                <InfoCircleIcon size={16} color="var(--teal-normal)" className="sig-review-info-box__icon" />
                <p>
                  Waktu respons dan kecepatan penanganan laporan dapat dipengaruhi oleh berbagai faktor,
                  seperti lalu lintas, cuaca, dsb.
                </p>
              </div>
            </div>

            <div className="sig-review-divider" />

            <div className="sig-review-section">
              <label htmlFor="sig-review-comment" className="sig-review-question">
                Apa yang ingin disampaikan terhadap kinerja lembaga dalam menangani laporan?
              </label>
              <textarea
                id="sig-review-comment"
                className="sig-review-textarea"
                rows={4}
                placeholder="Tulis di sini..."
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
            </div>

            {errorMsg && <p className="sig-review-error">{errorMsg}</p>}
          </div>
        </div>

        <div className="sig-review-footer">
          <button
            type="submit"
            className="sig-riwayat-cta-btn"
            disabled={submitting}
          >
            {submitting ? 'Mengirim Penilaian...' : initialReview ? 'Perbarui Penilaian' : 'Submit Penilaian'}
          </button>
        </div>
      </form>
    </div>
  );

  return createPortal(sheetContent, document.body);
}
