import { useState } from 'react';
import {
  ArrowLeftIcon,
  ShareIcon,
  LocationPinIconSolid,
  UpvoteIcon,
  UploadTrayIcon,
  CloseIcon,
} from '../components/icons/Icons';
import { ImageViewerModal } from '../components/common/ImageViewerModal';
import { UpvoteBottomSheet } from '../components/common/UpvoteBottomSheet';
import { api } from '../api';

export function DetailLaporanPage({ report, onBack, onShowToast }) {
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [isUpvoteSheetOpen, setIsUpvoteSheetOpen] = useState(false);
  const [showConfirmUpvoteModal, setShowConfirmUpvoteModal] = useState(false);
  const [hasUpvoted, setHasUpvoted] = useState(Boolean(report?.viewerUpvoted));
  const [currentUpvotes, setCurrentUpvotes] = useState(
    report?.numericUpvotes || report?.initialUpvotes || report?.upvoteCount || (typeof report?.upvotes === 'number' ? report.upvotes : 852)
  );

  // Update Data form state
  const [updateNote, setUpdateNote] = useState('');
  const [updatePhotoPreview, setUpdatePhotoPreview] = useState(null);

  // Feedback form state
  const [rating, setRating] = useState(5);
  const [feedbackNote, setFeedbackNote] = useState('');

  // Timeline entries
  const [timelineUpdates, setTimelineUpdates] = useState([
    {
      id: 'step-1',
      title: 'Laporan Diterima',
      time: report?.date ? `${report.date}, 09:00 WIB` : '22 Nov 2026, 09:00 WIB',
      desc: 'Laporan warga berhasil dicatat dan masuk ke sistem Sigmata.',
      status: 'done',
    },
    {
      id: 'step-2',
      title: 'Verifikasi Data',
      time: report?.date ? `${report.date}, 11:30 WIB` : '22 Nov 2026, 11:30 WIB',
      desc: 'Admin dan sistem memvalidasi koordinat lokasi serta tingkat urgensi.',
      status: 'done',
    },
    {
      id: 'step-3',
      title: 'Dalam Penanganan',
      time: report?.date ? `${report.date}, 14:15 WIB` : '22 Nov 2026, 14:15 WIB',
      desc: 'Diteruskan ke dinas terkait. Petugas teknis sedang menangani di lapangan.',
      status: report?.status === 'Selesai' ? 'done' : 'in_progress',
    },
    {
      id: 'step-4',
      title: 'Selesai & Verifikasi Warga',
      time: report?.status === 'Selesai' ? '23 Nov 2026, 17:00 WIB' : 'Estimasi: 1-2 hari kerja',
      desc: report?.status === 'Selesai'
        ? 'Perbaikan telah diselesaikan oleh petugas. Silakan beri verifikasi ulasan.'
        : 'Menunggu konfirmasi perbaikan dari tim teknis.',
      status: report?.status === 'Selesai' ? 'done' : 'pending',
    },
  ]);

  const reportId = report?.id ? `ID-${String(report.id).padStart(8, '0')}` : 'ID-37482930';
  const category = report?.category || '[Kategori/Kata Kunci]';
  const locationText = report?.district && report?.city
    ? `${report.district}, ${report.city}`
    : report?.location || 'Kota Tangerang';
  const description = report?.description || 'Lorem ipsum dolor sit amet consectetur. Ideu iaculis ultricies eget imperdiet. Id nunc odio ornare dolor.';
  const targetUpvotes = 1000;
  const progressPercent = Math.min(100, Math.round((currentUpvotes / targetUpvotes) * 100));

  const handleConfirmUpvote = async () => {
    setShowConfirmUpvoteModal(false);
    if (!hasUpvoted) {
      setHasUpvoted(true);
      setCurrentUpvotes((prev) => prev + 1);
      try {
        if (report?.id) {
          await api.toggleUpvote(report.id);
        }
      } catch {
        // fallback
      }
      onShowToast?.('Upvote berhasil diberikan!');
    } else {
      onShowToast?.('Anda sudah memberikan upvote.');
    }
  };

  const handleShare = () => {
    if (navigator.share) {
      navigator.share({
        title: `Detail Laporan Sigmata #${reportId}`,
        text: `${category} - ${locationText}: ${description}`,
        url: window.location.href,
      }).catch(() => {});
    } else {
      navigator.clipboard?.writeText(window.location.href);
      onShowToast?.('Tautan laporan berhasil disalin!');
    }
  };

  const handlePhotoSelect = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      const url = URL.createObjectURL(file);
      setUpdatePhotoPreview(url);
    }
  };

  const handleSubmitUpdate = (e) => {
    e.preventDefault();
    if (!updateNote.trim() && !updatePhotoPreview) {
      alert('Mohon masukkan keterangan atau foto bukti.');
      return;
    }

    const newStep = {
      id: `update-${Date.now()}`,
      title: 'Update Data Warga',
      time: 'Baru saja',
      desc: updateNote || 'Warga melampirkan foto perkembangan terbaru di lokasi.',
      status: 'done',
      isUserUpdate: true,
      photo: updatePhotoPreview,
    };

    setTimelineUpdates((prev) => [newStep, ...prev]);
    setShowUpdateModal(false);
    setUpdateNote('');
    setUpdatePhotoPreview(null);
    onShowToast?.('Update data laporan berhasil dikirimkan!');
  };

  const handleSubmitFeedback = (e) => {
    e.preventDefault();
    setShowFeedbackModal(false);
    onShowToast?.(`Terima kasih! Verifikasi ${rating} bintang berhasil disimpan.`);
  };

  return (
    <div className="sig-detail-page">
      {/* Top Sticky Bar */}
      <header className="sig-detail-header">
        <button
          type="button"
          className="sig-detail-header__btn"
          onClick={onBack}
          aria-label="Kembali"
        >
          <ArrowLeftIcon size={20} color="#069494" />
        </button>
        <h1 className="sig-detail-header__title">Detail Post</h1>
        <button
          type="button"
          className="sig-detail-header__btn"
          onClick={handleShare}
          aria-label="Bagikan"
        >
          <ShareIcon size={18} color="#069494" />
        </button>
      </header>

      <main className="sig-detail-content">
        {/* Laporan ID & Date Banner */}
        <div className="sig-detail-meta-card">
          <div className="sig-detail-meta-row">
            <span className="sig-detail-id-label">Laporan ID:</span>
            <span className="sig-detail-id-val">#{reportId}</span>
          </div>
          <span className="sig-detail-date">
            Dibuat pada: {report?.timestamp || report?.date || '22 Nov 2026, 14:30 WIB'}
          </span>
        </div>

        {/* Complaint Summary Card */}
        <section className="sig-detail-card">
          <div className="sig-detail-card__top">
            <span className="sig-detail-category">[{category}]</span>
            <span className="sig-detail-urgency-badge">Penting</span>
          </div>

          <div className="sig-detail-location-row">
            <LocationPinIconSolid size={15} color="#069494" />
            <span className="sig-detail-location-text">{locationText}</span>
            <span className="sig-detail-status-pill">
              • {report?.status || 'Dalam Penanganan'}
            </span>
          </div>

          <p className="sig-detail-desc">{description}</p>

          {/* Media Thumbnail */}
          <div
            className="sig-detail-thumbnail"
            onClick={() => setIsViewerOpen(true)}
            role="button"
            tabIndex={0}
            title="Lihat foto lampiran"
          >
            {report?.image ? (
              <img src={report.image} alt="Foto laporan" />
            ) : (
              <div className="sig-detail-checkerboard" />
            )}
            <span className="sig-detail-thumbnail__hint">Ketuk untuk memperbesar foto</span>
          </div>

          {/* Upvote Urgency Target Meter */}
          <div
            className="sig-detail-upvote-wrap"
            onClick={() => setShowConfirmUpvoteModal(true)}
            role="button"
            tabIndex={0}
            title="Ketuk untuk konfirmasi upvote"
            style={{ cursor: 'pointer' }}
          >
            <div className="sig-detail-upvote-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <UpvoteIcon size={16} filled color="#069494" />
                <span className="sig-detail-upvote-count">Total Upvote: {currentUpvotes} / {targetUpvotes}</span>
              </div>
              <span className="sig-detail-upvote-pct">{progressPercent}%</span>
            </div>
            <div className="sig-detail-progress-track">
              <div
                className="sig-detail-progress-fill"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <span className="sig-detail-urgency-hint">
              Target urgensi menjadi <strong>Important ({targetUpvotes} upvote)</strong>
            </span>
            <button
              type="button"
              className="sig-button sig-button--primary"
              style={{
                marginTop: 8,
                width: '100%',
                height: 38,
                fontSize: 13,
                borderRadius: 999,
                fontWeight: 700,
                gap: 6,
              }}
              onClick={(e) => {
                e.stopPropagation();
                setShowConfirmUpvoteModal(true);
              }}
            >
              <UpvoteIcon size={16} filled color="#ffffff" />
              <span>{hasUpvoted ? 'Laporan Didukung ✓' : 'Dukung & Upvote Laporan Ini'}</span>
            </button>
          </div>
        </section>

        {/* Catatan / Tanggapan Petugas */}
        <section className="sig-detail-officer-box">
          <div className="sig-detail-officer-badge">Catatan Petugas</div>
          <p className="sig-detail-officer-text">
            Laporan telah diverifikasi oleh tim dinas terkait. Petugas teknis telah ditugaskan untuk melakukan investigasi fisik dan langkah perbaikan di lokasi.
          </p>
        </section>

        {/* Log Status Laporan (Interactive Timeline) */}
        <section className="sig-detail-timeline-card">
          <h2 className="sig-detail-timeline-title">Log Status Laporan</h2>
          <div className="sig-detail-timeline-list">
            {timelineUpdates.map((item, idx) => (
              <div key={item.id || idx} className={`sig-detail-timeline-item is-${item.status}`}>
                <div className="sig-detail-timeline-track">
                  <div className={`sig-detail-timeline-node is-${item.status}`}>
                    {item.status === 'done' ? (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    ) : item.status === 'in_progress' ? (
                      <div className="sig-detail-timeline-pulse" />
                    ) : (
                      <div className="sig-detail-timeline-dot" />
                    )}
                  </div>
                  {idx !== timelineUpdates.length - 1 && (
                    <div className="sig-detail-timeline-line" />
                  )}
                </div>

                <div className="sig-detail-timeline-body">
                  <div className="sig-detail-timeline-header">
                    <span className="sig-detail-timeline-item-title">{item.title}</span>
                    <span className="sig-detail-timeline-time">{item.time}</span>
                  </div>
                  <p className="sig-detail-timeline-desc">{item.desc}</p>
                  {item.photo && (
                    <div className="sig-detail-timeline-photo" onClick={() => setIsViewerOpen(true)}>
                      <img src={item.photo} alt="Bukti update warga" />
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Floating Bottom Actions */}
      <div className="sig-detail-bottom-actions">
        <button
          type="button"
          className="sig-button sig-button--secondary"
          style={{ flex: 1 }}
          onClick={() => setShowUpdateModal(true)}
        >
          Update Data
        </button>
        <button
          type="button"
          className="sig-button sig-button--primary"
          style={{ flex: 1.2 }}
          onClick={() => setShowFeedbackModal(true)}
        >
          Hasil & Verifikasi
        </button>
      </div>

      {/* Fullscreen Image Viewer Modal */}
      <ImageViewerModal
        isOpen={isViewerOpen}
        onClose={() => setIsViewerOpen(false)}
        images={report?.image ? [report.image] : ['placeholder']}
        initialIndex={0}
        title={`Dokumentasi: ${category}`}
        subtitle={locationText}
      />

      {/* Modal / Sheet Update Data */}
      {showUpdateModal && (
        <div className="sig-modal-backdrop" onClick={() => setShowUpdateModal(false)}>
          <div className="sig-modal sig-detail-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 className="sig-modal__title" style={{ margin: 0 }}>Update Data Laporan</h3>
              <button
                type="button"
                className="sig-pwa-banner__close"
                onClick={() => setShowUpdateModal(false)}
              >
                <CloseIcon size={16} color="#057676" />
              </button>
            </div>

            <p style={{ fontSize: '13px', color: '#64748b', marginBottom: 14 }}>
              Kirimkan keterangan atau foto bukti terbaru terkait kondisi di lokasi laporan Anda:
            </p>

            <form onSubmit={handleSubmitUpdate} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155' }}>
                  Keterangan Tambahan
                </label>
                <textarea
                  className="sig-form__textarea"
                  style={{
                    width: '100%',
                    minHeight: 80,
                    border: '1.5px solid #cbd5e1',
                    borderRadius: 12,
                    padding: 10,
                    marginTop: 6,
                    fontSize: 13,
                  }}
                  placeholder="Contoh: Petugas sudah tiba di lokasi dan sedang mulai pembersihan..."
                  value={updateNote}
                  onChange={(e) => setUpdateNote(e.target.value)}
                />
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155' }}>
                  Upload Foto Bukti Terbaru (Opsional)
                </label>
                <label className="sig-detail-upload-box">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoSelect}
                    style={{ display: 'none' }}
                  />
                  {updatePhotoPreview ? (
                    <div style={{ position: 'relative', width: '100%', height: 120 }}>
                      <img
                        src={updatePhotoPreview}
                        alt="Preview"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 8 }}
                      />
                      <span style={{ fontSize: 11, color: '#069494', fontWeight: 600, display: 'block', marginTop: 4 }}>
                        Ketuk untuk mengganti foto
                      </span>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '16px 0' }}>
                      <UploadTrayIcon size={24} color="#069494" />
                      <span style={{ fontSize: 12, fontWeight: 600, color: '#069494' }}>
                        Pilih foto dari galeri / kamera
                      </span>
                    </div>
                  )}
                </label>
              </div>

              <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
                <button
                  type="button"
                  className="sig-button sig-button--secondary"
                  style={{ flex: 1 }}
                  onClick={() => setShowUpdateModal(false)}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="sig-button sig-button--primary"
                  style={{ flex: 1 }}
                >
                  Kirim Data
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal / Sheet Hasil Laporan & Verifikasi Solusi */}
      {showFeedbackModal && (
        <div className="sig-modal-backdrop" onClick={() => setShowFeedbackModal(false)}>
          <div className="sig-modal sig-detail-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 className="sig-modal__title" style={{ margin: 0 }}>Hasil & Verifikasi Laporan</h3>
              <button
                type="button"
                className="sig-pwa-banner__close"
                onClick={() => setShowFeedbackModal(false)}
              >
                <CloseIcon size={16} color="#057676" />
              </button>
            </div>

            <div className="sig-detail-result-box">
              <span className="sig-detail-result-tag">Status Tindak Lanjut</span>
              <p style={{ fontSize: '13px', color: '#1e293b', margin: '4px 0 8px', fontWeight: 600 }}>
                {report?.status === 'Selesai' ? 'Pekerjaan Selesai Diverifikasi' : 'Tahap Pengerjaan Lapangan'}
              </p>
              <p style={{ fontSize: '12px', color: '#475569', lineHeight: 1.5 }}>
                Petugas telah melakukan perbaikan sesuai standar dinas terkait. Mohon berikan penilaian atas responsivitas dan kualitas penanganan.
              </p>
            </div>

            <form onSubmit={handleSubmitFeedback} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155' }}>
                  Beri Rating Kepuasan
                </label>
                <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      style={{
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        padding: 4,
                        color: star <= rating ? '#eab308' : '#cbd5e1',
                      }}
                    >
                      <svg width="24" height="24" viewBox="0 0 24 24" fill={star <= rating ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                      </svg>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155' }}>
                  Ulasan / Catatan Verifikasi
                </label>
                <textarea
                  className="sig-form__textarea"
                  style={{
                    width: '100%',
                    minHeight: 70,
                    border: '1.5px solid #cbd5e1',
                    borderRadius: 12,
                    padding: 10,
                    marginTop: 6,
                    fontSize: 13,
                  }}
                  placeholder="Tulis tanggapan atau evaluasi Anda..."
                  value={feedbackNote}
                  onChange={(e) => setFeedbackNote(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
                <button
                  type="button"
                  className="sig-button sig-button--secondary"
                  style={{ flex: 1 }}
                  onClick={() => {
                    setShowFeedbackModal(false);
                    onShowToast?.('Permintaan perbaikan solusi diajukan.');
                  }}
                >
                  Perbaiki Solusi
                </button>
                <button
                  type="submit"
                  className="sig-button sig-button--primary"
                  style={{ flex: 1.2 }}
                >
                  Verifikasi Selesai
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pop-up Konfirmasi Upvote (Matching Gambar Kedua) */}
      {showConfirmUpvoteModal && (
        <div className="sig-modal-backdrop" onClick={() => setShowConfirmUpvoteModal(false)}>
          <div className="sig-confirm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="sig-confirm-modal__header">
              <h3 className="sig-confirm-modal__title">
                Apakah Anda benar mengalami keluhan ini?
              </h3>
              <button
                type="button"
                className="sig-confirm-modal__close"
                onClick={() => setShowConfirmUpvoteModal(false)}
                aria-label="Tutup"
              >
                <CloseIcon size={16} color="var(--text-muted)" />
              </button>
            </div>
            <p className="sig-confirm-modal__body">
              Pastikan laporan ini benar terjadi di lokasi yang dilaporkan.
            </p>
            <div className="sig-confirm-modal__actions">
              <button
                type="button"
                className="sig-confirm-modal__btn"
                onClick={handleConfirmUpvote}
              >
                Ya, konfirmasi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upvote Bottom Sheet (Image 1) */}
      <UpvoteBottomSheet
        isOpen={isUpvoteSheetOpen}
        onClose={() => setIsUpvoteSheetOpen(false)}
        report={{
          id: report?.id,
          category,
          location: locationText,
          description,
          initialUpvotes: upvotesCount,
          images: report?.image ? [report.image] : null,
        }}
        onUpvote={() => {
          onShowToast?.('Upvote berhasil diberikan!');
        }}
      />
    </div>
  );
}
