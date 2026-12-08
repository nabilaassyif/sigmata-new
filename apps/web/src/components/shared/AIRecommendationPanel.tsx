import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Bot, CheckCircle2, ChevronDown, Clock, Cpu, RefreshCw, XCircle } from 'lucide-react';
import { collapseVariants, MOTION_EASE } from '../../lib/motion';
import type { InferenceJobRecord, PredictionRecord } from '../../api/lifecycle';

export type InferenceDisplayState =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'stale'
  | 'unavailable';

interface AIRecommendationPanelProps {
  contextVersion: number;
  predictions: PredictionRecord[];
  jobs: InferenceJobRecord[];
  canReclassify: boolean;
  reclassifying: boolean;
  onTriggerReclassify: () => void;
}

export function deriveInferenceDisplayState(
  contextVersion: number,
  predictions: PredictionRecord[],
  jobs: InferenceJobRecord[]
): {
  state: InferenceDisplayState;
  currentPrediction?: PredictionRecord;
  latestPrediction?: PredictionRecord;
  latestJob?: InferenceJobRecord;
} {
  const latestJob = jobs[0];
  const currentPrediction = predictions.find(
    (p) => !p.isStale && p.contextVersion === contextVersion && p.executionStatus === 'succeeded'
  );
  const latestPrediction = predictions[0];

  if (latestJob?.status === 'queued') {
    return { state: 'pending', currentPrediction, latestPrediction, latestJob };
  }
  if (latestJob?.status === 'running' || latestJob?.status === 'retrying') {
    return { state: 'processing', currentPrediction, latestPrediction, latestJob };
  }
  if (currentPrediction) {
    return { state: 'completed', currentPrediction, latestPrediction, latestJob };
  }
  if (latestJob?.status === 'failed' || latestPrediction?.executionStatus === 'failed') {
    return { state: 'failed', currentPrediction, latestPrediction, latestJob };
  }
  if (predictions.some((p) => p.isStale) || latestJob?.status === 'stale') {
    return { state: 'stale', currentPrediction, latestPrediction, latestJob };
  }
  return { state: 'unavailable', currentPrediction, latestPrediction, latestJob };
}

const STATE_BADGE: Record<InferenceDisplayState, { label: string; cls: string }> = {
  pending: {
    label: 'Menunggu Antrean AI',
    cls: 'border-[var(--warning-border)] bg-[var(--warning-subtle)] text-[var(--warning)]',
  },
  processing: {
    label: 'Sedang Diproses AI',
    cls: 'border-[var(--info-border)] bg-[var(--info-subtle)] text-[var(--info)]',
  },
  completed: {
    label: 'Terkini',
    cls: 'border-[var(--success-border)] bg-[var(--success-subtle)] text-[var(--success)]',
  },
  failed: {
    label: 'Gagal Memprediksi',
    cls: 'border-[var(--danger-border)] bg-[var(--danger-subtle)] text-[var(--danger)]',
  },
  stale: {
    label: 'Usang (Stale)',
    cls: 'border-[var(--warning-border)] bg-[var(--warning-subtle)] text-[var(--warning)]',
  },
  unavailable: {
    label: 'Belum Tersedia',
    cls: 'border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]',
  },
};

export function AIRecommendationPanel({
  contextVersion,
  predictions,
  jobs,
  canReclassify,
  reclassifying,
  onTriggerReclassify,
}: AIRecommendationPanelProps) {
  const [showAlternatives, setShowAlternatives] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const { state, currentPrediction, latestPrediction, latestJob } = deriveInferenceDisplayState(
    contextVersion,
    predictions,
    jobs
  );
  const badge = STATE_BADGE[state];
  const displayPred = currentPrediction || latestPrediction;

  return (
    <section
      aria-label="Panel Rekomendasi AI"
      className="space-y-3 rounded-md border border-[var(--border)] bg-[var(--surface)] p-3.5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border)] pb-2.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--ink)]">
              <Bot className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
              Rekomendasi Klasifikasi Otomatis (Advisory Only)
            </h3>
            <span
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium ${badge.cls}`}
            >
              {state === 'completed' && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
              {state === 'failed' && <XCircle className="h-3 w-3" aria-hidden="true" />}
              {(state === 'stale' || state === 'pending') && (
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              )}
              {state === 'processing' && <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />}
              {badge.label}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
            Rekomendasi bersifat saran. Operator berwenang penuh menyetujui atau mengesampingkan (override) kategori dan OPD.
          </p>
        </div>

        {canReclassify && (
          <button
            type="button"
            disabled={reclassifying || state === 'processing' || state === 'pending'}
            onClick={onTriggerReclassify}
            className="inline-flex h-8 items-center gap-1.5 rounded bg-[var(--primary)] px-3 text-xs font-medium text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-55"
          >
            <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
            {reclassifying ? 'Menjadwalkan...' : 'Klasifikasi Ulang AI'}
          </button>
        )}
      </div>

      {/* State notices */}
      {(state === 'pending' || state === 'processing') && latestJob && (
        <div className="flex items-center gap-2 rounded border border-[var(--info-border)] bg-[var(--info-subtle)] px-3 py-2 text-xs text-[var(--info)]">
          <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Pemrosesan klasifikasi untuk Konteks v{latestJob.contextVersion} sedang berlangsung ({latestJob.status}).
          </span>
        </div>
      )}

      {state === 'stale' && (
        <div className="flex items-start gap-2 rounded border border-[var(--warning-border)] bg-[var(--warning-subtle)] px-3 py-2 text-xs text-[var(--warning)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Prediksi sebelumnya menjadi <strong>Usang (Stale)</strong> karena konteks efektif telah diperbarui ke v{contextVersion}. Jalankan Klasifikasi Ulang AI atau tetapkan secara manual.
          </span>
        </div>
      )}

      {state === 'failed' && (
        <div className="flex items-start gap-2 rounded border border-[var(--danger-border)] bg-[var(--danger-subtle)] px-3 py-2 text-xs text-[var(--danger)]">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <div className="font-semibold">Layanan klasifikasi otomatis gagal menghasilkan prediksi baru.</div>
            {latestJob?.lastError && <div className="mt-0.5 text-[11px]">{latestJob.lastError}</div>}
          </div>
        </div>
      )}

      {state === 'unavailable' && !displayPred && (
        <div className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs text-[var(--ink-secondary)]">
          Belum ada hasil prediksi AI untuk pengaduan ini. Gunakan <strong>Klasifikasi Ulang AI</strong> atau langsung lakukan penetapan kategori dan OPD manual.
        </div>
      )}

      {/* Prediction Details */}
      {displayPred && (
        <div
          className={`space-y-2.5 rounded-md border p-3 text-xs ${
            displayPred.isStale
              ? 'border-[var(--warning-border)] bg-[var(--warning-subtle)]'
              : 'border-[var(--primary-border)] bg-[var(--surface-subtle)]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[var(--ink)]">
              {displayPred.isStale ? 'Prediksi Sebelumnya (Usang)' : 'Rekomendasi Terkini'} · Konteks v
              {displayPred.contextVersion}
            </span>
            <span className="font-data text-[11px] text-[var(--ink-muted)]">
              {new Date(displayPred.createdAt).toLocaleString('id-ID')}
            </span>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-2.5">
              <div className="text-[11px] text-[var(--ink-muted)]">Saran Kategori</div>
              <div className="mt-0.5 font-semibold text-[var(--ink)]">
                {displayPred.predictedCategory || 'Tidak tersedia'}
              </div>
              {displayPred.categoryConfidence != null && (
                <div className="mt-1.5 space-y-1">
                  <div className="font-data flex items-center justify-between text-[11px] font-medium text-[var(--primary)]">
                    <span>Skor Relatif Kategori</span>
                    <span>{(displayPred.categoryConfidence * 100).toFixed(1)}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-sm bg-[var(--surface-hover)]">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(100, Math.max(2, displayPred.categoryConfidence * 100))}%` }}
                      transition={{ duration: 0.45, ease: MOTION_EASE.standard }}
                      className="h-full rounded-sm bg-[var(--primary)]"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-2.5">
              <div className="text-[11px] text-[var(--ink-muted)]">Saran OPD Tujuan</div>
              <div className="mt-0.5 font-semibold text-[var(--ink)]">
                {displayPred.predictedAgency || 'Tidak tersedia'}
              </div>
              {displayPred.agencyConfidence != null && (
                <div className="mt-1.5 space-y-1">
                  <div className="font-data flex items-center justify-between text-[11px] font-medium text-[var(--primary)]">
                    <span>Skor Relatif OPD</span>
                    <span>{(displayPred.agencyConfidence * 100).toFixed(1)}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-sm bg-[var(--surface-hover)]">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(100, Math.max(2, displayPred.agencyConfidence * 100))}%` }}
                      transition={{ duration: 0.45, delay: 0.06, ease: MOTION_EASE.standard }}
                      className="h-full rounded-sm bg-[var(--primary)]"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--ink-secondary)]">
            {displayPred.confidence != null && (
              <span className="font-data">
                <strong className="font-sans">Skor Gabungan Model:</strong>{' '}
                {(displayPred.confidence * 100).toFixed(1)}%
              </span>
            )}
            {displayPred.modelVersion && (
              <span className="font-data">
                <strong className="font-sans">Versi Model:</strong> {displayPred.modelVersion}
              </span>
            )}
          </div>
          <p className="text-[11px] text-[var(--ink-muted)]">
            Skor model bersifat relatif (bukan probabilitas terkalibrasi). Keputusan akhir tetap memerlukan verifikasi petugas.
          </p>

          {(displayPred.alternatives?.categories?.length || displayPred.alternatives?.agencies?.length) ? (
            <div className="border-t border-[var(--border)] pt-2">
              <button
                type="button"
                onClick={() => setShowAlternatives((prev) => !prev)}
                aria-expanded={showAlternatives}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink)]"
              >
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-150 ${showAlternatives ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
                Alternatif Kategori &amp; OPD ({(displayPred.alternatives?.categories?.length || 0) + (displayPred.alternatives?.agencies?.length || 0)})
              </button>
              <AnimatePresence initial={false}>
                {showAlternatives && (
                  <motion.div
                    variants={collapseVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    className="grid gap-2 overflow-hidden pt-2 sm:grid-cols-2"
                  >
                    {displayPred.alternatives?.categories && displayPred.alternatives.categories.length > 0 && (
                      <div>
                        <div className="text-[11px] font-semibold text-[var(--ink)]">Alternatif Kategori:</div>
                        <ul className="mt-1 space-y-0.5 text-[11px] text-[var(--ink-secondary)]">
                          {displayPred.alternatives.categories.slice(0, 3).map((alt) => (
                            <li key={alt.label} className="font-data">
                              · <span className="font-sans">{alt.label}</span> ({(alt.confidence * 100).toFixed(1)}%)
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {displayPred.alternatives?.agencies && displayPred.alternatives.agencies.length > 0 && (
                      <div>
                        <div className="text-[11px] font-semibold text-[var(--ink)]">Alternatif OPD:</div>
                        <ul className="mt-1 space-y-0.5 text-[11px] text-[var(--ink-secondary)]">
                          {displayPred.alternatives.agencies.slice(0, 3).map((alt) => (
                            <li key={alt.label} className="font-data">
                              · <span className="font-sans">{alt.label}</span> ({(alt.confidence * 100).toFixed(1)}%)
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ) : null}

          {displayPred.resolutionRiskLabel && (
            <div className="rounded border border-[var(--warning-border)] bg-[var(--warning-subtle)] px-3 py-2 text-[11px] text-[var(--warning)]">
              <strong>Estimasi Risiko Penyelesaian (&gt;7 Hari):</strong> {displayPred.resolutionRiskLabel}
              {displayPred.resolutionRiskGt7d != null &&
                ` (${(displayPred.resolutionRiskGt7d * 100).toFixed(1)}%)`}
              {' '}— <span className="text-[var(--ink-secondary)]">Hanya estimasi probabilitas analitik; terpisah dari kepatuhan tenggat SLA hukum daerah.</span>
            </div>
          )}
        </div>
      )}

      {/* Prediction History (progressive disclosure) */}
      {predictions.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowHistory((prev) => !prev)}
            aria-expanded={showHistory}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink)]"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-150 ${showHistory ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
            Riwayat Prediksi ({predictions.length})
          </button>
          <AnimatePresence initial={false}>
            {showHistory && (
              <motion.div
                variants={collapseVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="overflow-hidden"
              >
                <div className="mt-1.5 max-h-40 space-y-1.5 overflow-y-auto">
                  {predictions.map((p) => (
                    <div
                      key={p.predictionId}
                      className="flex items-center justify-between gap-2 rounded border border-[var(--border)] px-2.5 py-1.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-[var(--ink)]">
                          <span className="font-data">v{p.contextVersion}:</span> {p.predictedCategory || '-'} →{' '}
                          {p.predictedAgency || '-'}
                        </div>
                        <div className="font-data text-[11px] text-[var(--ink-muted)]">
                          {p.modelVersion} · {new Date(p.createdAt).toLocaleString('id-ID')}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 text-[11px] font-medium ${
                          p.isStale
                            ? 'border-[var(--warning-border)] bg-[var(--warning-subtle)] text-[var(--warning)]'
                            : 'border-[var(--success-border)] bg-[var(--success-subtle)] text-[var(--success)]'
                        }`}
                      >
                        {p.isStale ? 'Usang (Stale)' : 'Terkini'}
                      </span>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </section>
  );
}
