import { useEffect, useMemo, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { AlertCircle, MapPin, Minus, Plus } from 'lucide-react';
import { WORKFLOW_STAGE_META, type InternalQueueComplaint } from '../../api/lifecycle';

interface Props {
  complaints: InternalQueueComplaint[];
  municipalityCode: string;
  municipalityName: string;
  onSelectComplaint: (complaintId: string) => void;
}

const MUNICIPALITY_CENTERS: Record<string, [number, number]> = {
  '36.71': [106.6300, -6.1783], // Kota Tangerang
  '34.71': [110.3695, -7.7956], // Kota Yogyakarta
};

const DISTRICT_FALLBACKS: Record<string, [number, number]> = {
  cipondoh: [106.6789, -6.1883],
  ciledug: [106.7091, -6.2295],
  karawaci: [106.6124, -6.1916],
  tangerang: [106.6319, -6.1702],
  cibodas: [106.6009, -6.2089],
  jatiuwung: [106.5831, -6.2041],
  batuceper: [106.6634, -6.1539],
  benda: [106.6821, -6.1229],
  pinang: [106.6712, -6.2244],
  karangtengah: [106.7118, -6.2111],
  larangan: [106.7279, -6.2389],
  neglasari: [106.6311, -6.1351],
  periuk: [106.5968, -6.1656],
  gondokusuman: [110.3792, -7.7828],
  umbulharjo: [110.3887, -7.8136],
  kotagede: [110.3991, -7.8266],
  danurejan: [110.3688, -7.7913],
  jetis: [110.3619, -7.7824],
};

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function resolveCoords(
  c: InternalQueueComplaint,
  defaultCenter: [number, number]
): { lng: number; lat: number; approximate: boolean } {
  const lat = c.effectiveLatitude ?? c.latitude;
  const lng = c.effectiveLongitude ?? c.longitude;
  if (typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)) {
    return { lng, lat, approximate: false };
  }
  const distKey = (c.effectiveDistrict || c.district || '').trim().toLowerCase().replace(/\s+/g, '');
  const base = DISTRICT_FALLBACKS[distKey] || defaultCenter;
  const angle = hashSeed(c.complaintId + ':a') * Math.PI * 2;
  const radius = 0.004 + hashSeed(c.complaintId + ':r') * 0.011;
  return {
    lng: base[0] + Math.cos(angle) * radius,
    lat: base[1] + Math.sin(angle) * radius,
    approximate: true,
  };
}

function buildCircleGeoJson(center: [number, number], radiusKm = 2.6) {
  const points = 48;
  const coords: Array<[number, number]> = [];
  const distanceX = radiusKm / (111.32 * Math.cos((center[1] * Math.PI) / 180));
  const distanceY = radiusKm / 110.574;
  for (let i = 0; i <= points; i += 1) {
    const theta = (i / points) * (2 * Math.PI);
    coords.push([center[0] + distanceX * Math.cos(theta), center[1] + distanceY * Math.sin(theta)]);
  }
  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: {},
        geometry: {
          type: 'Polygon' as const,
          coordinates: [coords],
        },
      },
    ],
  };
}

export function DashboardMap({ complaints, municipalityCode, municipalityName, onSelectComplaint }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const onSelectRef = useRef(onSelectComplaint);

  useEffect(() => {
    onSelectRef.current = onSelectComplaint;
  }, [onSelectComplaint]);

  const baseCenter = useMemo<[number, number]>(
    () => MUNICIPALITY_CENTERS[municipalityCode] || MUNICIPALITY_CENTERS['36.71'],
    [municipalityCode]
  );

  const hotspot = useMemo(() => {
    const byDistrict = new Map<string, { label: string; count: number; lngs: number[]; lats: number[] }>();
    for (const c of complaints) {
      const label = (c.effectiveDistrict || c.district || municipalityName || 'Pusat Kota').trim();
      const pos = resolveCoords(c, baseCenter);
      const entry = byDistrict.get(label.toLowerCase()) || { label, count: 0, lngs: [], lats: [] };
      entry.count += 1;
      entry.lngs.push(pos.lng);
      entry.lats.push(pos.lat);
      byDistrict.set(label.toLowerCase(), entry);
    }
    const sorted = Array.from(byDistrict.values()).sort((a, b) => b.count - a.count);
    if (!sorted.length) {
      return {
        label: municipalityName || 'Wilayah Pantauan',
        count: 0,
        center: baseCenter,
      };
    }
    const top = sorted[0];
    const avgLng = top.lngs.reduce((s, v) => s + v, 0) / top.lngs.length;
    const avgLat = top.lats.reduce((s, v) => s + v, 0) / top.lats.length;
    return {
      label: top.label,
      count: top.count,
      center: [avgLng, avgLat] as [number, number],
    };
  }, [complaints, municipalityName, baseCenter]);

  const hotspotCenterRef = useRef<[number, number]>(hotspot.center);
  useEffect(() => {
    hotspotCenterRef.current = hotspot.center;
  }, [hotspot.center]);

  useEffect(() => {
    if (!containerRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '&copy; OpenStreetMap contributors',
          },
        },
        layers: [
          {
            id: 'osm-tiles',
            type: 'raster',
            source: 'osm',
            minzoom: 0,
            maxzoom: 19,
          },
        ],
      },
      center: baseCenter,
      zoom: 11.8,
      attributionControl: false,
    });

    map.on('load', () => {
      map.addSource('hotspot-circle', {
        type: 'geojson',
        data: buildCircleGeoJson(hotspotCenterRef.current),
      });
      map.addLayer({
        id: 'hotspot-circle-fill',
        type: 'fill',
        source: 'hotspot-circle',
        paint: {
          'fill-color': '#f43f5e',
          'fill-opacity': 0.14,
        },
      });
      map.addLayer({
        id: 'hotspot-circle-line',
        type: 'line',
        source: 'hotspot-circle',
        paint: {
          'line-color': '#f43f5e',
          'line-opacity': 0.35,
          'line-width': 1.5,
        },
      });
    });

    mapRef.current = map;
    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, [baseCenter]);

  // Sync hotspot circle & complaint markers dynamically
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const src = map.getSource('hotspot-circle') as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(buildCircleGeoJson(hotspot.center));
    }

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const bounds = new maplibregl.LngLatBounds();

    complaints.forEach((c) => {
      const pos = resolveCoords(c, baseCenter);
      bounds.extend([pos.lng, pos.lat]);

      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'group relative flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-rose-500 text-white shadow-md ring-2 ring-white transition hover:scale-110 focus:outline-none';
      el.title = `${c.officialNumber || c.complaintId.slice(0, 8)} — ${c.effectiveDistrict || c.district}`;
      el.innerHTML =
        '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>';

      const popupNode = document.createElement('div');
      popupNode.className = 'min-w-[210px] space-y-1.5 text-xs text-neutral-800';
      const stageMeta = WORKFLOW_STAGE_META[c.workflowStage] || WORKFLOW_STAGE_META.pending_verification;

      const header = document.createElement('div');
      header.className = 'flex items-center justify-between gap-2 font-mono font-bold text-teal-800';
      header.textContent = c.officialNumber || c.complaintId.slice(0, 8);

      const badge = document.createElement('span');
      badge.className = 'rounded bg-teal-50 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-teal-800';
      badge.textContent = stageMeta.label;
      header.appendChild(badge);

      const body = document.createElement('p');
      body.className = 'line-clamp-2 text-neutral-700';
      body.textContent = c.effectiveTitle || c.effectiveDescription || c.description;

      const meta = document.createElement('div');
      meta.className = 'text-[11px] text-neutral-500';
      meta.textContent = `${c.effectiveDistrict || c.district}${pos.approximate ? ' (perkiraan kecamatan)' : ''}`;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mt-1 w-full rounded-lg bg-teal-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-teal-800';
      btn.textContent = 'Buka Meja Kerja →';
      btn.onclick = () => onSelectRef.current(c.complaintId);

      popupNode.appendChild(header);
      popupNode.appendChild(body);
      popupNode.appendChild(meta);
      popupNode.appendChild(btn);

      const popup = new maplibregl.Popup({ offset: 18, closeButton: true }).setDOMContent(popupNode);
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([pos.lng, pos.lat])
        .setPopup(popup)
        .addTo(map);
      markersRef.current.push(marker);
    });

    if (complaints.length > 0 && !bounds.isEmpty()) {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      map.fitBounds(bounds, { padding: 55, maxZoom: 13.2, duration: reduced ? 0 : 450 });
    }
  }, [complaints, baseCenter, hotspot.center]);

  return (
    <div className="relative h-full min-h-[540px] w-full overflow-hidden rounded-lg border border-neutral-200 bg-neutral-100">
      <div ref={containerRef} className="h-full w-full" />

      {/* Top Floating Attention Alert Banner matching screenshot */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex justify-center">
        <div className="pointer-events-auto flex flex-wrap items-center gap-3 rounded-md border border-neutral-200/90 bg-white/95 px-3.5 py-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-neutral-700">
            <MapPin className="h-3.5 w-3.5 text-rose-500" />
            Lokasi yang perlu perhatian:{' '}
            <strong className="text-neutral-900">{hotspot.label}</strong>
          </span>
          <span className="hidden h-3.5 w-px bg-neutral-300 sm:inline-block" />
          <span className="inline-flex items-center gap-1 text-neutral-700">
            Lonjakan laporan masuk:{' '}
            <strong className="font-bold text-rose-600">{hotspot.count}</strong>
            <AlertCircle className="h-3.5 w-3.5 text-neutral-400" />
          </span>
        </div>
      </div>

      {/* Bottom Right Custom Zoom Controls */}
      <div className="absolute bottom-4 right-3 z-10 flex flex-col overflow-hidden rounded-md border border-neutral-200 bg-white/95">
        <button
          type="button"
          onClick={() => mapRef.current?.zoomIn()}
          aria-label="Perbesar peta"
          className="flex h-8 w-8 items-center justify-center border-b border-neutral-200 text-neutral-700 hover:bg-neutral-100"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => mapRef.current?.zoomOut()}
          aria-label="Perkecil peta"
          className="flex h-8 w-8 items-center justify-center text-neutral-700 hover:bg-neutral-100"
        >
          <Minus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
