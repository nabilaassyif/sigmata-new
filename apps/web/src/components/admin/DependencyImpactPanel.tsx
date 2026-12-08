import { AlertTriangle, CheckCircle2 } from 'lucide-react';

interface DependencyItem {
  label: string;
  count: number;
}

interface DependencyImpactPanelProps {
  title: string;
  safeToDeactivate: boolean;
  items: DependencyItem[];
}

export function DependencyImpactPanel({ title, safeToDeactivate, items }: DependencyImpactPanelProps) {
  return (
    <div
      className={`rounded-md border p-3.5 ${
        safeToDeactivate ? 'border-emerald-200 bg-emerald-50/50' : 'border-amber-200 bg-amber-50/70'
      }`}
    >
      <div className="flex items-center gap-2 text-xs font-bold text-neutral-900">
        {safeToDeactivate ? (
          <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
        ) : (
          <AlertTriangle className="h-4 w-4 text-amber-700" aria-hidden="true" />
        )}
        <span>{title}</span>
      </div>

      <p className="mt-1 text-[11px] text-neutral-700">
        {safeToDeactivate
          ? 'Tidak ada dependensi aktif yang menghalangi penonaktifan. Referensi historis akan tetap dipertahankan.'
          : 'Penonaktifan tidak dapat dilakukan selama masih terdapat dependensi aktif di bawah ini:'}
      </p>

      <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {items.map((item) => (
          <div key={item.label} className="rounded-lg border border-neutral-200/80 bg-white px-2.5 py-1.5">
            <div className="text-[10.5px] text-neutral-500">{item.label}</div>
            <div className={`text-sm font-bold ${item.count > 0 ? 'text-amber-800' : 'text-neutral-800'}`}>
              {item.count}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
