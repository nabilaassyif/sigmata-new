import { useState, useRef } from 'react';
import { UploadTrayIcon, PlusIcon, CloseIcon } from '../icons/Icons';
import { ImageViewerModal } from './ImageViewerModal';

const ALLOWED_IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/jpg']);
const ALLOWED_IMAGE_EXT = /\.(png|jpe?g)$/i;

export function UploadBox({
  images = [],
  onAddImages,
  onRemoveImage,
  onValidationError,
  maxFiles = 5,
  maxSizeBytes = 5 * 1024 * 1024,
}) {
  const fileInputRef = useRef(null);
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);

  const handleFileChange = (e) => {
    const files = Array.from(e.target.files || []);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (!files.length) return;

    const validFiles = [];
    let rejectedReason = '';

    for (const file of files) {
      const mimeOk = file.type
        ? ALLOWED_IMAGE_MIME.has(file.type.toLowerCase())
        : ALLOWED_IMAGE_EXT.test(file.name || '');
      if (!mimeOk) {
        if (!rejectedReason) rejectedReason = 'Format foto harus JPG atau PNG.';
        continue;
      }
      if (file.size > maxSizeBytes) {
        if (!rejectedReason) rejectedReason = 'Ukuran foto maksimal 5 MB.';
        continue;
      }
      if (images.length + validFiles.length >= maxFiles) {
        if (!rejectedReason) rejectedReason = `Maksimal ${maxFiles} foto dapat dilampirkan.`;
        continue;
      }
      validFiles.push(file);
    }

    if (rejectedReason) {
      onValidationError?.(rejectedReason);
    }
    if (!validFiles.length) return;

    const newPreviews = validFiles.map((file) => ({
      id: Math.random().toString(36).substring(2, 9),
      name: file.name,
      file,
      url: URL.createObjectURL(file),
    }));

    onAddImages?.(newPreviews);
  };

  const triggerUpload = () => {
    fileInputRef.current?.click();
  };

  return (
    <div className="sig-upload-box">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png, image/jpeg, image/jpg"
        multiple
        onChange={handleFileChange}
        style={{ display: 'none' }}
      />

      {images.length === 0 ? (
        <button
          type="button"
          className="sig-upload-box__dropzone"
          onClick={triggerUpload}
        >
          <div className="sig-upload-box__icon-square">
            <UploadTrayIcon size={24} color="var(--teal-dark)" />
          </div>
          <div className="sig-upload-box__prompt">Ketuk untuk mengunggah foto bukti</div>
          <div className="sig-upload-box__hint">
            Wajib minimal 1 foto (PNG, JPG, JPEG | Maks 5 MB)
          </div>
        </button>
      ) : (
        <div className="sig-upload-box__previews">
          {images.map((img, index) => (
            <div key={img.id || index} className="sig-upload-box__thumb">
              <div
                className="sig-upload-box__thumb-clickable"
                onClick={() => {
                  setSelectedImageIndex(index);
                  setIsViewerOpen(true);
                }}
                role="button"
                tabIndex={0}
                title="Ketuk untuk melihat ukuran penuh"
                style={{ width: '100%', height: '100%', cursor: 'pointer' }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    setSelectedImageIndex(index);
                    setIsViewerOpen(true);
                  }
                }}
              >
                {img.url ? (
                  <img src={img.url} alt={`Upload ${index + 1}`} />
                ) : (
                  <div className="sig-upload-box__placeholder" />
                )}
              </div>
              <button
                type="button"
                className="sig-upload-box__remove-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveImage?.(index);
                }}
                aria-label="Hapus foto"
              >
                <CloseIcon size={12} color="#ffffff" />
              </button>
            </div>
          ))}

          {images.length < maxFiles && (
            <button
              type="button"
              className="sig-upload-box__add-tile"
              onClick={triggerUpload}
              aria-label="Tambah foto lagi"
            >
              <div className="sig-upload-box__add-circle">
                <PlusIcon size={18} color="var(--teal-normal)" />
              </div>
            </button>
          )}
        </div>
      )}

      {/* Fullscreen Image Preview */}
      <ImageViewerModal
        isOpen={isViewerOpen}
        onClose={() => setIsViewerOpen(false)}
        images={images.map((i) => i.url || i)}
        initialIndex={selectedImageIndex}
        title="Pratinjau Foto Lampiran"
      />
    </div>
  );
}
