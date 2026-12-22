import React, { useState, useMemo } from 'react';
import {
  GraduationCap,
  Plus,
  Phone,
  Mail,
  Award,
  Banknote,
  X,
  Edit2,
  Trash2,
  ShieldCheck,
  CreditCard,
  Lock,
  QrCode,
  KeyRound,
  Check,
  Copy,
  BookOpen,
  UserCheck,
  TrendingUp,
  FileText,
  UserPlus,
  Eye,
  DollarSign,
  Calendar,
} from 'lucide-react';
import { Teacher, ClassItem, Student, SyllabusTopic } from '../../types';
import { dataService } from '../../services/dataService';
import { classesForTeacher } from '../../services/attendanceEngine';
import { nextEmployeeNo, validateTeacherInput, topicSyllabusPct, teacherStatusBadgeClass, teacherInitial, teacherDisplayName } from '../../services/teacherEngine';
import { formatCurrency, getLocalTodayIso, isValidPhone } from '../../utils/formatters';
import { formatSecretForDisplay, getOtpAuthUrl, generateQrDataUrl } from '../../utils/totp';
import { useLanguage } from '../../context/LanguageContext';
import { EmptyState } from '../common/EmptyState';
import { InlineAdd } from '../common/InlineAdd';

interface TeachersViewProps {
  teachers: Teacher[];
  classes: ClassItem[];
  onAddTeacher: (teacher: Omit<Teacher, 'id'>) => void;
  onUpdateTeacher: (id: number, teacher: Partial<Teacher>) => void;
  onDeleteTeacher?: (id: number) => void;
  onSwitchToTeacherPortal?: (teacherId: number) => void;
  /** Ctrl+K focus: filter to this teacher, highlight + open detail. */
  focusRequest?: { id: number; query: string; nonce: number } | null;
  /** Called once the focus request has been applied (Round-11). */
  onFocusConsumed?: () => void;
}

export const TeachersView: React.FC<TeachersViewProps> = ({
  teachers,
  classes,
  onAddTeacher,
  onUpdateTeacher,
  onDeleteTeacher,
  onSwitchToTeacherPortal,
  focusRequest,
  onFocusConsumed,
}) => {
  const { language } = useLanguage();
  const isEn = language === 'en';

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
  const [search, setSearch] = useState('');

  const filteredTeachers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return teachers;
    return teachers.filter(
      (t) =>
        t.fullName.toLowerCase().includes(q) ||
        (t.username || '').toLowerCase().includes(q) ||
        (t.employeeNo || '').toLowerCase().includes(q)
    );
  }, [teachers, search]);
  const [highlightId, setHighlightId] = useState<number | null>(null);

  // Detail / Activity Modal
  const [selectedTeacherForDetail, setSelectedTeacherForDetail] = useState<Teacher | null>(null);

  // Ctrl+K focus: filter, highlight + scroll, open the teacher detail.
  React.useEffect(() => {
    if (!focusRequest) return;
    const target = teachers.find((t) => t.id === focusRequest.id);
    if (!target) return;
    setSearch(focusRequest.query);
    setHighlightId(target.id);
    const scrollTimer = setTimeout(() => {
      document.getElementById(`teacher-card-${target.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
    const openTimer = setTimeout(() => {
      setSelectedTeacherForDetail(target);
      onFocusConsumed?.();
    }, 650);
    const clearTimer = setTimeout(() => setHighlightId(null), 6000);
    return () => {
      clearTimeout(scrollTimer);
      clearTimeout(openTimer);
      clearTimeout(clearTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest?.nonce]);
  const [detailTab, setDetailTab] = useState<'students' | 'syllabus' | 'fees' | 'creds'>('students');

  // QR Modal for viewing teacher 2FA setup
  const [qrTeacherModal, setQrTeacherModal] = useState<Teacher | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [teacherFormError, setTeacherFormError] = useState('');
  const [deleteTargetTeacher, setDeleteTargetTeacher] = useState<Teacher | null>(null);

  const [formData, setFormData] = useState({
    employeeNo: nextEmployeeNo(teachers),
    fullName: '',
    fullNameUrdu: '',
    cnic: '',
    designation: '',
    subjectSpecialty: '',
    qualification: '',
    joiningDate: getLocalTodayIso(),
    monthlySalary: 0,
    phone: '',
    bankAccount: '',
    status: 'Active' as Teacher['status'],
    username: '',
    password: '',
    assignedClassId: classes[0]?.id || 1,
    assignedClassIds: [] as number[],
    twoFactorEnabled: false,
    twoFactorSecret: '',
    twoFactorBackupCode: '',
    bloodGroup: '',
    photoPath: '',
    campusId: 'main',
  });

  const handleOpenAdd = () => {
    setEditingTeacher(null);
    setTeacherFormError('');
    setFormData({
      employeeNo: nextEmployeeNo(teachers),
      fullName: '',
      fullNameUrdu: '',
      cnic: '',
      designation: '',
      subjectSpecialty: '',
      qualification: '',
      joiningDate: getLocalTodayIso(),
      monthlySalary: 0,
      phone: '',
      bankAccount: '',
      status: 'Active',
      username: '',
      password: '',
      assignedClassId: classes[0]?.id || 1,
      assignedClassIds: classes[0]?.id ? [classes[0].id] : [],
      twoFactorEnabled: false,
      twoFactorSecret: '',
      twoFactorBackupCode: '',
      bloodGroup: '',
      photoPath: '',
      campusId: 'main',
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (teacher: Teacher) => {
    setEditingTeacher(teacher);
    setTeacherFormError('');
    const assignedList = classesForTeacher(teacher, classes);
    const firstAssigned = assignedList[0];
    setFormData({
      employeeNo: teacher.employeeNo,
      fullName: teacher.fullName || '',
      fullNameUrdu: teacher.fullNameUrdu || '',
      cnic: teacher.cnic || '',
      designation: teacher.designation || 'Teacher',
      subjectSpecialty: teacher.subjectSpecialty || '',
      qualification: teacher.qualification || '',
      joiningDate: teacher.joiningDate,
      monthlySalary: teacher.monthlySalary,
      phone: teacher.phone || '',
      bankAccount: teacher.bankAccount || '',
      status: teacher.status,
      username: teacher.username || '',
      password: '',
      assignedClassId: firstAssigned?.id || 0,
      assignedClassIds: assignedList.map((c) => c.id),
      twoFactorEnabled: teacher.twoFactorEnabled || false,
      twoFactorSecret: teacher.twoFactorSecret || '',
      twoFactorBackupCode: teacher.twoFactorBackupCode || '',
      bloodGroup: teacher.bloodGroup || '',
      photoPath: teacher.photoPath || '',
      campusId: teacher.campusId || 'main',
    });
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTeacherFormError('');
    if (formData.phone && !isValidPhone(formData.phone)) {
      setTeacherFormError(isEn ? 'Please enter a valid 10-15 digit contact number.' : 'براہ کرم درست فون نمبر (10 تا 15 ہندسے) درج کریں۔');
      return;
    }
    // Sweep B: trimmed non-empty name/username, unique username,
    // finite salary >= 0 (0 is savable).
    const validation = validateTeacherInput(
      {
        fullName: formData.fullName,
        fullNameUrdu: formData.fullNameUrdu,
        username: formData.username,
        monthlySalary: formData.monthlySalary,
      },
      teachers,
      dataService.getUsers(),
      editingTeacher?.id
    );
    if (!validation.ok) {
      setTeacherFormError(validation.errors[0]);
      return;
    }
    const fullName = formData.fullName.trim() || formData.fullNameUrdu.trim();
    const fullNameUrdu = formData.fullNameUrdu.trim() || formData.fullName.trim();
    try {
      if (editingTeacher) {
        onUpdateTeacher(editingTeacher.id, {
          fullName,
          fullNameUrdu,
          cnic: formData.cnic,
          designation: formData.designation,
          subjectSpecialty: formData.subjectSpecialty,
          qualification: formData.qualification,
          joiningDate: formData.joiningDate,
          monthlySalary: formData.monthlySalary,
          phone: formData.phone,
          bankAccount: formData.bankAccount,
          status: formData.status,
          username: formData.username.trim(),
          ...(formData.password.trim() ? { password: formData.password.trim() } : {}),
          assignedClassId: formData.assignedClassIds[0] || formData.assignedClassId || undefined,
          assignedClassIds: formData.assignedClassIds,
          twoFactorEnabled: formData.twoFactorEnabled,
          twoFactorSecret: formData.twoFactorSecret,
          twoFactorBackupCode: formData.twoFactorBackupCode,
          bloodGroup: formData.bloodGroup || undefined,
          photoPath: formData.photoPath || undefined,
          campusId: formData.campusId || 'main',
        });
      } else {
        onAddTeacher({
          userId: 0,
          employeeNo: formData.employeeNo,
          fullName,
          fullNameUrdu,
          cnic: formData.cnic,
          designation: formData.designation,
          subjectSpecialty: formData.subjectSpecialty,
          qualification: formData.qualification,
          joiningDate: formData.joiningDate,
          monthlySalary: formData.monthlySalary,
          phone: formData.phone,
          bankAccount: formData.bankAccount,
          status: formData.status,
          username: formData.username.trim(),
          ...(formData.password.trim() ? { password: formData.password.trim() } : {}),
          assignedClassId: formData.assignedClassIds[0] || formData.assignedClassId || undefined,
          assignedClassIds: formData.assignedClassIds,
          twoFactorEnabled: formData.twoFactorEnabled,
          twoFactorSecret: formData.twoFactorSecret,
          twoFactorBackupCode: formData.twoFactorBackupCode,
          bloodGroup: formData.bloodGroup || undefined,
          photoPath: formData.photoPath || undefined,
          campusId: formData.campusId || 'main',
        });
      }
    } catch (err) {
      setTeacherFormError(err instanceof Error ? err.message : (isEn ? 'Could not save teacher.' : 'استاد محفوظ نہیں ہو سکا۔'));
      return;
    }
    setIsModalOpen(false);
  };

  // Selected Teacher detail data
  const detailAnalytics = selectedTeacherForDetail
    ? dataService.getTeacherAnalytics(selectedTeacherForDetail.id)
    : null;
  const detailStudents = selectedTeacherForDetail
    ? dataService.getTeacherStudents(selectedTeacherForDetail.id)
    : [];
  const detailSyllabus = selectedTeacherForDetail
    ? dataService.getSyllabusTopics(undefined, selectedTeacherForDetail.id)
    : [];
  const detailFees = selectedTeacherForDetail
    ? dataService.getFees().filter((f) => f.collectedByTeacherId === selectedTeacherForDetail.id)
    : [];

  return (
    <div className="space-y-6 pb-20 lg:pb-8 font-sans">
      {/* Header */}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <GraduationCap className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
            {isEn ? 'Teachers & Academic Faculty' : 'اساتذہ و تدریسی عملہ'}
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {isEn
              ? `Total Faculty: ${teachers.length} • Click on any teacher branch card to inspect their classroom, students, syllabus & collections`
              : `کل اساتذہ: ${teachers.length} • کسی بھی استاد پر کلک کر کے ان کے طلباء، نصاب و کارکردگی کا جائزہ لیں`}
          </p>
        </div>

        <input
          type="search"
          autoFocus
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={isEn ? 'Search teacher…' : 'استاد تلاش کریں…'}
          className="px-3 py-2.5 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 self-start sm:self-auto"
        />
        <button
          onClick={handleOpenAdd}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0A6B63] hover:bg-[#085750] text-white font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          {isEn ? 'Add New Teacher' : 'نیا استاد شامل کریں'}
        </button>
      </div>

      {/* Teachers Grid */}
      {filteredTeachers.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-stone-900 border border-dashed border-stone-300 dark:border-stone-700">
          <EmptyState
            icon={GraduationCap}
            title={teachers.length === 0 ? (isEn ? 'No teachers yet' : 'ابھی کوئی استاد نہیں') : (isEn ? 'No matching teachers' : 'کوئی استاد نہیں ملا')}
            description={
              teachers.length === 0
                ? isEn
                  ? 'Add your first teacher to assign classes, attendance and payroll.'
                  : 'کلاس، حاضری اور تنخواہ کے لیے پہلا استاد شامل کریں۔'
                : isEn
                  ? 'Try a different name, username or employee number.'
                  : 'مختلف نام، یوزرنیم یا ملازم نمبر آزمائیں۔'
            }
            actionLabel={teachers.length === 0 ? (isEn ? 'Add New Teacher' : 'نیا استاد شامل کریں') : undefined}
            onAction={teachers.length === 0 ? handleOpenAdd : undefined}
            secondaryLabel={teachers.length > 0 ? (isEn ? 'Clear search' : 'تلاش صاف کریں') : undefined}
            onSecondary={teachers.length > 0 ? () => setSearch('') : undefined}
          />
        </div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredTeachers.map((teacher) => {
          const teacherClasses = classesForTeacher(teacher, classes);
          const teacherAnalytics = dataService.getTeacherAnalytics(teacher.id);

          return (
            <div
              key={teacher.id}
              id={`teacher-card-${teacher.id}`}
              className={`bg-white dark:bg-stone-900 rounded-3xl border p-5 shadow-xs hover:shadow-md transition-all duration-300 flex flex-col justify-between group ${highlightId === teacher.id ? 'border-emerald-400 ring-2 ring-emerald-400/60' : 'border-stone-200/80 dark:border-stone-800'}`}
            >
              <div className="space-y-3">
                {/* Header Card */}
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-[#0A6B63] to-teal-500 text-white flex items-center justify-center font-bold text-base shadow-sm shrink-0 border border-emerald-400/30">
                      {teacherInitial(teacher.fullName)}
                    </div>
                    <div>
                      <h3 className="font-bold text-stone-900 dark:text-stone-100 text-sm group-hover:text-emerald-600 transition-colors">
                        {teacherDisplayName(teacher, isEn)}
                      </h3>
                      <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        {teacher.subjectSpecialty || teacher.designation || (isEn ? 'Faculty' : 'استاد')}
                      </p>
                      <p className="text-[10px] text-stone-400 font-mono">ID: {teacher.employeeNo}</p>
                    </div>
                  </div>

                  <span className="pill-nowrap px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                    {teacher.designation || 'Teacher'}
                  </span>
                </div>

                {/* KPI Metrics */}
                <div className="grid grid-cols-3 gap-2 py-2 border-y border-stone-100 dark:border-stone-800 text-center text-[10px]">
                  <div className="p-1.5 rounded-xl bg-stone-50 dark:bg-stone-800/60">
                    <span className="text-stone-400 block font-semibold">{isEn ? 'Students' : 'طلباء'}</span>
                    <span className="font-bold text-stone-900 dark:text-stone-100 font-mono text-xs">
                      {teacherAnalytics.studentCount}
                    </span>
                  </div>
                  <div className="p-1.5 rounded-xl bg-stone-50 dark:bg-stone-800/60">
                    <span className="text-stone-400 block font-semibold">{isEn ? 'Syllabus' : 'نصاب'}</span>
                    <span className="font-bold text-teal-600 dark:text-teal-400 font-mono text-xs">
                      {teacherAnalytics.syllabusProgressPct}%
                    </span>
                  </div>
                  <div className="p-1.5 rounded-xl bg-stone-50 dark:bg-stone-800/60" title={isEn ? 'Classroom fees collected by teacher awaiting deposit to Admin' : 'استاد کی وصول کردہ فیس جو ایڈمن کو جمع کرانا باقی ہے'}>
                    <span className="text-stone-400 block font-semibold">{isEn ? 'Cash Handover' : 'ہینڈ اوور بقایا'}</span>
                    <span className="font-bold text-amber-600 font-mono text-xs">
                      {formatCurrency(teacherAnalytics.pendingAmount)}
                    </span>
                  </div>
                </div>

                {/* Details */}
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between text-stone-600 dark:text-stone-300">
                    <span className="flex items-center gap-1.5 text-stone-500">
                      <Phone className="h-3.5 w-3.5" />
                      {isEn ? 'Phone:' : 'فون:'}
                    </span>
                    <span className="font-mono text-[11px] font-bold">{teacher.phone || '—'}</span>
                  </div>

                  <div className="flex items-center justify-between text-stone-600 dark:text-stone-300">
                    <span className="flex items-center gap-1.5 text-stone-500">
                      <Lock className="h-3.5 w-3.5 text-indigo-600" />
                      {isEn ? 'Portal Login:' : 'لاگ ان پورٹل:'}
                    </span>
                    <span className="font-mono text-[11px] font-bold text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/50 px-2 py-0.5 rounded">
                      {teacher.username || 'teacher'} / ••••••
                    </span>
                  </div>

                  {/* Assigned Classes */}
                  <div className="pt-1">
                    <span className="text-[10px] font-semibold text-stone-400 block mb-1">
                      {isEn ? 'Assigned Classes:' : 'اسائن کردہ کلاسز:'}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {teacherClasses.length === 0 ? (
                        <span className="text-[11px] text-stone-400 italic">
                          {isEn ? 'No class assigned' : 'کوئی کلاس اسائن نہیں'}
                        </span>
                      ) : (
                        teacherClasses.map((c) => (
                          <span
                            key={c.id}
                            className="px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold border border-emerald-200/50 dark:border-emerald-800/40"
                          >
                            {isEn ? c.name : (c.nameUrdu || c.name)}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {/* Button to View Activity & Students */}
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTeacherForDetail(teacher);
                      setDetailTab('students');
                    }}
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-teal-50 to-emerald-50 hover:from-teal-100 hover:to-emerald-100 dark:from-teal-950/40 dark:to-emerald-950/40 text-teal-800 dark:text-teal-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-teal-200/60 dark:border-teal-800/40 shadow-xs active:scale-98"
                  >
                    <Award className="h-3.5 w-3.5 text-teal-600" />
                    <span>{isEn ? 'View Students, Syllabus & Analytics' : 'طلباء، نصاب و کارکردگی دیکھیں'}</span>
                  </button>
                </div>
              </div>

              {/* Footer card */}
              <div className="pt-3 mt-3 border-t border-stone-100 dark:border-stone-800 flex justify-between items-center text-xs">
                <span className="text-[10px] text-stone-400 font-mono">
                  {isEn ? 'Salary:' : 'تنخواہ:'} {formatCurrency(teacher.monthlySalary)}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handleOpenEdit(teacher)}
                    title={isEn ? "Edit Details" : "ترمیم کریں"}
                    aria-label={isEn ? "Edit Details" : "ترمیم کریں"}
                    className="p-2 rounded-lg bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-900/60 dark:hover:bg-emerald-800/70 text-emerald-800 dark:text-emerald-200 border border-emerald-300/70 dark:border-emerald-700/60 transition-colors cursor-pointer"
                  >
                    <Edit2 className="h-4 w-4" />
                  </button>
                  {onDeleteTeacher && (
                    <button
                      onClick={() => setDeleteTargetTeacher(teacher)}
                      title={isEn ? "Delete" : "حذف کریں"}
                      aria-label={isEn ? "Delete" : "حذف کریں"}
                      className="p-2 rounded-lg bg-rose-100 hover:bg-rose-200 dark:bg-rose-900/60 dark:hover:bg-rose-800/70 text-rose-800 dark:text-rose-200 border border-rose-300/70 dark:border-rose-700/60 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${teacherStatusBadgeClass(teacher.status)}`}>
                    {teacher.status}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      )}

      {/* ===================== TEACHER DETAIL / ACTIVITY MODAL ===================== */}
      {selectedTeacherForDetail && detailAnalytics && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-4xl max-h-[92dvh] overflow-hidden border border-stone-200 dark:border-stone-800 flex flex-col animate-in fade-in my-auto">
            {/* Modal Header */}
            <div className="shrink-0 p-6 border-b border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/60 flex items-center justify-between">
              <div className="flex items-center gap-3.5">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-[#0A6B63] to-teal-500 text-white flex items-center justify-center font-bold text-xl shadow-md shrink-0">
                  {teacherInitial(selectedTeacherForDetail.fullName)}
                </div>
                <div>
                  <h3 className="text-lg font-black text-stone-900 dark:text-stone-100">
                    {teacherDisplayName(selectedTeacherForDetail, false)} ({selectedTeacherForDetail.fullName || ''})
                  </h3>
                  <p className="text-xs text-stone-500">
                    {selectedTeacherForDetail.designation} • {selectedTeacherForDetail.subjectSpecialty} • Tel: {selectedTeacherForDetail.phone}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setSelectedTeacherForDetail(null)}
                className="p-2 rounded-xl text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal KPI Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-5 bg-stone-50/50 dark:bg-stone-900/50 border-b border-stone-100 dark:border-stone-800 text-xs">
              <div className="p-3 rounded-2xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700">
                <span className="text-stone-400 block text-[10px] uppercase font-bold">
                  {isEn ? 'Total Students' : 'کل طلباء'}
                </span>
                <span className="text-lg font-black text-stone-900 dark:text-stone-100 font-mono">
                  {detailStudents.length}
                </span>
              </div>

              <div className="p-3 rounded-2xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700">
                <span className="text-stone-400 block text-[10px] uppercase font-bold">
                  {isEn ? 'Syllabus Coverage' : 'نصاب کوریج'}
                </span>
                <span className="text-lg font-black text-teal-600 dark:text-teal-400 font-mono">
                  {detailAnalytics.syllabusProgressPct}%
                </span>
              </div>

              <div className="p-3 rounded-2xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700">
                <span className="text-stone-400 block text-[10px] uppercase font-bold">
                  {isEn ? 'Pending Fee Handover' : 'کیش پینڈنگ حوالگی'}
                </span>
                <span className="text-lg font-black text-amber-600 font-mono">
                  {formatCurrency(detailAnalytics.pendingAmount)}
                </span>
              </div>

              <div className="p-3 rounded-2xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700">
                <span className="text-stone-400 block text-[10px] uppercase font-bold">
                  {isEn ? 'Weekly Periods' : 'ہفتہ وار پیریڈز'}
                </span>
                <span className="text-lg font-black text-indigo-600 dark:text-indigo-400 font-mono">
                  {dataService.getTimetablePeriods(undefined, selectedTeacherForDetail.id).length}
                </span>
              </div>
            </div>

            {/* Modal Tabs */}
            <div className="flex gap-2 px-6 pt-3 border-b border-stone-100 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-x-auto">
              <button
                type="button"
                onClick={() => setDetailTab('students')}
                className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                  detailTab === 'students'
                    ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                    : 'border-transparent text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                }`}
              >
                {isEn ? `Enrolled Students (${detailStudents.length})` : `زیرِ نگرانی طلباء (${detailStudents.length})`}
              </button>

              <button
                type="button"
                onClick={() => setDetailTab('syllabus')}
                className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                  detailTab === 'syllabus'
                    ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                    : 'border-transparent text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                }`}
              >
                {isEn ? `Syllabus Topics (${detailSyllabus.length})` : `نصاب و مضامین (${detailSyllabus.length})`}
              </button>

              <button
                type="button"
                onClick={() => setDetailTab('fees')}
                className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                  detailTab === 'fees'
                    ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                    : 'border-transparent text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                }`}
              >
                {isEn ? `Fee Collections (${detailFees.length})` : `فیس وصولی ریکارڈ (${detailFees.length})`}
              </button>

              <button
                type="button"
                onClick={() => setDetailTab('creds')}
                className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                  detailTab === 'creds'
                    ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                    : 'border-transparent text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                }`}
              >
                {isEn ? 'Portal Credentials' : 'لاگ ان و پورٹل معلومات'}
              </button>
            </div>

            {/* Modal Body Content */}
            <div className="flex-1 overflow-y-auto min-h-0 p-6 custom-scrollbar space-y-4">
              {detailTab === 'students' && (
                <div className="space-y-3">
                  {detailStudents.length === 0 ? (
                    <div className="text-center py-10 text-stone-400 text-xs italic">
                      {isEn ? 'No students enrolled in this teacher’s class yet.' : 'اس استاد کی کلاس میں کوئی طالب علم درج نہیں ہے۔'}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[680px] text-xs text-left sticky-first-col">
                        <thead>
                          <tr className="bg-stone-50 dark:bg-stone-800 text-stone-500 uppercase text-[10px] font-bold">
                            <th className="p-2.5">{isEn ? 'Roll No' : 'رول نمبر'}</th>
                            <th className="p-2.5">{isEn ? 'Student Name' : 'طالب علم کا نام'}</th>
                            <th className="p-2.5">{isEn ? 'Father Name' : 'والد کا نام'}</th>
                            <th className="p-2.5">{isEn ? 'Contact' : 'رابطہ'}</th>
                            <th className="p-2.5">{isEn ? 'Monthly Fee' : 'ماہانہ فیس'}</th>
                            <th className="p-2.5 text-center">{isEn ? 'Status' : 'حیثیت'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                          {detailStudents.map((s) => (
                            <tr key={s.id} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                              <td className="p-2.5 font-mono font-bold text-emerald-700">{s.admissionNo}</td>
                              <td className="p-2.5 font-bold text-stone-900 dark:text-stone-100">
                                {isEn ? s.fullName : (s.fullNameUrdu || s.fullName)}
                              </td>
                              <td className="p-2.5 text-stone-600">{s.fatherName}</td>
                              <td className="p-2.5 font-mono text-stone-500">{s.phone || s.guardianPhone || '—'}</td>
                              <td className="p-2.5 money font-bold">{formatCurrency(s.monthlyFee)}</td>
                              <td className="p-2.5 text-center">
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700">
                                  {s.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {detailTab === 'syllabus' && (
                <div className="space-y-3">
                  {detailSyllabus.length === 0 ? (
                    <div className="text-center py-10 text-stone-400 text-xs italic">
                      {isEn ? 'No syllabus topics recorded yet.' : 'کوئی نصابی موضوعات درج نہیں ہیں۔'}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {detailSyllabus.map((topic) => {
                        const total = topic.totalLectures || 0;
                        const comp = Math.min(topic.completedLectures || 0, total || topic.completedLectures || 0);
                        const pct = topicSyllabusPct(topic);

                        return (
                          <div
                            key={topic.id}
                            className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 space-y-2 text-xs"
                          >
                            <div className="flex justify-between items-start">
                              <span className="font-bold text-stone-900 dark:text-stone-100">{topic.title}</span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 text-teal-800">
                                {topic.status}
                              </span>
                            </div>
                            <div className="text-[11px] text-stone-500">
                              {topic.subject} • {topic.chapterNo}
                            </div>
                            <div className="space-y-1">
                              <div className="flex justify-between text-[10px] text-stone-400 font-mono">
                                <span>Lectures: {comp}/{total}</span>
                                <span>{pct}%</span>
                              </div>
                              <div className="w-full bg-stone-200 dark:bg-stone-700 h-1.5 rounded-full overflow-hidden">
                                <div className="bg-teal-500 h-full rounded-full" style={{ width: `${pct}%` }} />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {detailTab === 'fees' && (
                <div className="space-y-3">
                  <div className="flex justify-between items-center p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 text-xs">
                    <span className="font-bold text-amber-900 dark:text-amber-200">
                      {isEn ? 'Total Cash Collected (Pending Admin Deposit):' : 'کل وصول شدہ کیش (پینڈنگ برائے ایڈمن ڈپازٹ):'}
                    </span>
                    <span className="font-mono font-bold text-base text-amber-950 dark:text-amber-100">
                      {formatCurrency(detailAnalytics.pendingAmount)}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {detailFees.map((f) => (
                      <div
                        key={f.id}
                        className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex justify-between items-center text-xs"
                      >
                        <div>
                          <span className="font-bold text-stone-900 dark:text-stone-100">{f.studentName}</span>
                          <span className="text-[10px] text-stone-400 font-mono block">
                            Receipt: {f.receiptNo} • Date: {f.paymentDate}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="money font-bold">{formatCurrency(f.amountPaid)}</span>
                          {f.handoverStatus === 'pending_with_teacher' ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900">
                              ⏳ With Teacher
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-900">
                              ✓ Deposited
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {detailTab === 'creds' && (
                <div className="p-5 rounded-2xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 space-y-3 text-xs">
                  <h4 className="font-bold text-stone-900 dark:text-stone-100 text-sm">
                    {isEn ? 'Teacher Portal Login Credentials' : 'پورٹل لاگ ان معلومات (Portal Credentials)'}
                  </h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <span className="text-stone-400 block text-[11px]">{isEn ? 'Username:' : 'یوزر نیم (Username):'}</span>
                      <span className="font-mono font-bold text-sm text-indigo-700 dark:text-indigo-300">
                        {selectedTeacherForDetail.username || 'teacher'}
                      </span>
                    </div>
                    <div>
                      <span className="text-stone-400 block text-[11px]">{isEn ? 'Security Status:' : 'پاس ورڈ اسٹیٹس:'}</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-xs text-stone-700 dark:text-stone-200">
                          {selectedTeacherForDetail.password ? (isEn ? 'Protected (Hidden)' : 'محفوظ (خفیہ)') : 'Not Set'}
                        </span>
                        <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${selectedTeacherForDetail.twoFactorEnabled ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-stone-200 text-stone-600 dark:bg-stone-800 dark:text-stone-400'}`}>
                          {selectedTeacherForDetail.twoFactorEnabled ? '2FA Active' : '2FA Off'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-stone-50 dark:bg-stone-800/60 border-t border-stone-100 dark:border-stone-800 flex flex-wrap justify-end">
              <button
                type="button"
                onClick={() => setSelectedTeacherForDetail(null)}
                className="px-5 py-2 rounded-xl bg-stone-200 hover:bg-stone-300 dark:bg-stone-700 text-stone-800 dark:text-stone-200 font-bold text-xs cursor-pointer"
              >
                {isEn ? 'Close' : 'بند کریں (Close)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================== ADD / EDIT TEACHER MODAL ===================== */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden border border-stone-200 dark:border-stone-800 my-auto">
            <div className="shrink-0 flex items-center justify-between p-6 border-b border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                {editingTeacher ? (isEn ? 'Edit Teacher Details' : 'استاد کے کوائف میں ترمیم') : (isEn ? 'Add New Teacher' : 'نئے استاد کا اندراج')}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 text-xs">
              <div className="flex-1 overflow-y-auto min-h-0 p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Name (English) *' : 'نام (English) *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.fullName}
                    onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                    placeholder="e.g. Sir Tariq Jameel"
                    className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Name (Urdu)' : 'نام (اردو)'}
                  </label>
                  <input
                    type="text"
                    value={formData.fullNameUrdu}
                    onChange={(e) => setFormData({ ...formData, fullNameUrdu: e.target.value })}
                    placeholder="مثلاً: سر طارق جمیل"
                    className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Designation' : 'عہدہ (Designation)'}
                  </label>
                  <input
                    type="text"
                    value={formData.designation}
                    onChange={(e) => setFormData({ ...formData, designation: e.target.value })}
                    placeholder="e.g. Senior Science Teacher"
                    className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Subject Specialty' : 'مضامین / مہارت (Subject Specialty)'}
                  </label>
                  <input
                    type="text"
                    value={formData.subjectSpecialty}
                    onChange={(e) => setFormData({ ...formData, subjectSpecialty: e.target.value })}
                    placeholder="e.g. General Science, Math"
                    className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Monthly Salary (PKR) *' : 'ماہانہ تنخواہ (PKR) *'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formData.monthlySalary}
                    placeholder={isEn ? 'e.g. 45000' : 'مثلاً 45000'}
                    onChange={(e) => setFormData({ ...formData, monthlySalary: e.target.value === '' ? 0 : Number(e.target.value) })}
                    className="w-full font-bold money bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Phone Number *' : 'فون نمبر (Contact) *'}
                  </label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="0333-1234567"
                    className="w-full font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* ID Card data: blood group (blank until set) + photo */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Blood Group' : 'بلڈ گروپ'}
                  </label>
                  <select
                    value={formData.bloodGroup}
                    onChange={(e) => setFormData({ ...formData, bloodGroup: e.target.value })}
                    className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">{isEn ? '— Not specified —' : '— منتخب نہیں —'}</option>
                    {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                      <option key={bg} value={bg}>{bg}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Photo (ID Card)' : 'تصویر (شناختی کارڈ)'}
                  </label>
                  <div className="flex items-center gap-2">
                    {formData.photoPath ? (
                      <img src={formData.photoPath} alt="" className="w-10 h-10 rounded-lg object-cover border border-stone-200" />
                    ) : (
                      <span className="w-10 h-10 rounded-lg bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center font-black text-stone-500">
                        {(formData.fullName || '?').trim().charAt(0).toUpperCase()}
                      </span>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => setFormData((prev) => ({ ...prev, photoPath: reader.result as string }));
                        reader.readAsDataURL(file);
                      }}
                      className="text-xs"
                    />
                    {formData.photoPath && (
                      <button type="button" onClick={() => setFormData({ ...formData, photoPath: '' })} className="text-xs font-bold text-rose-600 cursor-pointer">
                        {isEn ? 'Remove' : 'ہٹائیں'}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {dataService.getCampuses().filter((c) => c.isActive !== false).length > 1 && (
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Campus / Branch' : 'کیمپس / برانچ'}
                  </label>
                  <select
                    value={formData.campusId}
                    onChange={(e) => setFormData({ ...formData, campusId: e.target.value })}
                    className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                  >
                    {dataService.getCampuses().filter((c) => c.isActive !== false).map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {/* Assigned Classes Selection (Single Source of Truth synced with Class Directory) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block font-semibold text-stone-700 dark:text-stone-300">
                    {isEn ? 'Assigned Classes' : 'اسائن کردہ درجات / کلاسز'} ({formData.assignedClassIds.length})
                  </label>
                  <InlineAdd kind="class" label="+ Add New Class" onCreated={(c) => setFormData((prev) => ({ ...prev, assignedClassIds: [...prev.assignedClassIds, c.id], assignedClassId: prev.assignedClassId || c.id }))} />
                </div>
                {classes.length === 0 ? (
                  <p className="text-[11px] text-stone-400 italic">{isEn ? 'No classes created yet.' : 'ابھی کوئی کلاس نہیں بنی۔'}</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-32 overflow-y-auto p-2 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700">
                    {classes.map((c) => {
                      const checked = formData.assignedClassIds.includes(c.id);
                      return (
                        <label
                          key={c.id}
                          className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-bold cursor-pointer border transition ${
                            checked
                              ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                              : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              setFormData((prev) => {
                                const exists = prev.assignedClassIds.includes(c.id);
                                const nextIds = exists
                                  ? prev.assignedClassIds.filter((x) => x !== c.id)
                                  : [...prev.assignedClassIds, c.id];
                                return { ...prev, assignedClassIds: nextIds, assignedClassId: nextIds[0] || 0 };
                              });
                            }}
                            className="rounded border-stone-400 text-emerald-600 focus:ring-emerald-500"
                          />
                          <span className="truncate">{isEn ? c.name : (c.nameUrdu || c.name)}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Login Credentials Box */}
              <div className="p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/60 space-y-2.5">
                <span className="text-[11px] font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-indigo-600" />
                  {isEn ? 'Teacher Portal Login Credentials' : 'ٹیچر پورٹل لاگ ان اکاؤنٹ (Portal Login Credentials)'}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-semibold text-stone-600 dark:text-stone-400 mb-1">
                      {isEn ? 'Username *' : 'یوزر نیم (Username) *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.username}
                      onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                      placeholder="e.g. tariq"
                      className="w-full font-mono bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[10px] font-semibold text-stone-600 dark:text-stone-400">
                        {editingTeacher ? (isEn ? 'New Password (leave blank to keep)' : 'نیا پاس ورڈ (نہ بدلنے کے لیے خالی چھوڑیں)') : (isEn ? 'Password *' : 'پاس ورڈ (Password) *')}
                      </label>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, password: `Tch#${Math.random().toString(36).slice(2, 8)}` })}
                        className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        {isEn ? 'Generate' : 'پاس ورڈ بنائیں'}
                      </button>
                    </div>
                    <input
                      type="password"
                      required={!editingTeacher}
                      autoComplete="new-password"
                      value={formData.password}
                      onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                      placeholder={editingTeacher ? 'Leave blank to keep current password' : 'Set unique password'}
                      className="w-full font-mono bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              </div>
              {teacherFormError && (
                <p className="text-xs font-bold text-rose-600 dark:text-rose-400">{teacherFormError}</p>
              )}

              </div>
              <div className="shrink-0 flex flex-wrap justify-end gap-3 px-6 py-4 border-t border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 font-bold cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'منسوخ کریں'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#0A6B63] hover:bg-[#085750] text-white font-bold cursor-pointer shadow-md"
                >
                  {isEn ? 'Save Teacher' : 'محفوظ کریں'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* D8: In-app delete confirmation — centered, actions always visible */}
      {deleteTargetTeacher && onDeleteTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-2xl border border-rose-300 dark:border-rose-800 w-full max-w-sm max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex-1 overflow-y-auto min-h-0 p-6 space-y-3">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                {isEn ? 'Delete Teacher Record?' : 'استاد کا ریکارڈ حذف کریں؟'}
              </h3>
              <p className="text-xs text-stone-600 dark:text-stone-300">
                {isEn
                  ? `Are you sure you want to remove ${deleteTargetTeacher.fullName || ''} (${deleteTargetTeacher.employeeNo})? Their timetable periods will be removed and syllabus topics unlinked. Salary history will be kept for audit.`
                  : `کیا آپ واقعی ${deleteTargetTeacher.fullNameUrdu || deleteTargetTeacher.fullName || ''} (${deleteTargetTeacher.employeeNo}) کو حذف کرنا چاہتے ہیں؟ ان کے ٹائم ٹیبل پیریڈز حذف ہو جائیں گے، نصابی موضوعات کا لنک ختم ہو جائے گا، اور تنخواہ کا ریکارڈ آڈٹ کے لیے محفوظ رہے گا۔`}
              </p>
            </div>
            <div className="shrink-0 flex flex-wrap justify-end gap-2 px-6 py-4 border-t border-rose-100 dark:border-rose-900/50 bg-stone-50 dark:bg-stone-800/50">
              <button
                type="button"
                onClick={() => setDeleteTargetTeacher(null)}
                className="px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-semibold cursor-pointer"
              >
                {isEn ? 'Cancel' : 'منسوخ کریں'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteTeacher(deleteTargetTeacher.id);
                  setDeleteTargetTeacher(null);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                {isEn ? 'Delete' : 'حذف کریں'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
