import React, { useState } from 'react'
import {
  Calendar,
  ChevronDown,
  Sparkles,
} from 'lucide-react'
import { ResolutionTrendChart } from './ResolutionTrendChart'
import { WordCloud } from './WordCloud'
import { HotspotMap } from './HotspotMap'

interface DashboardViewProps {
  onNavigateToLaporan: (clusterFilter?: string) => void
  onOpenInfographicModal: () => void
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigateToLaporan,
  onOpenInfographicModal,
}) => {
  const [dateRange, setDateRange] = useState('01/06/2026 - 30/11/2026')
  const [periodOption, setPeriodOption] = useState('6 bulan terakhir')
  const [selectedWilayah, setSelectedWilayah] = useState('Jakarta Barat')

  const handleWordSelect = (word: string) => {
    onNavigateToLaporan(word)
  }

  const handleClusterSelect = (clusterName: string) => {
    onNavigateToLaporan(clusterName)
  }

  return (
    <div className="space-y-5">
      {/* Top Filter Bar matching Image 1 */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-[#d1e5e5] shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          {/* Date range picker pill matching Image 1 */}
          <div className="flex items-center gap-2 bg-[#f0f6f6] border border-[#d1e5e5] rounded-xl px-3.5 py-1.5 text-xs text-neutral-700">
            <Calendar className="w-3.5 h-3.5 text-[#069494]" />
            <input
              type="text"
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value)}
              className="bg-transparent border-none text-xs font-semibold text-neutral-800 w-44 focus:outline-none"
              placeholder="DD MM YYYY - DD MM YYYY"
            />
          </div>

          {/* Period selector dropdown matching Image 1 */}
          <div className="relative">
            <select
              value={periodOption}
              onChange={(e) => setPeriodOption(e.target.value)}
              className="appearance-none bg-[#f0f6f6] border border-[#d1e5e5] rounded-xl pl-3.5 pr-8 py-1.5 text-xs font-semibold text-neutral-800 hover:border-[#069494] focus:outline-none focus:border-[#069494] transition-all cursor-pointer"
            >
              <option value="1 bulan terakhir">1 bulan terakhir</option>
              <option value="3 bulan terakhir">3 bulan terakhir</option>
              <option value="6 bulan terakhir">6 bulan terakhir</option>
              <option value="1 tahun terakhir">1 tahun terakhir</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-neutral-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {/* Wilayah Dropdown */}
          <div className="relative">
            <select
              value={selectedWilayah}
              onChange={(e) => setSelectedWilayah(e.target.value)}
              className="appearance-none bg-[#e6f7f7] border border-[#b2dede] rounded-xl pl-3.5 pr-8 py-1.5 text-xs font-bold text-[#045959] focus:outline-none transition-all cursor-pointer"
            >
              <option value="Jakarta Barat">Wilayah: Jakarta Barat</option>
              <option value="DKI Jakarta">Wilayah: Seluruh DKI Jakarta</option>
              <option value="Kota Tangerang">Wilayah: Kota Tangerang</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[#069494] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        {/* Shortcut to Infografis */}
        <button
          onClick={onOpenInfographicModal}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#069494] hover:bg-[#058585] text-white text-xs font-semibold shadow-sm transition-all"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Buat Infografis Bulan Ini</span>
        </button>
      </div>

      {/* 3 Metric Cards matching Image 1 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Laporan Masuk */}
        <div className="bg-white rounded-2xl border border-[#d1e5e5] p-5 shadow-sm space-y-2 hover:border-[#069494] transition-all">
          <div className="flex items-center justify-between text-xs font-semibold text-neutral-600">
            <span>Laporan Masuk</span>
            <span className="inline-flex items-center gap-1 text-2xs font-bold text-teal-800 bg-[#e6f7f7] border border-[#b2dede] px-2 py-0.5 rounded-full">
              +14.2% ↗
            </span>
          </div>
          <div className="text-3xl font-black text-neutral-900 tracking-tight">
            12.345
          </div>
          <div className="text-2xs text-teal-800 font-medium">
            Peningkatan signifikan
          </div>
        </div>

        {/* Card 2: Berdasarkan Kategori */}
        <div className="bg-white rounded-2xl border border-[#d1e5e5] p-5 shadow-sm space-y-2 hover:border-[#069494] transition-all">
          <div className="flex items-center justify-between text-xs font-semibold text-neutral-600">
            <span>Berdasarkan Kategori</span>
            <span className="inline-flex items-center gap-1 text-2xs font-bold text-purple-700 bg-purple-50 border border-purple-200 px-2 py-0.5 rounded-full">
              +2.1% ↘
            </span>
          </div>
          <div className="text-3xl font-black text-neutral-900 tracking-tight">
            6
          </div>
          <div className="text-2xs text-neutral-500 font-medium">
            Ragam isu yang muncul
          </div>
        </div>

        {/* Card 3: Urgensi Tinggi */}
        <div className="bg-white rounded-2xl border border-[#d1e5e5] p-5 shadow-sm space-y-2 hover:border-red-300 transition-all">
          <div className="flex items-center justify-between text-xs font-semibold text-neutral-600">
            <span>Urgensi Tinggi</span>
            <span className="inline-flex items-center gap-1 text-2xs font-bold text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
              ▲ -3.8%
            </span>
          </div>
          <div className="text-3xl font-black text-red-600 tracking-tight">
            789
          </div>
          <div className="text-2xs text-red-600 font-medium">
            Perlu ditangani segera
          </div>
        </div>
      </div>

      {/* Main Two-Column Layout matching Image 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column (Chart + Word Cloud) - 6 or 7 cols */}
        <div className="lg:col-span-6 space-y-5">
          {/* Line Chart */}
          <ResolutionTrendChart wilayah={selectedWilayah} />

          {/* Word Cloud */}
          <WordCloud onSelectWord={handleWordSelect} />
        </div>

        {/* Right Column (Hotspot Map) - 6 or 5 cols */}
        <div className="lg:col-span-6">
          <HotspotMap onSelectCluster={handleClusterSelect} />
        </div>
      </div>
    </div>
  )
}
