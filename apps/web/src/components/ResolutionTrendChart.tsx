import React, { useState } from 'react'
import { MONTHLY_TREND_DATA } from '../data/mockData'

interface ResolutionTrendChartProps {
  wilayah?: string
}

export const ResolutionTrendChart: React.FC<ResolutionTrendChartProps> = ({ wilayah = 'DKI Jakarta' }) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)

  const data = MONTHLY_TREND_DATA
  const width = 500
  const height = 190
  const paddingX = 40
  const paddingBottom = 30
  const paddingTop = 20

  const plotWidth = width - paddingX * 2
  const plotHeight = height - paddingTop - paddingBottom
  const maxY = 100

  const getX = (index: number) => paddingX + (index / (data.length - 1)) * plotWidth
  const getY = (value: number) => paddingTop + (1 - value / maxY) * plotHeight

  // Generate SVG path for Laporan Masuk
  const masukPoints = data.map((d, i) => `${getX(i)},${getY(d.masuk)}`).join(' ')
  // Generate SVG path for Laporan Diselesaikan
  const selesaiPoints = data.map((d, i) => `${getX(i)},${getY(d.selesai)}`).join(' ')

  const yTicks = [0, 20, 40, 60, 80, 100]

  return (
    <div className="bg-white rounded-2xl border border-[#d1e5e5] p-5 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-neutral-800">
          Grafik Penyelesaian Laporan di <span className="text-[#069494]">[{wilayah}]</span>
        </h3>
        <span className="text-2xs text-neutral-500 bg-[#f0f6f6] px-2 py-0.5 rounded-full border border-[#d1e5e5]">
          Pembaruan Real-Time
        </span>
      </div>

      <div className="relative w-full h-[180px]">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full overflow-visible">
          {/* Horizontal Grid lines */}
          {yTicks.map((tick) => {
            const y = getY(tick)
            return (
              <g key={tick}>
                <line
                  x1={paddingX}
                  y1={y}
                  x2={width - paddingX}
                  y2={y}
                  stroke="#e2eeee"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <text
                  x={paddingX - 10}
                  y={y + 3}
                  fontSize="10"
                  fill="#94a3b8"
                  textAnchor="end"
                >
                  {tick}
                </text>
              </g>
            )
          })}

          {/* Area Fill for Laporan Masuk */}
          <polygon
            points={`${getX(0)},${getY(0)} ${masukPoints} ${getX(data.length - 1)},${getY(0)}`}
            fill="#069494"
            fillOpacity="0.06"
          />

          {/* Line: Laporan Masuk (Teal) */}
          <polyline
            fill="none"
            stroke="#069494"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={masukPoints}
          />

          {/* Line: Laporan Diselesaikan (Cyan / Blue) */}
          <polyline
            fill="none"
            stroke="#1cbad6"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={selesaiPoints}
          />

          {/* Markers & Hover areas */}
          {data.map((d, i) => {
            const x = getX(i)
            const yMasuk = getY(d.masuk)
            const ySelesai = getY(d.selesai)
            const isHovered = hoveredIndex === i

            return (
              <g
                key={d.bulan}
                onMouseEnter={() => setHoveredIndex(i)}
                onMouseLeave={() => setHoveredIndex(null)}
                className="cursor-pointer"
              >
                {/* Vertical guide line on hover */}
                {isHovered && (
                  <line
                    x1={x}
                    y1={paddingTop}
                    x2={x}
                    y2={height - paddingBottom}
                    stroke="#cbd5e1"
                    strokeDasharray="2 2"
                    strokeWidth="1"
                  />
                )}

                {/* X Axis Label */}
                <text
                  x={x}
                  y={height - 8}
                  fontSize="11"
                  fill={isHovered ? '#045959' : '#64748b'}
                  fontWeight={isHovered ? 'bold' : 'normal'}
                  textAnchor="middle"
                >
                  {d.bulan}
                </text>

                {/* Point: Masuk */}
                <circle
                  cx={x}
                  cy={yMasuk}
                  r={isHovered ? 5.5 : 4}
                  fill="#ffffff"
                  stroke="#069494"
                  strokeWidth="2.5"
                />

                {/* Point: Selesai */}
                <circle
                  cx={x}
                  cy={ySelesai}
                  r={isHovered ? 5.5 : 4}
                  fill="#ffffff"
                  stroke="#1cbad6"
                  strokeWidth="2.5"
                />

                {/* Invisible wide hit area */}
                <rect
                  x={x - 20}
                  y={paddingTop}
                  width="40"
                  height={plotHeight}
                  fill="transparent"
                />
              </g>
            )
          })}
        </svg>

        {/* Hover Tooltip */}
        {hoveredIndex !== null && (
          <div
            className="absolute top-1 bg-white/95 backdrop-blur-md px-3 py-2 rounded-xl border border-[#b2dede] shadow-lg text-xs pointer-events-none z-10 space-y-1"
            style={{
              left: `${(hoveredIndex / (data.length - 1)) * 75 + 10}%`,
              transform: 'translateX(-50%)',
            }}
          >
            <p className="font-bold text-neutral-800 border-b border-neutral-100 pb-1">
              Bulan {data[hoveredIndex].bulan} 2026
            </p>
            <div className="flex items-center gap-2 text-2xs">
              <span className="w-2 h-2 rounded-full bg-[#069494]" />
              <span className="text-neutral-600">Laporan Masuk:</span>
              <strong className="text-neutral-900">{data[hoveredIndex].masuk}</strong>
            </div>
            <div className="flex items-center gap-2 text-2xs">
              <span className="w-2 h-2 rounded-full bg-[#1cbad6]" />
              <span className="text-neutral-600">Diselesaikan:</span>
              <strong className="text-neutral-900">{data[hoveredIndex].selesai}</strong>
            </div>
            <div className="text-2xs text-[#069494] font-semibold pt-0.5">
              Tingkat Resolusi: {Math.round((data[hoveredIndex].selesai / data[hoveredIndex].masuk) * 100)}%
            </div>
          </div>
        )}
      </div>

      {/* Legend matching Image 1 */}
      <div className="flex items-center justify-center gap-6 mt-3 pt-2 border-t border-neutral-100 text-xs">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center justify-center w-3 h-3 rounded-full border-2 border-[#069494] bg-white">
            <span className="w-1 h-1 rounded-full bg-[#069494]" />
          </span>
          <span className="text-neutral-600 font-medium text-2xs">Laporan masuk</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center justify-center w-3 h-3 rounded-full border-2 border-[#1cbad6] bg-white">
            <span className="w-1 h-1 rounded-full bg-[#1cbad6]" />
          </span>
          <span className="text-neutral-600 font-medium text-2xs">Laporan diselesaikan</span>
        </div>
      </div>
    </div>
  )
}
