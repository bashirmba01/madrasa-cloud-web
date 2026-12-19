import React from 'react';

interface BadgeProps {
  children: React.ReactNode;
  tone?: 'green' | 'blue' | 'orange' | 'red' | 'purple' | 'teal' | 'gray';
  size?: 'sm' | 'md';
}

/** D16: grade → badge tone. F is always red/rose, never green. */
export function gradeTone(grade: string): BadgeProps['tone'] {
  const g = String(grade || '').toUpperCase();
  if (g.includes('(F)') || g === 'F' || g.includes('FAIL') || g.includes('راسب')) return 'red';
  if (g.includes('(C)') || g === 'C') return 'orange';
  if (g.includes('(B)') || g === 'B') return 'blue';
  return 'green';
}

export const Badge: React.FC<BadgeProps> = ({ children, tone = 'green', size = 'sm' }) => {
  const toneClasses = {
    green: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
    blue: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
    orange: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
    red: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
    purple: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800',
    teal: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800',
    gray: 'bg-stone-100 text-stone-700 border-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700',
  }[tone];

  const sizeClass = size === 'sm' ? 'text-xs px-2.5 py-0.5' : 'text-sm px-3 py-1';

  return (
    <span
      className={`inline-flex items-center font-medium rounded-full border shadow-xs ${toneClasses} ${sizeClass}`}
    >
      {children}
    </span>
  );
};
