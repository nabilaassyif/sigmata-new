import { useState, useMemo, useEffect, useCallback } from 'react';
import { Navbar } from '../components/common/Navbar';
import { RiwayatFilterBar } from '../components/common/FilterBar';
import { IS_MOCK, api } from '../api';
import { RiwayatCard } from '../components/cards/RiwayatCard';
import { RiwayatDetailPage } from './RiwayatDetailPage';
import { useAccessibleDialog } from '../hooks/useAccessibleDialog';

export function RiwayatPage({
  onOpenMenu,
  onOpenSearch,
  myReports = [],
  drafts = [],
  initialSelectedReport = null,
  onClearInitialReport,
  onResumeDraft,
  onDeleteDraft,
  onShowToast,
  unreadChatCount = 0,
}) {
  const [selectedReport, setSelectedReport] = useState(() => initialSelectedReport);
  const [sort, setSort] = useState('terbaru');
  const [status, setStatus] = useState('semua');
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [unreadByComplaint, setUnreadByComplaint] = useState({});
  const filterDialogRef = useAccessibleDialog({
    isOpen: showFilterModal,
    onClose: () => setShowFilterModal(false),
  });

  const refreshConversations = useCallback(async () => {
    if (!api.listConversations) return;
    try {
      const list = await api.listConversations();
      const map = {};
      for (const conv of list || []) {
        if (conv?.complaintId) {
          map[conv.complaintId] = Number(conv.unreadCount || 0);
        }
      }
      setUnreadByComplaint(map);
    } catch {
      // Ignore conversation list errors when offline
    }
  }, []);

  useEffect(() => {
    let active = true;
    if (!api.listConversations) return undefined;
    api.listConversations()
      .then((list) => {
        if (!active) return;
        const map = {};
        for (const conv of list || []) {
          if (conv?.complaintId) {
            map[conv.complaintId] = Number(conv.unreadCount || 0);
          }
        }
        setUnreadByComplaint(map);
      })
      .catch(() => {
        // Ignore conversation list errors when offline
      });
    return () => {
      active = false;
    };
  }, [myReports]);

  const [mockAnchorMs] = useState(() => Date.now());
  const defaultRiwayatList = useMemo(() => {
    const now = mockAnchorMs;
    return [
      {
        id: 'mock-r-1',
        officialNumber: '1234567890',
        category: 'INFRASTRUKTUR JALAN',
        title: 'Jalan Berlubang Persimpangan Utama',
        date: '22 Nov 2026',
        description:
          'Jalan berlubang cukup dalam di persimpangan jalan utama sangat membahayakan pengendara motor saat malam hari.',
        status: 'Dalam Pengecekan Operator',
        rawStatus: 'awaitingOperator',
        timestamp: '22 11 26 16:56',
        numericTimestamp: now - 3 * 3600 * 1000,
        createdAt: new Date(now - 3 * 3600 * 1000).toISOString(),
        operatorStartedAt: new Date(now - 2 * 3600 * 1000).toISOString(),
        district: 'Cipondoh',
        city: 'Kota Tangerang',
        upvotes: '1.234',
        numericUpvotes: 1234,
        targetUpvotes: 2000,
        shareCount: 567,
        engagementCount: 8900,
        corroborationCount: 2,
        priorityScore: 13.1,
        slaDueAt: new Date(now + 44 * 3600 * 1000).toISOString(),
      },
      {
        id: 'mock-r-2',
        officialNumber: '1234567891',
        category: 'KEBERSIHAN LINGKUNGAN',
        title: 'Penumpukan Sampah Bantaran Sungai',
        date: '24 Nov 2026',
        description:
          'Penumpukan sampah liar di bantaran sungai belum diangkut selama lebih dari 4 hari. Mohon dinas terkait segera menindaklanjuti.',
        status: 'Update Data Diperlukan',
        rawStatus: 'update_required',
        agency: 'Dinas Lingkungan Hidup',
        operatorNote:
          'Mohon lampirkan dokumentasi yang lebih lengkap sebelum tenggat. Demikian, terima kasih. -OPRXYZ',
        actionDueAt: new Date(now + 48 * 3600 * 1000).toISOString(),
        timestamp: '24 11 26 14:20',
        numericTimestamp: now - 26 * 3600 * 1000,
        createdAt: new Date(now - 50 * 3600 * 1000).toISOString(),
        operatorStartedAt: new Date(now - 48 * 3600 * 1000).toISOString(),
        updatedAt: new Date(now - 26 * 3600 * 1000).toISOString(),
        district: 'Ciledug',
        city: 'Kota Tangerang',
        upvotes: '842',
        numericUpvotes: 842,
        targetUpvotes: 1000,
        shareCount: 194,
        engagementCount: 4320,
        corroborationCount: 4,
        priorityScore: 21.4,
        slaDueAt: new Date(now + 18 * 3600 * 1000).toISOString(),
      },
      {
        id: 'mock-r-3',
        officialNumber: '1234567892',
        category: 'PENERANGAN JALAN',
        title: 'Lampu PJU Padam Sepanjang Jalan Utama',
        date: '8 Des 2026',
        description:
          'Lampu penerangan jalan umum padam di sepanjang jalur utama sehingga kondisi jalan sangat gelap pada malam hari.',
        status: 'Laporan selesai',
        rawStatus: 'resolved',
        workflowStage: 'resolved',
        agency: 'Dinas Perhubungan Kota Tangerang',
        agencyProfile:
          'Melayani pengelolaan penerangan jalan umum, rambu lalu lintas, dan sarana transportasi wilayah Kota Tangerang.',
        durationDays: 8,
        resolutionNote:
          'Tim teknisi lapangan telah mengganti unit lampu PJU LED 90W dan memeriksa jaringan kabel panel kontrol di lokasi sehingga penerangan kembali normal.',
        resolutionAttachmentCount: 2,
        timestamp: '08 12 26 20:04',
        numericTimestamp: now - 72 * 3600 * 1000,
        createdAt: new Date(now - 8 * 24 * 3600 * 1000).toISOString(),
        operatorStartedAt: new Date(now - 7 * 24 * 3600 * 1000).toISOString(),
        resolvedAt: new Date(now - 72 * 3600 * 1000).toISOString(),
        district: 'Karawaci',
        city: 'Kota Tangerang',
        upvotes: '1.234',
        numericUpvotes: 1234,
        targetUpvotes: 1500,
        shareCount: 567,
        engagementCount: 8900,
        corroborationCount: 5,
        priorityScore: 23.8,
      },
    ];
  }, [mockAnchorMs]);

  const filteredList = useMemo(() => {
    const fullList = [...myReports, ...(IS_MOCK ? defaultRiwayatList : [])];

    let list = fullList.filter((item) => {
      if (status === 'semua') return true;
      if (status === 'proses') {
        return (
          [
            'Dalam Proses',
            'Menunggu Tinjauan',
            '[Status]',
            'Menunggu Verifikasi',
            'Dalam Pengecekan Operator',
            'Update Data Diperlukan',
            'Menunggu Disposisi Operator',
            'Menunggu Penerimaan OPD',
            'Sedang Ditangani OPD',
            'Menunggu Verifikasi Penyelesaian',
          ].includes(item.status) ||
          ['pending', 'processing', 'awaitingOperator', 'forwarded', 'update_required'].includes(item.rawStatus)
        );
      }
      if (status === 'selesai') {
        return (
          ['Selesai', 'Laporan selesai', 'Diteruskan'].includes(item.status) ||
          ['resolved', 'closed'].includes(item.rawStatus)
        );
      }
      if (status === 'ditolak') {
        return item.status === 'Ditolak' || item.rawStatus === 'rejected';
      }
      return true;
    });

    list.sort((a, b) => {
      if (sort === 'upvote') {
        const uA = a.numericUpvotes || parseInt((a.upvotes || '0').replace('.', ''), 10) || 0;
        const uB = b.numericUpvotes || parseInt((b.upvotes || '0').replace('.', ''), 10) || 0;
        return uB - uA;
      }
      if (sort === 'terlama') {
        const tA = a.numericTimestamp || 0;
        const tB = b.numericTimestamp || 0;
        return tA - tB;
      }
      const tA = a.numericTimestamp || 0;
      const tB = b.numericTimestamp || 0;
      return tB - tA;
    });

    return list;
  }, [myReports, defaultRiwayatList, status, sort]);

  if (selectedReport) {
    return (
      <RiwayatDetailPage
        report={selectedReport}
        onBack={() => {
          setSelectedReport(null);
          onClearInitialReport?.();
          void refreshConversations();
        }}
        onShowToast={onShowToast}
      />
    );
  }

  return (
    <div className="sig-page sig-page--riwayat">
      <Navbar
        onMenuClick={onOpenMenu}
        onSearchClick={onOpenSearch}
        hasUnreadChat={unreadChatCount > 0}
      />

      <RiwayatFilterBar
        sort={sort}
        onSortChange={setSort}
        status={status}
        onStatusChange={setStatus}
        onOpenFilterModal={() => setShowFilterModal(true)}
      />

      <main className="sig-page__content">
        {drafts.length > 0 && (
          <section style={{ marginBottom: 14, padding: 12, borderRadius: 14, border: '1.5px dashed var(--teal-normal)', background: 'rgba(13,148,136,0.06)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <strong style={{ fontSize: 13 }}>Draf Tersimpan ({drafts.length})</strong>
              <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Belum dikirim &amp; belum memulai SLA</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {drafts.map((d) => (
                <div key={d.draftId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10, background: 'var(--bg-card)', color: 'var(--text-primary)', border: '1px solid var(--border-default)' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {d.title || 'Draf Tanpa Judul'}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {d.description || 'Belum ada deskripsi...'} • {(d.attachments || []).length} lampiran
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="sig-button sig-button--primary sig-button--sm"
                      onClick={() => onResumeDraft?.(d)}
                    >
                      Lanjutkan
                    </button>
                    <button
                      type="button"
                      className="sig-button sig-button--secondary sig-button--sm"
                      onClick={() => onDeleteDraft?.(d.draftId)}
                    >
                      Hapus
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="sig-cards-list">
          {filteredList.length === 0 ? (
            <div className="sig-empty-state" style={{ textAlign: 'center', padding: '32px 16px', borderRadius: '16px' }}>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                Belum ada laporan pada status ini.
              </p>
            </div>
          ) : (
            filteredList.map((item) => {
              const unreadCount = unreadByComplaint[item.id] || 0;
              return (
                <div key={item.id} style={{ position: 'relative' }}>
                  {unreadCount > 0 && (
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        marginBottom: 4,
                        padding: '3px 10px',
                        borderRadius: 999,
                        background: 'var(--teal-normal, #0d9488)',
                        color: '#ffffff',
                        fontSize: 11,
                        fontWeight: 700,
                      }}
                    >
                      {unreadCount} pesan belum dibaca
                    </div>
                  )}
                  <RiwayatCard
                    id={item.id}
                    category={item.category}
                    date={item.date}
                    description={item.description}
                    status={item.status}
                    rawStatus={item.rawStatus}
                    agency={item.agency}
                    suggestedCategory={item.suggestedCategory}
                    suggestedAgency={item.suggestedAgency}
                    reviewReason={item.reviewReason}
                    timestamp={item.timestamp}
                    district={item.district}
                    city={item.city}
                    upvotes={item.upvotes}
                    numericUpvotes={item.numericUpvotes}
                    corroborationCount={item.corroborationCount}
                    priorityScore={item.priorityScore}
                    slaDueAt={item.slaDueAt}
                    slaSummary={item.slaSummary}
                    events={item.events}
                    corroborations={item.corroborations}
                    image={item.image}
                    onClick={() => setSelectedReport(item)}
                  />
                </div>
              );
            })
          )}
        </div>
      </main>

      {showFilterModal && (
        <div
          className="sig-modal-backdrop"
          onClick={() => setShowFilterModal(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="sig-riwayat-filter-title"
        >
          <div ref={filterDialogRef} className="sig-modal" onClick={(e) => e.stopPropagation()}>
            <h3 id="sig-riwayat-filter-title" className="sig-modal__title">Filter Riwayat</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', margin: '14px 0' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600 }}>Status Laporan</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                  {[
                    { val: 'semua', label: 'Semua Status' },
                    { val: 'proses', label: 'Dalam Proses' },
                    { val: 'selesai', label: 'Diteruskan / Selesai' },
                  ].map((st) => (
                    <button
                      key={st.val}
                      type="button"
                      className={`sig-mode-btn ${status === st.val ? 'is-active' : ''}`}
                      onClick={() => setStatus(st.val)}
                      style={{ padding: '6px 12px' }}
                    >
                      {st.label}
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
