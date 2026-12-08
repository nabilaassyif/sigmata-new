import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  BarChart2,
  Bot,
  CheckCircle2,
  Clock,
  Info,
  MessageSquareText,
  RefreshCw,
  ShieldAlert,
  Star,
} from 'lucide-react';
import {
  kasiApi,
  type FeedbackAspectKey,
  type FeedbackFilterParams,
  type FeedbackSentimentKey,
  type KasiFilterParams,
} from '../../api/kasi';
import { kasiKeys } from '../../lib/queryKeys';
import { KasiGlobalFilterBar } from '../../components/kasi/KasiGlobalFilterBar';
import { KasiKpiCard, formatKasiMetric } from '../../components/kasi/KasiKpiCard';

const AI_DISCLOSURE_FALLBACK =
  'Analisis sentimen dihasilkan menggunakan AI untuk membantu memahami pengalaman masyarakat dan bukan merupakan penilaian objektif terhadap kinerja instansi.';

const ASPECT_OPTIONS: Array<{ value: FeedbackAspectKey | ''; label: string }> = [
  { value: '', label: 'Semua Aspek (8 Taksonomi)' },
  { value: 'response_speed', label: 'Kecepatan Respon' },
  { value: 'resolution_effectiveness', label: 'Efektivitas Penyelesaian' },
  { value: 'staff_professionalism', label: 'Profesionalisme Petugas' },
  { value: 'communication_quality', label: 'Kualitas Komunikasi' },
  { value: 'procedural_accessibility', label: 'Kemudahan Prosedur' },
  { value: 'transparency', label: 'Transparansi Proses' },
  { value: 'resolution_durability', label: 'Ketahanan Hasil Penyelesaian' },
  { value: 'fairness', label: 'Keadilan & Ketidakberpihakan' },
];

const SENTIMENT_OPTIONS: Array<{
  value: Exclude<FeedbackSentimentKey, 'not_mentioned'> | '';
  label: string;
}> = [
  { value: '', label: 'Semua Polaritas Tersebut' },
  { value: 'positive', label: 'Positif' },
  { value: 'negative', label: 'Negatif' },
  { value: 'mixed', label: 'Campuran (Mixed)' },
  { value: 'neutral', label: 'Netral' },
];

const SENTIMENT_BADGE: Record<string, { label: string; cls: string }> = {
  positive: {
    label: 'Positif',
    cls: 'border-[var(--success-border)] bg-[var(--success-subtle)] text-[var(--success)]',
  },
  negative: {
    label: 'Negatif',
    cls: 'border-[var(--danger-border)] bg-[var(--danger-subtle)] text-[var(--danger)]',
  },
  mixed: {
    label: 'Campuran',
    cls: 'border-[var(--warning-border)] bg-[var(--warning-subtle)] text-[var(--warning)]',
  },
  neutral: {
    label: 'Netral',
    cls: 'border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]',
  },
};

function RatingDistributionBars({
  title,
  subtitle,
  count,
  mean,
  median,
  distribution,
  barColor,
}: {
  title: string;
  subtitle: string;
  count: number;
  mean: number | null;
  median: number | null;
  distribution: Record<string, number>;
  barColor: string;
}) {
  const maxBucket = Math.max(
    1,
    ...[5, 4, 3, 2, 1].map((score) => Number(distribution[String(score)] || 0))
  );

  return (
    <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-[13px] font-semibold text-[var(--ink)]">{title}</h3>
          <p className="text-[11px] text-[var(--ink-secondary)]">{subtitle}</p>
        </div>
        <div className="flex items-center gap-3 text-right">
          <div>
            <div className="text-[11px] font-medium text-[var(--ink-muted)]">Rata-rata</div>
            <div className="font-data text-base font-semibold text-[var(--ink)]">
              {mean !== null ? mean.toFixed(2) : '—'}
              {mean !== null && (
                <span className="text-xs font-normal text-[var(--ink-muted)]"> / 5</span>
              )}
            </div>
          </div>
          <div className="border-l border-[var(--border)] pl-3">
            <div className="text-[11px] font-medium text-[var(--ink-muted)]">Median</div>
            <div className="font-data text-base font-semibold text-[var(--ink)]">
              {median !== null ? median.toFixed(1) : '—'}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 space-y-1.5">
        {[5, 4, 3, 2, 1].map((score) => {
          const n = Number(distribution[String(score)] || 0);
          const pct = count > 0 ? Math.round((n / count) * 1000) / 10 : null;
          const widthPct =
            count > 0 ? Math.max(n > 0 ? 4 : 0, Math.round((n / maxBucket) * 100)) : 0;
          return (
            <div key={score} className="flex items-center gap-2 text-xs">
              <span className="font-data w-9 shrink-0 font-medium text-[var(--ink-secondary)]">
                {score} / 5
              </span>
              <div className="h-2 flex-1 overflow-hidden rounded-sm bg-[var(--surface-hover)]">
                <div
                  className="h-full rounded-sm transition-all duration-150"
                  style={{ width: `${widthPct}%`, backgroundColor: barColor }}
                />
              </div>
              <span className="font-data w-20 shrink-0 text-right text-[var(--ink-secondary)]">
                {n} ({pct !== null ? `${pct}%` : '—'})
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function SatisfactionTrendSvgChart({
  series,
}: {
  series: Array<{
    bucketKey: string;
    responseCount: number;
    avgServiceRating: number | null;
    avgSpeedRating: number | null;
    negativeAspectRatePct: number | null;
  }>;
}) {
  if (series.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center rounded border border-dashed border-[var(--border)] text-xs text-[var(--ink-muted)]">
        Belum ada deret waktu penilaian kepuasan pada periode ini.
      </div>
    );
  }

  const width = 640;
  const height = 175;
  const padL = 32;
  const padR = 16;
  const padT = 14;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const toX = (idx: number) =>
    series.length === 1 ? padL + plotW / 2 : padL + (idx / (series.length - 1)) * plotW;
  const toY = (rating: number) => padT + ((5 - Math.max(1, Math.min(5, rating))) / 4) * plotH;

  const buildPath = (picker: (row: (typeof series)[number]) => number | null) => {
    let d = '';
    series.forEach((row, idx) => {
      const val = picker(row);
      if (val === null) return;
      d += `${d === '' ? 'M' : 'L'} ${toX(idx).toFixed(1)} ${toY(val).toFixed(1)} `;
    });
    return d.trim();
  };

  const svcPath = buildPath((r) => r.avgServiceRating);
  const spdPath = buildPath((r) => r.avgSpeedRating);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-[var(--ink-secondary)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[var(--primary)]" /> Pelayanan (1–5)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[var(--warning)]" /> Kecepatan (1–5)
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-44 w-full overflow-visible">
        {[1, 2, 3, 4, 5].map((tick) => {
          const y = toY(tick);
          return (
            <g key={tick}>
              <line
                x1={padL}
                x2={width - padR}
                y1={y}
                y2={y}
                stroke="var(--border)"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                fontSize="10"
                fill="var(--ink-muted)"
                className="font-data"
              >
                {tick}
              </text>
            </g>
          );
        })}
        {svcPath && <path d={svcPath} fill="none" stroke="var(--primary)" strokeWidth="2" />}
        {spdPath && (
          <path
            d={spdPath}
            fill="none"
            stroke="var(--warning)"
            strokeWidth="2"
            strokeDasharray="5 3"
          />
        )}
        {series.map((row, idx) => {
          const x = toX(idx);
          const showLabel =
            series.length <= 8 ||
            idx === 0 ||
            idx === series.length - 1 ||
            idx % Math.ceil(series.length / 6) === 0;
          return (
            <g key={row.bucketKey}>
              {row.avgServiceRating !== null && (
                <circle cx={x} cy={toY(row.avgServiceRating)} r="3" fill="var(--primary)">
                  <title>{`${row.bucketKey}: Pelayanan ${row.avgServiceRating} (n=${row.responseCount})`}</title>
                </circle>
              )}
              {row.avgSpeedRating !== null && (
                <circle cx={x} cy={toY(row.avgSpeedRating)} r="3" fill="var(--warning)">
                  <title>{`${row.bucketKey}: Kecepatan ${row.avgSpeedRating} (n=${row.responseCount})`}</title>
                </circle>
              )}
              {showLabel && (
                <text
                  x={x}
                  y={height - 6}
                  textAnchor="middle"
                  fontSize="9.5"
                  fill="var(--ink-muted)"
                  className="font-data"
                >
                  {row.bucketKey}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function KasiFeedbackAnalyticsPage() {
  const [filters, setFilters] = useState<FeedbackFilterParams>({
    preset: '30d',
    granularity: 'daily',
    aspect: '',
    sentiment: '',
  });
  const [excerptPage, setExcerptPage] = useState(0);
  const excerptLimit = 10;

  const dashOptionsQuery = useQuery({
    queryKey: kasiKeys.dashboard({ preset: '30d' }),
    queryFn: ({ signal }) => kasiApi.getDashboard({ preset: '30d' }, signal),
    staleTime: 60_000,
  });

  const overviewQuery = useQuery({
    queryKey: kasiKeys.feedbackOverview(filters as Record<string, unknown>),
    queryFn: ({ signal }) => kasiApi.getFeedbackOverview(filters, signal),
  });

  const trendsQuery = useQuery({
    queryKey: kasiKeys.feedbackTrends(filters as Record<string, unknown>),
    queryFn: ({ signal }) => kasiApi.getFeedbackTrends(filters, signal),
  });

  const opdQuery = useQuery({
    queryKey: kasiKeys.feedbackOpd(filters as Record<string, unknown>),
    queryFn: ({ signal }) => kasiApi.getFeedbackOpd(filters, signal),
  });

  const aspectsQuery = useQuery({
    queryKey: kasiKeys.feedbackAspects(filters as Record<string, unknown>),
    queryFn: ({ signal }) => kasiApi.getFeedbackAspects(filters, signal),
  });

  const excerptsQuery = useQuery({
    queryKey: kasiKeys.feedbackExcerpts({
      ...filters,
      limit: excerptLimit,
      offset: excerptPage * excerptLimit,
    }),
    queryFn: ({ signal }) =>
      kasiApi.getFeedbackExcerpts(filters, { limit: excerptLimit, offset: excerptPage * excerptLimit }, signal),
  });

  const ov = overviewQuery.data;
  const disclosureText = ov?.aiDisclosure || aspectsQuery.data?.aiDisclosure || AI_DISCLOSURE_FALLBACK;
  const minSample = ov?.minSampleThreshold ?? 10;

  const handleBaseFilterChange = (nextBase: KasiFilterParams) => {
    setExcerptPage(0);
    setFilters((prev) => ({ ...prev, ...nextBase }));
  };

  const resetAllFilters = () => {
    setExcerptPage(0);
    setFilters({ preset: '30d', granularity: 'daily', aspect: '', sentiment: '' });
  };

  const anyError =
    overviewQuery.isError ||
    trendsQuery.isError ||
    opdQuery.isError ||
    aspectsQuery.isError ||
    excerptsQuery.isError;

  const agencyOptions = useMemo(() => {
    const base = dashOptionsQuery.data?.filterOptions?.agencies || [];
    if (base.length > 0) return base;
    const seen = new Map<string, string>();
    for (const item of opdQuery.data?.items || []) {
      if (item.responsibleOpdId) seen.set(item.responsibleOpdId, item.responsibleOpdLabel);
    }
    return Array.from(seen.entries()).map(([id, label]) => ({ id, label }));
  }, [dashOptionsQuery.data?.filterOptions?.agencies, opdQuery.data?.items]);

  const excerptTotal = excerptsQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(excerptTotal / excerptLimit));

  return (
    <div className="space-y-4">
      {/* Mandatory AI Sentiment & Institutional Boundary Notice */}
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-md border border-[var(--primary-border)] bg-[var(--primary-subtle)] px-3.5 py-2.5 text-xs text-[var(--ink)]"
      >
        <Bot className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
        <div className="space-y-0.5">
          <div className="font-semibold">Transparansi Analisis Kepuasan &amp; AI ABSA</div>
          <p className="text-[var(--ink-secondary)]">{disclosureText}</p>
        </div>
      </div>

      {/* Filters */}
      <KasiGlobalFilterBar
        filters={filters}
        onChange={handleBaseFilterChange}
        onReset={resetAllFilters}
        categories={dashOptionsQuery.data?.filterOptions?.categories || []}
        agencies={agencyOptions}
        showStageFilter={false}
        showPriorityFilter={false}
        showGranularity={true}
      />

      <div className="flex flex-wrap items-center gap-2.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs">
        <span className="font-semibold text-[var(--ink-secondary)]">Filter ABSA Tambahan:</span>
        <select
          aria-label="Filter Aspek Sentimen"
          value={filters.aspect || ''}
          onChange={(e) => {
            setExcerptPage(0);
            setFilters((prev) => ({ ...prev, aspect: e.target.value as FeedbackAspectKey | '' }));
          }}
          className="h-7 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs text-[var(--ink)]"
        >
          {ASPECT_OPTIONS.map((opt) => (
            <option key={opt.value || 'all'} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter Polaritas Sentimen"
          value={filters.sentiment || ''}
          onChange={(e) => {
            setExcerptPage(0);
            setFilters((prev) => ({
              ...prev,
              sentiment: e.target.value as Exclude<FeedbackSentimentKey, 'not_mentioned'> | '',
            }));
          }}
          className="h-7 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs text-[var(--ink)]"
        >
          {SENTIMENT_OPTIONS.map((opt) => (
            <option key={opt.value || 'all'} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {ov && !ov.absaCoverage.absaEnabled && (
          <span className="ml-auto inline-flex items-center gap-1 rounded border border-[var(--warning-border)] bg-[var(--warning-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--warning)]">
            <Info className="h-3 w-3" /> Inferensi ABSA eksternal nonaktif (rating &amp; umpan balik tetap tercatat)
          </span>
        )}
      </div>

      {anyError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-md border border-[var(--danger-border)] bg-[var(--danger-subtle)] px-3.5 py-2.5 text-xs text-[var(--danger)]"
        >
          <span>Gagal memuat sebagian data analitik kepuasan masyarakat.</span>
          <button
            type="button"
            onClick={() => {
              void overviewQuery.refetch();
              void trendsQuery.refetch();
              void opdQuery.refetch();
              void aspectsQuery.refetch();
              void excerptsQuery.refetch();
            }}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded border border-[var(--danger-border)] bg-[var(--surface)] px-2.5 font-medium text-[var(--danger)] hover:bg-[var(--surface-hover)]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Muat Ulang
          </button>
        </div>
      )}

      {ov?.insufficientSample && (
        <div className="flex items-center gap-2 rounded-md border border-[var(--warning-border)] bg-[var(--warning-subtle)] px-3.5 py-2 text-xs text-[var(--warning)]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            <strong className="font-data">
              Sampel Terbatas (n = {ov.totalFeedback} &lt; {minSample}):
            </strong>{' '}
            Interpretasikan rata-rata kepuasan dan distribusi sentimen secara hati-hati hingga jumlah responden minimal tercapai.
          </span>
        </div>
      )}

      {/* Overview KPI Strip */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        <KasiKpiCard
          title="Total Responden Kepuasan"
          value={ov ? ov.totalFeedback : null}
          subtitle={
            ov
              ? `Respon ${formatKasiMetric(ov.responseRatePct, '%')} dari ${ov.totalResolvedComplaints} selesai`
              : undefined
          }
          tone="teal"
          icon={<MessageSquareText className="h-4 w-4" />}
        />
        <KasiKpiCard
          title="Kepuasan Pelayanan (Independen)"
          value={ov ? ov.serviceRating.mean : null}
          unit="/ 5"
          subtitle={
            ov?.serviceRating.median !== null && ov?.serviceRating.median !== undefined
              ? `Median ${ov.serviceRating.median.toFixed(1)}`
              : 'Belum ada responden'
          }
          sampleSize={ov?.serviceRating.count}
          tone="neutral"
          icon={<Star className="h-4 w-4" />}
        />
        <KasiKpiCard
          title="Kepuasan Kecepatan (Independen)"
          value={ov ? ov.speedRating.mean : null}
          unit="/ 5"
          subtitle={
            ov?.speedRating.median !== null && ov?.speedRating.median !== undefined
              ? `Median ${ov.speedRating.median.toFixed(1)}`
              : 'Belum ada responden'
          }
          sampleSize={ov?.speedRating.count}
          tone="neutral"
          icon={<Clock className="h-4 w-4" />}
        />
        <KasiKpiCard
          title="Kepatuhan SLA Kohort Selaras"
          value={ov ? ov.alignedSlaComparison.complianceRatePct : null}
          unit="%"
          subtitle={
            ov
              ? `${ov.alignedSlaComparison.compliantInstances}/${ov.alignedSlaComparison.evaluatedInstances} patuh (objektif)`
              : undefined
          }
          tone="emerald"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <KasiKpiCard
          title="Cakupan Analisis ABSA"
          value={ov ? ov.absaCoverage.coverageRatePct : null}
          unit="%"
          subtitle={
            ov
              ? `${ov.absaCoverage.analyzedCount}/${ov.absaCoverage.totalWithComment} komentar`
              : undefined
          }
          tone="neutral"
          icon={<BarChart2 className="h-4 w-4" />}
        />
      </div>

      {/* Independent 1-5 Rating Distributions */}
      <div className="grid gap-3.5 lg:grid-cols-2">
        <RatingDistributionBars
          title="Distribusi Kepuasan terhadap Pelayanan"
          subtitle="Kualitas & efektivitas penanganan (skala independen 1–5, tidak digabungkan otomatis)"
          count={ov?.serviceRating.count ?? 0}
          mean={ov?.serviceRating.mean ?? null}
          median={ov?.serviceRating.median ?? null}
          distribution={ov?.serviceRating.distribution ?? {}}
          barColor="var(--primary)"
        />
        <RatingDistributionBars
          title="Distribusi Kepuasan terhadap Kecepatan"
          subtitle="Persepsi ketepatan waktu warga (berbeda dengan kepatuhan SLA statutoris)"
          count={ov?.speedRating.count ?? 0}
          mean={ov?.speedRating.mean ?? null}
          median={ov?.speedRating.median ?? null}
          distribution={ov?.speedRating.distribution ?? {}}
          barColor="var(--warning)"
        />
      </div>

      <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3.5">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[13px] font-semibold text-[var(--ink)]">
              Tren Kepuasan Masyarakat (WIB / Asia/Jakarta)
            </h3>
            <p className="text-[11px] text-[var(--ink-secondary)]">
              Menampilkan rata-rata Pelayanan &amp; Kecepatan secara terpisah per periode{' '}
              {trendsQuery.data?.granularity || filters.granularity || 'daily'}.
            </p>
          </div>
          <span className="font-data text-[11px] text-[var(--ink-muted)]">
            Ambang kecukupan sampel: n &ge; {minSample}
          </span>
        </div>
        <SatisfactionTrendSvgChart series={trendsQuery.data?.series || []} />
      </section>

      {/* Aspect-Level ABSA Breakdown & Top Dissatisfaction Factors */}
      <div className="grid gap-3.5 lg:grid-cols-3">
        <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3.5 lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[13px] font-semibold text-[var(--ink)]">
                Distribusi Sentimen per Aspek (ABSA)
              </h3>
              <p className="text-[11px] text-[var(--ink-secondary)]">
                Persentase polaritas dihitung dari komentar yang menyebut aspek tersebut (mengeluarkan{' '}
                <code className="font-data">not_mentioned</code> dari penyebut).
              </p>
            </div>
            {aspectsQuery.data && (
              <span className="font-data rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                Taksonomi {aspectsQuery.data.taxonomyVersion} · {aspectsQuery.data.analyzedFeedbackCount} komentar
              </span>
            )}
          </div>

          <div className="space-y-2">
            {(aspectsQuery.data?.aspects || []).map((asp) => {
              const posW = asp.positivePct ?? 0;
              const neuW = asp.neutralPct ?? 0;
              const mixW = asp.mixedPct ?? 0;
              const negW = asp.negativePct ?? 0;
              return (
                <div
                  key={asp.aspect}
                  className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[var(--ink)]">{asp.aspectLabel}</span>
                      {asp.insufficientSample && (
                        <span className="font-data rounded border border-[var(--warning-border)] bg-[var(--warning-subtle)] px-1.5 py-0 text-[10.5px] font-medium text-[var(--warning)]">
                          Sampel &lt; {minSample}
                        </span>
                      )}
                    </div>
                    <span className="font-data text-[11px] text-[var(--ink-secondary)]">
                      Disebut: <strong className="text-[var(--ink)]">{asp.mentionedCount}</strong> (
                      {asp.mentionFrequencyPct !== null ? `${asp.mentionFrequencyPct}%` : '—'})
                    </span>
                  </div>

                  {asp.mentionedCount > 0 ? (
                    <>
                      <div className="mt-1.5 flex h-2 w-full overflow-hidden rounded-sm bg-[var(--surface-hover)]">
                        {posW > 0 && (
                          <div
                            style={{ width: `${posW}%`, backgroundColor: 'var(--success)' }}
                            title={`Positif: ${asp.positiveCount} (${posW}%)`}
                          />
                        )}
                        {neuW > 0 && (
                          <div
                            style={{ width: `${neuW}%`, backgroundColor: 'var(--ink-muted)' }}
                            title={`Netral: ${asp.neutralCount} (${neuW}%)`}
                          />
                        )}
                        {mixW > 0 && (
                          <div
                            style={{ width: `${mixW}%`, backgroundColor: 'var(--warning)' }}
                            title={`Campuran: ${asp.mixedCount} (${mixW}%)`}
                          />
                        )}
                        {negW > 0 && (
                          <div
                            style={{ width: `${negW}%`, backgroundColor: 'var(--danger)' }}
                            title={`Negatif: ${asp.negativeCount} (${negW}%)`}
                          />
                        )}
                      </div>
                      <div className="font-data mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[var(--ink-secondary)]">
                        <span className="text-[var(--success)]">
                          Positif: {asp.positiveCount} ({posW}%)
                        </span>
                        <span>
                          Netral: {asp.neutralCount} ({neuW}%)
                        </span>
                        <span className="text-[var(--warning)]">
                          Campuran: {asp.mixedCount} ({mixW}%)
                        </span>
                        <span className="font-semibold text-[var(--danger)]">
                          Negatif: {asp.negativeCount} ({negW}%)
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="mt-1 text-[11px] text-[var(--ink-muted)]">
                      Belum ada komentar yang secara eksplisit menyebut aspek ini.
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3.5">
          <h3 className="text-[13px] font-semibold text-[var(--ink)]">
            Faktor Keluhan Terbanyak (Negatif)
          </h3>
          <p className="mt-0.5 text-[11px] text-[var(--ink-secondary)]">
            Aspek yang paling sering mendapat sentimen negatif dari narasi warga.
          </p>

          <div className="mt-3 space-y-2">
            {(aspectsQuery.data?.topDissatisfactionFactors || []).length === 0 ? (
              <div className="rounded border border-dashed border-[var(--border)] p-4 text-center text-xs text-[var(--ink-muted)]">
                Belum ada temuan aspek negatif terklasifikasi pada periode ini.
              </div>
            ) : (
              aspectsQuery.data!.topDissatisfactionFactors.map((fac, idx) => (
                <div
                  key={fac.aspect}
                  className="flex items-center justify-between rounded border border-[var(--danger-border)] bg-[var(--danger-subtle)] px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-[var(--ink)]">
                      {idx + 1}. {fac.aspectLabel}
                    </div>
                    <div className="font-data text-[11px] text-[var(--ink-secondary)]">
                      {fac.negativeCount} negatif dari {fac.mentionedCount} kali disebut
                    </div>
                  </div>
                  <span className="font-data rounded border border-[var(--danger-border)] bg-[var(--surface)] px-2 py-0.5 font-semibold text-[var(--danger)]">
                    {fac.negativePct !== null ? `${fac.negativePct}%` : '—'}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Historical OPD Comparison Table */}
      <section className="overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)]">
        <div className="border-b border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5">
          <h3 className="text-[13px] font-semibold text-[var(--ink)]">
            Perbandingan Pengalaman Warga &amp; SLA per OPD (Atribusi Historis)
          </h3>
          <p className="text-[11px] text-[var(--ink-secondary)]">
            Menggunakan snapshot OPD saat pengaduan diselesaikan. Tidak membentuk skor peringkat gabungan ataupun penalti otomatis.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="h-9 border-b border-[var(--border)] bg-[var(--surface-subtle)] text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                <th className="px-3 py-2">Instansi / OPD</th>
                <th className="px-2.5 py-2 text-right">Selesai</th>
                <th className="px-2.5 py-2 text-right">Responden</th>
                <th className="px-2.5 py-2 text-right">Respon Rate</th>
                <th className="px-2.5 py-2 text-right">Rata² Pelayanan</th>
                <th className="px-2.5 py-2 text-right">Rata² Kecepatan</th>
                <th className="px-2.5 py-2 text-right">SLA Patuh (Kohort)</th>
                <th className="px-3 py-2">Aspek Negatif Dominan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {(opdQuery.data?.items || []).length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-[var(--ink-muted)]">
                    Belum ada data pengaduan selesai atau penilaian kepuasan pada filter aktif.
                  </td>
                </tr>
              ) : (
                opdQuery.data!.items.map((row) => (
                  <tr
                    key={`${row.responsibleOpdId || 'none'}-${row.responsibleOpdLabel}`}
                    className="h-10 transition-colors hover:bg-[var(--surface-hover)]"
                  >
                    <td className="px-3 py-2 font-medium text-[var(--ink)]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{row.responsibleOpdLabel}</span>
                        {row.insufficientSample && (
                          <span className="font-data rounded border border-[var(--warning-border)] bg-[var(--warning-subtle)] px-1.5 py-0 text-[10.5px] font-medium text-[var(--warning)]">
                            Sampel &lt; {minSample}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="font-data px-2.5 py-2 text-right">{row.resolvedComplaints}</td>
                    <td className="font-data px-2.5 py-2 text-right font-semibold">{row.feedbackCount}</td>
                    <td className="font-data px-2.5 py-2 text-right">
                      {formatKasiMetric(row.responseRatePct, '%')}
                    </td>
                    <td className="font-data px-2.5 py-2 text-right">
                      {row.avgServiceRating !== null ? row.avgServiceRating.toFixed(2) : '—'}
                    </td>
                    <td className="font-data px-2.5 py-2 text-right">
                      {row.avgSpeedRating !== null ? row.avgSpeedRating.toFixed(2) : '—'}
                    </td>
                    <td className="font-data px-2.5 py-2 text-right">
                      {formatKasiMetric(row.alignedSlaCompliancePct, '%')}
                    </td>
                    <td className="px-3 py-2 text-[var(--ink-secondary)]">
                      {row.topNegativeAspectLabel || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Supporting PII-Redacted Evidence Excerpts */}
      <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3.5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[13px] font-semibold text-[var(--ink)]">
              Kutipan Bukti Komentar Terselektif (PII-Redacted)
            </h3>
            <p className="text-[11px] text-[var(--ink-secondary)]">
              Menampilkan kutipan verbatim yang telah melalui penyaringan PII otomatis. Pengaduan rahasia/pengawasan dikecualikan.
            </p>
          </div>
          <span className="font-data inline-flex items-center gap-1 text-[11px] text-[var(--ink-secondary)]">
            <ShieldAlert className="h-3.5 w-3.5 text-[var(--primary)]" /> Total {excerptTotal} kutipan
          </span>
        </div>

        {(excerptsQuery.data?.items || []).length === 0 ? (
          <div className="rounded border border-dashed border-[var(--border)] p-5 text-center text-xs text-[var(--ink-muted)]">
            Tidak ada kutipan bukti sentimen non-rahasia untuk kombinasi filter saat ini.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border)] rounded border border-[var(--border)]">
            {excerptsQuery.data!.items.map((item) => {
              const badge = SENTIMENT_BADGE[item.sentiment] || SENTIMENT_BADGE.neutral;
              return (
                <article key={item.analysisId} className="bg-[var(--surface)] p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-1.5 py-0.5 font-semibold text-[var(--ink)]">
                        {item.aspectLabel}
                      </span>
                      <span className={`rounded border px-1.5 py-0.5 font-medium ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <span className="text-[var(--ink-secondary)]">· {item.responsibleOpdLabel}</span>
                      {item.categoryLabel && (
                        <span className="text-[var(--ink-muted)]">({item.categoryLabel})</span>
                      )}
                    </div>
                    <span className="font-data text-[11px] text-[var(--ink-muted)]">
                      Pelayanan {item.serviceRating}/5 · Kecepatan {item.speedRating}/5 ·{' '}
                      {new Date(item.createdAt).toLocaleDateString('id-ID')}
                    </span>
                  </div>
                  <blockquote className="mt-2 rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-[var(--ink)]">
                    &ldquo;{item.evidenceExcerpt}&rdquo;
                  </blockquote>
                </article>
              );
            })}
          </div>
        )}

        {excerptTotal > excerptLimit && (
          <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-2.5 text-xs">
            <span className="font-data text-[var(--ink-secondary)]">
              Halaman {excerptPage + 1} dari {totalPages}
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={excerptPage <= 0}
                onClick={() => setExcerptPage((p) => Math.max(0, p - 1))}
                className="h-7 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={excerptPage + 1 >= totalPages}
                onClick={() => setExcerptPage((p) => p + 1)}
                className="h-7 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
              >
                Berikutnya
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
