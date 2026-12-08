
import React from 'react';
import {
  BarChart3,
  FileText,
  Clock,
  Building2,
  LogOut,
  X,
} from 'lucide-react';

export type TabType =
  | 'dashboard'
  | 'laporan'
  | 'timeline'
  | 'profile';

interface SidebarProps {
  activeTab: TabType;
  onSelectTab: (tab: TabType) => void;
  pendingReviewCount?: number;
  isMobileOpen?: boolean;
  onToggleMobile?: () => void;
  onLogout?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  pendingReviewCount = 4,
  isMobileOpen = false,
  onToggleMobile,
  onLogout,
}) => {
  const menuItems = [
    {
      id: 'dashboard' as TabType,
      label: 'Dashboard',
      icon: BarChart3,
    },
    {
      id: 'laporan' as TabType,
      label: 'Laporan',
      icon: FileText,
      badge:
        pendingReviewCount > 0
          ? `${pendingReviewCount} Baru`
          : null,
    },
    {
      id: 'timeline' as TabType,
      label: 'Timeline',
      icon: Clock,
    },
  ];

  const handleSelect = (tab: TabType) => {
    onSelectTab(tab);
    onToggleMobile?.();
  };

  const handleLogout = () => {
    if (onLogout) {
      onLogout();
      return;
    }

    const confirmed = window.confirm(
      'Apakah kamu yakin ingin logout?'
    );

    if (confirmed) {
      console.log('Logout dipilih');
    }
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isMobileOpen && (
        <div
          onClick={onToggleMobile}
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`
          fixed left-0 top-0 z-50
          flex h-dvh w-[232px] flex-col
          border-r border-[var(--border)]
          bg-[var(--surface-subtle)] p-3
          transition-transform duration-150 ease-out

          lg:sticky lg:top-0 lg:h-screen lg:shrink-0 lg:z-30 lg:translate-x-0

          ${
            isMobileOpen
              ? 'translate-x-0 shadow-lg'
              : '-translate-x-full'
          }
        `}
      >
        {/* Brand Header */}
        <div className="mb-5 flex items-center justify-between px-1">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-[var(--primary)] text-sm font-bold text-[var(--primary-foreground)]">
              S
            </div>

            <span className="text-[15px] font-semibold tracking-tight text-[var(--ink)]">
              SIGMATA
            </span>
          </div>

          {onToggleMobile && (
            <button
              type="button"
              onClick={onToggleMobile}
              className="flex h-7 w-7 items-center justify-center rounded text-[var(--ink-muted)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--ink)] lg:hidden"
              aria-label="Tutup sidebar"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* Section Label */}
        <div className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
          Dasbor
        </div>

        {/* Main Navigation */}
        <nav className="flex flex-col gap-0.5">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`
                  flex min-h-9 w-full items-center justify-between
                  rounded px-3 py-1.5
                  text-[13px] transition-colors

                  ${
                    isActive
                      ? 'bg-[var(--primary-subtle)] font-semibold text-[var(--primary)]'
                      : 'font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]'
                  }
                `}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    size={16}
                    strokeWidth={1.8}
                    className={`shrink-0 ${isActive ? 'text-[var(--primary)]' : 'text-[var(--ink-muted)]'}`}
                  />

                  <span>{item.label}</span>
                </span>

                {item.badge && (
                  <span className="font-data rounded bg-[var(--danger)] px-1.5 py-0.5 text-[11px] font-semibold text-white">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Navigation */}
        <div className="mt-auto flex flex-col gap-2">

          {/* Divider */}
          <div className="mb-1 h-px bg-[var(--border)]" />

          {/* Profile */}
          <button
            type="button"
            onClick={() => handleSelect('profile')}
            aria-current={
              activeTab === 'profile' ? 'page' : undefined
            }
            className={`
              flex w-full items-center gap-2.5
              rounded px-2.5 py-2
              text-left transition-colors

              ${
                activeTab === 'profile'
                  ? 'bg-[var(--primary-subtle)] text-[var(--primary)]'
                  : 'text-[var(--ink)] hover:bg-[var(--surface-hover)]'
              }
            `}
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-[var(--primary-subtle)] text-[var(--primary)]">
              <Building2 size={15} strokeWidth={1.8} />
            </div>

            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-xs font-semibold">
                Profil Instansi
              </span>

              <span className="text-[11px] text-[var(--ink-muted)]">
                Pengaturan akun
              </span>
            </div>
          </button>

          {/* Logout */}
          <button
            type="button"
            onClick={handleLogout}
            className="
              flex min-h-9 w-full items-center gap-2.5
              rounded border border-[var(--danger-border)]
              bg-[var(--surface)] px-3
              text-xs font-semibold text-[var(--danger)]
              transition-colors
              hover:bg-[var(--danger-subtle)]
            "
          >
            <LogOut size={15} strokeWidth={1.8} />
            <span>Logout</span>
          </button>

        </div>
      </aside>
    </>
  );
};

export default Sidebar;
