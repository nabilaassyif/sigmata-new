import React, { useState } from 'react'
import {
  X,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Send,
  MessageSquare,
  ShieldCheck,
} from 'lucide-react'
import { OPDS_LIST } from '../data/mockData'
import type { ComplaintReport } from '../data/mockData'

interface ReportDetailModalProps {
  report: ComplaintReport | null
  isOpen: boolean
  onClose: () => void
  onAssign: (reportId: string, opdId: string, opdName: string) => void
}

export const ReportDetailModal: React.FC<ReportDetailModalProps> = ({
  report,
  isOpen,
  onClose,
  onAssign,
}) => {
  const [selectedOpdId, setSelectedOpdId] = useState(report?.assignedAgencyId || '')
  const [assigning, setAssigning] = useState(false)
  const [justAssigned, setJustAssigned] = useState(false)

  if (!isOpen || !report) return null

  const handleManualAssign = () => {
    if (!selectedOpdId) return
    const opd = OPDS_LIST.find((o) => o.id === selectedOpdId)
    if (!opd) return
    setAssigning(true)
    setTimeout(() => {
      onAssign(report.id, opd.id, opd.nama)
      setAssigning(false)
      setJustAssigned(true)
      setTimeout(() => {
        setJustAssigned(false)
        onClose()
      }, 1400)
    }, 600)
  }

  const selectedOpd = OPDS_LIST.find((o) => o.id === selectedOpdId)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl border border-[#b2dede] overflow-hidden my-auto">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#d1e5e5] bg-[#f0f6f6]">
          <div className="flex items-center gap-3">
            <span className="bg-[#069494] text-white font-mono text-xs font-bold px-2.5 py-1 rounded-lg">
              {report.id}
            </span>
            <div>
              <h2 className="text-base font-bold text-neutral-800">
                Tinjauan Laporan & Disposisi Manual (Human-in-the-Loop)
              </h2>
              <p className="text-xs text-neutral-500">
                Tanggal Masuk: {report.tanggal} • Lokasi: {report.lokasi}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white hover:bg-neutral-100 flex items-center justify-center text-neutral-600 border border-neutral-200 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* AI Model Confidence Assessment Alert */}
          <div
            className={`rounded-xl p-4 border flex items-start gap-3.5 ${
              report.confidenceScore < 70
                ? 'bg-amber-50/80 border-amber-300 text-amber-950'
                : 'bg-emerald-50 border-emerald-300 text-emerald-950'
            }`}
          >
            {report.confidenceScore < 70 ? (
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            ) : (
              <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            )}
            <div className="flex-1 text-xs space-y-1">
              <div className="flex items-center justify-between font-bold">
                <span>
                  {report.confidenceScore < 70
                    ? 'Model AI Tidak Yakin — Membutuhkan Validasi Petugas (Human-in-the-Loop)'
                    : 'Model AI Yakin — Telah Teridentifikasi Otomatis'}
                </span>
                <span className="font-mono text-sm px-2 py-0.5 rounded-full bg-white border border-amber-300 font-extrabold text-amber-800">
                  Confidence Score: {report.confidenceScore}%
                </span>
              </div>
              <p className="leading-relaxed text-neutral-700">
                {report.confidenceScore < 70
                  ? 'Klasifikasi teks dan citra menunjukkan ambiguitas antara beberapa dinas teknis (misal: perbaikan lampu jalan versus infrastruktur aspal). Laporan harus ditugaskan secara manual oleh operator agar tidak salah sasaran.'
                  : 'Sistem memiliki keyakinan tinggi atas kategori dan instansi yang berwenang menindaklanjuti.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Left Column: Complaint Details & Photo */}
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-2">
                  Detail Aduan Masyarakat
                </h3>
                <div className="bg-[#f4f8f8] rounded-xl border border-[#d1e5e5] p-4 space-y-3 text-xs">
                  <div>
                    <span className="text-neutral-500 font-medium">Isu / Perihal:</span>
                    <p className="font-bold text-neutral-900 text-sm mt-0.5">{report.isuHal}</p>
                  </div>
                  <div>
                    <span className="text-neutral-500 font-medium">Kategori Sistem:</span>
                    <span className="ml-2 bg-[#e6f7f7] text-[#045959] px-2 py-0.5 rounded font-semibold border border-[#b2dede]">
                      {report.kategori}
                    </span>
                  </div>
                  <div>
                    <span className="text-neutral-500 font-medium">Uraian Masalah:</span>
                    <p className="mt-1 text-neutral-800 leading-relaxed bg-white p-3 rounded-lg border border-neutral-200">
                      "{report.description}"
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-neutral-200 text-2xs text-neutral-600">
                    <div>
                      Pelapor: <strong>{report.pelapor}</strong>
                    </div>
                    <div>
                      Sifat: <strong>{report.isPublic ? 'Publik' : 'Pribadi/Rahasia'}</strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* Citizen Photo Evidence */}
              {report.fotoUrl && (
                <div>
                  <h3 className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-2">
                    Foto Bukti Kejadian
                  </h3>
                  <div className="rounded-xl overflow-hidden border border-[#d1e5e5] max-h-52 bg-neutral-900 flex items-center justify-center">
                    <img
                      src={report.fotoUrl}
                      alt="Foto bukti pengaduan"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Cluster aggregation & Manual Assignment */}
            <div className="space-y-4">
              {/* Cluster Corroborations */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold text-neutral-500 uppercase tracking-wider">
                    Akumulasi Laporan Serupa
                  </h3>
                  <span className="bg-red-50 text-red-700 text-2xs px-2.5 py-0.5 rounded-full font-bold border border-red-200">
                    {report.jumlahLaporanSerupa} Laporan Menumpuk
                  </span>
                </div>
                <div className="bg-[#f0f6f6] rounded-xl border border-[#d1e5e5] p-3 text-xs space-y-2">
                  <p className="text-2xs text-neutral-600 leading-relaxed">
                    Sistem mengelompokkan laporan serupa dalam radius <strong>500 meter</strong> agar operator tidak perlu memverifikasi satu per satu secara berulang.
                  </p>
                  {report.similarReportsPreview && report.similarReportsPreview.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {report.similarReportsPreview.map((item) => (
                        <div
                          key={item.id}
                          className="bg-white p-2.5 rounded-lg border border-neutral-200 text-2xs space-y-0.5"
                        >
                          <div className="flex justify-between text-neutral-500 font-medium">
                            <span className="font-mono text-[#069494]">{item.id}</span>
                            <span>{item.waktu} ({item.jarakMeter}m)</span>
                          </div>
                          <p className="text-neutral-800 font-normal">"{item.catatan}"</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Assignment Form Section */}
              <div className="bg-white rounded-xl border-2 border-[#b2dede] p-4 space-y-3">
                <h3 className="text-xs font-bold text-[#045959] uppercase tracking-wider flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-[#069494]" /> Penugasan Manual ke Lembaga/OPD
                </h3>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-neutral-700">
                    Pilih Instansi / OPD yang Berwenang:
                  </label>
                  <select
                    value={selectedOpdId}
                    onChange={(e) => setSelectedOpdId(e.target.value)}
                    className="w-full bg-[#f4f8f8] border border-[#d1e5e5] rounded-lg px-3 py-2 text-xs font-medium text-neutral-800 focus:outline-none focus:border-[#069494]"
                  >
                    <option value="">-- Pilih Lembaga / OPD --</option>
                    {OPDS_LIST.map((opd) => (
                      <option key={opd.id} value={opd.id}>
                        {opd.nama} ({opd.code})
                      </option>
                    ))}
                  </select>
                </div>

                {selectedOpd && (
                  <div className="bg-[#e6f7f7] border border-[#b2dede] rounded-lg p-3 text-2xs space-y-1 text-[#045959]">
                    <div className="flex items-center gap-1.5 font-bold">
                      <MessageSquare className="w-3.5 h-3.5 text-[#069494]" />
                      Integrasi WhatsApp & Dashboard OPD:
                    </div>
                    <p>
                      Petugas Penghubung: <strong>{selectedOpd.liaisonOfficer}</strong>
                    </p>
                    <p>
                      WhatsApp Hotline: <strong>{selectedOpd.whatsappNumber}</strong>
                    </p>
                    <p className="text-neutral-600">
                      SLA Target Penanganan: <strong>{selectedOpd.slaTargetHours} Jam</strong>
                    </p>
                  </div>
                )}

                {justAssigned ? (
                  <div className="bg-emerald-50 border border-emerald-300 rounded-lg p-3 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Disposisi berhasil diteruskan ke Dashboard OPD & Notifikasi WhatsApp terkirim!</span>
                  </div>
                ) : (
                  <button
                    onClick={handleManualAssign}
                    disabled={!selectedOpdId || assigning}
                    className="w-full py-2.5 rounded-lg bg-[#069494] hover:bg-[#058585] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-50"
                  >
                    {assigning ? (
                      <span>Mengalirkan ke Dashboard OPD & WhatsApp...</span>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>Tugaskan & Kirim Notifikasi WhatsApp</span>
                      </>
                    )}
                  </button>
                )}

                <p className="text-3xs text-neutral-500 leading-tight">
                  *Sesuai alur penugasan, notifikasi instan langsung dikirimkan ke WhatsApp petugas OPD dan masuk antrean dashboard mereka tanpa melalui email.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 bg-[#f0f6f6] border-t border-[#d1e5e5] flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-100 text-xs font-semibold text-neutral-700 transition-colors"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  )
}
