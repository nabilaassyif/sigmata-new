import { useState, type ReactNode } from 'react';
import type { OperationalActivityItem } from '../../api/lifecycle';
import { StaffHeader, type BreadcrumbItem, type HeaderAlertItem } from './StaffHeader';
import { StaffSidebar, type StaffNavGroup } from './StaffSidebar';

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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-[#f4f7f8] text-neutral-900">
      <StaffSidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        municipalityName={municipalityName}
        needsOnboarding={needsOnboarding}
        navGroups={navGroups}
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
        />

        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
