import { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

interface SingleMarkerMapCanvasProps {
  lat: number;
  lng: number;
  heightClass: string;
}

export function SingleMarkerMapCanvas({ lat, lng, heightClass }: SingleMarkerMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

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
      center: [lng, lat],
      zoom: 15,
      attributionControl: false,
    });

    const marker = new maplibregl.Marker({ color: '#007a7a' }).setLngLat([lng, lat]).addTo(map);
    return () => {
      marker.remove();
      map.remove();
    };
  }, [lat, lng]);

  return (
    <div
      ref={containerRef}
      className={`w-full overflow-hidden rounded-lg border border-neutral-200 ${heightClass}`}
    />
  );
}
