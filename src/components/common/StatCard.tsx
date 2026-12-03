import React from 'react';
import { LucideIcon } from 'lucide-react';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  trend?: string;
  accent?: 'emerald' | 'blue' | 'amber' | 'purple' | 'rose';
  onClick?: () => void;
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
  accent = 'emerald',
  onClick,
}) => {
  const accentStyles = {
    emerald: {
      bg: 'bg-emerald-500/15 dark:bg-[#39FFC8]/15 text-emerald-700 dark:text-[#39FFC8] shadow-xs dark:shadow-[0_0_12px_rgba(57,255,200,0.25)]',
      border: 'hover:border-emerald-400/60 dark:hover:border-[#39FFC8]/50 hover:shadow-[0_6px_25px_rgba(16,185,129,0.18)] dark:hover:shadow-[0_6px_25px_rgba(57,255,200,0.15)]',
      pill: 'text-emerald-700 dark:text-[#39FFC8] bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-200/60 dark:border-emerald-800/60',
    },
    blue: {
      bg: 'bg-sky-500/15 dark:bg-sky-400/20 text-sky-700 dark:text-sky-300 shadow-xs dark:shadow-[0_0_12px_rgba(56,189,248,0.25)]',
      border: 'hover:border-sky-400/60 dark:hover:border-sky-400/50 hover:shadow-[0_6px_25px_rgba(14,165,233,0.18)]',
      pill: 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/80 border border-sky-200/60 dark:border-sky-800/60',
    },
    amber: {
      bg: 'bg-amber-500/15 dark:bg-amber-400/20 text-amber-700 dark:text-amber-300 shadow-xs dark:shadow-[0_0_12px_rgba(251,191,36,0.25)]',
      border: 'hover:border-amber-400/60 dark:hover:border-amber-400/50 hover:shadow-[0_6px_25px_rgba(245,158,11,0.18)]',
      pill: 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/80 border border-amber-200/60 dark:border-amber-800/60',
    },
    purple: {
      bg: 'bg-purple-500/15 dark:bg-purple-400/20 text-purple-700 dark:text-purple-300 shadow-xs dark:shadow-[0_0_12px_rgba(192,132,252,0.25)]',
      border: 'hover:border-purple-400/60 dark:hover:border-purple-400/50 hover:shadow-[0_6px_25px_rgba(168,85,247,0.18)]',
      pill: 'text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/80 border border-purple-200/60 dark:border-purple-800/60',
    },
    rose: {
      bg: 'bg-rose-500/15 dark:bg-rose-400/20 text-rose-700 dark:text-rose-300 shadow-xs dark:shadow-[0_0_12px_rgba(251,113,133,0.25)]',
      border: 'hover:border-rose-400/60 dark:hover:border-rose-400/50 hover:shadow-[0_6px_25px_rgba(244,63,94,0.18)]',
      pill: 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/80 border border-rose-200/60 dark:border-rose-800/60',
    },
  }[accent];

  return (
    <div
      onClick={onClick}
      className={`group relative overflow-hidden rounded-2xl bg-white/95 dark:bg-[#071916]/80 backdrop-blur-xl border border-stone-200/80 dark:border-emerald-950/70 p-5 shadow-xs transition-all duration-300 hover:-translate-y-0.5 ${
        accentStyles.border
      } ${onClick ? 'cursor-pointer' : ''}`}
    >
      <div className="flex items-start justify-between">
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-emerald-300/70">
            {title}
          </p>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl lg:text-3xl font-black tracking-tight text-stone-900 dark:text-stone-100 font-sans">
              {value}
            </span>
            {trend && (
              <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${accentStyles.pill}`}>
                {trend}
              </span>
            )}
          </div>
          {subtitle && (
            <p className="text-xs font-semibold text-stone-500 dark:text-stone-400 line-clamp-1">
              {subtitle}
            </p>
          )}
        </div>
        <div className={`rounded-2xl p-3.5 ${accentStyles.bg} transition-all duration-300 group-hover:scale-110`}>
          <Icon className="h-6 w-6" />
        </div>
      </div>
    </div>
  );
};
