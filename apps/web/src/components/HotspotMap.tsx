import React, { useState } from 'react'
import {
  Navigation,
  ChevronRight,
  Zap,
  Plus,
  Minus,
  MapPin,
  Info,
} from 'lucide-react'
import { HOTSPOT_AREAS } from '../data/mockData'
import type { HotspotArea } from '../data/mockData'

interface HotspotMapProps {
  onSelectCluster?: (clusterName: string) => void
  selectedCluster?: string | null
}

interface MapMarker {
  id: string
  name: string
  x: number // percentage
  y: number // percentage
  count: number
  isHotspot: boolean
  area?: HotspotArea
}

export const HotspotMap: React.FC<HotspotMapProps> = ({
  onSelectCluster,
  selectedCluster,
}) => {
  const [activeHotspot, setActiveHotspot] = useState<HotspotArea>(() => {
    if (selectedCluster) {
      const found = HOTSPOT_AREAS.find((a) => a.nama === selectedCluster)
      if (found) return found
    }
    return HOTSPOT_AREAS[0]
  })
  const [zoomScale, setZoomScale] = useState(1)

  const handleSelect = (hotspot: HotspotArea) => {
    setActiveHotspot(hotspot)
    onSelectCluster?.(hotspot.nama)
  }

  // Realistic Jakarta locations matching Image 1
  const markers: MapMarker[] = [
    { id: 'm-grogol', name: 'Grogol Petamburan', x: 42, y: 35, count: 128, isHotspot: true, area: HOTSPOT_AREAS[0] },
    { id: 'm-slipi', name: 'Perempatan Slipi', x: 40, y: 48, count: 84, isHotspot: true, area: HOTSPOT_AREAS[1] },
    { id: 'm-asemka', name: 'Pasar Baru / Asemka', x: 55, y: 28, count: 48, isHotspot: true, area: HOTSPOT_AREAS[2] },
    { id: 'm-kedoya', name: 'Kedoya / Daan Mogot', x: 28, y: 34, count: 42, isHotspot: true, area: HOTSPOT_AREAS[3] },
    { id: 'm-ancol', name: 'Ancol Dreamland', x: 62, y: 15, count: 8, isHotspot: false },
    { id: 'm-sunter', name: 'Sunter Agung', x: 70, y: 24, count: 21, isHotspot: false },
    { id: 'm-sunter-jaya', name: 'Sunter Jaya', x: 74, y: 30, count: 18, isHotspot: false },
    { id: 'm-serdang', name: 'Serdang', x: 68, y: 33, count: 11, isHotspot: false },
    { id: 'm-gondangdia', name: 'Gondangdia', x: 56, y: 44, count: 12, isHotspot: false },
    { id: 'm-rawamangun', name: 'Rawamangun', x: 75, y: 45, count: 14, isHotspot: false },
    { id: 'm-gbk', name: 'Gelora Bung Karno', x: 44, y: 60, count: 15, isHotspot: false },
    { id: 'm-kuningan', name: 'Kuningan Barat', x: 54, y: 62, count: 18, isHotspot: false },
    { id: 'm-kebayoran', name: 'Kebayoran Baru', x: 42, y: 72, count: 9, isHotspot: false },
  ]

  return (
    <section className="relative flex h-[480px] w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-[#d1e5e5] bg-[#f8faf8] shadow-sm select-none">
      {/* Top Floating Notification Banner matching Image 1 */}
      <div className="absolute left-3 right-3 top-3 z-30 flex items-center justify-between gap-3 rounded-xl border border-[#b2dede] bg-white/95 px-4 py-2.5 shadow-sm backdrop-blur-md text-xs">
        <div className="flex min-w-0 items-center gap-1.5 text-neutral-800">
          <MapPin size={15} className="shrink-0 text-red-500 fill-red-500" />
          <span className="truncate">
            Lokasi yang perlu perhatian:{' '}
            <strong className="text-[#069494]">[{activeHotspot.nama}]</strong>
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 text-red-600 font-semibold">
          <span>
            Lonjakan laporan masuk: <strong>{activeHotspot.jumlahLaporan}</strong>
          </span>
          <Info size={14} className="text-neutral-400" />
        </div>
      </div>

      {/* Real Map Canvas matching Image 1 layout */}
      <div className="relative flex-1 w-full h-full overflow-hidden bg-[#faeed7]/50">
        <div
          className="relative w-full h-full transition-transform duration-300 origin-center"
          style={{ transform: `scale(${zoomScale})` }}
        >
          <svg viewBox="0 0 700 500" className="w-full h-full object-cover">
            <defs>
              {/* Hotspot red halo gradient */}
              <radialGradient id="hotspotHalo" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ef4444" stopOpacity="0.45" />
                <stop offset="60%" stopColor="#f87171" stopOpacity="0.25" />
                <stop offset="100%" stopColor="#fca5a5" stopOpacity="0.0" />
              </radialGradient>
              <pattern id="gridPattern" width="40" height="40" patternUnits="userSpaceOnUse">
                <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#f1e5d0" strokeWidth="0.8" />
              </pattern>
            </defs>

            {/* Base landmass background */}
            <rect width="700" height="500" fill="#fcf9f2" />
            <rect width="700" height="500" fill="url(#gridPattern)" opacity="0.6" />

            {/* Coastal water (Teluk Jakarta) matching Image 1 */}
            <path
              d="M 0 0 L 700 0 L 700 70 Q 550 85 420 55 Q 300 85 180 50 Q 80 75 0 60 Z"
              fill="#cbeaf2"
            />
            <text x="520" y="35" fill="#117080" fontSize="11" fontWeight="600" opacity="0.8">
              Teluk Jakarta
            </text>

            {/* Parks and green areas */}
            <rect x="270" y="275" width="45" height="40" rx="10" fill="#d9f0db" />
            <rect x="410" y="55" width="60" height="30" rx="8" fill="#d9f0db" />

            {/* Street / Highway network matching Image 1 */}
            <g stroke="#ffffff" strokeWidth="6" fill="none" opacity="0.95">
              <path d="M 0 160 Q 200 130 360 170 T 700 230" />
              <path d="M 360 50 L 350 170 L 330 260 L 350 380 L 360 500" />
              <path d="M 120 100 L 250 170 L 400 180 L 580 140" />
              <path d="M 220 250 L 520 240" />
              <path d="M 420 120 L 410 400" />
              <path d="M 150 200 L 200 480" />
              <path d="M 480 180 L 520 450" />
            </g>

            {/* Highway colored centerlines matching Image 1 */}
            <g fill="none">
              <path d="M 0 160 Q 200 130 360 170 T 700 230" stroke="#f59e0b" strokeWidth="3" />
              <path d="M 360 50 L 350 170 L 330 260 L 350 380 L 360 500" stroke="#f59e0b" strokeWidth="3" />
              <path d="M 120 100 L 250 170 L 400 180 L 580 140" stroke="#fbbf24" strokeWidth="2.5" />
              <path d="M 220 250 L 520 240" stroke="#cbd5e1" strokeWidth="2" />
              <path d="M 420 120 L 410 400" stroke="#cbd5e1" strokeWidth="2" />
            </g>

            {/* District Labels matching Image 1 text */}
            <g fill="#64748b" fontSize="10" fontWeight="500">
              <text x="130" y="195">Kedoya Utara</text>
              <text x="125" y="245">Kedoya Selatan</text>
              <text x="210" y="190">Jelambar</text>
              <text x="260" y="140">Pekojan</text>
              <text x="270" y="160">Jembatan Lima</text>
              <text x="310" y="170">Keagungan</text>
              <text x="375" y="165">Pasar Baru</text>
              <text x="380" y="240">Gondangdia</text>
              <text x="440" y="70">Ancol Dreamland</text>
              <text x="445" y="82">Theme Park</text>
              <text x="540" y="125">Papanggo</text>
              <text x="500" y="145">Sunter Agung</text>
              <text x="520" y="190">Serdang</text>
              <text x="550" y="180">Sunter Jaya</text>
              <text x="560" y="260">Rawamangun</text>
              <text x="265" y="325">Gelora Bung Karno</text>
              <text x="270" y="337">Main Stadium</text>
              <text x="420" y="340">Kuningan Barat</text>
              <text x="260" y="375">Kebayoran Baru</text>
              <text x="140" y="330">South</text>
              <text x="135" y="342">Sukabumi</text>
            </g>

            {/* Central prominent "Jakarta" text matching Image 1 */}
            <text x="360" y="215" fill="#1e293b" fontSize="18" fontWeight="bold">
              Jakarta
            </text>

            {/* Big Hotspot Shaded Zone matching Image 1 */}
            <circle cx="360" cy="220" r="140" fill="url(#hotspotHalo)" />
            <circle cx="360" cy="220" r="140" fill="#ef4444" fillOpacity="0.12" stroke="#f87171" strokeWidth="1.5" strokeDasharray="4 4" />

            {/* Secondary Hotspot Circles */}
            <circle cx="300" cy="180" r="45" fill="url(#hotspotHalo)" />
            <circle cx="280" cy="245" r="38" fill="url(#hotspotHalo)" />
          </svg>

          {/* Location Markers (Red Pins matching Image 1) */}
          {markers.map((marker) => {
            const isSelected = activeHotspot.id === marker.area?.id
            const isHighPiled = marker.count >= 50

            return (
              <div
                key={marker.id}
                onClick={() => marker.area && handleSelect(marker.area)}
                className="absolute -translate-x-1/2 -translate-y-full cursor-pointer group transition-transform duration-200 hover:scale-125 z-10"
                style={{ left: `${marker.x}%`, top: `${marker.y}%` }}
              >
                {/* Ping wave for high piled hotspots */}
                {isHighPiled && (
                  <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-red-500 opacity-40 animate-ping pointer-events-none" />
                )}

                {/* SVG Pin matching Image 1 */}
                <div className="relative flex flex-col items-center">
                  <div
                    className={`w-5 h-5 rounded-full flex items-center justify-center shadow-md transition-all ${
                      isSelected
                        ? 'bg-[#069494] text-white ring-4 ring-teal-200'
                        : isHighPiled
                        ? 'bg-red-600 text-white ring-2 ring-white'
                        : 'bg-red-500 text-white'
                    }`}
                  >
                    <div className="w-1.5 h-1.5 rounded-full bg-white" />
                  </div>
                  <div className="w-0.5 h-1.5 bg-neutral-700/60" />

                  {/* Count badge on hover or hot cluster */}
                  {isHighPiled && (
                    <span className="absolute -top-4 bg-red-700 text-white text-[9px] font-bold px-1.5 py-0.2 rounded-full shadow-xs whitespace-nowrap">
                      {marker.count}
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {/* Selected Cluster Drawer bottom-left */}
        <div className="absolute bottom-3 left-3 max-w-xs bg-white/95 backdrop-blur-md p-3.5 rounded-xl border border-[#b2dede] shadow-lg text-xs space-y-1.5 z-20">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[#045959] flex items-center gap-1 truncate">
              <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
              Hotspot: {activeHotspot.nama}
            </span>
            <span className="bg-red-100 text-red-800 text-2xs px-1.5 py-0.5 rounded font-bold shrink-0">
              {activeHotspot.lonjakanPersen}
            </span>
          </div>

          <p className="text-neutral-600 text-2xs leading-relaxed line-clamp-2">
            {activeHotspot.deskripsi}
          </p>

          <div className="flex items-center justify-between pt-1 border-t border-neutral-100">
            <span className="text-neutral-500 text-2xs truncate max-w-[150px]">
              Isu: <strong className="text-neutral-800">{activeHotspot.isuUtama}</strong>
            </span>
            {onSelectCluster && (
              <button
                type="button"
                onClick={() => onSelectCluster(activeHotspot.nama)}
                className="inline-flex items-center gap-1 text-2xs font-bold text-[#069494] hover:text-[#045959] transition-colors shrink-0"
              >
                Tinjau Antrean <ChevronRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Zoom Controls (+ / -) matching Image 1 */}
        <div className="absolute bottom-4 right-4 flex flex-col gap-1 z-20">
          <button
            type="button"
            onClick={() => setZoomScale((prev) => Math.min(prev + 0.2, 1.8))}
            className="w-8 h-8 rounded-lg bg-white border border-[#d1e5e5] shadow-sm flex items-center justify-center font-bold text-neutral-700 hover:bg-[#e6f7f7] hover:text-[#069494] transition-all"
            title="Perbesar Peta"
          >
            <Plus size={16} />
          </button>
          <button
            type="button"
            onClick={() => setZoomScale((prev) => Math.max(prev - 0.2, 0.8))}
            className="w-8 h-8 rounded-lg bg-white border border-[#d1e5e5] shadow-sm flex items-center justify-center font-bold text-neutral-700 hover:bg-[#e6f7f7] hover:text-[#069494] transition-all"
            title="Perkecil Peta"
          >
            <Minus size={16} />
          </button>
          <button
            type="button"
            onClick={() => setZoomScale(1)}
            className="w-8 h-8 rounded-lg bg-white border border-[#d1e5e5] shadow-sm flex items-center justify-center text-neutral-600 hover:bg-[#e6f7f7] hover:text-[#069494] transition-all"
            title="Reset Zoom"
          >
            <Navigation size={14} />
          </button>
        </div>
      </div>
    </section>
  )
}

export default HotspotMap
