import React from 'react';
import { ArrowUp, ArrowDown, ArrowUpDown } from 'lucide-react';

export type SortDirection = 'asc' | 'desc';

interface SortableThProps {
  label: React.ReactNode;
  /** True when this column is the active sort column. */
  active: boolean;
  direction: SortDirection;
  onSort: () => void;
  className?: string;
  align?: 'start' | 'end' | 'center';
}

/**
 * Sortable table header cell: full-cell button, visible direction
 * indicator and aria-sort for screen readers.
 */
export const SortableTh: React.FC<SortableThProps> = ({ label, active, direction, onSort, className = '', align = 'start' }) => (
  <th
    aria-sort={active ? (direction === 'asc' ? 'ascending' : 'descending') : undefined}
    className={`py-3.5 px-3 text-${align} ${className}`}
  >
    <button
      type="button"
      onClick={onSort}
      className={`inline-flex items-center gap-1 font-bold rounded-md px-1 -mx-1 py-0.5 transition-colors hover:text-emerald-700 dark:hover:text-emerald-300 ${
        active ? 'text-emerald-700 dark:text-emerald-300' : ''
      } ${align === 'end' ? 'flex-row-reverse' : ''}`}
      aria-label={typeof label === 'string' ? `Sort by ${label}` : undefined}
    >
      <span>{label}</span>
      {active ? (
        direction === 'asc' ? (
          <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
        ) : (
          <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
        )
      ) : (
        <ArrowUpDown className="w-3.5 h-3.5 opacity-40" aria-hidden="true" />
      )}
    </button>
  </th>
);

/** Toggle helper: same column flips direction, new column starts ascending. */
export function nextSort<K extends string>(
  current: { key: K; dir: SortDirection },
  key: K
): { key: K; dir: SortDirection } {
  return current.key === key ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' };
}
