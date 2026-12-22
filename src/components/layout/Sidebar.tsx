import React from 'react';
import {
  LayoutDashboard,
  Users,
  GraduationCap,
  BookOpen,
  CheckSquare,
  FileText,
  BadgeDollarSign,
  Wallet,
  CreditCard,
  BarChart3,
  Settings,
  BookOpenCheck,
  Moon,
  Sun,
  UserCheck,
  Sparkles,
  LogOut,
  Lock,
  ChevronLeft,
  ChevronsLeft,
  ChevronsRight,
  Crown,
  ShoppingBag,
  CalendarDays,
  ExternalLink,
  Building2,
  Layers,
  Award,
  MessageSquare,
  Server,
  Home,
  Bus,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { LANGUAGES, Language } from '../../i18n/translations';
import { Role, InstituteMode } from '../../types';
import { dataService } from '../../services/dataService';
import { syncStatusLabel, type SyncStatus } from '../../utils/syncStatus';
import { resolveSidebarBg, sidebarWatermarkOpacity } from '../../utils/sidebarBg';

interface SidebarProps {
  currentTab: string;
  onTabChange: (tab: string) => void;
  role: Role;
  onRoleSwitch: (role: Role) => void;
  onLogout?: () => void;
  madrasaNameUr: string;
  madrasaNameEn: string;
  instituteMode?: InstituteMode;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onTabChange,
  role,
  onRoleSwitch,
  onLogout,
  madrasaNameUr,
  madrasaNameEn,
  instituteMode = 'school',
}) => {
  const { language, setLanguage, t } = useLanguage();
  const { isDark, toggleTheme } = useTheme();
  const isRu = language === 'ru';
  const isEn = language === 'en' || isRu;
  const pick = (en: string, ur: string, ru: string) => (isRu ? ru : language === 'en' ? en : ur);
  const [logoError, setLogoError] = React.useState(false);
  const [syncStatus, setSyncStatus] = React.useState<SyncStatus>(() => dataService.getSyncStatus());
  React.useEffect(() => {
    const onStatus = (e: Event) => setSyncStatus((e as CustomEvent).detail?.status || dataService.getSyncStatus());
    window.addEventListener('madrasa_sync_status', onStatus);
    return () => window.removeEventListener('madrasa_sync_status', onStatus);
  }, []);
  // Collapsible icon-rail (desktop), preference persisted per device.
  const [collapsed, setCollapsed] = React.useState<boolean>(() => {
    try {
      return localStorage.getItem('mba_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      try {
        localStorage.setItem('mba_sidebar_collapsed', prev ? '0' : '1');
      } catch {}
      return !prev;
    });
  };

  const settings = dataService.getSettings();

  const adminAcademicItems = [
    { id: 'timetable', label: pick('Timetable & Batch', 'ٹائم ٹیبل و شیڈول', 'Timetable o Schedule'), icon: CalendarDays },
    { id: 'exams', label: pick('Multiple Exams & DMCs', 'امتحانات و ڈی ایم سی', 'Imtihanat o DMC'), icon: FileText },
    { id: 'certificates', label: pick('Certificates & Date Sheet', 'سرٹیفکیٹس و ڈیٹ شیٹ', 'Certificates o Date Sheet'), icon: Award },
    { id: 'communications', label: pick('Diary, SMS & Notices', 'ڈائری، الرٹس و نوٹس بورڈ', 'Diary, Alerts o Notices'), icon: MessageSquare },
    { id: 'hifz', label: pick('Sabaq Diary', 'سبق ڈائری', 'Sabaq Diary'), icon: BookOpenCheck },
  ];

  // Admin groups
  const adminSections = [
    {
      title: pick('Main Administration', 'بنیادی مینیو', 'Bunyadi Menu'),
      items: [
        { id: 'dashboard', label: pick('Main Dashboard', 'مرکزی ڈیش بورڈ', 'Markazi Dashboard'), icon: LayoutDashboard },
        { id: 'teachers', label: pick('Teachers & Faculty Hub', 'اساتذہ و تدریسی برانچز', 'Asatza o Faculty'), icon: GraduationCap },
        { id: 'students', label: pick('Student Directory', 'طلباء و طالبات ریکارڈ', 'Talba ka Record'), icon: Users },
        { id: 'classes', label: pick('Classes & Sections', 'کلاسز و سیکشنز', 'Classes o Sections'), icon: BookOpen },
        { id: 'family_accounts', label: pick('Family & Sibling Accounts', 'فیملی کھاتہ جات و برادرانہ رعایت', 'Family Khata o Riayat'), icon: Home },
        { id: 'transport', label: pick('School Transport & Fleet', 'اسکول ٹرانسپورٹ و وین سروس', 'School Transport o Van'), icon: Bus },
      ],
    },
    {
      title: pick('Academics & Schedule', 'تعلیمی امور و شیڈول', 'Taleemi Umoor o Schedule'),
      items: adminAcademicItems,
    },
    {
      title: pick('Campus Store & Finance', 'کیمپس اسٹور و مالیات', 'Campus Store o Maliyaat'),
      items: [
        { id: 'store', label: pick('Campus Store & POS', 'کیمپس اسٹور و کینٹین', 'Campus Store o Canteen'), icon: ShoppingBag },
        { id: 'fees', label: pick('Fee Collection & Challan', 'ماہانہ فیس و چالان', 'Mahana Fees o Challan'), icon: BadgeDollarSign },
        { id: 'accounts', label: pick('Accounts & Ledger', 'اکاؤنٹس و کیش لیجر', 'Accounts o Cash Ledger'), icon: Wallet },
        { id: 'salaries', label: pick('Employees & Salaries', 'ملازمین و تنخواہ سلپس', 'Mulazmeen o Tankhwah'), icon: CreditCard },
      ],
    },
    {
      title: pick('Cloud & Enterprise Services', 'کلاؤڈ ہوسٹنگ و سروسز', 'Cloud Hosting o Services'),
      items: [
        { id: 'reports', label: pick('Academic Reports & Gazette', 'تعلیمی و مالیاتی رپورٹس', 'Taleemi o Mali Reports'), icon: BarChart3 },
        { id: 'advanced', label: pick('Advanced Center', 'ایڈوانسڈ سینٹر', 'Advanced Center'), icon: Sparkles },
        { id: 'enterprise_services', label: pick('Cloud Server & 24/7 Support', 'کلاؤڈ ہوسٹنگ و 24/7 سپورٹ', 'Cloud Hosting o 24/7 Support'), icon: Server },
        { id: 'settings', label: pick('ID Card Studios & Settings', 'شناختی کارڈز و سیٹنگز', 'ID Cards o Settings'), icon: Settings },
      ],
    },
  ];

  // Teacher groups
  const teacherSections = [
    {
      title: pick('Teacher Workspace', 'استاد کا ورک اسپیس', 'Ustad ka Workspace'),
      items: [
        { id: 'dashboard', label: pick('My Dashboard', 'میرا ڈیش بورڈ', 'Mera Dashboard'), icon: LayoutDashboard },
        { id: 'teacher_portal', label: pick('Full Teacher Portal', 'مکمل ٹیچر پورٹل', 'Mukammal Teacher Portal'), icon: UserCheck },
        { id: 'students', label: pick('My Class Students', 'میری کلاس کے طلباء', 'Meri Class ke Talba'), icon: Users },
        { id: 'attendance', label: pick('Mark Attendance', 'کلاس حاضری لگائیں', 'Class Hazri Lagayen'), icon: CheckSquare },
        { id: 'hifz', label: pick('Sabaq Diary', 'سبق ڈائری', 'Sabaq Diary'), icon: BookOpenCheck },
        { id: 'timetable', label: pick('My Timetable', 'میرا ٹائم ٹیبل', 'Mera Timetable'), icon: CalendarDays },
        { id: 'exams', label: pick('Enter Exam Marks', 'امتحانی نمبرات درج کریں', 'Imtihani Number Darj Karen'), icon: FileText },
      ],
    },
  ];

  // Student groups
  const studentSections = [
    {
      title: pick('Student Workspace', 'پورٹل طالب علم', 'Talib Ilm Portal'),
      items: [
        { id: 'student_portal', label: pick('My Academic Desk', 'میرا تعلیمی ڈیسک', 'Mera Taleemi Desk'), icon: LayoutDashboard },
        { id: 'timetable', label: pick('Class Timetable', 'کلاس ٹائم ٹیبل', 'Class Timetable'), icon: CalendarDays },
      ],
    },
  ];

  const sections = role === 'admin' ? adminSections : role === 'student' ? studentSections : teacherSections;
  const displayName = isEn
    ? settings.schoolNameEn || madrasaNameEn
    : settings.schoolNameUr || madrasaNameUr;

  // Customizable sidebar background (Settings → Sidebar Background).
  const sidebarBg = resolveSidebarBg(settings, displayName);

  return (
    <aside
      data-sb-bg={sidebarBg.effectiveMode}
      style={sidebarBg.cssVars as React.CSSProperties}
      className={`dark awais-sidebar-art no-print hidden md:flex flex-col ${collapsed ? 'w-[76px]' : 'w-72'} h-screen sticky top-0 z-30 transition-[width] duration-300 ease-out select-none relative overflow-visible`}
    >
      {/* Brand Header */}
      <div className="p-4 sm:p-5 border-b border-stone-100 dark:border-emerald-950/80 relative z-10">
        <div className="flex items-center gap-3">
          {/* Logo Frame with Dual-Ring Luxury Glow */}
          <div className="relative group">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-emerald-500 via-teal-500 to-[#d4af37] p-[2px] shadow-md shadow-emerald-950/20 ring-1 ring-[#d4af37]/40 group-hover:shadow-[0_0_15px_rgba(212,175,55,0.45)] transition-all">
              <div className="h-full w-full rounded-2xl overflow-hidden bg-stone-900 flex items-center justify-center">
                {!logoError ? (
                  <img
                    src={settings.logoUrl || './assets/logo.jpg'}
                    alt="Logo"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-110"
                    onError={() => setLogoError(true)}
                  />
                ) : (
                  <GraduationCap className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
                )}
              </div>
            </div>
          </div>

          {!collapsed && (
            <div className="min-w-0 flex-1">
              <h1 className="text-[13px] font-black text-stone-900 dark:text-[#9CFFE3] line-clamp-2 leading-tight drop-shadow-xs" title={displayName}>
                {displayName}
              </h1>
              <p className="text-[11px] font-bold text-stone-500 dark:text-emerald-300/80 line-clamp-1 mt-0.5 tracking-wide font-sans">
                {isEn ? (settings.schoolNameUr || madrasaNameUr || 'Academic Cloud ERP') : (settings.schoolNameEn || madrasaNameEn || 'Academic Cloud ERP')}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? (isEn ? 'Expand sidebar' : 'سائیڈ بار کھولیں') : (isEn ? 'Collapse sidebar' : 'سائیڈ بار بند کریں')}
            title={collapsed ? (isEn ? 'Expand sidebar' : 'سائیڈ بار کھولیں') : (isEn ? 'Collapse sidebar' : 'سائیڈ بار بند کریں')}
            className="ms-auto shrink-0 p-1.5 rounded-lg text-stone-400 dark:text-emerald-300/70 hover:bg-stone-100 dark:hover:bg-emerald-950/60 hover:text-emerald-600 dark:hover:text-[#39FFC8] transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            {collapsed ? <ChevronsRight className="h-4 w-4 rtl:rotate-180" /> : <ChevronsLeft className="h-4 w-4 rtl:rotate-180" />}
          </button>
        </div>

        {/* Active Role Capsule with Neon Accent */}
        {!collapsed && (
        <div className="mt-3.5 flex items-center justify-between px-3 py-2 rounded-xl bg-stone-50/90 dark:bg-emerald-950/40 border border-stone-200/80 dark:border-emerald-800/50 shadow-xs backdrop-blur-md">
          <span className="font-bold text-xs text-emerald-800 dark:text-[#39FFC8] flex items-center gap-1.5 drop-shadow-xs">
            {role === 'admin' ? (
              <Crown className="h-3.5 w-3.5 text-amber-500 shrink-0" />
            ) : role === 'student' ? (
              <BookOpen className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
            ) : (
              <GraduationCap className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-500 shrink-0" />
            )}
            {role === 'admin' ? t('AdminPanel') : role === 'student' ? (isEn ? 'Student Portal' : 'پورٹل طالب علم') : t('TeacherPanel')}
          </span>
          {role !== 'student' && (
            <button
              onClick={() => onRoleSwitch(role === 'admin' ? 'teacher' : 'admin')}
              className="text-[11px] font-semibold text-stone-600 dark:text-emerald-200/80 hover:text-emerald-700 dark:hover:text-[#39FFC8] transition-all underline cursor-pointer flex items-center gap-1 active:scale-95"
              title={isEn ? "Switch role with password verification" : "پاس ورڈ کی تصدیق کے بعد سوئچ کریں"}
            >
              <Lock className="h-3 w-3 text-stone-400 dark:text-emerald-400/60" />
              {role === 'admin' ? t('SwitchTeacher') : t('SwitchAdmin')}
            </button>
          )}
        </div>
        )}
      </div>

      {/* Navigation Groups. The watermark is anchored to THIS zone
          (the flex-1 nav area above the Campus Cloud card + footer),
          not to the aside bottom — anchoring it to the aside bottom
          buried it behind the footer card (only letter tops showed).
          Nav items scroll over it (z-10); a spacer at the end of the
          scroll content lets the last items scroll clear so the full
          watermark is visible, matching the Settings preview. */}
      <div className="sidebar-nav-zone relative flex-1 min-h-0 z-10">
        {sidebarBg.watermark && !collapsed && (
          <div
            aria-hidden="true"
            className="sidebar-bg-watermark"
            style={{ opacity: sidebarWatermarkOpacity(sidebarBg.visibility) }}
          >
            {sidebarBg.watermark}
          </div>
        )}
        <div className="absolute inset-0 overflow-y-auto px-3 py-3 space-y-4 z-10">
        {sections.map((section, sIndex) => (
          <div key={sIndex} className="space-y-1">
            {!collapsed ? (
              <div className="px-3 pb-1 text-[10px] font-extrabold uppercase tracking-widest text-stone-500 dark:text-emerald-300/85 font-sans">
                {section.title}
              </div>
            ) : (
              <div aria-hidden="true" className="mx-3 mb-1 border-t border-stone-200/80 dark:border-emerald-900/50" />
            )}

            {section.items.map((item) => {
              const Icon = item.icon;
              const isActive = currentTab === item.id;

              return (
                <button
                  key={item.id}
                  onClick={() => onTabChange(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={item.label}
                  title={collapsed ? item.label : undefined}
                  className={`sidebar-nav-item group relative w-full flex items-center ${collapsed ? 'justify-center px-1.5' : 'justify-between px-3'} py-2.5 rounded-2xl text-xs font-bold transition-all duration-200 cursor-pointer focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                    isActive
                      ? 'bg-gradient-to-r from-[#0A6B63] to-[#085750] text-white shadow-md shadow-[#0A6B63]/30 dark:bg-gradient-to-r dark:from-emerald-950/90 dark:via-[#08382e] dark:to-emerald-950/70 dark:text-[#39FFC8] dark:border dark:border-[#39FFC8]/40 dark:shadow-[0_0_20px_rgba(57,255,200,0.22)]'
                      : 'text-stone-700 dark:text-stone-300 hover:text-emerald-700 dark:hover:text-[#9CFFE3] hover:bg-stone-100/90 dark:hover:bg-emerald-950/40 hover:border hover:border-emerald-500/20'
                  }`}
                >
                  {/* Left Active Glow Pill Indicator */}
                  {isActive && (
                    <span className="sidebar-active-pill absolute start-0 inset-y-1.5 w-1.5 rounded-e-full bg-gradient-to-b from-[#f5c542] to-[#39FFC8] shadow-[0_0_12px_#39FFC8]" />
                  )}

                  <div className="flex items-center gap-2.5 min-w-0">
                    {/* Icon Container with Micro-Glow */}
                    <div
                      className={`p-1.5 rounded-xl transition-all duration-200 shrink-0 ${
                        isActive
                          ? 'bg-white/20 text-white dark:bg-[#39FFC8]/15 dark:text-[#39FFC8] shadow-xs'
                          : 'bg-stone-100 dark:bg-stone-800/80 text-stone-500 dark:text-stone-400 group-hover:bg-emerald-100/80 dark:group-hover:bg-emerald-900/50 group-hover:text-emerald-700 dark:group-hover:text-[#39FFC8] group-hover:scale-110'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>

                    {!collapsed && (
                      <span className="truncate transition-transform duration-200 group-hover:translate-x-1">
                        {item.label}
                      </span>
                    )}
                  </div>

                  {/* Collapsed tooltip */}
                  {collapsed && (
                    <span className="pointer-events-none absolute start-full ms-3 top-1/2 -translate-y-1/2 z-50 whitespace-nowrap rounded-lg bg-stone-900 dark:bg-emerald-950 px-2.5 py-1.5 text-[11px] font-bold text-white dark:text-[#9CFFE3] shadow-lg opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                      {item.label}
                    </span>
                  )}

                  {/* Active Direction Arrow / Marker */}
                  {collapsed ? null : isActive ? (
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-300 dark:bg-[#39FFC8] shadow-[0_0_8px_#39FFC8] shrink-0" />
                  ) : (
                    <ChevronLeft className="h-3.5 w-3.5 text-stone-400 dark:text-stone-500 opacity-0 group-hover:opacity-100 transition-opacity rtl:rotate-0 rotate-180 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        ))}
        {/* Scroll-clearance spacer so the full watermark shows above
            the footer card when the nav is scrolled to the bottom. */}
        {sidebarBg.watermark && !collapsed && (
          <div aria-hidden="true" className="sidebar-watermark-spacer h-48 shrink-0" />
        )}
        </div>
      </div>

      {/* Tokari-style Compact Campus Fee & Sync Wallet Pill */}
      {!collapsed && (
      <div
        onClick={() => onTabChange(role === 'student' ? 'fees' : 'reports')}
        className="preserve-dark mx-3 mb-2 p-3 rounded-2xl bg-gradient-to-br from-[#0e1b16] to-[#08100d] border border-lime-400/25 text-white cursor-pointer hover:border-lime-400/55 transition-all shadow-lg relative z-10"
      >
        <div className="flex items-center justify-between text-[10px] font-mono text-stone-400">
          <span>{isEn ? 'Campus Cloud' : 'کیمپس کلاؤڈ'}</span>
          <span className={`font-bold ${syncStatus === 'unauthorized' ? 'text-amber-300' : syncStatus === 'offline' ? 'text-stone-300' : 'text-lime-400'}`}>{syncStatusLabel(syncStatus, isEn)}</span>
        </div>
        <div className="mt-1 flex items-baseline justify-between">
          <span className="text-sm font-black tracking-tight tabular-nums">
            {isEn ? 'Live Ledger Ready' : 'لائیو ریکارڈ فعال'}
          </span>
          <span className="text-[10px] font-mono text-emerald-300">{role.toUpperCase()}</span>
        </div>
        <div className="mt-2 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
          <div className="h-full rounded-full bg-gradient-to-r from-lime-400 to-emerald-400 w-4/5" />
        </div>
      </div>
      )}

      {/* Footer Controls: Language & Theme */}
      <div className="p-3.5 border-t border-stone-100 dark:border-emerald-950/80 space-y-3 bg-stone-50/70 dark:bg-[#040e0c]/80 relative z-10 backdrop-blur-md">
        <div className={`flex items-center gap-2 ${collapsed ? 'flex-col' : ''}`}>
          {/* Language Selector */}
          {!collapsed && (
          <div className="flex-1 relative">
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              className="w-full text-xs font-bold bg-white dark:bg-stone-900/90 border border-stone-200/90 dark:border-emerald-900/60 rounded-xl px-2.5 py-2 text-stone-800 dark:text-stone-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-2xs cursor-pointer"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.native} ({l.label})
                </option>
              ))}
            </select>
          </div>
          )}

          {/* Theme Toggle Button with Neon Glow on Hover */}
          <button
            onClick={toggleTheme}
            title={t('ThemeToggle')}
            className="p-2 rounded-xl bg-white dark:bg-stone-900/90 border border-stone-200/90 dark:border-emerald-900/60 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-emerald-950/60 hover:shadow-[0_0_12px_rgba(57,255,200,0.3)] transition-all cursor-pointer shadow-2xs"
          >
            {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-indigo-500" />}
          </button>

          {/* Logout Button */}
          {onLogout && (
            <button
              onClick={onLogout}
              title={isEn ? "Logout" : "لاگ آؤٹ"}
              className="p-2 rounded-xl bg-white dark:bg-stone-900/90 border border-stone-200/90 dark:border-emerald-900/60 text-stone-500 dark:text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:shadow-[0_0_12px_rgba(244,63,94,0.3)] transition-all cursor-pointer shadow-2xs"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Live Cloud Status Beacon */}
        {!collapsed && (
        <div className="flex items-center justify-between text-[11px] font-semibold text-stone-500 dark:text-emerald-300/70 px-1 pt-0.5">
          <span className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 shadow-[0_0_8px_#10b981]" />
            </span>
            {t('CloudSyncActive')}
          </span>
          <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-emerald-100/70 dark:bg-emerald-950/80 text-emerald-800 dark:text-[#39FFC8] border border-emerald-300/60 dark:border-emerald-800/60">
            {t('ProVersion')}
          </span>
        </div>
        )}
      </div>
    </aside>
  );
};
