import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye, Lock, RefreshCw, Search } from 'lucide-react';
import { kasiApi, type KasiFilterParams } from '../../api/kasi';
import { kasiKeys } from '../../lib/queryKeys';
import { KasiGlobalFilterBar } from '../../components/kasi/KasiGlobalFilterBar';

interface KasiComplaintsSupervisionPageProps {
  onInspectComplaint: (id: string) => void;
  onRequestReassign: (id: string) => void;
}

const TABS = [
  { key: 'all', label: 'Semua Pengaduan' },
  { key: 'overdue', label: 'Lewat Tenggat SLA' },
  { key: 'approaching', label: 'Mendekati Batas SLA' },
  { key: 'unassigned', label: 'Belum Ditugaskan' },
  { key: 'viral', label: 'Viral Publik' },
  { key: 'awaiting_rfi', label: 'Menunggu RFI' },
];

export function KasiComplaintsSupervisionPage({
  onInspectComplaint,
  onRequestReassign,
}: KasiComplaintsSupervisionPageProps) {
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('sla_due_at');
  const [page, setPage] = useState(0);
  const [filters, setFilters] = useState<KasiFilterParams>({});
  const limit = 25;

  const dashOptsQuery = useQuery({
    queryKey: kasiKeys.dashboard({ preset: '30d' }),
    queryFn: ({ signal }) => kasiApi.getDashboard({ preset: '30d' }, signal),
    staleTime: 120_000,
  });

  const query = useQuery({
    queryKey: kasiKeys.complaints({ tab, search, sortBy, page, filters }),
    queryFn: ({ signal }) =>
      kasiApi.getComplaints(
        filters,
        { tab, search, sortBy, limit, offset: page * limit },
        signal
      ),
  });

  const items = query.data?.items || [];
  const total = query.data?.total || 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-teal-200 bg-teal-50/70 px-4 py-2.5 text-xs text-teal-900">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 shrink-0 text-[var(--primary)]" />
          <span>
            <strong>Mode Supervisi Baca Saja:</strong> Kepala Seksi dapat menginspeksi seluruh alur dan{' '}
            <strong>mengalihkan operator penanggung jawab</strong>, namun tidak melakukan verifikasi/disposisi operasional langsung.
          </span>
        </div>
      </div>

      <KasiGlobalFilterBar
        filters={filters}
        onChange={(next) => {
          setFilters(next);
          setPage(0);
        }}
        onReset={() => {
          setFilters({});
          setPage(0);
        }}
        categories={dashOptsQuery.data?.filterOptions.categories}
        districts={dashOptsQuery.data?.filterOptions.districts}
        agencies={dashOptsQuery.data?.filterOptions.agencies}
      />

      {/* Tabs + Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-neutral-200 bg-white p-3">
        <div className="flex flex-wrap gap-1.5">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setTab(t.key);
                setPage(0);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === t.key
                  ? 'bg-[var(--primary)] text-white'
                  : 'border border-neutral-200 bg-neutral-50 text-neutral-700 hover:bg-neutral-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-neutral-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Cari nomor tiket, judul, operator..."
              className="rounded-lg border border-neutral-300 py-1.5 pr-3 pl-8 text-xs focus:border-[var(--primary)] focus:outline-none"
            />
          </div>
          <select
            aria-label="Urutkan pengaduan"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800"
          >
            <option value="sla_due_at">Urut: Tenggat SLA Terdekat</option>
            <option value="priority_score">Urut: Skor Prioritas Tertinggi</option>
            <option value="engagement">Urut: Dukungan Publik</option>
            <option value="created_at">Urut: Terbaru Masuk</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <section className="overflow-hidden rounded-md border border-neutral-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-50 text-[11px] uppercase text-neutral-500">
              <tr className="border-b border-neutral-200">
                <th className="px-4 py-2.5">Nomor &amp; Judul</th>
                <th className="px-3 py-2.5">Tahap</th>
                <th className="px-3 py-2.5">Kategori / OPD</th>
                <th className="px-3 py-2.5">Operator</th>
                <th className="px-3 py-2.5">Status SLA</th>
                <th className="px-3 py-2.5">Prioritas</th>
                <th className="px-4 py-2.5 text-right">Aksi Supervisi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {query.isLoading && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-neutral-500">
                    Memuat daftar pengaduan...
                  </td>
                </tr>
              )}
              {!query.isLoading && items.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-neutral-500">
                    Tidak ada pengaduan yang cocok dengan tab dan filter terpilih.
                  </td>
                </tr>
              )}
              {items.map((item) => {
                const isTerminal =
                  item.workflowStage === 'resolved' ||
                  item.workflowStage === 'closed' ||
                  item.workflowStage === 'rejected';
                return (
                  <tr key={item.id} className="hover:bg-neutral-50/80">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-[var(--primary)]">
                          {item.officialNumber || item.id.slice(0, 8)}
                        </span>
                        {item.isViral && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                            Viral
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 font-semibold text-neutral-900">
                        {item.title || item.descriptionExcerpt}
                      </div>
                      <div className="text-[11px] text-neutral-500">
                        Kec. {item.effectiveDistrict || '-'} · {new Date(item.createdAt).toLocaleDateString('id-ID')}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-medium text-neutral-700">
                      {item.workflowStage}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-neutral-800">{item.categoryLabel}</div>
                      <div className="text-[11px] text-neutral-500">{item.agencyLabel}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      {item.assignedOperatorName ? (
                        <span className="font-medium text-neutral-900">
                          {item.assignedOperatorName}
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          Belum Ditugaskan
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          item.slaStatus === 'overdue'
                            ? 'bg-rose-100 text-rose-800'
                            : item.slaStatus === 'critical' || item.slaStatus === 'approaching'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {item.slaStatus}
                      </span>
                      <div className="mt-0.5 text-[11px] text-neutral-500">
                        {new Date(item.slaDueAt).toLocaleString('id-ID')}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-bold text-neutral-900">{item.priorityScore}</div>
                      {item.isPublic && (
                        <div className="text-[11px] text-neutral-500">
                          +{item.upvotes} duk · {item.corroborations} korob
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspectComplaint(item.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-50"
                        >
                          <Eye className="h-3 w-3" /> Detail
                        </button>
                        {!isTerminal && (
                          <button
                            type="button"
                            onClick={() => onRequestReassign(item.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary)] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[var(--primary-hover)]"
                          >
                            <RefreshCw className="h-3 w-3" /> Alihkan
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-neutral-200 px-4 py-2.5 text-xs text-neutral-600">
          <span>
            Menampilkan {items.length} dari {total.toLocaleString('id-ID')} pengaduan
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="rounded-lg border border-neutral-300 px-2.5 py-1 disabled:opacity-45"
            >
              Sebelumnya
            </button>
            <span>Halaman {page + 1}</span>
            <button
              type="button"
              disabled={(page + 1) * limit >= total}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-neutral-300 px-2.5 py-1 disabled:opacity-45"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
