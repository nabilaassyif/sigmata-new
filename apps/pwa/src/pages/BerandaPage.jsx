import { useState, useMemo, useEffect, useCallback } from 'react';
import { Navbar } from '../components/common/Navbar';
import { BerandaLocationBar } from '../components/common/FilterBar';
import { FeedCard } from '../components/cards/FeedCard';
import { DetailLaporanPage } from './DetailLaporanPage';
import { FAB } from '../components/common/FAB';
import { UpvoteBottomSheet } from '../components/common/UpvoteBottomSheet';
import { useAccessibleDialog } from '../hooks/useAccessibleDialog';
import { api } from '../api';

const URGENT_SHEET_DELAY_MS = 10_000;
const FINISHED_STATUSES = new Set(['Selesai', 'Ditutup', 'Ditolak']);
let hasShownUrgentSheetInSession = false;

function getUrgencyMetrics(item) {
  const sla = item?.slaSummary;
  const primaryClock =
    sla?.citizenActionDeadline ||
    sla?.resolutionDeadline ||
    sla?.responseDeadline ||
    sla?.activeClocks?.[0];
  const isOverdue = Boolean(sla?.overdue || primaryClock?.overdue);
  const isApproaching = Boolean(sla?.approachingDeadlineWarning || primaryClock?.approachingWarning);
  const dueMs = item?.slaDueAt ? new Date(item.slaDueAt).getTime() : Number.POSITIVE_INFINITY;
  return {
    isOverdue: isOverdue ? 1 : 0,
    isApproaching: isApproaching ? 1 : 0,
    priorityScore: item?.priorityScore ?? 1,
    dueMs: Number.isNaN(dueMs) ? Number.POSITIVE_INFINITY : dueMs,
    upvotes: typeof item?.initialUpvotes === 'number'
      ? item.initialUpvotes
      : parseInt(item?.initialUpvotes || 0, 10) || 0,
  };
}

function selectTopUrgentReports(reports) {
  if (!Array.isArray(reports) || reports.length === 0) return [];
  const active = reports.filter((item) => item && !FINISHED_STATUSES.has(item.status));
  const pool = active.length > 0 ? active : reports.filter(Boolean);
  return [...pool]
    .sort((a, b) => {
      const mA = getUrgencyMetrics(a);
      const mB = getUrgencyMetrics(b);
      if (mB.isOverdue !== mA.isOverdue) return mB.isOverdue - mA.isOverdue;
      if (mB.isApproaching !== mA.isApproaching) return mB.isApproaching - mA.isApproaching;
      if (mB.priorityScore !== mA.priorityScore) return mB.priorityScore - mA.priorityScore;
      if (mA.dueMs !== mB.dueMs) return mA.dueMs - mB.dueMs;
      return mB.upvotes - mA.upvotes;
    })
    .slice(0, 3);
}

export function BerandaPage({
  onOpenMenu,
  onOpenSearch,
  onOpenCreateReport,
  reports = [],
  feedError = false,
  location = '[Kecamatan], [Kota]',
  onRefreshFeed,
  unreadChatCount = 0,
  onShowToast,
}) {
  const [selectedReport, setSelectedReport] = useState(null);
  const [locationFilter, setLocationFilter] = useState('semua');
  const [sort, setSort] = useState('prioritas');
  const [period, setPeriod] = useState('bulanan');
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [urgentSheetReports, setUrgentSheetReports] = useState([]);
  const [isUrgentSheetOpen, setIsUrgentSheetOpen] = useState(false);
  const [filterNowMs] = useState(() => Date.now());
  const filterDialogRef = useAccessibleDialog({
    isOpen: showFilterModal,
    onClose: () => setShowFilterModal(false),
  });

  const topUrgentReports = useMemo(() => selectTopUrgentReports(reports), [reports]);

  useEffect(() => {
    if (
      hasShownUrgentSheetInSession ||
      isUrgentSheetOpen ||
      selectedReport ||
      showFilterModal ||
      topUrgentReports.length === 0
    ) {
      return undefined;
    }

    const timerId = window.setTimeout(() => {
      hasShownUrgentSheetInSession = true;
      setUrgentSheetReports(topUrgentReports);
      setIsUrgentSheetOpen(true);
    }, URGENT_SHEET_DELAY_MS);

    return () => window.clearTimeout(timerId);
  }, [isUrgentSheetOpen, selectedReport, showFilterModal, topUrgentReports]);

  const handleUrgentSheetUpvote = useCallback(
    async (targetId) => {
      if (!targetId) return;
      const target = urgentSheetReports.find((r) => r.id === targetId);
      if (target?.viewerUpvoted) return;
      try {
        await api.toggleUpvote(targetId);
        onRefreshFeed?.();
      } catch {
        // Keep local sheet state on transient network failure
      }
    },
    [onRefreshFeed, urgentSheetReports],
  );

  const displayList = useMemo(() => {
    let list = [...reports];

    if (locationFilter === 'kota') {
      list = list.filter((item) => {
        if (item.scope) return item.scope === 'kota';
        const loc = (item.location || '').toLowerCase();
        return loc.includes('kota') || !loc.includes('kec');
      });
    } else if (locationFilter === 'kecamatan') {
      list = list.filter((item) => {
        if (item.scope) return item.scope === 'kecamatan';
        const loc = (item.location || '').toLowerCase();
        return loc.includes('kec') || loc.includes('kecamatan');
      });
    }

    if (period === 'harian') {
      const cutoff = filterNowMs - 24 * 3600 * 1000;
      list = list.filter((item) => !item.timestamp || item.timestamp >= cutoff || item.period === 'harian');
    } else if (period === 'mingguan') {
      const cutoff = filterNowMs - 7 * 24 * 3600 * 1000;
      list = list.filter((item) => !item.timestamp || item.timestamp >= cutoff || ['harian', 'mingguan'].includes(item.period));
    }

    list.sort((a, b) => {
      if (sort === 'prioritas') {
        const pA = a.priorityScore ?? 1;
        const pB = b.priorityScore ?? 1;
        if (pB !== pA) return pB - pA;
      }
      if (sort === 'terpopuler') {
        const upvotesA = typeof a.initialUpvotes === 'number' ? a.initialUpvotes : parseInt(a.initialUpvotes || 0, 10);
        const upvotesB = typeof b.initialUpvotes === 'number' ? b.initialUpvotes : parseInt(b.initialUpvotes || 0, 10);
        return upvotesB - upvotesA;
      }
      if (sort === 'terlama') {
        const timeA = a.timestamp || 0;
        const timeB = b.timestamp || 0;
        return timeA - timeB;
      }
      const timeA = a.timestamp || 0;
      const timeB = b.timestamp || 0;
      return timeB - timeA;
    });

    return list;
  }, [reports, locationFilter, period, sort, filterNowMs]);

  if (selectedReport) {
    return (
      <DetailLaporanPage
        report={selectedReport}
        variant="beranda"
        onBack={() => setSelectedReport(null)}
        onShowToast={onShowToast}
      />
    );
  }

  return (
    <div className="sig-page sig-page--beranda">
      <Navbar
        onMenuClick={onOpenMenu}
        onSearchClick={onOpenSearch}
        hasUnreadChat={unreadChatCount > 0}
        onLogoClick={() => {
          onRefreshFeed?.();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      <BerandaLocationBar
        location={location}
        locationFilter={locationFilter}
        onLocationFilterChange={setLocationFilter}
        sort={sort}
        onSortChange={setSort}
        period={period}
        onPeriodChange={setPeriod}
        onOpenFilterModal={() => setShowFilterModal(true)}
      />

      <main className="sig-page__content">
        <h1 className="sr-only">Beranda Laporan Publik SIGMATA</h1>
        <div className="sig-cards-list">
          {displayList.length === 0 ? (
            feedError ? (
              <div
                className="sig-card sig-empty-state"
                role="alert"
                style={{
                  textAlign: 'center',
                  padding: '28px 20px',
                  borderRadius: '16px',
                  backgroundColor: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#991b1b',
                }}
              >
                <p style={{ fontSize: '13.5px', fontWeight: 600, marginBottom: '12px' }}>
                  Gagal memuat laporan dari server. Silakan coba lagi.
                </p>
                <button
                  type="button"
                  className="sig-button sig-button--secondary sig-button--sm"
                  onClick={() => onRefreshFeed?.()}
                >
                  Coba lagi
                </button>
              </div>
            ) : (
              <div
                className="sig-card sig-empty-state"
                style={{
                  textAlign: 'center',
                  padding: '40px 20px',
                  borderRadius: '16px',
                }}
              >
                <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                  Tidak ada laporan yang sesuai dengan filter yang dipilih.
                </p>
                <button
                  type="button"
                  className="sig-empty-reset-btn"
                  onClick={() => {
                    setLocationFilter('semua');
                    setSort('terbaru');
                    setPeriod('bulanan');
                  }}
                >
                  Reset Filter
                </button>
              </div>
            )
          ) : (
            displayList.map((item) => (
              <FeedCard
                key={item.id}
                id={item.id}
                location={item.location}
                category={item.category}
                description={item.description}
                username={item.username}
                authorAvatarUrl={item.authorAvatarUrl || null}
                isOwner={Boolean(item.isOwner)}
                date={item.date}
                initialUpvotes={item.initialUpvotes}
                initialCorroborations={item.corroborationCount ?? 0}
                initialPriorityScore={item.priorityScore ?? 1}
                initialSlaDueAt={item.slaDueAt ?? null}
                slaSummary={item.slaSummary ?? null}
                initialViewerUpvoted={Boolean(item.viewerUpvoted)}
                initialViewerCorroborated={Boolean(item.viewerCorroborated)}
                initialCorroborationNotes={item.corroborations ?? []}
                status={item.status}
                images={item.images}
                relatedReports={displayList}
                onMetricsUpdated={() => onRefreshFeed?.()}
                onClick={() => setSelectedReport(item)}
              />
            ))
          )}
        </div>
      </main>

      <FAB onClick={onOpenCreateReport} />

      <UpvoteBottomSheet
        isOpen={isUrgentSheetOpen}
        onClose={() => setIsUrgentSheetOpen(false)}
        reports={urgentSheetReports}
        onUpvote={handleUrgentSheetUpvote}
      />

      {showFilterModal && (
        <div
          className="sig-modal-backdrop"
          onClick={() => setShowFilterModal(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="sig-beranda-filter-title"
        >
          <div ref={filterDialogRef} className="sig-modal" onClick={(e) => e.stopPropagation()}>
            <h3 id="sig-beranda-filter-title" className="sig-modal__title">Filter Beranda</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', margin: '14px 0' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600 }}>Cakupan Lokasi</label>
                <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                  {[
                    { value: 'kota', label: 'Kota' },
                    { value: 'kecamatan', label: 'Kecamatan' },
                    { value: 'semua', label: 'Semua' },
                  ].map((loc) => (
                    <button
                      key={loc.value}
                      type="button"
                      className={`sig-mode-btn ${locationFilter === loc.value ? 'is-active' : ''}`}
                      onClick={() => setLocationFilter(loc.value)}
                      style={{ padding: '6px 12px' }}
                    >
                      {loc.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 600 }}>Urutkan Menurut</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                  {[
                    { value: 'prioritas', label: 'Prioritas' },
                    { value: 'terbaru', label: 'Terbaru' },
                    { value: 'terpopuler', label: 'Terpopuler' },
                    { value: 'terlama', label: 'Terlama' },
                  ].map((s) => (
                    <button
                      key={s.value}
                      type="button"
                      className={`sig-mode-btn ${sort === s.value ? 'is-active' : ''}`}
                      onClick={() => setSort(s.value)}
                      style={{ padding: '6px 12px' }}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 600 }}>Rentang Waktu</label>
                <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                  {['harian', 'mingguan', 'bulanan'].map((p) => (
                    <button
                      key={p}
                      type="button"
                      className={`sig-mode-btn ${period === p ? 'is-active' : ''}`}
                      onClick={() => setPeriod(p)}
                      style={{ textTransform: 'capitalize', padding: '6px 12px' }}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', marginTop: '16px' }}>
              <button
                type="button"
                className="sig-button sig-button--secondary sig-button--md"
                style={{ flex: 1 }}
                onClick={() => {
                  setLocationFilter('semua');
                  setSort('prioritas');
                  setPeriod('bulanan');
                  setShowFilterModal(false);
                }}
              >
                Reset
              </button>
              <button
                type="button"
                className="sig-button sig-button--primary"
                style={{ flex: 2 }}
                onClick={() => setShowFilterModal(false)}
              >
                Terapkan Filter
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
