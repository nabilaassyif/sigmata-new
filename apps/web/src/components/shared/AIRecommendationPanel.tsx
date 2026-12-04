import { AlertTriangle, Bot, CheckCircle2, Clock, RefreshCw, Sparkles, XCircle } from 'lucide-react';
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
  pending: { label: 'Menunggu Antrean AI', cls: 'border-amber-300 bg-amber-50 text-amber-900' },
  processing: { label: 'Sedang Diproses AI', cls: 'border-sky-300 bg-sky-50 text-sky-900' },
  completed: { label: 'Terkini', cls: 'border-emerald-300 bg-emerald-50 text-emerald-800' },
  failed: { label: 'Gagal Memprediksi', cls: 'border-rose-300 bg-rose-50 text-rose-800' },
  stale: { label: 'Usang (Stale)', cls: 'border-amber-300 bg-amber-50 text-amber-900' },
  unavailable: { label: 'Belum Tersedia', cls: 'border-neutral-300 bg-neutral-100 text-neutral-700' },
};

export function AIRecommendationPanel({
  contextVersion,
  predictions,
  jobs,
  canReclassify,
  reclassifying,
  onTriggerReclassify,
}: AIRecommendationPanelProps) {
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
      className="space-y-4 rounded-xl border border-neutral-200 bg-white p-4 shadow-2xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-neutral-100 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-neutral-900">
              <Bot className="h-4 w-4 text-[#007a7a]" aria-hidden="true" />
              Rekomendasi Klasifikasi Otomatis (Advisory Only)
            </h3>
            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
              {state === 'completed' && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
              {state === 'failed' && <XCircle className="h-3 w-3" aria-hidden="true" />}
              {(state === 'stale' || state === 'pending') && <AlertTriangle className="h-3 w-3" aria-hidden="true" />}
              {state === 'processing' && <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />}
              {badge.label}
            </span>
          </div>
          <p className="mt-0.5 text-[11.5px] text-neutral-600">
            Rekomendasi bersifat saran. Operator berwenang penuh menyetujui atau mengesampingkan (override) kategori dan OPD.
          </p>
        </div>

        {canReclassify && (
          <button
            type="button"
            disabled={reclassifying || state === 'processing' || state === 'pending'}
            onClick={onTriggerReclassify}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#007a7a] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#006262] disabled:opacity-55"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {reclassifying ? 'Menjadwalkan...' : 'Klasifikasi Ulang AI'}
          </button>
        )}
      </div>

      {/* State notices */}
      {(state === 'pending' || state === 'processing') && latestJob && (
        <div className="flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
          <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Pemrosesan klasifikasi untuk Konteks v{latestJob.contextVersion} sedang berlangsung ({latestJob.status}).
          </span>
        </div>
      )}

      {state === 'stale' && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Prediksi sebelumnya menjadi <strong>Usang (Stale)</strong> karena konteks efektif telah diperbarui ke v{contextVersion}. Jalankan Klasifikasi Ulang AI atau tetapkan secara manual.
          </span>
        </div>
      )}

      {state === 'failed' && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <div className="font-semibold">Layanan klasifikasi otomatis gagal menghasilkan prediksi baru.</div>
            {latestJob?.lastError && <div className="mt-0.5 text-[11px]">{latestJob.lastError}</div>}
          </div>
        </div>
      )}

      {state === 'unavailable' && !displayPred && (
        <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-700">
          Belum ada hasil prediksi AI untuk pengaduan ini. Gunakan <strong>Klasifikasi Ulang AI</strong> atau langsung lakukan penetapan kategori dan OPD manual.
        </div>
      )}

      {/* Prediction Details (never fabricate missing metrics) */}
      {displayPred && (
        <div
          className={`space-y-2.5 rounded-xl border p-3.5 text-xs ${
            displayPred.isStale
              ? 'border-amber-200 bg-amber-50/40'
              : 'border-[#d1e5e5] bg-[#f4f8f8]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-neutral-900">
              {displayPred.isStale ? 'Prediksi Sebelumnya (Usang)' : 'Rekomendasi Terkini'} • Konteks v{displayPred.contextVersion}
            </span>
            <span className="text-[11px] text-neutral-600">
              {new Date(displayPred.createdAt).toLocaleString('id-ID')}
            </span>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-lg border border-neutral-200 bg-white p-2.5">
              <div className="text-[11px] text-neutral-500">Saran Kategori</div>
              <div className="mt-0.5 font-bold text-neutral-900">
                {displayPred.predictedCategory || 'Tidak tersedia'}
              </div>
              {displayPred.categoryConfidence != null && (
                <div className="mt-0.5 text-[11px] text-[#007a7a]">
                  Keyakinan Kategori: {(displayPred.categoryConfidence * 100).toFixed(1)}%
                </div>
              )}
            </div>

            <div className="rounded-lg border border-neutral-200 bg-white p-2.5">
              <div className="text-[11px] text-neutral-500">Saran OPD Tujuan</div>
              <div className="mt-0.5 font-bold text-neutral-900">
                {displayPred.predictedAgency || 'Tidak tersedia'}
              </div>
              {displayPred.agencyConfidence != null && (
                <div className="mt-0.5 text-[11px] text-[#007a7a]">
                  Keyakinan OPD: {(displayPred.agencyConfidence * 100).toFixed(1)}%
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-600">
            {displayPred.confidence != null && (
              <span>
                <strong>Keyakinan Gabungan:</strong> {(displayPred.confidence * 100).toFixed(1)}%
              </span>
            )}
            {displayPred.modelVersion && (
              <span>
                <strong>Versi Model:</strong> {displayPred.modelVersion}
              </span>
            )}
          </div>

          {/* Alternatives ONLY if returned by backend */}
          {(displayPred.alternatives?.categories?.length || displayPred.alternatives?.agencies?.length) ? (
            <div className="grid gap-2 border-t border-neutral-200/80 pt-2 sm:grid-cols-2">
              {displayPred.alternatives?.categories && displayPred.alternatives.categories.length > 0 && (
                <div>
                  <div className="text-[11px] font-semibold text-neutral-700">Alternatif Kategori:</div>
                  <ul className="mt-1 space-y-0.5 text-[11px] text-neutral-600">
                    {displayPred.alternatives.categories.slice(0, 3).map((alt) => (
                      <li key={alt.label}>
                        • {alt.label} ({(alt.confidence * 100).toFixed(1)}%)
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {displayPred.alternatives?.agencies && displayPred.alternatives.agencies.length > 0 && (
                <div>
                  <div className="text-[11px] font-semibold text-neutral-700">Alternatif OPD:</div>
                  <ul className="mt-1 space-y-0.5 text-[11px] text-neutral-600">
                    {displayPred.alternatives.agencies.slice(0, 3).map((alt) => (
                      <li key={alt.label}>
                        • {alt.label} ({(alt.confidence * 100).toFixed(1)}%)
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : null}

          {/* Resolution risk strictly separated from statutory SLA */}
          {displayPred.resolutionRiskLabel && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
              <strong>Estimasi Risiko Penyelesaian (&gt;7 Hari):</strong> {displayPred.resolutionRiskLabel}
              {displayPred.resolutionRiskGt7d != null &&
                ` (${(displayPred.resolutionRiskGt7d * 100).toFixed(1)}%)`}
              {' '}— <em>Hanya estimasi probabilitas analitik; terpisah dari kepatuhan tenggat SLA hukum daerah.</em>
            </div>
          )}
        </div>
      )}

      {/* Prediction History */}
      {predictions.length > 0 && (
        <div>
          <h4 className="text-xs font-bold text-neutral-700">Riwayat Prediksi ({predictions.length})</h4>
          <div className="mt-1.5 max-h-40 space-y-1.5 overflow-y-auto">
            {predictions.map((p) => (
              <div
                key={p.predictionId}
                className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 px-2.5 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-neutral-900">
                    v{p.contextVersion}: {p.predictedCategory || '-'} → {p.predictedAgency || '-'}
                  </div>
                  <div className="text-[11px] text-neutral-500">
                    {p.modelVersion} • {new Date(p.createdAt).toLocaleString('id-ID')}
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                    p.isStale ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900'
                  }`}
                >
                  {p.isStale ? 'Usang (Stale)' : 'Terkini'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
