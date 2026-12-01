import React, { useState, useRef } from 'react'
import {
  X,
  FileDown,
  Printer,
  CheckCircle2,
  Layers,
  Sparkles,
  TrendingUp,
  MapPin,
  ShieldCheck,
  Building2,
  Copy,
  AlertCircle
} from 'lucide-react'

interface InfographicModalProps {
  isOpen: boolean
  onClose: () => void
  currentMonth?: string
  wilayah?: string
}

export const InfographicModal: React.FC<InfographicModalProps> = ({
  isOpen,
  onClose,
  currentMonth = 'November 2026',
  wilayah = 'Jakarta Barat',
}) => {
  const [selectedPeriod, setSelectedPeriod] = useState(currentMonth)
  const [selectedWilayah, setSelectedWilayah] = useState(wilayah)
  const [copiedWA, setCopiedWA] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const posterRef = useRef<HTMLDivElement>(null)

  if (!isOpen) return null

  // Mail Merge Data bindings (processed dynamic backend representation)
  const mailMergeData = {
    BULAN_LAPORAN: selectedPeriod,
    WILAYAH_PEMDA: selectedWilayah,
    TOTAL_MASUK: '12.345',
    TOTAL_DISELESAIKAN: '11.628',
    PERSENTASE_SELESAI: '94.2%',
    URGENSI_TINGGI: '789',
    HOTSPOT_UTAMA: 'Grogol Petamburan',
    HOTSPOT_LAPORAN_COUNT: '128 Laporan Serupa',
    HOTSPOT_ISU: 'Mati Lampu PJU & Lubang Jalan',
    OPD_TERCEPAT: 'Dinas Bina Marga',
    RATA_RESPON_HOURS: '2.4 Jam',
    INTEGRASI_STATUS: 'Direct OPD Dashboard & WhatsApp Liaison Sync',
    NOMOR_DOKUMEN: `INF-SGMT/${selectedPeriod.replace(' ', '-')}/009`,
  }

  const handlePrintPdf = () => {
    setIsGenerating(true)
    setTimeout(() => {
      setIsGenerating(false)
      window.print()
    }, 400)
  }

  const handleDownloadPng = () => {
    setIsGenerating(true)
    setTimeout(() => {
      setIsGenerating(false)
      // Provide a clean SVG/PNG download simulation
      const svgData = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1100">
        <rect width="800" height="1100" fill="#f4f8f8"/>
        <text x="40" y="80" font-family="sans-serif" font-size="28" font-weight="bold" fill="#045959">SIGMATA - REKAPITULASI LAPORAN BULANAN</text>
        <text x="40" y="120" font-family="sans-serif" font-size="18" fill="#069494">Periode: ${mailMergeData.BULAN_LAPORAN} • Wilayah: ${mailMergeData.WILAYAH_PEMDA}</text>
        <text x="40" y="180" font-family="sans-serif" font-size="16" fill="#1e293b">Total Laporan Masuk: ${mailMergeData.TOTAL_MASUK} | Terselesaikan: ${mailMergeData.TOTAL_DISELESAIKAN} (${mailMergeData.PERSENTASE_SELESAI})</text>
        <text x="40" y="220" font-family="sans-serif" font-size="16" fill="#1e293b">Hotspot Utama: ${mailMergeData.HOTSPOT_UTAMA} (${mailMergeData.HOTSPOT_LAPORAN_COUNT})</text>
      </svg>`
      const blob = new Blob([svgData], { type: 'image/svg+xml' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `Infografis-Sigmata-${selectedPeriod.replace(' ', '_')}.svg`
      a.click()
      URL.revokeObjectURL(url)
    }, 600)
  }

  const handleCopyWhatsAppText = () => {
    const text = `📢 *REKAPITULASI BULANAN SIGMATA*
📍 *Wilayah:* ${mailMergeData.WILAYAH_PEMDA}
🗓️ *Periode:* ${mailMergeData.BULAN_LAPORAN}

📊 *Ringkasan Aduan Warga:*
• Total Laporan Masuk: *${mailMergeData.TOTAL_MASUK}* aduan
• Laporan Terselesaikan: *${mailMergeData.TOTAL_DISELESAIKAN}* (${mailMergeData.PERSENTASE_SELESAI})
• Laporan Urgensi Tinggi: *${mailMergeData.URGENSI_TINGGI}*

🔥 *Hotspot Penumpukan Tertinggi:*
• Area: *${mailMergeData.HOTSPOT_UTAMA}* (${mailMergeData.HOTSPOT_LAPORAN_COUNT})
• Isu Dominan: ${mailMergeData.HOTSPOT_ISU}
• Tindak Lanjut: Ditugaskan manual via Human-in-the-Loop ke OPD terkait

⚡ *Performa Penanganan OPD:*
• Respon Tercepat: *${mailMergeData.OPD_TERCEPAT}* (Rata-rata ${mailMergeData.RATA_RESPON_HOURS})
• Kanal Disposisi: Dashboard OPD Terintegrasi & Notifikasi WhatsApp Resmi

_Sistem Informasi Pengaduan & Manajemen Kota Sigmata_`

    navigator.clipboard.writeText(text)
    setCopiedWA(true)
    setTimeout(() => setCopiedWA(false), 3000)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl border border-[#b2dede] overflow-hidden my-auto">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-r from-[#045959] to-[#069494] text-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center border border-white/20">
              <Sparkles className="w-5 h-5 text-teal-200" />
            </div>
            <div>
              <h2 className="text-lg font-bold">Laporan Bulanan Otomatis (1-Click Infografis)</h2>
              <p className="text-xs text-teal-100">
                Konsep Mail Merge Backend: Template infografis resmi diisi otomatis dengan data agregasi bulanan.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Toolbar Controls */}
        <div className="px-6 py-3 bg-[#f0f6f6] border-b border-[#d1e5e5] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 font-semibold text-neutral-700">
              <span>Periode:</span>
              <select
                value={selectedPeriod}
                onChange={(e) => setSelectedPeriod(e.target.value)}
                className="bg-white border border-[#d1e5e5] rounded-lg px-2.5 py-1 text-xs font-medium text-neutral-800 focus:outline-none focus:border-[#069494]"
              >
                <option value="November 2026">November 2026 (Bulan Berjalan)</option>
                <option value="Oktober 2026">Oktober 2026</option>
                <option value="September 2026">September 2026</option>
              </select>
            </label>

            <label className="flex items-center gap-1.5 font-semibold text-neutral-700">
              <span>Wilayah:</span>
              <select
                value={selectedWilayah}
                onChange={(e) => setSelectedWilayah(e.target.value)}
                className="bg-white border border-[#d1e5e5] rounded-lg px-2.5 py-1 text-xs font-medium text-neutral-800 focus:outline-none focus:border-[#069494]"
              >
                <option value="Jakarta Barat">Jakarta Barat</option>
                <option value="DKI Jakarta Seluruhnya">DKI Jakarta Seluruhnya</option>
                <option value="Kota Tangerang">Kota Tangerang</option>
              </select>
            </label>

            <span className="bg-[#e6f7f7] text-[#045959] px-2.5 py-1 rounded-full text-2xs font-semibold border border-[#b2dede]">
              Mail Merge Engine: Siap
            </span>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopyWhatsAppText}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#069494] text-[#069494] bg-white hover:bg-[#e6f7f7] font-semibold transition-all shadow-sm"
              title="Salin teks rangkuman siap siar untuk grup WhatsApp Humas"
            >
              {copiedWA ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Tersalin!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin Teks WhatsApp</span>
                </>
              )}
            </button>

            <button
              onClick={handleDownloadPng}
              disabled={isGenerating}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#d1e5e5] text-neutral-700 bg-white hover:bg-neutral-50 font-semibold transition-all shadow-sm"
            >
              <FileDown className="w-3.5 h-3.5 text-neutral-600" />
              <span>Unduh Poster (SVG/PNG)</span>
            </button>

            <button
              onClick={handlePrintPdf}
              disabled={isGenerating}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#069494] text-white hover:bg-[#058585] font-semibold transition-all shadow-sm"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak / Simpan PDF</span>
            </button>
          </div>
        </div>

        {/* Modal Body: Poster Preview & Variable Drawer */}
        <div className="flex-1 overflow-y-auto p-6 bg-[#f4f8f8] flex flex-col lg:flex-row gap-6">
          {/* Main Poster Preview Styled in Mobile Teal Palette */}
          <div className="flex-1 flex justify-center">
            <div
              ref={posterRef}
              className="w-full max-w-[640px] bg-white rounded-2xl shadow-xl border border-[#d1e5e5] overflow-hidden flex flex-col print:border-none print:shadow-none"
              style={{ minHeight: '820px' }}
            >
              {/* Poster Top Banner */}
              <div className="bg-gradient-to-r from-[#045959] via-[#069494] to-[#1cbad6] p-6 text-white relative overflow-hidden">
                <div className="absolute -right-10 -bottom-10 w-44 h-44 rounded-full bg-white/10 blur-xl pointer-events-none" />
                <div className="flex items-start justify-between relative z-10">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-white flex items-center justify-center font-black text-xl text-[#069494] shadow-md">
                      S
                    </div>
                    <div>
                      <span className="text-2xs font-extrabold tracking-widest text-teal-200 uppercase">
                        PEMERINTAH KOTA ADMINISTRASI • SISTEM SIGMATA
                      </span>
                      <h1 className="text-xl font-black tracking-tight leading-tight">
                        LAPORAN RANGKUMAN BULANAN
                      </h1>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-2xs bg-white/20 backdrop-blur-md px-2.5 py-1 rounded-full font-bold">
                      {mailMergeData.BULAN_LAPORAN}
                    </span>
                    <p className="text-3xs text-teal-100 mt-1">{mailMergeData.NOMOR_DOKUMEN}</p>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-white/20 flex items-center justify-between text-xs text-teal-50">
                  <span>Wilayah Pantauan: <strong>{mailMergeData.WILAYAH_PEMDA}</strong></span>
                  <span>Mail Merge Mode: <strong>Otomatis Backend</strong></span>
                </div>
              </div>

              {/* Poster Body */}
              <div className="p-6 space-y-5 bg-white flex-1">
                {/* 3 Main Stat Cards */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-[#f0f6f6] border border-[#d1e5e5] rounded-xl p-3.5 text-center">
                    <p className="text-2xs font-bold text-neutral-500 uppercase">Total Aduan</p>
                    <p className="text-2xl font-black text-[#045959] mt-0.5">{mailMergeData.TOTAL_MASUK}</p>
                    <span className="inline-block mt-1 text-2xs text-[#069494] font-semibold bg-[#e6f7f7] px-2 py-0.5 rounded-full">
                      +14.2% Signifikan
                    </span>
                  </div>

                  <div className="bg-[#e8f8fb] border border-[#b9eaf2] rounded-xl p-3.5 text-center">
                    <p className="text-2xs font-bold text-neutral-500 uppercase">Terselesaikan</p>
                    <p className="text-2xl font-black text-[#1cbad6] mt-0.5">{mailMergeData.PERSENTASE_SELESAI}</p>
                    <span className="inline-block mt-1 text-2xs text-[#117080] font-semibold bg-white/80 px-2 py-0.5 rounded-full">
                      {mailMergeData.TOTAL_DISELESAIKAN} Kasus
                    </span>
                  </div>

                  <div className="bg-red-50 border border-red-200 rounded-xl p-3.5 text-center">
                    <p className="text-2xs font-bold text-red-600 uppercase">Urgensi Tinggi</p>
                    <p className="text-2xl font-black text-red-600 mt-0.5">{mailMergeData.URGENSI_TINGGI}</p>
                    <span className="inline-block mt-1 text-2xs text-red-700 font-semibold bg-white/80 px-2 py-0.5 rounded-full">
                      SLA Terjaga 98%
                    </span>
                  </div>
                </div>

                {/* Hotspot & Clustering Highlight Callout */}
                <div className="bg-gradient-to-br from-[#fef2f2] to-[#fff1f2] border border-red-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-red-800">
                      <MapPin className="w-4 h-4 text-red-600" />
                      AREA HOTSPOT UTAMA (PENUMPUKAN ADUAN)
                    </span>
                    <span className="bg-red-600 text-white text-2xs px-2 py-0.5 rounded-full font-bold">
                      {mailMergeData.HOTSPOT_LAPORAN_COUNT}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-700 font-semibold">
                    Kawasan {mailMergeData.HOTSPOT_UTAMA}
                  </p>
                  <p className="text-2xs text-neutral-600 leading-relaxed">
                    Sistem mendeteksi lonjakan tinggi laporan sejenis ({mailMergeData.HOTSPOT_ISU}). 
                    Melalui dashboard <em>Human-in-the-Loop</em>, laporan berkerumun ini berhasil diprioritaskan dan ditugaskan serentak ke OPD terkait.
                  </p>
                </div>

                {/* Top 3 Issues Breakdown */}
                <div className="border border-[#d1e5e5] rounded-xl p-4 bg-white space-y-3">
                  <h3 className="text-xs font-bold text-neutral-800 flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-[#069494]" /> 3 ISU TERBANYAK BULAN INI
                  </h3>
                  <div className="space-y-2 text-xs">
                    <div>
                      <div className="flex justify-between font-semibold text-2xs text-neutral-700 mb-1">
                        <span>1. Penerangan Jalan & Lampu Mati (PJU)</span>
                        <span className="text-[#069494] font-bold">38% (4.691 aduan)</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-neutral-100 overflow-hidden">
                        <div className="h-full bg-[#069494] rounded-full" style={{ width: '38%' }} />
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between font-semibold text-2xs text-neutral-700 mb-1">
                        <span>2. Kerusakan Aspal & Lubang Jalan</span>
                        <span className="text-[#1cbad6] font-bold">29% (3.580 aduan)</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-neutral-100 overflow-hidden">
                        <div className="h-full bg-[#1cbad6] rounded-full" style={{ width: '29%' }} />
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between font-semibold text-2xs text-neutral-700 mb-1">
                        <span>3. Kemacetan & Traffic Light Tidak Berfungsi</span>
                        <span className="text-[#045959] font-bold">18% (2.222 aduan)</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-neutral-100 overflow-hidden">
                        <div className="h-full bg-[#045959] rounded-full" style={{ width: '18%' }} />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Dispatch & WhatsApp Integration Highlights */}
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="border border-[#d1e5e5] rounded-xl p-3 bg-[#f0f6f6] space-y-1">
                    <span className="text-2xs font-bold text-neutral-500 uppercase flex items-center gap-1">
                      <Building2 className="w-3.5 h-3.5 text-[#069494]" /> OPD Respon Tercepat
                    </span>
                    <p className="font-bold text-neutral-800 text-xs">{mailMergeData.OPD_TERCEPAT}</p>
                    <p className="text-2xs text-[#069494] font-semibold">Rata-rata Respon: {mailMergeData.RATA_RESPON_HOURS}</p>
                  </div>

                  <div className="border border-[#d1e5e5] rounded-xl p-3 bg-[#e8f8fb] space-y-1">
                    <span className="text-2xs font-bold text-neutral-500 uppercase flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#117080]" /> Jalur Integrasi
                    </span>
                    <p className="font-bold text-neutral-800 text-xs">Dashboard OPD + WhatsApp</p>
                    <p className="text-2xs text-emerald-700 font-semibold">Terkirim Otomatis (Tanpa Email)</p>
                  </div>
                </div>

                {/* Footer with validation */}
                <div className="pt-3 border-t border-neutral-200 flex items-center justify-between text-2xs text-neutral-500">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 bg-neutral-100 border border-neutral-300 rounded flex items-center justify-center font-mono text-3xs font-bold text-neutral-700">
                      QR
                    </div>
                    <span>Diverifikasi Digital oleh SIGMATA Gov Engine</span>
                  </div>
                  <span>Dicetak otomatis: 30 Nov 2026, 07:37 WIB</span>
                </div>
              </div>
            </div>
          </div>

          {/* Sidebar / Variables Inspector Drawer */}
          <div className="w-full lg:w-80 space-y-4">
            <div className="bg-white rounded-xl border border-[#d1e5e5] p-4 shadow-sm space-y-3">
              <h3 className="text-xs font-bold text-neutral-800 uppercase tracking-wide flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#069494]" /> Konsep Mail Merge Backend
              </h3>
              <p className="text-2xs text-neutral-600 leading-relaxed">
                Fitur ini memenuhi kebutuhan rutin pemerintah yang mempublikasikan poster/infografis bulanan. 
                Satu template desain tunggal dipadukan dengan nilai variabel dinamis yang diekstraksi dari database pengaduan.
              </p>

              <div className="border-t border-neutral-100 pt-3 space-y-2">
                <span className="text-2xs font-bold text-neutral-700">Variabel Mail-Merge Terisi:</span>
                <div className="bg-[#f8fafc] p-2.5 rounded-lg border border-neutral-200 text-2xs font-mono space-y-1 text-neutral-700 max-h-56 overflow-y-auto">
                  <div><strong className="text-[#069494]">{'{{BULAN}}'}</strong>: {mailMergeData.BULAN_LAPORAN}</div>
                  <div><strong className="text-[#069494]">{'{{TOTAL_MASUK}}'}</strong>: {mailMergeData.TOTAL_MASUK}</div>
                  <div><strong className="text-[#069494]">{'{{RATE_SELESAI}}'}</strong>: {mailMergeData.PERSENTASE_SELESAI}</div>
                  <div><strong className="text-[#069494]">{'{{HOTSPOT_AREA}}'}</strong>: {mailMergeData.HOTSPOT_UTAMA}</div>
                  <div><strong className="text-[#069494]">{'{{JUMLAH_SERUPA}}'}</strong>: {mailMergeData.HOTSPOT_LAPORAN_COUNT}</div>
                  <div><strong className="text-[#069494]">{'{{OPD_TERBAIK}}'}</strong>: {mailMergeData.OPD_TERCEPAT}</div>
                  <div><strong className="text-[#069494]">{'{{NOTIF_CHANNEL}}'}</strong>: WhatsApp API</div>
                </div>
              </div>
            </div>

            <div className="bg-amber-50 rounded-xl border border-amber-200 p-4 text-2xs text-amber-900 space-y-2">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertCircle className="w-4 h-4 text-amber-700" />
                Catatan Alur Penugasan & Integrasi
              </div>
              <p className="leading-relaxed">
                Alur penugasan OPD langsung dialirkan ke Dashboard masing-masing OPD dan pesan WhatsApp (bukan email) melalui bot gateway terintegrasi.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
