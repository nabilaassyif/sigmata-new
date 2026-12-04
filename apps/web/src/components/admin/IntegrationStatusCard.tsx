import { useState } from 'react';
import { ChevronDown, ChevronUp, Clock } from 'lucide-react';
import type { IntegrationHealthServiceItem } from '../../api/adminPortal';
import { ResourceStatusBadge } from './ResourceStatusBadge';

interface IntegrationStatusCardProps {
  service: IntegrationHealthServiceItem;
  compact?: boolean;
}

export function IntegrationStatusCard({ service, compact = false }: IntegrationStatusCardProps) {
  const [showTech, setShowTech] = useState(false);

  return (
    <div className="flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-3.5 shadow-2xs">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-neutral-900">{service.name}</h3>
            {!compact && <p className="mt-0.5 text-[11.5px] text-neutral-600">{service.purpose}</p>}
          </div>
          <ResourceStatusBadge status={service.status} label={service.statusLabel} />
        </div>

        {service.errorSummary && (
          <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
            {service.errorSummary}
          </p>
        )}
      </div>

      <div className="mt-3 space-y-1.5 border-t border-neutral-100 pt-2 text-[11px] text-neutral-500">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" aria-hidden="true" />
            Diperiksa:{' '}
            {new Date(service.lastCheckedAt).toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })}
          </span>
          <span>
            {typeof service.latencyMs === 'number' ? `Latensi: ${service.latencyMs} ms` : 'Latensi: -'}
          </span>
        </div>

        {!compact && (
          <>
            <div className="flex items-center justify-between gap-2">
              <span>
                Sukses terakhir:{' '}
                {service.lastSuccessAt
                  ? new Date(service.lastSuccessAt).toLocaleString('id-ID', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : 'Belum tercatat'}
              </span>
              {service.version && <span className="font-mono text-[10.5px] text-neutral-600">{service.version}</span>}
            </div>

            <button
              type="button"
              onClick={() => setShowTech((p) => !p)}
              aria-expanded={showTech}
              className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#007a7a] hover:underline"
            >
              {showTech ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              Detail Teknis
            </button>

            {showTech && (
              <div className="mt-1.5 rounded-lg border border-neutral-200 bg-neutral-50 p-2 font-mono text-[10.5px] text-neutral-700">
                <div>Komponen: {service.technicalService}</div>
                {service.details &&
                  Object.entries(service.details).map(([k, v]) => (
                    <div key={k}>
                      {k}: {String(v)}
                    </div>
                  ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
