import { lazy, Suspense, useMemo, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { GovernmentOperatorProfile } from '../../api/operator';
import type { StaffActorScope } from '../../api/lifecycle';
import { kasiApi } from '../../api/kasi';
import { kasiKeys } from '../../lib/queryKeys';
import { StaffAppShell } from '../operator/StaffAppShell';
import { ComplaintReviewDialog } from '../operator/ComplaintReviewDialog';
import { KASI_NAV_GROUPS, KASI_PAGE_META } from './KasiNavigationConfig';
import { KasiSupervisoryReassignModal } from './KasiSupervisoryReassignModal';
import { KasiErrorBoundary } from './KasiErrorBoundary';

const KasiDashboardPage = lazy(() =>
  import('../../pages/kasi/KasiDashboardPage').then((m) => ({ default: m.KasiDashboardPage }))
);
const KasiComplaintsSupervisionPage = lazy(() =>
  import('../../pages/kasi/KasiComplaintsSupervisionPage').then((m) => ({
    default: m.KasiComplaintsSupervisionPage,
  }))
);
const KasiOperatorPerformancePage = lazy(() =>
  import('../../pages/kasi/KasiOperatorPerformancePage').then((m) => ({
    default: m.KasiOperatorPerformancePage,
  }))
);
const KasiOpdPerformancePage = lazy(() =>
  import('../../pages/kasi/KasiOpdPerformancePage').then((m) => ({
    default: m.KasiOpdPerformancePage,
  }))
);
const KasiSlaCompliancePage = lazy(() =>
  import('../../pages/kasi/KasiSlaCompliancePage').then((m) => ({
    default: m.KasiSlaCompliancePage,
  }))
);
const KasiFeedbackAnalyticsPage = lazy(() =>
  import('../../pages/kasi/KasiFeedbackAnalyticsPage').then((m) => ({
    default: m.KasiFeedbackAnalyticsPage,
  }))
);
const KasiWorkloadReassignmentPage = lazy(() =>
  import('../../pages/kasi/KasiWorkloadReassignmentPage').then((m) => ({
    default: m.KasiWorkloadReassignmentPage,
  }))
);
const KasiTrendsBottlenecksPage = lazy(() =>
  import('../../pages/kasi/KasiTrendsBottlenecksPage').then((m) => ({
    default: m.KasiTrendsBottlenecksPage,
  }))
);
const KasiGeospatialPage = lazy(() =>
  import('../../pages/kasi/KasiGeospatialPage').then((m) => ({
    default: m.KasiGeospatialPage,
  }))
);
const KasiViralMonitoringPage = lazy(() =>
  import('../../pages/kasi/KasiViralMonitoringPage').then((m) => ({
    default: m.KasiViralMonitoringPage,
  }))
);
const KasiInterventionsPage = lazy(() =>
  import('../../pages/kasi/KasiInterventionsPage').then((m) => ({
    default: m.KasiInterventionsPage,
  }))
);
const KasiProfilePage = lazy(() =>
  import('../../pages/kasi/KasiProfilePage').then((m) => ({ default: m.KasiProfilePage }))
);

interface KasiPortalAppProps {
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

export function KasiPortalApp({
  actorScope,
  profile,
  identity,
  municipalityName,
  onRefreshContext,
}: KasiPortalAppProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [inspectComplaintId, setInspectComplaintId] = useState<string | null>(null);
  const [reassignComplaintId, setReassignComplaintId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const dashQuery = useQuery({
    queryKey: kasiKeys.dashboard({ preset: '30d' }),
    queryFn: ({ signal }) => kasiApi.getDashboard({ preset: '30d' }, signal),
    refetchInterval: 60_000,
  });

  const { pageTitle, breadcrumbs } = useMemo(() => {
    const matchedKey =
      Object.keys(KASI_PAGE_META).find((prefix) => location.pathname.startsWith(prefix)) ||
      '/dashboard';
    const meta = KASI_PAGE_META[matchedKey];
    if (matchedKey === '/dashboard') {
      return {
        pageTitle: meta.title,
        breadcrumbs: [{ label: 'Portal Kasi' }, { label: 'Dashboard' }],
      };
    }
    return {
      pageTitle: meta.title,
      breadcrumbs: [{ label: 'Dashboard', to: '/dashboard' }, { label: meta.breadcrumb }],
    };
  }, [location.pathname]);

  const headerAlerts = useMemo(() => {
    const alerts = dashQuery.data?.alerts || [];
    return alerts.map((a) => ({
      id: a.id,
      badge: a.category,
      title: a.title,
      subtitle: a.detail,
      createdAt: `${a.count} item`,
      targetPath: a.targetPath,
    }));
  }, [dashQuery.data?.alerts]);

  const staffDisplayName =
    profile?.fullName || identity.name || identity.preferredUsername || 'Kepala Seksi';
  const staffBadgeCode = profile?.employeeNumber || 'KASI';

  return (
    <StaffAppShell
      pageTitle={pageTitle}
      breadcrumbs={breadcrumbs}
      staffDisplayName={staffDisplayName}
      staffBadgeCode={staffBadgeCode}
      municipalityName={municipalityName}
      avatarUrl={profile?.avatarUrl || undefined}
      showAvailabilityControl={false}
      profileLinkLabel="Profil Kasi"
      notificationTitle="Peringatan Supervisi Kasi"
      notifications={[]}
      headerAlerts={headerAlerts}
      unreadAlertsCount={headerAlerts.length}
      onSelectNotification={() => {}}
      onSelectHeaderAlert={(targetPath) => navigate(targetPath)}
      navGroups={KASI_NAV_GROUPS}
      portalSubtitle="Portal Kepala Seksi (Kasi)"
      roleFooterTitle="Kepala Seksi (Supervisi)"
      sidebarAriaLabel="Navigasi utama portal kepala seksi"
    >
      {toastMsg && (
        <div className="mb-4 flex items-center justify-between rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900">
          <span>{toastMsg}</span>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            className="text-[11px] text-emerald-700 underline"
          >
            Tutup
          </button>
        </div>
      )}

      <KasiErrorBoundary
        key={location.pathname}
        onNavigateDashboard={() => navigate('/dashboard')}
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
          <Route
            path="/dashboard"
            element={
              <KasiDashboardPage
                onInspectComplaint={(id) => setInspectComplaintId(id)}
                onRequestReassign={(id) => setReassignComplaintId(id)}
              />
            }
          />
          <Route
            path="/pengaduan"
            element={
              <KasiComplaintsSupervisionPage
                onInspectComplaint={(id) => setInspectComplaintId(id)}
                onRequestReassign={(id) => setReassignComplaintId(id)}
              />
            }
          />
          <Route path="/kinerja-operator" element={<KasiOperatorPerformancePage />} />
          <Route path="/kinerja-opd" element={<KasiOpdPerformancePage />} />
          <Route path="/kepuasan" element={<KasiFeedbackAnalyticsPage />} />
          <Route
            path="/sla"
            element={
              <KasiSlaCompliancePage
                onInspectComplaint={(id) => setInspectComplaintId(id)}
                onRequestReassign={(id) => setReassignComplaintId(id)}
              />
            }
          />
          <Route
            path="/beban-kerja"
            element={
              <KasiWorkloadReassignmentPage
                onInspectComplaint={(id) => setInspectComplaintId(id)}
                onRequestReassign={(id) => setReassignComplaintId(id)}
              />
            }
          />
          <Route path="/tren" element={<KasiTrendsBottlenecksPage />} />
          <Route
            path="/geospasial"
            element={
              <KasiGeospatialPage onInspectComplaint={(id) => setInspectComplaintId(id)} />
            }
          />
          <Route
            path="/viral"
            element={
              <KasiViralMonitoringPage
                onInspectComplaint={(id) => setInspectComplaintId(id)}
                onRequestReassign={(id) => setReassignComplaintId(id)}
              />
            }
          />
          <Route
            path="/intervensi"
            element={
              <KasiInterventionsPage onInspectComplaint={(id) => setInspectComplaintId(id)} />
            }
          />
          <Route
            path="/profil"
            element={
              <KasiProfilePage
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
                <div className="font-bold">Halaman Tidak Tersedia untuk Peran Kepala Seksi</div>
                <p className="mt-1 text-xs">
                  Menu eksekusi operasional Operator, OPD, atau Administrasi Sistem tidak berada di dalam cakupan wewenang Kasi.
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
      </KasiErrorBoundary>

      <ComplaintReviewDialog
        complaintId={inspectComplaintId}
        actorScope={actorScope}
        readOnlySupervisory={true}
        onClose={() => setInspectComplaintId(null)}
        onRequestSupervisoryReassign={(cid) => {
          setInspectComplaintId(null);
          setReassignComplaintId(cid);
        }}
      />

      <KasiSupervisoryReassignModal
        complaintId={reassignComplaintId}
        onClose={() => setReassignComplaintId(null)}
        onSuccess={(res) => {
          setToastMsg(
            `Intervensi berhasil: pengaduan dialihkan ke ${res.assignedOperatorName} (tenggat SLA statutoris dipertahankan).`
          );
        }}
      />
    </StaffAppShell>
  );
}
