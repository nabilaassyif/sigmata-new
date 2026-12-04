import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Layers, Minus, Plus } from 'lucide-react';
import type { KasiGeospatialResponse } from '../../api/kasi';

interface KasiGeospatialMapProps {
  points: KasiGeospatialResponse['points'];
  heatmapGrid: KasiGeospatialResponse['heatmapGrid'];
  municipalityCode: string;
  onOpenComplaint: (complaintId: string) => void;
  onViewportBBoxChange?: (bbox: string) => void;
}

const MUNICIPALITY_CENTERS: Record<string, [number, number]> = {
  '36.71': [106.63, -6.1783],
  '34.71': [110.3695, -7.7956],
};

function pointColor(slaStatus: string): string {
  if (slaStatus === 'overdue') return '#e11d48';
  if (slaStatus === 'critical' || slaStatus === 'approaching') return '#d97706';
  return '#007a7a';
}

export function KasiGeospatialMap({
  points,
  heatmapGrid,
  municipalityCode,
  onOpenComplaint,
  onViewportBBoxChange,
}: KasiGeospatialMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [layerMode, setLayerMode] = useState<'points' | 'heatmap'>('points');
  const openRef = useRef(onOpenComplaint);
  const bboxRef = useRef(onViewportBBoxChange);

  useEffect(() => {
    openRef.current = onOpenComplaint;
    bboxRef.current = onViewportBBoxChange;
  }, [onOpenComplaint, onViewportBBoxChange]);

  const baseCenter = useMemo<[number, number]>(
    () => MUNICIPALITY_CENTERS[municipalityCode] || MUNICIPALITY_CENTERS['36.71'],
    [municipalityCode]
  );

  const pointsGeoJSON = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: points.map((pt) => ({
        type: 'Feature' as const,
        properties: {
          id: pt.id,
          officialNumber: pt.officialNumber || pt.id.slice(0, 8),
          title: pt.title || '(Tanpa Judul)',
          categoryLabel: pt.categoryLabel,
          effectiveDistrict: pt.effectiveDistrict,
          slaStatus: pt.slaStatus,
          priorityScore: pt.priorityScore,
          color: pointColor(pt.slaStatus),
        },
        geometry: {
          type: 'Point' as const,
          coordinates: [pt.longitude, pt.latitude],
        },
      })),
    }),
    [points]
  );

  const heatGeoJSON = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: heatmapGrid.map((cell) => ({
        type: 'Feature' as const,
        properties: {
          count: cell.count,
          overdue: cell.overdue,
          avgPriority: cell.avgPriority,
        },
        geometry: {
          type: 'Point' as const,
          coordinates: [cell.longitude, cell.latitude],
        },
      })),
    }),
    [heatmapGrid]
  );

  const pointsRef = useRef(pointsGeoJSON);
  const heatRef = useRef(heatGeoJSON);
  useEffect(() => {
    pointsRef.current = pointsGeoJSON;
    heatRef.current = heatGeoJSON;
  }, [pointsGeoJSON, heatGeoJSON]);

  useEffect(() => {
    if (!containerRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
          },
        },
        layers: [{ id: 'osm-tiles', type: 'raster', source: 'osm', minzoom: 0, maxzoom: 19 }],
      },
      center: baseCenter,
      zoom: 12,
      attributionControl: false,
    });

    map.on('load', () => {
      map.addSource('kasi-points', {
        type: 'geojson',
        data: pointsRef.current,
        cluster: true,
        clusterMaxZoom: 14,
        clusterRadius: 45,
      });

      map.addSource('kasi-heat', {
        type: 'geojson',
        data: heatRef.current,
      });

      map.addLayer({
        id: 'kasi-heatmap-layer',
        type: 'heatmap',
        source: 'kasi-heat',
        layout: { visibility: 'none' },
        paint: {
          'heatmap-weight': ['interpolate', ['linear'], ['get', 'count'], 1, 0.25, 10, 1],
          'heatmap-intensity': 1.2,
          'heatmap-radius': 34,
          'heatmap-opacity': 0.82,
          'heatmap-color': [
            'interpolate',
            ['linear'],
            ['heatmap-density'],
            0,
            'rgba(0,122,122,0)',
            0.25,
            '#99f6e4',
            0.5,
            '#0d9488',
            0.75,
            '#f59e0b',
            1,
            '#e11d48',
          ],
        },
      });

      map.addLayer({
        id: 'kasi-clusters',
        type: 'circle',
        source: 'kasi-points',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#007a7a',
          'circle-radius': ['step', ['get', 'point_count'], 16, 10, 22, 30, 28],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      });

      map.addLayer({
        id: 'kasi-cluster-count',
        type: 'symbol',
        source: 'kasi-points',
        filter: ['has', 'point_count'],
        layout: {
          'text-field': '{point_count_abbreviated}',
          'text-size': 12,
        },
        paint: { 'text-color': '#ffffff' },
      });

      map.addLayer({
        id: 'kasi-unclustered-points',
        type: 'circle',
        source: 'kasi-points',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': ['get', 'color'],
          'circle-radius': 7,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      });

      map.on('click', 'kasi-unclustered-points', (ev) => {
        const feat = ev.features?.[0];
        if (!feat) return;
        const props = feat.properties as Record<string, string | number>;
        const coords = (feat.geometry as { coordinates: [number, number] }).coordinates;
        const el = document.createElement('div');
        el.className = 'p-1 text-xs text-neutral-900 space-y-1 max-w-[220px]';
        const titleEl = document.createElement('div');
        titleEl.className = 'font-bold text-[#007a7a]';
        titleEl.textContent = String(props.officialNumber || '');
        const descEl = document.createElement('div');
        descEl.className = 'font-semibold';
        descEl.textContent = String(props.title || '');
        const metaEl = document.createElement('div');
        metaEl.className = 'text-[11px] text-neutral-600';
        metaEl.textContent = `${props.categoryLabel} · ${props.effectiveDistrict}`;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          'mt-1 w-full rounded bg-[#007a7a] px-2 py-1 text-[11px] font-semibold text-white';
        btn.textContent = 'Buka Detail (Baca Saja)';
        btn.onclick = () => openRef.current(String(props.id));
        el.append(titleEl, descEl, metaEl, btn);
        new maplibregl.Popup({ offset: 12 }).setLngLat(coords).setDOMContent(el).addTo(map);
      });
    });

    map.on('moveend', () => {
      if (!bboxRef.current) return;
      const b = map.getBounds();
      bboxRef.current(
        `${b.getWest().toFixed(5)},${b.getSouth().toFixed(5)},${b.getEast().toFixed(5)},${b.getNorth().toFixed(5)}`
      );
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [baseCenter]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const pSrc = map.getSource('kasi-points') as maplibregl.GeoJSONSource | undefined;
    if (pSrc) pSrc.setData(pointsGeoJSON);
    const hSrc = map.getSource('kasi-heat') as maplibregl.GeoJSONSource | undefined;
    if (hSrc) hSrc.setData(heatGeoJSON);
  }, [pointsGeoJSON, heatGeoJSON]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const showPoints = layerMode === 'points';
    for (const lid of ['kasi-clusters', 'kasi-cluster-count', 'kasi-unclustered-points']) {
      if (map.getLayer(lid)) {
        map.setLayoutProperty(lid, 'visibility', showPoints ? 'visible' : 'none');
      }
    }
    if (map.getLayer('kasi-heatmap-layer')) {
      map.setLayoutProperty('kasi-heatmap-layer', 'visibility', showPoints ? 'none' : 'visible');
    }
  }, [layerMode]);

  return (
    <div className="relative h-[440px] w-full overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100">
      <div ref={containerRef} className="h-full w-full" />

      <div className="absolute top-3 left-3 z-10 flex items-center gap-1 rounded-lg bg-white/95 p-1 shadow-md ring-1 ring-neutral-200">
        <button
          type="button"
          onClick={() => setLayerMode('points')}
          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
            layerMode === 'points' ? 'bg-[#007a7a] text-white' : 'text-neutral-700 hover:bg-neutral-100'
          }`}
        >
          <Layers className="h-3.5 w-3.5" /> Titik &amp; Klaster
        </button>
        <button
          type="button"
          onClick={() => setLayerMode('heatmap')}
          className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
            layerMode === 'heatmap' ? 'bg-[#007a7a] text-white' : 'text-neutral-700 hover:bg-neutral-100'
          }`}
        >
          Heatmap Kepadatan Grid
        </button>
      </div>

      <div className="absolute right-3 bottom-3 z-10 flex flex-col gap-1">
        <button
          type="button"
          aria-label="Perbesar peta"
          onClick={() => mapRef.current?.zoomIn()}
          className="rounded-lg bg-white p-2 text-neutral-700 shadow ring-1 ring-neutral-200 hover:bg-neutral-50"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label="Perkecil peta"
          onClick={() => mapRef.current?.zoomOut()}
          className="rounded-lg bg-white p-2 text-neutral-700 shadow ring-1 ring-neutral-200 hover:bg-neutral-50"
        >
          <Minus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
