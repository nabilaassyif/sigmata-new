import { useCallback, useEffect, useRef, useState } from 'react';
import { Navbar } from '../components/common/Navbar';
import { Button } from '../components/common/Button';
import { UploadBox } from '../components/common/UploadBox';
import { Dropdown } from '../components/common/Dropdown';
import { AturanHukumPage } from './AturanHukumPage';
import { api } from '../api';
import {
  InfoCircleIcon,
  PencilEditIcon,
  MaximizeCornersIcon,
  MinimizeCornersIcon,
  ArrowUpRightIcon,
  CheckIcon,
} from '../components/icons/Icons';

const AUTOSAVE_DEBOUNCE_MS = 1200;

function formatSavedTime(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function InputLaporanPage({
  initialDraft = null,
  authorName = 'Warga',
  authorAvatarUrl = null,
  onClose,
  onSubmitSuccess,
  onSaveDraftSuccess,
  onDraftChanged,
  currentLocation = 'Cipondoh, Kota Tangerang',
  onChangeLocation,
  onShowToast,
}) {
  const [draftId, setDraftId] = useState(() => initialDraft?.draftId || null);
  const [draftVersion, setDraftVersion] = useState(() => initialDraft?.version || 1);
  const [saveState, setSaveState] = useState(() =>
    initialDraft ? 'saved' : 'idle'
  ); // idle | saving | saved | offline | conflict | error
  const [lastSavedAt, setLastSavedAt] = useState(() =>
    initialDraft?.updatedAt ? new Date(initialDraft.updatedAt).getTime() : null
  );

  const [reportType, setReportType] = useState(() =>
    initialDraft?.complaintType === 'oversight' ? 'whistleblower' : 'terbuka'
  );
  const [publishToFeed, setPublishToFeed] = useState(() =>
    initialDraft ? initialDraft.isPublic !== false : true
  );
  const [title, setTitle] = useState(() => initialDraft?.title || '');
  const [description, setDescription] = useState(() => initialDraft?.description || '');
  const [editDistrict, setEditDistrict] = useState(
    () => initialDraft?.district || (currentLocation.split(',')[0] || 'Cipondoh').trim()
  );
  const [editCity, setEditCity] = useState(
    () => initialDraft?.city || (currentLocation.split(',')[1] || 'Kota Tangerang').trim()
  );
  const [location, setLocation] = useState(() => {
    if (initialDraft?.district || initialDraft?.city) {
      return [initialDraft.district, initialDraft.city].filter(Boolean).join(', ');
    }
    return currentLocation;
  });
  const [coords, setCoords] = useState(() =>
    initialDraft?.latitude != null && initialDraft?.longitude != null
      ? { latitude: initialDraft.latitude, longitude: initialDraft.longitude }
      : null
  );
  const [images, setImages] = useState(() =>
    (initialDraft?.attachments || []).map((att) => ({
      attachmentId: att.attachmentId,
      name: att.fileName,
      url: api.draftAttachmentUrl(initialDraft.draftId, att.attachmentId),
      persisted: true,
    }))
  );

  const [isFullscreenTextarea, setIsFullscreenTextarea] = useState(false);
  const [statementAccepted, setStatementAccepted] = useState(false);
  const [showRulesPage, setShowRulesPage] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [showConfirmSubmitModal, setShowConfirmSubmitModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);

  const submitIdemKeyRef = useRef(crypto.randomUUID());
  const draftIdRef = useRef(draftId);
  const versionRef = useRef(draftVersion);
  const dirtyRef = useRef(false);
  const createPromiseRef = useRef(null);

  useEffect(() => {
    draftIdRef.current = draftId;
  }, [draftId]);

  useEffect(() => {
    versionRef.current = draftVersion;
  }, [draftVersion]);

  const reportTypes = [
    { value: 'terbuka', label: 'Laporan Umum' },
    { value: 'whistleblower', label: 'Whistleblower' },
  ];

  const isWhistleblower = reportType === 'whistleblower';
  const effectiveIsPublic = isWhistleblower ? false : publishToFeed;
  const maxChars = 5000;

  const ensureDraftCreated = useCallback(
    async (overrides = {}) => {
      if (draftIdRef.current) return draftIdRef.current;
      if (createPromiseRef.current) return createPromiseRef.current;

      const promise = (async () => {
        const created = await api.createDraft({
          title: overrides.title ?? title.trim(),
          description: overrides.description ?? description.trim(),
          district: overrides.district ?? editDistrict,
          city: overrides.city ?? editCity,
          latitude: coords?.latitude ?? null,
          longitude: coords?.longitude ?? null,
          isPublic: effectiveIsPublic,
          complaintType: isWhistleblower ? 'oversight' : 'non_oversight',
        });
        draftIdRef.current = created.draftId;
        versionRef.current = created.version;
        setDraftId(created.draftId);
        setDraftVersion(created.version);
        setLastSavedAt(Date.now());
        setSaveState('saved');
        onDraftChanged?.();
        return created.draftId;
      })();

      createPromiseRef.current = promise;
      try {
        return await promise;
      } finally {
        createPromiseRef.current = null;
      }
    },
    [title, description, editDistrict, editCity, coords, effectiveIsPublic, isWhistleblower, onDraftChanged]
  );

  const buildDraftPatchPayload = useCallback(
    (version) => ({
      version,
      title: title.trim(),
      description: description.trim(),
      district: editDistrict,
      city: editCity,
      latitude: coords?.latitude ?? null,
      longitude: coords?.longitude ?? null,
      clearCoords: coords == null,
      isPublic: effectiveIsPublic,
      complaintType: isWhistleblower ? 'oversight' : 'non_oversight',
    }),
    [title, description, editDistrict, editCity, coords, effectiveIsPublic, isWhistleblower]
  );

  const syncDraftVersion = useCallback(async (activeId, fallbackDelta = 0) => {
    if (!activeId) return;
    if (api.getDraft) {
      try {
        const latest = await api.getDraft(activeId);
        if (latest?.version != null) {
          versionRef.current = latest.version;
          setDraftVersion(latest.version);
          return;
        }
      } catch {
        // Fall through to local increment fallback
      }
    }
    if (fallbackDelta > 0) {
      const next = versionRef.current + fallbackDelta;
      versionRef.current = next;
      setDraftVersion(next);
    }
  }, []);

  const persistDraftNow = useCallback(async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSaveState('offline');
      const err = new Error('Offline — perubahan menunggu koneksi');
      err.isOffline = true;
      throw err;
    }

    setSaveState('saving');
    try {
      const hadExistingDraft = Boolean(draftIdRef.current);
      const activeId = await ensureDraftCreated();
      if (!hadExistingDraft) {
        dirtyRef.current = false;
        return { draftId: activeId, version: versionRef.current };
      }

      let updated;
      try {
        updated = await api.updateDraft(activeId, buildDraftPatchPayload(versionRef.current));
      } catch (err) {
        if (err?.status === 409 && api.getDraft) {
          const latest = await api.getDraft(activeId);
          versionRef.current = latest.version;
          setDraftVersion(latest.version);
          updated = await api.updateDraft(activeId, buildDraftPatchPayload(latest.version));
        } else {
          throw err;
        }
      }

      versionRef.current = updated.version;
      setDraftVersion(updated.version);
      setLastSavedAt(Date.now());
      setSaveState('saved');
      dirtyRef.current = false;
      onDraftChanged?.();
      return updated;
    } catch (err) {
      if (err?.status === 409) {
        setSaveState('conflict');
      } else if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setSaveState('offline');
      } else {
        setSaveState('error');
      }
      throw err;
    }
  }, [ensureDraftCreated, buildDraftPatchPayload, onDraftChanged]);

  // Debounced autosave for draft fields (never triggers SLA or inference!)
  useEffect(() => {
    if (!dirtyRef.current) return;
    if (!title.trim() && !description.trim() && !draftIdRef.current) return;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSaveState('offline');
      return;
    }

    const timer = setTimeout(() => {
      void persistDraftNow().catch(() => {
        // State already updated inside persistDraftNow
      });
    }, AUTOSAVE_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [title, description, editDistrict, editCity, coords, effectiveIsPublic, isWhistleblower, persistDraftNow]);

  const markDirty = () => {
    dirtyRef.current = true;
  };

  const handleAddImages = async (newImages) => {
    if (!newImages?.length) return;
    setIsUploadingAttachment(true);
    try {
      const activeId = await ensureDraftCreated();
      const uploaded = [];
      for (const item of newImages) {
        if (!item?.file) continue;
        const att = await api.uploadDraftAttachment(activeId, item.file);
        uploaded.push({
          attachmentId: att.attachmentId,
          name: att.fileName || item.name,
          url: item.url || api.draftAttachmentUrl(activeId, att.attachmentId),
          file: item.file,
          persisted: true,
        });
      }
      await syncDraftVersion(activeId, uploaded.length);
      setImages((prev) => [...prev, ...uploaded]);
      setLastSavedAt(Date.now());
      setSaveState('saved');
      onDraftChanged?.();
    } catch (err) {
      onShowToast?.(err?.message || 'Gagal mengunggah lampiran draf.');
    } finally {
      setIsUploadingAttachment(false);
    }
  };

  const handleRemoveImage = async (index) => {
    const target = images[index];
    setImages((prev) => prev.filter((_, i) => i !== index));
    if (target?.attachmentId && draftIdRef.current) {
      try {
        await api.deleteDraftAttachment(draftIdRef.current, target.attachmentId);
        await syncDraftVersion(draftIdRef.current, 1);
        onDraftChanged?.();
      } catch {
        // Ignore transient removal error
      }
    }
  };

  const handleSaveAsDraft = async () => {
    if (isSavingDraft || isSubmitting || isUploadingAttachment) return;
    if (!title.trim() && !description.trim() && images.length === 0) {
      onShowToast?.('Isi judul, deskripsi, atau unggah foto terlebih dahulu untuk menyimpan draf.');
      return;
    }
    setIsSavingDraft(true);
    try {
      await persistDraftNow();
      onShowToast?.('Draf tersimpan! Kamu dapat melanjutkannya kapan saja di halaman Riwayat.');
      if (onSaveDraftSuccess) {
        onSaveDraftSuccess();
      } else {
        onClose?.();
      }
    } catch (err) {
      onShowToast?.(err?.message || 'Gagal menyimpan draf laporan. Coba lagi.');
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleCloseForm = async () => {
    if (dirtyRef.current && (title.trim() || description.trim() || draftIdRef.current)) {
      try {
        await persistDraftNow();
      } catch {
        // Best-effort flush before closing
      }
    }
    onClose?.();
  };

  const handleDeleteDraft = async () => {
    if (!draftIdRef.current) {
      onClose?.();
      return;
    }
    if (!window.confirm('Hapus draf laporan ini secara permanen?')) return;
    try {
      await api.deleteDraft(draftIdRef.current);
      onDraftChanged?.();
      onShowToast?.('Draf laporan dihapus.');
      onClose?.();
    } catch (err) {
      alert(err?.message || 'Gagal menghapus draf.');
    }
  };

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      alert('Browser tidak mendukung geolocation.');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        markDirty();
        setCoords({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
        });
        setGpsLoading(false);
      },
      () => {
        setGpsLoading(false);
        alert('Gagal mengambil koordinat GPS. Pastikan izin lokasi diaktifkan.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handlePreSubmitValidation = () => {
    if (!description.trim()) {
      alert('Mohon isi deskripsi laporan terlebih dahulu.');
      return;
    }
    if (images.length === 0) {
      alert('Mohon unggah minimal 1 foto dokumentasi sebagai bukti laporan.');
      return;
    }
    if (!statementAccepted) {
      alert('Mohon centang pernyataan kebenaran informasi sebelum mengirim laporan.');
      return;
    }
    setShowConfirmSubmitModal(true);
  };

  const handleConfirmedSubmit = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const saved = await persistDraftNow();
      const activeId = saved?.draftId || draftIdRef.current;

      const submitted = await api.submitDraft(activeId, submitIdemKeyRef.current);
      setShowConfirmSubmitModal(false);
      onDraftChanged?.();

      const nowIso = new Date().toISOString();
      const newReport = {
        id: submitted.complaintId,
        officialNumber: submitted.officialNumber || '',
        title: title.trim(),
        category: 'MENUNGGU VERIFIKASI',
        location,
        district: editDistrict,
        city: editCity,
        description: description.trim(),
        effectiveDescription: description.trim(),
        username: isWhistleblower ? 'Whistleblower' : authorName,
        authorAvatarUrl: isWhistleblower ? null : authorAvatarUrl,
        isOwner: true,
        date: 'Baru saja',
        timestamp: Date.now(),
        initialUpvotes: 1,
        upvoteCount: 1,
        corroborationCount: 0,
        priorityScore: 2.38,
        slaDueAt: submitted.slaDueAt || null,
        slaSummary: submitted.slaSummary || null,
        viewerUpvoted: true,
        viewerCorroborated: false,
        image: images[0]?.url || null,
        images: images.map((img) => img.url),
        status: 'Menunggu Verifikasi',
        rawStatus: 'pending',
        workflowStage: submitted.workflowStage || 'pending_verification',
        effectiveContextVersion: submitted.effectiveContextVersion ?? 1,
        isPublic: effectiveIsPublic,
        events: [{ eventType: 'submitted', actor: 'citizen', details: {}, createdAt: nowIso }],
        corroborations: [],
      };
      onSubmitSuccess?.(newReport, effectiveIsPublic);
    } catch (error) {
      alert(error?.message || 'Gagal mengirim laporan resmi. Coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveLocation = () => {
    markDirty();
    if (editDistrict && editCity) {
      const formatted = `${editDistrict}, ${editCity}`;
      setLocation(formatted);
      onChangeLocation?.(formatted);
    }
    setShowLocationModal(false);
  };

  const renderAutosaveStatus = () => {
    if (saveState === 'saving') return 'Menyimpan draf otomatis...';
    if (saveState === 'offline') return 'Offline — perubahan menunggu koneksi';
    if (saveState === 'conflict') return 'Konflik versi draf — muat ulang draf';
    if (saveState === 'error') return 'Gagal menyimpan otomatis';
    if (saveState === 'saved' && lastSavedAt) return `Draf tersimpan otomatis • ${formatSavedTime(lastSavedAt)}`;
    return 'Mode Draf (belum memulai tenggat SLA resmi)';
  };

  if (showRulesPage) {
    return (
      <AturanHukumPage
        onBack={() => setShowRulesPage(false)}
        onUnderstand={() => setShowRulesPage(false)}
      />
    );
  }

  return (
    <div className={`sig-page sig-page--form ${isFullscreenTextarea ? 'is-fullscreen-editor' : ''}`}>
      <Navbar
        type="form"
        title={draftId ? 'Edit Draf Laporan' : 'Input Laporan'}
        onCloseClick={isFullscreenTextarea ? () => setIsFullscreenTextarea(false) : handleCloseForm}
        onHelpClick={() => setShowHelpModal(true)}
      />

      <main className="sig-page__content sig-form-content">
        {isFullscreenTextarea ? (
          <div className="sig-fullscreen-desc-wrap">
            <label className="sig-form__label">
              Deskripsi <span className="sig-form__req">*)</span>
            </label>
            <div className="sig-fullscreen-textarea-container">
              <textarea
                className="sig-fullscreen-textarea"
                placeholder="Ceritakan hal yang ingin kamu laporkan di sini..."
                value={description}
                maxLength={maxChars}
                onChange={(e) => {
                  markDirty();
                  setDescription(e.target.value);
                }}
                autoFocus
              />
              <div className="sig-form__textarea-footer">
                <span className="sig-form__char-count">
                  {description.length.toLocaleString('id-ID')}/{maxChars.toLocaleString('id-ID')} karakter
                </span>
                <button
                  type="button"
                  className="sig-form__expand-btn"
                  onClick={() => setIsFullscreenTextarea(false)}
                  aria-label="Kecilkan kolom deskripsi"
                >
                  <MinimizeCornersIcon size={18} color="var(--text-muted)" />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                padding: '8px 12px',
                borderRadius: 12,
                background: 'var(--bg-muted, rgba(13,148,136,0.08))',
                border: '1px solid var(--border-default)',
                marginBottom: 12,
                fontSize: 11.5,
              }}
            >
              <span style={{ color: saveState === 'conflict' || saveState === 'error' ? '#dc2626' : 'var(--text-secondary)', fontWeight: 600 }}>
                {renderAutosaveStatus()}
              </span>
              {draftId && (
                <button
                  type="button"
                  onClick={handleDeleteDraft}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#dc2626',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Hapus Draf
                </button>
              )}
            </div>

            <div className="sig-form__meta-split">
              <div className="sig-form__meta-col">
                <span className="sig-form__meta-label">Lapor sebagai</span>
                <div className="sig-form__select-with-info">
                  <Dropdown
                    options={reportTypes}
                    value={reportType}
                    onChange={(val) => {
                      markDirty();
                      setReportType(val);
                    }}
                    variant="pill"
                    size="sm"
                  />
                  {reportType === 'whistleblower' && (
                    <button
                      type="button"
                      className="sig-form__info-btn"
                      onClick={() => setShowInfoModal(true)}
                      aria-label="Info whistleblower"
                    >
                      <InfoCircleIcon size={16} color="var(--text-muted)" />
                    </button>
                  )}
                </div>
              </div>

              <div className="sig-form__meta-divider" />

              <div className="sig-form__meta-col">
                <span className="sig-form__meta-label">Lokasimu</span>
                <button
                  type="button"
                  className="sig-form__location-link"
                  onClick={() => setShowLocationModal(true)}
                >
                  <span className="sig-form__location-text">{location}</span>
                  <PencilEditIcon size={16} color="var(--teal-normal)" />
                </button>
                {coords && (
                  <span style={{ fontSize: '10px', color: 'var(--teal-dark)' }}>
                    GPS: {coords.latitude}, {coords.longitude}
                  </span>
                )}
              </div>
            </div>

            <div className="sig-form__field" style={{ marginBottom: 12 }}>
              <label className="sig-form__label" htmlFor="judul-input">
                Judul Singkat (Opsional)
              </label>
              <input
                id="judul-input"
                type="text"
                className="sig-form__textarea"
                style={{ minHeight: 'auto', padding: '10px 12px' }}
                placeholder="Contoh: Drainase tersumbat di Jl. Sudirman"
                value={title}
                maxLength={200}
                onChange={(e) => {
                  markDirty();
                  setTitle(e.target.value);
                }}
              />
            </div>

            <div className="sig-form__field">
              <label className="sig-form__label" htmlFor="deskripsi-input">
                Deskripsi <span className="sig-form__req">*)</span>
              </label>
              <div className="sig-form__textarea-wrap">
                <textarea
                  id="deskripsi-input"
                  className="sig-form__textarea"
                  placeholder="Ceritakan hal yang ingin kamu laporkan di sini..."
                  value={description}
                  maxLength={maxChars}
                  rows={8}
                  onChange={(e) => {
                    markDirty();
                    setDescription(e.target.value);
                  }}
                />
                <div className="sig-form__textarea-footer">
                  <span className="sig-form__char-count">
                    {description.length.toLocaleString('id-ID')}/{maxChars.toLocaleString('id-ID')} karakter
                  </span>
                  <button
                    type="button"
                    className="sig-form__expand-btn"
                    onClick={() => setIsFullscreenTextarea(true)}
                    aria-label="Perbesar kolom deskripsi ke layar penuh"
                  >
                    <MaximizeCornersIcon size={18} color="var(--text-muted)" />
                  </button>
                </div>
              </div>
            </div>

            <div className="sig-form__field">
              <label className="sig-form__label">
                Upload Dokumentasi (Bukti Foto Wajib) <span className="sig-form__req">*)</span>
              </label>
              <UploadBox
                images={images}
                onAddImages={handleAddImages}
                onRemoveImage={handleRemoveImage}
              />
              {isUploadingAttachment && (
                <p style={{ fontSize: '11.5px', color: 'var(--teal-normal)', marginTop: '6px' }}>
                  Mengunggah foto ke draf...
                </p>
              )}
              {images.length === 0 && !isUploadingAttachment && (
                <p style={{ fontSize: '11.5px', color: '#dc2626', marginTop: '6px', fontWeight: 500 }}>
                  * Dokumentasi foto wajib dilampirkan agar laporan dapat diproses dan diteruskan.
                </p>
              )}
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={effectiveIsPublic}
              disabled={isWhistleblower}
              className={`sig-visibility-toggle ${effectiveIsPublic ? 'is-checked' : ''} ${isWhistleblower ? 'is-locked' : ''}`}
              onClick={() => {
                if (!isWhistleblower) {
                  markDirty();
                  setPublishToFeed((prev) => !prev);
                }
              }}
            >
              <span className="sig-visibility-toggle__copy">
                <strong>Tampilkan di Beranda Publik</strong>
                <small>
                  {isWhistleblower
                    ? 'Laporan whistleblower selalu bersifat rahasia dan tidak ditampilkan di beranda publik.'
                    : effectiveIsPublic
                      ? 'Warga sekitar dalam radius 5 km dapat mendukung & mengonfirmasi laporan ini.'
                      : 'Laporan hanya dikirim ke instansi terkait dan dipantau di Riwayat milikmu.'}
                </small>
              </span>
              <span className={`sig-switch ${effectiveIsPublic ? 'is-on' : ''}`} aria-hidden="true">
                <span className="sig-switch__thumb" />
              </span>
            </button>

            <div className={`sig-statement-card ${statementAccepted ? 'is-accepted' : ''}`}>
              <div className="sig-statement-card__title">
                Pernyataan <span className="sig-form__req">*)</span>
              </div>

              <label className="sig-statement-card__row">
                <input
                  type="checkbox"
                  className="sig-statement-card__native-checkbox"
                  checked={statementAccepted}
                  onChange={(e) => setStatementAccepted(e.target.checked)}
                />
                <span className={`sig-statement-card__checkbox ${statementAccepted ? 'is-checked' : ''}`} aria-hidden="true">
                  {statementAccepted && <CheckIcon size={12} color="#ffffff" />}
                </span>
                <span className="sig-statement-card__copy">
                  <span className="sig-statement-card__main-text">
                    Saya menyatakan bahwa informasi yang saya tulis dan lampirkan di atas adalah hal yang benar terjadi.
                  </span>
                  <span className="sig-statement-card__subtext">
                    Laporan yang sengaja dipalsukan dapat berkonsekuensi hukum!
                  </span>
                  <button
                    type="button"
                    className="sig-statement-card__link"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setShowRulesPage(true);
                    }}
                  >
                    <span>Lihat aturannya</span>
                    <ArrowUpRightIcon size={13} />
                  </button>
                </span>
              </label>
            </div>

            <div className="sig-form__actions">
              <Button
                variant="secondary"
                size="lg"
                fullWidth
                disabled={
                  isSubmitting ||
                  isSavingDraft ||
                  isUploadingAttachment ||
                  (!title.trim() && !description.trim() && images.length === 0)
                }
                onClick={handleSaveAsDraft}
              >
                {isSavingDraft ? 'Menyimpan Draf...' : 'Simpan sebagai Draf'}
              </Button>
              <Button
                variant="primary"
                size="lg"
                fullWidth
                disabled={
                  isSubmitting ||
                  isSavingDraft ||
                  isUploadingAttachment ||
                  images.length === 0 ||
                  !description.trim() ||
                  !statementAccepted
                }
                onClick={handlePreSubmitValidation}
              >
                {isSubmitting
                  ? 'Mengirim Resmi...'
                  : isWhistleblower
                    ? 'Kirim Laporan Whistleblower'
                    : 'Kirim Laporan Resmi'}
              </Button>
            </div>
          </>
        )}
      </main>

      {showConfirmSubmitModal && (
        <div className="sig-modal-backdrop" onClick={() => !isSubmitting && setShowConfirmSubmitModal(false)}>
          <div className="sig-modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="sig-modal__title">Konfirmasi Pengiriman Resmi</h3>
            <p className="sig-modal__body" style={{ lineHeight: 1.5 }}>
              Setelah dikirim, <strong>isi laporan asli dan foto bukti dikunci secara permanen</strong> dan tidak
              dapat diedit secara bebas untuk menjaga integritas audit pemerintahan.
              <br />
              <br />
              Tambahan informasi atau koreksi lokasi setelah pengiriman hanya dapat diberikan melalui{' '}
              <strong>Permintaan Informasi (RFI)</strong> resmi dari petugas.
            </p>
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <Button
                variant="secondary"
                size="md"
                fullWidth
                disabled={isSubmitting}
                onClick={() => setShowConfirmSubmitModal(false)}
              >
                Periksa Kembali
              </Button>
              <Button
                variant="primary"
                size="md"
                fullWidth
                disabled={isSubmitting}
                onClick={handleConfirmedSubmit}
              >
                {isSubmitting ? 'Memproses...' : 'Ya, Kirim Permanen'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {showInfoModal && (
        <div className="sig-modal-backdrop" onClick={() => setShowInfoModal(false)}>
          <div className="sig-modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="sig-modal__title">Mode Whistleblower</h3>
            <p className="sig-modal__body">
              Identitas pribadi Anda terlindungi sepenuhnya dan tidak akan ditampilkan ke publik.
              Laporan Anda tetap dapat ditindaklanjuti secara resmi oleh tim verifikator.
            </p>
            <Button variant="primary" size="md" fullWidth onClick={() => setShowInfoModal(false)}>
              Mengerti
            </Button>
          </div>
        </div>
      )}

      {showHelpModal && (
        <div className="sig-modal-backdrop" onClick={() => setShowHelpModal(false)}>
          <div className="sig-modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="sig-modal__title">Panduan Input Laporan &amp; Draf</h3>
            <p className="sig-modal__body">
              1. <strong>Simpan Otomatis</strong>: Perubahan disimpan otomatis sebagai draf tanpa memulai SLA resmi.<br />
              2. <strong>Lokasimu</strong>: Pastikan lokasi dan GPS sesuai kejadian.<br />
              3. <strong>Dokumentasi (Wajib)</strong>: Unggah minimal 1 foto bukti berformat JPG/PNG.<br />
              4. <strong>Kirim Resmi</strong>: Setelah dikirim, isi asli laporan bersifat permanen (immutable).
            </p>
            <Button variant="primary" size="md" fullWidth onClick={() => setShowHelpModal(false)}>
              Tutup
            </Button>
          </div>
        </div>
      )}

      {showLocationModal && (
        <div className="sig-modal-backdrop" onClick={() => setShowLocationModal(false)}>
          <div className="sig-modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="sig-modal__title">Ubah Lokasi Laporan</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', margin: '14px 0' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)' }}>Kecamatan</label>
                <input
                  type="text"
                  className="sig-search-header__input"
                  style={{ border: '1px solid var(--border-default)', padding: '8px 12px', borderRadius: '8px', width: '100%', marginTop: '4px' }}
                  value={editDistrict}
                  onChange={(e) => setEditDistrict(e.target.value)}
                  placeholder="Contoh: Cipondoh"
                />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)' }}>Kota</label>
                <input
                  type="text"
                  className="sig-search-header__input"
                  style={{ border: '1px solid var(--border-default)', padding: '8px 12px', borderRadius: '8px', width: '100%', marginTop: '4px' }}
                  value={editCity}
                  onChange={(e) => setEditCity(e.target.value)}
                  placeholder="Contoh: Kota Tangerang"
                />
              </div>
              <button
                type="button"
                className="sig-button sig-button--secondary sig-button--sm"
                onClick={handleCaptureGps}
                disabled={gpsLoading}
              >
                {gpsLoading ? 'Mengambil GPS...' : coords ? `GPS Terpasang (${coords.latitude}, ${coords.longitude})` : 'Sematkan Koordinat GPS Saya'}
              </button>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <Button variant="secondary" size="md" fullWidth onClick={() => setShowLocationModal(false)}>
                Batal
              </Button>
              <Button variant="primary" size="md" fullWidth onClick={handleSaveLocation}>
                Simpan
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
