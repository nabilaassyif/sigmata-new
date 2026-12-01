import React, { useState } from 'react'
import {
  User,
  ChevronDown,
  Menu,
  BarChart2,
  FileText,
  Clock,
  UserCheck,
  LogOut,
} from 'lucide-react'
import type { TabType } from './Sidebar'

interface HeaderProps {
  activeTab: TabType
  onToggleMobileMenu: () => void
  operatorName?: string
  operatorCode?: string
  daerah?: string
  onSelectTab: (tab: TabType) => void
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onToggleMobileMenu,
  operatorName = 'Nama',
  operatorCode = 'OPR12345',
  daerah = 'DKI Jakarta',
  onSelectTab,
}) => {
  const [showProfileMenu, setShowProfileMenu] = useState(false)

  const tabTitles: Record<TabType, { title: string; icon: any }> = {
    dashboard: { title: 'Dashboard', icon: BarChart2 },
    laporan: { title: 'Laporan Masuk', icon: FileText },
    timeline: { title: 'Timeline Penugasan', icon: Clock },
    profile: { title: 'Profil Petugas Instansi', icon: UserCheck },
  }

  const current = tabTitles[activeTab]
  const Icon = current.icon

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-[#d1e5e5] px-6 py-3.5 flex items-center justify-between shadow-xs">
      <div className="flex items-center gap-3">
        <button
          onClick={onToggleMobileMenu}
          className="lg:hidden p-1.5 rounded-lg text-neutral-600 hover:bg-[#f0f6f6]"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2">
          <Icon className="w-5 h-5 text-[#069494]" />
          <h1 className="text-base font-bold text-neutral-900 tracking-tight">
            {current.title}
          </h1>
        </div>
      </div>

      {/* Profile Pill matching Image 1: "Nama - OPR12345 [Daerah]" */}
      <div className="relative">
        <button
          onClick={() => setShowProfileMenu(!showProfileMenu)}
          className="flex items-center gap-2.5 px-3 py-1.5 rounded-full border border-[#d1e5e5] bg-[#f0f6f6] hover:bg-[#e6f7f7] hover:border-[#069494] transition-all text-xs font-semibold text-neutral-800"
        >
          <div className="w-6 h-6 rounded-full bg-[#069494] text-white flex items-center justify-center">
            <User className="w-3.5 h-3.5" />
          </div>
          <div className="text-left leading-tight hidden sm:block">
            <span>{operatorName} - {operatorCode}</span>
            <span className="text-2xs text-[#069494] block font-bold">[{daerah}]</span>
          </div>
          <ChevronDown className="w-3.5 h-3.5 text-neutral-400" />
        </button>

        {/* Profile Dropdown */}
        {showProfileMenu && (
          <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-xl border border-[#b2dede] p-2 text-xs z-40 space-y-1">
            <div className="px-3 py-2 border-b border-neutral-100">
              <p className="font-bold text-neutral-800">{operatorName}</p>
              <p className="text-2xs text-neutral-500 font-mono">ID: {operatorCode}</p>
              <p className="text-2xs text-[#069494] font-semibold mt-0.5">Wilayah: {daerah}</p>
            </div>

            <button
              onClick={() => {
                onSelectTab('profile')
                setShowProfileMenu(false)
              }}
              className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#f0f6f6] text-neutral-700 font-medium flex items-center gap-2"
            >
              <UserCheck className="w-4 h-4 text-[#069494]" />
              <span>Kelola Profil & Afiliasi OPD</span>
            </button>

            <button
              onClick={() => {
                alert('Sesi demo operator pemerintah SIGMATA.')
                setShowProfileMenu(false)
              }}
              className="w-full text-left px-3 py-2 rounded-lg hover:bg-red-50 text-red-600 font-medium flex items-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              <span>Keluar (Logout)</span>
            </button>
          </div>
        )}
      </div>
    </header>
  )
}
