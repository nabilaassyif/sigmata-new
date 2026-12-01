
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
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px] lg:hidden"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`
          fixed left-0 top-0 z-50
          flex h-dvh w-64 flex-col
          border-r border-[#e8eeee]
          bg-white p-4
          transition-transform duration-300 ease-in-out

          lg:sticky lg:top-0 lg:h-screen lg:shrink-0 lg:z-30 lg:translate-x-0

          ${
            isMobileOpen
              ? 'translate-x-0 shadow-xl'
              : '-translate-x-full'
          }
        `}
      >
        {/* Brand Header */}
        <div className="mb-8 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] bg-[#078e8e] text-xl font-extrabold text-white">
              S
            </div>

            <span className="text-[19px] font-semibold tracking-tight text-[#28313d]">
              SIGMATA
            </span>
          </div>

          {onToggleMobile && (
            <button
              type="button"
              onClick={onToggleMobile}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 lg:hidden"
              aria-label="Tutup sidebar"
            >
              <X size={19} />
            </button>
          )}
        </div>

        {/* Section Label */}
        <div className="mb-2 px-4 text-xs font-medium text-slate-400">
          Dasbor
        </div>

        {/* Main Navigation */}
        <nav className="flex flex-col gap-1">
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
                  flex min-h-11 w-full items-center justify-between
                  rounded-xl px-4 py-2.5
                  text-[13px] transition-all duration-200

                  ${
                    isActive
                      ? 'bg-[#e2f2f2] font-semibold text-[#007b7b]'
                      : 'font-medium text-gray-600 hover:bg-[#f0f8f8] hover:text-[#007b7b]'
                  }
                `}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    size={17}
                    strokeWidth={1.8}
                    className="shrink-0 text-[#078e8e]"
                  />

                  <span>{item.label}</span>
                </span>

                {item.badge && (
                  <span className="rounded-full bg-red-500 px-2 py-0.5 text-[9px] font-bold text-white">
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
          <div className="mb-2 h-px bg-[#e8eeee]" />

          {/* Profile */}
          <button
            type="button"
            onClick={() => handleSelect('profile')}
            aria-current={
              activeTab === 'profile' ? 'page' : undefined
            }
            className={`
              flex w-full items-center gap-3
              rounded-xl px-3 py-2.5
              text-left transition-all duration-200

              ${
                activeTab === 'profile'
                  ? 'bg-[#e2f2f2] text-[#007b7b]'
                  : 'text-gray-700 hover:bg-[#f0f8f8]'
              }
            `}
          >
            <div className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg bg-[#e5f3f3] text-[#078e8e]">
              <Building2 size={16} strokeWidth={1.8} />
            </div>

            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-xs font-semibold">
                Profil Instansi
              </span>

              <span className="text-[10px] text-slate-400">
                Pengaturan akun
              </span>
            </div>
          </button>

          {/* Logout */}
          <button
            type="button"
            onClick={handleLogout}
            className="
              flex min-h-10 w-full items-center gap-3
              rounded-xl border border-[#f1e4e4]
              bg-white px-3
              text-xs font-semibold text-[#e05252]
              transition-all duration-200
              hover:border-[#f3caca]
              hover:bg-[#fff3f3]
            "
          >
            <LogOut size={17} strokeWidth={1.8} />
            <span>Logout</span>
          </button>

        </div>
      </aside>
    </>
  );
};

export default Sidebar;
