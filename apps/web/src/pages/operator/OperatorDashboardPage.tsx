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
import { ErrorBanner, OpsPanel } from '../../components/ui/primitives';

interface OperatorDashboardPageProps {
  municipalityName: string;
  onOpenComplaint: (
    complaintId: string,
    initialTab?: 'detail' | 'evidence' | 'classification' | 'chat_rfi' | 'activity'
  ) => void;
}

export function OperatorDashboardPage({
  municipalityName,
  onOpenComplaint,
}: OperatorDashboardPageProps) {
  const navigate = useNavigate();

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: operatorKeys.dashboard(),
    queryFn: ({ signal }) => operatorApi.getDashboard(signal),
    refetchInterval: 30_000,
  });

  const goToFilteredComplaints = (quickFilter: OperatorQuickFilter) => {
    navigate(`/laporan?quickFilter=${encodeURIComponent(quickFilter)}`);
  };

  if (error) {
    return (
      <ErrorBanner
        title="Gagal Memuat Dashboard Operasional"
        message={error instanceof Error ? error.message : 'Terjadi kesalahan jaringan.'}
        onRetry={() => void refetch()}
      />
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
    <div className="space-y-4">
      {/* Header action bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[var(--ink-secondary)]">
          Ringkasan beban kerja operasional operator untuk wilayah{' '}
          <strong className="text-[var(--ink)]">{municipalityName}</strong>.
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="inline-flex h-7 items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          {isFetching ? 'Menyinkronkan...' : 'Segarkan'}
        </button>
      </div>

      {/* 8 Actionable Summary Tiles (Datadog hairline telemetry strip) */}
      <section aria-label="Ringkasan tugas operator">
        {isLoading && !data ? (
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-[var(--border)] bg-[var(--border)] lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="h-20 animate-pulse-subtle bg-[var(--surface)]"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-[var(--border)] bg-[var(--border)] lg:grid-cols-4">
            {summaryCards.map((card) => (
              <OperationalSummaryCard
                key={card.key}
                variant="strip"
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

      {/* Priority Queue + Personal KPI + Activity Feed */}
      <div className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[13px] font-semibold text-[var(--ink)]">
                Antrean Prioritas Tindakan Operator
              </h2>
              <p className="text-xs text-[var(--ink-secondary)]">
                Diurutkan berdasarkan kebutuhan tindakan operator dan batas waktu SLA resmi.
              </p>
            </div>
            <button
              type="button"
              onClick={() => goToFilteredComplaints('all')}
              className="text-xs font-medium text-[var(--primary)] hover:underline"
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

        <div className="space-y-4">
          {(counters?.laporanViral ?? 0) > 0 && (
            <button
              type="button"
              onClick={() => goToFilteredComplaints('laporan_viral')}
              className="flex w-full items-center justify-between gap-3 rounded-md border border-[var(--warning-border)] bg-[var(--warning-subtle)] px-3.5 py-2.5 text-left transition-colors hover:opacity-90"
            >
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 shrink-0 text-[var(--warning)]" aria-hidden="true" />
                <div>
                  <div className="text-xs font-semibold text-[var(--warning)]">
                    {counters?.laporanViral} Pengaduan Publik Berengagement Tinggi
                  </div>
                  <div className="text-[11px] text-[var(--ink-secondary)]">
                    Klik untuk meninjau daftar aduan viral (tetap di bawah prioritas SLA resmi).
                  </div>
                </div>
              </div>
              <span className="shrink-0 text-xs font-semibold text-[var(--warning)]">Lihat →</span>
            </button>
          )}

          <OpsPanel
            title="Kinerja Operasional Personal Anda"
            description="Metrik pribadi terkendali operator (bukan peringkat wilayah/OPD Kasi)."
            actions={<Timer className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />}
          >
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5">
                <div className="text-[11px] text-[var(--ink-secondary)]">Diproses Hari Ini</div>
                <div className="font-data mt-0.5 text-lg font-semibold text-[var(--ink)]">
                  {perf?.complaintsProcessedToday ?? 0}
                </div>
              </div>
              <div className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5">
                <div className="text-[11px] text-[var(--ink-secondary)]">Beban Aktif Saat Ini</div>
                <div className="font-data mt-0.5 text-lg font-semibold text-[var(--primary)]">
                  {perf?.activeWorkload ?? 0}
                </div>
              </div>
              <div className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5">
                <div className="text-[11px] text-[var(--ink-secondary)]">Verifikasi Selesai</div>
                <div className="font-data mt-0.5 font-semibold text-[var(--ink)]">
                  {perf?.completedVerifications ?? 0} laporan
                </div>
                <div className="font-data mt-0.5 text-[11px] text-[var(--ink-muted)]">
                  Rata:{' '}
                  {perf?.averageVerificationSeconds != null
                    ? formatCompactDuration(perf.averageVerificationSeconds)
                    : 'Belum tersedia'}{' '}
                  · Med:{' '}
                  {perf?.medianVerificationSeconds != null
                    ? formatCompactDuration(perf.medianVerificationSeconds)
                    : 'Belum tersedia'}{' '}
                  (n={perf?.verificationSampleCount ?? 0})
                </div>
              </div>
              <div className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5">
                <div className="text-[11px] text-[var(--ink-secondary)]">Disposisi Selesai</div>
                <div className="font-data mt-0.5 font-semibold text-[var(--ink)]">
                  {perf?.completedDispositions ?? kpi?.sampleCount ?? 0} laporan
                </div>
                <div className="font-data mt-0.5 text-[11px] text-[var(--ink-muted)]">
                  Rata: {avgSec !== null ? formatCompactDuration(avgSec) : 'Belum tersedia'} · Med:{' '}
                  {perf?.medianDispositionSeconds != null
                    ? formatCompactDuration(perf.medianDispositionSeconds)
                    : 'Belum tersedia'}{' '}
                  (n={perf?.dispositionSampleCount ?? kpi?.sampleCount ?? 0})
                </div>
              </div>
            </div>

            <div className="mt-2.5 flex items-center justify-between rounded border border-[var(--primary-border)] bg-[var(--primary-subtle)] px-3 py-2 text-xs">
              <span className="font-semibold text-[var(--ink)]">Kepatuhan SLA Tahap Operator</span>
              <span className="font-data font-semibold text-[var(--primary)]">
                {perf?.operatorSlaCompliancePct != null
                  ? `${perf.operatorSlaCompliancePct}% (n=${perf.operatorSlaSampleCount})`
                  : 'Belum tersedia'}
              </span>
            </div>

            <p className="mt-2 text-[11px] leading-relaxed text-[var(--ink-muted)]">
              {kpi?.measurementBasis ||
                'Mengukur selisih waktu ketat dari verified_at ke disposisi OPD pertama tanpa fallback ke timestamp tahap lain.'}
            </p>
          </OpsPanel>

          <OpsPanel
            title="Aktivitas Operasional Terbaru"
            actions={<Clock className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />}
          >
            {isLoading && !data ? (
              <div className="space-y-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-11 animate-pulse-subtle rounded bg-[var(--surface-hover)]" />
                ))}
              </div>
            ) : (data?.recentActivity || []).length === 0 ? (
              <p className="py-5 text-center text-xs text-[var(--ink-muted)]">
                Belum ada aktivitas operasional terbaru dalam cakupan wilayah Anda.
              </p>
            ) : (
              <div className="max-h-[420px] divide-y divide-[var(--border)] overflow-y-auto">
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
                      className="flex w-full flex-col gap-0.5 py-2 text-left transition-colors hover:bg-[var(--surface-hover)]"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-data font-semibold text-[var(--primary)]">
                          {act.officialNumber || act.complaintId.slice(0, 8)}
                        </span>
                        <span className="font-data text-[var(--ink-muted)]">
                          {new Date(act.createdAt).toLocaleString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-[var(--ink)]">{act.summary}</div>
                      <div className="truncate text-[11px] text-[var(--ink-secondary)]">
                        {act.complaintTitle}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </OpsPanel>
        </div>
      </div>
    </div>
  );
}
