import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Bell, ChevronDown, ChevronRight, LogOut, Menu, User } from 'lucide-react';
import type { OperationalActivityItem } from '../../api/lifecycle';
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

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-neutral-200 bg-white px-4 lg:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Buka menu navigasi"
          className="rounded-lg p-1.5 text-neutral-600 hover:bg-neutral-100 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="min-w-0">
          {breadcrumbs.length > 0 && (
            <nav aria-label="Breadcrumb" className="hidden items-center gap-1 text-[11px] text-neutral-500 sm:flex">
              {breadcrumbs.map((crumb, idx) => (
                <span key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-1">
                  {idx > 0 && <ChevronRight className="h-3 w-3 text-neutral-400" />}
                  {crumb.to ? (
                    <Link to={crumb.to} className="hover:text-[#007a7a] hover:underline">
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="font-medium text-neutral-700">{crumb.label}</span>
                  )}
                </span>
              ))}
            </nav>
          )}
          <h1 className="truncate text-base font-bold text-neutral-900">{pageTitle}</h1>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        {showAvailabilityControl && availError && (
          <span role="alert" className="hidden text-xs font-medium text-rose-700 md:inline">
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

        {/* Notifications Popover */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            aria-label={`${notificationTitle} (${unreadAlertsCount} aktif)`}
            aria-expanded={notifOpen}
            onClick={() => setNotifOpen((prev) => !prev)}
            className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-600 transition hover:border-[#007a7a] hover:text-[#007a7a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007a7a]"
          >
            <Bell className="h-4 w-4" />
            {unreadAlertsCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                {unreadAlertsCount > 99 ? '99+' : unreadAlertsCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div
              role="region"
              aria-label={`Daftar ${notificationTitle}`}
              className="absolute right-0 z-30 mt-2 w-80 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-lg sm:w-96"
            >
              <div className="flex items-center justify-between border-b border-neutral-100 px-3.5 py-2.5">
                <span className="text-xs font-bold text-neutral-900">{notificationTitle}</span>
                <span className="rounded-full bg-[#e6f5f5] px-2 py-0.5 text-[10.5px] font-bold text-[#007a7a]">
                  {unreadAlertsCount} Aktif
                </span>
              </div>
              <div className="max-h-80 divide-y divide-neutral-100 overflow-y-auto">
                {useCustomAlerts ? (
                  (headerAlerts?.length || 0) === 0 ? (
                    <p className="p-4 text-center text-xs text-neutral-500">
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
                        className="flex w-full flex-col gap-0.5 px-3.5 py-2.5 text-left transition hover:bg-[#f4f8f8]"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-[#007a7a]">{alert.badge}</span>
                          {alert.createdAt && <span className="text-neutral-500">{alert.createdAt}</span>}
                        </div>
                        <div className="text-xs font-semibold text-neutral-900">{alert.title}</div>
                        <div className="line-clamp-2 text-[11px] text-neutral-600">{alert.subtitle}</div>
                      </button>
                    ))
                  )
                ) : notifications.length === 0 ? (
                  <p className="p-4 text-center text-xs text-neutral-500">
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
                      className="flex w-full flex-col gap-0.5 px-3.5 py-2.5 text-left transition hover:bg-[#f4f8f8]"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono font-bold text-[#007a7a]">
                          {item.officialNumber || item.complaintId.slice(0, 8)}
                        </span>
                        <span className="text-neutral-500">
                          {new Date(item.createdAt).toLocaleString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-neutral-900">{item.summary}</div>
                      <div className="truncate text-[11px] text-neutral-600">{item.complaintTitle}</div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Account Dropdown */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            aria-expanded={profileMenuOpen}
            onClick={() => setProfileMenuOpen((prev) => !prev)}
            className="flex items-center gap-2.5 rounded-xl border border-neutral-200 bg-white px-2.5 py-1.5 text-left shadow-2xs transition hover:border-[#007a7a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007a7a]"
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#007a7a] text-white">
              {avatarUrl ? (
                <img src={avatarUrl} alt={staffDisplayName} className="h-full w-full object-cover" />
              ) : (
                <User className="h-4 w-4" />
              )}
            </div>
            <div className="hidden min-w-0 sm:block">
              <div className="max-w-[200px] truncate text-xs font-semibold text-neutral-900">
                {staffDisplayName} - <span className="font-bold text-[#007a7a]">{staffBadgeCode}</span>
              </div>
              <div className="text-[10.5px] text-neutral-500">{municipalityName}</div>
            </div>
            <ChevronDown className="h-3.5 w-3.5 text-neutral-400" />
          </button>

          {profileMenuOpen && (
            <div className="absolute right-0 z-30 mt-2 w-56 rounded-xl border border-neutral-200 bg-white p-1.5 text-xs shadow-lg">
              <Link
                to="/profil"
                onClick={() => setProfileMenuOpen(false)}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-semibold text-neutral-700 hover:bg-neutral-100"
              >
                <User className="h-3.5 w-3.5 text-[#007a7a]" />
                {profileLinkLabel}
              </Link>
              <form action={`${authPath}/logout`} method="post">
                <button
                  type="submit"
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Keluar
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
