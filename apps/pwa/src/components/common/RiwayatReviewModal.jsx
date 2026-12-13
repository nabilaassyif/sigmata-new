import { useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarIcon, CloseIcon, InfoCircleIcon, StarIcon } from '../icons/Icons';
import { useAccessibleDialog } from '../../hooks/useAccessibleDialog';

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

function RiwayatReviewForm({
  onClose,
  onSubmit,
  officialNumber,
  resolvedDate,
  agencyName,
  agencyProfile,
  agencyLogo,
  durationDays,
  maxCommentLength,
  externalSubmitting,
  serverError,
}) {
  const [serviceRating, setServiceRating] = useState(0);
  const [speedRating, setSpeedRating] = useState(0);
  const [comment, setComment] = useState('');
  const [localError, setLocalError] = useState('');
  const [localSubmitting, setLocalSubmitting] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  const submitting = Boolean(externalSubmitting || localSubmitting);
  const errorMsg = localError || serverError || '';

  const handleSmoothClose = () => {
    if (submitting) return;
    setIsClosing(true);
    setTimeout(() => {
      setIsClosing(false);
      onClose?.();
    }, 220);
  };

  const dialogRef = useAccessibleDialog({
    isOpen: !isClosing,
    onClose: handleSmoothClose,
    closeOnEscape: !submitting,
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (serviceRating < 1 || speedRating < 1) {
      setLocalError('Mohon berikan penilaian bintang untuk kepuasan layanan dan kecepatan penanganan.');
      return;
    }
    const trimmed = comment.trim();
    if ([...trimmed].length > maxCommentLength) {
      setLocalError(`Komentar maksimal ${maxCommentLength} karakter.`);
      return;
    }
    setLocalError('');
    setLocalSubmitting(true);
    try {
      await onSubmit?.({
        serviceRating,
        speedRating,
        comment: trimmed,
      });
    } catch (err) {
      setLocalError(err?.message || 'Gagal mengirim penilaian kepuasan. Silakan coba lagi.');
    } finally {
      setLocalSubmitting(false);
    }
  };

  return (
    <div
      className={`sig-review-sheet-backdrop ${isClosing ? 'is-closing' : ''}`}
      onClick={handleSmoothClose}
    >
      <form
        ref={dialogRef}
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
                  if (localError) setLocalError('');
                }}
                label="Kepuasan layanan lembaga"
              />
            </div>

            <div className="sig-review-divider" />

            <div className="sig-review-section">
              <h3 className="sig-review-question">
                Beri nilai untuk kepuasan terhadap kecepatan penanganan laporan
              </h3>
              {durationDays != null && (
                <p className="sig-review-duration">
                  Durasi pengerjaan laporan: <strong>{durationDays} hari</strong>
                </p>
              )}
              <StarRatingInput
                value={speedRating}
                onChange={(val) => {
                  setSpeedRating(val);
                  if (localError) setLocalError('');
                }}
                label="Kecepatan penanganan laporan"
              />

              <div className="sig-review-info-box">
                <InfoCircleIcon size={16} color="var(--teal-normal)" className="sig-review-info-box__icon" />
                <p>
                  Penilaian ini hanya dapat dikirim satu kali dan bersifat permanen. Waktu respons dapat
                  dipengaruhi oleh kondisi lapangan.
                </p>
              </div>
            </div>

            <div className="sig-review-divider" />

            <div className="sig-review-section">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <label htmlFor="sig-review-comment" className="sig-review-question">
                  Apa yang ingin disampaikan terhadap kinerja lembaga dalam menangani laporan?
                </label>
                <span style={{ fontSize: 11, color: 'var(--text-secondary)', flexShrink: 0 }}>
                  {[...comment].length} / {maxCommentLength}
                </span>
              </div>
              <textarea
                id="sig-review-comment"
                className="sig-review-textarea"
                rows={4}
                maxLength={maxCommentLength}
                placeholder="Tulis di sini (hindari NIK atau nomor telepon pribadi)..."
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
            </div>

            {errorMsg && (
              <p className="sig-review-error" role="alert">
                {errorMsg}
              </p>
            )}
          </div>
        </div>

        <div className="sig-review-footer">
          <button
            type="submit"
            className="sig-riwayat-cta-btn"
            disabled={submitting}
          >
            {submitting ? 'Mengirim Penilaian...' : 'Kirim Penilaian'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function RiwayatReviewModal({
  isOpen,
  onClose,
  onSubmit,
  officialNumber = '-',
  resolvedDate = 'DD-MM-YYYY',
  agencyName = 'Instansi Terkait',
  agencyProfile = 'Melayani penanganan laporan masyarakat dan tindak lanjut operasional sesuai standar pelayanan publik daerah.',
  agencyLogo = null,
  durationDays = null,
  maxCommentLength = 2000,
  submitting = false,
  serverError = '',
}) {
  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <RiwayatReviewForm
      key={officialNumber}
      onClose={onClose}
      onSubmit={onSubmit}
      officialNumber={officialNumber}
      resolvedDate={resolvedDate}
      agencyName={agencyName}
      agencyProfile={agencyProfile}
      agencyLogo={agencyLogo}
      durationDays={durationDays}
      maxCommentLength={maxCommentLength}
      externalSubmitting={submitting}
      serverError={serverError}
    />,
    document.body
  );
}
