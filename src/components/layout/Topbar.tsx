import { Menu, Calendar, Sparkles, LogOut, Sun, Moon, UserCheck, GraduationCap, ShieldCheck, Bot } from 'lucide-react';
import { getTodayHijriDate } from '../../utils/formatters';
import { User, MadrasaSettings } from '../../types';
import { useTheme } from '../../context/ThemeContext';
import { useLanguage } from '../../context/LanguageContext';

interface TopbarProps {
  title: string;
  subtitle?: string;
  currentUser: User;
  onOpenMobileMenu: () => void;
  onLogout?: () => void;
  currentTab?: string;
  onNavigate?: (tab: string) => void;
  logoUrl?: string;
  schoolName?: string;
  settings?: MadrasaSettings;
}

export const Topbar: React.FC<TopbarProps> = ({
  title,
  subtitle,
  currentUser,
  onOpenMobileMenu,
  onLogout,
  currentTab = 'dashboard',
  onNavigate,
  logoUrl,
  schoolName,
  settings,
}) => {
  const { hijri, gregorian } = getTodayHijriDate();
  const { isDark, toggleTheme } = useTheme();
  const { language } = useLanguage();
  const isEn = language === 'en';

  return (
    <header className="no-print sticky top-0 z-20 w-full bg-white/95 dark:bg-[#061412]/95 border-b border-stone-200/80 dark:border-emerald-950/80 backdrop-blur-sm px-3 sm:px-4 lg:px-8 py-3 flex items-center justify-between gap-2 sm:gap-4 transition-colors shadow-2xs">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <button
          onClick={onOpenMobileMenu}
          className="md:hidden p-2 rounded-xl text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-emerald-950/60 focus:outline-none cursor-pointer"
        >
          <Menu className="h-5 w-5" />
        </button>

        {/* School Logo */}
        {(logoUrl || schoolName) && (
          <div className="hidden md:flex items-center gap-2 me-1">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt="School Logo"
                className="h-9 w-9 rounded-xl object-cover ring-2 ring-emerald-500/30 shadow-sm"
              />
            ) : (
              <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-emerald-700 to-teal-500 text-white font-black text-sm flex items-center justify-center shadow-sm ring-2 ring-emerald-500/30">
                {(schoolName || 'S').charAt(0)}
              </div>
            )}
          </div>
        )}

        <div className="min-w-0">
          <h1 className="text-base sm:text-lg xl:text-xl font-black tracking-tight text-stone-900 dark:text-[#9CFFE3] font-serif drop-shadow-xs truncate max-w-[145px] sm:max-w-[260px] lg:max-w-[320px] xl:max-w-none">
            {title}
          </h1>
          {subtitle && (
            <p className="text-xs font-semibold text-stone-500 dark:text-emerald-300/70 hidden sm:block">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {/* Active Role Workspace Identity Badge (Strict Isolation) */}
      <div className="hidden 2xl:flex items-center gap-2 px-3.5 py-1.5 rounded-2xl bg-stone-100/90 dark:bg-emerald-950/50 border border-stone-200/90 dark:border-emerald-800/60 text-xs font-bold shadow-xs shrink-0">
        {currentUser.role === 'admin' && (
          <div className="flex items-center gap-1.5 text-emerald-800 dark:text-[#39FFC8]">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-[#39FFC8]" />
            <span>{isEn ? 'Admin Command Center' : 'ایڈمن مرکزی کنٹرول'}</span>
          </div>
        )}
        {currentUser.role === 'teacher' && (
          <div className="flex items-center gap-1.5 text-teal-800 dark:text-teal-300">
            <UserCheck className="h-4 w-4 text-teal-600 dark:text-teal-400" />
            <span>{isEn ? `Teacher Desk: ${currentUser.fullName}` : `اساتذہ ڈیسک: ${currentUser.fullNameUrdu || currentUser.fullName}`}</span>
          </div>
        )}
        {currentUser.role === 'student' && (
          <div className="flex items-center gap-1.5 text-cyan-800 dark:text-cyan-300">
            <GraduationCap className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
            <span>{isEn ? `Student Portal: ${currentUser.fullName}` : `پورٹل برائے طلباء: ${currentUser.fullNameUrdu || currentUser.fullName}`}</span>
          </div>
        )}
        {currentUser.role !== 'admin' && currentUser.role !== 'teacher' && currentUser.role !== 'student' && (
          <div className="flex items-center gap-1.5 text-stone-700 dark:text-stone-300">
            <UserCheck className="h-4 w-4 text-stone-500" />
            <span>{currentUser.fullName} ({currentUser.role})</span>
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 sm:gap-4">
        {/* Islamic & Gregorian Date Display Capsule */}
        <div className="hidden md:flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-gradient-to-r from-emerald-50 via-teal-50 to-amber-50/50 dark:from-emerald-950/60 dark:via-teal-950/50 dark:to-stone-900/60 border border-emerald-300/70 dark:border-emerald-500/30 text-xs text-emerald-900 dark:text-[#39FFC8] shadow-xs">
          <Calendar className="h-3.5 w-3.5 text-emerald-600 dark:text-[#39FFC8] shrink-0" />
          <span className="font-bold">{hijri}</span>
          <span className="text-emerald-400 dark:text-emerald-600">•</span>
          <span className="text-stone-600 dark:text-stone-300 text-[11px] font-sans">{gregorian}</span>
        </div>

        {/* Topbar Quick AI Assistant Button */}
        {settings?.enableAiTopbarButton !== false && (
          <button
            type="button"
            onClick={() => {
              window.dispatchEvent(new CustomEvent('open_school_ai'));
            }}
            className="group relative flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-900/20 hover:shadow-emerald-500/40 hover:scale-105 active:scale-95 transition-all cursor-pointer border border-emerald-400/40 shrink-0"
            title={isEn ? "Open AI Assistant (کوئیک AI اسسٹنٹ)" : "اسکول AI اسسٹنٹ کھولیں"}
          >
            <span className="absolute -inset-0.5 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-400 opacity-40 blur-xs group-hover:opacity-80 transition duration-300 pointer-events-none" />
            <Bot className="w-4 h-4 text-emerald-200 group-hover:rotate-12 transition-transform relative z-10" />
            <span className="relative z-10 hidden sm:inline">{isEn ? 'AI Assistant' : 'AI اسسٹنٹ'}</span>
            <span className="relative z-10 flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400"></span>
            </span>
          </button>
        )}

        {/* Theme Toggle Button with Neon Hover */}
        <button
          onClick={toggleTheme}
          title={isDark ? 'لائٹ موڈ پر تبدیل کریں' : 'ڈارک موڈ پر تبدیل کریں'}
          className="p-2.5 rounded-xl bg-stone-100/80 dark:bg-emerald-950/40 border border-stone-200/80 dark:border-emerald-900/60 text-stone-700 dark:text-stone-200 hover:bg-stone-200/80 dark:hover:bg-emerald-900/50 hover:shadow-[0_0_15px_rgba(57,255,200,0.3)] transition-all cursor-pointer"
        >
          {isDark ? <Sun className="h-4.5 w-4.5 text-amber-400" /> : <Moon className="h-4.5 w-4.5 text-indigo-500" />}
        </button>

        {/* User Chip with Luxury Gradient Ring */}
        <div className="flex items-center gap-2.5 ps-2 sm:ps-3 border-s border-stone-200 dark:border-emerald-950">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-[#0A6B63] to-teal-500 text-white font-black text-sm flex items-center justify-center shadow-md shadow-emerald-950/30 ring-2 ring-emerald-500/30">
            {currentUser.fullName ? currentUser.fullName.charAt(0) : 'U'}
          </div>
          <div className="hidden sm:block text-start">
            <p className="text-xs font-bold text-stone-900 dark:text-stone-100 line-clamp-1 leading-tight">
              {currentUser.fullNameUrdu || currentUser.fullName}
            </p>
            <p className="text-[10px] uppercase font-bold text-emerald-600 dark:text-[#39FFC8] tracking-wider">
              {currentUser.title || currentUser.role}
            </p>
          </div>

          {onLogout && (
            <button
              onClick={onLogout}
              title="لاگ آؤٹ (Logout)"
              className="p-2 rounded-xl text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:shadow-[0_0_12px_rgba(244,63,94,0.3)] transition-all ms-1 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
