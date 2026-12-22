import React from 'react';
import { Menu, Calendar, Sparkles, LogOut, Sun, Moon, UserCheck, GraduationCap, ShieldCheck, Bot, Search, Users, LayoutGrid } from 'lucide-react';
import { getTodayHijriDate } from '../../utils/formatters';
import { User, MadrasaSettings } from '../../types';
import { useTheme } from '../../context/ThemeContext';
import { useLanguage } from '../../context/LanguageContext';
import { dataService } from '../../services/dataService';
import { InlineAdd } from '../common/InlineAdd';

export interface DirectoryFocus {
  kind: 'student' | 'teacher';
  id: number;
  /** Filter text to apply in the directory (admission no / username). */
  query: string;
}

interface SearchHit {
  kind: 'module' | 'student' | 'teacher';
  tab: string;
  title: string;
  subtitle: string;
  focus?: DirectoryFocus;
}

const MODULE_INDEX: { tab: string; en: string; ur: string; ru: string; roles: string[] }[] = [
  { tab: 'dashboard', en: 'Dashboard', ur: 'ڈیش بورڈ', ru: 'Dashboard', roles: ['admin', 'teacher'] },
  { tab: 'students', en: 'Students Directory', ur: 'طلباء ریکارڈ', ru: 'Talba ka Record', roles: ['admin', 'teacher'] },
  { tab: 'teachers', en: 'Teachers & Faculty', ur: 'اساتذہ', ru: 'Asatza', roles: ['admin'] },
  { tab: 'classes', en: 'Classes & Sections', ur: 'کلاسز', ru: 'Classes', roles: ['admin'] },
  { tab: 'attendance', en: 'Attendance', ur: 'حاضری', ru: 'Hazri', roles: ['admin', 'teacher'] },
  { tab: 'fees', en: 'Fees & Challan', ur: 'فیس و چالان', ru: 'Fees o Challan', roles: ['admin'] },
  { tab: 'exams', en: 'Exams & DMC', ur: 'امتحانات', ru: 'Imtihanat', roles: ['admin', 'teacher'] },
  { tab: 'timetable', en: 'Timetable', ur: 'ٹائم ٹیبل', ru: 'Timetable', roles: ['admin', 'teacher', 'student'] },
  { tab: 'accounts', en: 'Accounts & Ledger', ur: 'اکاؤنٹس', ru: 'Accounts', roles: ['admin'] },
  { tab: 'salaries', en: 'Salaries', ur: 'تنخواہیں', ru: 'Tankhwah', roles: ['admin'] },
  { tab: 'store', en: 'Campus Store POS', ur: 'کیمپس اسٹور', ru: 'Campus Store', roles: ['admin'] },
  { tab: 'transport', en: 'Transport', ur: 'ٹرانسپورٹ', ru: 'Transport', roles: ['admin'] },
  { tab: 'family_accounts', en: 'Family Accounts', ur: 'فیملی کھاتہ', ru: 'Family Khata', roles: ['admin'] },
  { tab: 'certificates', en: 'Certificates & Date Sheet', ur: 'سرٹیفکیٹس', ru: 'Certificates', roles: ['admin'] },
  { tab: 'communications', en: 'Diary, SMS & Notices', ur: 'ڈائری و نوٹس', ru: 'Diary o Notices', roles: ['admin'] },
  { tab: 'hifz', en: 'Sabaq Diary', ur: 'سبق ڈائری', ru: 'Sabaq Diary', roles: ['admin', 'teacher'] },
  { tab: 'reports', en: 'Reports', ur: 'رپورٹس', ru: 'Reports', roles: ['admin'] },
  { tab: 'advanced', en: 'Advanced Center', ur: 'ایڈوانسڈ سینٹر', ru: 'Advanced Center', roles: ['admin'] },
  { tab: 'settings', en: 'Settings & ID Cards', ur: 'سیٹنگز', ru: 'Settings', roles: ['admin'] },
  { tab: 'student_portal', en: 'My Academic Desk', ur: 'میرا تعلیمی ڈیسک', ru: 'Mera Taleemi Desk', roles: ['student'] },
  { tab: 'teacher_portal', en: 'Teacher Portal', ur: 'ٹیچر پورٹل', ru: 'Teacher Portal', roles: ['teacher'] },
];

interface TopbarProps {
  title: string;
  subtitle?: string;
  currentUser: User;
  onOpenMobileMenu: () => void;
  onLogout?: () => void;
  currentTab?: string;
  onNavigate?: (tab: string, focus?: DirectoryFocus) => void;
  logoUrl?: string;
  schoolName?: string;
  settings?: MadrasaSettings;
  campuses?: import('../../types').Campus[];
  selectedCampusId?: string;
  onSelectCampus?: (id: string) => void;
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
  campuses = [],
  selectedCampusId = 'all',
  onSelectCampus,
}) => {
  const { hijri, gregorian } = getTodayHijriDate();
  const { isDark, toggleTheme } = useTheme();
  const { language } = useLanguage();
  const isEn = language === 'en';
  const isRu = language === 'ru';
  // D20: Urdu mode shows Urdu-formatted dates (Urdu month names + numerals).
  const isUrduScript = language === 'ur' || language === 'ps' || language === 'ar';
  const displayDates = React.useMemo(() => {
    if (!isUrduScript) return { hijri, gregorian };
    try {
      const now = new Date();
      const urGregorian = new Intl.DateTimeFormat('ur-PK', {
        timeZone: 'Asia/Karachi',
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(now);
      const urHijri = new Intl.DateTimeFormat('ur-PK-u-ca-islamic-umalqura', {
        timeZone: 'Asia/Karachi',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(now);
      return { hijri: urHijri, gregorian: urGregorian };
    } catch {
      return { hijri, gregorian };
    }
  }, [isUrduScript, hijri, gregorian]);

  // Global search (Ctrl+K): modules + students/teachers by name or ID.
  const [searchQuery, setSearchQuery] = React.useState('');
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = React.useState(false);
  const [activeHit, setActiveHit] = React.useState(0);
  const searchInputRef = React.useRef<HTMLInputElement>(null);
  const searchWrapRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setMobileSearchOpen(true);
        setTimeout(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }, 50);
        setSearchOpen(true);
      }
    };
    const onDocClick = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) setSearchOpen(false);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDocClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDocClick);
    };
  }, []);

  const searchHits = React.useMemo<SearchHit[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const hits: SearchHit[] = [];
    for (const m of MODULE_INDEX) {
      if (!m.roles.includes(currentUser.role)) continue;
      const label = isRu ? m.ru : isEn ? m.en : m.ur;
      if (m.en.toLowerCase().includes(q) || m.ru.toLowerCase().includes(q) || label.toLowerCase().includes(q)) {
        hits.push({ kind: 'module', tab: m.tab, title: label, subtitle: isEn || isRu ? 'Module' : 'ماڈیول' });
      }
    }
    if (currentUser.role !== 'student') {
      const classes = dataService.getClasses();
      for (const s of dataService.getStudents()) {
        if (
          s.fullName.toLowerCase().includes(q) ||
          (s.fullNameUrdu || '').includes(searchQuery.trim()) ||
          s.admissionNo.toLowerCase().includes(q) ||
          (s.fatherName || '').toLowerCase().includes(q)
        ) {
          hits.push({
            kind: 'student',
            tab: 'students',
            title: s.fullName,
            subtitle: `${s.admissionNo} · ${classes.find((c) => c.id === s.classId)?.name || ''}`,
            focus: { kind: 'student', id: s.id, query: s.admissionNo },
          });
        }
        if (hits.length >= 12) break;
      }
      if (currentUser.role === 'admin') {
        for (const t of dataService.getTeachers()) {
          if (t.fullName.toLowerCase().includes(q) || (t.username || '').toLowerCase().includes(q) || (t.employeeNo || '').toLowerCase().includes(q)) {
            hits.push({ kind: 'teacher', tab: 'teachers', title: t.fullName, subtitle: t.designation || (isEn || isRu ? 'Teacher' : 'استاد'), focus: { kind: 'teacher', id: t.id, query: t.username || t.fullName } });
          }
          if (hits.length >= 12) break;
        }
      }
    }
    return hits.slice(0, 12);
  }, [searchQuery, currentUser.role, isEn, isRu]);

  const goToHit = (hit: SearchHit) => {
    onNavigate?.(hit.tab, hit.focus);
    setSearchOpen(false);
    setSearchQuery('');
    searchInputRef.current?.blur();
  };

  return (
    <header className="no-print sticky top-0 z-20 w-full bg-white/95 dark:bg-[#061412]/95 border-b border-stone-200/80 dark:border-emerald-950/80 backdrop-blur-sm px-3 sm:px-4 lg:px-8 py-3 flex flex-nowrap sm:flex-wrap items-center justify-between gap-2 sm:gap-4 transition-colors shadow-2xs">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <button
          onClick={onOpenMobileMenu}
          className="md:hidden p-2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-emerald-950/60 focus:outline-none cursor-pointer" aria-label={isEn || isRu ? "Open menu" : "مینیو کھولیں"}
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

        {/* Campus switcher (only when the school runs more than one campus) */}
        {campuses.filter((c) => c.isActive !== false).length > 1 && onSelectCampus && (
          <>
          <select
            value={selectedCampusId}
            onChange={(e) => onSelectCampus(e.target.value)}
            aria-label={isEn ? 'Select campus' : 'کیمپس منتخب کریں'}
            className="text-xs font-black bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 rounded-xl px-2.5 py-2 cursor-pointer max-w-[150px]"
          >
            <option value="all">{isEn ? 'All Campuses' : 'تمام کیمپس'}</option>
            {campuses.filter((c) => c.isActive !== false).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <InlineAdd kind="campus" label="+ Campus" onCreated={(c) => onSelectCampus(c.id)} />
          </>
        )}

        <div className="min-w-0">
          {/* Mobile: single-line truncated title so the header stays one
              row tall; wrapping allowed from sm up (D20 intent kept). */}
          <h1 className="text-sm sm:text-lg xl:text-xl font-black tracking-tight text-stone-900 dark:text-[#9CFFE3] font-serif drop-shadow-xs leading-snug truncate sm:whitespace-normal sm:break-words max-w-[150px] sm:max-w-[260px] lg:max-w-[320px] xl:max-w-none">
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
            <UserCheck className="h-4 w-4 text-stone-500 dark:text-stone-400" />
            <span>{currentUser.fullName} ({currentUser.role})</span>
          </div>
        )}
      </div>

      {/* Global search */}
      <div ref={searchWrapRef} className={`relative order-3 w-full sm:order-none sm:w-44 lg:w-64 xl:w-80 sm:shrink-0 ${mobileSearchOpen ? "block" : "hidden"} sm:block`}>
        <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400 dark:text-stone-500 pointer-events-none" />
        <input
          ref={searchInputRef}
          type="search"
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setSearchOpen(true);
            setActiveHit(0);
          }}
          onFocus={() => setSearchOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActiveHit((i) => Math.min(i + 1, searchHits.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveHit((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter' && searchHits[activeHit]) {
              e.preventDefault();
              goToHit(searchHits[activeHit]);
            } else if (e.key === 'Escape') {
              setSearchOpen(false);
              searchInputRef.current?.blur();
            }
          }}
          placeholder={isRu ? 'Talash karen… (Ctrl+K)' : isEn ? 'Search students, modules… (Ctrl+K)' : 'تلاش کریں… (Ctrl+K)'}
          aria-label={isEn || isRu ? 'Global search' : 'عمومی تلاش'}
          className="w-full text-xs font-semibold bg-stone-100/90 dark:bg-emerald-950/40 border border-stone-200/80 dark:border-emerald-900/60 rounded-2xl ps-9 pe-3 py-2.5 text-stone-800 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#071916] transition-all"
        />
        {searchOpen && searchQuery.trim().length >= 2 && (
          <div className="absolute end-0 top-full mt-2 w-80 max-w-[85vw] rounded-2xl bg-white dark:bg-[#071916] border border-stone-200 dark:border-emerald-900/70 shadow-2xl overflow-hidden z-40">
            {searchHits.length === 0 ? (
              <p className="px-4 py-3 text-xs font-semibold text-stone-400">
                {isRu ? 'Koi nateeja nahi mila' : isEn ? 'No results found' : 'کوئی نتیجہ نہیں ملا'}
              </p>
            ) : (
              <ul role="listbox" className="max-h-80 overflow-y-auto py-1.5">
                {searchHits.map((hit, i) => (
                  <li key={`${hit.kind}-${hit.tab}-${hit.title}-${i}`}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={i === activeHit}
                      onMouseEnter={() => setActiveHit(i)}
                      onClick={() => goToHit(hit)}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2 text-start cursor-pointer transition-colors ${
                        i === activeHit ? 'bg-emerald-50 dark:bg-emerald-950/60' : ''
                      }`}
                    >
                      {hit.kind === 'module' ? (
                        <LayoutGrid className="h-4 w-4 text-emerald-600 dark:text-[#39FFC8] shrink-0" />
                      ) : hit.kind === 'teacher' ? (
                        <GraduationCap className="h-4 w-4 text-teal-600 dark:text-teal-300 shrink-0" />
                      ) : (
                        <Users className="h-4 w-4 text-sky-600 dark:text-sky-300 shrink-0" />
                      )}
                      <span className="min-w-0">
                        <span className="block text-xs font-bold text-stone-800 dark:text-stone-100 truncate">{hit.title}</span>
                        <span className="block text-[10px] font-semibold text-stone-400 truncate">{hit.subtitle}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 sm:gap-4 shrink-0">
        {/* Islamic & Gregorian Date Display Capsule */}
        <div className="hidden md:flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-gradient-to-r from-emerald-50 via-teal-50 to-amber-50/50 dark:from-emerald-950/60 dark:via-teal-950/50 dark:to-stone-900/60 border border-emerald-300/70 dark:border-emerald-500/30 text-xs text-emerald-900 dark:text-[#39FFC8] shadow-xs">
          <Calendar className="h-3.5 w-3.5 text-emerald-600 dark:text-[#39FFC8] shrink-0" />
          <span className="font-bold">{displayDates.hijri}</span>
          <span className="text-emerald-400 dark:text-emerald-600">•</span>
          <span className="text-stone-600 dark:text-stone-300 text-[11px] font-sans">{displayDates.gregorian}</span>
        </div>

        {/* Mobile search toggle (search field expands to a full-width row) */}
        <button
          type="button"
          onClick={() => {
            setMobileSearchOpen((v) => !v);
            setTimeout(() => searchInputRef.current?.focus(), 50);
          }}
          aria-label={isEn || isRu ? 'Search' : 'تلاش'}
          aria-expanded={mobileSearchOpen}
          className="sm:hidden p-2.5 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-stone-100/80 dark:bg-emerald-950/40 border border-stone-200/80 dark:border-emerald-900/60 text-stone-700 dark:text-stone-200 transition-all cursor-pointer"
        >
          <Search className="h-4.5 w-4.5" />
        </button>

        {/* Topbar Quick AI Assistant Button */}
        {settings?.enableAiTopbarButton !== false && (
          <button
            type="button"
            onClick={() => {
              window.dispatchEvent(new CustomEvent('open_school_ai'));
            }}
            className="group relative flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-h-[40px] rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-900/20 hover:shadow-emerald-500/40 hover:scale-105 active:scale-95 transition-all cursor-pointer border border-emerald-400/40 shrink-0"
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
              className="hidden sm:flex p-2 min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:shadow-[0_0_12px_rgba(244,63,94,0.3)] transition-all ms-1 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
