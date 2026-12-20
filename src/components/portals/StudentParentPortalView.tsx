import React, { useState, useMemo, useEffect } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { dataService } from '../../services/dataService';
import { portalAdvanceCreditLabel } from '../../services/feeEngine';
import { buildReportCard, resultPct } from '../../services/advancedAnalytics';
import { recomputeResult, rankForStudent, gradeLabel, gradeForPercentage } from '../../services/examEngine';
import { Student, StudentFee, AttendanceRecord, Result, StudentProgress, ChallanConfig, Exam, SchoolNotice, TimetablePeriod, HomeworkDiaryEntry, ExamDatesheetItem, SyllabusTopic } from '../../types';
import { DmcCertificateModal } from '../print/DmcCertificateModal';
import { SlipHeader } from '../print/SlipHeader';
import { formatCurrency } from '../../utils/formatters';
import {
  dedupedAttendanceStats,
  filterNoticesForStudent,
  computeClassRank,
  latestResultForStudent,
  dmcRowsForResult,
  syllabusProgress,
  feeDueStatus,
} from './portalLogic';
import { 
  GraduationCap, Calendar, CreditCard, Award, BookOpen, 
  Printer, CheckCircle2, Clock, Download, FileText, 
  Sparkles, AlertCircle, Building2, User, Phone, Check, X,
  Bell, CheckSquare, CalendarDays, ShieldCheck, QrCode, MapPin
} from 'lucide-react';

// Sunday included: a Sunday period must not silently vanish from the week.
const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

/** Canonical grade scale — the exam engine's 85/75/65/50 bands.
 * (This used to be a local copy with shifted letters: 85->A,
 * 50->D, so the portal disagreed with the DMC.) */
function gradeLetter(pct: number): string {
  return gradeForPercentage(pct);
}

export const StudentParentPortalView: React.FC = () => {
  const { language, t } = useLanguage();
  const isEn = language === 'en';
  const [refreshTick, setRefreshTick] = useState(0);
  useEffect(() => {
    const sync = () => setRefreshTick(v => v + 1);
    window.addEventListener('madrasa_db_ready', sync);
    window.addEventListener('madrasa_data_updated', sync);
    return () => {
      window.removeEventListener('madrasa_db_ready', sync);
      window.removeEventListener('madrasa_data_updated', sync);
    };
  }, []);
  const settings = dataService.getSettings();
  const students = dataService.getStudents();
  const classes = dataService.getClasses();
  const challanConfig = dataService.getChallanConfig();
  const currentUser = dataService.getCurrentUser();
  const isStudentRole = currentUser?.role === 'student';

  // Active selected student. SECURITY (Group C): a student login is hard
  // locked to its own record, derived from the session on every render —
  // never from switchable state — with NO fallback to another student.
  // (Previously `students.find(...) || students[0]` could show the first
  // student's fees/results to a different logged-in student.)
  const lockedStudentId = isStudentRole ? currentUser?.studentId : undefined;
  const [selectedStudentId, setSelectedStudentId] = useState<number>(() => students[0]?.id || 1);
  const activeStudentId = lockedStudentId ?? selectedStudentId;

  const activeStudent = useMemo(() => {
    const found = students.find(s => s.id === activeStudentId);
    if (found) return found;
    return isStudentRole ? undefined : students[0];
  }, [students, activeStudentId, isStudentRole]);

  const studentClass = useMemo(() => {
    return classes.find(c => c.id === activeStudent?.classId);
  }, [classes, activeStudent]);

  // Tabs: default is 'timetable' as requested by user
  const [activePortalTab, setActivePortalTab] = useState<'timetable' | 'syllabus' | 'diary' | 'datesheet' | 'overview' | 'exams' | 'dmc' | 'fees' | 'notices'>('timetable');

  // Student Attendance
  const studentAttendance = useMemo(() => {
    return dataService.getAttendance().filter(a => a.studentId === activeStudent?.id);
  }, [activeStudent, refreshTick]);

  // Date-deduped: duplicate marks for one day count once (latest wins).
  const attendanceStats = useMemo(
    () => dedupedAttendanceStats(studentAttendance),
    [studentAttendance]
  );

  // Student Fees
  const studentFees = useMemo(() => {
    return dataService.getFees().filter(f => f.studentId === activeStudent?.id);
  }, [activeStudent, refreshTick]);

  // Same fee contract as Directory/Collect: discounted tuition + transport
  // − advance credit (never the raw gross monthlyFee).
  const feeDetails = useMemo(() => {
    if (!activeStudent) return null;
    return dataService.getStudentEffectiveFeeDetails(activeStudent);
  }, [activeStudent, refreshTick, studentFees]);

  // Student Exam Results & Scheduled Exams
  const studentResults = useMemo(() => {
    return dataService.getResults().filter(r => r.studentId === activeStudent?.id);
  }, [activeStudent, refreshTick]);

  // "Upcoming Tests" must not list Completed exams as upcoming.
  const scheduledExams = useMemo(() => {
    return dataService.getExams()
      .filter(e => (!e.classId || e.classId === activeStudent?.classId) && (e.status === 'Scheduled' || e.status === 'Ongoing'))
      .sort((a, b) => (a.examDate || '').localeCompare(b.examDate || ''));
  }, [activeStudent, refreshTick]);

  // Latest result + its exam + real class rank (for the DMC views).
  const latestResult = useMemo(
    () => latestResultForStudent(studentResults, activeStudent?.id ?? -1),
    [studentResults, activeStudent]
  );
  const latestExam = useMemo(
    () => (latestResult ? dataService.getExams().find(e => e.id === latestResult.examId) : undefined),
    [latestResult, refreshTick]
  );
  const latestRank = useMemo(
    () => (latestResult
      ? computeClassRank(
          dataService.getResults(),
          latestResult.examId ?? -1,
          latestResult.studentId,
          students.filter(s => s.classId === activeStudent?.classId).map(s => s.id)
        )
      : undefined),
    [latestResult, students, activeStudent, refreshTick]
  );
  const classSize = useMemo(
    () => students.filter(s => s.classId === activeStudent?.classId).length,
    [students, activeStudent]
  );
  const dmcRows = useMemo(
    () => (latestResult ? dmcRowsForResult(latestResult, latestExam) : []),
    [latestResult, latestExam]
  );
  const dmcTotals = useMemo(() => {
    const total = dmcRows.reduce((s, r) => s + r.max, 0);
    const obtained = dmcRows.reduce((s, r) => s + r.obtained, 0);
    return { total, obtained, pct: total > 0 ? Math.round((obtained / total) * 1000) / 10 : 0 };
  }, [dmcRows]);

  // School Notices — audience-filtered (class/gender), never staff-only ones.
  const schoolNotices = useMemo(() => {
    if (!activeStudent) return [];
    return filterNoticesForStudent(dataService.getSchoolNotices());
  }, [activeStudent, refreshTick]);

  // Class Timetable
  const timetablePeriods = useMemo(() => {
    return dataService.getTimetablePeriods().filter(p => !p.classId || p.classId === activeStudent?.classId);
  }, [activeStudent, refreshTick]);

  // Homework Diary
  const homeworkList = useMemo(() => {
    return dataService.getHomeworkDiary().filter(h => !h.classId || h.classId === activeStudent?.classId);
  }, [activeStudent, refreshTick]);

  // Syllabus & Curriculum Topics for active class
  const syllabusList: SyllabusTopic[] = useMemo(() => {
    return dataService.getSyllabusTopics(activeStudent?.classId);
  }, [activeStudent, refreshTick]);

  // Exam Datesheet
  const datesheetList = useMemo(() => {
    return dataService.getDatesheetItems(undefined, activeStudent?.classId);
  }, [activeStudent, refreshTick]);

  // Modals
  const [activeChallan, setActiveChallan] = useState<StudentFee | null>(null);
  const [isDmcModalOpen, setIsDmcModalOpen] = useState(false);

  // Report card (real subject-wise data for the selected exam)
  const [reportExamId, setReportExamId] = useState<number | undefined>(undefined);
  const examsWithResults = useMemo(() => {
    const ids = new Set(studentResults.map((r) => r.examId));
    return dataService.getExams().filter((e) => ids.has(e.id));
  }, [studentResults, refreshTick]);
  const reportExam =
    examsWithResults.find((e) => e.id === reportExamId) ||
    examsWithResults[examsWithResults.length - 1];
  const reportCard = useMemo(() => {
    if (!activeStudent || !reportExam) return null;
    const classSize = students.filter((s) => s.classId === activeStudent.classId).length;
    return buildReportCard({
      student: activeStudent,
      exam: reportExam,
      results: dataService.getResults(reportExam.id),
      attendance: studentAttendance,
      className: studentClass?.name || activeStudent.className || '—',
      classSize,
    });
  }, [activeStudent, reportExam?.id, studentAttendance, studentClass, students, refreshTick]);
  const reportRank = useMemo(() => {
    if (!activeStudent || !reportExam) return undefined;
    const classResults = dataService
      .getResults(reportExam.id)
      .filter((r) => students.find((s) => s.id === r.studentId)?.classId === activeStudent.classId)
      .sort((a, b) => resultPct(b) - resultPct(a));
    const idx = classResults.findIndex((r) => r.studentId === activeStudent.id);
    return idx >= 0 ? idx + 1 : undefined;
  }, [activeStudent, reportExam?.id, students, refreshTick]);

  // Student login whose record no longer exists: show a plain no-record
  // screen — never another student's portal.
  if (isStudentRole && !activeStudent) {
    return (
      <div className="max-w-lg mx-auto mt-10 p-8 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-sm text-center space-y-3">
        <AlertCircle className="h-10 w-10 text-amber-500 mx-auto" />
        <h3 className="font-black text-stone-900 dark:text-stone-100 text-base">
          {isEn ? 'Student Record Not Found' : 'طالب علم کا ریکارڈ نہیں ملا'}
        </h3>
        <p className="text-xs text-stone-500 dark:text-stone-400">
          {isEn
            ? 'Your login is not linked to an active student record. Please contact the school office to restore access.'
            : 'آپ کا لاگ ان کسی فعال طالب علم ریکارڈ سے منسلک نہیں ہے۔ براہ کرم اسکول آفس سے رابطہ کریں۔'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 w-full max-w-[1920px] mx-auto font-sans pb-16">
      {/* Student Top Profile Header */}
      <div className="preserve-dark bg-gradient-to-r from-teal-950 via-slate-950 to-emerald-950 rounded-3xl p-5 sm:p-6 border border-teal-500/30 shadow-xl relative overflow-hidden">
        {/* Glow ambient aura */}
        <div className="absolute top-0 right-0 w-72 h-72 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div className="flex items-center gap-4">
            {settings.logoUrl && (
              <img loading="lazy" decoding="async"
                src={settings.logoUrl}
                alt="School Logo"
                className="object-contain shrink-0 rounded-xl bg-white/90 p-1"
                style={{ height: `${Math.round(48 * ((settings.logoScale || 100) / 100))}px`, maxWidth: '110px' }}
              />
            )}
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-cyan-600 via-teal-600 to-emerald-600 text-white flex items-center justify-center font-black text-2xl shadow-lg shadow-teal-500/25 shrink-0 border-2 border-emerald-400/40">
              {activeStudent?.fullName.charAt(0) || 'S'}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl sm:text-2xl font-black text-white drop-shadow-sm">
                  {isEn ? activeStudent?.fullName : (activeStudent?.fullNameUrdu || activeStudent?.fullName)}
                </h2>
                <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/30">
                  {isEn ? 'Roll / Admission #' : 'رول نمبر #'} {activeStudent?.admissionNo}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-bold border border-emerald-500/30">
                  {studentClass?.name || '—'}
                </span>
              </div>
              <p className="text-xs text-teal-200/90 mt-1">
                {isEn ? "Father's Name" : 'ولدیت'}: <strong className="text-white">{activeStudent?.fatherName}</strong> • {isEn ? 'Phone' : 'فون'}: <span className="font-mono">{activeStudent?.guardianPhone || activeStudent?.phone || '—'}</span>
              </p>
            </div>
          </div>

          {/* Controls: Print DMC button & Student switcher (if Admin) */}
          <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
            <button
              type="button"
              onClick={() => setIsDmcModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-bold text-xs shadow-md transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer"
            >
              <Award className="h-4 w-4" />
              <span>{isEn ? 'View Official DMC (Transcript)' : 'سرکاری رزلٹ کارڈ (DMC) دیکھیں'}</span>
            </button>

            {!isStudentRole && (
              <div className="flex items-center gap-2 bg-black/40 px-3 py-1.5 rounded-xl border border-stone-700 text-xs">
                <span className="text-stone-400 text-[11px]">{isEn ? 'Switch Student:' : 'طالب علم منتخب کریں:'}</span>
                <select
                  value={activeStudentId}
                  onChange={e => setSelectedStudentId(Number(e.target.value))}
                  className="bg-stone-800 text-white text-xs font-bold focus:outline-none rounded-lg px-2 py-1 cursor-pointer"
                >
                  {students.map(s => (
                    <option key={s.id} value={s.id}>{s.admissionNo}: {s.fullName}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Quick KPI Meters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 mt-4 border-t border-teal-500/20 text-xs text-white relative z-10">
          <div className="p-3 rounded-2xl bg-black/30 border border-teal-500/20 space-y-1">
            <div className="flex justify-between items-center text-[10px] uppercase font-bold text-teal-300">
              <span>{isEn ? 'Attendance Rate' : 'حاضری کا تناسب'}</span>
              <span className="font-mono text-emerald-400">{attendanceStats.rate}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-stone-700 overflow-hidden">
              <div 
                className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 rounded-full"
                style={{ width: `${attendanceStats.rate}%` }}
              />
            </div>
            <span className="text-[10px] text-stone-300 font-mono block">
              {attendanceStats.present} {isEn ? 'Present' : 'حاضر'} / {attendanceStats.absent} {isEn ? 'Absent' : 'غیر حاضر'}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-black/30 border border-teal-500/20">
            <span className="text-teal-300 block text-[10px] uppercase font-bold">{isEn ? 'Monthly Fee' : 'ماہانہ فیس'}</span>
            <span className="text-base font-black text-white font-mono">
              {settings.currency} {(feeDetails ? feeDetails.netDue : activeStudent?.monthlyFee || 0).toLocaleString()}
            </span>
            {feeDetails && (
              <span className="text-[10px] text-stone-300 font-semibold block mt-1 space-y-0.5">
                <span className="flex justify-between"><span>{isEn ? 'Gross fee' : 'مجموعی فیس'}</span><span>{settings.currency} {feeDetails.grossFee.toLocaleString()}</span></span>
                {feeDetails.concessionPct > 0 && (
                  <span className="flex justify-between">
                    <span>{`${isEn ? 'Discount' : 'رعایت'} ${feeDetails.concessionPct}%${feeDetails.concessionReason ? ` (${feeDetails.concessionReason})` : ''}`}</span>
                    <span>−{settings.currency} {(feeDetails.grossFee - feeDetails.discountedTuition).toLocaleString()}</span>
                  </span>
                )}
                <span className="flex justify-between">
                  <span>{isEn ? 'Transport' : 'ٹرانسپورٹ'}</span>
                  <span>{feeDetails.transportFee > 0 ? `+${settings.currency} ${feeDetails.transportFee.toLocaleString()}` : (isEn ? '— Not opted' : '— نہیں لیا')}</span>
                </span>
                <span className="flex justify-between">
                  <span>{isEn ? 'Advance credit' : 'ایڈوانس کریڈٹ'}</span>
                  {/* Round-13: never a dash while credit exists — applied
                      credit shows as a deduction, available credit shows
                      its amount with a next-month note. */}
                  <span>{portalAdvanceCreditLabel({ creditApplied: feeDetails.creditApplied, creditAvailable: feeDetails.advanceCreditAvailable, currency: settings.currency, isEn })}</span>
                </span>
                <span className="flex justify-between font-black text-white border-t border-teal-500/20 pt-0.5"><span>{isEn ? 'Net payable' : 'قابل ادا'}</span><span>{settings.currency} {feeDetails.netDue.toLocaleString()}</span></span>
              </span>
            )}
            {feeDetails && feeDetails.remainingBalance > 0 && (
              <span className="text-[10px] text-amber-300 font-bold block">
                {isEn ? 'Remaining' : 'باقی'}: {settings.currency} {feeDetails.remainingBalance.toLocaleString()}
              </span>
            )}
            {(activeStudent?.feeConcessionPct ?? 0) > 0 && (
              <span className="text-[10px] text-emerald-400 font-bold block">
                {activeStudent?.feeConcessionPct ?? 0}% {isEn ? 'Concession' : 'رعایت'}
              </span>
            )}
          </div>

          <div className="p-3 rounded-2xl bg-black/30 border border-teal-500/20">
            <span className="text-teal-300 block text-[10px] uppercase font-bold">{isEn ? 'Academic Exams' : 'امتحانی نمبرات'}</span>
            <span className="text-base font-black text-cyan-300 font-mono">
              {studentResults.length} {isEn ? 'Recorded' : 'درج شدہ'}
            </span>
            <span className="text-[10px] text-stone-300 block">
              {latestResult
                ? (isEn ? 'DMC Transcript Ready' : 'ڈی ایم سی تیار ہے')
                : (isEn ? 'No result recorded yet' : 'ابھی کوئی رزلٹ درج نہیں')}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-black/30 border border-teal-500/20">
            <span className="text-teal-300 block text-[10px] uppercase font-bold">{isEn ? 'Active Status' : 'حیثیت'}</span>
            <span className="text-xs font-black text-emerald-400 font-mono flex items-center gap-1 mt-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {activeStudent?.status || 'Regular Active'}
            </span>
          </div>
        </div>
      </div>

      {/* Navigation Pills Bar */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {[
          { id: 'timetable', label: isEn ? '⏰ Class Timetable' : '⏰ کلاس ٹائم ٹیبل', icon: Clock },
          { id: 'syllabus', label: isEn ? '📚 Class Syllabus' : '📚 نصاب و ابواب', icon: BookOpen },
          { id: 'diary', label: isEn ? '📖 Homework Diary' : '📖 ہوم ورک ڈائری', icon: BookOpen },
          { id: 'datesheet', label: isEn ? '📅 Exam Datesheet' : '📅 امتحانی ڈیٹ شیٹ', icon: CalendarDays },
          { id: 'overview', label: isEn ? '📊 Attendance & Summary' : '📊 حاضری و جائزہ', icon: CheckSquare },
          { id: 'exams', label: isEn ? '📝 Upcoming Tests' : '📝 امتحانی ٹیسٹ', icon: FileText },
          { id: 'dmc', label: isEn ? '🏆 Official DMC Result' : '🏆 آفیشل ڈی ایم سی رزلٹ', icon: Award },
          { id: 'fees', label: isEn ? '💳 Fee Challans & Receipts' : '💳 فیس چالان و رسیدیں', icon: CreditCard },
          { id: 'notices', label: isEn ? '📢 Notices & Activities' : '📢 نوٹس بورڈ و سرگرمیاں', icon: Bell },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActivePortalTab(tab.id as any)}
            className={`px-4 py-2.5 rounded-2xl text-xs font-bold shrink-0 transition-all cursor-pointer flex items-center gap-2 ${
              activePortalTab === tab.id
                ? 'bg-emerald-600 text-white shadow-md'
                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-800 hover:bg-stone-100 dark:hover:bg-stone-800'
            }`}
          >
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* TAB: CLASS SYLLABUS & CURRICULUM */}
      {activePortalTab === 'syllabus' && (
        <div className="bg-white dark:bg-stone-900 rounded-3xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
            <div>
              <h3 className="font-bold text-stone-900 dark:text-stone-100 text-base flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-emerald-600" />
                <span>{isEn ? 'Class Syllabus & Curriculum Coverage' : 'کلاس کا نصاب اور مکمل شدہ اسباق'}</span>
              </h3>
              <p className="text-xs text-stone-600 dark:text-stone-400">
                {isEn ? 'Subject-wise chapters, completed lectures, and target schedule for your class' : 'آپ کی کلاس کے مضامین، ابواب اور لیکچرز کی موجودہ پیش رفت'}
              </p>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-mono">
              {syllabusList.length} {isEn ? 'Topics' : 'موضوعات'}
            </span>
          </div>

          {syllabusList.length === 0 ? (
            <p className="text-center py-8 text-stone-500 dark:text-stone-400 text-xs italic">
              {isEn ? 'No syllabus topics uploaded for this class yet.' : 'اس کلاس کے لیے ابھی کوئی نصاب شامل نہیں کیا گیا۔'}
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {syllabusList.map((topic) => {
                // No invented denominator: 0 total lectures → 0% with a
                // "not set" note instead of pretending there are 10.
                const { completed: comp, total, pct } = syllabusProgress(topic);
                return (
                  <div
                    key={topic.id}
                    className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 flex flex-col justify-between space-y-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
                          {topic.subject} • {topic.chapterNo}
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          topic.status === 'Completed'
                            ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                        }`}>
                          {topic.status}
                        </span>
                      </div>
                      <h4 className="font-bold text-stone-900 dark:text-stone-100 text-sm">
                        {topic.title}
                      </h4>
                      {topic.notes && (
                        <p className="text-[11px] text-stone-500 dark:text-stone-400 italic">"{topic.notes}"</p>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[11px] text-stone-500 dark:text-stone-400 font-mono">
                        <span>{total > 0 ? `Lectures: ${comp}/${total}` : (isEn ? 'Lecture plan not set' : 'لیکچر پلان مقرر نہیں')}</span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">{pct}%</span>
                      </div>
                      <div className="w-full bg-stone-200 dark:bg-stone-700 h-2 rounded-full overflow-hidden">
                        <div className="bg-emerald-500 h-full rounded-full transition-all" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="pt-1 flex justify-between text-[10px] text-stone-400">
                        <span>{topic.teacherName ? `Teacher: ${topic.teacherName}` : ''}</span>
                        <span>Target: {topic.targetCompletionDate || 'Open'}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: HOMEWORK DIARY */}
      {activePortalTab === 'diary' && (
        <div className="bg-white dark:bg-stone-900 rounded-3xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
            <div>
              <h3 className="font-bold text-stone-900 dark:text-stone-100 text-base flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-teal-600" />
                <span>{isEn ? 'Daily Homework & Study Diary' : 'روزانہ ہوم ورک و تعلیمی ڈائری'}</span>
              </h3>
              <p className="text-xs text-stone-600 dark:text-stone-400">
                {isEn ? 'Subject assignments, chapters, and submission due dates assigned by class faculty' : 'اساتذہ کی طرف سے تفویض کردہ روزانہ کا تعلیمی کام اور جمع کرانے کی تاریخ'}
              </p>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300 font-mono">
              {homeworkList.length} Tasks
            </span>
          </div>

          {homeworkList.length === 0 ? (
            <p className="text-center py-8 text-stone-500 dark:text-stone-400 text-xs italic">
              {isEn ? 'No pending homework diary entries for your class today.' : 'آج کے لیے کوئی ہوم ورک ڈائری موجود نہیں ہے۔'}
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {homeworkList.map((hw) => (
                <div
                  key={hw.id}
                  className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 flex flex-col justify-between space-y-3"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-300">
                        {hw.subjectName}
                      </span>
                      <span className="text-[10px] text-rose-500 font-bold font-mono">
                        Due: {hw.submissionDate}
                      </span>
                    </div>
                    <h4 className="font-bold text-stone-900 dark:text-stone-100 text-sm mt-2">
                      {hw.chapterTopic}
                    </h4>
                    <p className="text-xs text-stone-600 dark:text-stone-300 mt-1 bg-white dark:bg-stone-900 p-3 rounded-xl border border-stone-200 dark:border-stone-800">
                      {hw.homeworkText}
                    </p>
                    {hw.homeworkTextUrdu && (
                      <p className="text-xs text-stone-400 mt-1 font-urdu text-right" dir="rtl">
                        {hw.homeworkTextUrdu}
                      </p>
                    )}
                  </div>
                  <div className="pt-2 border-t border-stone-200 dark:border-stone-700 flex items-center justify-between text-[10px] text-stone-400">
                    <span>Teacher: {hw.teacherName}</span>
                    <span>Assigned: {hw.dateAssigned}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: EXAM DATESHEET */}
      {activePortalTab === 'datesheet' && (
        <div className="bg-white dark:bg-stone-900 rounded-3xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-100 dark:border-stone-800">
            <div>
              <h3 className="font-bold text-stone-900 dark:text-stone-100 text-base flex items-center gap-2">
                <CalendarDays className="h-5 w-5 text-indigo-600" />
                <span>{isEn ? 'Official Class Examination Datesheet' : 'سرکاری امتحانی ڈیٹ شیٹ'}</span>
              </h3>
              <p className="text-xs text-stone-600 dark:text-stone-400">
                {isEn ? 'Upcoming examination dates, start/end timings, exam halls, and invigilator details' : 'آئندہ امتحانات، اوقات، امتحانی ہال و نگران اساتذہ کا شیڈول'}
              </p>
            </div>
            <button
              onClick={() => window.print()}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md cursor-pointer self-start sm:self-auto"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isEn ? 'Print Datesheet' : 'ڈیٹ شیٹ پرنٹ کریں'}</span>
            </button>
          </div>

          {datesheetList.length === 0 ? (
            <p className="text-center py-8 text-stone-500 dark:text-stone-400 text-xs italic">
              {isEn ? 'No datesheet items published for your class yet.' : 'اس کلاس کے لیے ڈیٹ شیٹ ابھی جاری نہیں کی گئی۔'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-xs text-left">
                <thead className="bg-stone-100 dark:bg-stone-800/80 font-bold text-stone-700 dark:text-stone-300 uppercase">
                  <tr>
                    <th className="py-2.5 px-3">Date & Day</th>
                    <th className="py-2.5 px-3">Subject</th>
                    <th className="py-2.5 px-3">Timing</th>
                    <th className="py-2.5 px-3">Exam Hall</th>
                    <th className="py-2.5 px-3">Invigilator</th>
                    <th className="py-2.5 px-3">Syllabus Scope</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {datesheetList.map((item) => (
                    <tr key={item.id} className="hover:bg-stone-50 dark:hover:bg-stone-800/50">
                      <td className="py-3 px-3 font-bold text-stone-900 dark:text-stone-100">
                        {item.examDate}
                        <span className="block text-[10px] text-stone-400 font-normal">{item.dayOfWeek}</span>
                      </td>
                      <td className="py-3 px-3 font-bold text-indigo-600 dark:text-indigo-400">{(item as any).subjectName || (item as any).subject}</td>
                      <td className="py-3 px-3 font-mono">{item.startTime} - {item.endTime}</td>
                      <td className="py-3 px-3">{item.roomNo}</td>
                      <td className="py-3 px-3 text-stone-500">{item.invigilatorName}</td>
                      <td className="py-3 px-3 text-stone-600 dark:text-stone-300 max-w-xs">{item.syllabusCoverage}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 1: OVERVIEW & ATTENDANCE */}
      {activePortalTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Detailed Attendance Record */}
          <div className="bg-white dark:bg-stone-900 rounded-3xl p-5 border border-stone-200 dark:border-stone-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
              <h3 className="font-bold text-stone-900 dark:text-stone-100 text-sm flex items-center gap-2">
                <CheckSquare className="h-4 w-4 text-emerald-600" />
                <span>{isEn ? 'Monthly Attendance History' : 'ماہانہ حاضری ریکارڈ'}</span>
              </h3>
              <span className="text-xs font-mono font-bold text-emerald-600">
                {attendanceStats.rate}% {isEn ? 'Overall Rate' : 'مجموعی حاضری'}
              </span>
            </div>

            {studentAttendance.length === 0 ? (
              <p className="text-center py-8 text-stone-500 dark:text-stone-400 text-xs italic">
                {isEn ? 'No daily attendance marked for this student yet.' : 'اس طالب علم کی حاضری ابھی ریکارڈ پر موجود نہیں ہے۔'}
              </p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {studentAttendance.map((rec) => (
                  <div
                    key={rec.id}
                    className="p-3 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700/60 flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className={`w-2.5 h-2.5 rounded-full ${
                        rec.status === 'Present' ? 'bg-emerald-500' : rec.status === 'Absent' ? 'bg-rose-500' : 'bg-amber-500'
                      }`} />
                      <span className="font-mono font-bold text-stone-800 dark:text-stone-200">{rec.date}</span>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      rec.status === 'Present'
                        ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300'
                        : rec.status === 'Absent'
                        ? 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-300'
                        : 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300'
                    }`}>
                      {rec.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quick Notice Board Snapshot */}
          <div className="bg-white dark:bg-stone-900 rounded-3xl p-5 border border-stone-200 dark:border-stone-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
              <h3 className="font-bold text-stone-900 dark:text-stone-100 text-sm flex items-center gap-2">
                <Bell className="h-4 w-4 text-amber-500" />
                <span>{isEn ? 'Latest School Announcements' : 'تازہ ترین اسکول نوٹسز'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setActivePortalTab('notices')}
                className="text-xs text-emerald-600 hover:underline font-bold"
              >
                {isEn ? 'View All' : 'سب دیکھیں'}
              </button>
            </div>

            <div className="space-y-3">
              {schoolNotices.slice(0, 3).map((notice) => (
                <div
                  key={notice.id}
                  className="p-3.5 rounded-2xl bg-amber-50/50 dark:bg-stone-800/60 border border-amber-200/60 dark:border-stone-700 space-y-1 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-stone-900 dark:text-stone-100">
                      {isEn ? notice.title : (notice.titleUrdu || notice.title)}
                    </span>
                    <span className="text-[10px] font-mono text-stone-400">{notice.date}</span>
                  </div>
                  <p className="text-[11px] text-stone-600 dark:text-stone-400 line-clamp-2">
                    {isEn ? notice.content : (notice.contentUrdu || notice.content)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: UPCOMING EXAMS & DATESHEET */}
      {activePortalTab === 'exams' && (
        <div className="bg-white dark:bg-stone-900 rounded-3xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
            <div>
              <h3 className="font-bold text-stone-900 dark:text-stone-100 text-base flex items-center gap-2">
                <CalendarDays className="h-5 w-5 text-indigo-600" />
                <span>{isEn ? 'Examination Datesheet & Schedule' : 'امتحانی ڈیٹ شیٹ و شیڈول'}</span>
              </h3>
              <p className="text-xs text-stone-600 dark:text-stone-400">{isEn ? 'Upcoming mid-term, final and monthly test schedule for your class' : 'آپ کی کلاس کے ششماہی، سالانہ اور ماہانہ ٹیسٹ کی تفصیلات'}</p>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-mono">
              {scheduledExams.length} Exams
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {scheduledExams.map((exam) => (
              <div
                key={exam.id}
                className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 space-y-3"
              >
                <div className="flex justify-between items-start">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-900 dark:text-indigo-300">
                      {exam.examType}
                    </span>
                    <h4 className="font-bold text-stone-900 dark:text-stone-100 text-sm mt-1">
                      {isEn ? exam.name : (exam.nameUrdu || exam.name)}
                    </h4>
                  </div>
                  <span className="text-xs font-mono font-bold text-stone-500 bg-white dark:bg-stone-900 px-2 py-1 rounded-lg border border-stone-200 dark:border-stone-700">
                    {exam.examDate || 'Scheduled'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-xs font-mono">
                  <div className="p-2 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700">
                    <span className="text-[10px] text-stone-400 block">{isEn ? 'Theory' : 'تحریری'}</span>
                    <span className="font-bold text-stone-800 dark:text-stone-200">{exam.writtenMax}</span>
                  </div>
                  <div className="p-2 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700">
                    <span className="text-[10px] text-stone-400 block">{isEn ? 'Oral' : 'زبانی'}</span>
                    <span className="font-bold text-stone-800 dark:text-stone-200">{exam.oralMax}</span>
                  </div>
                  <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    <span className="text-[10px] block font-bold">{isEn ? 'Total' : 'کل نمبر'}</span>
                    <span className="font-black text-sm">{exam.totalMax}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: OFFICIAL DMC RESULT CARD */}
      {activePortalTab === 'dmc' && (
        <div className="bg-white dark:bg-stone-900 rounded-3xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-100 dark:border-stone-800">
            <div>
              <h3 className="font-black text-stone-900 dark:text-stone-100 text-lg flex items-center gap-2">
                <Award className="h-6 w-6 text-amber-500" />
                <span>{isEn ? 'Official Detailed Marks Certificate (DMC)' : 'تفصیلی تعلیمی رزلٹ کارڈ (DMC)'}</span>
              </h3>
              <p className="text-xs text-stone-600 dark:text-stone-400">{isEn ? 'Verified computerized academic transcript with grading, position and QR code' : 'تصدیق شدہ کمپیوٹرائزڈ ٹرانسکرپٹ مع گریڈنگ، پوزیشن اور کیو آر کوڈ'}</p>
            </div>
            <button
              type="button"
              onClick={() => setIsDmcModalOpen(true)}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
            >
              <Printer className="h-4 w-4" />
              <span>{isEn ? 'Print / Download Report Card (PDF)' : 'رزلٹ کارڈ پرنٹ / PDF ڈاؤن لوڈ'}</span>
            </button>
          </div>

          {/* Report card — real subject-wise marks for the selected exam */}
          <div className="p-4 rounded-2xl bg-amber-50/50 dark:bg-stone-800/50 border border-amber-200 dark:border-stone-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-sm text-stone-900 dark:text-stone-100">
                {studentClass?.name || '—'} • {reportCard ? reportCard.examName : (isEn ? 'No exam result yet' : 'ابھی کوئی نتیجہ نہیں')}
              </span>
              <div className="flex items-center gap-2">
                {examsWithResults.length > 1 && (
                  <select
                    value={reportExam?.id ?? ''}
                    onChange={(e) => setReportExamId(Number(e.target.value))}
                    className="rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-2 py-1.5 text-xs font-bold"
                  >
                    {examsWithResults.map((e) => (
                      <option key={e.id} value={e.id}>{e.name}</option>
                    ))}
                  </select>
                )}
                <span className="px-3 py-1 rounded-full text-xs font-black bg-amber-500 text-white font-mono">
                  {settings.dmcTheme?.replace('_', ' ').toUpperCase() || 'GOLD LUXURY'}
                </span>
              </div>
            </div>

            {!reportCard ? (
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {isEn ? 'No exam result has been recorded for this student yet.' : 'اس طالب علم کا ابھی کوئی امتحانی نتیجہ درج نہیں۔'}
              </p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-xs text-start border-collapse border border-stone-200">
                    <thead>
                      <tr className="bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 font-bold">
                        <th className="p-2 border">{isEn ? 'Subject' : 'مضمون'}</th>
                        <th className="p-2 text-center border">{isEn ? 'Total' : 'کل'}</th>
                        <th className="p-2 text-center border">{isEn ? 'Obtained' : 'حاصل'}</th>
                        <th className="p-2 text-center border">%</th>
                        <th className="p-2 text-center border">{isEn ? 'Grade' : 'گریڈ'}</th>
                        <th className="p-2 text-center border">{isEn ? 'Remark' : 'تبصرہ'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportCard.rows.map((row) => (
                        <tr key={row.subject} className="hover:bg-white dark:hover:bg-stone-800">
                          <td className="p-2 font-bold border">
                            {row.subject}
                            {row.isWeak && (
                              <span className="ms-2 px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 text-[10px] font-black">
                                {isEn ? 'WEAK' : 'کمزور'}
                              </span>
                            )}
                          </td>
                          <td className="p-2 text-center font-mono border">{row.maxMarks}</td>
                          <td className="p-2 text-center font-mono font-black text-emerald-600 border">{row.obtained}</td>
                          <td className="p-2 text-center font-mono border">{row.pct}%</td>
                          <td className="p-2 text-center font-bold border">{row.grade}</td>
                          <td className="p-2 text-center border">{row.remark}</td>
                        </tr>
                      ))}
                      <tr className="bg-stone-100 dark:bg-stone-800 font-black">
                        <td className="p-2 border">{isEn ? 'TOTAL' : 'مجموعہ'}</td>
                        <td className="p-2 text-center font-mono border">{reportCard.totalMax}</td>
                        <td className="p-2 text-center font-mono border">{reportCard.totalObtained}</td>
                        <td className="p-2 text-center font-mono border">{reportCard.percentage}%</td>
                        <td className="p-2 text-center border">{reportCard.grade}</td>
                        <td className="p-2 text-center border">
                          {reportRank ? `${isEn ? 'Position' : 'پوزیشن'} ${reportRank}/${reportCard.classSize}` : '—'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                  <span className="px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300">
                    {isEn ? 'Attendance' : 'حاضری'}: {reportCard.attendance.ratePct}% ({reportCard.attendance.present + reportCard.attendance.late}/{reportCard.attendance.total})
                  </span>
                  {reportCard.weakSubjects.length > 0 && (
                    <span className="px-2.5 py-1 rounded-full bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-300">
                      {isEn ? 'Focus subjects' : 'توجہ طلب مضامین'}: {reportCard.weakSubjects.join(', ')}
                    </span>
                  )}
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-300 italic">“{reportCard.teacherRemarks}”</p>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: FEES & CHALLAN */}
      {activePortalTab === 'fees' && (
        <div className="bg-white dark:bg-stone-900 rounded-3xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
            <div>
              <h3 className="font-bold text-stone-900 dark:text-stone-100 text-base flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-emerald-600" />
                <span>{isEn ? 'Tuition Fee Challans & Vouchers' : 'ماہانہ فیس چالان و واؤچرز'}</span>
              </h3>
              <p className="text-xs text-stone-600 dark:text-stone-400">{isEn ? 'View paid receipts and print 3-part bank deposit challans' : 'ادا شدہ فیس رسیدیں اور 3 کاپی بینک چالان پرنٹ کریں'}</p>
            </div>
          </div>

          {/* Current-period due banner: a parent must see an outstanding
              balance even when no payment record exists yet. */}
          {feeDetails && feeDetails.remainingWithFine > 0 && (
            <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertCircle className="h-4 w-4" />
                {isEn ? 'Outstanding for the current period' : 'موجودہ مہینے کی بقایا رقم'}
                {feeDetails.lateFine > 0 && <span className="font-mono">({isEn ? 'incl. late fine' : 'بشمول لیٹ فائن'} {formatCurrency(feeDetails.lateFine)})</span>}
              </span>
              <span className="font-black font-mono text-rose-700 dark:text-rose-300 text-base">
                {formatCurrency(feeDetails.remainingWithFine)}
              </span>
            </div>
          )}

          <div className="space-y-3">
            {studentFees.length === 0 && (
              <p className="text-center py-6 text-stone-500 dark:text-stone-400 text-xs italic">
                {isEn ? 'No fee payments recorded yet.' : 'ابھی کوئی فیس ادائیگی درج نہیں ہے۔'}
              </p>
            )}
            {studentFees.map(fee => {
              // Real per-period status (was: every fee labeled "Paid").
              const pd = activeStudent
                ? dataService.getStudentEffectiveFeeDetails(activeStudent, fee.periodMonth, fee.periodYear)
                : null;
              const status = pd ? feeDueStatus(pd).status : 'Paid';
              const statusLabel = status === 'Paid'
                ? (isEn ? 'Paid' : 'ادا شدہ')
                : status === 'Partial'
                  ? (isEn ? 'Partially Paid' : 'جزوی ادا')
                  : (isEn ? 'Due' : 'بقایا');
              const statusCls = status === 'Paid'
                ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                : status === 'Partial'
                  ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                  : 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300';
              return (
              <div
                key={fee.id}
                className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-stone-900 dark:text-stone-100 text-sm">{fee.receiptNo}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusCls}`}>
                      {statusLabel} ({fee.paymentMethod || 'Cash'})
                    </span>
                    {pd && pd.remainingWithFine > 0 && (
                      <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 font-mono">
                        {isEn ? 'Remaining' : 'باقی'}: {formatCurrency(pd.remainingWithFine)}
                      </span>
                    )}
                  </div>
                  <div className="text-stone-500 mt-0.5">
                    {isEn ? 'Billing Month' : 'مہینہ'}: {fee.periodMonth}/{fee.periodYear} • {isEn ? 'Date' : 'تاریخ'}: {fee.paymentDate}
                  </div>
                </div>

                <div className="flex items-center gap-3 self-end sm:self-auto">
                  <div className="text-base font-black text-emerald-600 font-mono">
                    {formatCurrency(fee.amountPaid)}
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveChallan(fee)}
                    className="px-3.5 py-1.5 rounded-xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 font-bold hover:bg-stone-100 flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  >
                    <Printer className="h-3.5 w-3.5 text-emerald-600" />
                    <span>{isEn ? 'Print Challan' : 'بینک چالان پرنٹ'}</span>
                  </button>
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 5: NOTICES & ACTIVITIES */}
      {activePortalTab === 'notices' && (
        <div className="bg-white dark:bg-stone-900 rounded-3xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
            <h3 className="font-bold text-stone-900 dark:text-stone-100 text-base flex items-center gap-2">
              <Bell className="h-5 w-5 text-amber-500" />
              <span>{isEn ? 'School Notice Board & Co-Curricular Events' : 'اسکول نوٹس بورڈ و ہم نصابی سرگرمیاں'}</span>
            </h3>
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 font-mono">
              {schoolNotices.length} Notices
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {schoolNotices.map((notice) => (
              <div
                key={notice.id}
                className="p-5 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                    notice.priority === 'high' ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300' : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                  }`}>
                    {notice.category.toUpperCase()}
                  </span>
                  <span className="text-xs font-mono text-stone-400">{notice.date}</span>
                </div>
                <h4 className="font-bold text-stone-900 dark:text-stone-100 text-sm">
                  {isEn ? notice.title : (notice.titleUrdu || notice.title)}
                </h4>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {isEn ? notice.content : (notice.contentUrdu || notice.content)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: TIMETABLE (Weekly Day-by-Day Schedule with Period Timing, Teacher & Room) */}
      {activePortalTab === 'timetable' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-stone-900 rounded-3xl p-5 border border-stone-200 dark:border-stone-800 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-teal-600 to-emerald-500 text-white flex items-center justify-center font-black shadow-md shadow-teal-500/20">
                <Clock className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-black text-stone-900 dark:text-stone-100 text-base flex items-center gap-2">
                  <span>{isEn ? 'Official Class Schedule & Period Timings' : 'کلاس ٹائم ٹیبل و شیڈول پیریڈز'}</span>
                  <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-teal-500/10 text-teal-700 dark:text-teal-300 font-bold border border-teal-500/20">
                    {studentClass?.name || '—'}
                  </span>
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {isEn ? 'Subject periods, room assignments and designated teachers scheduled for your class' : 'آپ کی کلاس کے لیے اساتذہ، مضامین اور اوقات کا تفویض کردہ نظام الاوقات'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-[#39FFC8] border border-emerald-300 dark:border-emerald-700 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-[#39FFC8]" />
                {isEn ? 'Verified Schedule (Read-Only)' : 'تصدیق شدہ شیڈول'}
              </span>
            </div>
          </div>

          <div className="space-y-4">
            {DAYS_OF_WEEK.map(day => {
              const dayPeriods = timetablePeriods
                .filter(p => p.dayOfWeek === day)
                .sort((a, b) => a.periodNumber - b.periodNumber);

              return (
                <div
                  key={day}
                  className="bg-white dark:bg-stone-900 rounded-3xl p-5 border border-stone-200 dark:border-stone-800 shadow-sm space-y-3"
                >
                  <div className="flex items-center justify-between border-b border-stone-100 dark:border-stone-800 pb-2.5">
                    <div className="flex items-center gap-2">
                      <span className="font-black text-sm text-stone-900 dark:text-stone-100">{day}</span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 font-bold">
                        {dayPeriods.length} {isEn ? 'Periods' : 'پیریڈز'}
                      </span>
                    </div>
                  </div>

                  {dayPeriods.length === 0 ? (
                    <div className="text-center py-5 text-stone-400 text-xs italic">
                      {isEn ? `No periods scheduled for ${day}.` : `${day} کا کوئی پیریڈ شیڈول نہیں ہے۔`}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                      {dayPeriods.map(p => (
                        <div
                          key={p.id}
                          className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/70 border border-stone-200 dark:border-stone-700/60 space-y-2 hover:border-teal-500/40 transition-all text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-black text-teal-600 dark:text-teal-400 bg-teal-500/10 px-2 py-0.5 rounded-md text-[10px]">
                              Period {p.periodNumber}
                            </span>
                            <span className="text-[10px] text-stone-400 font-mono flex items-center gap-1">
                              <Clock className="w-3 h-3 text-teal-500" />
                              {p.startTime} - {p.endTime}
                            </span>
                          </div>

                          <div>
                            <h4 className="font-black text-stone-900 dark:text-stone-100 text-sm leading-tight">
                              {p.subjectName}
                            </h4>
                          </div>

                          <div className="pt-2 border-t border-stone-200 dark:border-stone-700/50 flex items-center justify-between text-[10px] text-stone-500 dark:text-stone-400">
                            <span className="flex items-center gap-1 truncate max-w-[120px]" title={p.teacherName}>
                              <User className="w-3 h-3 text-cyan-500 shrink-0" />
                              <strong className="text-stone-700 dark:text-stone-300 truncate">{p.teacherName}</strong>
                            </span>
                            <span className="flex items-center gap-1 font-mono shrink-0">
                              <MapPin className="w-3 h-3 text-amber-500" />
                              {p.roomNo}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Printable Challan Modal (3-Part Bank Slip) */}
      {activeChallan && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white text-stone-900 rounded-3xl p-6 max-w-4xl w-full max-h-[92dvh] overflow-y-auto space-y-4 my-auto">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="font-bold text-base">{isEn ? '3-Part Bank Challan Voucher' : '3 کاپی بینک چالان واؤچر'}</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 bg-emerald-600 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Print' : 'پرنٹ'}</span>
                </button>
                <button type="button" onClick={() => setActiveChallan(null)} className="p-1 rounded-lg text-stone-400 hover:bg-stone-100">
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* 3-Part Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3 bg-stone-50 rounded-2xl border font-mono text-xs">
              {([isEn ? 'Bank Copy' : 'بینک کاپی', isEn ? 'School / Accounts Copy' : 'اسکول کاپی', isEn ? 'Student Copy' : 'طالب علم کاپی'] as const).map((partName, idx) => (
                <div key={idx} className="p-3 border-2 border-dashed border-stone-300 rounded-xl space-y-2 bg-white">
                  <div className="text-center pb-2 border-b">
                    <span className="text-[9px] font-black uppercase tracking-wider block text-stone-600">{partName}</span>
                    <SlipHeader
                      settings={settings}
                      name={settings.schoolNameEn || settings.madrasaNameEn}
                      baseNamePx={12}
                      baseImagePx={30}
                      maxImageWidthPx={100}
                      nameClassName="text-stone-900 mt-1"
                    />
                    <p className="text-[9px] text-stone-600">{challanConfig.bankName}</p>
                    <p className="text-[9px] font-bold">A/C: {challanConfig.accountNumber}</p>
                  </div>
                  <div className="space-y-1 text-[10px]">
                    <div className="flex justify-between">
                      <span className="text-stone-500">Challan #:</span>
                      <span className="font-bold">{activeChallan.receiptNo}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-500">Student:</span>
                      <span className="font-bold truncate max-w-[120px]">{activeStudent?.fullName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-500">Class:</span>
                      <span>{studentClass?.name || '—'}</span>
                    </div>
                    {(() => {
                      const pd = activeStudent
                        ? dataService.getStudentEffectiveFeeDetails(activeStudent, activeChallan.periodMonth, activeChallan.periodYear)
                        : null;
                      if (!pd) return null;
                      return (
                        <>
                          <div className="flex justify-between pt-1 border-t">
                            <span className="text-stone-500">Tuition Fee:</span>
                            <span>{formatCurrency(pd.grossFee)}</span>
                          </div>
                          {pd.concessionPct > 0 && (
                            <div className="flex justify-between text-emerald-700">
                              <span>Concession ({pd.concessionPct}%):</span>
                              <span>-{formatCurrency(pd.grossFee - pd.discountedTuition)}</span>
                            </div>
                          )}
                          <div className="flex justify-between">
                            <span className="text-stone-500">Transport:</span>
                            <span>{pd.transportFee > 0 ? `+${formatCurrency(pd.transportFee)}` : '—'}</span>
                          </div>
                          {pd.creditApplied > 0 && (
                            <div className="flex justify-between text-indigo-700">
                              <span>Advance Credit:</span>
                              <span>-{formatCurrency(pd.creditApplied)}</span>
                            </div>
                          )}
                          {pd.lateFine > 0 && (
                            <div className="flex justify-between text-rose-700">
                              <span>Late Fine:</span>
                              <span>+{formatCurrency(pd.lateFine)}</span>
                            </div>
                          )}
                          <div className="flex justify-between pt-1 border-t font-black text-xs text-emerald-800">
                            <span>Total Payable:</span>
                            <span>{formatCurrency(pd.netDueWithFine)}</span>
                          </div>
                          {/* Paid = period total paid (consistent with
                              Remaining); this receipt's own amount shown
                              separately when they differ. */}
                          <div className="flex justify-between">
                            <span className="text-stone-500">Paid (period total):</span>
                            <span>{formatCurrency(pd.paidAmount)}</span>
                          </div>
                          {Math.abs(pd.paidAmount - activeChallan.amountPaid) > 0.005 && (
                            <div className="flex justify-between">
                              <span className="text-stone-500">This receipt:</span>
                              <span>{formatCurrency(activeChallan.amountPaid)}</span>
                            </div>
                          )}
                          {pd.remainingWithFine > 0 && (
                            <div className="flex justify-between font-bold text-rose-700">
                              <span>Remaining:</span>
                              <span>{formatCurrency(pd.remainingWithFine)}</span>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Advanced DMC Modal — selected exam only, real rank/class size.
          "Download PDF" = browser print dialog → Save as PDF. */}
      {isDmcModalOpen && activeStudent && (
        <DmcCertificateModal
          isOpen={isDmcModalOpen}
          onClose={() => setIsDmcModalOpen(false)}
          student={activeStudent}
          results={reportExam ? studentResults.filter((r) => r.examId === reportExam.id) : studentResults}
          exam={reportExam || scheduledExams[0]}
          settings={settings}
          className={studentClass?.name}
          attendanceRate={reportCard?.attendance.ratePct ?? attendanceStats.rate}
          classRank={reportRank}
          totalStudentsInClass={reportCard?.classSize}
        />
      )}
    </div>
  );
};
