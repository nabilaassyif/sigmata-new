import { useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface AdministrativeConfirmationDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  tone?: 'primary' | 'danger' | 'amber';
  requireReason?: boolean;
  reasonLabel?: string;
  busy?: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

export function AdministrativeConfirmationDialog({
  open,
  title,
  description,
  confirmLabel = 'Konfirmasi',
  tone = 'danger',
  requireReason = false,
  reasonLabel = 'Alasan Perubahan Administratif',
  busy = false,
  error = null,
  onCancel,
  onConfirm,
}: AdministrativeConfirmationDialogProps) {
  const [reason, setReason] = useState('');

  if (!open) return null;

  const btnClass =
    tone === 'danger'
      ? 'bg-rose-600 hover:bg-rose-700 text-white'
      : tone === 'amber'
        ? 'bg-amber-600 hover:bg-amber-700 text-white'
        : 'bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white';

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-md rounded-lg border border-neutral-200 bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                tone === 'danger' ? 'bg-rose-50 text-rose-700' : 'bg-[var(--primary-subtle)] text-[var(--primary)]'
              }`}
            >
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-neutral-900">{title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-neutral-600">{description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Tutup dialog konfirmasi"
            className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <label className="mt-4 block text-xs font-semibold text-neutral-700">
          {reasonLabel} {requireReason && <span className="text-rose-600">*</span>}
          <textarea
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Catat alasan untuk rekam audit administratif..."
            className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs focus:border-[var(--primary)] focus:outline-none"
          />
        </label>

        {error && (
          <div role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {error}
          </div>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg border border-neutral-300 px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy || (requireReason && reason.trim() === '')}
            onClick={() => onConfirm(reason.trim())}
            className={`rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-50 ${btnClass}`}
          >
            {busy ? 'Memproses...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
