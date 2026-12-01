import React from 'react'

interface WordCloudProps {
  onSelectWord?: (word: string) => void
}

export const WordCloud: React.FC<WordCloudProps> = ({ onSelectWord }) => {
  return (
    <div className="bg-[#cbd5e1]/50 rounded-2xl p-4 border border-[#94a3b8]/30 shadow-inner flex flex-col h-[200px] relative overflow-hidden select-none">
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs font-bold text-neutral-700 tracking-wide">Live Word Cloud</span>
      </div>

      <div className="relative flex-1 flex items-center justify-center p-2">
        {/* Left vertical text matching Image 1 */}
        <div
          onClick={() => onSelectWord?.('Lampu merah mati')}
          className="absolute left-1 top-1/2 -translate-y-1/2 -rotate-90 origin-center text-xs font-semibold text-neutral-800 hover:text-[#069494] cursor-pointer whitespace-nowrap transition-colors"
          title="Klik untuk filter aduan: Lampu merah mati"
        >
          Lampu merah mati
        </div>

        {/* Right vertical text matching Image 1 */}
        <div
          onClick={() => onSelectWord?.('Trotoar Stasiun Grogol Rusak')}
          className="absolute right-1 top-1/2 -translate-y-1/2 rotate-90 origin-center text-xs font-semibold text-neutral-800 hover:text-[#069494] cursor-pointer whitespace-nowrap transition-colors"
          title="Klik untuk filter aduan: Trotoar Stasiun Grogol Rusak"
        >
          Trotoar Stasiun Grogol Rusak
        </div>

        {/* Center Tag Cloud content matching Image 1 */}
        <div className="flex flex-col items-center justify-center text-center space-y-1 px-8">
          {/* Top row mini tags */}
          <div className="flex items-center gap-6 text-xs font-medium text-neutral-700">
            <span
              onClick={() => onSelectWord?.('Premanisme')}
              className="cursor-pointer hover:text-[#069494] hover:scale-105 transition-all text-2xs"
            >
              Premanisme
            </span>
            <span
              onClick={() => onSelectWord?.('Pungli')}
              className="cursor-pointer hover:text-[#069494] hover:scale-105 transition-all text-xs font-semibold text-neutral-800"
            >
              Pungli
            </span>
            <span
              onClick={() => onSelectWord?.('Jalan Rusak')}
              className="cursor-pointer hover:text-[#069494] hover:scale-105 transition-all text-base font-bold text-neutral-900"
            >
              Jalan Rusak
            </span>
          </div>

          {/* Middle second row */}
          <div className="flex items-center gap-4 text-xs text-neutral-700">
            <span
              onClick={() => onSelectWord?.('Pencurian')}
              className="cursor-pointer hover:text-[#069494] text-xs font-medium"
            >
              Pencurian
            </span>
            <span
              onClick={() => onSelectWord?.('Begal')}
              className="cursor-pointer hover:text-[#069494] text-xs font-semibold text-neutral-800"
            >
              Begal
            </span>
          </div>

          {/* Central dominant keyword matching Image 1 */}
          <div
            onClick={() => onSelectWord?.('Mati Lampu Grogol')}
            className="cursor-pointer text-2xl sm:text-3xl font-black text-neutral-900 tracking-tight hover:text-[#069494] hover:scale-105 transition-all py-0.5"
            title="Isu Paling Menumpuk: Mati Lampu Grogol (128 Laporan)"
          >
            Mati Lampu Grogol
          </div>

          {/* Sub headline words */}
          <div className="flex items-center gap-5">
            <span
              onClick={() => onSelectWord?.('Grogol Pemadaman Listrik')}
              className="cursor-pointer hover:text-[#069494] text-xs font-medium text-neutral-700"
            >
              Grogol Pemadaman Listrik
            </span>
            <span
              onClick={() => onSelectWord?.('Slipi Macet')}
              className="cursor-pointer hover:text-[#069494] hover:scale-105 transition-all text-lg font-bold text-neutral-900"
            >
              Slipi Macet
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

export default WordCloud
