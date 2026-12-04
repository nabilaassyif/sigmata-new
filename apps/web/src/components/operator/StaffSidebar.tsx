import type { ComponentType } from 'react';
import { useState } from 'react';
import { NavLink } from 'react-router';
import {
  ChevronDown,
  ChevronRight,
  FileText,
  LayoutDashboard,
  Map as MapIcon,
  PanelLeftClose,
  PanelLeftOpen,
  User,
} from 'lucide-react';

export interface StaffNavItem {
  to: string;
  label: string;
  Icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
}

export interface StaffNavGroup {
  key: string;
  title: string;
  items: StaffNavItem[];
  defaultOpen?: boolean;
}

interface StaffSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  municipalityName: string;
  needsOnboarding?: boolean;
  navGroups?: StaffNavGroup[];
  portalSubtitle?: string;
  roleFooterTitle?: string;
  ariaLabel?: string;
}

const DEFAULT_OPR_NAV_GROUPS: StaffNavGroup[] = [
  {
    key: 'operasional',
    title: 'Operasional',
    defaultOpen: true,
    items: [
      { to: '/dashboard', label: 'Dashboard', Icon: LayoutDashboard },
      { to: '/laporan', label: 'Laporan', Icon: FileText },
      { to: '/peta', label: 'Peta', Icon: MapIcon },
      { to: '/profil', label: 'Profil', Icon: User },
    ],
  },
];

export function StaffSidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  municipalityName,
  needsOnboarding = false,
  navGroups = DEFAULT_OPR_NAV_GROUPS,
  portalSubtitle = 'Portal Operator',
  roleFooterTitle = 'Operator Pusat',
  ariaLabel = 'Navigasi utama portal staf',
}: StaffSidebarProps) {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const g of navGroups) {
      init[g.key] = g.defaultOpen ?? true;
    }
    return init;
  });

  const toggleGroup = (key: string) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !(prev[key] ?? true) }));
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/30 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label={ariaLabel}
        className={`fixed inset-y-0 left-0 z-40 flex shrink-0 flex-col border-r border-neutral-200 bg-white transition-all duration-200 lg:static ${
          collapsed ? 'w-16' : 'w-60'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand Row */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-neutral-100 px-3.5">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#007a7a] text-sm font-extrabold text-white shadow-2xs">
              S
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <span className="block truncate text-sm font-extrabold tracking-wide text-neutral-900">
                  SIGMATA
                </span>
                <span className="block truncate text-[10px] font-semibold text-[#007a7a]">
                  {portalSubtitle}
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            className="hidden rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007a7a] lg:inline-flex"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        {/* Navigation Groups */}
        <div className="flex-1 overflow-y-auto px-2.5 py-3">
          {navGroups.map((group) => {
            const isGroupOpen = collapsed || (openGroups[group.key] ?? true);
            return (
              <div key={group.key} className="mb-3 last:mb-0">
                {!collapsed && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.key)}
                    aria-expanded={isGroupOpen}
                    className="mb-1 flex w-full items-center justify-between rounded-md px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wider text-neutral-400 hover:text-neutral-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007a7a]"
                  >
                    <span>{group.title}</span>
                    {navGroups.length > 1 &&
                      (isGroupOpen ? (
                        <ChevronDown className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="h-3 w-3" aria-hidden="true" />
                      ))}
                  </button>
                )}

                {isGroupOpen && (
                  <nav className="space-y-0.5" aria-label={group.title}>
                    {group.items.map(({ to, label, Icon }) => {
                      const disabled = needsOnboarding && to !== '/profil';
                      return (
                        <NavLink
                          key={to}
                          to={disabled ? '/profil' : to}
                          onClick={(e) => {
                            if (disabled) {
                              e.preventDefault();
                              return;
                            }
                            onCloseMobile();
                          }}
                          title={collapsed ? label : undefined}
                          aria-disabled={disabled}
                          className={({ isActive }) =>
                            `flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007a7a] ${
                              disabled
                                ? 'cursor-not-allowed text-neutral-400 opacity-45'
                                : isActive
                                  ? 'bg-[#e6f5f5] text-[#007a7a]'
                                  : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'
                            } ${collapsed ? 'justify-center px-2' : ''}`
                          }
                        >
                          {({ isActive }) => (
                            <>
                              <Icon
                                className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#007a7a]' : 'text-neutral-500'}`}
                                aria-hidden="true"
                              />
                              {!collapsed && <span className="truncate">{label}</span>}
                            </>
                          )}
                        </NavLink>
                      );
                    })}
                  </nav>
                )}
              </div>
            );
          })}
        </div>

        {/* Bottom Role Pill */}
        {!collapsed && (
          <div className="shrink-0 border-t border-neutral-100 p-3 text-[11px] text-neutral-500">
            <div className="font-semibold text-neutral-800">{roleFooterTitle}</div>
            <div className="mt-0.5 truncate">{municipalityName}</div>
          </div>
        )}
      </aside>
    </>
  );
}
