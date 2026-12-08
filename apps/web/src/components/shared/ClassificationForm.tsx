import { useMemo, useState, type FormEvent } from 'react';
import { Check, Search, UserCheck } from 'lucide-react';
import type {
  ClassificationDecisionRecord,
  PredictionRecord,
  RoutingCatalog,
} from '../../api/lifecycle';

interface ClassificationFormProps {
  catalog: RoutingCatalog;
  currentCategory?: string | null;
  currentAgency?: string | null;
  currentPrediction?: PredictionRecord;
  history: ClassificationDecisionRecord[];
  canEdit: boolean;
  submitting: boolean;
  onSubmitDecision: (payload: {
    decisionType: 'confirm_ai' | 'override_ai' | 'manual_classification';
    category: string;
    agency?: string;
    predictionId?: string | null;
    overrideReason?: string;
  }) => Promise<void>;
}

function SearchableCatalogSelect({
  label,
  required,
  value,
  options,
  placeholder,
  disabled,
  onChange,
}: {
  label: string;
  required?: boolean;
  value: string;
  options: string[];
  placeholder: string;
  disabled?: boolean;
  onChange: (val: string) => void;
}) {
  const [filterText, setFilterText] = useState('');

  const filteredOptions = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.toLowerCase().includes(q));
  }, [options, filterText]);

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-semibold text-neutral-700">
        {label} {required && '*'}
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-neutral-400" aria-hidden="true" />
        <input
          type="text"
          disabled={disabled}
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder={`Filter daftar ${label.toLowerCase()}...`}
          className="w-full rounded-t-lg border border-b-0 border-neutral-300 bg-neutral-50 py-1.5 pl-8 pr-2.5 text-[11px] focus:border-[var(--primary)] focus:bg-white focus:outline-none disabled:opacity-60"
        />
      </div>
      <select
        value={value}
        required={required}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-b-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs focus:border-[var(--primary)] focus:outline-none disabled:opacity-60"
      >
        <option value="">{placeholder}</option>
        {filteredOptions.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    </div>
  );
}

export function ClassificationForm({
  catalog,
  currentCategory,
  currentAgency,
  currentPrediction,
  history,
  canEdit,
  submitting,
  onSubmitDecision,
}: ClassificationFormProps) {
  const [category, setCategory] = useState(
    () => currentCategory || currentPrediction?.predictedCategory || catalog.categories[0] || ''
  );
  const [agency, setAgency] = useState(
    () => currentAgency || currentPrediction?.predictedAgency || catalog.agencies[0] || ''
  );
  const [decisionType, setDecisionType] = useState<'confirm_ai' | 'override_ai' | 'manual_classification'>(
    () => (currentPrediction ? 'confirm_ai' : 'manual_classification')
  );
  const [overrideReason, setOverrideReason] = useState('');

  const effectiveCat = category || currentCategory || currentPrediction?.predictedCategory || '';
  const effectiveAg = agency || currentAgency || currentPrediction?.predictedAgency || '';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!effectiveCat || !canEdit || submitting) return;
    await onSubmitDecision({
      decisionType,
      category: effectiveCat,
      agency: effectiveAg || undefined,
      predictionId: currentPrediction?.predictionId || null,
      overrideReason: decisionType === 'override_ai' ? overrideReason.trim() : undefined,
    });
  };

  return (
    <section
      aria-label="Penetapan Klasifikasi Resmi"
      className="space-y-4 rounded-md border border-neutral-200 bg-white p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-3">
        <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-neutral-900">
          <UserCheck className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
          Penetapan Klasifikasi Resmi (Wewenang Operator)
        </h3>
        {currentCategory && (
          <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
            Aktif: {currentCategory}
          </span>
        )}
      </div>

      {canEdit ? (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-3">
            {(['confirm_ai', 'override_ai', 'manual_classification'] as const).map((mode) => (
              <label
                key={mode}
                className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
                  decisionType === mode
                    ? 'border-[var(--primary)] bg-[var(--primary-subtle)] text-[var(--primary)]'
                    : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50'
                }`}
              >
                <input
                  type="radio"
                  name="classificationDecisionType"
                  value={mode}
                  checked={decisionType === mode}
                  onChange={() => {
                    setDecisionType(mode);
                    if (mode === 'confirm_ai' && currentPrediction?.predictedCategory) {
                      setCategory(currentPrediction.predictedCategory);
                      if (currentPrediction.predictedAgency) setAgency(currentPrediction.predictedAgency);
                    }
                  }}
                />
                <span>
                  {mode === 'confirm_ai'
                    ? 'Konfirmasi AI'
                    : mode === 'override_ai'
                      ? 'Override AI'
                      : 'Klasifikasi Manual'}
                </span>
              </label>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <SearchableCatalogSelect
              label="Kategori Resmi"
              required
              value={effectiveCat}
              options={catalog.categories}
              placeholder="-- Pilih kategori resmi --"
              onChange={(val) => {
                setCategory(val);
                if (
                  currentPrediction?.predictedCategory &&
                  val !== currentPrediction.predictedCategory &&
                  decisionType === 'confirm_ai'
                ) {
                  setDecisionType('override_ai');
                }
              }}
            />

            <SearchableCatalogSelect
              label="Rencana OPD Tujuan"
              value={effectiveAg}
              options={catalog.agencies}
              placeholder="-- Pilih OPD (opsional saat klasifikasi) --"
              onChange={(val) => {
                setAgency(val);
                if (
                  currentPrediction?.predictedAgency &&
                  val &&
                  val !== currentPrediction.predictedAgency &&
                  decisionType === 'confirm_ai'
                ) {
                  setDecisionType('override_ai');
                }
              }}
            />
          </div>

          {decisionType === 'override_ai' && (
            <div>
              <label className="block text-xs font-semibold text-neutral-700">
                Alasan Mengesampingkan Rekomendasi AI (Override) *
              </label>
              <textarea
                rows={2}
                required
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="Jelaskan dasar penyesuaian kategori atau OPD dibanding rekomendasi otomatis..."
                className="mt-1 w-full rounded-lg border border-neutral-300 p-2 text-xs focus:border-[var(--primary)] focus:outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !effectiveCat}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-55"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            {submitting ? 'Menyimpan...' : 'Simpan Keputusan Klasifikasi'}
          </button>
        </form>
      ) : (
        <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-700">
          Klasifikasi tidak dapat diubah pada tahap laporan saat ini.
        </div>
      )}

      {history.length > 0 && (
        <div>
          <h4 className="text-xs font-bold text-neutral-700">
            Riwayat Keputusan Klasifikasi ({history.length})
          </h4>
          <div className="mt-1.5 max-h-40 space-y-1.5 overflow-y-auto">
            {history.map((h) => (
              <div key={h.decisionId} className="rounded-lg border border-neutral-200 p-2 text-xs">
                <div className="flex items-center justify-between gap-2 font-semibold text-neutral-900">
                  <span>
                    {h.officialCategory}
                    {h.officialAgencyLabel ? ` → ${h.officialAgencyLabel}` : ''}
                  </span>
                  <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10.5px] text-neutral-700">
                    {h.decisionType} • v{h.contextVersion}
                  </span>
                </div>
                {h.overrideReason && (
                  <p className="mt-1 text-[11px] text-amber-900">Alasan: {h.overrideReason}</p>
                )}
                <div className="mt-0.5 text-[10.5px] text-neutral-500">
                  Oleh: {h.decidedByRole} • {new Date(h.decidedAt).toLocaleString('id-ID')}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
