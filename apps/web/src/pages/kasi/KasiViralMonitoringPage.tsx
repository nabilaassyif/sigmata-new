import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye, Flame, Lock, RefreshCw } from 'lucide-react';
import { kasiApi, type KasiFilterParams } from '../../api/kasi';
import { kasiKeys } from '../../lib/queryKeys';
import { KasiGlobalFilterBar } from '../../components/kasi/KasiGlobalFilterBar';
import { KasiKpiCard } from '../../components/kasi/KasiKpiCard';

interface KasiViralMonitoringPageProps {
  onInspectComplaint: (id: string) => void;
  onRequestReassign: (id: string) => void;
}

export function KasiViralMonitoringPage({
  onInspectComplaint,
  onRequestReassign,
}: KasiViralMonitoringPageProps) {
  const [filters, setFilters] = useState<KasiFilterParams>({});

  const query = useQuery({
    queryKey: kasiKeys.viral(filters as Record<string, unknown>),
    queryFn: ({ signal }) => kasiApi.getViral(filters, { limit: 50 }, signal),
  });

  const d = query.data;

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-md border border-teal-200 bg-teal-50/70 px-4 py-2.5 text-xs text-teal-900">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
        <span>
          <strong>Hanya Pengaduan Publik:</strong> Pemantauan viral mengecualikan laporan privat dan pengawasan rahasia.{' '}
          <strong>Skor Trending Publik</strong> melacak lonjakan dukungan/koroborasi 24 jam terakhir secara terpisah dari{' '}
          <strong>Status SLA Statutoris</strong>.
        </span>
      </div>

      <KasiGlobalFilterBar
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters({})}
        compact={true}
        showStageFilter={false}
        showPriorityFilter={false}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <KasiKpiCard
          title="Pengaduan Publik Dipantau"
          value={d ? d.totalPublic : null}
          tone="teal"
        />
        <KasiKpiCard
          title="Memenuhi Ambang Viral"
          value={d ? d.viralActiveCount : null}
          subtitle={
            d
              ? `>= ${d.thresholds.upvotes} dukungan atau >= ${d.thresholds.corroborations} koroborasi`
              : undefined
          }
          tone={d && d.viralActiveCount > 0 ? 'amber' : 'neutral'}
          icon={<Flame className="h-4 w-4" />}
        />
        <KasiKpiCard
          title="Tren Tertinggi (Skor)"
          value={d && d.items.length > 0 ? d.items[0].trendingScore : null}
        />
      </div>

      <section className="overflow-hidden rounded-md border border-neutral-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-50 text-[11px] uppercase text-neutral-500">
              <tr className="border-b border-neutral-200">
                <th className="px-4 py-2.5">Pengaduan Publik</th>
                <th className="px-3 py-2.5">Dukungan / Koroborasi</th>
                <th className="px-3 py-2.5">Momentum 24j</th>
                <th className="px-3 py-2.5">Skor Trending</th>
                <th className="px-3 py-2.5">Status SLA Statutoris</th>
                <th className="px-4 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {query.isLoading && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-neutral-500">
                    Memuat data engagement publik...
                  </td>
                </tr>
              )}
              {!query.isLoading && (!d?.items || d.items.length === 0) && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-neutral-500">
                    Belum ada pengaduan publik pada pemerintah daerah ini.
                  </td>
                </tr>
              )}
              {d?.items.map((item) => {
                const isTerminal =
                  item.workflowStage === 'resolved' ||
                  item.workflowStage === 'closed' ||
                  item.workflowStage === 'rejected';
                return (
                  <tr key={item.id} className="hover:bg-neutral-50">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-[var(--primary)]">
                          {item.officialNumber || item.id.slice(0, 8)}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                            item.viralStatus === 'viral_meningkat'
                              ? 'bg-rose-100 text-rose-800'
                              : item.viralStatus === 'diperhatikan_publik'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-neutral-100 text-neutral-700'
                          }`}
                        >
                          {item.viralStatus}
                        </span>
                      </div>
                      <div className="mt-0.5 font-semibold text-neutral-900">{item.title}</div>
                      <div className="text-[11px] text-neutral-500">
                        {item.categoryLabel} · {item.agencyLabel} · {item.assignedOperatorName || 'Belum Ditugaskan'}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-neutral-900">
                        {item.upvotes} dukungan · {item.corroborations} koroborasi
                      </div>
                      <div className="text-[11px] text-neutral-500">
                        Skor prioritas: {item.priorityScore}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="font-semibold text-[var(--primary)]">
                        +{item.upvotes24h} duk / +{item.corroborations24h} korob
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-sm font-bold text-neutral-900">
                      {item.trendingScore.toFixed(2)}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          item.slaStatus === 'overdue'
                            ? 'bg-rose-100 text-rose-800'
                            : item.slaStatus === 'approaching' || item.slaStatus === 'critical'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {item.slaStatus}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspectComplaint(item.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 px-2.5 py-1 text-[11px] font-semibold text-neutral-700"
                        >
                          <Eye className="h-3 w-3" /> Detail
                        </button>
                        {!isTerminal && (
                          <button
                            type="button"
                            onClick={() => onRequestReassign(item.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary)] px-2.5 py-1 text-[11px] font-semibold text-white"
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
      </section>
    </div>
  );
}
