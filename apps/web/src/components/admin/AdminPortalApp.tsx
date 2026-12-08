import { lazy, Suspense, useMemo } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { GovernmentOperatorProfile } from '../../api/operator';
import type { StaffActorScope } from '../../api/lifecycle';
import { adminPortalApi } from '../../api/adminPortal';
import { adminKeys } from '../../lib/queryKeys';
import { StaffAppShell } from '../operator/StaffAppShell';
import { ADMIN_NAV_GROUPS, ADMIN_PAGE_META } from './AdminNavigationConfig';

const AdminDashboardPage = lazy(() =>
  import('../../pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const AdminStaffPage = lazy(() =>
  import('../../pages/admin/AdminStaffPage').then((m) => ({ default: m.AdminStaffPage }))
);
const AdminRolesPage = lazy(() =>
  import('../../pages/admin/AdminRolesPage').then((m) => ({ default: m.AdminRolesPage }))
);
const AdminMunicipalitiesPage = lazy(() =>
  import('../../pages/admin/AdminMunicipalitiesPage').then((m) => ({ default: m.AdminMunicipalitiesPage }))
);
const AdminOrganizationsPage = lazy(() =>
  import('../../pages/admin/AdminOrganizationsPage').then((m) => ({ default: m.AdminOrganizationsPage }))
);
const AdminCategoryRoutingPage = lazy(() =>
  import('../../pages/admin/AdminCategoryRoutingPage').then((m) => ({ default: m.AdminCategoryRoutingPage }))
);
const AdminSLAPoliciesPage = lazy(() =>
  import('../../pages/admin/AdminSLAPoliciesPage').then((m) => ({ default: m.AdminSLAPoliciesPage }))
);
const AdminCalendarsPage = lazy(() =>
  import('../../pages/admin/AdminCalendarsPage').then((m) => ({ default: m.AdminCalendarsPage }))
);
const AdminAuditLogsPage = lazy(() =>
  import('../../pages/admin/AdminAuditLogsPage').then((m) => ({ default: m.AdminAuditLogsPage }))
);
const AdminIntegrationsPage = lazy(() =>
  import('../../pages/admin/AdminIntegrationsPage').then((m) => ({ default: m.AdminIntegrationsPage }))
);
const AdminProfilePage = lazy(() =>
  import('../../pages/admin/AdminProfilePage').then((m) => ({ default: m.AdminProfilePage }))
);

interface AdminPortalAppProps {
  actorScope: StaffActorScope;
  profile: GovernmentOperatorProfile | null;
  identity: {
    subject: string;
    email: string;
    emailVerified: boolean;
    name: string;
    preferredUsername: string;
    roles: string[] | null;
  };
  municipalityName: string;
  onRefreshContext: () => Promise<void>;
}

export function AdminPortalApp({
  actorScope,
  profile,
  identity,
  municipalityName,
  onRefreshContext,
}: AdminPortalAppProps) {
  const location = useLocation();
  const navigate = useNavigate();

  const dashQuery = useQuery({
    queryKey: adminKeys.dashboard(),
    queryFn: ({ signal }) => adminPortalApi.getDashboard(signal),
    refetchInterval: 60_000,
  });

  const { pageTitle, breadcrumbs } = useMemo(() => {
    const matchedKey =
      Object.keys(ADMIN_PAGE_META).find((prefix) => location.pathname.startsWith(prefix)) || '/dashboard';
    const meta = ADMIN_PAGE_META[matchedKey];
    if (matchedKey === '/dashboard') {
      return {
        pageTitle: meta.title,
        breadcrumbs: [{ label: 'Portal Administrator' }, { label: 'Dashboard' }],
      };
    }
    return {
      pageTitle: meta.title,
      breadcrumbs: [{ label: 'Dashboard', to: '/dashboard' }, { label: meta.breadcrumb }],
    };
  }, [location.pathname]);

  const headerAlerts = useMemo(() => {
    const issues = dashQuery.data?.issues || [];
    return issues.map((iss) => ({
      id: iss.id,
      badge: iss.category,
      title: iss.title,
      subtitle: iss.detail,
      createdAt: `${iss.count} item`,
      targetPath: iss.targetPath,
    }));
  }, [dashQuery.data?.issues]);

  const staffDisplayName = profile?.fullName || identity.name || identity.preferredUsername || 'Administrator';
  const staffBadgeCode = profile?.employeeNumber || 'ADMIN';

  return (
    <StaffAppShell
      pageTitle={pageTitle}
      breadcrumbs={breadcrumbs}
      staffDisplayName={staffDisplayName}
      staffBadgeCode={staffBadgeCode}
      municipalityName={municipalityName}
      avatarUrl={profile?.avatarUrl || undefined}
      showAvailabilityControl={false}
      profileLinkLabel="Profil Administrator"
      notificationTitle="Peringatan Administrasi"
      notifications={[]}
      headerAlerts={headerAlerts}
      unreadAlertsCount={headerAlerts.length}
      onSelectNotification={() => {}}
      onSelectHeaderAlert={(targetPath) => navigate(targetPath)}
      navGroups={ADMIN_NAV_GROUPS}
      portalSubtitle="Portal Administrator"
      roleFooterTitle="Administrator Sistem"
      sidebarAriaLabel="Navigasi utama portal administrator"
    >
      <Suspense
        fallback={
          <div className="space-y-3">
            <div className="h-24 animate-pulse-subtle rounded-md bg-neutral-200" />
            <div className="h-64 animate-pulse-subtle rounded-md bg-neutral-200" />
          </div>
        }
      >
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<AdminDashboardPage />} />
          <Route path="/staf" element={<AdminStaffPage currentSubject={identity.subject} />} />
          <Route path="/hak-akses" element={<AdminRolesPage />} />
          <Route path="/pemda" element={<AdminMunicipalitiesPage />} />
          <Route path="/opd" element={<AdminOrganizationsPage />} />
          <Route path="/kategori-routing" element={<AdminCategoryRoutingPage />} />
          <Route path="/kebijakan-sla" element={<AdminSLAPoliciesPage />} />
          <Route path="/kalender-kerja" element={<AdminCalendarsPage />} />
          <Route path="/audit-log" element={<AdminAuditLogsPage />} />
          <Route path="/integrasi" element={<AdminIntegrationsPage />} />
          <Route
            path="/profil"
            element={
              <AdminProfilePage
                profile={profile}
                identity={identity}
                actorScope={actorScope}
                municipalityName={municipalityName}
                onRefreshContext={onRefreshContext}
              />
            }
          />
          <Route
            path="*"
            element={
              <div className="rounded-md border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
                <div className="font-bold">Halaman Tidak Tersedia untuk Peran Administrator</div>
                <p className="mt-1 text-xs">
                  Menu operasional pengaduan (seperti verifikasi atau antrean disposisi) tidak termasuk dalam kewenangan Administrator.
                </p>
                <Link
                  to="/dashboard"
                  className="mt-3 inline-block rounded-lg bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Kembali ke Dashboard
                </Link>
              </div>
            }
          />
        </Routes>
      </Suspense>
    </StaffAppShell>
  );
}
