import React, { useState, useMemo, useEffect } from 'react';
import { getLocalTodayIso } from '../../utils/formatters';
import { useLanguage } from '../../context/LanguageContext';
import { dataService } from '../../services/dataService';
import { InlineAdd } from '../common/InlineAdd';
import { findClash, validatePeriodTimes, planBatchPeriods, classDisplayName } from '../../services/timetableEngine';
import { TimetablePeriod } from '../../types';
import { 
  Calendar, Clock, Plus, Trash2, Edit2, AlertTriangle, 
  MapPin, User, BookOpen, Layers, CheckCircle2, Filter, X,
  Printer, Sparkles, Zap, Building2
} from 'lucide-react';

const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const PERIOD_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8];

export const TimetableScheduleView: React.FC = () => {
  const { t, language } = useLanguage();
  const isUrdu = language === 'ur';
  const isEn = language === 'en';
  const classes = dataService.getClasses();
  const teachers = dataService.getTeachers();
  const students = dataService.getStudents();
  const currentUser = dataService.getCurrentUser();

  const isStudent = currentUser?.role === 'student';
  const isTeacher = currentUser?.role === 'teacher';
  const isAdmin = currentUser?.role === 'admin' || (!isStudent && !isTeacher);

  // Scoped Student data
  const currentStudent = useMemo(() => {
    if (isStudent && currentUser?.studentId) {
      return students.find(s => s.id === currentUser.studentId) || students[0];
    }
    return students[0];
  }, [isStudent, currentUser, students]);

  const studentClass = useMemo(() => {
    return classes.find(c => c.id === currentStudent?.classId) || classes[0];
  }, [classes, currentStudent]);

  // Scoped Teacher data
  const currentTeacher = useMemo(() => {
    if (isTeacher && currentUser?.teacherId) {
      return teachers.find(t => t.id === currentUser.teacherId) || teachers[0];
    }
    return teachers[0];
  }, [isTeacher, currentUser, teachers]);

  const activeTeacherId = currentTeacher?.id;

  const [periods, setPeriods] = useState<TimetablePeriod[]>(() => dataService.getTimetablePeriods());
  useEffect(() => {
    const refresh = () => setPeriods(dataService.getTimetablePeriods());
    window.addEventListener('madrasa_db_ready', refresh);
    window.addEventListener('madrasa_data_updated', refresh);
    return () => {
      window.removeEventListener('madrasa_db_ready', refresh);
      window.removeEventListener('madrasa_data_updated', refresh);
    };
  }, []);
  const [selectedClassId, setSelectedClassId] = useState<number | 'all'>(() => {
    if (isStudent && studentClass?.id) return studentClass.id;
    return 'all';
  });
  const [selectedTeacherId, setSelectedTeacherId] = useState<number | 'all'>(() => {
    if (isTeacher && activeTeacherId) return activeTeacherId;
    return 'all';
  });

  // Modal State
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingPeriodId, setEditingPeriodId] = useState<string | null>(null);

  // Multi-Class Batch Scheduler State (Admin Feature)
  const settings = dataService.getSettings();
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchTeacherId, setBatchTeacherId] = useState<number>(teachers[0]?.id || 1);
  const [batchSuccessMsg, setBatchSuccessMsg] = useState('');
  const [batchRows, setBatchRows] = useState([
    { classId: classes[0]?.id || 1, subjectName: 'Mathematics', periodNumber: 1, startTime: '08:00 AM', endTime: '08:45 AM', roomNo: 'Room 101' },
    { classId: classes[1]?.id || classes[0]?.id || 1, subjectName: 'Physics & Science', periodNumber: 2, startTime: '08:45 AM', endTime: '09:30 AM', roomNo: 'Room 204' },
    { classId: classes[2]?.id || classes[0]?.id || 1, subjectName: 'Chemistry', periodNumber: 3, startTime: '09:30 AM', endTime: '10:15 AM', roomNo: 'Lab 1' },
    { classId: classes[3]?.id || classes[0]?.id || 1, subjectName: 'Advanced Math', periodNumber: 4, startTime: '10:45 AM', endTime: '11:30 AM', roomNo: 'Room 302' },
    { classId: classes[4]?.id || classes[0]?.id || 1, subjectName: 'General Science', periodNumber: 5, startTime: '11:30 AM', endTime: '12:15 PM', roomNo: 'Room 105' },
  ]);

  // Form State
  const [formData, setFormData] = useState<Omit<TimetablePeriod, 'id'>>({
    classId: classes[0]?.id || 1,
    className: classes[0]?.name || '',
    subjectName: 'Mathematics',
    teacherId: teachers[0]?.id || 1,
    teacherName: teachers[0]?.fullName || '',
    dayOfWeek: 'Monday',
    periodNumber: 1,
    startTime: '08:00 AM',
    endTime: '08:45 AM',
    roomNo: 'Room 101'
  });

  const [clashError, setClashError] = useState<string | null>(null);
  const [ttToast, setTtToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const showTtToast = (type: 'success' | 'error', text: string) => {
    setTtToast({ type, text });
    setTimeout(() => setTtToast(null), 4000);
  };

  // Role-Isolated Filtered Periods
  const filteredPeriods = useMemo(() => {
    return periods.filter(p => {
      if (isStudent) {
        // Students ONLY see their enrolled class's timetable
        const targetClassId = studentClass?.id || selectedClassId;
        return p.classId === targetClassId;
      }
      if (isTeacher && activeTeacherId) {
        // Teachers ONLY see periods assigned to themselves
        const matchTeacher = p.teacherId === activeTeacherId;
        const matchClass = selectedClassId === 'all' || p.classId === selectedClassId;
        return matchTeacher && matchClass;
      }
      // Admins see full institutional matrix
      const matchClass = selectedClassId === 'all' || p.classId === selectedClassId;
      const matchTeacher = selectedTeacherId === 'all' || p.teacherId === selectedTeacherId;
      return matchClass && matchTeacher;
    });
  }, [periods, selectedClassId, selectedTeacherId, isStudent, isTeacher, activeTeacherId, studentClass]);

  // D15 + Sweep B: detect real clashes across the whole timetable
  // (not just the filtered view) with the shared clash engine —
  // same day + overlapping slot + shared teacher, class, or room.
  const periodClashes = useMemo(() => {
    const map = new Map<string, string[]>();
    periods.forEach((p) => {
      const reasons: string[] = [];
      periods.forEach((other) => {
        if (other.id === p.id) return;
        const clash = findClash(p, [other], p.id);
        if (!clash.hasClash || clash.clashType === 'time') return;
        if (clash.clashType === 'teacher') reasons.push(isUrdu ? 'استاد کا تصادم' : 'Teacher clash');
        if (clash.clashType === 'class') reasons.push(isUrdu ? 'کلاس کا تصادم' : 'Class clash');
        if (clash.clashType === 'room') reasons.push(isUrdu ? 'کمرے کا تصادم' : 'Room clash');
      });
      if (reasons.length > 0) map.set(p.id, Array.from(new Set(reasons)));
    });
    return map;
  }, [periods, isUrdu]);

  const handleOpenAdd = (day?: typeof DAYS_OF_WEEK[number], periodNo?: number) => {
    if (isStudent) return; // Students cannot add
    setEditingPeriodId(null);
    setClashError(null);

    const defaultTeacherId = isTeacher && activeTeacherId ? activeTeacherId : (selectedTeacherId !== 'all' ? selectedTeacherId : (teachers[0]?.id || 1));
    const defaultTeacher = teachers.find(t => t.id === defaultTeacherId);
    const defaultClassId = selectedClassId !== 'all' ? selectedClassId : (classes[0]?.id || 1);
    const defaultClass = classes.find(c => c.id === defaultClassId);

    setFormData({
      classId: defaultClassId,
      className: defaultClass?.name || '',
      subjectName: 'Mathematics',
      teacherId: defaultTeacherId,
      teacherName: defaultTeacher?.fullName || '',
      dayOfWeek: day || 'Monday',
      periodNumber: periodNo || 1,
      startTime: '08:00 AM',
      endTime: '08:45 AM',
      roomNo: 'Room 101'
    });
    setModalOpen(true);
  };

  const handleOpenEdit = (p: TimetablePeriod) => {
    if (isStudent) return; // Students cannot edit
    setEditingPeriodId(p.id);
    setClashError(null);
    setFormData({
      classId: p.classId,
      className: p.className || '',
      subjectName: p.subjectName,
      teacherId: isTeacher && activeTeacherId ? activeTeacherId : p.teacherId,
      teacherName: isTeacher && currentTeacher ? currentTeacher.fullName : p.teacherName,
      dayOfWeek: p.dayOfWeek,
      periodNumber: p.periodNumber,
      startTime: p.startTime,
      endTime: p.endTime,
      roomNo: p.roomNo
    });
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (isStudent) return;

    const cls = classes.find(c => c.id === Number(formData.classId));
    const tch = isTeacher && activeTeacherId
      ? (teachers.find(t => t.id === activeTeacherId) || currentTeacher)
      : teachers.find(t => t.id === Number(formData.teacherId));

    if (!cls) {
      setClashError(isUrdu ? 'براہ کرم پہلے کوئی کلاس بنائیں یا منتخب کریں۔' : 'Please create or select a valid Class before saving a timetable period.');
      return;
    }
    if (!tch) {
      setClashError(isUrdu ? 'براہ کرم پہلے کوئی استاد شامل کریں یا منتخب کریں۔' : 'Please create or select an active Teacher before saving a timetable period.');
      return;
    }
    if (!String(formData.subjectName || '').trim()) {
      setClashError(isUrdu ? 'براہ کرم مضمون کا نام درج کریں۔' : 'Subject name is required.');
      return;
    }

    // Sweep B: strict HH:MM times with end after start.
    const timeCheck = validatePeriodTimes(formData.startTime, formData.endTime);
    if (!timeCheck.ok) {
      setClashError(timeCheck.error || 'Invalid period time.');
      return;
    }

    const normalizedForm = {
      ...formData,
      classId: cls.id,
      className: classDisplayName(cls),
      teacherId: tch.id,
      teacherName: tch.fullName,
      subjectName: formData.subjectName.trim(),
    };

    // Check clash
    const clash = dataService.checkTimetableClash(normalizedForm, editingPeriodId || undefined);
    if (clash.hasClash) {
      setClashError(clash.reason || 'Schedule conflict detected!');
      return;
    }

    const periodToSave: TimetablePeriod = {
      ...normalizedForm,
      id: editingPeriodId || `tp_${Date.now()}`,
    };

    try {
      dataService.saveTimetablePeriod(periodToSave);
    } catch (err) {
      setClashError(err instanceof Error ? err.message : 'Could not save period.');
      return;
    }
    if (selectedClassId !== 'all' && selectedClassId !== periodToSave.classId) {
      setSelectedClassId('all');
    }
    if (selectedTeacherId !== 'all' && selectedTeacherId !== periodToSave.teacherId) {
      setSelectedTeacherId('all');
    }
    setPeriods([...dataService.getTimetablePeriods()]);
    setModalOpen(false);
    showTtToast('success', isUrdu ? 'ٹائم ٹیبل پیریڈ محفوظ ہو گیا۔' : `Saved ${normalizedForm.subjectName} (${formData.dayOfWeek} P${formData.periodNumber}).`);
  };

  const handleDelete = (id: string) => {
    if (isStudent) return; // Students cannot delete
    if (window.confirm(isUrdu ? 'کیا آپ یہ پیریڈ حذف کرنا چاہتے ہیں؟' : 'Are you sure you want to delete this timetable period?')) {
      dataService.deleteTimetablePeriod(id);
      setPeriods(dataService.getTimetablePeriods());
      showTtToast('success', isUrdu ? 'پیریڈ حذف کر دیا گیا۔' : 'Timetable period deleted.');
    }
  };

  // Multi-Class Batch Scheduler Execution — Sweep B: plan and
  // validate the whole batch first (against the existing timetable
  // and within the batch itself); exact duplicates and clashes are
  // skipped with reasons instead of being saved blindly.
  const handleSaveBatch = (e: React.FormEvent) => {
    e.preventDefault();
    const tch = teachers.find(t => t.id === batchTeacherId);
    if (!tch) {
      setBatchSuccessMsg(isEn ? 'Please select a teacher first.' : 'براہ کرم پہلے استاد منتخب کریں۔');
      return;
    }

    const candidates: TimetablePeriod[] = [];
    DAYS_OF_WEEK.forEach(day => {
      batchRows.forEach((row, rowIdx) => {
        const cls = classes.find(c => c.id === row.classId);
        candidates.push({
          id: `tp_batch_${Date.now()}_${day}_${rowIdx}_${Math.random().toString(36).slice(2, 6)}`,
          classId: row.classId,
          className: classDisplayName(cls) || 'Class',
          subjectName: row.subjectName.trim(),
          teacherId: batchTeacherId,
          teacherName: tch.fullName,
          dayOfWeek: day,
          periodNumber: row.periodNumber,
          startTime: row.startTime,
          endTime: row.endTime,
          roomNo: row.roomNo,
        });
      });
    });

    const plan = planBatchPeriods(candidates, dataService.getTimetablePeriods());
    plan.toCreate.forEach((period) => dataService.saveTimetablePeriod(period));
    setPeriods(dataService.getTimetablePeriods());

    const createdCount = plan.toCreate.length;
    const skippedCount = plan.skipped.length;
    const skipDetail = plan.skipped
      .slice(0, 3)
      .map((sk) => `${sk.period.dayOfWeek} P${sk.period.periodNumber} (${sk.period.className}): ${sk.reason}`)
      .join(' ');
    setBatchSuccessMsg(
      isEn
        ? `Created ${createdCount} periods for ${tch.fullName}${skippedCount > 0 ? `; skipped ${skippedCount} (duplicates/clashes). ${skipDetail}` : ' — no clashes.'}`
        : `${tch.fullName} کے لیے ${createdCount} پیریڈز بن گئے${skippedCount > 0 ? `؛ ${skippedCount} چھوڑے گئے (ڈپلیکیٹ/تصادم)۔ ${skipDetail}` : ' — کوئی تصادم نہیں۔'}`
    );
    if (skippedCount === 0) {
      setTimeout(() => {
        setBatchModalOpen(false);
        setBatchSuccessMsg('');
      }, 1200);
    }
  };

  return (
    <div className="p-3 sm:p-5 lg:p-6 space-y-6 max-w-[1920px] w-full mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Calendar className="w-6 h-6 text-emerald-500" />
            <h2 className="text-xl lg:text-2xl font-black text-slate-900 dark:text-white">
              {isStudent
                ? (isUrdu ? 'میری کلاس کا ٹائم ٹیبل' : 'My Class Timetable')
                : isTeacher
                ? (isUrdu ? 'میرا تدریسی شیڈول و ٹائم ٹیبل' : 'My Faculty Schedule & Timetable')
                : (isUrdu ? 'نظام الاوقات و ٹائم ٹیبل' : 'Academic Timetable & Schedule')}
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isStudent
              ? (isUrdu ? 'آپ کی کلاس اور مضامین کے اساتذہ کا شیڈول (صرف برائے مطالعہ)' : 'Daily periods, subjects, and assigned teachers for your class.')
              : isTeacher
              ? (isUrdu ? 'ایڈمن کی طرف سے آپ کو تفویض کردہ پیریڈز اور کلاسز' : 'Periods and classrooms assigned to you for instruction.')
              : (isUrdu ? 'ہفتہ وار کلاسز اور اساتذہ کا ٹائم ٹیبل برائے تصادم چیکنگ' : 'Weekly periods schedule with automated teacher and classroom clash detection.')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Printable Timetable Button */}
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 font-bold text-xs shadow-xs transition-all cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{isUrdu ? 'ٹائم ٹیبل پرنٹ کریں' : 'Print Timetable'}</span>
          </button>

          {/* Admin Batch Scheduler Button */}
          {isAdmin && (
            <button
              type="button"
              onClick={() => setBatchModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white font-black text-xs shadow-lg shadow-indigo-600/20 transition-all cursor-pointer"
            >
              <Zap className="w-4 h-4 text-amber-300" />
              <span>{isUrdu ? 'ملٹی کلاس بیچ جنریٹر' : 'Multi-Class Batch Scheduler'}</span>
            </button>
          )}

          {!isStudent && (
            <button
              type="button"
              onClick={() => handleOpenAdd()}
              className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 transition-all hover:scale-105 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{isUrdu ? 'پیریڈ شامل کریں' : 'Add Period'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Save/Delete Confirmation Toast */}
      {ttToast && (
        <div className={`p-3 rounded-2xl border text-xs font-bold flex items-center justify-between ${ttToast.type === 'error' ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300' : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'}`}>
          <span>{ttToast.text}</span>
          <button type="button" onClick={() => setTtToast(null)} className="px-2 py-0.5 rounded bg-black/10 dark:bg-white/10">×</button>
        </div>
      )}

      {/* Filter Bar / Role Identification Banner */}
      {isStudent ? (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-cyan-500/10 border border-emerald-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center font-black shrink-0 shadow-md">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h4 className="font-black text-sm text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <span>{studentClass?.name || 'Class'}</span>
                <span className="text-xs font-normal text-stone-500">• {currentStudent?.fullName}</span>
              </h4>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {isEn ? 'Official class timetable scheduled by faculty & administration' : 'اساتذہ و انتظامیہ کی طرف سے تفویض کردہ سرکاری ٹائم ٹیبل'}
              </p>
            </div>
          </div>
          <span className="self-start sm:self-auto px-3.5 py-1.5 rounded-full text-xs font-bold bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-[#39FFC8] border border-emerald-300 dark:border-emerald-700 flex items-center gap-1.5 shadow-xs">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-[#39FFC8]" />
            {isEn ? 'Student Read-Only' : 'صرف برائے مطالعہ (محفوظ)'}
          </span>
        </div>
      ) : isTeacher ? (
        <div className="glass-card rounded-2xl p-3 flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Class Filter only for teacher */}
          <div className="flex items-center gap-2 w-full sm:w-72">
            <Layers className="w-4 h-4 text-slate-400 shrink-0" />
            <select
              value={selectedClassId}
              onChange={e => setSelectedClassId(e.target.value === 'all' ? 'all' : Number(e.target.value))}
              className="w-full py-1.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-bold focus:outline-none"
            >
              <option value="all">{isUrdu ? '🏢 تمام میری کلاسیں' : '🏢 All My Classes'}</option>
              {classes.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          {/* Teacher Identity Badge (Strict Isolation: No Other Teachers Visible) */}
          <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-teal-500/10 border border-teal-500/30 text-teal-800 dark:text-teal-300 text-xs font-bold self-stretch sm:self-auto justify-center">
            <User className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <span>{isUrdu ? `استاد: ${currentTeacher?.fullNameUrdu || currentTeacher?.fullName}` : `Faculty: ${currentTeacher?.fullName}`}</span>
            <span className="text-[10px] bg-teal-500/20 px-2 py-0.5 rounded-md font-mono">{isUrdu ? 'ذاتی ٹائم ٹیبل' : 'Isolated Workspace'}</span>
          </div>
        </div>
      ) : (
        <div className="glass-card rounded-2xl p-3 flex flex-col sm:flex-row gap-3">
          <div className="flex items-center gap-2 flex-1">
            <Layers className="w-4 h-4 text-slate-400" />
            <select
              value={selectedClassId}
              onChange={e => setSelectedClassId(e.target.value === 'all' ? 'all' : Number(e.target.value))}
              className="w-full py-1.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-bold focus:outline-none"
            >
              <option value="all">{isUrdu ? '🏢 تمام کلاسیں' : '🏢 All Classes'}</option>
              {classes.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 flex-1">
            <User className="w-4 h-4 text-slate-400" />
            <select
              value={selectedTeacherId}
              onChange={e => setSelectedTeacherId(e.target.value === 'all' ? 'all' : Number(e.target.value))}
              className="w-full py-1.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-bold focus:outline-none"
            >
              <option value="all">{isUrdu ? '👨‍🏫 تمام اساتذہ' : '👨‍🏫 All Teachers'}</option>
              {teachers.map(t => (
                <option key={t.id} value={t.id}>{t.fullName}</option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Timetable Weekly Matrix */}
      <div className="space-y-4">
        {DAYS_OF_WEEK.map(day => {
          const dayPeriods = filteredPeriods.filter(p => p.dayOfWeek === day);

          return (
            <div
              key={day}
              className="glass-card modern-card rounded-3xl p-4.5 border border-slate-200 dark:border-slate-800 space-y-3"
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="font-black text-sm text-slate-900 dark:text-white">{day}</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-bold">
                    {dayPeriods.length} Periods Scheduled
                  </span>
                  {dayPeriods.some((p) => periodClashes.has(p.id)) && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800 font-bold flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      {dayPeriods.filter((p) => periodClashes.has(p.id)).length} {isUrdu ? 'تصادم' : 'clash(es)'}
                    </span>
                  )}
                </div>

                {!isStudent && (
                  <button
                    onClick={() => handleOpenAdd(day)}
                    className="text-emerald-600 dark:text-emerald-400 hover:underline text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add to {day}</span>
                  </button>
                )}
              </div>

              {dayPeriods.length === 0 ? (
                <div className="text-center py-6 text-slate-400 text-xs italic">
                  {isStudent
                    ? (isUrdu ? `${day} کا کوئی پیریڈ شیڈول نہیں ہے۔` : `No periods scheduled for ${day}.`)
                    : (isUrdu ? `${day} کا کوئی پیریڈ شیڈول نہیں ہے۔ نیا پیریڈ شامل کرنے کے لیے اوپر کلک کریں۔` : `No periods scheduled for ${day}. Click above to add.`)}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  {dayPeriods
                    .sort((a, b) => a.periodNumber - b.periodNumber)
                    .map(p => (
                      <div
                        key={p.id}
                        className={`p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border space-y-2 transition-all text-xs relative group ${
                          periodClashes.has(p.id)
                            ? 'border-rose-400 dark:border-rose-700 ring-1 ring-rose-300 dark:ring-rose-800'
                            : 'border-slate-200 dark:border-slate-700/60 hover:border-emerald-500/40'
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pe-24">
                          <span className="pill-nowrap font-mono font-black text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md text-[10px]">
                            Period {p.periodNumber}
                          </span>
                          <span className="pill-nowrap text-[10px] text-slate-400 font-mono flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {p.startTime} - {p.endTime}
                          </span>
                        </div>

                        {periodClashes.has(p.id) && (
                          <div className="flex flex-wrap gap-1">
                            {periodClashes.get(p.id)!.map((reason) => (
                              <span key={reason} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800 text-[10px] font-bold">
                                <AlertTriangle className="w-3 h-3" />
                                {reason}
                              </span>
                            ))}
                          </div>
                        )}

                        <div>
                          <h4 className="font-black text-slate-900 dark:text-white leading-tight">
                            {p.subjectName}
                          </h4>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                            {p.className}
                          </p>
                        </div>

                        <div className="pt-2 border-t border-slate-200 dark:border-slate-700/50 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                          <span className="flex items-center gap-1 truncate max-w-[110px]" title={p.teacherName}>
                            <User className="w-3 h-3 text-cyan-500" />
                            {p.teacherName}
                          </span>
                          <span className="flex items-center gap-1 font-mono">
                            <MapPin className="w-3 h-3 text-amber-500" />
                            {p.roomNo}
                          </span>
                        </div>

                        {/* Action Hover Buttons (Hidden for Students) */}
                        {!isStudent && (
                          <div className="absolute top-2 end-2 flex items-center gap-1 bg-white dark:bg-slate-800 p-1 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm">
                            <button
                              onClick={() => handleOpenEdit(p)}
                              className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-emerald-600 cursor-pointer"
                              title="Edit"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleDelete(p.id)}
                              className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-rose-600 cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* --- ADD / EDIT TIMETABLE MODAL --- */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl">
            <div className="shrink-0 flex items-center justify-between px-6 pt-6 pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-black text-slate-900 dark:text-white text-base">
                {editingPeriodId
                  ? (isUrdu ? 'پیریڈ میں ترمیم کریں' : 'Edit Timetable Period')
                  : (isUrdu ? 'نیا پیریڈ شامل کریں' : 'Add Timetable Period')}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-900 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Clash Error Alert */}
            {clashError && (
              <div className="shrink-0 mx-6 mt-4 p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2 animate-shake">
                <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-rose-500" />
                <div>
                  <strong className="font-bold">{isUrdu ? 'ٹائم ٹیبل کا تصادم!' : 'Schedule Clash Detected!'}</strong>
                  <p className="mt-0.5">{clashError}</p>
                </div>
              </div>
            )}

            <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0 text-xs">
              <div className="flex-1 overflow-y-auto min-h-0 p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-slate-700 dark:text-slate-300 font-bold">
                      {isUrdu ? 'کلاس *' : 'Class *'}
                    </label>
                    <InlineAdd kind="class" label="+ Add Class" onCreated={(c) => setFormData({ ...formData, classId: c.id, className: c.name })} />
                  </div>
                  <select
                    value={formData.classId}
                    onChange={e => {
                      const id = Number(e.target.value);
                      const c = classes.find(item => item.id === id);
                      setFormData({ ...formData, classId: id, className: c?.name || '' });
                      setClashError(null);
                    }}
                    className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                  >
                    {classes.length === 0 && (
                      <option value={0}>{isUrdu ? 'پہلے کلاس بنائیں' : '— No classes created yet —'}</option>
                    )}
                    {classes.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-slate-700 dark:text-slate-300 font-bold">
                      {isUrdu ? 'استاد *' : 'Teacher *'}
                    </label>
                    {!isTeacher && <InlineAdd kind="teacher" label="+ Add Teacher" onCreated={(t) => setFormData({ ...formData, teacherId: t.id, teacherName: t.fullName })} />}
                  </div>
                  {isTeacher ? (
                    <div className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold flex items-center justify-between">
                      <span className="truncate">{currentTeacher?.fullName || currentUser?.fullName}</span>
                      <span className="text-[10px] bg-teal-500/20 text-teal-700 dark:text-teal-300 px-2 py-0.5 rounded font-mono shrink-0">🔒 {isUrdu ? 'لاگ ان استاد' : 'Self'}</span>
                    </div>
                  ) : (
                    <select
                      value={formData.teacherId}
                      onChange={e => {
                        const id = Number(e.target.value);
                        const t = teachers.find(item => item.id === id);
                        setFormData({ ...formData, teacherId: id, teacherName: t?.fullName || '' });
                        setClashError(null);
                      }}
                      className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                    >
                      {teachers.length === 0 && (
                        <option value={0}>{isUrdu ? 'پہلے استاد شامل کریں' : '— No teachers added yet —'}</option>
                      )}
                      {teachers.map(t => (
                        <option key={t.id} value={t.id}>{t.fullName}</option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                  {isUrdu ? 'مضمون کا نام *' : 'Subject Name *'}
                </label>
                <input
                  type="text"
                  required
                  list="timetable-subjects"
                  value={formData.subjectName}
                  onChange={e => setFormData({ ...formData, subjectName: e.target.value })}
                  placeholder={isUrdu ? 'مثلاً ریاضی، حفظ قرآن، فزکس، اردو' : 'e.g. Mathematics, Quran Hifz, Physics, English'}
                  className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                />
                <datalist id="timetable-subjects">
                  {[...new Set(periods.map((p) => p.subjectName).filter(Boolean))].map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
                <p className="text-[10px] text-slate-400 mt-1">{isUrdu ? 'موجودہ مضمون چنیں یا نیا نام لکھیں — نیا مضمون خود بن جائے گا۔' : 'Pick an existing subject or type a new name — it is added automatically.'}</p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">Day of Week *</label>
                  <select
                    value={formData.dayOfWeek}
                    onChange={e => {
                      setFormData({ ...formData, dayOfWeek: e.target.value as any });
                      setClashError(null);
                    }}
                    className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                  >
                    {DAYS_OF_WEEK.map(d => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                    {isUrdu ? 'پیریڈ نمبر *' : 'Period # *'}
                  </label>
                  <select
                    value={formData.periodNumber}
                    onChange={e => {
                      setFormData({ ...formData, periodNumber: Number(e.target.value) });
                      setClashError(null);
                    }}
                    className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                  >
                    {PERIOD_NUMBERS.map(n => (
                      <option key={n} value={n}>{isUrdu ? `پیریڈ ${n}` : `Period ${n}`}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                    {isUrdu ? 'کمرہ / ہال *' : 'Room / Hall *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.roomNo}
                    onChange={e => {
                      setFormData({ ...formData, roomNo: e.target.value });
                      setClashError(null);
                    }}
                    placeholder={isUrdu ? 'مثلاً کمرہ 101' : 'e.g. Room 101, Hall A'}
                    className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                    {isUrdu ? 'شروع وقت' : 'Start Time'}
                  </label>
                  <input
                    type="text"
                    value={formData.startTime}
                    onChange={e => setFormData({ ...formData, startTime: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                    {isUrdu ? 'اختتام وقت' : 'End Time'}
                  </label>
                  <input
                    type="text"
                    value={formData.endTime}
                    onChange={e => setFormData({ ...formData, endTime: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              </div>
              <div className="shrink-0 flex gap-3 px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="flex-1 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold hover:bg-slate-100"
                >
                  {isUrdu ? 'منسوخ کریں' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm shadow-lg shadow-emerald-500/20"
                >
                  {isUrdu ? 'محفوظ کریں' : 'Save Schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- MULTI-CLASS BATCH SCHEDULER MODAL (ADMIN ONLY) --- */}
      {batchModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-4xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="shrink-0 flex items-center justify-between px-6 pt-6 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-bold">
                  <Zap className="w-5 h-5 text-amber-300" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 dark:text-white text-base">
                    {isUrdu ? 'ملٹی کلاس بیچ ٹائم ٹیبل جنریٹر' : 'Multi-Class Batch Scheduler & Generator'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {isUrdu
                      ? '1 کلک میں ایک استاد کو بیک وقت 4 سے 5 کلاسز کے پیریڈز بغیر کسی تصادم کے تفویض کریں'
                      : 'Assign 1 teacher across 4-5 classes with specific period slots in 1-click without clashes.'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setBatchModalOpen(false)}
                className="text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {batchSuccessMsg && (
              <div className="shrink-0 mx-6 mt-4 p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{batchSuccessMsg}</span>
              </div>
            )}

            <form onSubmit={handleSaveBatch} className="flex flex-col flex-1 min-h-0 text-xs">
              <div className="flex-1 overflow-y-auto min-h-0 p-6 space-y-4">
              {/* Teacher Selector */}
              <div className="p-4 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <User className="w-4 h-4 text-indigo-500" />
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    {isUrdu ? 'استاد منتخب کریں:' : 'Select Faculty Member:'}
                  </span>
                </div>
                <select
                  value={batchTeacherId}
                  onChange={(e) => setBatchTeacherId(Number(e.target.value))}
                  className="w-full min-w-0 sm:w-auto sm:min-w-[240px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                >
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName} ({t.designation || 'Teacher'})
                    </option>
                  ))}
                </select>
              </div>

              {/* 5 Classes Matrix Rows */}
              <div className="space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  {isUrdu ? '5 تفویض کردہ کلاسز و پیریڈز کا شیڈول:' : '5 Assigned Classes & Periods Schedule:'}
                </div>

                {batchRows.map((row, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
                  >
                    <div className="sm:col-span-1 flex items-center gap-1.5">
                      <span className="w-6 h-6 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-black text-xs flex items-center justify-center">
                        {idx + 1}
                      </span>
                    </div>

                    <div className="sm:col-span-3">
                      <label className="text-[10px] text-slate-400 block mb-0.5">Class</label>
                      <select
                        value={row.classId}
                        onChange={(e) => {
                          const updated = [...batchRows];
                          updated[idx].classId = Number(e.target.value);
                          setBatchRows(updated);
                        }}
                        className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold text-xs"
                      >
                        {classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {classDisplayName(c)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-3">
                      <label className="text-[10px] text-slate-400 block mb-0.5">Subject</label>
                      <input
                        type="text"
                        required
                        value={row.subjectName}
                        onChange={(e) => {
                          const updated = [...batchRows];
                          updated[idx].subjectName = e.target.value;
                          setBatchRows(updated);
                        }}
                        placeholder="Subject Name"
                        className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold text-xs"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="text-[10px] text-slate-400 block mb-0.5">Period #</label>
                      <select
                        value={row.periodNumber}
                        onChange={(e) => {
                          const pNo = Number(e.target.value);
                          const updated = [...batchRows];
                          updated[idx].periodNumber = pNo;
                          // Auto set time
                          const times: Record<number, [string, string]> = {
                            1: ['08:00 AM', '08:45 AM'],
                            2: ['08:45 AM', '09:30 AM'],
                            3: ['09:30 AM', '10:15 AM'],
                            4: ['10:45 AM', '11:30 AM'],
                            5: ['11:30 AM', '12:15 PM'],
                            6: ['12:15 PM', '01:00 PM'],
                            7: ['01:30 PM', '02:15 PM'],
                            8: ['02:15 PM', '03:00 PM'],
                          };
                          if (times[pNo]) {
                            updated[idx].startTime = times[pNo][0];
                            updated[idx].endTime = times[pNo][1];
                          }
                          setBatchRows(updated);
                        }}
                        className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold text-xs"
                      >
                        {PERIOD_NUMBERS.map((n) => (
                          <option key={n} value={n}>
                            Period {n}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-3">
                      <label className="text-[10px] text-slate-400 block mb-0.5">Time & Room</label>
                      <div className="flex items-center gap-1">
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {row.startTime}
                        </span>
                        <input
                          type="text"
                          value={row.roomNo}
                          onChange={(e) => {
                            const updated = [...batchRows];
                            updated[idx].roomNo = e.target.value;
                            setBatchRows(updated);
                          }}
                          placeholder="Room"
                          className="w-20 p-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[11px]"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              </div>
              <div className="shrink-0 flex items-center justify-between px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                <span className="text-slate-400 text-[11px]">
                  {isUrdu
                    ? 'ہفتے کے تمام 6 ایام (پیر تا ہفتہ) میں خودکار اندراج ہو گا'
                    : 'Will generate conflict-free recurring periods for all 6 days (Mon-Sat)'}
                </span>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setBatchModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs flex items-center gap-2 shadow-lg shadow-indigo-600/30 cursor-pointer"
                  >
                    <Zap className="w-4 h-4 text-amber-300" />
                    <span>{isUrdu ? '5 کلاسز کا ٹائم ٹیبل ابھی جنریٹ کریں' : 'Generate 5-Class Timetable Now'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- PRINTABLE A4 TIMETABLE SHEET (FOR CLASS & FACULTY) --- */}
      <div className="print-only hidden print:block fixed inset-0 bg-white text-black p-8 font-sans">
        <div className="max-w-5xl mx-auto border-2 border-stone-900 p-6 rounded-2xl">
          {/* Header */}
          <div className="flex items-center justify-between border-b-2 border-stone-900 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-14 h-14 rounded-xl border border-stone-400 flex items-center justify-center font-bold text-lg">
                {(settings.schoolNameEn || 'S').charAt(0)}
              </div>
              <div>
                <h1 className="text-xl font-black uppercase tracking-tight">
                  {settings.schoolNameEn || settings.madrasaNameEn || 'Educational Institute'}
                </h1>
                <p className="text-xs text-stone-600">
                  {settings.address || settings.schoolAddress || 'Main Campus'}{settings.phonePrimary || settings.phone ? ` • Ph: ${settings.phonePrimary || settings.phone}` : ''}
                </p>
                <div className="text-xs font-black text-emerald-800 mt-1">
                  OFFICIAL INSTITUTIONAL MASTER TIMETABLE & CLASS SCHEDULE
                </div>
              </div>
            </div>
            <div className="text-right text-xs">
              <div className="font-bold">
                {isStudent
                  ? `Class: ${studentClass?.name || 'Class'}`
                  : isTeacher
                  ? `Teacher: ${currentTeacher?.fullName || 'Faculty'}`
                  : selectedClassId !== 'all'
                  ? `Class: ${classes.find((c) => c.id === selectedClassId)?.name}`
                  : 'Institution Timetable'}
              </div>
              <div className="text-[10px] text-stone-500 mt-1">Printed on: {new Date().toLocaleDateString()}</div>
            </div>
          </div>

          {/* Timetable Weekly Matrix Table */}
          <div className="py-4 overflow-x-auto print:overflow-visible">
            <table className="w-full min-w-[640px] print:min-w-0 text-[11px] text-left border-collapse border border-stone-900">
              <thead>
                <tr className="bg-stone-100 border-b border-stone-900">
                  <th className="py-2 px-2 border-r border-stone-900 w-16">Period</th>
                  <th className="py-2 px-2 border-r border-stone-900 w-24">Time Slot</th>
                  {DAYS_OF_WEEK.map((d) => (
                    <th key={d} className="py-2 px-2 border-r border-stone-900 text-center font-black">
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[1, 2, 3, 4, 5, 6].map((pNo) => {
                  const sampleP = filteredPeriods.find((p) => p.periodNumber === pNo);
                  const timeSlot = sampleP ? `${sampleP.startTime} - ${sampleP.endTime}` : `Period ${pNo}`;

                  return (
                    <tr key={pNo} className="border-b border-stone-400">
                      <td className="py-2 px-2 font-black border-r border-stone-900 bg-stone-50">
                        P-{pNo}
                      </td>
                      <td className="py-2 px-2 font-mono text-[10px] border-r border-stone-900 whitespace-nowrap">
                        {timeSlot}
                      </td>
                      {DAYS_OF_WEEK.map((d) => {
                        const cellPeriod = filteredPeriods.find(
                          (p) => p.dayOfWeek === d && p.periodNumber === pNo
                        );
                        return (
                          <td key={d} className="py-2 px-2 border-r border-stone-900 text-center align-top">
                            {cellPeriod ? (
                              <div>
                                <div className="font-bold text-stone-900">{cellPeriod.subjectName}</div>
                                <div className="text-[9px] text-stone-600">{cellPeriod.teacherName}</div>
                                <div className="text-[8px] text-stone-400 font-mono">
                                  {cellPeriod.roomNo} • {cellPeriod.className}
                                </div>
                              </div>
                            ) : (
                              <span className="text-stone-300">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Signatures Footer */}
          <div className="grid grid-cols-3 gap-8 pt-10 text-center text-xs">
            <div>
              <div className="border-t border-stone-400 pt-1 font-bold">Class Teacher</div>
            </div>
            <div>
              <div className="border-t border-stone-400 pt-1 font-bold">Academic Coordinator</div>
            </div>
            <div>
              <div className="border-t border-stone-400 pt-1 font-bold">Principal / Seal</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
