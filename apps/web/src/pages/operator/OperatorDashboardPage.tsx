import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CornerUpLeft,
  FileCheck2,
  Flame,
  MessageSquareDot,
  MessageSquareReply,
  RefreshCw,
  Send,
  Timer,
} from 'lucide-react';
import { useNavigate } from 'react-router';
import type { OperatorQuickFilter } from '../../api/lifecycle';
import { operatorApi } from '../../api/operator';
import { operatorKeys } from '../../lib/queryKeys';
import { formatCompactDuration } from '../../components/shared/SLAIndicator';
import { OperationalSummaryCard } from '../../components/operator/OperationalSummaryCard';
import { ComplaintPriorityQueue } from '../../components/operator/ComplaintPriorityQueue';

interface OperatorDashboardPageProps {
  municipalityName: string;
  onOpenComplaint: (complaintId: string, initialTab?: 'detail' | 'evidence' | 'classification' | 'chat_rfi' | 'activity') => void;
}

export function OperatorDashboardPage({ municipalityName, onOpenComplaint }: OperatorDashboardPageProps) {
  const navigate = useNavigate();

  const {
    data,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery({
    queryKey: operatorKeys.dashboard(),
    queryFn: ({ signal }) => operatorApi.getDashboard(signal),
    refetchInterval: 30_000,
  });

  const goToFilteredComplaints = (quickFilter: OperatorQuickFilter) => {
    navigate(`/laporan?quickFilter=${encodeURIComponent(quickFilter)}`);
  };

  if (error) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-900">
        <div className="font-bold">Gagal Memuat Dashboard Operasional</div>
        <p className="mt-1 text-xs">{error instanceof Error ? error.message : 'Terjadi kesalahan jaringan.'}</p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Coba Lagi
        </button>
      </div>
    );
  }

  const counters = data?.counters;
  const kpi = data?.forwardingKpi;
  const perf = data?.personalPerformance;
  const avgSec = perf?.averageDispositionSeconds ?? kpi?.averageForwardingSeconds ?? null;

  const summaryCards: Array<{
    key: OperatorQuickFilter;
    title: string;
    count: number;
    subtitle: string;
    Icon: typeof FileCheck2;
    tone: 'teal' | 'amber' | 'rose' | 'sky' | 'indigo' | 'orange' | 'purple' | 'emerald';
  }> = [
    {
      key: 'perlu_verifikasi',
      title: 'Menunggu Verifikasi',
      count: counters?.perluVerifikasi ?? 0,
      subtitle: 'Laporan baru masuk',
      Icon: FileCheck2,
      tone: 'amber',
    },
    {
      key: 'perlu_disposisi',
      title: 'Menunggu Disposisi',
      count: counters?.perluDisposisi ?? 0,
      subtitle: 'Siap diarahkan ke OPD',
      Icon: Send,
      tone: 'sky',
    },
    {
      key: 'sla_mendekati',
      title: 'SLA Mendekati Batas',
      count: counters?.slaMendekati ?? 0,
      subtitle: 'Tenggat <= 24 jam',
      Icon: Clock,
      tone: 'orange',
    },
    {
      key: 'sla_terlampaui',
      title: 'SLA Terlampaui',
      count: counters?.slaTerlampaui ?? 0,
      subtitle: 'Lewat batas statutoris',
      Icon: AlertTriangle,
      tone: 'rose',
    },
    {
      key: 'chat_belum_dibalas',
      title: 'Pesan Belum Ditanggapi',
      count: counters?.chatBelumDibalas ?? 0,
      subtitle: 'Menunggu respons pesan',
      Icon: MessageSquareDot,
      tone: 'teal',
    },
    {
      key: 'respons_rfi',
      title: 'Respons RFI',
      count: counters?.responsRfi ?? 0,
      subtitle: 'Jawaban warga siap ditinjau',
      Icon: MessageSquareReply,
      tone: 'indigo',
    },
    {
      key: 'dikembalikan_opd',
      title: 'Dikembalikan OPD',
      count: counters?.dikembalikanOpd ?? 0,
      subtitle: 'Perlu redistribusi',
      Icon: CornerUpLeft,
      tone: 'orange',
    },
    {
      key: 'review_penyelesaian',
      title: 'Resolusi Menunggu Peninjauan',
      count: counters?.reviewPenyelesaian ?? 0,
      subtitle: 'Verifikasi hasil kerja OPD',
      Icon: CheckCircle2,
      tone: 'purple',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header action bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs text-neutral-600">
            Ringkasan beban kerja operasional operator untuk wilayah <strong>{municipalityName}</strong>.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 shadow-2xs hover:bg-neutral-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          {isFetching ? 'Menyinkronkan...' : 'Segarkan'}
        </button>
      </div>

      {/* 8 Actionable Summary Cards */}
      <section aria-label="Ringkasan tugas operator">
        {isLoading && !data ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="h-28 animate-pulse rounded-xl border border-neutral-200 bg-neutral-100" />
            ))}
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {summaryCards.map((card) => (
              <OperationalSummaryCard
                key={card.key}
                title={card.title}
                count={card.count}
                subtitle={card.subtitle}
                Icon={card.Icon}
                tone={card.tone}
                onClick={() => goToFilteredComplaints(card.key)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Operator KPI + Priority Queue + Activity Feed */}
      <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-neutral-900">Antrean Prioritas Tindakan Operator</h2>
              <p className="text-xs text-neutral-600">
                Diurutkan berdasarkan kebutuhan tindakan operator dan batas waktu SLA resmi.
              </p>
            </div>
            <button
              type="button"
              onClick={() => goToFilteredComplaints('all')}
              className="text-xs font-semibold text-[#007a7a] hover:underline"
            >
              Lihat Semua Laporan →
            </button>
          </div>

          <ComplaintPriorityQueue
            items={data?.priorityQueue || []}
            loading={isLoading}
            onReview={(cid) => onOpenComplaint(cid)}
          />
        </section>

        <div className="space-y-5">
          {/* Viral Public Complaints Awareness Banner */}
          {(counters?.laporanViral ?? 0) > 0 && (
            <button
              type="button"
              onClick={() => goToFilteredComplaints('laporan_viral')}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-orange-200 bg-orange-50/70 px-4 py-3 text-left transition hover:bg-orange-50"
            >
              <div className="flex items-center gap-2.5">
                <Flame className="h-4 w-4 shrink-0 text-orange-600" aria-hidden="true" />
                <div>
                  <div className="text-xs font-bold text-orange-950">
                    {counters?.laporanViral} Pengaduan Publik Berengagement Tinggi
                  </div>
                  <div className="text-[11px] text-orange-800">
                    Klik untuk meninjau daftar aduan viral (tetap di bawah prioritas SLA resmi).
                  </div>
                </div>
              </div>
              <span className="shrink-0 text-xs font-bold text-orange-800">Lihat &rarr;</span>
            </button>
          )}

          {/* Personal Operational Performance (strict non-fallback stage timestamps) */}
          <section
            aria-label="Kinerja operasional personal operator"
            className="rounded-xl border border-neutral-200 bg-white p-4 shadow-2xs"
          >
            <div className="flex items-start justify-between gap-2 border-b border-neutral-100 pb-2.5">
              <div>
                <h2 className="text-sm font-bold text-neutral-900">
                  Kinerja Operasional Personal Anda
                </h2>
                <p className="text-[11px] text-neutral-500">
                  Metrik pribadi terkendali operator (bukan peringkat wilayah/OPD Kasi).
                </p>
              </div>
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#e6f5f5] text-[#007a7a]">
                <Timer className="h-4 w-4" aria-hidden="true" />
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-2.5">
                <div className="text-[11px] text-neutral-500">Diproses Hari Ini</div>
                <div className="mt-0.5 text-lg font-bold text-neutral-900">
                  {perf?.complaintsProcessedToday ?? 0}
                </div>
              </div>
              <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-2.5">
                <div className="text-[11px] text-neutral-500">Beban Aktif Saat Ini</div>
                <div className="mt-0.5 text-lg font-bold text-[#007a7a]">
                  {perf?.activeWorkload ?? 0}
                </div>
              </div>
              <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-2.5">
                <div className="text-[11px] text-neutral-500">Verifikasi Selesai</div>
                <div className="mt-0.5 font-bold text-neutral-900">
                  {perf?.completedVerifications ?? 0} laporan
                </div>
                <div className="mt-0.5 text-[10.5px] text-neutral-600">
                  Rata: {perf?.averageVerificationSeconds !== null && perf?.averageVerificationSeconds !== undefined ? formatCompactDuration(perf.averageVerificationSeconds) : 'Belum tersedia'} · Med: {perf?.medianVerificationSeconds !== null && perf?.medianVerificationSeconds !== undefined ? formatCompactDuration(perf.medianVerificationSeconds) : 'Belum tersedia'} (n={perf?.verificationSampleCount ?? 0})
                </div>
              </div>
              <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-2.5">
                <div className="text-[11px] text-neutral-500">Disposisi Selesai</div>
                <div className="mt-0.5 font-bold text-neutral-900">
                  {perf?.completedDispositions ?? kpi?.sampleCount ?? 0} laporan
                </div>
                <div className="mt-0.5 text-[10.5px] text-neutral-600">
                  Rata: {avgSec !== null ? formatCompactDuration(avgSec) : 'Belum tersedia'} · Med: {perf?.medianDispositionSeconds !== null && perf?.medianDispositionSeconds !== undefined ? formatCompactDuration(perf.medianDispositionSeconds) : 'Belum tersedia'} (n={perf?.dispositionSampleCount ?? kpi?.sampleCount ?? 0})
                </div>
              </div>
            </div>

            <div className="mt-2.5 flex items-center justify-between rounded-lg border border-teal-200 bg-teal-50/60 px-3 py-2 text-xs">
              <span className="font-semibold text-teal-950">Kepatuhan SLA Tahap Operator</span>
              <span className="font-bold text-[#007a7a]">
                {perf?.operatorSlaCompliancePct !== null && perf?.operatorSlaCompliancePct !== undefined
                  ? `${perf.operatorSlaCompliancePct}% (n=${perf.operatorSlaSampleCount})`
                  : 'Belum tersedia'}
              </span>
            </div>

            <p className="mt-2 text-[11px] leading-relaxed text-neutral-600">
              {kpi?.measurementBasis ||
                'Mengukur selisih waktu ketat dari verified_at ke disposisi OPD pertama tanpa fallback ke timestamp tahap lain.'}
            </p>
          </section>

          {/* Recent Operational Activity */}
          <section
            aria-label="Aktivitas operasional terbaru"
            className="rounded-xl border border-neutral-200 bg-white p-4 shadow-2xs"
          >
            <div className="flex items-center justify-between border-b border-neutral-100 pb-2.5">
              <h2 className="text-sm font-bold text-neutral-900">Aktivitas Operasional Terbaru</h2>
              <Clock className="h-4 w-4 text-neutral-400" aria-hidden="true" />
            </div>

            {isLoading && !data ? (
              <div className="mt-3 space-y-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-12 animate-pulse rounded-lg bg-neutral-100" />
                ))}
              </div>
            ) : (data?.recentActivity || []).length === 0 ? (
              <p className="py-6 text-center text-xs text-neutral-500">
                Belum ada aktivitas operasional terbaru dalam cakupan wilayah Anda.
              </p>
            ) : (
              <div className="mt-2 max-h-[420px] divide-y divide-neutral-100 overflow-y-auto">
                {(data?.recentActivity || []).map((act) => {
                  const targetTab =
                    act.targetTab === 'chat_rfi' ||
                    act.targetTab === 'classification' ||
                    act.targetTab === 'activity' ||
                    act.targetTab === 'evidence'
                      ? act.targetTab
                      : 'detail';
                  return (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => onOpenComplaint(act.complaintId, targetTab)}
                      className="flex w-full flex-col gap-0.5 py-2.5 text-left transition hover:bg-[#f9fcfc]"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono font-bold text-[#007a7a]">
                          {act.officialNumber || act.complaintId.slice(0, 8)}
                        </span>
                        <span className="text-neutral-500">
                          {new Date(act.createdAt).toLocaleString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-neutral-900">{act.summary}</div>
                      <div className="truncate text-[11px] text-neutral-600">{act.complaintTitle}</div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
