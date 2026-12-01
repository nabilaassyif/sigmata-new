import React from 'react'
import {
  Clock,
  CheckCircle2,
  MessageSquare,
  ArrowRight,
} from 'lucide-react'
import type { AssignmentLog } from '../data/mockData'

interface TimelineViewProps {
  logs: AssignmentLog[]
}

export const TimelineView: React.FC<TimelineViewProps> = ({ logs }) => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 tracking-tight">Timeline Penugasan & Integrasi</h1>
        <p className="text-xs text-neutral-500 mt-0.5">
          Audit trail penugasan laporan pemerintah (Human-in-the-Loop) dan status integrasi langsung ke Dashboard masing-masing OPD dan WhatsApp.
        </p>
      </div>

      {/* Integration Info Banner */}
      <div className="bg-[#e6f7f7] border border-[#b2dede] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[#045959]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#069494] text-white flex items-center justify-center shrink-0">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-sm">Alur Integrasi Langsung Aktif (Tanpa Email)</h3>
            <p className="text-2xs text-neutral-700 mt-0.5">
              Setiap kali laporan diputuskan (kategori lalu OPD), sistem secara otomatis mengalirkan tiket ke Dashboard teknis OPD terkait dan membunyikan pesan notifikasi WhatsApp resmi ke nomor liaison officer.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="bg-emerald-100 text-emerald-800 px-3 py-1 rounded-full text-2xs font-bold border border-emerald-300">
            WhatsApp Gateway: ON
          </span>
          <span className="bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-2xs font-bold border border-blue-300">
            OPD Sync: Live
          </span>
        </div>
      </div>

      {/* Timeline Stream */}
      <div className="bg-white rounded-2xl border border-[#d1e5e5] p-6 shadow-sm">
        <h2 className="text-sm font-bold text-neutral-800 uppercase tracking-wide mb-6 flex items-center gap-2">
          <Clock className="w-4 h-4 text-[#069494]" /> Riwayat Disposisi Terkini
        </h2>

        <div className="relative pl-6 space-y-8 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-[#b2dede]">
          {logs.map((log) => (
            <div key={log.id} className="relative group">
              {/* Timeline marker */}
              <div className="absolute -left-6 top-1 w-4 h-4 rounded-full bg-white border-4 border-[#069494] group-hover:scale-125 transition-transform" />

              <div className="bg-[#f0f6f6] rounded-xl border border-[#d1e5e5] p-4 text-xs space-y-2 hover:border-[#069494] transition-all">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-[#069494] bg-white px-2 py-0.5 rounded border border-[#b2dede]">
                      {log.complaintId}
                    </span>
                    <span className="font-bold text-neutral-900">{log.isuHal}</span>
                  </div>
                  <span className="text-2xs text-neutral-500 font-medium">{log.timestamp}</span>
                </div>

                <div className="text-2xs text-neutral-600 flex items-center gap-2">
                  <span>Lokasi: <strong>{log.lokasi}</strong></span>
                  <span>•</span>
                  <span>Diputuskan oleh: <strong>{log.operatorName}</strong></span>
                </div>

                <div className="pt-2 border-t border-[#d1e5e5] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="bg-[#045959] text-white px-2.5 py-0.5 rounded font-bold text-2xs">
                      {log.assignedToOpd}
                    </span>
                    <ArrowRight className="w-3 h-3 text-neutral-400" />
                    <span className="bg-white text-neutral-700 px-2 py-0.5 rounded text-2xs border border-neutral-200">
                      Dashboard Instansi Terkait
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-2xs">
                    <span className="text-emerald-700 font-bold flex items-center gap-1 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" /> WhatsApp Terkirim
                    </span>
                    <span className="text-neutral-500 font-mono">({log.whatsappRecipient})</span>
                  </div>
                </div>

                <p className="text-3xs text-neutral-500 italic pt-1">
                  Catatan: {log.note}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
