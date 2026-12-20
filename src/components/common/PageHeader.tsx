import React from 'react';
import { LucideIcon } from 'lucide-react';

interface PageHeaderProps {
  icon?: LucideIcon;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Right-aligned actions (buttons, filters). */
  children?: React.ReactNode;
  className?: string;
}

/**
 * Consistent page header used across screens: one typography scale
 * (20px title / 13px subtitle), icon medallion, actions on the end.
 */
export const PageHeader: React.FC<PageHeaderProps> = ({ icon: Icon, title, subtitle, children, className = '' }) => (
  <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${className}`}>
    <div className="flex items-start gap-3 min-w-0">
      {Icon && (
        <div className="hidden sm:flex shrink-0 items-center justify-center w-11 h-11 rounded-2xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/20">
          <Icon className="w-5.5 h-5.5" aria-hidden="true" />
        </div>
      )}
      <div className="min-w-0">
        <h2 className="page-title">{title}</h2>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
    </div>
    {children && <div className="flex flex-wrap items-center gap-2 shrink-0">{children}</div>}
  </div>
);
