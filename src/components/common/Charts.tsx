import React from 'react';

/**
 * Lightweight inline-SVG charts (no chart library). Every series is
 * derived from real records by the caller; when a series has no data the
 * components render an honest empty state instead of fabricated shapes.
 */

export const ChartEmptyState: React.FC<{ label: string }> = ({ label }) => (
  <div className="flex h-full min-h-[72px] items-center justify-center rounded-xl border border-dashed border-stone-300/70 dark:border-emerald-900/60 bg-stone-50/60 dark:bg-white/[0.02] px-3 py-4 text-center">
    <p className="text-[11px] font-semibold text-stone-400 dark:text-stone-500">{label}</p>
  </div>
);

/**
 * Tiny sparkline for KPI cards: an actual polyline + area shaped by the
 * series values (min–max scaled so real variation is visible). Renders
 * nothing for fewer than 2 points or an all-zero series — never flat
 * placeholder dots.
 */
const SparklineInner: React.FC<{ values: number[]; stroke?: string; fill?: string; width?: number; height?: number }> = ({
  values,
  stroke = 'var(--chart-line-2)',
  fill = 'rgba(16,185,129,0.16)',
  width = 96,
  height = 28,
}) => {
  const clean = values.map((v) => (Number.isFinite(v) ? v : 0));
  if (clean.length < 2) return null;
  const max = Math.max(...clean);
  if (max <= 0) return null;
  const min = Math.min(...clean);
  const range = max - min;
  const pad = 3;
  const coords = clean.map((v, i) => {
    const x = pad + (i / (clean.length - 1)) * (width - pad * 2);
    // Flat-but-nonzero series sit mid-height; varying series use the
    // full height so the shape reads as data, not dots.
    const y = range === 0 ? height / 2 : height - pad - ((v - min) / range) * (height - pad * 2);
    return { x, y };
  });
  const pts = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`);
  const area = `${pad},${height - pad} ${pts.join(' ')} ${width - pad},${height - pad}`;
  const last = coords[coords.length - 1];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="shrink-0">
      <polygon points={area} fill={fill} />
      <polyline points={pts.join(' ')} fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last.x} cy={last.y} r="2.4" fill={stroke} />
    </svg>
  );
};

/**
 * Bar sparkline: one vertical bar per value, heights scaled to the
 * series max. Reads unambiguously as data at KPI-card size (the
 * polyline read as flat dots when most days were zero). Hidden when
 * the series has fewer than 2 points or no positive value.
 */
const BarSparklineInner: React.FC<{ values: number[]; barClass?: string; height?: number; signed?: boolean; locked?: boolean }> = ({
  values,
  barClass = 'bg-emerald-500',
  height = 28,
  signed = false,
  locked = false,
}) => {
  const clean = values.map((v) => (Number.isFinite(v) ? (signed ? v : Math.max(0, v)) : 0));
  const max = Math.max(...clean.map((v) => Math.abs(v)), 0);
  // Round-14: an all-zero / too-short series (locked figures, fresh
  // tenant) renders shaped skeleton bars instead of nothing — a blank
  // card body reads as broken; skeleton bars read as "data hidden".
  // Round-16: `locked` forces the skeleton shape even when real data
  // exists (figures are PIN-hidden, so the bars must not leak the
  // shape either) — and callers must always render the row.
  if (locked || clean.length < 2 || max <= 0) {
    const skeleton = [0.45, 0.7, 0.35, 0.85, 0.55, 0.95, 0.6];
    return (
      <div className="flex items-end gap-[3px] max-w-full overflow-hidden" style={{ height }} aria-hidden="true" data-sparkline-skeleton="true">
        {skeleton.map((r, i) => (
          <div key={i} className="w-[5px] rounded-sm bg-stone-300/70 dark:bg-white/15" style={{ height: Math.max(4, Math.round(r * height)) }} />
        ))}
      </div>
    );
  }
  return (
    <div className="flex items-end gap-[3px] max-w-full overflow-hidden" style={{ height }} aria-hidden="true">
      {clean.map((v, i) => (
        <div
          key={i}
          className={`w-[5px] rounded-sm ${v > 0 ? barClass : v < 0 ? 'bg-rose-500' : 'bg-stone-300/60 dark:bg-white/10'}`}
          style={{ height: v !== 0 ? Math.max(4, Math.round((Math.abs(v) / max) * height)) : 2 }}
        />
      ))}
    </div>
  );
};

export interface TrendPoint {
  label: string;
  value: number | null; // null = no data that day (gap, never fabricated)
}

/**
 * Accessible summary for a trend chart (Round-16). The SVG aria-label
 * must describe the DATA when marks exist — previously it always
 * carried the empty-state label, so screen readers (and retest alt
 * text) read "Weekend — no attendance marked" over a chart with a
 * 100% dot. Returns null when there is no data (caller falls back to
 * the empty label).
 */
export function trendAriaLabel(
  points: TrendPoint[],
  formatValue: (v: number) => string,
  noun = 'days marked'
): string | null {
  const present = points.filter((p) => p.value !== null);
  if (present.length === 0) return null;
  const latest = present[present.length - 1];
  const summary = present.map((p) => `${p.label} ${formatValue(p.value as number)}`).join(', ');
  return `${present.length} of ${points.length} ${noun}; latest ${latest.label} ${formatValue(latest.value as number)}; ${summary}`;
}

/** 7-day trend line with dots + day labels; null values break the line. */
const TrendLineInner: React.FC<{
  points: TrendPoint[];
  stroke?: string;
  formatValue: (v: number) => string;
  emptyLabel: string;
  height?: number;
}> = ({ points, stroke = 'var(--chart-line)', formatValue, emptyLabel, height = 120 }) => {
  const present = points.filter((p) => p.value !== null);
  if (present.length === 0) return <ChartEmptyState label={emptyLabel} />;
  const width = 560;
  // Side padding keeps the first/last value+day labels inside the
  // viewBox on narrow screens (labels are middle-anchored).
  const padL = 30;
  const padR = 30;
  const padT = 14;
  const padB = 22;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const max = Math.max(...present.map((p) => p.value as number), 1);
  const coords = points.map((p, i) => ({
    x: padL + (i / Math.max(1, points.length - 1)) * plotW,
    y: p.value === null ? null : padT + plotH - ((p.value as number) / max) * plotH,
    ...p,
  }));
  const segments: string[] = [];
  let current: string[] = [];
  for (const c of coords) {
    if (c.y === null) {
      if (current.length > 1) segments.push(current.join(' '));
      current = [];
    } else {
      current.push(`${c.x.toFixed(1)},${c.y.toFixed(1)}`);
    }
  }
  if (current.length > 1) segments.push(current.join(' '));
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="block w-full max-w-full overflow-hidden" role="img" aria-label={trendAriaLabel(points, formatValue) ?? emptyLabel}>
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <line key={f} x1={padL} x2={width - padR} y1={padT + plotH * (1 - f)} y2={padT + plotH * (1 - f)} stroke="currentColor" strokeOpacity="0.08" strokeWidth="1" />
      ))}
      {segments.map((seg, i) => (
        <polyline key={i} points={seg} fill="none" stroke={stroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {coords.map((c, i) =>
        c.y === null ? null : (
          <g key={i}>
            <circle cx={c.x} cy={c.y} r="3.5" fill={stroke} stroke="var(--chart-dot-ring)" strokeWidth="1.5" />
            <text x={c.x} y={Math.max(11, c.y - 7)} textAnchor="middle" fontSize="11" fontWeight="700" fill="currentColor" opacity="0.75">
              {formatValue(c.value as number)}
            </text>
          </g>
        )
      )}
      {coords.map((c, i) => (
        <text key={`l${i}`} x={c.x} y={height - 6} textAnchor="middle" fontSize="11" fontWeight="600" fill="currentColor" opacity="0.55">
          {c.label}
        </text>
      ))}
    </svg>
  );
};

export interface MiniBarRow {
  label: string;
  value: number;
  display: string;
}

/** Horizontal mini-bars (e.g. class-wise dues) from real aggregates. */
const MiniBarsInner: React.FC<{ rows: MiniBarRow[]; emptyLabel: string; barClass?: string }> = ({
  rows,
  emptyLabel,
  barClass = 'bg-gradient-to-r from-rose-500 to-amber-400',
}) => {
  const max = Math.max(...rows.map((r) => r.value), 0);
  if (rows.length === 0 || max <= 0) return <ChartEmptyState label={emptyLabel} />;
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2 text-[11px]">
          <span className="w-20 sm:w-28 shrink-0 truncate font-semibold text-stone-600 dark:text-stone-300" title={r.label}>
            {r.label}
          </span>
          <div className="h-3.5 flex-1 min-w-0 overflow-hidden rounded-full bg-stone-100 dark:bg-white/[0.06]">
            <div
              className={`h-full rounded-full ${barClass} transition-all duration-500`}
              style={{ width: `${Math.max(3, Math.round((r.value / max) * 100))}%` }}
            />
          </div>
          <span className="w-16 sm:w-20 shrink-0 text-end font-bold tabular-nums text-stone-700 dark:text-stone-200">{r.display}</span>
        </div>
      ))}
    </div>
  );
};

/** Skeleton placeholders (shimmer disabled under prefers-reduced-motion via CSS). */
export const Skeleton: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div aria-hidden="true" className={`skeleton-shimmer rounded-xl bg-stone-200/70 dark:bg-white/[0.07] ${className}`} />
);

export const SkeletonCard: React.FC = () => (
  <div className="rounded-2xl border border-stone-200/80 dark:border-emerald-950/70 bg-white/95 dark:bg-[#071916]/80 p-5 space-y-3" aria-hidden="true">
    <div className="flex items-start justify-between">
      <div className="space-y-2 flex-1">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-7 w-20" />
        <Skeleton className="h-3 w-32" />
      </div>
      <Skeleton className="h-12 w-12 rounded-2xl" />
    </div>
  </div>
);

export const SkeletonTable: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="rounded-2xl border border-stone-200/80 dark:border-emerald-950/70 bg-white/95 dark:bg-[#071916]/80 p-5 space-y-2.5" aria-hidden="true">
    <Skeleton className="h-4 w-40" />
    {Array.from({ length: rows }).map((_, i) => (
      <Skeleton key={i} className="h-9 w-full" />
    ))}
  </div>
);

// Memoized chart exports: dashboard re-renders often (clock, sync
// ticks); charts only repaint when their data props actually change.
export const Sparkline = React.memo(SparklineInner);
export const TrendLine = React.memo(TrendLineInner);
export const MiniBars = React.memo(MiniBarsInner);
export const BarSparkline = React.memo(BarSparklineInner);
