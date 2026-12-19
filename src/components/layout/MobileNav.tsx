import React from 'react';
import { LayoutDashboard, Users, CheckSquare, BookOpenCheck, BadgeDollarSign, FileText } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { Role } from '../../types';
import { dataService } from '../../services/dataService';

interface MobileNavProps {
  currentTab: string;
  onTabChange: (tab: string) => void;
  role: Role;
}

export const MobileNav: React.FC<MobileNavProps> = ({ currentTab, onTabChange, role }) => {
  const { t, language } = useLanguage();
  const isEn = language === 'en';
  const settings = dataService.getSettings();
  const showMadrasa = settings.enableMadrasaFeatures === true || settings.instituteMode === 'madrasa' || settings.instituteMode === 'hybrid';

  const items = role === 'student'
    ? [
        { id: 'student_portal', label: isEn ? 'My Portal' : 'میرا پورٹل', icon: LayoutDashboard },
        { id: 'timetable', label: isEn ? 'Class Timetable' : 'کلاس ٹائم ٹیبل', icon: CheckSquare },
      ]
    : role === 'teacher'
    ? [
        { id: 'teacher_portal', label: isEn ? 'Teacher Desk' : 'ٹیچر پورٹل', icon: LayoutDashboard },
        { id: 'students', label: isEn ? 'My Students' : t('MyStudents'), icon: Users },
        { id: 'attendance', label: isEn ? 'Attendance' : t('MarkAttendance'), icon: CheckSquare },
        { id: 'timetable', label: isEn ? 'My Timetable' : 'میرا ٹائم ٹیبل', icon: BookOpenCheck },
        { id: 'exams', label: isEn ? 'Exam Marks' : t('MarksEntry'), icon: FileText },
      ]
    : [
        { id: 'dashboard', label: t('Dashboard'), icon: LayoutDashboard },
        { id: 'students', label: t('Students'), icon: Users },
        { id: 'attendance', label: t('Attendance'), icon: CheckSquare },
        showMadrasa
          ? { id: 'hifz', label: t('SabaqEntry'), icon: BookOpenCheck }
          : { id: 'exams', label: isEn ? 'Exams' : 'امتحانات', icon: FileText },
        { id: 'fees', label: t('Fees'), icon: BadgeDollarSign },
      ];

  return (
    <nav aria-label={isEn ? "Primary" : "بنیادی مینیو"} className="no-print md:hidden fixed bottom-[max(0.5rem,env(safe-area-inset-bottom))] inset-x-3 z-40 bg-white/95 dark:bg-[#061412]/95 border border-stone-200/90 dark:border-emerald-500/30 backdrop-blur-sm px-2 py-2 rounded-2xl shadow-[0_8px_30px_rgba(0,0,0,0.18)]">
      <div className="flex items-center justify-around">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = currentTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onTabChange(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-1 py-1.5 px-3 min-h-[48px] min-w-[52px] rounded-xl transition-all duration-200 cursor-pointer relative ${
                isActive
                  ? 'text-emerald-700 dark:text-[#39FFC8] font-black'
                  : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-[#9CFFE3]'
              }`}
            >
              {/* Active Neon Aura Pill */}
              <div
                className={`p-1.5 rounded-xl transition-all duration-200 ${
                  isActive
                    ? 'bg-gradient-to-tr from-[#0A6B63] to-teal-500 text-white dark:bg-gradient-to-tr dark:from-emerald-950 dark:to-teal-900 dark:text-[#39FFC8] dark:border dark:border-[#39FFC8]/50 shadow-md dark:shadow-[0_0_15px_rgba(57,255,200,0.35)] scale-105'
                    : 'text-stone-400'
                }`}
              >
                <Icon className="h-5 w-5" />
              </div>
              <span className="text-[11px] font-bold leading-none tracking-tight">{item.label}</span>
              {isActive && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-[#39FFC8] shadow-[0_0_8px_#39FFC8] mt-0.5" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
