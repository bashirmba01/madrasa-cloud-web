import React from 'react';

/** Single shimmering placeholder block. */
export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div aria-hidden="true" className={`skeleton-shimmer rounded-lg bg-stone-200/80 dark:bg-stone-800 ${className}`} />
);

/** KPI-card shaped skeleton. */
export const SkeletonCard: React.FC = () => (
  <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-3">
    <div className="flex items-center justify-between">
      <SkeletonBlock className="h-3 w-24" />
      <SkeletonBlock className="h-9 w-9 rounded-xl" />
    </div>
    <SkeletonBlock className="h-7 w-32" />
    <SkeletonBlock className="h-3 w-40" />
  </div>
);

/** Table-row skeletons (render inside <tbody>). */
export const SkeletonTableRows: React.FC<{ rows?: number; cols?: number }> = ({ rows = 5, cols = 5 }) => (
  <>
    {Array.from({ length: rows }).map((_, r) => (
      <tr key={r} aria-hidden="true" className="border-b border-stone-100 dark:border-stone-800">
        {Array.from({ length: cols }).map((_, c) => (
          <td key={c} className="py-3.5 px-3">
            <SkeletonBlock className={`h-3.5 ${c === 0 ? 'w-32' : 'w-20'}`} />
          </td>
        ))}
      </tr>
    ))}
  </>
);

/**
 * Full-view skeleton used as the Suspense fallback while a lazily
 * loaded screen chunk downloads — mirrors the page header + KPI row +
 * table shape so layout shift stays minimal.
 */
export const ViewSkeleton: React.FC = () => (
  <div role="status" aria-label="Loading" className="space-y-6 pb-20 lg:pb-8">
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="space-y-2">
        <SkeletonBlock className="h-6 w-56" />
        <SkeletonBlock className="h-3.5 w-72" />
      </div>
      <SkeletonBlock className="h-10 w-36 rounded-xl" />
    </div>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <SkeletonCard />
      <SkeletonCard />
      <SkeletonCard />
      <SkeletonCard />
    </div>
    <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-3">
      <SkeletonBlock className="h-4 w-48" />
      {Array.from({ length: 6 }).map((_, i) => (
        <SkeletonBlock key={i} className="h-3.5 w-full" />
      ))}
    </div>
  </div>
);
