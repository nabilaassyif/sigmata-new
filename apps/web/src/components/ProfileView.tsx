import React, { useState } from 'react'
import {
  CheckCircle2,
  Save,
  Shield,
} from 'lucide-react'
import { OPDS_LIST } from '../data/mockData'

export const ProfileView: React.FC = () => {
  const [fullName, setFullName] = useState('Petugas Operator Sigmata')
  const [email, setEmail] = useState('operator@jakarta.go.id')
  const [nip, setNip] = useState('199001012020121001')
  const [wilayahCode, setWilayahCode] = useState('31.73')
  const [agencyId, setAgencyId] = useState('opd-binamarga')
  const [jabatan, setJabatan] = useState('Operator Pusat Komando Disposisi Wilayah')
  const [telepon, setTelepon] = useState('(021) 5830-1122')
  const [isSaved, setIsSaved] = useState(false)

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    setIsSaved(true)
    setTimeout(() => setIsSaved(false), 3000)
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 tracking-tight">Profil & Afiliasi Petugas Pemerintah</h1>
        <p className="text-xs text-neutral-500 mt-0.5">
          Pengaturan akun staf Keycloak, afiliasi Organisasi Perangkat Daerah (OPD), dan hak akses disposisi manual.
        </p>
      </div>

      {isSaved && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-4 text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>Profil petugas pemerintah berhasil diperbarui dan tersimpan ke sistem.</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Main Profile Form */}
        <div className="md:col-span-2">
          <form
            onSubmit={handleSave}
            className="bg-white rounded-2xl border border-[#d1e5e5] p-6 shadow-sm space-y-4"
          >
            <h2 className="text-sm font-bold text-neutral-800 uppercase tracking-wide border-b border-neutral-100 pb-3">
              Data Identitas Pegawai
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Nama Lengkap *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full bg-[#f0f6f6] border border-[#d1e5e5] rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#069494] focus:bg-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Email Dinas (Keycloak) *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-[#f0f6f6] border border-[#d1e5e5] rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#069494] focus:bg-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  NIP Pegawai
                </label>
                <input
                  type="text"
                  value={nip}
                  onChange={(e) => setNip(e.target.value)}
                  className="w-full bg-[#f0f6f6] border border-[#d1e5e5] rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#069494] focus:bg-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Wilayah Pemerintah Daerah
                </label>
                <select
                  value={wilayahCode}
                  onChange={(e) => setWilayahCode(e.target.value)}
                  className="w-full bg-[#f0f6f6] border border-[#d1e5e5] rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#069494]"
                >
                  <option value="31.73">31.73 — Kota Administrasi Jakarta Barat</option>
                  <option value="31.71">31.71 — Kota Administrasi Jakarta Pusat</option>
                  <option value="36.71">36.71 — Kota Tangerang</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-neutral-700 mb-1">
                  Instansi Induk / OPD Afiliasi *
                </label>
                <select
                  value={agencyId}
                  onChange={(e) => setAgencyId(e.target.value)}
                  className="w-full bg-[#f0f6f6] border border-[#d1e5e5] rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#069494]"
                >
                  {OPDS_LIST.map((opd) => (
                    <option key={opd.id} value={opd.id}>
                      {opd.nama} ({opd.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Jabatan / Unit
                </label>
                <input
                  type="text"
                  value={jabatan}
                  onChange={(e) => setJabatan(e.target.value)}
                  className="w-full bg-[#f0f6f6] border border-[#d1e5e5] rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#069494] focus:bg-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Telepon Dinas / WhatsApp
                </label>
                <input
                  type="tel"
                  value={telepon}
                  onChange={(e) => setTelepon(e.target.value)}
                  className="w-full bg-[#f0f6f6] border border-[#d1e5e5] rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#069494] focus:bg-white"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-neutral-100 flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#069494] hover:bg-[#058585] text-white text-xs font-bold transition-all shadow-sm"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Perubahan Profil</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right Info Aside */}
        <aside className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#d1e5e5] p-5 shadow-sm space-y-3 text-xs">
            <h3 className="font-bold text-neutral-800 uppercase tracking-wide flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-[#069494]" /> Otorisasi & Hak Akses
            </h3>
            <div className="space-y-1.5 text-2xs text-neutral-600">
              <div className="flex justify-between py-1 border-b border-neutral-100">
                <span>Peran:</span>
                <strong className="text-neutral-900">Operator Pusat Disposisi</strong>
              </div>
              <div className="flex justify-between py-1 border-b border-neutral-100">
                <span>Human-in-the-Loop:</span>
                <strong className="text-emerald-700">Aktif</strong>
              </div>
              <div className="flex justify-between py-1 border-b border-neutral-100">
                <span>Akses WhatsApp Gateway:</span>
                <strong className="text-emerald-700">Tersambung</strong>
              </div>
              <div className="flex justify-between py-1">
                <span>Status Akun:</span>
                <strong className="text-teal-700">Aktif (Terverifikasi)</strong>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}
