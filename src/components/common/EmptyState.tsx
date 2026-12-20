import React from 'react';
import { LucideIcon, Inbox } from 'lucide-react';

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  /** Primary call-to-action shown under the message (e.g. "New Admission"). */
  actionLabel?: string;
  onAction?: () => void;
  /** Secondary, quieter action (e.g. "Clear filters"). */
  secondaryLabel?: string;
  onSecondary?: () => void;
  /** Compact variant for table cells / small cards. */
  compact?: boolean;
  className?: string;
}

/**
 * Premium empty state: soft icon medallion, clear title, helpful
 * description and an action so the user is never stuck on a dead end.
 */
export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon = Inbox,
  title,
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondary,
  compact = false,
  className = '',
}) => (
  <div
    role="status"
    className={`flex flex-col items-center justify-center text-center ${
      compact ? 'py-6 px-4 gap-2' : 'py-12 px-6 gap-3'
    } ${className}`}
  >
    <div
      className={`flex items-center justify-center rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/20 ${
        compact ? 'w-10 h-10' : 'w-14 h-14'
      }`}
    >
      <Icon className={compact ? 'w-5 h-5' : 'w-7 h-7'} aria-hidden="true" />
    </div>
    <p className={`font-bold text-stone-800 dark:text-stone-100 ${compact ? 'text-sm' : 'text-base'}`}>{title}</p>
    {description && (
      <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 max-w-md leading-relaxed">{description}</p>
    )}
    {(actionLabel || secondaryLabel) && (
      <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="btn-press inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-4 py-2.5 shadow-sm transition-colors"
          >
            {actionLabel}
          </button>
        )}
        {secondaryLabel && onSecondary && (
          <button
            type="button"
            onClick={onSecondary}
            className="btn-press inline-flex items-center gap-1.5 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-bold px-4 py-2.5 transition-colors"
          >
            {secondaryLabel}
          </button>
        )}
      </div>
    )}
  </div>
);
