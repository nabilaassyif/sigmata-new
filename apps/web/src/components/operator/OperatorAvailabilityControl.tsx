import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, PauseCircle } from 'lucide-react';
import { operatorApi } from '../../api/operator';
import { operatorKeys } from '../../lib/queryKeys';

interface Props {
  isAvailable: boolean;
  compact?: boolean;
  onChanged?: (next: boolean) => void;
  onError?: (message: string) => void;
}

export function OperatorAvailabilityControl({ isAvailable, compact = false, onChanged, onError }: Props) {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: (nextAvailable: boolean) => operatorApi.updateAvailability(nextAvailable),
    onSuccess: (data) => {
      onChanged?.(data.isAvailable);
      void queryClient.invalidateQueries({ queryKey: operatorKeys.dashboard() });
      void queryClient.invalidateQueries({ queryKey: operatorKeys.profile() });
      void queryClient.invalidateQueries({ queryKey: operatorKeys.operators() });
    },
    onError: (err) => {
      onError?.(err instanceof Error ? err.message : 'Gagal memperbarui status ketersediaan.');
    },
  });

  const handleToggle = () => {
    if (mutation.isPending) return;
    mutation.mutate(!isAvailable);
  };

  if (compact) {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={isAvailable}
        aria-label={
          isAvailable
            ? 'Status Operator: Tersedia. Klik untuk nonaktifkan.'
            : 'Status Operator: Tidak Tersedia. Klik untuk aktifkan.'
        }
        disabled={mutation.isPending}
        onClick={handleToggle}
        className={`inline-flex h-8 items-center gap-1.5 rounded border px-2.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] disabled:opacity-60 ${
          isAvailable
            ? 'border-[var(--success-border)] bg-[var(--success-subtle)] text-[var(--success)] hover:opacity-90'
            : 'border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)]'
        }`}
      >
        {isAvailable ? (
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <PauseCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>{mutation.isPending ? 'Menyimpan...' : isAvailable ? 'Tersedia' : 'Tidak Tersedia'}</span>
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--border)] bg-[var(--surface)] p-3.5">
      <div className="flex items-start gap-2.5">
        <div
          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded border ${
            isAvailable
              ? 'border-[var(--success-border)] bg-[var(--success-subtle)] text-[var(--success)]'
              : 'border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--ink-muted)]'
          }`}
        >
          {isAvailable ? <CheckCircle2 className="h-4 w-4" /> : <PauseCircle className="h-4 w-4" />}
        </div>
        <div>
          <div className="text-[13px] font-semibold text-[var(--ink)]">
            Status Ketersediaan Tugas: {isAvailable ? 'Tersedia' : 'Tidak Tersedia'}
          </div>
          <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
            {isAvailable
              ? 'Anda aktif menerima pembagian otomatis laporan baru sesuai beban antrean wilayah.'
              : 'Anda tidak akan menerima penugasan otomatis laporan baru selama status nonaktif.'}
          </p>
        </div>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={isAvailable}
        disabled={mutation.isPending}
        onClick={handleToggle}
        className={`h-8 rounded px-3.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] disabled:opacity-60 ${
          isAvailable
            ? 'border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-hover)]'
            : 'bg-[var(--primary)] text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)]'
        }`}
      >
        {mutation.isPending
          ? 'Memperbarui...'
          : isAvailable
            ? 'Tandai Tidak Tersedia'
            : 'Aktifkan Ketersediaan'}
      </button>
    </div>
  );
}
