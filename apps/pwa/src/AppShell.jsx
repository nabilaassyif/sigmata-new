import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Drawer } from './components/navigation/Drawer';
import { DesktopLeftRail, DesktopRightRail } from './components/navigation/DesktopSidebars';
import { PwaInstallBanner } from './components/common/PwaInstallBanner';
import { ConfirmDeleteDraftModal } from './components/common/ConfirmDeleteDraftModal';
import { BerandaPage } from './pages/BerandaPage';
import { useMyComplaints } from './api/useMyComplaints';
import { api, statusLabel } from './api';

const RiwayatPage = lazy(() => import('./pages/RiwayatPage').then((m) => ({ default: m.RiwayatPage })));
const ChatPage = lazy(() => import('./pages/ChatPage').then((m) => ({ default: m.ChatPage })));
const InputLaporanPage = lazy(() => import('./pages/InputLaporanPage').then((m) => ({ default: m.InputLaporanPage })));
const TerimaKasihPage = lazy(() => import('./pages/TerimaKasihPage').then((m) => ({ default: m.TerimaKasihPage })));
const PencarianPage = lazy(() => import('./pages/PencarianPage').then((m) => ({ default: m.PencarianPage })));
const OnboardingProfilePage = lazy(() => import('./pages/OnboardingProfilePage').then((m) => ({ default: m.OnboardingProfilePage })));

const MUNICIPALITY_NAMES = {
  '36.71': 'Kota Tangerang',
  '34.71': 'Kota Yogyakarta',
};

const feedDateFmt = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function toFeedItem(detail) {
  const createdMs = new Date(detail.createdAt).getTime();
  const locParts = [detail.district, detail.city].filter(Boolean);
  return {
    id: detail.complaintId,
    location: locParts.length > 0 ? locParts.join(', ') : detail.agency || 'Lokasi Warga',
    category: (detail.category || detail.suggestedCategory || 'LAPORAN WARGA').toUpperCase(),
    description: detail.description,
    username: detail.username || 'Warga',
    authorAvatarUrl: detail.authorAvatarUrl || null,
    isOwner: Boolean(detail.isOwner),
    date: feedDateFmt.format(new Date(createdMs)),
    timestamp: createdMs,
    initialUpvotes: detail.upvoteCount ?? 1,
    corroborationCount: detail.corroborationCount ?? 0,
    priorityScore: detail.priorityScore ?? 1,
    slaDueAt: detail.slaDueAt || null,
    slaSummary: detail.slaSummary || null,
    viewerUpvoted: Boolean(detail.viewerUpvoted),
    viewerCorroborated: Boolean(detail.viewerCorroborated),
    corroborations: detail.corroborations || [],
    status: statusLabel(detail.status),
    images: detail.images ? detail.images : detail.hasPhoto ? [api.photoUrl(detail.complaintId)] : null,
    scope: detail.scope,
    period: detail.period,
  };
}

function PageLoadingFallback() {
  return (
    <div className="sig-page" role="status" aria-live="polite" style={{ padding: 24, justifyContent: 'center', alignItems: 'center' }}>
      <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Memuat halaman...</p>
    </div>
  );
}

export function AppShell() {
  const [activePage, setActivePage] = useState('beranda');
  const [prevPage, setPrevPage] = useState('beranda');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [profileState, setProfileState] = useState({ loading: true, error: false, data: null });
  const [userLocation, setUserLocation] = useState('Kota Tangerang');
  const [feedReports, setFeedReports] = useState([]);
  const [feedError, setFeedError] = useState(false);
  const [drafts, setDrafts] = useState([]);
  const [activeDraft, setActiveDraft] = useState(null);
  const [pendingDeleteDraft, setPendingDeleteDraft] = useState(null);
  const [isDeletingDraft, setIsDeletingDraft] = useState(false);
  const [lastSubmittedReport, setLastSubmittedReport] = useState(null);
  const [riwayatInitialReport, setRiwayatInitialReport] = useState(null);
  const { items: myReports, loading: myLoading, refresh: refreshMyReports } = useMyComplaints();
  const [toastMessage, setToastMessage] = useState('');
  const [searchKeyword, setSearchKeyword] = useState('');
  const [searchLaunchId, setSearchLaunchId] = useState(0);
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  const applyProfileMetadata = useCallback((data) => {
    const p = data?.profile;
    if (p) {
      const munName = MUNICIPALITY_NAMES[p.municipalityCode] || p.municipalityCode;
      const loc = [p.districtCode, munName].filter(Boolean).join(', ');
      if (loc) setUserLocation(loc);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      const data = await api.getProfile();
      setProfileState({ loading: false, error: false, data });
      applyProfileMetadata(data);
    } catch {
      setProfileState({ loading: false, error: true, data: null });
    }
  }, [applyProfileMetadata]);

  const refreshFeed = useCallback(async () => {
    try {
      const list = await api.listPublicFeed();
      setFeedReports(list.map(toFeedItem));
      setFeedError(false);
    } catch {
      setFeedError(true);
    }
  }, []);

  const refreshDrafts = useCallback(async () => {
    try {
      if (api.listDrafts) {
        const list = await api.listDrafts();
        setDrafts(list);
      }
    } catch {
      // Keep current drafts
    }
  }, []);

  const refreshConversations = useCallback(async () => {
    try {
      if (api.listConversations) {
        const list = await api.listConversations();
        const total = (list || []).reduce((acc, c) => acc + Number(c?.unreadCount || 0), 0);
        setUnreadChatCount(total);
      }
    } catch {
      // Keep current unread count
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await api.getProfile();
        if (active) {
          setProfileState({ loading: false, error: false, data });
          applyProfileMetadata(data);
        }
      } catch {
        if (active) setProfileState({ loading: false, error: true, data: null });
      }
      try {
        const list = await api.listPublicFeed();
        if (active) {
          setFeedReports(list.map(toFeedItem));
          setFeedError(false);
        }
      } catch {
        if (active) setFeedError(true);
      }
      try {
        if (api.listDrafts) {
          const list = await api.listDrafts();
          if (active) setDrafts(list);
        }
      } catch {
        // Keep current drafts
      }
      try {
        if (api.listConversations) {
          const list = await api.listConversations();
          if (active) {
            const total = (list || []).reduce((acc, c) => acc + Number(c?.unreadCount || 0), 0);
            setUnreadChatCount(total);
          }
        }
      } catch {
        // Keep current unread count
      }
    })();
    return () => {
      active = false;
    };
  }, [applyProfileMetadata]);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage('');
    }, 3000);
  };

  const navigateTo = (page) => {
    setPrevPage(activePage);
    if (page !== 'input') setActiveDraft(null);
    if (page !== 'riwayat') setRiwayatInitialReport(null);
    setActivePage(page);
    setIsDrawerOpen(false);
    if (page === 'riwayat') {
      void refreshMyReports();
      void refreshDrafts();
    }
    if (page === 'beranda') void refreshFeed();
    if (page === 'profile') void refreshProfile();
    if (page === 'chat') void refreshConversations();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleJumpToSearch = (kw = '') => {
    setSearchKeyword(kw);
    setSearchLaunchId((id) => id + 1);
    navigateTo('search');
  };

  const handleReportSubmitted = (newReport, isPublic) => {
    if (isPublic) {
      setFeedReports((prev) => [newReport, ...prev]);
    }
    setActiveDraft(null);
    setLastSubmittedReport(newReport);
    setPrevPage('beranda');
    setActivePage('terimakasih');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    void refreshMyReports();
    void refreshFeed();
  };

  const handleProfileSaved = (updatedData) => {
    setProfileState({ loading: false, error: false, data: updatedData });
    applyProfileMetadata(updatedData);
    showToast('Profil warga berhasil disimpan!');
    setActivePage('beranda');
  };

  const needsOnboarding =
    !profileState.loading &&
    !profileState.error &&
    (!profileState.data?.onboarded || !profileState.data?.profile);
  const showDesktopShell = !needsOnboarding && !profileState.loading && !profileState.error;
  const displayName =
    profileState.data?.profile?.fullName ||
    profileState.data?.identity?.name ||
    profileState.data?.identity?.preferredUsername ||
    'Warga';
  const avatarUrl = profileState.data?.profile?.avatarUrl || null;
  const municipalityCode = profileState.data?.profile?.municipalityCode || '36.71';

  const renderCurrentPage = () => {
    if (profileState.loading) {
      return (
        <div className="sig-page" role="status" aria-live="polite" style={{ padding: 24, justifyContent: 'center', alignItems: 'center' }}>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Memuat profil akun...</p>
        </div>
      );
    }

    if (profileState.error) {
      return (
        <div className="sig-page" style={{ padding: 24, justifyContent: 'center', alignItems: 'center', gap: 12 }}>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', textAlign: 'center' }}>
            Gagal memuat profil akun. Silakan coba lagi.
          </p>
          <button
            type="button"
            className="sig-button sig-button--primary sig-button--md"
            onClick={() => {
              setProfileState({ loading: true, error: false, data: null });
              void refreshProfile();
            }}
          >
            Muat Ulang Profil
          </button>
        </div>
      );
    }

    if (needsOnboarding) {
      return (
        <Suspense fallback={<PageLoadingFallback />}>
          <OnboardingProfilePage
            mode="onboarding"
            profileData={profileState.data}
            onSaved={handleProfileSaved}
          />
        </Suspense>
      );
    }

    switch (activePage) {
      case 'profile':
        return (
          <Suspense fallback={<PageLoadingFallback />}>
            <OnboardingProfilePage
              mode="edit"
              profileData={profileState.data}
              onSaved={handleProfileSaved}
              onBack={() => navigateTo(prevPage || 'beranda')}
            />
          </Suspense>
        );
      case 'riwayat':
        return (
          <Suspense fallback={<PageLoadingFallback />}>
            <RiwayatPage
              key={riwayatInitialReport?.id || 'riwayat-list'}
              onOpenMenu={() => setIsDrawerOpen(true)}
              onOpenSearch={() => handleJumpToSearch('')}
              myReports={myReports}
              drafts={drafts}
              initialSelectedReport={riwayatInitialReport}
              onClearInitialReport={() => setRiwayatInitialReport(null)}
              onResumeDraft={(draft) => {
                setActiveDraft(draft);
                setPrevPage('riwayat');
                setActivePage('input');
              }}
              onDeleteDraft={(draftId) => {
                const target = drafts.find((d) => d.draftId === draftId);
                setPendingDeleteDraft({
                  draftId,
                  title: target?.title || '',
                });
              }}
              onShowToast={showToast}
              loading={myLoading}
              onRefresh={() => {
                void refreshMyReports();
                void refreshDrafts();
              }}
              unreadChatCount={unreadChatCount}
            />
          </Suspense>
        );
      case 'chat':
        return (
          <Suspense fallback={<PageLoadingFallback />}>
            <ChatPage
              onOpenMenu={() => setIsDrawerOpen(true)}
              onOpenSearch={() => handleJumpToSearch('')}
              onLogoClick={() => navigateTo('beranda')}
              myReports={myReports}
              userLocation={userLocation}
              unreadChatCount={unreadChatCount}
              onRefreshConversations={refreshConversations}
              onShowToast={showToast}
            />
          </Suspense>
        );
      case 'terimakasih':
        return (
          <Suspense fallback={<PageLoadingFallback />}>
            <TerimaKasihPage
              onViewReport={() => {
                setRiwayatInitialReport(lastSubmittedReport);
                setActivePage('riwayat');
                void refreshMyReports();
                void refreshDrafts();
              }}
              onBackHome={() => navigateTo('beranda')}
            />
          </Suspense>
        );
      case 'input':
        return (
          <Suspense fallback={<PageLoadingFallback />}>
            <InputLaporanPage
              key={activeDraft?.draftId || 'new-draft'}
              initialDraft={activeDraft}
              authorName={displayName}
              authorAvatarUrl={avatarUrl}
              onClose={() => {
                void refreshDrafts();
                navigateTo(prevPage && prevPage !== 'input' ? prevPage : 'beranda');
              }}
              onSaveDraftSuccess={() => {
                void refreshDrafts();
                navigateTo('riwayat');
              }}
              onSubmitSuccess={handleReportSubmitted}
              onDraftChanged={() => void refreshDrafts()}
              currentLocation={userLocation}
              onChangeLocation={(newLoc) => setUserLocation(newLoc)}
              onShowToast={showToast}
            />
          </Suspense>
        );
      case 'search':
        return (
          <Suspense fallback={<PageLoadingFallback />}>
            <PencarianPage
              key={`${searchLaunchId}:${searchKeyword}`}
              initialKeyword={searchKeyword}
              onClearExternalKeyword={() => setSearchKeyword('')}
              onBack={() => navigateTo('beranda')}
              onOpenCreateReport={() => navigateTo('input')}
              onLogoClick={() => navigateTo('beranda')}
              reports={feedReports}
              mapFeedItem={toFeedItem}
              userLocation={userLocation}
              onMetricsUpdated={() => void refreshFeed()}
            />
          </Suspense>
        );
      case 'beranda':
      default:
        return (
          <BerandaPage
            onOpenMenu={() => setIsDrawerOpen(true)}
            onOpenSearch={() => handleJumpToSearch('')}
            onOpenCreateReport={() => navigateTo('input')}
            reports={feedReports}
            feedError={feedError}
            location={userLocation}
            onRefreshFeed={() => void refreshFeed()}
            username={displayName}
            avatarUrl={avatarUrl}
            unreadChatCount={unreadChatCount}
            onShowToast={showToast}
          />
        );
    }
  };

  return (
    <div className={`sig-app-viewport ${showDesktopShell ? 'sig-app-viewport--shell' : ''}`}>
      {showDesktopShell && (
        <DesktopLeftRail
          activePage={activePage}
          onSelectPage={(page) => (page === 'search' ? handleJumpToSearch('') : navigateTo(page))}
          onOpenCreateReport={() => navigateTo('input')}
          username={displayName}
          municipalityLabel={userLocation}
          avatarUrl={avatarUrl}
          myReportsCount={myReports.length}
          unreadChatCount={unreadChatCount}
        />
      )}

      <div className="sig-mobile-container">
        {!needsOnboarding && (
          <Drawer
            isOpen={isDrawerOpen}
            activePage={activePage}
            onSelectPage={(page) => navigateTo(page)}
            onClose={() => setIsDrawerOpen(false)}
            username={displayName}
            municipalityLabel={userLocation}
            avatarUrl={avatarUrl}
            unreadChatCount={unreadChatCount}
          />
        )}

        {renderCurrentPage()}

        {showDesktopShell && activePage !== 'input' && activePage !== 'terimakasih' && <PwaInstallBanner />}

        {toastMessage && (
          <div className="sig-toast" role="status" aria-live="polite">
            <span>{toastMessage}</span>
          </div>
        )}
      </div>

      <ConfirmDeleteDraftModal
        isOpen={Boolean(pendingDeleteDraft)}
        onClose={() => setPendingDeleteDraft(null)}
        draftTitle={pendingDeleteDraft?.title || ''}
        isDeleting={isDeletingDraft}
        onConfirm={async () => {
          if (!pendingDeleteDraft?.draftId || isDeletingDraft) return;
          setIsDeletingDraft(true);
          try {
            await api.deleteDraft(pendingDeleteDraft.draftId);
            setPendingDeleteDraft(null);
            showToast('Draf laporan dihapus.');
            void refreshDrafts();
          } catch (err) {
            showToast(err?.message || 'Gagal menghapus draf.');
          } finally {
            setIsDeletingDraft(false);
          }
        }}
      />

      {showDesktopShell && (
        <DesktopRightRail
          reports={feedReports}
          myReportsCount={myReports.length}
          userLocation={userLocation}
          municipalityCode={municipalityCode}
          onSearchKeyword={(kw) => handleJumpToSearch(kw)}
          onOpenCreateReport={() => navigateTo('input')}
        />
      )}
    </div>
  );
}
