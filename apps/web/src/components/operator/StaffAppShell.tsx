import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { OperationalActivityItem } from '../../api/lifecycle';
import { useTheme } from '../../lib/theme';
import { CommandPalette } from '../shared/CommandPalette';
import { PageTransition } from '../ui/motion';
import { StaffHeader, type BreadcrumbItem, type HeaderAlertItem } from './StaffHeader';
import { DEFAULT_OPR_NAV_GROUPS, StaffSidebar, type StaffNavGroup } from './StaffSidebar';

interface StaffAppShellProps {
  pageTitle: string;
  breadcrumbs?: BreadcrumbItem[];
  staffDisplayName: string;
  staffBadgeCode: string;
  municipalityName: string;
  avatarUrl?: string;
  isAvailable?: boolean;
  onAvailabilityChanged?: (next: boolean) => void;
  showAvailabilityControl?: boolean;
  profileLinkLabel?: string;
  notificationTitle?: string;
  notifications: OperationalActivityItem[];
  headerAlerts?: HeaderAlertItem[];
  unreadAlertsCount: number;
  onSelectNotification: (complaintId: string, targetTab?: string) => void;
  onSelectHeaderAlert?: (targetPath: string) => void;
  needsOnboarding?: boolean;
  navGroups?: StaffNavGroup[];
  portalSubtitle?: string;
  roleFooterTitle?: string;
  sidebarAriaLabel?: string;
  children: ReactNode;
}

export function StaffAppShell({
  pageTitle,
  breadcrumbs,
  staffDisplayName,
  staffBadgeCode,
  municipalityName,
  avatarUrl,
  isAvailable = true,
  onAvailabilityChanged,
  showAvailabilityControl = true,
  profileLinkLabel,
  notificationTitle,
  notifications,
  headerAlerts,
  unreadAlertsCount,
  onSelectNotification,
  onSelectHeaderAlert,
  needsOnboarding = false,
  navGroups,
  portalSubtitle,
  roleFooterTitle,
  sidebarAriaLabel,
  children,
}: StaffAppShellProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const effectiveNavGroups = navGroups ?? DEFAULT_OPR_NAV_GROUPS;

  return (
    <div className="flex min-h-screen bg-[var(--canvas)] text-[var(--ink)]">
      <StaffSidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        municipalityName={municipalityName}
        needsOnboarding={needsOnboarding}
        navGroups={effectiveNavGroups}
        portalSubtitle={portalSubtitle}
        roleFooterTitle={roleFooterTitle}
        ariaLabel={sidebarAriaLabel}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <StaffHeader
          pageTitle={pageTitle}
          breadcrumbs={breadcrumbs}
          staffDisplayName={staffDisplayName}
          staffBadgeCode={staffBadgeCode}
          municipalityName={municipalityName}
          avatarUrl={avatarUrl}
          isAvailable={isAvailable}
          onAvailabilityChanged={onAvailabilityChanged}
          showAvailabilityControl={showAvailabilityControl}
          profileLinkLabel={profileLinkLabel}
          notificationTitle={notificationTitle}
          notifications={notifications}
          headerAlerts={headerAlerts}
          unreadAlertsCount={unreadAlertsCount}
          onSelectNotification={onSelectNotification}
          onSelectHeaderAlert={onSelectHeaderAlert}
          onOpenMobileMenu={() => setMobileOpen(true)}
          onOpenCommandPalette={needsOnboarding ? undefined : () => setCommandOpen(true)}
        />

        <main className="flex-1 p-3.5 lg:p-4">
          <PageTransition routeKey={location.pathname}>{children}</PageTransition>
        </main>
      </div>

      {!needsOnboarding && (
        <CommandPalette
          open={commandOpen}
          onClose={() => setCommandOpen(false)}
          navGroups={effectiveNavGroups}
          onNavigate={(to) => navigate(to)}
          theme={theme}
          onToggleTheme={toggleTheme}
          onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
        />
      )}
    </div>
  );
}
