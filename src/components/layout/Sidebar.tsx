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
  const isEn = language === 'en';
  const [logoError, setLogoError] = React.useState(false);

  const settings = dataService.getSettings();

  const adminAcademicItems = [
    { id: 'timetable', label: isEn ? 'Timetable & Batch' : 'ٹائم ٹیبل و شیڈول', icon: CalendarDays },
    { id: 'exams', label: isEn ? 'Multiple Exams & DMCs' : 'امتحانات و ڈی ایم سی', icon: FileText },
    { id: 'certificates', label: isEn ? 'Certificates & Date Sheet' : 'سرٹیفکیٹس و ڈیٹ شیٹ', icon: Award },
    { id: 'communications', label: isEn ? 'Diary, SMS & Notices' : 'ڈائری، الرٹس و نوٹس بورڈ', icon: MessageSquare },
    { id: 'hifz', label: isEn ? 'Sabaq Diary' : 'سبق ڈائری', icon: BookOpenCheck },
  ];

  // Admin groups
  const adminSections = [
    {
      title: isEn ? 'Main Administration' : 'بنیادی مینیو',
      items: [
        { id: 'dashboard', label: isEn ? 'Main Dashboard' : 'مرکزی ڈیش بورڈ', icon: LayoutDashboard },
        { id: 'teachers', label: isEn ? 'Teachers & Faculty Hub' : 'اساتذہ و تدریسی برانچز', icon: GraduationCap },
        { id: 'students', label: isEn ? 'Student Directory' : 'طلباء و طالبات ریکارڈ', icon: Users },
        { id: 'classes', label: isEn ? 'Classes & Sections' : 'کلاسز و سیکشنز', icon: BookOpen },
        { id: 'family_accounts', label: isEn ? 'Family & Sibling Accounts' : 'فیملی کھاتہ جات و برادرانہ رعایت', icon: Home },
        { id: 'transport', label: isEn ? 'School Transport & Fleet' : 'اسکول ٹرانسپورٹ و وین سروس', icon: Bus },
      ],
    },
    {
      title: isEn ? 'Academics & Schedule' : 'تعلیمی امور و شیڈول',
      items: adminAcademicItems,
    },
    {
      title: isEn ? 'Campus Store & Finance' : 'کیمپس اسٹور و مالیات',
      items: [
        { id: 'store', label: isEn ? 'Campus Store & POS' : 'کیمپس اسٹور و کینٹین', icon: ShoppingBag },
        { id: 'fees', label: isEn ? 'Fee Collection & Challan' : 'ماہانہ فیس و چالان', icon: BadgeDollarSign },
        { id: 'accounts', label: isEn ? 'Accounts & Ledger' : 'اکاؤنٹس و کیش لیجر', icon: Wallet },
        { id: 'salaries', label: isEn ? 'Employees & Salaries' : 'ملازمین و تنخواہ سلپس', icon: CreditCard },
      ],
    },
    {
      title: isEn ? 'Cloud & Enterprise Services' : 'کلاؤڈ ہوسٹنگ و سروسز',
      items: [
        { id: 'reports', label: isEn ? 'Academic Reports & Gazette' : 'تعلیمی و مالیاتی رپورٹس', icon: BarChart3 },
        { id: 'enterprise_services', label: isEn ? 'Cloud Server & 24/7 Support' : 'کلاؤڈ ہوسٹنگ و 24/7 سپورٹ', icon: Server },
        { id: 'settings', label: isEn ? 'ID Card Studios & Settings' : 'شناختی کارڈز و سیٹنگز', icon: Settings },
      ],
    },
  ];

  // Teacher groups
  const teacherSections = [
    {
      title: isEn ? 'Teacher Workspace' : 'استاد کا ورک اسپیس',
      items: [
        { id: 'dashboard', label: isEn ? 'My Dashboard' : 'میرا ڈیش بورڈ', icon: LayoutDashboard },
        { id: 'teacher_portal', label: isEn ? 'Full Teacher Portal' : 'مکمل ٹیچر پورٹل', icon: UserCheck },
        { id: 'students', label: isEn ? 'My Class Students' : 'میری کلاس کے طلباء', icon: Users },
        { id: 'attendance', label: isEn ? 'Mark Attendance' : 'کلاس حاضری لگائیں', icon: CheckSquare },
        { id: 'hifz', label: isEn ? 'Sabaq Diary' : 'سبق ڈائری', icon: BookOpenCheck },
        { id: 'timetable', label: isEn ? 'My Timetable' : 'میرا ٹائم ٹیبل', icon: CalendarDays },
        { id: 'exams', label: isEn ? 'Enter Exam Marks' : 'امتحانی نمبرات درج کریں', icon: FileText },
      ],
    },
  ];

  // Student groups
  const studentSections = [
    {
      title: isEn ? 'Student Workspace' : 'پورٹل طالب علم',
      items: [
        { id: 'student_portal', label: isEn ? 'My Academic Desk' : 'میرا تعلیمی ڈیسک', icon: LayoutDashboard },
        { id: 'timetable', label: isEn ? 'Class Timetable' : 'کلاس ٹائم ٹیبل', icon: CalendarDays },
      ],
    },
  ];

  const sections = role === 'admin' ? adminSections : role === 'student' ? studentSections : teacherSections;
  const displayName = isEn
    ? settings.schoolNameEn || madrasaNameEn
    : settings.schoolNameUr || madrasaNameUr;

  return (
    <aside className="no-print hidden md:flex flex-col w-72 h-screen sticky top-0 bg-white dark:bg-[#061412] border-e border-stone-200/90 dark:border-emerald-950/80 z-30 transition-colors select-none relative overflow-hidden">

      {/* Brand Header */}
      <div className="p-4 sm:p-5 border-b border-stone-100 dark:border-emerald-950/80 relative z-10">
        <div className="flex items-center gap-3">
          {/* Logo Frame with Dual-Ring Luxury Glow */}
          <div className="relative group">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-emerald-600 via-teal-600 to-amber-500 p-[1.5px] shadow-md shadow-emerald-950/20 group-hover:shadow-[0_0_15px_rgba(57,255,200,0.4)] transition-all">
              <div className="h-full w-full rounded-2xl overflow-hidden bg-stone-900 flex items-center justify-center">
                {!logoError ? (
                  <img
                    src={settings.logoUrl || './assets/logo.jpg'}
                    alt="Logo"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-110"
                    onError={() => setLogoError(true)}
                  />
                ) : (
                  <GraduationCap className="h-6 w-6 text-emerald-400" />
                )}
              </div>
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="text-sm font-black text-stone-900 dark:text-[#9CFFE3] line-clamp-1 leading-tight drop-shadow-xs">
              {displayName}
            </h1>
            <p className="text-[11px] font-bold text-stone-500 dark:text-emerald-300/80 line-clamp-1 mt-0.5 tracking-wide font-sans">
              {isEn ? (settings.schoolNameUr || madrasaNameUr || 'Academic Cloud ERP') : (settings.schoolNameEn || madrasaNameEn || 'Academic Cloud ERP')}
            </p>
          </div>
        </div>

        {/* Active Role Capsule with Neon Accent */}
        <div className="mt-3.5 flex items-center justify-between px-3 py-2 rounded-xl bg-stone-50/90 dark:bg-emerald-950/40 border border-stone-200/80 dark:border-emerald-800/50 shadow-xs backdrop-blur-md">
          <span className="font-bold text-xs text-emerald-800 dark:text-[#39FFC8] flex items-center gap-1.5 drop-shadow-xs">
            {role === 'admin' ? (
              <Crown className="h-3.5 w-3.5 text-amber-500 shrink-0" />
            ) : role === 'student' ? (
              <BookOpen className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
            ) : (
              <GraduationCap className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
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
      </div>

      {/* Navigation Groups */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4 relative z-10">
        {sections.map((section, sIndex) => (
          <div key={sIndex} className="space-y-1">
            <div className="px-3 pb-1 text-[10px] font-extrabold uppercase tracking-widest text-stone-400 dark:text-emerald-400/60 font-sans">
              {section.title}
            </div>

            {section.items.map((item) => {
              const Icon = item.icon;
              const isActive = currentTab === item.id;

              return (
                <button
                  key={item.id}
                  onClick={() => onTabChange(item.id)}
                  className={`group relative w-full flex items-center justify-between px-3 py-2.5 rounded-2xl text-xs font-bold transition-all duration-200 cursor-pointer overflow-hidden ${
                    isActive
                      ? 'bg-gradient-to-r from-[#0A6B63] to-[#085750] text-white shadow-md shadow-[#0A6B63]/30 dark:bg-gradient-to-r dark:from-emerald-950/90 dark:via-[#08382e] dark:to-emerald-950/70 dark:text-[#39FFC8] dark:border dark:border-[#39FFC8]/40 dark:shadow-[0_0_20px_rgba(57,255,200,0.22)]'
                      : 'text-stone-700 dark:text-stone-300 hover:text-emerald-700 dark:hover:text-[#9CFFE3] hover:bg-stone-100/90 dark:hover:bg-emerald-950/40 hover:border hover:border-emerald-500/20'
                  }`}
                >
                  {/* Left Active Glow Pill Indicator */}
                  {isActive && (
                    <span className="absolute start-0 inset-y-1.5 w-1.5 rounded-e-full bg-amber-300 dark:bg-[#39FFC8] shadow-[0_0_12px_#39FFC8]" />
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

                    <span className="truncate transition-transform duration-200 group-hover:translate-x-1">
                      {item.label}
                    </span>
                  </div>

                  {/* Active Direction Arrow / Marker */}
                  {isActive ? (
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-300 dark:bg-[#39FFC8] shadow-[0_0_8px_#39FFC8] shrink-0" />
                  ) : (
                    <ChevronLeft className="h-3.5 w-3.5 text-stone-300 dark:text-stone-600 opacity-0 group-hover:opacity-100 transition-opacity rtl:rotate-0 rotate-180 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {/* Tokari-style Compact Campus Fee & Sync Wallet Pill */}
      <div
        onClick={() => onTabChange(role === 'student' ? 'fees' : 'reports')}
        className="mx-3 mb-2 p-3 rounded-2xl bg-gradient-to-br from-[#0e1b16] to-[#08100d] border border-lime-400/25 text-white cursor-pointer hover:border-lime-400/55 transition-all shadow-lg relative z-10"
      >
        <div className="flex items-center justify-between text-[10px] font-mono text-stone-400">
          <span>{isEn ? 'Campus Cloud' : 'کیمپس کلاؤڈ'}</span>
          <span className="text-lime-400 font-bold">● Sync Active</span>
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

      {/* Footer Controls: Language & Theme */}
      <div className="p-3.5 border-t border-stone-100 dark:border-emerald-950/80 space-y-3 bg-stone-50/70 dark:bg-[#040e0c]/80 relative z-10 backdrop-blur-md">
        <div className="flex items-center gap-2">
          {/* Language Selector */}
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
      </div>
    </aside>
  );
};
