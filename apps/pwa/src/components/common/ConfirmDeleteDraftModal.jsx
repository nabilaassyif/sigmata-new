import { CloseIcon, TrashIcon } from '../icons/Icons';
import { useAccessibleDialog } from '../../hooks/useAccessibleDialog';

export function ConfirmDeleteDraftModal({
  isOpen,
  onClose,
  onConfirm,
  draftTitle = '',
  isDeleting = false,
}) {
  const dialogRef = useAccessibleDialog({
    isOpen,
    onClose: () => { if (!isDeleting) onClose?.(); },
    closeOnEscape: !isDeleting,
  });
  if (!isOpen) return null;

  return (
    <div
      className="sig-modal-backdrop"
      onClick={() => !isDeleting && onClose?.()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="sig-delete-draft-title"
    >
      <div
        ref={dialogRef}
        className="sig-modal sig-delete-draft-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="sig-delete-draft-modal__close"
          onClick={() => !isDeleting && onClose?.()}
          aria-label="Tutup"
          disabled={isDeleting}
        >
          <CloseIcon size={16} color="var(--text-muted)" />
        </button>

        <div className="sig-delete-draft-modal__icon" aria-hidden="true">
          <TrashIcon size={24} color="#dc2626" />
        </div>

        <h3 id="sig-delete-draft-title" className="sig-delete-draft-modal__title">
          Hapus Draf Laporan?
        </h3>

        <p className="sig-delete-draft-modal__body">
          {draftTitle ? (
            <>
              Draf <strong>&ldquo;{draftTitle}&rdquo;</strong> beserta lampiran foto di dalamnya akan
              dihapus secara permanen dan tidak dapat dikembalikan.
            </>
          ) : (
            'Draf laporan ini beserta lampiran foto di dalamnya akan dihapus secara permanen dan tidak dapat dikembalikan.'
          )}
        </p>

        <div className="sig-delete-draft-modal__actions">
          <button
            type="button"
            className="sig-button sig-button--secondary sig-button--md"
            style={{ flex: 1 }}
            disabled={isDeleting}
            onClick={() => onClose?.()}
          >
            Batal
          </button>
          <button
            type="button"
            className="sig-delete-draft-modal__confirm-btn"
            style={{ flex: 1 }}
            disabled={isDeleting}
            onClick={() => onConfirm?.()}
          >
            {isDeleting ? 'Menghapus...' : 'Ya, Hapus'}
          </button>
        </div>
      </div>
    </div>
  );
}
