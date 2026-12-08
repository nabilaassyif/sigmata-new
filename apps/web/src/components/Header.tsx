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
import { ThemeToggleButton } from '../lib/theme'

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
    <header className="sticky top-0 z-30 flex h-[48px] items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onToggleMobileMenu}
          className="lg:hidden rounded p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
          aria-label="Buka menu navigasi"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-[var(--primary)]" />
          <h1 className="text-[15px] font-semibold tracking-tight text-[var(--ink)]">
            {current.title}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <ThemeToggleButton compact />

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowProfileMenu(!showProfileMenu)}
            className="flex items-center gap-2 rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]"
          >
            <div className="flex h-6 w-6 items-center justify-center rounded bg-[var(--primary)] text-[var(--primary-foreground)]">
              <User className="h-3.5 w-3.5" />
            </div>
            <div className="hidden text-left leading-tight sm:block">
              <span>{operatorName} - {operatorCode}</span>
              <span className="block text-[11px] font-semibold text-[var(--primary)]">[{daerah}]</span>
            </div>
            <ChevronDown className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
          </button>

          {showProfileMenu && (
            <div className="absolute right-0 z-40 mt-1.5 w-56 space-y-1 rounded-md border border-[var(--border)] bg-[var(--surface)] p-1.5 text-xs shadow-md">
              <div className="border-b border-[var(--border)] px-2.5 py-2">
                <p className="font-semibold text-[var(--ink)]">{operatorName}</p>
                <p className="font-data text-[11px] text-[var(--ink-muted)]">ID: {operatorCode}</p>
                <p className="mt-0.5 text-[11px] font-medium text-[var(--primary)]">Wilayah: {daerah}</p>
              </div>

              <button
                type="button"
                onClick={() => {
                  onSelectTab('profile')
                  setShowProfileMenu(false)
                }}
                className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)]"
              >
                <UserCheck className="h-3.5 w-3.5 text-[var(--primary)]" />
                <span>Kelola Profil & Afiliasi OPD</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  alert('Sesi demo operator pemerintah SIGMATA.')
                  setShowProfileMenu(false)
                }}
                className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left font-medium text-[var(--danger)] hover:bg-[var(--danger-subtle)]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Keluar (Logout)</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
