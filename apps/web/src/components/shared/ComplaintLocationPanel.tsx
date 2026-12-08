import { lazy, Suspense, useState } from 'react';
import { Expand, MapPin, Minimize2 } from 'lucide-react';

const SingleMarkerMapCanvas = lazy(() =>
  import('./SingleMarkerMapCanvas').then((m) => ({ default: m.SingleMarkerMapCanvas }))
);

interface ComplaintLocationPanelProps {
  district: string;
  city: string;
  latitude?: number | null;
  longitude?: number | null;
  locationCorrected?: boolean;
  originalLocationLabel?: string;
}

function SingleMarkerMap({
  lat,
  lng,
  heightClass,
}: {
  lat: number;
  lng: number;
  heightClass: string;
}) {
  return (
    <Suspense fallback={<div className={`w-full animate-pulse-subtle rounded-lg bg-neutral-200 ${heightClass}`} />}>
      <SingleMarkerMapCanvas lat={lat} lng={lng} heightClass={heightClass} />
    </Suspense>
  );
}

export function ComplaintLocationPanel({
  district,
  city,
  latitude,
  longitude,
  locationCorrected = false,
  originalLocationLabel,
}: ComplaintLocationPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const hasCoords =
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude);

  return (
    <section
      aria-label="Panel Lokasi Kejadian"
      className="flex flex-col justify-between rounded-md border border-neutral-200 bg-white p-3.5"
    >
      <div>
        <div className="flex items-center justify-between gap-2 pb-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-900">
            <MapPin className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
            Lokasi Kejadian
          </h3>
          {hasCoords && (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="inline-flex items-center gap-1 rounded-md border border-neutral-200 px-2 py-0.5 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-50"
            >
              <Expand className="h-3 w-3" aria-hidden="true" />
              Perbesar
            </button>
          )}
        </div>

        {hasCoords ? (
          <SingleMarkerMap lat={latitude!} lng={longitude!} heightClass="h-28" />
        ) : (
          <div className="flex h-28 flex-col items-center justify-center rounded-lg border border-dashed border-neutral-300 bg-neutral-50 px-3 text-center text-[11px] text-neutral-600">
            <MapPin className="mb-1 h-4 w-4 text-neutral-400" aria-hidden="true" />
            <span>Koordinat GPS tidak disematkan pada pengaduan ini.</span>
          </div>
        )}
      </div>

      <div className="mt-2.5 space-y-1 text-[11.5px] text-neutral-700">
        <div>
          <span className="text-neutral-500">Kecamatan / Kota:</span>{' '}
          <strong className="text-neutral-900">
            {[district, city].filter(Boolean).join(', ') || 'Tidak dicantumkan'}
          </strong>
        </div>
        <div>
          <span className="text-neutral-500">Koordinat:</span>{' '}
          <span className="font-mono text-[11px]">
            {hasCoords ? `${latitude!.toFixed(6)}, ${longitude!.toFixed(6)}` : 'Tidak tersedia'}
          </span>
        </div>
        {locationCorrected && (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-900">
            <strong>Koreksi Lokasi Diterima:</strong> Diperbarui dari {originalLocationLabel || 'lokasi awal'}.
          </div>
        )}
      </div>

      {expanded && hasCoords && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Peta Lokasi Kejadian Diperbesar"
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-3xl rounded-lg border border-neutral-200 bg-white p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <div className="text-sm font-bold text-neutral-900">
                Lokasi Kejadian — {[district, city].filter(Boolean).join(', ')} ({latitude!.toFixed(5)},{' '}
                {longitude!.toFixed(5)})
              </div>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100"
              >
                <Minimize2 className="h-3.5 w-3.5" /> Tutup Peta
              </button>
            </div>
            <SingleMarkerMap lat={latitude!} lng={longitude!} heightClass="h-[420px]" />
          </div>
        </div>
      )}
    </section>
  );
}
