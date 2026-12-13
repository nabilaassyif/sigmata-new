import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { Bell, ChevronDown, ChevronRight, LogOut, Menu, Search, User } from 'lucide-react';
import type { OperationalActivityItem } from '../../api/lifecycle';
import { ThemeToggleButton } from '../../lib/theme';
import { MOTION_EASE, popoverVariants } from '../../lib/motion';
import { OperatorAvailabilityControl } from './OperatorAvailabilityControl';

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

export interface HeaderAlertItem {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  createdAt: string;
  targetPath: string;
}

interface StaffHeaderProps {
  pageTitle: string;
  breadcrumbs?: BreadcrumbItem[];
  staffDisplayName: string;
  staffBadgeCode: string;
  municipalityName: string;
  avatarUrl?: string;
  isAvailable: boolean;
  onAvailabilityChanged?: (next: boolean) => void;
  showAvailabilityControl?: boolean;
  profileLinkLabel?: string;
  notificationTitle?: string;
  notifications: OperationalActivityItem[];
  headerAlerts?: HeaderAlertItem[];
  unreadAlertsCount: number;
  onSelectNotification: (complaintId: string, targetTab?: string) => void;
  onSelectHeaderAlert?: (targetPath: string) => void;
  onOpenMobileMenu: () => void;
  onOpenCommandPalette?: () => void;
  authPath?: string;
}

export function StaffHeader({
  pageTitle,
  breadcrumbs = [],
  staffDisplayName,
  staffBadgeCode,
  municipalityName,
  avatarUrl,
  isAvailable,
  onAvailabilityChanged,
  showAvailabilityControl = true,
  profileLinkLabel = 'Profil & Ketersediaan',
  notificationTitle = 'Notifikasi Operasional',
  notifications,
  headerAlerts,
  unreadAlertsCount,
  onSelectNotification,
  onSelectHeaderAlert,
  onOpenMobileMenu,
  onOpenCommandPalette,
  authPath = '/api/auth/internal',
}: StaffHeaderProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [availError, setAvailError] = useState('');
  const notifRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (ev: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(ev.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(ev.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const handleEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setNotifOpen(false);
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const useCustomAlerts = Boolean(headerAlerts);
  const notifBadgeText =
    unreadAlertsCount > 99 ? '99+' : unreadAlertsCount > 0 ? String(unreadAlertsCount) : '';

  return (
    <header className="sticky top-0 z-20 flex h-[48px] items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-3.5 lg:px-5">
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Buka menu navigasi"
          className="rounded p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)] lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          {breadcrumbs.length > 0 && (
            <nav
              aria-label="Breadcrumb"
              className="hidden items-center gap-1 text-xs text-[var(--ink-muted)] sm:flex"
            >
              {breadcrumbs.map((crumb, idx) => (
                <span key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-1">
                  {idx > 0 && <ChevronRight className="h-3 w-3 text-[var(--ink-muted)]" />}
                  {crumb.to ? (
                    <Link to={crumb.to} className="hover:text-[var(--primary)] hover:underline">
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="text-[var(--ink-secondary)]">{crumb.label}</span>
                  )}
                </span>
              ))}
              <span className="text-[var(--border-strong)]">/</span>
            </nav>
          )}
          <motion.h1
            key={pageTitle}
            initial={{ opacity: 0, y: 2 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: MOTION_EASE.standard }}
            className="truncate text-sm font-semibold tracking-[-0.01em] text-[var(--ink)]"
          >
            {pageTitle}
          </motion.h1>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {onOpenCommandPalette && (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            title="Buka palet perintah dan navigasi (Ctrl+K)"
            className="hidden h-8 items-center gap-2 rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 text-xs text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)] md:inline-flex"
          >
            <Search className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
            <span>Navigasi cepat…</span>
            <span className="sr-only"> Buka palet perintah (Ctrl+K)</span>
            <kbd
              aria-hidden="true"
              className="font-data rounded border border-[var(--border)] bg-[var(--surface)] px-1 py-0 text-[11px] text-[var(--ink-muted)]"
            >
              Ctrl K
            </kbd>
          </button>
        )}

        {showAvailabilityControl && availError && (
          <span role="alert" className="hidden text-xs font-medium text-[var(--danger)] md:inline">
            {availError}
          </span>
        )}

        {showAvailabilityControl && (
          <OperatorAvailabilityControl
            compact
            isAvailable={isAvailable}
            onChanged={(next) => {
              setAvailError('');
              onAvailabilityChanged?.(next);
            }}
            onError={(msg) => setAvailError(msg)}
          />
        )}

        <ThemeToggleButton compact />

        {/* Notifications Popover */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            title={`${notificationTitle} (${unreadAlertsCount} aktif)`}
            aria-expanded={notifOpen}
            onClick={() => setNotifOpen((prev) => !prev)}
            className="relative flex h-8 w-8 items-center justify-center rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {notifBadgeText ? (
              <>
                <span className="font-data absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded bg-[var(--danger)] px-1 text-[11px] font-semibold text-white">
                  {notifBadgeText}
                </span>
                <span className="sr-only">
                  {' '}
                  {notificationTitle} ({unreadAlertsCount} aktif)
                </span>
              </>
            ) : (
              <span className="sr-only">{notificationTitle} (0 aktif)</span>
            )}
          </button>

          <AnimatePresence>
            {notifOpen && (
              <motion.div
                role="region"
                aria-label={`Daftar ${notificationTitle}`}
                variants={popoverVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="absolute right-0 z-30 mt-1.5 w-80 origin-top-right overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)] shadow-md sm:w-96"
              >
              <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2">
                <span className="text-xs font-semibold text-[var(--ink)]">{notificationTitle}</span>
                <span className="font-data rounded border border-[var(--primary-border)] bg-[var(--primary-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--primary)]">
                  {unreadAlertsCount} Aktif
                </span>
              </div>
              <div className="max-h-80 divide-y divide-[var(--border)] overflow-y-auto">
                {useCustomAlerts ? (
                  (headerAlerts?.length || 0) === 0 ? (
                    <p className="p-4 text-center text-xs text-[var(--ink-muted)]">
                      Tidak ada peringatan konfigurasi atau integrasi aktif.
                    </p>
                  ) : (
                    headerAlerts!.slice(0, 10).map((alert) => (
                      <button
                        key={alert.id}
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          onSelectHeaderAlert?.(alert.targetPath);
                        }}
                        className="flex w-full flex-col gap-0.5 px-3 py-2 text-left transition-colors hover:bg-[var(--surface-hover)]"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-[var(--primary)]">{alert.badge}</span>
                          {alert.createdAt && (
                            <span className="font-data text-[var(--ink-muted)]">{alert.createdAt}</span>
                          )}
                        </div>
                        <div className="text-xs font-semibold text-[var(--ink)]">{alert.title}</div>
                        <div className="line-clamp-2 text-[11px] text-[var(--ink-secondary)]">
                          {alert.subtitle}
                        </div>
                      </button>
                    ))
                  )
                ) : notifications.length === 0 ? (
                  <p className="p-4 text-center text-xs text-[var(--ink-muted)]">
                    Belum ada aktivitas operasional terbaru.
                  </p>
                ) : (
                  notifications.slice(0, 10).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        onSelectNotification(item.complaintId, item.targetTab);
                      }}
                      className="flex w-full flex-col gap-0.5 px-3 py-2 text-left transition-colors hover:bg-[var(--surface-hover)]"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-data font-semibold text-[var(--primary)]">
                          {item.officialNumber || item.complaintId.slice(0, 8)}
                        </span>
                        <span className="font-data text-[var(--ink-muted)]">
                          {new Date(item.createdAt).toLocaleString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-[var(--ink)]">{item.summary}</div>
                      <div className="truncate text-[11px] text-[var(--ink-secondary)]">
                        {item.complaintTitle}
                      </div>
                    </button>
                  ))
                )}
              </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Account Dropdown */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            aria-expanded={profileMenuOpen}
            onClick={() => setProfileMenuOpen((prev) => !prev)}
            className="flex h-8 items-center gap-2 rounded border border-[var(--border)] bg-[var(--surface)] px-2 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
          >
            <div className="flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded bg-[var(--primary)] text-white">
              {avatarUrl ? (
                <img src={avatarUrl} alt={staffDisplayName} className="h-full w-full object-cover" />
              ) : (
                <User className="h-3.5 w-3.5 text-[var(--primary-foreground)]" />
              )}
            </div>
            <div className="hidden min-w-0 sm:block">
              <div className="max-w-[180px] truncate text-xs font-medium text-[var(--ink)]">
                {staffDisplayName}{' '}
                <span className="font-data text-[11px] font-semibold text-[var(--primary)]">
                  [{staffBadgeCode}]
                </span>
              </div>
            </div>
            <ChevronDown className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
          </button>

          <AnimatePresence>
            {profileMenuOpen && (
              <motion.div
                variants={popoverVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="absolute right-0 z-30 mt-1.5 w-56 origin-top-right rounded-md border border-[var(--border)] bg-[var(--surface)] p-1 text-xs shadow-md"
              >
                <div className="border-b border-[var(--border)] px-2.5 py-1.5">
                  <div className="truncate font-semibold text-[var(--ink)]">{staffDisplayName}</div>
                  <div className="truncate text-[11px] text-[var(--ink-muted)]">{municipalityName}</div>
                </div>
                <Link
                  to="/profil"
                  onClick={() => setProfileMenuOpen(false)}
                  className="mt-1 flex w-full items-center gap-2 rounded px-2.5 py-1.5 font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
                >
                  <User className="h-3.5 w-3.5 text-[var(--primary)]" />
                  {profileLinkLabel}
                </Link>
                <form action={`${authPath}/logout`} method="post">
                  <button
                    type="submit"
                    className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 font-medium text-[var(--danger)] hover:bg-[var(--danger-subtle)]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Keluar
                  </button>
                </form>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}
