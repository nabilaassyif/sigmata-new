import { useEffect, useMemo, useState } from 'react';
import { Dropdown } from '../components/common/Dropdown';
import { FeedCard } from '../components/cards/FeedCard';
import { FAB } from '../components/common/FAB';
import { SigmataLogo } from '../components/icons/Icons';
import { ThemeToggleButton } from '../components/common/ThemeToggleButton';
import { api, IS_MOCK } from '../api';
import {
  CloseIcon,
  SearchIcon,
  TrendingUpIcon,
  LocationPinIconSolid,
  FilterFunnelIcon,
} from '../components/icons/Icons';

const MOCK_DEFAULT_LOCATIONS = [
  'Cipondoh, Kota Tangerang',
  'Ciledug, Kota Tangerang',
  'Karawaci, Kota Tangerang',
  'Gondokusuman, Kota Yogyakarta',
];

export function PencarianPage({
  onBack,
  onOpenCreateReport,
  onLogoClick,
  reports = [],
  mapFeedItem,
  userLocation = 'Kota Tangerang',
  initialKeyword = '',
  onClearExternalKeyword,
  onMetricsUpdated,
}) {
  const [query, setQuery] = useState(initialKeyword);
  const [activeKeyword, setActiveKeyword] = useState(initialKeyword);
  const [sort, setSort] = useState('terbaru');
  const [period, setPeriod] = useState('bulanan');
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [remoteResults, setRemoteResults] = useState([]);
  const [searchError, setSearchError] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [offset, setOffset] = useState(0);

  useEffect(() => { setOffset(0); }, [activeKeyword, sort, period]);
  useEffect(() => {
    if (IS_MOCK || !activeKeyword) return undefined;
    let active = true;
    setSearchLoading(true);
    setSearchError(false);
    api.listPublicFeed({ q: activeKeyword, sort, period, offset: String(offset) })
      .then((items) => { if (active) setRemoteResults(items.map(mapFeedItem)); })
      .catch(() => { if (active) { setRemoteResults([]); setSearchError(true); } })
      .finally(() => { if (active) setSearchLoading(false); });
    return () => { active = false; };
  }, [activeKeyword, sort, period, offset, mapFeedItem]);

  const trendingTopics = useMemo(() => {
    const counts = new Map();
    for (const item of reports) {
      const label = (item?.category || '').trim();
      if (!label) continue;
      const key = label.toLowerCase();
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, { label, count: 1 });
      }
    }
    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 4)
      .map((entry, idx) => ({ id: `cat-${idx}`, label: entry.label, count: entry.count }));
  }, [reports]);

  const relatedLocations = useMemo(() => {
    const reportLocations = reports
      .map((r) => [r?.district, r?.city].filter(Boolean).join(', ') || r?.location)
      .filter(Boolean);
    const candidates = [userLocation, ...reportLocations, ...(IS_MOCK ? MOCK_DEFAULT_LOCATIONS : [])];
    const seen = new Set();
    const list = [];
    for (const loc of candidates) {
      const cleaned = (loc || '').trim();
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push({ id: `loc-${list.length}`, label: cleaned });
      }
      if (list.length >= 4) break;
    }
    return list;
  }, [userLocation, reports]);

  const searchResults = useMemo(() => {
    if (!activeKeyword) return [];
    if (!IS_MOCK) return remoteResults;
    const needle = activeKeyword.trim().toLowerCase();
    const filtered = reports.filter((item) => {
      const haystack = [item.description, item.category, item.location, item.username]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      const days = period === 'harian' ? 1 : period === 'mingguan' ? 7 : 30;
      return haystack.includes(needle) && item.timestamp >= Date.now() - days * 86400000;
    });

    filtered.sort((a, b) => {
      const timeA = a.timestamp || 0;
      const timeB = b.timestamp || 0;
      return sort === 'terlama' ? timeA - timeB : timeB - timeA;
    });

    return filtered;
  }, [activeKeyword, reports, sort, period, remoteResults]);

  const handleSearchSubmit = (e) => {
    e?.preventDefault();
    if (query.trim()) {
      setActiveKeyword(query.trim());
    }
  };

  const handleSelectKeyword = (kw) => {
    setQuery(kw);
    setActiveKeyword(kw);
  };

  const clearKeyword = () => {
    setActiveKeyword('');
    setQuery('');
    onClearExternalKeyword?.();
  };

  return (
    <div className="sig-page sig-page--search">
      {!activeKeyword ? (
        <header className="sig-search-entry-header">
          <button
            type="button"
            className="sig-navbar__btn"
            onClick={onBack}
            aria-label="Kembali"
          >
            <CloseIcon size={20} color="var(--text-secondary)" />
          </button>

          <form className="sig-search-entry-form" onSubmit={handleSearchSubmit}>
            <input
              type="text"
              className="sig-search-entry-input"
              aria-label="Cari laporan publik yang relevan"
              placeholder="Cari laporan publik yang relevan"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
            {query ? (
              <button
                type="button"
                className="sig-search-entry-btn"
                onClick={() => setQuery('')}
                aria-label="Hapus kata pencarian"
              >
                <CloseIcon size={16} color="var(--text-muted)" />
              </button>
            ) : (
              <button
                type="submit"
                className="sig-search-entry-btn"
                aria-label="Cari"
              >
                <SearchIcon size={18} color="var(--text-muted)" />
              </button>
            )}
          </form>
          <ThemeToggleButton variant="icon" />
        </header>
      ) : (
        <header className="sig-search-header-image1">
          <button
            type="button"
            className="sig-navbar__btn"
            onClick={clearKeyword}
            aria-label="Kembali ke saran pencarian"
          >
            <CloseIcon size={20} color="var(--text-secondary)" />
          </button>

          <button
            type="button"
            className="sig-navbar__logo-btn"
            onClick={onLogoClick || onBack}
            aria-label="Kembali ke Beranda"
          >
            <SigmataLogo size={32} />
          </button>

          <div className="sig-navbar__actions">
            <ThemeToggleButton variant="icon" />
            <button
              type="button"
              className="sig-navbar__btn"
              onClick={clearKeyword}
              aria-label="Pencarian baru"
            >
              <SearchIcon size={20} color="var(--text-secondary)" />
            </button>
          </div>
        </header>
      )}

      <main className="sig-page__content">
        <h1 className="sr-only">Jelajahi dan Cari Laporan Publik</h1>
        {!activeKeyword ? (
          <div className="sig-search-suggestions">
            <section className="sig-search-section">
              <h2 className="sig-search-section__title">Ramai Dibicarakan</h2>
              {trendingTopics.length === 0 ? (
                <div className="sig-mascot-empty sig-mascot-empty--card">
                  <img
                    src="/mascot-sad.webp"
                    alt="Ramai dibicarakan lagi kosong"
                    className="sig-mascot-empty__img"
                  />
                  <p className="sig-mascot-empty__text">Lagi kosong nih...</p>
                </div>
              ) : (
                <ul className="sig-search-section__list">
                  {trendingTopics.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="sig-search-topic-item"
                        onClick={() => handleSelectKeyword(item.label)}
                      >
                        <span className="sig-search-topic-item__icon">
                          <TrendingUpIcon size={16} color="var(--teal-normal)" />
                        </span>
                        <span className="sig-search-topic-item__text">
                          {item.label}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="sig-search-section">
              <h2 className="sig-search-section__title">
                Lokasi Terkait dengan Anda
              </h2>
              <ul className="sig-search-section__list">
                {relatedLocations.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="sig-search-location-item"
                      onClick={() => handleSelectKeyword(item.label)}
                    >
                      <span className="sig-search-location-item__icon">
                        <LocationPinIconSolid size={18} color="var(--teal-normal)" />
                      </span>
                      <span className="sig-search-location-item__text">
                        {item.label}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        ) : (
          <div className="sig-search-results">
            <div className="sig-search-results__bar">
              <div className="sig-keyword-chip">
                <span className="sig-keyword-chip__text">
                  Kata kunci: &quot;{activeKeyword}&quot;
                </span>

                <button
                  type="button"
                  className="sig-keyword-chip__remove"
                  onClick={clearKeyword}
                  aria-label="Hapus kata kunci"
                >
                  <CloseIcon size={14} color="#ffffff" />
                </button>
              </div>

              <div className="sig-search-results__filters">
                <Dropdown
                  options={[
                    { value: 'terbaru', label: 'Terbaru' },
                    { value: 'terlama', label: 'Terlama' },
                  ]}
                  value={sort}
                  onChange={setSort}
                  variant="pill"
                />
                <Dropdown
                  options={[
                    { value: 'harian', label: 'Harian' },
                    { value: 'mingguan', label: 'Mingguan' },
                    { value: 'bulanan', label: 'Bulanan' },
                  ]}
                  value={period}
                  onChange={setPeriod}
                  variant="pill"
                  align="right"
                />
                <button
                  type="button"
                  className="sig-search-results__funnel-btn"
                  onClick={() => setShowFilterModal(true)}
                  aria-label="Filter lanjutan"
                >
                  <FilterFunnelIcon size={18} color="var(--text-secondary)" />
                </button>
              </div>
            </div>

            <div className="sig-cards-list">
              {searchLoading ? <p>Memuat hasil pencarian...</p> : searchError ? <p role="alert">Gagal memuat hasil pencarian.</p> : searchResults.length === 0 ? (
                <div
                  className="sig-empty-state"
                  style={{
                    textAlign: 'center',
                    padding: '36px 20px',
                    borderRadius: '16px',
                  }}
                >
                  <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '12px' }}>
                    Tidak ada laporan publik yang cocok dengan kata kunci &quot;{activeKeyword}&quot;.
                  </p>
                  <button
                    type="button"
                    className="sig-button sig-button--secondary sig-button--sm"
                    onClick={clearKeyword}
                  >
                    Cari Kata Kunci Lain
                  </button>
                </div>
              ) : (
                searchResults.map((item) => (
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
                    relatedReports={searchResults}
                    onMetricsUpdated={onMetricsUpdated}
                  />
                ))
              )}
            </div>
            {!IS_MOCK && !searchLoading && !searchError && (offset > 0 || searchResults.length === 100) && (
              <div style={{ display: 'flex', gap: 12, margin: '16px 0' }}>
                <button type="button" disabled={offset === 0} onClick={() => setOffset((n) => Math.max(0, n - 100))}>Sebelumnya</button>
                <button type="button" disabled={searchResults.length < 100} onClick={() => setOffset((n) => n + 100)}>Berikutnya</button>
              </div>
            )}
          </div>
        )}
      </main>

      {activeKeyword && (
        <FAB onClick={onOpenCreateReport} />
      )}

      {showFilterModal && (
        <div className="sig-modal-backdrop" onClick={() => setShowFilterModal(false)}>
          <div className="sig-modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="sig-modal__title">Filter Pencarian</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', margin: '14px 0' }}>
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
            <button
              type="button"
              className="sig-button sig-button--primary sig-button--full"
              onClick={() => setShowFilterModal(false)}
            >
              Terapkan Filter
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
