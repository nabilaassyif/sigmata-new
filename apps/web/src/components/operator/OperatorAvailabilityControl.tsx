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
        aria-label={isAvailable ? 'Status Operator: Tersedia. Klik untuk nonaktifkan.' : 'Status Operator: Tidak Tersedia. Klik untuk aktifkan.'}
        disabled={mutation.isPending}
        onClick={handleToggle}
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007a7a] disabled:opacity-60 ${
          isAvailable
            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
            : 'border-neutral-300 bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
        }`}
      >
        <span
          className={`h-2 w-2 rounded-full ${isAvailable ? 'bg-emerald-500' : 'bg-neutral-400'}`}
          aria-hidden="true"
        />
        <span>{mutation.isPending ? 'Menyimpan...' : isAvailable ? 'Tersedia' : 'Tidak Tersedia'}</span>
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white p-4">
      <div className="flex items-start gap-3">
        <div
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
            isAvailable ? 'bg-emerald-50 text-emerald-700' : 'bg-neutral-100 text-neutral-600'
          }`}
        >
          {isAvailable ? <CheckCircle2 className="h-5 w-5" /> : <PauseCircle className="h-5 w-5" />}
        </div>
        <div>
          <div className="text-sm font-bold text-neutral-900">
            Status Ketersediaan Tugas: {isAvailable ? 'Tersedia' : 'Tidak Tersedia'}
          </div>
          <p className="mt-0.5 text-xs text-neutral-600">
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
        className={`rounded-xl px-4 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007a7a] disabled:opacity-60 ${
          isAvailable
            ? 'border border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-100'
            : 'bg-[#007a7a] text-white hover:bg-[#006262]'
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
