import { useState } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon, AlertTriangleFilledIcon } from '../icons/Icons';
import { useAccessibleDialog } from '../../hooks/useAccessibleDialog';

export function ReportUrgencySheet({
  isOpen,
  onClose,
  onConfirmSubmit,
  isSubmitting = false,
  isWhistleblower = false,
  isPublic = true,
  submitError = '',
}) {
  const [isClosing, setIsClosing] = useState(false);

  const handleSmoothClose = () => {
    if (isSubmitting) return;
    setIsClosing(true);
    setTimeout(() => {
      setIsClosing(false);
      onClose?.();
    }, 220);
  };

  const dialogRef = useAccessibleDialog({
    isOpen: isOpen && !isClosing,
    onClose: handleSmoothClose,
    closeOnEscape: !isSubmitting,
  });

  if (!isOpen && !isClosing) return null;
  if (typeof document === 'undefined') return null;

  const handleSubmitClick = () => {
    if (isSubmitting) return;
    onConfirmSubmit?.();
  };

  const sheetContent = (
    <div
      className={`sig-urgency-sheet-backdrop ${isClosing ? 'is-closing' : ''}`}
      onClick={handleSmoothClose}
    >
      <div
        ref={dialogRef}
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
          aria-label="Tutup konfirmasi pengiriman resmi"
        >
          <CloseIcon size={20} color="var(--text-secondary)" />
        </button>

        <div className="sig-urgency-sheet__header">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--teal-normal)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <polyline points="9 12 11 14 15 10" />
            </svg>
            <span style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: '0.04em', color: 'var(--teal-dark)', textTransform: 'uppercase' }}>
              Pengiriman Resmi SIGMATA
            </span>
          </div>
          <h2 id="sig-urgency-sheet-title" className="sig-urgency-sheet__title">
            Konfirmasi Pengiriman Resmi
          </h2>
          <p className="sig-urgency-sheet__subtitle">
            {isWhistleblower || !isPublic
              ? 'Laporan Anda dikirim secara privat ke instansi terkait dan dipantau melalui Riwayat.'
              : 'Laporan Anda akan tampil di beranda publik agar warga sekitar dalam radius 5 km dapat mendukungnya.'}
          </p>
        </div>

        <div
          style={{
            padding: '12px 14px',
            borderRadius: 12,
            border: '1px solid rgba(13, 148, 136, 0.35)',
            background: 'rgba(13, 148, 136, 0.08)',
            marginBottom: 12,
          }}
        >
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: 'var(--text-primary)', fontWeight: 600 }}>
            Setelah dikirim resmi, isi asli laporan dan foto bukti dikunci secara permanen dan tidak dapat diubah.
          </p>
          <p style={{ margin: '6px 0 0', fontSize: 12, lineHeight: 1.45, color: 'var(--text-secondary)' }}>
            Tenggat penanganan (SLA) akan mulai berjalan sesuai peraturan daerah, dan prioritas awal antrean dihitung otomatis oleh sistem.
          </p>
        </div>

        <div className="sig-urgency-sheet__warning" role="note">
          <span className="sig-urgency-sheet__warning-icon" aria-hidden="true">
            <AlertTriangleFilledIcon size={18} color="#ef4444" />
          </span>
          <p>
            Jika ada bahaya langsung bagi nyawa atau keselamatan, hubungi 112 lebih dulu.
          </p>
        </div>

        {submitError && (
          <div className="sig-urgency-sheet__error" role="alert">
            {submitError}
          </div>
        )}

        <div className="sig-urgency-sheet__footer" style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            className="sig-button sig-button--secondary sig-button--lg"
            style={{ flex: 1 }}
            onClick={handleSmoothClose}
            disabled={isSubmitting}
          >
            Batal
          </button>
          <button
            type="button"
            className="sig-urgency-sheet__submit-btn"
            style={{ flex: 2 }}
            onClick={handleSubmitClick}
            disabled={isSubmitting}
          >
            {isSubmitting
              ? 'Mengirim Resmi...'
              : isWhistleblower
                ? 'Kirim Laporan Whistleblower'
                : 'Ya, Kirim Resmi'}
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(sheetContent, document.body);
}
