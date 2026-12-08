import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon, CalendarIcon, AlertTriangleFilledIcon } from '../icons/Icons';

const URGENCY_OPTIONS = [
  {
    value: 'normal',
    title: 'Normal',
    desc: 'Bisa menunggu antrean normal.',
  },
  {
    value: 'penting',
    title: 'Penting',
    desc: 'Perlu perhatian, tapi tidak harus segera.',
  },
  {
    value: 'mendesak',
    title: 'Mendesak',
    desc: 'Berdampak langsung dan perlu cepat dilihat.',
  },
];

const DEADLINE_OPTIONS = [
  { value: '24h', label: '24 jam' },
  { value: '3d', label: '3 hari' },
  { value: '7d', label: '7 hari' },
  { value: 'custom', label: 'Atur sendiri', hasIcon: true },
];

export function ReportUrgencySheet({
  isOpen,
  onClose,
  onConfirmSubmit,
  isSubmitting = false,
  isWhistleblower = false,
  isPublic = true,
}) {
  const [urgency, setUrgency] = useState('mendesak');
  const [deadline, setDeadline] = useState('24h');
  const [customDays, setCustomDays] = useState('5');
  const [isClosing, setIsClosing] = useState(false);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  if (!isOpen && !isClosing) return null;
  if (typeof document === 'undefined') return null;

  const handleSmoothClose = () => {
    if (isSubmitting) return;
    setIsClosing(true);
    setTimeout(() => {
      setIsClosing(false);
      onClose?.();
    }, 260);
  };

  const handleSubmitClick = () => {
    if (isSubmitting) return;
    const parsedDays = Math.max(1, Math.min(30, parseInt(customDays, 10) || 5));
    onConfirmSubmit?.({
      urgency,
      supportDeadline: deadline,
      customDays: deadline === 'custom' ? parsedDays : null,
    });
  };

  const sheetContent = (
    <div
      className={`sig-urgency-sheet-backdrop ${isClosing ? 'is-closing' : ''}`}
      onClick={handleSmoothClose}
    >
      <div
        className={`sig-urgency-sheet ${isClosing ? 'is-closing' : ''}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sig-urgency-sheet-title"
      >
        <button
          type="button"
          className="sig-urgency-sheet__close-btn"
          onClick={handleSmoothClose}
          disabled={isSubmitting}
          aria-label="Tutup popup"
        >
          <CloseIcon size={20} color="var(--text-secondary)" />
        </button>

        <div className="sig-urgency-sheet__header">
          <h2 id="sig-urgency-sheet-title" className="sig-urgency-sheet__title">
            Seberapa mendesak laporan ini?
          </h2>
          <p className="sig-urgency-sheet__subtitle">
            {isWhistleblower || !isPublic
              ? 'Laporan Anda dikirim secara privat ke instansi terkait dan dipantau melalui Riwayat.'
              : 'Laporan Anda akan tampil sebagai postingan publik. Warga lain bisa mendukungnya.'}
          </p>
        </div>

        <div className="sig-urgency-sheet__options" role="radiogroup" aria-label="Tingkat urgensi laporan">
          {URGENCY_OPTIONS.map((opt) => {
            const isSelected = urgency === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={isSelected}
                className={`sig-urgency-option ${isSelected ? 'is-selected' : ''}`}
                onClick={() => setUrgency(opt.value)}
                disabled={isSubmitting}
              >
                <span className={`sig-urgency-option__radio ${isSelected ? 'is-selected' : ''}`} aria-hidden="true">
                  {isSelected && <span className="sig-urgency-option__radio-dot" />}
                </span>
                <span className="sig-urgency-option__copy">
                  <strong>{opt.title}</strong>
                  <span>{opt.desc}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="sig-urgency-sheet__warning" role="note">
          <span className="sig-urgency-sheet__warning-icon">
            <AlertTriangleFilledIcon size={18} color="#ef4444" />
          </span>
          <p>
            Jika ada bahaya langsung bagi nyawa atau keselamatan, hubungi 112 lebih dulu.
          </p>
        </div>

        <div className="sig-urgency-sheet__deadline-section">
          <h3 className="sig-urgency-sheet__deadline-title">
            Batas waktu penggalangan dukungan
          </h3>
          <p className="sig-urgency-sheet__deadline-subtitle">
            Target dukungan dihitung sistem dari batas waktu yang Anda pilih.
          </p>

          <div className="sig-urgency-sheet__chips" role="radiogroup" aria-label="Batas waktu penggalangan dukungan">
            {DEADLINE_OPTIONS.map((opt) => {
              const isSelected = deadline === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={`sig-urgency-chip ${isSelected ? 'is-selected' : ''}`}
                  onClick={() => setDeadline(opt.value)}
                  disabled={isSubmitting}
                >
                  {opt.hasIcon && (
                    <CalendarIcon
                      size={14}
                      color={isSelected ? 'var(--teal-normal)' : 'var(--text-secondary)'}
                    />
                  )}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {deadline === 'custom' && (
            <div className="sig-urgency-sheet__custom-row">
              <label htmlFor="sig-custom-deadline-days">Durasi penggalangan (hari):</label>
              <input
                id="sig-custom-deadline-days"
                type="number"
                min={1}
                max={30}
                value={customDays}
                onChange={(e) => setCustomDays(e.target.value)}
                disabled={isSubmitting}
              />
              <span>hari</span>
            </div>
          )}
        </div>

        <div className="sig-urgency-sheet__footer">
          <button
            type="button"
            className="sig-urgency-sheet__submit-btn"
            onClick={handleSubmitClick}
            disabled={isSubmitting}
          >
            {isSubmitting
              ? 'Mengirim Resmi...'
              : isWhistleblower
                ? 'Kirim Laporan Whistleblower'
                : 'Laporkan dan posting'}
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(sheetContent, document.body);
}
