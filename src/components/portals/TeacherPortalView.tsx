import React, { useState, useMemo } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { dataService } from '../../services/dataService';
import { getLocalTodayIso } from '../../utils/formatters';
import {
  Teacher,
  Student,
  AttendanceRecord,
  StudentProgress,
  Salary,
  TimetablePeriod,
  SyllabusTopic,
  StudentFee,
  ClassItem,
} from '../../types';
import {
  UserCheck,
  Calendar,
  BookOpen,
  Clock,
  CheckCircle2,
  Wallet,
  Printer,
  Sparkles,
  Plus,
  Search,
  DollarSign,
  ShieldCheck,
  Check,
  X,
  AlertCircle,
  Award,
  BookCheck,
  UserPlus,
  FileText,
  TrendingUp,
  Layers,
  ArrowRight,
  HandCoins,
} from 'lucide-react';
import { formatCurrency } from '../../utils/formatters';

export const TeacherPortalView: React.FC = () => {
  const { t, language } = useLanguage();
  const isUrdu = language === 'ur';
  const settings = dataService.getSettings();
  const teachers = dataService.getTeachers();
  const classes = dataService.getClasses();

  const currentUser = dataService.getCurrentUser();
  const isAdmin = currentUser?.role === 'admin';
  const isTeacherRole = currentUser?.role === 'teacher';

  // Active logged-in teacher (strictly locked if teacher is logged in)
  const initialTeacherId = useMemo(() => {
    if (currentUser?.teacherId) {
      return currentUser.teacherId;
    }
    return teachers[0]?.id || 1;
  }, [currentUser, teachers]);

  const [activeTeacherId, setActiveTeacherId] = useState<number>(initialTeacherId);
  const [refreshTick, setRefreshTick] = useState(0);
  const effectiveTeacherId = isTeacherRole && currentUser?.teacherId ? currentUser.teacherId : activeTeacherId;
  const activeTeacher = useMemo(
    () => teachers.find((t) => t.id === effectiveTeacherId) || teachers[0],
    [teachers, effectiveTeacherId]
  );

  // Active Tab
  const [activeTab, setActiveTab] = useState<'attendance' | 'students' | 'syllabus' | 'fees' | 'salary'>('attendance');

  // Teacher Timetable (Fetches all periods across all classes taught by this teacher)
  const teacherPeriods = useMemo(() => {
    return dataService.getTimetablePeriods(undefined, effectiveTeacherId);
  }, [effectiveTeacherId]);

  // Assigned Classes (Includes primary class, class incharge, and ALL classes where teacher teaches periods)
  const teacherClasses = useMemo(() => {
    const periodClassIds = Array.from(new Set(teacherPeriods.map((p) => p.classId)));
    return classes.filter(
      (c) =>
        c.teacherId === effectiveTeacherId ||
        (activeTeacher?.assignedClassId && c.id === activeTeacher.assignedClassId) ||
        periodClassIds.includes(c.id) ||
        (c.teacherName && (c.teacherName === activeTeacher?.fullName || c.teacherName === activeTeacher?.fullNameUrdu))
    );
  }, [classes, effectiveTeacherId, activeTeacher, teacherPeriods]);

  const [selectedClassId, setSelectedClassId] = useState<number>(() => teacherClasses[0]?.id || classes[0]?.id || 1);

  // Real-time students in the selected class
  const allStudents = dataService.getStudents();
  const classStudents = useMemo(() => {
    return allStudents.filter((s) => s.classId === selectedClassId);
  }, [allStudents, selectedClassId]);

  // Today's Local Date
  const todayStr = getLocalTodayIso();

  // ===================== TAB 1: ATTENDANCE STATE =====================
  const [attendanceDate, setAttendanceDate] = useState<string>(todayStr);
  const [markedAttendance, setMarkedAttendance] = useState<Record<number, 'Present' | 'Absent' | 'Late' | 'Leave'>>({});
  const [attendanceSaved, setAttendanceSaved] = useState(false);

  React.useEffect(() => {
    const saved = dataService.getAttendance(attendanceDate, selectedClassId);
    const map: Record<number, 'Present' | 'Absent' | 'Late' | 'Leave'> = {};
    saved.forEach((rec) => {
      map[rec.studentId] = rec.status;
    });
    setMarkedAttendance(map);
  }, [attendanceDate, selectedClassId, refreshTick]);

  // Handle Mark Single Attendance
  const handleSetStatus = (studentId: number, status: 'Present' | 'Absent' | 'Late' | 'Leave') => {
    setMarkedAttendance((prev) => ({ ...prev, [studentId]: status }));
    setAttendanceSaved(false);
  };

  const handleMarkAllPresent = () => {
    const updated: Record<number, 'Present' | 'Absent' | 'Late' | 'Leave'> = {};
    classStudents.forEach((s) => {
      updated[s.id] = 'Present';
    });
    setMarkedAttendance(updated);
    setAttendanceSaved(false);
  };

  const handleSaveAttendance = () => {
    const records: AttendanceRecord[] = classStudents.map((s) => ({
      id: Date.now() + s.id,
      studentId: s.id,
      classId: selectedClassId,
      date: attendanceDate,
      status: markedAttendance[s.id] || 'Present',
      markedBy: activeTeacher?.id,
      markedByName: activeTeacher?.fullName,
    }));

    dataService.saveAttendance(records);
    setRefreshTick(v => v + 1);
    setAttendanceSaved(true);
    setTimeout(() => setAttendanceSaved(false), 3000);
  };

  // ===================== TAB 2: REGISTER NEW STUDENT MODAL =====================
  const [isAddStudentOpen, setIsAddStudentOpen] = useState(false);
  const [studentForm, setStudentForm] = useState({
    fullName: '',
    fullNameUrdu: '',
    fatherName: '',
    fatherNameUrdu: '',
    dob: '',
    gender: 'Male' as 'Male' | 'Female',
    phone: '',
    guardianPhone: '',
    whatsapp: '',
    monthlyFee: 3500,
    feeConcessionPct: 0,
    feeConcessionReason: '',
    notes: '',
  });

  const handleRegisterStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentForm.fullName.trim()) return;

    const currentCount = dataService.getStudents().length;
    const admissionNo = `STD-${String(currentCount + 1).padStart(4, '0')}`;

    dataService.addStudent({
      admissionNo,
      fullName: studentForm.fullName.trim(),
      fullNameUrdu: studentForm.fullNameUrdu.trim() || studentForm.fullName.trim(),
      fatherName: studentForm.fatherName.trim() || 'Parent',
      fatherNameUrdu: studentForm.fatherNameUrdu.trim() || studentForm.fatherName.trim(),
      dob: studentForm.dob,
      gender: studentForm.gender,
      admissionDate: todayStr,
      classId: selectedClassId,
      monthlyFee: Number(studentForm.monthlyFee) || 3500,
      feeConcessionPct: Number(studentForm.feeConcessionPct) || 0,
      feeConcessionReason: studentForm.feeConcessionReason,
      phone: studentForm.phone,
      guardianPhone: studentForm.guardianPhone || studentForm.phone,
      whatsapp: studentForm.whatsapp || studentForm.phone,
      status: 'Regular',
      notes: studentForm.notes,
    });

    setIsAddStudentOpen(false);
    setStudentForm({
      fullName: '',
      fullNameUrdu: '',
      fatherName: '',
      fatherNameUrdu: '',
      dob: '2015-05-15',
      gender: 'Male',
      phone: '',
      guardianPhone: '',
      whatsapp: '',
      monthlyFee: 3500,
      feeConcessionPct: 0,
      feeConcessionReason: '',
      notes: '',
    });
  };

  // ===================== TAB 3: SYLLABUS TRACKER =====================
  const syllabusTopics = useMemo(
    () => dataService.getSyllabusTopics(undefined, activeTeacher?.id),
    [activeTeacher?.id, refreshTick]
  );
  const [isAddTopicOpen, setIsAddTopicOpen] = useState(false);
  const [topicForm, setTopicForm] = useState({
    subject: 'General Science',
    title: '',
    chapterNo: 'Chapter 1',
    totalLectures: 10,
    completedLectures: 0,
    targetCompletionDate: todayStr,
    notes: '',
  });

  const handleSaveTopic = (e: React.FormEvent) => {
    e.preventDefault();
    if (!topicForm.title.trim()) return;

    const cls = classes.find((c) => c.id === selectedClassId);
    dataService.saveSyllabusTopic({
      id: `syl_${Date.now()}`,
      classId: selectedClassId,
      className: cls?.name || 'Class',
      subject: topicForm.subject,
      teacherId: activeTeacher?.id,
      teacherName: activeTeacher?.fullName,
      title: topicForm.title.trim(),
      chapterNo: topicForm.chapterNo,
      totalLectures: Number(topicForm.totalLectures) || 10,
      completedLectures: Number(topicForm.completedLectures) || 0,
      status:
        Number(topicForm.completedLectures) >= Number(topicForm.totalLectures)
          ? 'Completed'
          : Number(topicForm.completedLectures) > 0
          ? 'In Progress'
          : 'Pending',
      targetCompletionDate: topicForm.targetCompletionDate,
      notes: topicForm.notes,
    });

    setRefreshTick(v => v + 1);
    setIsAddTopicOpen(false);
    setTopicForm({
      subject: 'General Science',
      title: '',
      chapterNo: 'Chapter 1',
      totalLectures: 10,
      completedLectures: 0,
      targetCompletionDate: todayStr,
      notes: '',
    });
  };

  const handleIncrementLecture = (topic: SyllabusTopic) => {
    const total = topic.totalLectures || 10;
    const next = Math.min(total, (topic.completedLectures || 0) + 1);
    const status = next >= total ? 'Completed' : 'In Progress';
    dataService.saveSyllabusTopic({
      ...topic,
      completedLectures: next,
      status,
    });
    setRefreshTick(v => v + 1);
  };

  const handleDeleteTopic = (id: string) => {
    dataService.deleteSyllabusTopic(id);
    setRefreshTick(v => v + 1);
  };

  // ===================== TAB 4: FEE COLLECTION & HANDOVER =====================
  const teacherFees = dataService.getFees().filter((f) => f.collectedByTeacherId === activeTeacher?.id);
  const pendingTeacherFees = teacherFees.filter((f) => f.handoverStatus === 'pending_with_teacher');
  const pendingAmount = pendingTeacherFees.reduce((sum, f) => sum + f.amountPaid, 0);

  const [feeStudentId, setFeeStudentId] = useState<number>(classStudents[0]?.id || 1);
  const [feeAmount, setFeeAmount] = useState<number>(3500);
  const [feeNotes, setFeeNotes] = useState('');
  const [feeSuccessMsg, setFeeSuccessMsg] = useState('');

  const handleCollectFee = (e: React.FormEvent) => {
    e.preventDefault();
    const st = classStudents.find((s) => s.id === feeStudentId);
    if (!st || !feeAmount) return;

    const receiptNo = `FEE-${Date.now().toString().slice(-6)}`;
    dataService.collectFeeByTeacher(
      {
        studentId: st.id,
        studentName: st.fullName,
        admissionNo: st.admissionNo,
        periodYear: new Date().getFullYear(),
        periodMonth: new Date().getMonth() + 1,
        monthlyFee: st.monthlyFee,
        concessionPct: st.feeConcessionPct || 0,
        concessionReason: st.feeConcessionReason,
        amountPaid: Number(feeAmount),
        paymentDate: todayStr,
        paymentMethod: 'Cash',
        receiptNo,
        notes: feeNotes || 'Collected at classroom by Class Teacher',
      },
      activeTeacher?.id || 1,
      activeTeacher?.fullName || 'Teacher'
    );

    setFeeSuccessMsg(`فیس کامیابی سے وصول ہو گئی! رسید نمبر: ${receiptNo}`);
    setTimeout(() => setFeeSuccessMsg(''), 4000);
  };

  // ===================== TAB 5: SALARIES =====================
  const teacherSalaries = dataService.getSalaries().filter((s) => s.teacherId === activeTeacher?.id);

  // Teacher Analytics summary
  const analytics = useMemo(() => {
    return dataService.getTeacherAnalytics(activeTeacher?.id || 1);
  }, [activeTeacher, markedAttendance, syllabusTopics, teacherFees]);

  return (
    <div className="p-3 sm:p-5 lg:p-6 space-y-6 max-w-[1920px] w-full mx-auto font-sans">
      {/* Teacher Top Profile Header & KPI Cards */}
      <div className="bg-white dark:bg-stone-900 rounded-3xl p-5 border border-stone-200 dark:border-stone-800 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center font-black text-xl shadow-md shadow-emerald-600/20 shrink-0">
              {activeTeacher?.fullName.charAt(0) || 'T'}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-black text-stone-900 dark:text-stone-100">
                  {isUrdu ? activeTeacher?.fullNameUrdu || activeTeacher?.fullName : activeTeacher?.fullName}
                </h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-bold border border-emerald-500/20">
                  {isUrdu ? 'پورٹل اساتذہ' : 'Teacher Portal'}
                </span>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                {activeTeacher?.designation || 'Class Teacher'} • {activeTeacher?.subjectSpecialty || 'Academics'} •{' '}
                {activeTeacher?.phone || '0333-xxxxxxx'}
              </p>
            </div>
          </div>

          {/* Teacher Selector for admin preview/testing only */}
          {isAdmin && (
            <div className="flex items-center gap-2 bg-stone-50 dark:bg-stone-800/80 p-2 rounded-2xl border border-stone-200 dark:border-stone-700">
              <span className="text-xs font-bold text-stone-500 dark:text-stone-400">
                {isUrdu ? 'استاد منتخب کریں:' : 'Switch Teacher:'}
              </span>
              <select
                value={effectiveTeacherId}
                onChange={(e) => setActiveTeacherId(Number(e.target.value))}
                className="py-1 px-3 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 text-xs font-bold focus:outline-none cursor-pointer"
              >
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Quick KPI Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-stone-100 dark:border-stone-800 text-xs">
          <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700/50">
            <span className="text-stone-400 block text-[10px] uppercase font-bold">
              {isUrdu ? 'زیرِ نگرانی طلباء' : 'Assigned Students'}
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-xl font-black text-stone-900 dark:text-stone-100 font-mono">
                {classStudents.length}
              </span>
              <span className="text-[10px] text-stone-400">students</span>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700/50">
            <span className="text-stone-400 block text-[10px] uppercase font-bold">
              {isUrdu ? 'نصاب کوریج' : 'Syllabus Progress'}
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-xl font-black text-teal-600 dark:text-teal-400 font-mono">
                {analytics.syllabusProgressPct}%
              </span>
              <span className="text-[10px] text-stone-400">completed</span>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700/50">
            <span className="text-stone-400 block text-[10px] uppercase font-bold">
              {isUrdu ? 'وصول شدہ فیس (کیش)' : 'Collected Fees'}
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono">
                {formatCurrency(pendingAmount)}
              </span>
              <span className="text-[9px] text-amber-600 font-bold">Pending Handover</span>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700/50">
            <span className="text-stone-400 block text-[10px] uppercase font-bold">
              {isUrdu ? 'ہفتہ وار پیریڈز' : 'Weekly Timetable'}
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-xl font-black text-indigo-600 dark:text-indigo-400 font-mono">
                {teacherPeriods.length}
              </span>
              <span className="text-[10px] text-stone-400">periods/week</span>
            </div>
          </div>
        </div>

        {/* Multi-Class Assignment Switcher Capsule (1 Teacher -> Multiple Classes) */}
        {teacherClasses.length > 0 && (
          <div className="pt-3 border-t border-stone-100 dark:border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-600 dark:text-[#39FFC8] shrink-0" />
              <span className="text-xs font-bold text-stone-700 dark:text-stone-300">
                {isUrdu ? 'میرے تفویض کردہ کلاسز (Multi-Class Load):' : 'My Teaching Classes & Assigned Workload:'}
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-[#39FFC8] font-bold">
                {teacherClasses.length} {isUrdu ? 'کلاسیں تفویض شدہ' : 'Classes Assigned'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {teacherClasses.map((cls) => {
                const isSelected = selectedClassId === cls.id;
                const clsStudentCount = allStudents.filter(s => s.classId === cls.id).length;
                return (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => {
                      setSelectedClassId(cls.id);
                      setMarkedAttendance({});
                      setAttendanceSaved(false);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30 scale-105 ring-2 ring-emerald-500/40'
                        : 'bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    <span>{cls.name}</span>
                    <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-stone-200 dark:bg-stone-700 text-stone-600 dark:text-stone-300'
                    }`}>
                      {clsStudentCount}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Interactive Navigation Tabs */}
        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-stone-100 dark:border-stone-800">
          <button
            type="button"
            onClick={() => setActiveTab('attendance')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'attendance'
                ? 'bg-[#0A6B63] text-white shadow-md'
                : 'bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300'
            }`}
          >
            <UserCheck className="h-4 w-4" />
            {isUrdu ? 'روزانہ حاضری و ٹائم ٹیبل' : 'Daily Attendance & Timing'}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('students')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'students'
                ? 'bg-[#0A6B63] text-white shadow-md'
                : 'bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300'
            }`}
          >
            <UserPlus className="h-4 w-4" />
            {isUrdu ? 'کلاس طلباء و نیا داخلہ' : 'My Students & Enroll Student'}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('syllabus')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'syllabus'
                ? 'bg-[#0A6B63] text-white shadow-md'
                : 'bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300'
            }`}
          >
            <BookCheck className="h-4 w-4" />
            {isUrdu ? 'نصاب و لیکچر ٹریکر' : 'Syllabus & Lecture Tracker'}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('fees')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'fees'
                ? 'bg-[#0A6B63] text-white shadow-md'
                : 'bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300'
            }`}
          >
            <HandCoins className="h-4 w-4" />
            {isUrdu ? 'فیس وصولی و ایڈمن کو حوالگی' : 'Fee Collection & Handover'}
            {pendingAmount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-amber-400 text-stone-900 font-bold font-mono">
                {pendingTeacherFees.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('salary')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'salary'
                ? 'bg-[#0A6B63] text-white shadow-md'
                : 'bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300'
            }`}
          >
            <Wallet className="h-4 w-4" />
            {isUrdu ? 'تنخواہ سلپس و واؤچرز' : 'Salary Slips & Vouchers'}
          </button>
        </div>
      </div>

      {/* ===================== TAB 1: ATTENDANCE & TIMETABLE ===================== */}
      {activeTab === 'attendance' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Class Attendance Form */}
          <div className="lg:col-span-7 bg-white dark:bg-stone-900 rounded-3xl p-5 border border-stone-200 dark:border-stone-800 space-y-4 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-stone-100 dark:border-stone-800">
              <div>
                <h3 className="font-black text-stone-900 dark:text-stone-100 text-base flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-emerald-600" />
                  <span>{isUrdu ? 'روزانہ طلباء حاضری مارک کریں' : 'Mark Daily Class Attendance'}</span>
                </h3>
                <p className="text-xs text-stone-500">
                  {classes.find((c) => c.id === selectedClassId)?.name || 'Class Students'} •{' '}
                  {classStudents.length} {isUrdu ? 'طلباء' : 'students enrolled'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={attendanceDate}
                  onChange={(e) => setAttendanceDate(e.target.value)}
                  className="py-1 px-2.5 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 text-xs font-bold font-mono"
                />
                <button
                  type="button"
                  onClick={handleMarkAllPresent}
                  className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 text-xs font-bold hover:bg-emerald-100 transition-all cursor-pointer"
                >
                  {isUrdu ? 'سب حاضر' : 'Mark All Present'}
                </button>
              </div>
            </div>

            {attendanceSaved && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2 animate-in fade-in">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{isUrdu ? 'حاضری کا ریکارڈ کامیابی سے محفوظ ہو گیا!' : 'Attendance successfully saved!'}</span>
              </div>
            )}

            <div className="space-y-2 max-h-[420px] overflow-y-auto pe-1 custom-scrollbar">
              {classStudents.map((s) => {
                const currentStatus = markedAttendance[s.id] || 'Present';
                return (
                  <div
                    key={s.id}
                    className="p-3 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700/60 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <h4 className="font-bold text-stone-900 dark:text-stone-100 truncate">
                        {isUrdu ? s.fullNameUrdu || s.fullName : s.fullName}
                      </h4>
                      <p className="text-[10px] text-stone-500 font-mono">Roll: {s.admissionNo} • Father: {s.fatherName}</p>
                    </div>

                    <div className="flex items-center gap-1">
                      {(['Present', 'Absent', 'Late', 'Leave'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleSetStatus(s.id, st)}
                          className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                            currentStatus === st
                              ? st === 'Present'
                                ? 'bg-emerald-600 text-white shadow-sm'
                                : st === 'Absent'
                                ? 'bg-rose-600 text-white shadow-sm'
                                : st === 'Late'
                                ? 'bg-amber-600 text-white shadow-sm'
                                : 'bg-cyan-600 text-white shadow-sm'
                              : 'bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400 hover:text-stone-900'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleSaveAttendance}
              className="w-full py-3 rounded-2xl bg-[#0A6B63] hover:bg-[#085750] text-white font-bold text-xs transition-all flex items-center justify-center gap-2 shadow-md cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{isUrdu ? 'حاضری محفوظ کریں (Save & Submit Attendance)' : 'Save & Submit Attendance'}</span>
            </button>
          </div>

          {/* Class Timetable & Timing Schedule */}
          <div className="lg:col-span-5 bg-white dark:bg-stone-900 rounded-3xl p-5 border border-stone-200 dark:border-stone-800 space-y-4 shadow-sm">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-indigo-600" />
                <h3 className="font-black text-stone-900 dark:text-stone-100 text-base">
                  {isUrdu ? 'کلاس ٹائم ٹیبل و اوقات' : 'My Schedule & Timetable'}
                </h3>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                {teacherPeriods.length} Periods
              </span>
            </div>

            {teacherPeriods.length === 0 ? (
              <div className="text-center py-10 text-stone-400 text-xs italic">
                {isUrdu ? 'اس استاد کا کوئی پیریڈ شیڈول نہیں ہے۔' : 'No periods scheduled for this teacher yet.'}
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[460px] overflow-y-auto pe-1 custom-scrollbar">
                {teacherPeriods.map((p) => (
                  <div
                    key={p.id}
                    className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700/60 space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-stone-900 dark:text-stone-100 text-sm">
                        {p.subjectName}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold font-mono">
                        Period {p.periodNumber}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-stone-500 dark:text-stone-400 text-[11px]">
                      <span>{p.className || 'Class'} • Room: {p.roomNo}</span>
                      <span className="font-mono font-semibold text-stone-700 dark:text-stone-300">
                        {p.startTime} – {p.endTime}
                      </span>
                    </div>
                    <div className="text-[10px] text-stone-400 pt-0.5">{p.dayOfWeek}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================== TAB 2: MY STUDENTS & ENROLL STUDENT ===================== */}
      {activeTab === 'students' && (
        <div className="bg-white dark:bg-stone-900 rounded-3xl p-5 border border-stone-200 dark:border-stone-800 space-y-4 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-100 dark:border-stone-800">
            <div>
              <h3 className="font-black text-stone-900 dark:text-stone-100 text-base flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                <span>{isUrdu ? 'میری کلاس کے طلباء اور نیا داخلہ' : 'Class Students & Direct Enrollment'}</span>
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {isUrdu
                  ? 'استاد اپنی کلاس کے تمام طلباء دیکھ سکتے ہیں اور نیا طالب علم براہ راست رجسٹر کر سکتے ہیں'
                  : 'View all students in your class and register new students directly from teacher portal'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setIsAddStudentOpen(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0A6B63] hover:bg-[#085750] text-white font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer self-start sm:self-auto"
            >
              <Plus className="h-4 w-4" />
              <span>{isUrdu ? 'نیا طالب علم رجسٹر کریں' : 'Register New Student'}</span>
            </button>
          </div>

          {/* Students Table */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-xs text-left sticky-first-col">
              <thead>
                <tr className="bg-stone-50 dark:bg-stone-800/80 text-stone-500 dark:text-stone-400 uppercase text-[10px] font-bold">
                  <th className="p-3 rounded-s-xl">Roll / Adm No</th>
                  <th className="p-3">Student Name</th>
                  <th className="p-3">Father Name</th>
                  <th className="p-3">Phone / Contact</th>
                  <th className="p-3">Monthly Fee</th>
                  <th className="p-3">Fee Status</th>
                  <th className="p-3 rounded-e-xl text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {classStudents.map((s) => (
                  <tr key={s.id} className="hover:bg-stone-50 dark:hover:bg-stone-800/40 transition-colors">
                    <td className="p-3 font-mono font-bold text-emerald-700 dark:text-emerald-400">{s.admissionNo}</td>
                    <td className="p-3 font-bold text-stone-900 dark:text-stone-100">
                      {isUrdu ? s.fullNameUrdu || s.fullName : s.fullName}
                    </td>
                    <td className="p-3 text-stone-600 dark:text-stone-300">
                      {isUrdu ? s.fatherNameUrdu || s.fatherName : s.fatherName}
                    </td>
                    <td className="p-3 font-mono text-stone-500 dark:text-stone-400">{s.phone || s.guardianPhone || '—'}</td>
                    <td className="p-3 font-mono font-bold text-stone-900 dark:text-stone-100">
                      {formatCurrency(s.monthlyFee)}
                      {s.feeConcessionPct > 0 && (
                        <span className="text-[10px] text-amber-600 ms-1 font-semibold">({s.feeConcessionPct}% off)</span>
                      )}
                    </td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                        Active
                      </span>
                    </td>
                    <td className="p-3 text-center">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                        {s.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================== TAB 3: SYLLABUS & LECTURE TRACKER ===================== */}
      {activeTab === 'syllabus' && (
        <div className="bg-white dark:bg-stone-900 rounded-3xl p-5 border border-stone-200 dark:border-stone-800 space-y-4 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-100 dark:border-stone-800">
            <div>
              <h3 className="font-black text-stone-900 dark:text-stone-100 text-base flex items-center gap-2">
                <BookCheck className="w-5 h-5 text-teal-600" />
                <span>{isUrdu ? 'نصاب کوریج و لیکچر ٹریکر' : 'Syllabus & Lecture Tracker'}</span>
              </h3>
              <p className="text-xs text-stone-500">
                {isUrdu
                  ? 'مضامین کے ابواب، مکمل شدہ لیکچرز کی تعداد اور ٹارگٹ کی تاریخیں ٹریک کریں'
                  : 'Track chapters, lectures delivered, and completion targets for your assigned classes'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setIsAddTopicOpen(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0A6B63] hover:bg-[#085750] text-white font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer self-start sm:self-auto"
            >
              <Plus className="h-4 w-4" />
              <span>{isUrdu ? 'نیا ٹاپک / چیپٹر شامل کریں' : 'Add Syllabus Topic'}</span>
            </button>
          </div>

          {/* Topics Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {syllabusTopics.map((topic) => {
              const total = topic.totalLectures || 10;
              const comp = topic.completedLectures || 0;
              const pct = Math.round((comp / total) * 100);

              return (
                <div
                  key={topic.id}
                  className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-300">
                        {topic.subject} • {topic.chapterNo}
                      </span>
                      <h4 className="font-bold text-stone-900 dark:text-stone-100 text-sm mt-1.5 leading-snug">
                        {topic.title}
                      </h4>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                        topic.status === 'Completed'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                      }`}
                    >
                      {topic.status}
                    </span>
                  </div>

                  {/* Progress Bar */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-stone-500">
                      <span>Lectures: {comp} / {total}</span>
                      <span className="font-bold font-mono">{pct}%</span>
                    </div>
                    <div className="w-full bg-stone-200 dark:bg-stone-700 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-emerald-500 h-full rounded-full transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {topic.notes && (
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 line-clamp-2 italic">
                      "{topic.notes}"
                    </p>
                  )}

                  <div className="pt-2 border-t border-stone-200/60 dark:border-stone-700/60 flex items-center justify-between">
                    <span className="text-[10px] text-stone-400 font-mono">
                      Target: {topic.targetCompletionDate || 'Open'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleIncrementLecture(topic)}
                      disabled={comp >= total}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] transition-all cursor-pointer disabled:opacity-40"
                    >
                      +1 Lecture Done
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTopic(topic.id)}
                      className="p-1 rounded-lg text-rose-500 hover:bg-rose-500/15 transition-colors cursor-pointer"
                      title={isUrdu ? 'حذف کریں' : 'Delete topic'}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================== TAB 4: FEE COLLECTION & HANDOVER TO ADMIN ===================== */}
      {activeTab === 'fees' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Fee Collection Form */}
          <div className="lg:col-span-5 bg-white dark:bg-stone-900 rounded-3xl p-5 border border-stone-200 dark:border-stone-800 space-y-4 shadow-sm">
            <div className="pb-3 border-b border-stone-100 dark:border-stone-800">
              <h3 className="font-black text-stone-900 dark:text-stone-100 text-base flex items-center gap-2">
                <DollarSign className="w-5 h-5 text-emerald-600" />
                <span>{isUrdu ? 'طالب علم سے فیس وصولی' : 'Collect Tuition Fee'}</span>
              </h3>
              <p className="text-xs text-stone-500">
                {isUrdu
                  ? 'کلاس روم میں وصول کی جانے والی فیس درج کریں، یہ ایڈمن کو حوالگی تک پینڈنگ رہے گی'
                  : 'Record fee collected at classroom. Marked as pending until handed over to Admin'}
              </p>
            </div>

            {feeSuccessMsg && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-xs font-bold animate-in fade-in">
                {feeSuccessMsg}
              </div>
            )}

            <form onSubmit={handleCollectFee} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-stone-700 dark:text-stone-300 mb-1">
                  طالب علم منتخب کریں (Select Student) *
                </label>
                <select
                  value={feeStudentId}
                  onChange={(e) => {
                    const sid = Number(e.target.value);
                    setFeeStudentId(sid);
                    const st = classStudents.find((s) => s.id === sid);
                    if (st) {
                      const eff = dataService.getStudentEffectiveFeeDetails(st);
                      setFeeAmount(eff.remainingBalance > 0 ? eff.remainingBalance : eff.netDue);
                    }
                  }}
                  className="w-full p-2.5 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 font-bold"
                >
                  {classStudents.map((s) => {
                    const eff = dataService.getStudentEffectiveFeeDetails(s);
                    const dueAmt = eff.remainingBalance > 0 ? eff.remainingBalance : eff.netDue;
                    return (
                    <option key={s.id} value={s.id}>
                      {s.admissionNo}: {s.fullName} ({isUrdu ? 'باقی/قابل ادائیگی' : 'Due'}: {formatCurrency(dueAmt)})
                    </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block font-bold text-stone-700 dark:text-stone-300 mb-1">
                  {isUrdu ? 'وصول شدہ رقم' : 'Amount Paid'} ({settings.currencySymbol || 'PKR'}) *
                </label>
                <input
                  type="number"
                  required
                  value={feeAmount}
                  onChange={(e) => setFeeAmount(Number(e.target.value))}
                  className="w-full p-2.5 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 font-mono font-bold text-sm"
                />
              </div>

              <div>
                <label className="block font-bold text-stone-700 dark:text-stone-300 mb-1">
                  تفصیل / ریمارکس (Notes / Remarks)
                </label>
                <input
                  type="text"
                  value={feeNotes}
                  onChange={(e) => setFeeNotes(e.target.value)}
                  placeholder="Monthly tuition fee paid in cash"
                  className="w-full p-2.5 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-2xl bg-[#0A6B63] hover:bg-[#085750] text-white font-bold text-xs transition-all flex items-center justify-center gap-2 shadow-md cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{isUrdu ? 'فیس وصولی درج کریں (Record Fee)' : 'Record Fee Payment'}</span>
              </button>
            </form>
          </div>

          {/* Pending Handover & History */}
          <div className="lg:col-span-7 bg-white dark:bg-stone-900 rounded-3xl p-5 border border-stone-200 dark:border-stone-800 space-y-4 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-stone-100 dark:border-stone-800">
              <div>
                <h3 className="font-black text-stone-900 dark:text-stone-100 text-base flex items-center gap-2">
                  <HandCoins className="w-5 h-5 text-amber-600" />
                  <span>{isUrdu ? 'کیش کی ایڈمن کو حوالگی' : 'Cash Handover to Admin'}</span>
                </h3>
                <p className="text-xs text-stone-500">
                  {pendingTeacherFees.length} {isUrdu ? 'فیسیں باقی ہیں' : 'fees pending handover'} ({isUrdu ? 'کل رقم' : 'Total'}: {formatCurrency(pendingAmount)})
                </p>
              </div>

              <div className="p-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-xs font-bold">
                {isUrdu ? 'پینڈنگ کیش' : 'Pending Cash'}: {formatCurrency(pendingAmount)}
              </div>
            </div>

            <div className="space-y-2.5 max-h-[400px] overflow-y-auto pe-1 custom-scrollbar">
              {teacherFees.length === 0 ? (
                <div className="text-center py-12 text-stone-400 text-xs italic">
                  {isUrdu ? 'ابھی تک کوئی فیس وصول نہیں کی گئی۔' : 'No fees collected by this teacher yet.'}
                </div>
              ) : (
                teacherFees.map((fee) => (
                  <div
                    key={fee.id}
                    className="p-3 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-stone-900 dark:text-stone-100">{fee.studentName}</span>
                        <span className="font-mono text-[10px] text-stone-400">({fee.admissionNo})</span>
                      </div>
                      <div className="text-[10px] text-stone-500 font-mono mt-0.5">
                        Receipt: {fee.receiptNo} • Date: {fee.paymentDate}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="font-mono font-bold text-stone-900 dark:text-stone-100 text-sm">
                        {formatCurrency(fee.amountPaid)}
                      </span>
                      {fee.handoverStatus === 'pending_with_teacher' ? (
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200 border border-amber-300 dark:border-amber-700">
                          ⏳ With Teacher
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700">
                          ✓ Deposited to Admin
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-900 dark:text-emerald-200">
              💡 <strong>نوٹ برائے حوالگی:</strong> استاد جب پرنسپل / ایڈمن آفس جا کر نقد کیش جمع کروائیں گے تو مین ایڈمن ڈیش بورڈ پر موجود <strong>"Receive / Confirm Deposit"</strong> بٹن پر کلک کر کے وصولی کی توثیق کرے گا اور رقم اسکول فنڈ لیجر میں درج ہو جائے گی۔
            </div>
          </div>
        </div>
      )}

      {/* ===================== TAB 5: SALARY SLIPS ===================== */}
      {activeTab === 'salary' && (
        <div className="bg-white dark:bg-stone-900 rounded-3xl p-5 border border-stone-200 dark:border-stone-800 space-y-4 shadow-sm">
          <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
            <h3 className="font-black text-stone-900 dark:text-stone-100 text-base flex items-center gap-2">
              <Wallet className="w-5 h-5 text-emerald-600" />
              <span>{isUrdu ? 'تنخواہ واؤچرز و سلپس' : 'Salary Disbursed Vouchers'}</span>
            </h3>
            <span className="text-xs text-stone-400 font-mono">{teacherSalaries.length} Slips on Record</span>
          </div>

          {teacherSalaries.length === 0 ? (
            <div className="text-center py-10 text-stone-400 text-xs italic">
              {isUrdu ? 'ابھی تک کوئی تنخواہ سلپ جاری نہیں ہوئی۔' : 'No salary disbursement slips recorded yet.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {teacherSalaries.map((sal) => (
                <div
                  key={sal.id}
                  className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 space-y-2 text-xs"
                >
                  <div className="flex justify-between items-center">
                    <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">{sal.slipNo}</span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                      Paid
                    </span>
                  </div>
                  <div className="text-base font-black text-stone-900 dark:text-stone-100 font-mono">
                    {formatCurrency(sal.netAmount)}
                  </div>
                  <div className="text-[10px] text-stone-400 font-mono">
                    Period: {sal.periodMonth}/{sal.periodYear} • Date: {sal.paymentDate}
                  </div>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="w-full py-1.5 rounded-xl bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 text-stone-800 dark:text-stone-200 text-[11px] font-bold flex items-center justify-center gap-1.5 mt-2 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Print Slip</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ===================== MODAL: REGISTER STUDENT ===================== */}
      {isAddStudentOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-lg max-h-[92dvh] overflow-y-auto border border-stone-200 dark:border-stone-800">
            <div className="flex items-center justify-between p-6 border-b border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <UserPlus className="h-5 w-5 text-emerald-600" />
                <span>{isUrdu ? 'نیا طالب علم داخل کریں' : 'Register New Student'}</span>
              </h3>
              <button
                onClick={() => setIsAddStudentOpen(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleRegisterStudent} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    Student Name (English) *
                  </label>
                  <input
                    type="text"
                    required
                    value={studentForm.fullName}
                    onChange={(e) => setStudentForm({ ...studentForm, fullName: e.target.value })}
                    placeholder="e.g. Ali Ahmed"
                    className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    طالب علم کا نام (اردو)
                  </label>
                  <input
                    type="text"
                    value={studentForm.fullNameUrdu}
                    onChange={(e) => setStudentForm({ ...studentForm, fullNameUrdu: e.target.value })}
                    placeholder="مثال: علی احمد"
                    className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    Father's Name (English)
                  </label>
                  <input
                    type="text"
                    value={studentForm.fatherName}
                    onChange={(e) => setStudentForm({ ...studentForm, fatherName: e.target.value })}
                    placeholder="Father Name"
                    className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    والد کا نام (اردو)
                  </label>
                  <input
                    type="text"
                    value={studentForm.fatherNameUrdu}
                    onChange={(e) => setStudentForm({ ...studentForm, fatherNameUrdu: e.target.value })}
                    placeholder="والد کا نام"
                    className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    رابطہ فون نمبر (Phone)
                  </label>
                  <input
                    type="text"
                    value={studentForm.phone}
                    onChange={(e) => setStudentForm({ ...studentForm, phone: e.target.value })}
                    placeholder="0300-1234567"
                    className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    ماہانہ ٹیوشن فیس (Monthly Fee PKR)
                  </label>
                  <input
                    type="number"
                    value={studentForm.monthlyFee}
                    onChange={(e) => setStudentForm({ ...studentForm, monthlyFee: Number(e.target.value) })}
                    className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500 font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {isUrdu ? 'تاریخ پیدائش (Date of Birth)' : 'Date of Birth'}
                  </label>
                  <input
                    type="date"
                    value={(studentForm as any).dob || ''}
                    onChange={(e) => setStudentForm({ ...studentForm, dob: e.target.value } as any)}
                    className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {isUrdu ? 'جنس (Gender)' : 'Gender'}
                  </label>
                  <select
                    value={(studentForm as any).gender || 'Male'}
                    onChange={(e) => setStudentForm({ ...studentForm, gender: e.target.value } as any)}
                    className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500 font-bold"
                  >
                    <option value="Male">Male / لڑکا</option>
                    <option value="Female">Female / لڑکی</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddStudentOpen(false)}
                  className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 font-bold cursor-pointer"
                >
                  منسوخ (Cancel)
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#0A6B63] hover:bg-[#085750] text-white font-bold cursor-pointer shadow-md"
                >
                  داخلہ مکمل کریں (Register Student)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================== MODAL: ADD SYLLABUS TOPIC ===================== */}
      {isAddTopicOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-md max-h-[92dvh] overflow-y-auto border border-stone-200 dark:border-stone-800">
            <div className="flex items-center justify-between p-6 border-b border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <BookCheck className="h-5 w-5 text-teal-600" />
                <span>{isUrdu ? 'نیا نصابی ٹاپک شامل کریں' : 'Add Syllabus Topic'}</span>
              </h3>
              <button
                onClick={() => setIsAddTopicOpen(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTopic} className="p-6 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  مضمون کا نام (Subject) *
                </label>
                <input
                  type="text"
                  required
                  value={topicForm.subject}
                  onChange={(e) => setTopicForm({ ...topicForm, subject: e.target.value })}
                  placeholder="e.g. Mathematics, Science, English"
                  className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  باب نمبر / یونٹ (Chapter / Unit)
                </label>
                <input
                  type="text"
                  value={topicForm.chapterNo}
                  onChange={(e) => setTopicForm({ ...topicForm, chapterNo: e.target.value })}
                  placeholder="e.g. Chapter 3: Force & Motion"
                  className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  عنوان / ٹاپک (Topic Title) *
                </label>
                <input
                  type="text"
                  required
                  value={topicForm.title}
                  onChange={(e) => setTopicForm({ ...topicForm, title: e.target.value })}
                  placeholder="e.g. Newton's Laws of Motion & Applications"
                  className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    کل متوقع لیکچرز (Total)
                  </label>
                  <input
                    type="number"
                    value={topicForm.totalLectures}
                    onChange={(e) => setTopicForm({ ...topicForm, totalLectures: Number(e.target.value) })}
                    className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    مکمل شدہ لیکچرز (Done)
                  </label>
                  <input
                    type="number"
                    value={topicForm.completedLectures}
                    onChange={(e) => setTopicForm({ ...topicForm, completedLectures: Number(e.target.value) })}
                    className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 font-mono font-bold"
                  />
                </div>
              </div>

              <div className="pt-3 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddTopicOpen(false)}
                  className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 font-bold cursor-pointer"
                >
                  منسوخ
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold cursor-pointer shadow-md"
                >
                  محفوظ کریں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
