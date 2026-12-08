import type { ComponentType } from 'react';
import { useState } from 'react';
import { NavLink } from 'react-router';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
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
import { collapseVariants, MOTION_DURATION, MOTION_EASE, MOTION_SPRING } from '../../lib/motion';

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

export const DEFAULT_OPR_NAV_GROUPS: StaffNavGroup[] = [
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
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: MOTION_DURATION.micro }}
            className="fixed inset-0 z-30 bg-[var(--surface-overlay)] lg:hidden"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      <aside
        aria-label={ariaLabel}
        className={`fixed inset-y-0 left-0 z-40 flex shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface-subtle)] transition-[width,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] lg:static ${
          collapsed ? 'w-14' : 'w-[232px]'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand Bar (48px matching header height) */}
        <div className="flex h-[48px] shrink-0 items-center justify-between border-b border-[var(--border)] px-3">
          <div className="flex items-center gap-2 overflow-hidden">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-[var(--primary)] text-xs font-bold text-[var(--primary-foreground)]">
              S
            </div>
            {!collapsed && (
              <div className="min-w-0 leading-tight">
                <span className="block truncate text-[13px] font-bold tracking-tight text-[var(--ink)]">
                  SIGMATA-LAKSA
                </span>
                <span className="block truncate text-[11px] font-medium text-[var(--ink-secondary)]">
                  {portalSubtitle}
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            className="hidden rounded p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] lg:inline-flex"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        {/* Navigation Groups */}
        <LayoutGroup id="staff-sidebar">
          <div className="flex-1 overflow-y-auto px-2 py-2.5">
            {navGroups.map((group) => {
              const isGroupOpen = collapsed || (openGroups[group.key] ?? true);
              return (
                <div key={group.key} className="mb-3 last:mb-0">
                  {!collapsed && (
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.key)}
                      aria-expanded={isGroupOpen}
                      className="mb-1 flex w-full items-center justify-between rounded px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                    >
                      <span>{group.title}</span>
                      {navGroups.length > 1 &&
                        (isGroupOpen ? (
                          <ChevronDown className="h-3 w-3 transition-transform" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="h-3 w-3 transition-transform" aria-hidden="true" />
                        ))}
                    </button>
                  )}

                  <AnimatePresence initial={false}>
                    {isGroupOpen && (
                      <motion.nav
                        key={`nav-${group.key}`}
                        variants={collapseVariants}
                        initial="initial"
                        animate="animate"
                        exit="exit"
                        className="space-y-0.5 overflow-hidden"
                        aria-label={group.title}
                      >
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
                                `relative flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] ${
                                  disabled
                                    ? 'cursor-not-allowed text-[var(--ink-muted)] opacity-45'
                                    : isActive
                                      ? 'bg-[var(--primary-subtle)] font-semibold text-[var(--primary)]'
                                      : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]'
                                } ${collapsed ? 'justify-center px-1.5' : ''}`
                              }
                            >
                              {({ isActive }) => (
                                <>
                                  {isActive && !disabled && (
                                    <motion.span
                                      layoutId="staff-sidebar-active"
                                      transition={MOTION_SPRING.snappy}
                                      className="absolute bottom-1 left-0 top-1 w-0.5 rounded-full bg-[var(--primary)]"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <Icon
                                    className={`h-4 w-4 shrink-0 transition-colors ${
                                      isActive ? 'text-[var(--primary)]' : 'text-[var(--ink-muted)]'
                                    }`}
                                    aria-hidden="true"
                                  />
                                  {!collapsed && (
                                    <motion.span
                                      initial={{ opacity: 0 }}
                                      animate={{ opacity: 1 }}
                                      transition={{ duration: 0.14, ease: MOTION_EASE.standard }}
                                      className="truncate"
                                    >
                                      {label}
                                    </motion.span>
                                  )}
                                </>
                              )}
                            </NavLink>
                          );
                        })}
                      </motion.nav>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </LayoutGroup>

        {/* Footer Role Scope */}
        {!collapsed && (
          <div className="shrink-0 border-t border-[var(--border)] px-3 py-2.5 text-xs">
            <div className="truncate font-semibold text-[var(--ink)]">{roleFooterTitle}</div>
            <div className="mt-0.5 truncate text-[11px] text-[var(--ink-secondary)]">
              {municipalityName}
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
