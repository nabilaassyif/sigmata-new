import { useState } from 'react';
import { Code2 } from 'lucide-react';

interface ConfigurationDiffViewerProps {
  previousState?: Record<string, unknown> | null;
  newState?: Record<string, unknown> | null;
  changedFields: string[];
}

function formatCellValue(v: unknown): string {
  if (v === undefined || v === null) return '-';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

export function ConfigurationDiffViewer({
  previousState,
  newState,
  changedFields,
}: ConfigurationDiffViewerProps) {
  const [showRaw, setShowRaw] = useState(false);

  const allKeys = Array.from(
    new Set([
      ...(changedFields || []),
      ...Object.keys(previousState || {}),
      ...Object.keys(newState || {}),
    ])
  );

  return (
    <div className="space-y-2.5">
      {allKeys.length === 0 ? (
        <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-500">
          Tidak ada perubahan payload terstruktur yang tercatat pada peristiwa ini.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-neutral-200">
          <table className="min-w-full divide-y divide-neutral-200 text-left text-xs">
            <thead className="bg-neutral-50 text-[10.5px] font-bold uppercase text-neutral-500">
              <tr>
                <th className="px-3 py-2">Bidang Konfigurasi</th>
                <th className="px-3 py-2">Nilai Sebelumnya</th>
                <th className="px-3 py-2">Nilai Sesudah</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 bg-white">
              {allKeys.map((key) => {
                const isChanged = changedFields?.includes(key);
                const prevVal = previousState ? previousState[key] : undefined;
                const nextVal = newState ? newState[key] : undefined;
                return (
                  <tr key={key} className={isChanged ? 'bg-[var(--primary-subtle)]' : ''}>
                    <td className="px-3 py-2 font-mono text-[11px] font-semibold text-neutral-800">
                      {key}
                      {isChanged && (
                        <span className="ml-1.5 rounded bg-[var(--primary-subtle)] px-1 py-0.5 text-[11px] font-bold text-[var(--primary)]">
                          Diubah
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-neutral-600">
                      {formatCellValue(prevVal)}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-neutral-900">
                      {formatCellValue(nextVal)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div>
        <button
          type="button"
          onClick={() => setShowRaw((p) => !p)}
          aria-expanded={showRaw}
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--primary)] hover:underline"
        >
          <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
          {showRaw ? 'Sembunyikan Representasi Teknis' : 'Lihat Representasi Teknis'}
        </button>

        {showRaw && (
          <pre className="mt-2 max-h-60 overflow-auto rounded-lg border border-neutral-200 bg-neutral-900 p-3 font-mono text-[11px] text-neutral-100">
            {JSON.stringify({ previousState: previousState || null, newState: newState || null }, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
}
