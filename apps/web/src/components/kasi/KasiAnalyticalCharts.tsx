import { useState } from 'react';
import { motion } from 'motion/react';
import { MOTION_DURATION, MOTION_EASE } from '../../lib/motion';

interface BarItem {
  label: string;
  value: number;
  secondaryValue?: number;
  hint?: string;
}

export function KasiHorizontalBarChart({
  items,
  emptyLabel = 'Belum ada data pada periode terpilih.',
  barColorClass = 'bg-[var(--primary)]',
  secondaryColorClass = 'bg-rose-500',
  secondaryLabel,
  onSelectLabel,
}: {
  items: BarItem[];
  emptyLabel?: string;
  barColorClass?: string;
  secondaryColorClass?: string;
  secondaryLabel?: string;
  onSelectLabel?: (label: string) => void;
}) {
  if (!items || items.length === 0) {
    return <div className="py-6 text-center text-xs text-neutral-500">{emptyLabel}</div>;
  }
  const maxVal = Math.max(1, ...items.map((it) => it.value));

  return (
    <div className="space-y-2.5">
      {items.map((item) => {
        const pct = Math.max(4, Math.round((item.value / maxVal) * 100));
        const secPct =
          item.secondaryValue && item.value > 0
            ? Math.min(100, Math.round((item.secondaryValue / maxVal) * 100))
            : 0;
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              {onSelectLabel ? (
                <button
                  type="button"
                  onClick={() => onSelectLabel(item.label)}
                  className="truncate font-medium text-neutral-800 hover:text-[var(--primary)] hover:underline"
                >
                  {item.label}
                </button>
              ) : (
                <span className="truncate font-medium text-neutral-800">{item.label}</span>
              )}
              <span className="shrink-0 font-semibold text-neutral-900">
                {item.value.toLocaleString('id-ID')}
                {item.secondaryValue !== undefined && secondaryLabel
                  ? ` (${item.secondaryValue} ${secondaryLabel})`
                  : ''}
              </span>
            </div>
            <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-neutral-100">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${pct}%` }}
                transition={{ duration: 0.45, ease: MOTION_EASE.standard }}
                className={`h-full rounded-full ${barColorClass}`}
              />
              {secPct > 0 && (
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${secPct}%` }}
                  transition={{ duration: 0.45, delay: 0.06, ease: MOTION_EASE.standard }}
                  className={`absolute top-0 left-0 h-full rounded-full ${secondaryColorClass}`}
                />
              )}
            </div>
            {item.hint && <div className="text-[11px] text-neutral-500">{item.hint}</div>}
          </div>
        );
      })}
    </div>
  );
}

interface SeriesPoint {
  bucketStart: string;
  inflow: number;
  resolved: number;
  rejected: number;
}

export function KasiVolumeTrendChart({ series }: { series: SeriesPoint[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!series || series.length === 0) {
    return (
      <div className="py-10 text-center text-xs text-neutral-500">
        Belum ada titik deret waktu pada periode filter terpilih.
      </div>
    );
  }

  const width = 680;
  const height = 220;
  const padL = 36;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxY = Math.max(
    1,
    ...series.map((s) => Math.max(s.inflow, s.resolved + s.rejected))
  );

  const stepX = series.length > 1 ? plotW / (series.length - 1) : plotW / 2;
  const toPoint = (idx: number, val: number) => {
    const x = series.length === 1 ? padL + plotW / 2 : padL + idx * stepX;
    const y = padT + plotH - (val / maxY) * plotH;
    return { x, y };
  };

  const inflowPath = series
    .map((s, idx) => {
      const { x, y } = toPoint(idx, s.inflow);
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  const resolvedPath = series
    .map((s, idx) => {
      const { x, y } = toPoint(idx, s.resolved);
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  const rejectedPath = series
    .map((s, idx) => {
      const { x, y } = toPoint(idx, s.rejected);
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  const labelStep = Math.max(1, Math.ceil(series.length / 7));

  const hoveredPoint = hoverIdx !== null ? series[hoverIdx] : null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--primary)]" /> Pengaduan Masuk
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Diselesaikan
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-600" /> Ditolak
          </span>
        </div>
        {hoveredPoint && (
          <div className="font-data rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] text-[var(--ink)]">
            {hoveredPoint.bucketStart}: <strong>{hoveredPoint.inflow}</strong> masuk ·{' '}
            <strong className="text-[var(--success)]">{hoveredPoint.resolved}</strong> selesai ·{' '}
            <strong className="text-[var(--danger)]">{hoveredPoint.rejected}</strong> ditolak
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Grafik tren pengaduan masuk dan diselesaikan"
          className="h-56 w-full min-w-[480px]"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const y = padT + plotH * (1 - frac);
            const val = Math.round(maxY * frac);
            return (
              <g key={frac}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="var(--chart-grid)"
                  strokeDasharray="3 3"
                />
                <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="10" fill="var(--chart-axis)">
                  {val}
                </text>
              </g>
            );
          })}

          {hoverIdx !== null && series[hoverIdx] && (
            <line
              x1={toPoint(hoverIdx, 0).x}
              y1={padT}
              x2={toPoint(hoverIdx, 0).x}
              y2={padT + plotH}
              stroke="var(--border-strong)"
              strokeDasharray="2 2"
              strokeWidth="1"
            />
          )}

          {series.length > 1 && (
            <>
              <motion.path
                d={inflowPath}
                fill="none"
                stroke="var(--chart-1)"
                strokeWidth="2.5"
                initial={{ pathLength: 0, opacity: 0.4 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: MOTION_DURATION.chart, ease: MOTION_EASE.standard }}
              />
              <motion.path
                d={resolvedPath}
                fill="none"
                stroke="var(--chart-success)"
                strokeWidth="2.2"
                initial={{ pathLength: 0, opacity: 0.4 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: MOTION_DURATION.chart, delay: 0.08, ease: MOTION_EASE.standard }}
              />
              <motion.path
                d={rejectedPath}
                fill="none"
                stroke="var(--chart-danger)"
                strokeWidth="1.8"
                strokeDasharray="4 2"
                initial={{ pathLength: 0, opacity: 0.4 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: MOTION_DURATION.chart, delay: 0.14, ease: MOTION_EASE.standard }}
              />
            </>
          )}

          {series.map((s, idx) => {
            const ptIn = toPoint(idx, s.inflow);
            const ptRes = toPoint(idx, s.resolved);
            const ptRej = toPoint(idx, s.rejected);
            const active = hoverIdx === idx;
            return (
              <g
                key={s.bucketStart}
                onMouseEnter={() => setHoverIdx(idx)}
                className="cursor-pointer"
              >
                <rect
                  x={ptIn.x - Math.max(8, stepX / 2)}
                  y={padT}
                  width={Math.max(16, stepX)}
                  height={plotH}
                  fill="transparent"
                />
                <circle cx={ptIn.x} cy={ptIn.y} r={active ? 5 : 3.5} fill="var(--chart-1)">
                  <title>{`${s.bucketStart}: Masuk ${s.inflow}, Selesai ${s.resolved}, Ditolak ${s.rejected}`}</title>
                </circle>
                <circle cx={ptRes.x} cy={ptRes.y} r={active ? 4.5 : 3} fill="var(--chart-success)">
                  <title>{`${s.bucketStart}: Selesai ${s.resolved}`}</title>
                </circle>
                <circle cx={ptRej.x} cy={ptRej.y} r={active ? 4 : 2.5} fill="var(--chart-danger)">
                  <title>{`${s.bucketStart}: Ditolak ${s.rejected}`}</title>
                </circle>
                {idx % labelStep === 0 && (
                  <text
                    x={ptIn.x}
                    y={height - 10}
                    textAnchor="middle"
                    fontSize="10"
                    fill="var(--chart-axis)"
                  >
                    {s.bucketStart.slice(5)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
