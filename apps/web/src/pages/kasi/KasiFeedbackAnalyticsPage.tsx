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
  positive: { label: 'Positif', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  negative: { label: 'Negatif', cls: 'bg-rose-50 text-rose-800 border-rose-200' },
  mixed: { label: 'Campuran', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  neutral: { label: 'Netral', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
};

function RatingDistributionBars({
  title,
  subtitle,
  count,
  mean,
  median,
  distribution,
  accentClass,
}: {
  title: string;
  subtitle: string;
  count: number;
  mean: number | null;
  median: number | null;
  distribution: Record<string, number>;
  accentClass: string;
}) {
  const maxBucket = Math.max(
    1,
    ...[5, 4, 3, 2, 1].map((score) => Number(distribution[String(score)] || 0))
  );

  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-neutral-900">{title}</h3>
          <p className="text-[11px] text-neutral-500">{subtitle}</p>
        </div>
        <div className="flex items-center gap-3 text-right">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-neutral-400">
              Rata-rata
            </div>
            <div className="text-lg font-extrabold text-neutral-900">
              {mean !== null ? mean.toFixed(2) : '—'}
              {mean !== null && <span className="text-xs font-medium text-neutral-400"> / 5</span>}
            </div>
          </div>
          <div className="border-l border-neutral-200 pl-3">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-neutral-400">
              Median
            </div>
            <div className="text-lg font-extrabold text-neutral-900">
              {median !== null ? median.toFixed(1) : '—'}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 space-y-1.5">
        {[5, 4, 3, 2, 1].map((score) => {
          const n = Number(distribution[String(score)] || 0);
          const pct = count > 0 ? Math.round((n / count) * 1000) / 10 : null;
          const widthPct = count > 0 ? Math.max(n > 0 ? 4 : 0, Math.round((n / maxBucket) * 100)) : 0;
          return (
            <div key={score} className="flex items-center gap-2 text-xs">
              <span className="w-10 shrink-0 font-semibold text-neutral-700">{score} ★</span>
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-neutral-100">
                <div
                  className={`h-full rounded-full transition-all ${accentClass}`}
                  style={{ width: `${widthPct}%` }}
                />
              </div>
              <span className="w-20 shrink-0 text-right font-medium text-neutral-600">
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
      <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-neutral-200 text-xs text-neutral-500">
        Belum ada deret waktu penilaian kepuasan pada periode ini.
      </div>
    );
  }

  const width = 640;
  const height = 180;
  const padL = 34;
  const padR = 16;
  const padT = 14;
  const padB = 28;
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
      <div className="flex flex-wrap items-center gap-4 text-[11px] font-medium text-neutral-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#007a7a]" /> Pelayanan (1–5)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Kecepatan (1–5)
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-44 w-full overflow-visible">
        {[1, 2, 3, 4, 5].map((tick) => {
          const y = toY(tick);
          return (
            <g key={tick}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="#e5e7eb" strokeDasharray="3 3" />
              <text x={padL - 8} y={y + 3} textAnchor="end" fontSize="10" fill="#6b7280">
                {tick}
              </text>
            </g>
          );
        })}
        {svcPath && <path d={svcPath} fill="none" stroke="#007a7a" strokeWidth="2.2" />}
        {spdPath && <path d={spdPath} fill="none" stroke="#f59e0b" strokeWidth="2.2" strokeDasharray="5 3" />}
        {series.map((row, idx) => {
          const x = toX(idx);
          const showLabel =
            series.length <= 8 || idx === 0 || idx === series.length - 1 || idx % Math.ceil(series.length / 6) === 0;
          return (
            <g key={row.bucketKey}>
              {row.avgServiceRating !== null && (
                <circle cx={x} cy={toY(row.avgServiceRating)} r="3.2" fill="#007a7a">
                  <title>{`${row.bucketKey}: Pelayanan ${row.avgServiceRating} (n=${row.responseCount})`}</title>
                </circle>
              )}
              {row.avgSpeedRating !== null && (
                <circle cx={x} cy={toY(row.avgSpeedRating)} r="3" fill="#f59e0b">
                  <title>{`${row.bucketKey}: Kecepatan ${row.avgSpeedRating} (n=${row.responseCount})`}</title>
                </circle>
              )}
              {showLabel && (
                <text x={x} y={height - 6} textAnchor="middle" fontSize="9.5" fill="#6b7280">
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

  // Populate filter options (categories + agencies) from Kasi dashboard endpoint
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
        className="flex items-start gap-2.5 rounded-xl border border-teal-200 bg-teal-50/80 px-4 py-3 text-xs text-teal-950"
      >
        <Bot className="mt-0.5 h-4 w-4 shrink-0 text-[#007a7a]" />
        <div className="space-y-0.5">
          <div className="font-bold">Transparansi Analisis Kepuasan &amp; AI ABSA</div>
          <p>{disclosureText}</p>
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

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-xs shadow-xs">
        <span className="font-semibold text-neutral-600">Filter ABSA Tambahan:</span>
        <select
          aria-label="Filter Aspek Sentimen"
          value={filters.aspect || ''}
          onChange={(e) => {
            setExcerptPage(0);
            setFilters((prev) => ({ ...prev, aspect: e.target.value as FeedbackAspectKey | '' }));
          }}
          className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-xs text-neutral-800"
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
          className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-xs text-neutral-800"
        >
          {SENTIMENT_OPTIONS.map((opt) => (
            <option key={opt.value || 'all'} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {ov && !ov.absaCoverage.absaEnabled && (
          <span className="ml-auto inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
            <Info className="h-3 w-3" /> Inferensi ABSA eksternal nonaktif (rating &amp; umpan balik tetap tercatat)
          </span>
        )}
      </div>

      {anyError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800"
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
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1 font-semibold text-rose-800 hover:bg-rose-100"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Muat Ulang
          </button>
        </div>
      )}

      {ov?.insufficientSample && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          <span>
            <strong>Sampel Terbatas (n = {ov.totalFeedback} &lt; {minSample}):</strong> Interpretasikan
            rata-rata kepuasan dan distribusi sentimen secara hati-hati hingga jumlah responden minimal tercapai.
          </span>
        </div>
      )}

      {/* Overview KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <KasiKpiCard
          title="Total Responden Kepuasan"
          value={ov ? ov.totalFeedback : null}
          subtitle={
            ov
              ? `Tingkat respon ${formatKasiMetric(ov.responseRatePct, '%')} dari ${ov.totalResolvedComplaints} laporan selesai`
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
              ? `Median ${ov.serviceRating.median.toFixed(1)} • n=${ov.serviceRating.count}`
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
              ? `Median ${ov.speedRating.median.toFixed(1)} • n=${ov.speedRating.count}`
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
              ? `${ov.alignedSlaComparison.compliantInstances}/${ov.alignedSlaComparison.evaluatedInstances} instansi patuh (objektif)`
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
              ? `${ov.absaCoverage.analyzedCount} selesai dari ${ov.absaCoverage.totalWithComment} komentar (${ov.absaCoverage.pendingCount} antre, ${ov.absaCoverage.failedCount} gagal)`
              : undefined
          }
          tone="neutral"
          icon={<BarChart2 className="h-4 w-4" />}
        />
      </div>

      {/* Independent 1-5 Rating Distributions + Trend Chart */}
      <div className="grid gap-4 lg:grid-cols-2">
        <RatingDistributionBars
          title="Distribusi Kepuasan terhadap Pelayanan"
          subtitle="Kualitas & efektivitas penanganan (skala independen 1–5, tidak digabungkan otomatis)"
          count={ov?.serviceRating.count ?? 0}
          mean={ov?.serviceRating.mean ?? null}
          median={ov?.serviceRating.median ?? null}
          distribution={ov?.serviceRating.distribution ?? {}}
          accentClass="bg-[#007a7a]"
        />
        <RatingDistributionBars
          title="Distribusi Kepuasan terhadap Kecepatan"
          subtitle="Persepsi ketepatan waktu warga (berbeda dengan kepatuhan SLA statutoris)"
          count={ov?.speedRating.count ?? 0}
          mean={ov?.speedRating.mean ?? null}
          median={ov?.speedRating.median ?? null}
          distribution={ov?.speedRating.distribution ?? {}}
          accentClass="bg-amber-500"
        />
      </div>

      <section className="rounded-xl border border-neutral-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-neutral-900">
              Tren Kepuasan Masyarakat (WIB / Asia/Jakarta)
            </h3>
            <p className="text-[11px] text-neutral-500">
              Menampilkan rata-rata Pelayanan &amp; Kecepatan secara terpisah per periode{' '}
              {trendsQuery.data?.granularity || filters.granularity || 'daily'}.
            </p>
          </div>
          <span className="text-[11px] text-neutral-500">
            Ambang kecukupan sampel: n &ge; {minSample}
          </span>
        </div>
        <SatisfactionTrendSvgChart series={trendsQuery.data?.series || []} />
      </section>

      {/* Aspect-Level ABSA Breakdown & Top Dissatisfaction Factors */}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-xl border border-neutral-200 bg-white p-4 shadow-xs lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-neutral-900">
                Distribusi Sentimen per Aspek (ABSA)
              </h3>
              <p className="text-[11px] text-neutral-500">
                Persentase polaritas dihitung strictly dari komentar yang menyebut aspek tersebut
                (mengeluarkan <code>not_mentioned</code> dari penyebut).
              </p>
            </div>
            {aspectsQuery.data && (
              <span className="rounded-md bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600">
                Taksonomi {aspectsQuery.data.taxonomyVersion} • {aspectsQuery.data.analyzedFeedbackCount} komentar teranalisis
              </span>
            )}
          </div>

          <div className="space-y-3">
            {(aspectsQuery.data?.aspects || []).map((asp) => {
              const posW = asp.positivePct ?? 0;
              const neuW = asp.neutralPct ?? 0;
              const mixW = asp.mixedPct ?? 0;
              const negW = asp.negativePct ?? 0;
              return (
                <div key={asp.aspect} className="rounded-lg border border-neutral-100 bg-neutral-50/60 p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-neutral-800">{asp.aspectLabel}</span>
                      {asp.insufficientSample && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          Sampel &lt; {minSample}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-neutral-600">
                      Frekuensi disebut: <strong>{asp.mentionedCount}</strong> (
                      {asp.mentionFrequencyPct !== null ? `${asp.mentionFrequencyPct}%` : '—'})
                    </span>
                  </div>

                  {asp.mentionedCount > 0 ? (
                    <>
                      <div className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-neutral-200">
                        {posW > 0 && (
                          <div
                            className="bg-emerald-500"
                            style={{ width: `${posW}%` }}
                            title={`Positif: ${asp.positiveCount} (${posW}%)`}
                          />
                        )}
                        {neuW > 0 && (
                          <div
                            className="bg-slate-400"
                            style={{ width: `${neuW}%` }}
                            title={`Netral: ${asp.neutralCount} (${neuW}%)`}
                          />
                        )}
                        {mixW > 0 && (
                          <div
                            className="bg-amber-400"
                            style={{ width: `${mixW}%` }}
                            title={`Campuran: ${asp.mixedCount} (${mixW}%)`}
                          />
                        )}
                        {negW > 0 && (
                          <div
                            className="bg-rose-500"
                            style={{ width: `${negW}%` }}
                            title={`Negatif: ${asp.negativeCount} (${negW}%)`}
                          />
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-neutral-600">
                        <span className="text-emerald-700">Positif: {asp.positiveCount} ({posW}%)</span>
                        <span className="text-slate-600">Netral: {asp.neutralCount} ({neuW}%)</span>
                        <span className="text-amber-700">Campuran: {asp.mixedCount} ({mixW}%)</span>
                        <span className="font-semibold text-rose-700">Negatif: {asp.negativeCount} ({negW}%)</span>
                      </div>
                    </>
                  ) : (
                    <div className="mt-1.5 text-[11px] italic text-neutral-400">
                      Belum ada komentar yang secara eksplisit menyebut aspek ini.
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl border border-neutral-200 bg-white p-4 shadow-xs">
          <h3 className="text-sm font-bold text-neutral-900">
            Faktor Keluhan Terbanyak (Negatif)
          </h3>
          <p className="mt-0.5 text-[11px] text-neutral-500">
            Aspek yang paling sering mendapat sentimen negatif dari narasi warga.
          </p>

          <div className="mt-3 space-y-2">
            {(aspectsQuery.data?.topDissatisfactionFactors || []).length === 0 ? (
              <div className="rounded-lg border border-dashed border-neutral-200 p-4 text-center text-xs text-neutral-500">
                Belum ada temuan aspek negatif terklasifikasi pada periode ini.
              </div>
            ) : (
              aspectsQuery.data!.topDissatisfactionFactors.map((fac, idx) => (
                <div
                  key={fac.aspect}
                  className="flex items-center justify-between rounded-lg border border-rose-100 bg-rose-50/50 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-neutral-900">
                      {idx + 1}. {fac.aspectLabel}
                    </div>
                    <div className="text-[11px] text-neutral-500">
                      {fac.negativeCount} negatif dari {fac.mentionedCount} kali disebut
                    </div>
                  </div>
                  <span className="rounded-md bg-rose-100 px-2 py-0.5 font-bold text-rose-800">
                    {fac.negativePct !== null ? `${fac.negativePct}%` : '—'}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Historical OPD Comparison Table */}
      <section className="rounded-xl border border-neutral-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-neutral-900">
              Perbandingan Pengalaman Warga &amp; SLA per OPD (Atribusi Historis)
            </h3>
            <p className="text-[11px] text-neutral-500">
              Menggunakan snapshot OPD saat pengaduan diselesaikan. Tidak membentuk skor peringkat gabungan ataupun penalti otomatis.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-200 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                <th className="py-2 pr-3">Instansi / OPD</th>
                <th className="px-2 py-2 text-right">Selesai</th>
                <th className="px-2 py-2 text-right">Responden</th>
                <th className="px-2 py-2 text-right">Respon Rate</th>
                <th className="px-2 py-2 text-right">Rata² Pelayanan</th>
                <th className="px-2 py-2 text-right">Rata² Kecepatan</th>
                <th className="px-2 py-2 text-right">SLA Patuh (Kohort)</th>
                <th className="pl-2 py-2">Aspek Negatif Dominan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {(opdQuery.data?.items || []).length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-neutral-500">
                    Belum ada data pengaduan selesai atau penilaian kepuasan pada filter aktif.
                  </td>
                </tr>
              ) : (
                opdQuery.data!.items.map((row) => (
                  <tr key={`${row.responsibleOpdId || 'none'}-${row.responsibleOpdLabel}`} className="hover:bg-neutral-50/70">
                    <td className="py-2.5 pr-3 font-semibold text-neutral-900">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{row.responsibleOpdLabel}</span>
                        {row.insufficientSample && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            Sampel &lt; {minSample}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-right">{row.resolvedComplaints}</td>
                    <td className="px-2 py-2.5 text-right font-semibold">{row.feedbackCount}</td>
                    <td className="px-2 py-2.5 text-right">{formatKasiMetric(row.responseRatePct, '%')}</td>
                    <td className="px-2 py-2.5 text-right">
                      {row.avgServiceRating !== null ? row.avgServiceRating.toFixed(2) : '—'}
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      {row.avgSpeedRating !== null ? row.avgSpeedRating.toFixed(2) : '—'}
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      {formatKasiMetric(row.alignedSlaCompliancePct, '%')}
                    </td>
                    <td className="pl-2 py-2.5 text-neutral-700">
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
      <section className="rounded-xl border border-neutral-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-neutral-900">
              Kutipan Bukti Komentar Terselektif (PII-Redacted)
            </h3>
            <p className="text-[11px] text-neutral-500">
              Menampilkan kutipan verbatim yang telah melalui penyaringan PII otomatis. Pengaduan rahasia/pengawasan dikecualikan.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-neutral-500">
            <ShieldAlert className="h-3.5 w-3.5 text-[#007a7a]" /> Total {excerptTotal} kutipan
          </span>
        </div>

        {(excerptsQuery.data?.items || []).length === 0 ? (
          <div className="rounded-lg border border-dashed border-neutral-200 p-6 text-center text-xs text-neutral-500">
            Tidak ada kutipan bukti sentimen non-rahasia untuk kombinasi filter saat ini.
          </div>
        ) : (
          <div className="space-y-2.5">
            {excerptsQuery.data!.items.map((item) => {
              const badge = SENTIMENT_BADGE[item.sentiment] || SENTIMENT_BADGE.neutral;
              return (
                <article
                  key={item.analysisId}
                  className="rounded-lg border border-neutral-200/80 bg-neutral-50/50 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-white px-2 py-0.5 font-bold text-neutral-800 ring-1 ring-neutral-200">
                        {item.aspectLabel}
                      </span>
                      <span className={`rounded-md border px-2 py-0.5 font-semibold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <span className="text-neutral-500">• {item.responsibleOpdLabel}</span>
                      {item.categoryLabel && (
                        <span className="text-neutral-400">({item.categoryLabel})</span>
                      )}
                    </div>
                    <span className="text-[11px] text-neutral-400">
                      Pelayanan {item.serviceRating}/5 • Kecepatan {item.speedRating}/5 •{' '}
                      {new Date(item.createdAt).toLocaleDateString('id-ID')}
                    </span>
                  </div>
                  <blockquote className="mt-2 border-l-2 border-[#007a7a] pl-2.5 text-neutral-800 italic">
                    &ldquo;{item.evidenceExcerpt}&rdquo;
                  </blockquote>
                </article>
              );
            })}
          </div>
        )}

        {excerptTotal > excerptLimit && (
          <div className="mt-3 flex items-center justify-between border-t border-neutral-100 pt-3 text-xs">
            <span className="text-neutral-500">
              Halaman {excerptPage + 1} dari {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={excerptPage <= 0}
                onClick={() => setExcerptPage((p) => Math.max(0, p - 1))}
                className="rounded-lg border border-neutral-200 px-3 py-1 font-medium text-neutral-700 disabled:opacity-40"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={excerptPage + 1 >= totalPages}
                onClick={() => setExcerptPage((p) => p + 1)}
                className="rounded-lg border border-neutral-200 px-3 py-1 font-medium text-neutral-700 disabled:opacity-40"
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
