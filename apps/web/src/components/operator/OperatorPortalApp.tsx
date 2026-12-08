import { lazy, Suspense, useMemo, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { GovernmentOperatorProfile } from '../../api/operator';
import type { StaffActorScope } from '../../api/lifecycle';
import { operatorApi } from '../../api/operator';
import { operatorKeys } from '../../lib/queryKeys';
import { StaffAppShell } from './StaffAppShell';
import type { ReviewModalTab } from './ComplaintReviewDialog';

const LazyComplaintReviewDialog = lazy(() =>
  import('./ComplaintReviewDialog').then((m) => ({
    default: m.ComplaintReviewDialog,
  }))
);

const OperatorDashboardPage = lazy(() =>
  import('../../pages/operator/OperatorDashboardPage').then((m) => ({
    default: m.OperatorDashboardPage,
  }))
);
const OperatorComplaintsPage = lazy(() =>
  import('../../pages/operator/OperatorComplaintsPage').then((m) => ({
    default: m.OperatorComplaintsPage,
  }))
);
const OperatorMapPage = lazy(() =>
  import('../../pages/operator/OperatorMapPage').then((m) => ({
    default: m.OperatorMapPage,
  }))
);
const OperatorProfilePage = lazy(() =>
  import('../../pages/operator/OperatorProfilePage').then((m) => ({
    default: m.OperatorProfilePage,
  }))
);

interface OperatorPortalAppProps {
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
  statistics: {
    awaitingReviewCount: number;
    agencyAssignedCount: number;
    decisionsMadeByOperator: number;
    overdueSlaCount: number;
  };
  municipalityName: string;
  municipalities: Array<{ code: string; name: string }>;
  onRefreshContext: () => Promise<void>;
}

export function OperatorPortalApp({
  actorScope,
  profile,
  identity,
  statistics,
  municipalityName,
  municipalities,
  onRefreshContext,
}: OperatorPortalAppProps) {
  const location = useLocation();
  const [modalState, setModalState] = useState<{
    complaintId: string | null;
    initialTab: ReviewModalTab;
  }>({ complaintId: null, initialTab: 'detail' });

  const { data: dashData } = useQuery({
    queryKey: operatorKeys.dashboard(),
    queryFn: ({ signal }) => operatorApi.getDashboard(signal),
    refetchInterval: 30_000,
  });

  const openComplaintModal = (complaintId: string, initialTab: ReviewModalTab = 'detail') => {
    setModalState({ complaintId, initialTab });
  };

  const { pageTitle, breadcrumbs } = useMemo(() => {
    const p = location.pathname;
    if (p.startsWith('/laporan')) {
      return {
        pageTitle: 'Manajemen Pengaduan',
        breadcrumbs: [{ label: 'Dashboard', to: '/dashboard' }, { label: 'Laporan' }],
      };
    }
    if (p.startsWith('/peta')) {
      return {
        pageTitle: 'Peta Sebaran Operasional',
        breadcrumbs: [{ label: 'Dashboard', to: '/dashboard' }, { label: 'Peta' }],
      };
    }
    if (p.startsWith('/profil')) {
      return {
        pageTitle: 'Profil & Ketersediaan Operator',
        breadcrumbs: [{ label: 'Dashboard', to: '/dashboard' }, { label: 'Profil' }],
      };
    }
    return {
      pageTitle: 'Dashboard Operasional',
      breadcrumbs: [{ label: 'Portal Operator' }, { label: 'Dashboard' }],
    };
  }, [location.pathname]);

  const unreadAlertsCount = dashData
    ? dashData.counters.slaKritis +
      dashData.counters.responsRfi +
      dashData.counters.chatBelumDibalas +
      dashData.counters.dikembalikanOpd +
      dashData.counters.reviewPenyelesaian
    : 0;

  const staffDisplayName = profile?.fullName || identity.name || identity.preferredUsername || 'Operator';
  const staffBadgeCode = profile?.employeeNumber || 'OPERATOR';
  const isAvailable = dashData?.isAvailable ?? profile?.isAvailable ?? true;

  return (
    <StaffAppShell
      pageTitle={pageTitle}
      breadcrumbs={breadcrumbs}
      staffDisplayName={staffDisplayName}
      staffBadgeCode={staffBadgeCode}
      municipalityName={municipalityName}
      avatarUrl={profile?.avatarUrl || undefined}
      isAvailable={isAvailable}
      onAvailabilityChanged={() => void onRefreshContext()}
      notifications={dashData?.recentActivity || []}
      unreadAlertsCount={unreadAlertsCount}
      onSelectNotification={(cid, tab) => {
        const mappedTab: ReviewModalTab =
          tab === 'chat_rfi' || tab === 'classification' || tab === 'activity' || tab === 'evidence'
            ? tab
            : 'detail';
        openComplaintModal(cid, mappedTab);
      }}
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
              <OperatorDashboardPage
                municipalityName={municipalityName}
                onOpenComplaint={(cid, tab) => openComplaintModal(cid, tab || 'detail')}
              />
            }
          />
          <Route
            path="/laporan"
            element={
              <OperatorComplaintsPage
                municipalities={municipalities}
                onOpenComplaint={(cid) => openComplaintModal(cid, 'detail')}
              />
            }
          />
          <Route
            path="/peta"
            element={
              <OperatorMapPage
                municipalityCode={actorScope.municipalityCode || '36.71'}
                municipalityName={municipalityName}
                onOpenComplaint={(cid) => openComplaintModal(cid, 'detail')}
              />
            }
          />
          <Route
            path="/profil"
            element={
              <OperatorProfilePage
                profile={profile}
                identity={identity}
                statistics={statistics}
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
                <div className="font-bold">Halaman Tidak Tersedia untuk Peran Operator</div>
                <p className="mt-1 text-xs">
                  Menu yang Anda akses tidak termasuk dalam cakupan portal Operator.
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

      {modalState.complaintId && (
        <Suspense fallback={null}>
          <LazyComplaintReviewDialog
            complaintId={modalState.complaintId}
            initialTab={modalState.initialTab}
            actorScope={actorScope}
            currentOperatorSubject={identity.subject}
            onClose={() => setModalState({ complaintId: null, initialTab: 'detail' })}
          />
        </Suspense>
      )}
    </StaffAppShell>
  );
}
