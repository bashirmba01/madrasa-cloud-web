import React, { useState, useEffect, useMemo } from 'react';
import {
  CheckSquare,
  Calendar,
  Users,
  Check,
  AlertCircle,
  Clock,
  UserCheck,
  Search,
  MessageSquare,
  GraduationCap,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  ExternalLink,
} from 'lucide-react';
import { Student, ClassItem, AttendanceRecord, AttendanceStatus, Role, Teacher, User } from '../../types';
import { InlineAdd } from '../common/InlineAdd';
import { dataService } from '../../services/dataService';
import { toAssetUrl } from '../../utils/assets';
import { EmptyState } from '../common/EmptyState';
import { createWhatsAppLink, getLocalTodayIso } from '../../utils/formatters';
import { isWhatsAppEnabled, buildStudentAbsentParams, studentAbsentBodyText } from '../../services/whatsapp';
import { useLanguage } from '../../context/LanguageContext';
import {
  computeAttendanceSummary,
  summarizeAttendance,
  classesForTeacher,
  teacherForClass,
  attendanceDateKey,
  isWeekendDateKey,
} from '../../services/attendanceEngine';

export interface AttendanceViewProps {
  students: Student[];
  classes: ClassItem[];
  attendanceRecords: AttendanceRecord[];
  onSaveAttendance: (records: AttendanceRecord[]) => void;
  role?: Role;
  teachers?: Teacher[];
  allStudents?: Student[];
  allClasses?: ClassItem[];
  currentUserName?: string;
  currentUser?: User;
}

export const AttendanceView: React.FC<AttendanceViewProps> = ({
  students,
  classes,
  attendanceRecords,
  onSaveAttendance,
  role = 'admin',
  teachers = [],
  allStudents = [],
  allClasses = [],
  currentUserName,
  currentUser,
}) => {
  const { t, language } = useLanguage();
  const isAdmin = role === 'admin';

  // Admin View Mode: 'summary' (Per-Teacher Breakdown) vs 'sheet' (Class Register Sheet)
  const [viewMode, setViewMode] = useState<'summary' | 'sheet' | 'qr'>(isAdmin ? 'summary' : 'sheet');
  const [selectedClassId, setSelectedClassId] = useState<number>(classes[0]?.id || 1);
  const [selectedDate, setSelectedDate] = useState<string>(
    getLocalTodayIso()
  );
  const [teacherSearch, setTeacherSearch] = useState<string>('');
  const [savedSuccess, setSavedSuccess] = useState(false);
  // QR attendance mode
  const [qrManualCode, setQrManualCode] = useState('');
  const [qrLog, setQrLog] = useState<{ ok: boolean; message: string }[]>([]);
  const [qrCameraOn, setQrCameraOn] = useState(false);
  const [qrCameraError, setQrCameraError] = useState('');
  const qrVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const qrStreamRef = React.useRef<MediaStream | null>(null);
  const qrLastCodeRef = React.useRef<string>('');

  const handleQrCode = React.useCallback((raw: string) => {
    const code = String(raw || '').trim();
    if (!code) return;
    const outcome = dataService.markAttendanceByQr(code, selectedDate, currentUserName || currentUser?.fullName || 'QR Scan');
    const entry =
      outcome.kind === 'marked'
        ? { ok: true, message: `${outcome.studentName || outcome.admissionNo} (${outcome.admissionNo}) — Present ✓` }
        : outcome.kind === 'already-marked'
        ? { ok: false, message: `${outcome.admissionNo} — already marked (${outcome.status}) today` }
        : outcome.kind === 'not-found'
        ? { ok: false, message: `${outcome.admissionNo} — student not found` }
        : { ok: false, message: outcome.error };
    setQrLog((prev) => [entry, ...prev].slice(0, 12));
    if (outcome.kind === 'marked') {
      onSaveAttendance(dataService.getAttendance(selectedDate));
    }
  }, [selectedDate, currentUserName, currentUser, onSaveAttendance]);

  const stopQrCamera = React.useCallback(() => {
    qrStreamRef.current?.getTracks().forEach((t) => t.stop());
    qrStreamRef.current = null;
    setQrCameraOn(false);
  }, []);

  const startQrCamera = React.useCallback(async () => {
    setQrCameraError('');
    const Detector = (window as any).BarcodeDetector;
    if (!Detector || !navigator.mediaDevices?.getUserMedia) {
      setQrCameraError(language === 'en' ? 'Camera QR scanning is not supported on this device/browser — type the admission number instead.' : 'اس ڈیوائس پر کیمرہ QR اسکین دستیاب نہیں — داخلہ نمبر لکھیں۔');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      qrStreamRef.current = stream;
      setQrCameraOn(true);
      const detector = new Detector({ formats: ['qr_code'] });
      const tick = async () => {
        if (!qrStreamRef.current || !qrVideoRef.current) return;
        try {
          const codes = await detector.detect(qrVideoRef.current);
          const raw = codes?.[0]?.rawValue;
          if (raw && raw !== qrLastCodeRef.current) {
            qrLastCodeRef.current = raw;
            handleQrCode(raw);
            window.setTimeout(() => { qrLastCodeRef.current = ''; }, 2000);
          }
        } catch {}
        if (qrStreamRef.current) window.setTimeout(tick, 350);
      };
      window.setTimeout(tick, 500);
    } catch {
      setQrCameraError(language === 'en' ? 'Camera permission denied — type the admission number instead.' : 'کیمرہ اجازت نہیں ملی — داخلہ نمبر لکھیں۔');
    }
  }, [handleQrCode, language]);

  React.useEffect(() => {
    if (qrCameraOn && qrVideoRef.current && qrStreamRef.current) {
      qrVideoRef.current.srcObject = qrStreamRef.current;
      qrVideoRef.current.play().catch(() => {});
    }
  }, [qrCameraOn]);

  React.useEffect(() => () => stopQrCamera(), [stopQrCamera]);
  const [isAbsentModalOpen, setIsAbsentModalOpen] = useState(false);

  // Keep selectedClassId valid if classes change
  useEffect(() => {
    if (classes.length > 0 && !classes.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  // Determine active classes & students for sheet view
  const activeClassList = isAdmin ? (allClasses.length > 0 ? allClasses : classes) : classes;
  const activeStudentsList = isAdmin ? (allStudents.length > 0 ? allStudents : students) : students;
  const classStudents = activeStudentsList.filter(
    (s) => s.classId === selectedClassId && s.status !== 'Graduated' && s.status !== 'LeftMadrasa'
  );

  // State map: studentId -> { status, lateMinutes }. 'Unmarked' is an explicit
  // state: students with no saved record are NOT counted as Present.
  const [attendanceState, setAttendanceState] = useState<Record<number, { status: AttendanceStatus | 'Unmarked'; lateMinutes?: number }>>({});
  const [saveWarning, setSaveWarning] = useState(false);

  // Sync attendance state whenever class, date, or records change.
  // Round 15 (D2): match on the canonical date key + numeric studentId
  // (the same keys computeAttendanceSummary aggregates on), and depend
  // on the records array itself — depending on .length alone left the
  // sheet stale when a re-mark/cloud pull changed statuses without
  // changing the record count.
  useEffect(() => {
    const updated: Record<number, { status: AttendanceStatus | 'Unmarked'; lateMinutes?: number }> = {};
    for (const s of classStudents) {
      // Latest record wins (same rule as the aggregator) — first-match
      // made the sheet disagree with the dashboard on duplicates.
      let existing: (typeof attendanceRecords)[number] | undefined;
      for (const a of attendanceRecords) {
        if (Number(a.studentId) === s.id && attendanceDateKey(a.date) === selectedDate) existing = a;
      }
      updated[s.id] = {
        status: existing ? existing.status : 'Unmarked',
        lateMinutes: existing?.lateMinutes || 0,
      };
    }
    setAttendanceState(updated);
    // classStudents is derived from props each render; the records/date/
    // class deps above are the real triggers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, selectedClassId, attendanceRecords]);

  const handleStatusChange = (studentId: number, status: AttendanceStatus) => {
    setAttendanceState((prev) => ({
      ...prev,
      [studentId]: { ...prev[studentId], status },
    }));
    setSavedSuccess(false);
  };

  const handleMarkAllPresent = () => {
    const updated = { ...attendanceState };
    for (const s of classStudents) {
      updated[s.id] = { status: 'Present', lateMinutes: 0 };
    }
    setAttendanceState(updated);
    setSavedSuccess(false);
  };

  const unmarkedCount = classStudents.filter((s) => !attendanceState[s.id] || attendanceState[s.id].status === 'Unmarked').length;

  const doSave = () => {
    const dateKey = attendanceDateKey(selectedDate);
    if (!dateKey || dateKey > getLocalTodayIso()) {
      setSaveWarning(true);
      return;
    }
    const markerId = currentUser?.teacherId || (role === 'teacher' ? 1 : undefined);
    const markerName =
      currentUserName ||
      currentUser?.fullNameUrdu ||
      currentUser?.fullName ||
      (isAdmin ? 'ایڈمن' : 'قاری صاحب');

    // Only explicitly marked students are saved — Unmarked never becomes Present.
    // Persist the canonical YYYY-MM-DD date key + numeric studentId —
    // exactly the shape computeAttendanceSummary aggregates on (D2), so
    // Dashboard widgets and this register can never diverge.
    const recordsToSave: AttendanceRecord[] = classStudents
      .filter((s) => attendanceState[s.id] && attendanceState[s.id].status !== 'Unmarked')
      .map((s) => ({
        id: 0,
        studentId: Number(s.id),
        classId: selectedClassId,
        date: attendanceDateKey(selectedDate) || selectedDate,
        status: attendanceState[s.id].status as AttendanceStatus,
        lateMinutes: attendanceState[s.id]?.lateMinutes || 0,
        markedBy: markerId,
        markedByName: markerName,
      }));

    if (recordsToSave.length === 0) {
      setSaveWarning(true);
      return;
    }
    onSaveAttendance(recordsToSave);
    setSaveWarning(false);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3500);
  };

  const handleSave = () => {
    if (unmarkedCount > 0) {
      setSaveWarning(true);
      return;
    }
    doSave();
  };

  // Check if current class & date already has a marker tag
  const existingRecordForClass = attendanceRecords.find(
    (a) => a.classId === selectedClassId && attendanceDateKey(a.date) === selectedDate && a.markedByName
  );

  // D22: weekend (Sat/Sun) note instead of a misleading "not marked".
  const selectedIsWeekend = isWeekendDateKey(selectedDate);
  const weekendNote =
    language === 'en'
      ? 'Weekend (Sat/Sun) — attendance is usually not taken. Mark only if school is open today.'
      : 'ہفتہ وار تعطیل (ہفتہ/اتوار) — عموماً حاضری نہیں لگتی۔ صرف اس صورت میں درج کریں جب آج اسکول کھلا ہو۔';

  // Compute Qari / Teacher Summaries for the selected date
  const teacherSummaries = useMemo(() => {
    const allT = teachers.length > 0 ? teachers : dataService.getTeachers();
    const allC = allClasses.length > 0 ? allClasses : dataService.getClasses();
    const allS = allStudents.length > 0 ? allStudents : dataService.getStudents();
    const dayAttendance = attendanceRecords.filter((a) => attendanceDateKey(a.date) === selectedDate);

    return allT.map((t) => {
      // Single source of truth: class.teacherId (classesForTeacher).
      const tClasses = classesForTeacher(t, allC);
      const tClassIds = tClasses.map((c) => c.id);
      const tStudents = allS.filter(
        (s) => s.classId && tClassIds.includes(s.classId) && s.status !== 'Graduated' && s.status !== 'LeftMadrasa'
      );
      const tStudentIds = new Set(tStudents.map((s) => s.id));

      const records = dayAttendance.filter((a) => tStudentIds.has(Number(a.studentId)));
      // Deduped counts via the shared engine (latest record wins) — raw
      // per-status counts double-counted duplicate rows.
      const sum = summarizeAttendance(records);
      const markedCount = sum.marked;
      // Tri-state: "Attendance Marked" only when every student has a
      // record; some records = partial; none = not marked yet.
      const markState: 'marked' | 'partial' | 'unmarked' =
        tStudents.length === 0
          ? 'marked'
          : markedCount === 0
            ? 'unmarked'
            : markedCount >= tStudents.length
              ? 'marked'
              : 'partial';
      const isMarked = markState === 'marked';

      const presentCount = sum.present;
      const absentCount = sum.absent;
      const lateCount = sum.late;
      const leaveCount = sum.leave;
      // D22: rate denominator = marked students, not total enrolled.
      const rate = markedCount > 0 ? sum.rateMarked : null;
      const lastMarker = records.find((r) => r.markedByName)?.markedByName;

      return {
        teacher: t,
        classes: tClasses,
        students: tStudents,
        totalStudents: tStudents.length,
        presentCount,
        absentCount,
        lateCount,
        leaveCount,
        rate,
        isMarked,
        markedCount,
        markState,
        lastMarker,
      };
    });
  }, [teachers, allClasses, allStudents, attendanceRecords, selectedDate]);

  // Filter teachers by search query
  const filteredTeacherSummaries = useMemo(() => {
    if (!teacherSearch.trim()) return teacherSummaries;
    const q = teacherSearch.toLowerCase().trim();
    return teacherSummaries.filter(
      (ts) =>
        ts.teacher.fullName.toLowerCase().includes(q) ||
        (ts.teacher.fullNameUrdu && ts.teacher.fullNameUrdu.toLowerCase().includes(q)) ||
        (ts.teacher.phone && ts.teacher.phone.includes(q)) ||
        ts.classes.some((c) => c.name.toLowerCase().includes(q) || (c.nameUrdu && c.nameUrdu.toLowerCase().includes(q)))
    );
  }, [teacherSummaries, teacherSearch]);

  // High-level aggregate totals from the single aggregator over the
  // same records prop the sheet reads (D2) — no shared-class
  // double-count, rate denominator = marked (D22).
  const uniqueSummary = useMemo(() => {
    const knownStudents = allStudents.length > 0 ? allStudents : students;
    const knownIds = new Set(knownStudents.map((s) => s.id));
    const scoped = attendanceRecords.filter((r) => knownIds.has(Number(r.studentId)));
    const day = computeAttendanceSummary(scoped, { today: selectedDate, days: 1 }).today;
    const enrolled = knownStudents.filter((s) => s.status !== 'Graduated' && s.status !== 'LeftMadrasa').length;
    return { ...day, enrolled };
  }, [attendanceRecords, selectedDate, allStudents, students]);
  const totalQarisCount = teacherSummaries.length;
  const markedQarisCount = teacherSummaries.filter((t) => t.isMarked).length;
  const pendingQarisCount = totalQarisCount - markedQarisCount;
  const totalAllStudents = uniqueSummary.enrolled;
  const totalAllPresent = uniqueSummary.present;
  const totalAllAbsent = uniqueSummary.absent;

  // Single-class sheet stats calculation
  const totalInClass = classStudents.length;
  const presentCount = classStudents.filter((s) => attendanceState[s.id]?.status === 'Present').length;
  const absentCount = classStudents.filter((s) => attendanceState[s.id]?.status === 'Absent').length;
  const lateCount = classStudents.filter((s) => attendanceState[s.id]?.status === 'Late').length;
  const leaveCount = classStudents.filter((s) => attendanceState[s.id]?.status === 'Leave').length;
  const markedCount = presentCount + absentCount + lateCount + leaveCount;
  const rate = markedCount > 0 ? Math.round((presentCount / markedCount) * 100) : 0;

  // Absent students list for currently viewed class sheet
  const absentStudents = useMemo(() => {
    return classStudents.filter((s) => attendanceState[s.id]?.status === 'Absent');
  }, [classStudents, attendanceState]);

  const settings = dataService.getSettings();
  const instName = language === 'en' 
    ? (settings.schoolNameEn || settings.madrasaNameEn || 'School & University')
    : (settings.schoolNameUr || settings.madrasaNameUr || 'اسکول / یونیورسٹی');

  const getStudentPhone = (student: Student) => {
    return student.whatsapp || student.guardianPhone || student.phone || '';
  };

  // D5: live incharge name from class.teacherId — never the stale
  // denormalized teacherName seed text.
  const classInchargeName = (c: ClassItem): string => {
    const list = teachers.length > 0 ? teachers : dataService.getTeachers();
    const t = teacherForClass(c, list);
    if (!t) return '—';
    return language === 'en' ? t.fullName : t.fullNameUrdu || t.fullName;
  };

  // WhatsApp Cloud API absent alerts (manual per-student send from
  // the absent modal; no auto-send). The wa.me deep link stays as
  // the fallback when Cloud API sending is off.
  const waCloudEnabled = isWhatsAppEnabled(settings);
  const [absentWaState, setAbsentWaState] = useState<
    Record<number, { status: 'sending' | 'sent' | 'failed'; error?: string }>
  >({});
  useEffect(() => {
    setAbsentWaState({});
  }, [selectedDate, selectedClassId]);

  const sendAbsentWhatsApp = async (student: Student) => {
    setAbsentWaState((prev) => ({ ...prev, [student.id]: { status: 'sending' } }));
    const params = buildStudentAbsentParams({
      parentName: student.fatherName,
      schoolName: settings.schoolNameEn || settings.madrasaNameEn || 'School',
      studentName: student.fullName,
      dateIso: selectedDate,
    });
    const result = await dataService.sendWhatsAppAlert(getStudentPhone(student), studentAbsentBodyText(params), {
      kind: 'student_absent',
      params,
    });
    setAbsentWaState((prev) => ({
      ...prev,
      [student.id]: result.ok ? { status: 'sent' } : { status: 'failed', error: result.error || 'WhatsApp send failed' },
    }));
  };

  const getAbsentWhatsAppText = (student: Student) => {
    const sName = language === 'en' ? student.fullName : (student.fullNameUrdu || student.fullName);
    const fName = language === 'en' ? student.fatherName : (student.fatherNameUrdu || student.fatherName);
    const cObj = activeClassList.find((c) => c.id === (student.classId || selectedClassId));
    const classNameStr = language === 'en' ? (cObj?.name || 'Class') : (cObj?.nameUrdu || cObj?.name || 'کلاس');

    return `السلام علیکم ورحمۃ اللہ محترم ${fName} صاحب!
اطلاع دی جاتی ہے کہ آپ کا فرزند/طالب علم ${sName} (داخلہ نمبر: ${student.admissionNo})، کلاس: ${classNameStr}، آج بتاریخ (${selectedDate}) بغیر پیشگی اطلاع غیر حاضر ہے۔
برائے مہربانی غیر حاضری کی وجہ سے ادارے کو مطلع فرمائیں۔
جزاکم اللہ خیرا۔
${instName}`;
  };

  // Jump from Teacher summary row to that teacher's classroom sheet
  const handleOpenTeacherClassSheet = (classId?: number) => {
    if (classId) {
      setSelectedClassId(classId);
    }
    setViewMode('sheet');
  };

  return (
    <div className="space-y-6 pb-20 lg:pb-8">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-stone-900 p-5 rounded-2xl border border-stone-200/80 dark:border-stone-800 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
              <CheckSquare className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100">
                {t('DailyAttendancePortal')}
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                {isAdmin
                  ? t('AttendanceAdminDesc')
                  : `${t('AttendanceTeacherDesc')} (${currentUserName || currentUser?.fullNameUrdu || 'قاری صاحب'})`}
              </p>
            </div>
          </div>
        </div>

        {/* Admin Navigation View Toggle (Summary vs Sheet) */}
        <div className="tab-scroll items-center gap-2 w-full sm:w-auto">
        {isAdmin && (
          <div className="flex items-center gap-1.5 bg-stone-100/90 dark:bg-emerald-950/40 p-1.5 rounded-2xl border border-stone-200/90 dark:border-emerald-800/50 backdrop-blur-md shadow-2xs">
            <button
              onClick={() => setViewMode('summary')}
              className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all duration-200 cursor-pointer ${
                viewMode === 'summary'
                  ? 'bg-gradient-to-r from-[#0A6B63] to-teal-600 text-white shadow-md dark:bg-gradient-to-r dark:from-emerald-950 dark:to-teal-900 dark:text-[#39FFC8] dark:border dark:border-[#39FFC8]/50 dark:shadow-[0_0_15px_rgba(57,255,200,0.3)]'
                  : 'text-stone-700 dark:text-stone-300 hover:text-emerald-700 dark:hover:text-[#9CFFE3] hover:bg-white/60 dark:hover:bg-emerald-900/30'
              }`}
            >
              {t('ByQariSummary')}
            </button>
            <button
              onClick={() => setViewMode('sheet')}
              className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all duration-200 cursor-pointer ${
                viewMode === 'sheet'
                  ? 'bg-gradient-to-r from-[#0A6B63] to-teal-600 text-white shadow-md dark:bg-gradient-to-r dark:from-emerald-950 dark:to-teal-900 dark:text-[#39FFC8] dark:border dark:border-[#39FFC8]/50 dark:shadow-[0_0_15px_rgba(57,255,200,0.3)]'
                  : 'text-stone-700 dark:text-stone-300 hover:text-emerald-700 dark:hover:text-[#9CFFE3] hover:bg-white/60 dark:hover:bg-emerald-900/30'
              }`}
            >
              {t('ClassRegisterSheet')}
            </button>
          </div>
        )}
        <button
          onClick={() => setViewMode(viewMode === 'qr' ? (isAdmin ? 'summary' : 'sheet') : 'qr')}
          className={`px-4 py-2.5 rounded-xl text-xs font-black whitespace-nowrap shrink-0 transition-all cursor-pointer border ${
            viewMode === 'qr'
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-md'
              : 'bg-white dark:bg-stone-800 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700 hover:bg-emerald-50'
          }`}
        >
          📷 {language === 'en' ? 'QR Scan' : 'QR اسکین'}
        </button>
        </div>
      </div>

      {/* D22: weekend note for the selected date (marking stays allowed) */}
      {selectedIsWeekend && (
        <div className="p-3.5 rounded-2xl bg-sky-50 dark:bg-sky-950/40 border border-sky-300 dark:border-sky-800 text-sky-900 dark:text-sky-200 text-xs font-bold flex items-center gap-2.5">
          <Calendar className="h-4 w-4 shrink-0" />
          <span>{weekendNote}</span>
        </div>
      )}

      {/* VIEW MODE 1: ADMIN TEACHER-BY-TEACHER ATTENDANCE SUMMARY */}
      {viewMode === 'qr' && (
        <div className="p-5 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-sm space-y-4">
          <h3 className="text-sm font-black text-stone-900 dark:text-white">
            {language === 'en' ? 'QR Attendance — scan student ID card' : 'QR حاضری — طالب علم کا کارڈ اسکین کریں'}
          </h3>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {language === 'en'
              ? `Scanning marks Present for ${selectedDate}. Duplicate scans show "already marked" and never overwrite the register.`
              : `${selectedDate} کے لیے اسکین سے حاضر درج ہوگا۔ دوبارہ اسکین پر "پہلے سے درج" آئے گا۔`}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {!qrCameraOn ? (
              <button onClick={startQrCamera} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer">
                📷 {language === 'en' ? 'Start Camera' : 'کیمرہ شروع کریں'}
              </button>
            ) : (
              <button onClick={stopQrCamera} className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer">
                {language === 'en' ? 'Stop Camera' : 'کیمرہ بند کریں'}
              </button>
            )}
            <form
              className="flex items-center gap-2 flex-1 min-w-[220px]"
              onSubmit={(e) => { e.preventDefault(); handleQrCode(qrManualCode); setQrManualCode(''); }}
            >
              <input
                value={qrManualCode}
                onChange={(e) => setQrManualCode(e.target.value)}
                placeholder={language === 'en' ? 'Or type admission no (e.g. STD-0001)' : 'یا داخلہ نمبر لکھیں (مثلاً STD-0001)'}
                className="flex-1 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 font-mono"
              />
              <button type="submit" className="px-3 py-2 rounded-xl bg-stone-800 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-black cursor-pointer">
                {language === 'en' ? 'Mark' : 'درج کریں'}
              </button>
            </form>
          </div>
          {qrCameraError && <p className="text-xs font-bold text-amber-600">{qrCameraError}</p>}
          {qrCameraOn && (
            <video ref={qrVideoRef} playsInline muted className="w-full max-w-md rounded-2xl border border-stone-200 dark:border-stone-700 bg-black" />
          )}
          {qrLog.length > 0 && (
            <ul className="space-y-1.5">
              {qrLog.map((entry, i) => (
                <li key={i} className={`text-xs font-bold px-3 py-2 rounded-xl border ${entry.ok ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200' : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'}`}>
                  {entry.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {isAdmin && viewMode === 'summary' && (
        <div className="space-y-6">
          {/* Top Date & Search Filter */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-xs">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                {t('SearchTeacherClass')}
              </label>
              <div className="relative">
                <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
                <input
                  type="text"
                  placeholder={t('SearchTeacherClass')}
                  value={teacherSearch}
                  onChange={(e) => setTeacherSearch(e.target.value)}
                  className="w-full text-xs font-semibold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl ps-9 pe-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                {t('AttendanceDate')} ({t('Date')}):
              </label>
              <div className="relative">
                <Calendar className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
                <input
                  type="date"
                  value={selectedDate}
                  max={getLocalTodayIso()}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="w-full text-xs font-semibold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl ps-9 pe-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Macro Aggregate KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3.5">
            <div className="p-4 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 text-center shadow-xs">
              <span className="text-xs font-semibold text-stone-500 block">{t('TotalStaffTeachers')}</span>
              <p className="text-2xl font-black text-stone-900 dark:text-stone-100 mt-1">{totalQarisCount}</p>
              <span className="text-[10px] text-stone-400 mt-0.5 block">{t('StaffTeachingBadge')}</span>
            </div>

            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center shadow-xs">
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 block">{t('AttendanceMarked')}</span>
              <p className="text-2xl font-black text-emerald-800 dark:text-emerald-200 mt-1">
                {markedQarisCount} <span className="text-sm font-normal text-emerald-600">/ {totalQarisCount}</span>
              </p>
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5 block">{t('AttendanceMarked')}</span>
            </div>

            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-center shadow-xs">
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-300 block">{t('AttendancePending')}</span>
              <p className="text-2xl font-black text-amber-800 dark:text-amber-200 mt-1">{pendingQarisCount}</p>
              <span className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5 block">{t('AttendancePending')}</span>
            </div>

            <div className="p-4 rounded-2xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-center shadow-xs">
              <span className="text-xs font-semibold text-teal-700 dark:text-teal-300 block">{t('TotalPresentStudents')}</span>
              <p className="text-2xl font-black text-teal-800 dark:text-teal-200 mt-1">{totalAllPresent}</p>
              <span className="text-[10px] text-teal-600 dark:text-teal-400 mt-0.5 block">
                {uniqueSummary.marked > 0
                  ? `${uniqueSummary.rateMarked}% ${t('AttendanceRate')} (${uniqueSummary.marked}/${totalAllStudents})`
                  : selectedIsWeekend
                    ? language === 'en'
                      ? 'Weekend — no classes'
                      : 'تعطیل — کلاسز نہیں'
                    : language === 'en'
                      ? 'Not marked yet'
                      : 'ابھی درج نہیں'}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-center shadow-xs">
              <span className="text-xs font-semibold text-rose-700 dark:text-rose-300 block">{t('TotalAbsentStudents')}</span>
              <p className="text-2xl font-black text-rose-800 dark:text-rose-200 mt-1">{totalAllAbsent}</p>
              <span className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5 block">{t('Absent')}</span>
            </div>
          </div>

          {/* Teacher Breakdown List / Cards */}
          <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200/80 dark:border-stone-800 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                  <GraduationCap className="h-5 w-5 text-emerald-600" />
                  {t('TeacherReportTitle')} ({t('Date')}: {selectedDate})
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  {t('TeacherReportSubtitle')}
                </p>
              </div>
            </div>

            <div className="divide-y divide-stone-100 dark:divide-stone-800">
              {filteredTeacherSummaries.length === 0 ? (
                <div className="p-8 text-center text-xs text-stone-400">
                  {t('NoTeacherFound')}
                </div>
              ) : (
                filteredTeacherSummaries.map((item) => {
                  const teacher = item.teacher;
                  const primaryClass = item.classes[0];

                  return (
                    <div
                      key={teacher.id}
                      className="p-5 hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      {/* Teacher Profile & Classes */}
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="h-12 w-12 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 flex items-center justify-center font-bold text-lg shrink-0 border border-emerald-300 dark:border-emerald-800">
                          {teacher.fullNameUrdu ? teacher.fullNameUrdu.charAt(0) : teacher.fullName.charAt(0)}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="font-bold text-base text-stone-900 dark:text-stone-100 truncate">
                              {language === 'en' ? teacher.fullName : (teacher.fullNameUrdu || teacher.fullName)}
                            </h4>
                            <span className="text-[11px] px-2 py-0.5 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-semibold">
                              {teacher.designation || 'استاد'}
                            </span>
                            {item.markState === 'marked' ? (
                              <span className="inline-flex items-center gap-1 text-[10px] px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-bold border border-emerald-300 dark:border-emerald-800">
                                <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                                {t('AttendanceMarked')}
                              </span>
                            ) : item.markState === 'partial' ? (
                              <span className="inline-flex items-center gap-1 text-[10px] px-2.5 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 font-bold border border-sky-300 dark:border-sky-800">
                                <Clock className="h-3 w-3 text-sky-600" />
                                {language === 'en' ? `Partially marked (${item.markedCount}/${item.totalStudents})` : `جزوی درج (${item.markedCount}/${item.totalStudents})`}
                              </span>
                            ) : (
                              <span className={`inline-flex items-center gap-1 text-[10px] px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold border border-amber-300 dark:border-amber-800 ${selectedIsWeekend ? '' : 'animate-pulse'}`}>
                                <Clock className="h-3 w-3 text-amber-600" />
                                {selectedIsWeekend
                                  ? language === 'en'
                                    ? 'Weekend'
                                    : 'تعطیل'
                                  : language === 'en'
                                    ? 'Not marked yet'
                                    : 'ابھی درج نہیں'}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 mt-1 text-xs text-stone-500 dark:text-stone-400 flex-wrap">
                            <span>
                              {t('ClassName')}:{' '}
                              <strong className="text-stone-800 dark:text-stone-200">
                                {item.classes.length > 0
                                  ? item.classes.map((c) => (language === 'en' ? c.name : (c.nameUrdu || c.name))).join('، ')
                                  : '—'}
                              </strong>
                            </span>
                            <span>•</span>
                            <span>{t('ContactPhone')}: {teacher.phone}</span>
                            {item.lastMarker && (
                              <>
                                <span>•</span>
                                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                  {item.lastMarker}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Attendance Counters & Actions */}
                      <div className="flex items-center gap-3 sm:gap-4 flex-wrap lg:flex-nowrap justify-between lg:justify-end">
                        {/* KPI Badges */}
                        <div className="grid grid-cols-4 sm:grid-cols-4 items-stretch gap-2 w-full sm:w-auto">
                          <div className="px-2 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-center sm:min-w-[64px]">
                            <span className="text-[10px] font-semibold text-stone-500 block">{t('TotalStudents')}</span>
                            <span className="text-sm font-black text-stone-800 dark:text-stone-100">
                              {item.totalStudents}
                            </span>
                          </div>

                          <div className="px-2 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-center sm:min-w-[70px]">
                            <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 block">
                              {t('Present')}
                            </span>
                            <span className="text-base font-black text-emerald-800 dark:text-emerald-200">
                              {item.markedCount > 0 ? item.presentCount : '—'}
                            </span>
                          </div>

                          <div className="px-2 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-center sm:min-w-[70px]">
                            <span className="text-[10px] font-bold text-rose-700 dark:text-rose-300 block">
                              {t('Absent')}
                            </span>
                            <span className="text-base font-black text-rose-800 dark:text-rose-200">
                              {item.markedCount > 0 ? item.absentCount : '—'}
                            </span>
                          </div>

                          {item.lateCount > 0 && (
                            <div className="px-2.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-center min-w-[55px]">
                              <span className="text-[10px] font-semibold text-amber-700 block">{t('Late')}</span>
                              <span className="text-sm font-black text-amber-800 dark:text-amber-200">
                                {item.lateCount}
                              </span>
                            </div>
                          )}

                          {item.rate !== null && (
                            <div className="px-2 py-2 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-center sm:min-w-[65px]">
                              <span className="text-[9px] leading-tight font-semibold text-teal-700 block">{t('AttendanceRate')}</span>
                              <span className="text-sm font-black text-teal-800 dark:text-teal-200">
                                {item.rate}%
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Action Buttons */}
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleOpenTeacherClassSheet(primaryClass?.id)}
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs transition-all active:scale-95 cursor-pointer"
                            title={t('ViewRegister')}
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            {t('ViewRegister')}
                          </button>

                          {teacher.phone && (
                            <a
                              href={createWhatsAppLink(
                                teacher.phone,
                                `السلام علیکم ورحمۃ اللہ محترم ${teacher.fullNameUrdu || teacher.fullName} صاحب! برائے مہربانی آج بتاریخ (${selectedDate}) کی کلاس حاضری ایپ میں درج فرما دیں۔ جزاکم اللہ خیرا۔`
                              )}
                              target="_blank"
                              rel="noreferrer"
                              className="p-2 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-600 dark:text-stone-300 transition-colors"
                              title="استاد کو واٹس ایپ پر یاد دہانی میسج بھیجیں"
                            >
                              <MessageSquare className="h-4 w-4 text-emerald-600" />
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIEW MODE 2: CLASSROOM REGISTER SHEET (Used by Teacher or Admin inspecting a class) */}
      {viewMode === 'sheet' && (
        <div className="space-y-6">
          {/* Action Bar & Quick Present Buttons */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              {isAdmin && (
                <button
                  onClick={() => setViewMode('summary')}
                  className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 font-bold text-xs flex items-center gap-1 cursor-pointer"
                >
                  <ArrowRight className="h-4 w-4" />
                  {t('BackToSummary')}
                </button>
              )}
              <span className="text-xs font-bold text-stone-700 dark:text-stone-300">
                {t('ClassName')}:{' '}
                <span className="text-emerald-600 font-extrabold">
                  {language === 'en'
                    ? activeClassList.find((c) => c.id === selectedClassId)?.name
                    : (activeClassList.find((c) => c.id === selectedClassId)?.nameUrdu ||
                       activeClassList.find((c) => c.id === selectedClassId)?.name ||
                       'Class')}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2">
              {absentCount > 0 && (
                <button
                  type="button"
                  onClick={() => setIsAbsentModalOpen(true)}
                  className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs transition-all shadow-sm active:scale-95 cursor-pointer animate-pulse"
                  title="غیر حاضر طلبہ کے والدین کو واٹس ایپ پر پیغام بھیجیں"
                >
                  <MessageSquare className="h-4 w-4" />
                  <span>{language === 'en' ? `Notify Parents (${absentCount})` : `غیر حاضر طلبہ کو واٹس ایپ (${absentCount})`}</span>
                </button>
              )}
              <button
                onClick={handleMarkAllPresent}
                className="px-3.5 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 font-bold text-xs transition-colors cursor-pointer"
              >
                {t('MarkAllPresent')}
              </button>
              <button
                onClick={handleSave}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-all shadow-md active:scale-95 cursor-pointer"
              >
                <UserCheck className="h-4 w-4" />
                {t('SaveAttendance')}
              </button>
            </div>
          </div>

          {/* Unmarked Warning Banner */}
          {saveWarning && unmarkedCount > 0 && (
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-bold flex flex-wrap items-center gap-3 animate-in fade-in">
              <span>
                {language === 'en'
                  ? `${unmarkedCount} student(s) are still unmarked. Mark them, use "Mark All Present", or save only the marked students.`
                  : `${unmarkedCount} طلبہ کی حاضری ابھی درج نہیں۔ انہیں نشان زد کریں، "سب حاضر" استعمال کریں، یا صرف نشان زدہ طلبہ محفوظ کریں۔`}
              </span>
              <button
                onClick={() => { handleMarkAllPresent(); setSaveWarning(false); }}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
              >
                {t('MarkAllPresent')}
              </button>
              <button
                onClick={doSave}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
              >
                {language === 'en' ? 'Save Marked Only' : 'صرف نشان زدہ محفوظ کریں'}
              </button>
              <button
                onClick={() => setSaveWarning(false)}
                className="px-3 py-1.5 rounded-lg bg-stone-200 hover:bg-stone-300 dark:bg-stone-700 text-stone-800 dark:text-stone-100 font-bold cursor-pointer"
              >
                {language === 'en' ? 'Go Back' : 'واپس'}
              </button>
            </div>
          )}

          {/* Success Banner */}
          {savedSuccess && (
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2.5 animate-in fade-in">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              <span>
                {t('AttendanceSavedSuccess')} ({t('Date')}: <strong>{selectedDate}</strong>)
              </span>
            </div>
          )}

          {/* Marked By Info Tag */}
          {existingRecordForClass && (
            <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 text-xs text-stone-600 dark:text-stone-300 flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-semibold">
                <Check className="h-4 w-4 text-emerald-600" />
                {t('AttendanceMarked')} — {t('Date')}: <strong>{selectedDate}</strong> ({existingRecordForClass.markedByName || 'Teacher'})
              </span>
              <span className="text-[11px] text-stone-400">{t('CloudSyncActive')}</span>
            </div>
          )}

          {/* Filters & Selector Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-xs">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  {t('SelectClass')}:
                </label>
                <InlineAdd kind="class" label="+ Add New Class" onCreated={(c) => setSelectedClassId(c.id)} />
              </div>
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(Number(e.target.value))}
                className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
              >
                {activeClassList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — {c.nameUrdu} ({classInchargeName(c)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                {t('AttendanceDate')}:
              </label>
              <div className="relative">
                <Calendar className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
                <input
                  type="date"
                  value={selectedDate}
                  max={getLocalTodayIso()}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="w-full text-xs font-semibold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl ps-9 pe-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Summary KPI Strip for Current Class */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-3.5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 text-center">
              <span className="text-[11px] font-semibold text-stone-500">{t('TotalStudents')}</span>
              <p className="text-xl font-bold text-stone-900 dark:text-stone-100">{totalInClass}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center">
              <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">{t('Present')}</span>
              <p className="text-xl font-bold text-emerald-800 dark:text-emerald-200">{presentCount}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-center">
              <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300">{t('Absent')}</span>
              <p className="text-xl font-bold text-rose-800 dark:text-rose-200">{absentCount}</p>
              {absentCount > 0 && (
                <button
                  type="button"
                  onClick={() => setIsAbsentModalOpen(true)}
                  className="mt-1 text-[10px] font-extrabold text-rose-700 dark:text-rose-300 hover:underline flex items-center justify-center gap-1 mx-auto cursor-pointer"
                >
                  <MessageSquare className="h-3 w-3" />
                  {language === 'en' ? 'WhatsApp' : 'واٹس ایپ اطلاع'}
                </button>
              )}
            </div>
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-center">
              <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">{t('Late')}</span>
              <p className="text-xl font-bold text-amber-800 dark:text-amber-200">{lateCount}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-center col-span-2 sm:col-span-1">
              <span className="text-[11px] font-semibold text-teal-700 dark:text-teal-300">{t('AttendanceRate')}</span>
              <p className="text-xl font-bold text-teal-800 dark:text-teal-200">{rate}%</p>
            </div>
          </div>

          {/* Student Attendance List */}
          <div className="space-y-3">
            {classStudents.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800">
                <EmptyState
                  icon={Users}
                  compact
                  title={t('NoStudentsInClass')}
                  description={language === 'en' ? 'Admit students into this class from the Students screen, then mark attendance here.' : 'طلباء اسکرین سے اس کلاس میں داخلہ کریں، پھر یہاں حاضری لگائیں۔'}
                />
              </div>
            ) : (
              classStudents.map((student) => {
                const currentStatus = attendanceState[student.id]?.status || 'Unmarked';

                return (
                  <div
                    key={student.id}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-stone-900 border shadow-xs hover:border-emerald-500/40 transition-all ${
                      currentStatus === 'Unmarked'
                        ? 'border-dashed border-amber-400 dark:border-amber-700 opacity-90'
                        : 'border-stone-200/80 dark:border-stone-800'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-full overflow-hidden bg-stone-100 dark:bg-stone-800 shrink-0 border border-stone-300 dark:border-stone-700">
                        <img
                          src={toAssetUrl(student.photoPath)}
                          alt={student.fullName}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = './assets/app.ico';
                          }}
                        />
                      </div>
                      <div>
                        <p className="font-bold text-sm text-stone-900 dark:text-stone-100">
                          {language === 'en' ? student.fullName : (student.fullNameUrdu || student.fullName)}
                        </p>
                        <p className="text-xs text-stone-500 dark:text-stone-400">
                          {t('AdmissionNo')}: {student.admissionNo} • {t('FatherName')}: {language === 'en' ? student.fatherName : (student.fatherNameUrdu || student.fatherName)}
                        </p>
                      </div>
                    </div>

                    {/* 1-Tap Status Selector Buttons */}
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <button
                        type="button"
                        onClick={() => handleStatusChange(student.id, 'Present')}
                        className={`flex-1 sm:flex-initial px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          currentStatus === 'Present'
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
                        }`}
                      >
                        {t('Present')}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStatusChange(student.id, 'Absent')}
                        className={`flex-1 sm:flex-initial px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          currentStatus === 'Absent'
                            ? 'bg-rose-600 text-white shadow-xs'
                            : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
                        }`}
                      >
                        {t('Absent')}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStatusChange(student.id, 'Late')}
                        className={`flex-1 sm:flex-initial px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          currentStatus === 'Late'
                            ? 'bg-amber-600 text-white shadow-xs'
                            : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
                        }`}
                      >
                        {t('Late')}
                      </button>

                      {currentStatus === 'Late' && (
                        <input
                          type="number"
                          min={0}
                          max={600}
                          value={attendanceState[student.id]?.lateMinutes || 0}
                          onChange={(e) =>
                            setAttendanceState((prev) => ({
                              ...prev,
                              [student.id]: {
                                ...prev[student.id],
                                status: 'Late',
                                lateMinutes: Math.max(0, Math.min(600, Number(e.target.value) || 0)),
                              },
                            }))
                          }
                          title={language === 'en' ? 'Late minutes' : 'تاخیر کے منٹ'}
                          className="w-16 px-2 py-2 rounded-xl text-xs font-bold bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200"
                        />
                      )}

                      <button
                        type="button"
                        onClick={() => handleStatusChange(student.id, 'Leave')}
                        className={`flex-1 sm:flex-initial px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          currentStatus === 'Leave'
                            ? 'bg-teal-600 text-white shadow-xs'
                            : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
                        }`}
                      >
                        {t('Leave')}
                      </button>

                      {currentStatus === 'Absent' && (
                        (() => {
                          const ph = getStudentPhone(student);
                          if (!ph) return null;
                          const waLink = createWhatsAppLink(ph, getAbsentWhatsAppText(student));
                          return (
                            <a
                              href={waLink}
                              target="_blank"
                              rel="noreferrer"
                              title="والدین کو فوری غیر حاضری کا واٹس ایپ بھیجیں"
                              className="px-2.5 py-2 rounded-xl bg-green-600 hover:bg-green-700 text-white font-bold text-xs flex items-center gap-1 shadow-xs transition-all active:scale-95 shrink-0"
                            >
                              <MessageSquare className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">{language === 'en' ? 'WhatsApp' : 'واٹس ایپ'}</span>
                            </a>
                          );
                        })()
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Absent Students Notification Modal */}
      {isAbsentModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-2xl w-full p-6 shadow-2xl border border-stone-200 dark:border-stone-800 animate-in fade-in zoom-in-95 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-stone-200 dark:border-stone-800 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400">
                  <AlertCircle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-stone-900 dark:text-stone-100">
                    {language === 'en' ? 'Notify Absent Students\' Parents' : 'غیر حاضر طلبہ کے والدین کو واٹس ایپ اطلاع'}
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    {language === 'en' ? `Date: ${selectedDate} • Total Absent: ${absentStudents.length}` : `تاریخ: ${selectedDate} • کل غیر حاضر: ${absentStudents.length}`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAbsentModalOpen(false)}
                className="p-2 rounded-xl text-stone-400 hover:text-stone-600 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                <XCircle className="h-5 w-5" />
              </button>
            </div>

            <div className="py-4 space-y-3 overflow-y-auto flex-1">
              {absentStudents.length === 0 ? (
                <div className="py-12 text-center text-stone-400 text-xs">
                  {language === 'en' ? 'No absent students in this class.' : 'اس کلاس میں کوئی طالب علم غیر حاضر نہیں ہے۔'}
                </div>
              ) : (
                absentStudents.map((student) => {
                  const ph = getStudentPhone(student);
                  const waMsg = getAbsentWhatsAppText(student);
                  const waLink = ph ? createWhatsAppLink(ph, waMsg) : '';

                  return (
                    <div
                      key={student.id}
                      className="p-4 rounded-2xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-bold text-sm text-stone-900 dark:text-stone-100">
                            {language === 'en' ? student.fullName : (student.fullNameUrdu || student.fullName)}
                          </h4>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-400 font-bold">
                            {language === 'en' ? 'Absent' : 'غیر حاضر'}
                          </span>
                        </div>
                        <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                          {t('AdmissionNo')}: <strong className="text-stone-700 dark:text-stone-300">{student.admissionNo}</strong> • {t('FatherName')}: {language === 'en' ? student.fatherName : (student.fatherNameUrdu || student.fatherName)}
                        </p>
                        <p className="text-[11px] text-stone-600 dark:text-stone-300 font-mono mt-0.5">
                          {ph ? `📞 ${ph}` : '⚠️ فون نمبر درج نہیں ہے'}
                        </p>
                        {absentWaState[student.id]?.status === 'sent' && (
                          <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                            {language === 'en' ? 'WhatsApp alert sent ✓' : 'WhatsApp alert bhej diya gaya ✓'}
                          </p>
                        )}
                        {absentWaState[student.id]?.status === 'failed' && (
                          <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-0.5 break-all">
                            {language === 'en' ? 'WhatsApp failed: ' : 'WhatsApp nahi gaya: '}
                            {absentWaState[student.id]?.error}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {ph ? (
                          <>
                            {waCloudEnabled && (
                              <button
                                type="button"
                                data-wa-action="student-absent-send"
                                disabled={absentWaState[student.id]?.status === 'sending'}
                                onClick={() => sendAbsentWhatsApp(student)}
                                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                              >
                                <MessageSquare className="h-4 w-4" />
                                <span>
                                  {absentWaState[student.id]?.status === 'sending'
                                    ? (language === 'en' ? 'Sending…' : 'Bhej raha hai…')
                                    : (language === 'en' ? 'Send via WhatsApp' : 'WhatsApp se Bhejein')}
                                </span>
                              </button>
                            )}
                            <a
                              href={waLink}
                              target="_blank"
                              rel="noreferrer"
                              className={waCloudEnabled
                                ? 'px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 font-bold text-xs flex items-center gap-1.5 transition-all'
                                : 'px-4 py-2 rounded-xl bg-green-600 hover:bg-green-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm active:scale-95 transition-all'}
                            >
                              <MessageSquare className="h-4 w-4" />
                              <span>{waCloudEnabled ? 'wa.me' : (language === 'en' ? 'Send WhatsApp' : 'واٹس ایپ بھیجیں')}</span>
                            </a>
                          </>
                        ) : (
                          <span className="text-xs text-stone-400 italic">
                            {language === 'en' ? 'No Phone' : 'نمبر موجود نہیں'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-4 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between shrink-0">
              <span className="text-[11px] text-stone-500">
                {language === 'en' ? 'Direct 1-tap WhatsApp message to parent' : 'والدین کو ون ٹیپ ڈائریکٹ واٹس ایپ میسج'}
              </span>
              <button
                type="button"
                onClick={() => setIsAbsentModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 font-bold text-xs cursor-pointer"
              >
                {language === 'en' ? 'Close' : 'بند کریں'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
