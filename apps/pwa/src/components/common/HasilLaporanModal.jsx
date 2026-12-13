import { useState } from 'react';
import { StatusBadge } from './Badge';
import { CalendarIcon, CloseIcon } from '../icons/Icons';
import { useAccessibleDialog } from '../../hooks/useAccessibleDialog';

export function HasilLaporanModal({
  isOpen,
  onClose,
  onConfirmComplete,
  onReportIssue,
  onPreviewAttachment,
  resolvedDate = 'DD-MM-YYYY',
  explanation = '',
  durationDays = null,
  agencyName = 'Instansi Terkait',
  attachments = [],
  alreadyConfirmed = false,
}) {
  const [showIssueInput, setShowIssueInput] = useState(false);
  const [issueNote, setIssueNote] = useState('');
  const dialogRef = useAccessibleDialog({ isOpen, onClose });

  if (!isOpen) return null;

  const displayAttachments = Array.isArray(attachments) ? attachments : [];

  return (
    <div
      className="sig-review-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sig-hasil-title"
    >
      <div ref={dialogRef} className="sig-hasil-page">
        <div className="sig-hasil-hero">
          <div className="sig-review-topbar">
            <button
              type="button"
              className="sig-review-close-btn"
              onClick={onClose}
              aria-label="Tutup hasil laporan"
            >
              <CloseIcon size={22} color="var(--text-secondary)" />
            </button>
          </div>

          <h1 id="sig-hasil-title" className="sig-hasil-heading">
            Hasil Laporan
          </h1>

          <div className="sig-hasil-date">
            <CalendarIcon size={14} color="var(--text-muted)" />
            <span>Selesai pada {resolvedDate}</span>
          </div>
        </div>

        <div className="sig-hasil-body">
          <div className="sig-hasil-card">
            <h2 className="sig-hasil-card__section-title">Penjelasan</h2>
            <p className="sig-hasil-card__desc">{explanation}</p>

            <div className="sig-hasil-metrics">
              <div className="sig-hasil-metric">
                <span className="sig-hasil-metric__label">Status Terakhir</span>
                <StatusBadge status="Selesai" />
              </div>
              {durationDays != null && (
                <div className="sig-hasil-metric">
                  <span className="sig-hasil-metric__label">Durasi Pengerjaan</span>
                  <strong className="sig-hasil-metric__val is-teal">{durationDays} hari</strong>
                </div>
              )}
              <div className="sig-hasil-metric">
                <span className="sig-hasil-metric__label">Lembaga</span>
                <strong className="sig-hasil-metric__val">{agencyName}</strong>
              </div>
            </div>

            {displayAttachments.length > 0 && (
              <>
                <div className="sig-review-divider" />

                <h2 className="sig-hasil-card__section-title">Lampiran</h2>
                <div className="sig-hasil-attachments">
                  {displayAttachments.map((att, idx) => (
                    <button
                      key={`${att.name}-${idx}`}
                      type="button"
                      className="sig-hasil-attachment-item"
                      onClick={() => onPreviewAttachment?.(idx, displayAttachments)}
                    >
                      <span className="sig-hasil-attachment-icon" aria-hidden="true">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="3" y="3" width="18" height="18" rx="3" />
                          <circle cx="8.5" cy="8.5" r="1.5" />
                          <polyline points="21 15 16 10 5 21" />
                        </svg>
                      </span>
                      <span className="sig-hasil-attachment-name">{att.name}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {showIssueInput && (
            <div className="sig-hasil-issue-box">
              <label htmlFor="sig-hasil-issue-note" className="sig-hasil-issue-box__label">
                Jelaskan ketidaksesuaian di lapangan
              </label>
              <textarea
                id="sig-hasil-issue-note"
                className="sig-review-textarea"
                rows={3}
                placeholder="Tulis kendala atau kondisi yang belum terselesaikan..."
                value={issueNote}
                onChange={(e) => setIssueNote(e.target.value)}
              />
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button
                  type="button"
                  className="sig-button sig-button--secondary sig-button--sm"
                  style={{ flex: 1 }}
                  onClick={() => setShowIssueInput(false)}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="sig-button sig-button--primary sig-button--sm"
                  style={{ flex: 1 }}
                  onClick={() => {
                    onReportIssue?.(issueNote.trim());
                    setShowIssueInput(false);
                    setIssueNote('');
                  }}
                >
                  Kirim Laporan Ketidaksesuaian
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="sig-hasil-bottom-bar">
          <button
            type="button"
            className="sig-riwayat-cta-btn"
            onClick={() => onConfirmComplete?.()}
          >
            {alreadyConfirmed ? 'Lanjutkan ke Penilaian' : 'Konfirmasi Selesai'}
          </button>
          <button
            type="button"
            className="sig-hasil-secondary-btn"
            onClick={() => setShowIssueInput((prev) => !prev)}
          >
            Terdapat Ketidaksesuaian
          </button>
        </div>
      </div>
    </div>
  );
}
