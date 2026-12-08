import { useEffect, useMemo, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Minus, Plus } from 'lucide-react';
import type { InternalQueueComplaint } from '../../api/lifecycle';

interface ComplaintMapProps {
  complaints: InternalQueueComplaint[];
  municipalityCode: string;
  selectedComplaintId: string | null;
  viewportFilterEnabled: boolean;
  onViewportChange?: (bbox: string) => void;
  onSelectMarker: (complaintId: string) => void;
  onOpenComplaint: (complaintId: string) => void;
}

const MUNICIPALITY_CENTERS: Record<string, [number, number]> = {
  '36.71': [106.63, -6.1783],
  '34.71': [110.3695, -7.7956],
};

function hasValidCoords(c: InternalQueueComplaint): { lng: number; lat: number } | null {
  const lat = c.effectiveLatitude ?? c.latitude;
  const lng = c.effectiveLongitude ?? c.longitude;
  if (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  ) {
    return { lng, lat };
  }
  return null;
}

function markerColorForComplaint(c: InternalQueueComplaint): string {
  if (c.workflowStage === 'resolved' || c.workflowStage === 'closed' || c.workflowStage === 'rejected') {
    return '#64748b';
  }
  if (c.slaStatus === 'overdue') return '#e11d48';
  if (c.slaStatus === 'critical' || c.slaStatus === 'approaching') return '#d97706';
  return '#007a7a';
}

export function ComplaintMap({
  complaints,
  municipalityCode,
  selectedComplaintId,
  viewportFilterEnabled,
  onViewportChange,
  onSelectMarker,
  onOpenComplaint,
}: ComplaintMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const complaintsByIdRef = useRef<Map<string, InternalQueueComplaint>>(new Map());
  const onSelectRef = useRef(onSelectMarker);
  const onOpenRef = useRef(onOpenComplaint);
  const onViewportRef = useRef(onViewportChange);
  const viewportEnabledRef = useRef(viewportFilterEnabled);
  const hasFittedOnceRef = useRef(false);

  useEffect(() => {
    onSelectRef.current = onSelectMarker;
    onOpenRef.current = onOpenComplaint;
    onViewportRef.current = onViewportChange;
    viewportEnabledRef.current = viewportFilterEnabled;
  }, [onSelectMarker, onOpenComplaint, onViewportChange, viewportFilterEnabled]);

  const baseCenter = useMemo<[number, number]>(
    () => MUNICIPALITY_CENTERS[municipalityCode] || MUNICIPALITY_CENTERS['36.71'],
    [municipalityCode]
  );

  const { geojson, byId } = useMemo(() => {
    const features = [];
    const nextById = new Map<string, InternalQueueComplaint>();
    for (const c of complaints) {
      nextById.set(c.complaintId, c);
      const pos = hasValidCoords(c);
      if (!pos) continue;
      features.push({
        type: 'Feature' as const,
        properties: {
          complaintId: c.complaintId,
          officialNumber: c.officialNumber || c.complaintId.slice(0, 8),
          title: c.effectiveTitle || c.title || c.effectiveDescription || c.description,
          district: c.effectiveDistrict || c.district || '-',
          workflowStage: c.workflowStage,
          requiredAction: c.requiredAction || 'Tinjau',
          slaStatus: c.slaStatus || 'within_limit',
          color: markerColorForComplaint(c),
          selected: c.complaintId === selectedComplaintId ? 1 : 0,
        },
        geometry: {
          type: 'Point' as const,
          coordinates: [pos.lng, pos.lat],
        },
      });
    }
    return {
      geojson: {
        type: 'FeatureCollection' as const,
        features,
      },
      byId: nextById,
    };
  }, [complaints, selectedComplaintId]);

  const geojsonRef = useRef(geojson);

  useEffect(() => {
    complaintsByIdRef.current = byId;
    geojsonRef.current = geojson;
  }, [byId, geojson]);

  // Initialize MapLibre instance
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
        layers: [{ id: 'osm-tiles', type: 'raster', source: 'osm', minzoom: 0, maxzoom: 19 }],
      },
      center: baseCenter,
      zoom: 12,
      attributionControl: false,
    });

    const handleMoveEnd = () => {
      if (!viewportEnabledRef.current || !onViewportRef.current) return;
      const b = map.getBounds();
      const bbox = `${b.getWest().toFixed(5)},${b.getSouth().toFixed(5)},${b.getEast().toFixed(5)},${b.getNorth().toFixed(5)}`;
      onViewportRef.current(bbox);
    };

    map.on('load', () => {
      map.addSource('complaints-source', {
        type: 'geojson',
        data: geojsonRef.current,
        cluster: true,
        clusterMaxZoom: 14,
        clusterRadius: 48,
      });

      map.addLayer({
        id: 'clusters',
        type: 'circle',
        source: 'complaints-source',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': ['step', ['get', 'point_count'], '#007a7a', 10, '#045959', 25, '#d97706'],
          'circle-radius': ['step', ['get', 'point_count'], 17, 10, 22, 25, 27],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      });

      map.addLayer({
        id: 'cluster-count',
        type: 'symbol',
        source: 'complaints-source',
        filter: ['has', 'point_count'],
        layout: {
          'text-field': ['get', 'point_count_abbreviated'],
          'text-size': 12,
        },
        paint: {
          'text-color': '#ffffff',
        },
      });

      map.addLayer({
        id: 'unclustered-point',
        type: 'circle',
        source: 'complaints-source',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': ['get', 'color'],
          'circle-radius': ['case', ['==', ['get', 'selected'], 1], 10, 7],
          'circle-stroke-width': ['case', ['==', ['get', 'selected'], 1], 3, 2],
          'circle-stroke-color': '#ffffff',
        },
      });

      map.on('click', 'clusters', async (e) => {
        const features = map.queryRenderedFeatures(e.point, { layers: ['clusters'] });
        const clusterId = features[0]?.properties?.cluster_id;
        const source = map.getSource('complaints-source') as maplibregl.GeoJSONSource | undefined;
        if (!source || clusterId == null) return;
        try {
          const zoom = await source.getClusterExpansionZoom(clusterId);
          const geom = features[0].geometry as { coordinates?: [number, number] };
          if (geom.coordinates) {
            map.easeTo({ center: geom.coordinates, zoom });
          }
        } catch {
          // Ignore
        }
      });

      map.on('click', 'unclustered-point', (e) => {
        const feat = e.features?.[0];
        const cid = feat?.properties?.complaintId as string | undefined;
        const geom = feat?.geometry as { coordinates?: [number, number] } | undefined;
        if (!cid || !geom?.coordinates) return;
        onSelectRef.current(cid);

        const c = complaintsByIdRef.current.get(cid);
        const node = document.createElement('div');
        node.className = 'min-w-[210px] space-y-1.5 text-xs text-neutral-800';

        const num = document.createElement('div');
        num.className = 'font-mono font-bold text-[#007a7a]';
        num.textContent = c?.officialNumber || cid.slice(0, 8);

        const title = document.createElement('div');
        title.className = 'line-clamp-2 font-semibold text-neutral-900';
        title.textContent = c?.effectiveTitle || c?.title || c?.effectiveDescription || '';

        const meta = document.createElement('div');
        meta.className = 'text-[11px] text-neutral-600';
        meta.textContent = `${c?.effectiveDistrict || c?.district || '-'} • ${c?.requiredAction || 'Tinjau'}`;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          'mt-1 w-full rounded-lg bg-[#007a7a] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#006262]';
        btn.textContent = 'Tinjau Laporan →';
        btn.onclick = () => onOpenRef.current(cid);

        node.append(num, title, meta, btn);
        popupRef.current?.remove();
        popupRef.current = new maplibregl.Popup({ offset: 14, closeButton: true })
          .setLngLat(geom.coordinates)
          .setDOMContent(node)
          .addTo(map);
      });

      map.on('mouseenter', 'clusters', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'clusters', () => {
        map.getCanvas().style.cursor = '';
      });
      map.on('mouseenter', 'unclustered-point', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'unclustered-point', () => {
        map.getCanvas().style.cursor = '';
      });
    });

    map.on('moveend', handleMoveEnd);
    mapRef.current = map;

    return () => {
      map.off('moveend', handleMoveEnd);
      popupRef.current?.remove();
      popupRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [baseCenter]);

  // Update GeoJSON data on filter changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource('complaints-source') as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(geojson);
    }
    if (!viewportFilterEnabled && !hasFittedOnceRef.current && geojson.features.length > 0) {
      const bounds = new maplibregl.LngLatBounds();
      for (const f of geojson.features) {
        bounds.extend(f.geometry.coordinates as [number, number]);
      }
      if (!bounds.isEmpty()) {
        hasFittedOnceRef.current = true;
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        map.fitBounds(bounds, { padding: 50, maxZoom: 13.5, duration: reduced ? 0 : 400 });
      }
    }
  }, [geojson, viewportFilterEnabled]);

  // Pan to selected complaint if it has valid coordinates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedComplaintId) return;
    const item = complaintsByIdRef.current.get(selectedComplaintId);
    const pos = item ? hasValidCoords(item) : null;
    if (pos) {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      map.easeTo({ center: [pos.lng, pos.lat], zoom: Math.max(map.getZoom(), 14), duration: reduced ? 0 : 450 });
    }
  }, [selectedComplaintId]);

  return (
    <div className="relative h-[540px] w-full overflow-hidden rounded-md border border-neutral-200 bg-neutral-100 lg:h-[640px]">
      <div ref={containerRef} className="h-full w-full" />

      {/* Legend */}
      <div className="pointer-events-auto absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-3 rounded-md border border-neutral-200 bg-white/95 px-3 py-1.5 text-[11px] font-medium text-neutral-700">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-600" /> Lewat Tenggat
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-600" /> Kritis / Mendekati
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#007a7a]" /> Dalam Batas Waktu
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-500" /> Selesai / Ditutup
        </span>
      </div>

      {/* Zoom Controls */}
      <div className="absolute bottom-3 right-3 z-10 flex flex-col overflow-hidden rounded-md border border-neutral-200 bg-white/95">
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
