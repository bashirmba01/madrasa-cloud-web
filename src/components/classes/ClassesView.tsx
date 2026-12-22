import React, { useState } from 'react';
import { BookOpen, Plus, X, Pencil, Trash2 } from 'lucide-react';
import { ClassItem, Teacher } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { dataService } from '../../services/dataService';
import { EmptyState } from '../common/EmptyState';
import { InlineAdd } from '../common/InlineAdd';

interface ClassesViewProps {
  classes: ClassItem[];
  teachers: Teacher[];
  onAddClass: (cls: Omit<ClassItem, 'id'>) => void;
  onUpdateClass: (id: number, updates: Partial<ClassItem>) => void;
  onDeleteClass: (id: number) => void;
}

const DEPARTMENTS = [
  { value: 'School', label: 'Primary & High School (اسکول سیکشن)' },
  { value: 'College', label: 'College / Intermediate (کالج و انٹرمیڈیٹ)' },
  { value: 'University', label: 'University / BS-MS (یونیورسٹی ڈپارٹمنٹ)' },
  { value: 'Science', label: 'Science & STEM (سائنس و ٹیکنالوجی)' },
  { value: 'CS_IT', label: 'Computer Science & IT (کمپیوٹر سائنس)' },
  { value: 'Business', label: 'Business & Commerce (کامرس و بزنس)' },
  { value: 'Languages', label: 'Languages & Arts (زبانیں و آرٹس)' },
  { value: 'General', label: 'General Studies (عمومی تعلیم)' },
];

const emptyForm = {
  name: '',
  nameUrdu: '',
  department: 'School',
  teacherId: 0,
  feeAmount: 3500,
  capacity: 30,
  schedule: '08:00 – 11:00',
  campusId: 'main',
};

export const ClassesView: React.FC<ClassesViewProps> = ({
  classes,
  teachers,
  onAddClass,
  onUpdateClass,
  onDeleteClass,
}) => {
  // Add modal state
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [addForm, setAddForm] = useState({ ...emptyForm, teacherId: teachers[0]?.id || 1 });

  // Edit modal state
  const [editingClass, setEditingClass] = useState<ClassItem | null>(null);
  const [editForm, setEditForm] = useState({ ...emptyForm, teacherId: teachers[0]?.id || 1 });

  // Delete confirm state
  const [deletingClass, setDeletingClass] = useState<ClassItem | null>(null);

  const enrolledOf = (classId: number) =>
    dataService.getStudents().filter((s) => s.classId === classId && s.status !== 'Graduated' && s.status !== 'LeftMadrasa').length;

  const validateClassForm = (form: typeof emptyForm, excludeId?: number): string | null => {
    if (!form.name.trim() || !form.nameUrdu.trim()) return 'براہ کرم کلاس کا نام درج کریں۔';
    if (teachers.length === 0 || !teachers.some((t) => t.id === form.teacherId))
      return 'پہلے استاد شامل کریں — نگران استاد کے بغیر کلاس نہیں بن سکتی۔';
    if (!Number.isFinite(form.feeAmount) || form.feeAmount < 0) return 'ماہانہ فیس صفر یا اس سے زیادہ ہونی چاہیے۔';
    if (!Number.isFinite(form.capacity) || form.capacity < 1 || form.capacity > 500) return 'گنجائش 1 سے 500 کے درمیان ہونی چاہیے۔';
    const dup = classes.some(
      (c) =>
        c.id !== excludeId &&
        c.name.trim().toLowerCase() === form.name.trim().toLowerCase() &&
        (c.department || 'School') === form.department
    );
    if (dup) return 'اسی نام اور شعبے کی کلاس پہلے سے موجود ہے۔';
    return null;
  };

  // ── Add Handlers ──────────────────────────────────────────────────────────
  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateClassForm(addForm);
    if (err) {
      alert(err);
      return;
    }
    const t = teachers.find((x) => x.id === addForm.teacherId);
    onAddClass({
      name: addForm.name.trim(),
      nameUrdu: addForm.nameUrdu.trim(),
      department: addForm.department,
      teacherId: addForm.teacherId,
      teacherName: t ? t.fullNameUrdu || t.fullName : '',
      feeAmount: addForm.feeAmount,
      capacity: addForm.capacity,
      schedule: addForm.schedule,
      isActive: true,
      campusId: addForm.campusId || 'main',
    });
    setIsAddOpen(false);
    setAddForm({ ...emptyForm, teacherId: teachers[0]?.id || 0 });
  };

  // ── Edit Handlers ─────────────────────────────────────────────────────────
  const openEdit = (cls: ClassItem) => {
    setEditingClass(cls);
    setEditForm({
      name: cls.name,
      nameUrdu: cls.nameUrdu || '',
      department: cls.department || 'School',
      teacherId: cls.teacherId || teachers[0]?.id || 1,
      feeAmount: cls.feeAmount,
      capacity: cls.capacity || 30,
      schedule: cls.schedule || '08:00 – 11:00',
      campusId: cls.campusId || 'main',
    });
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClass) return;
    const err = validateClassForm(editForm, editingClass.id);
    if (err) {
      alert(err);
      return;
    }
    const t = teachers.find((x) => x.id === editForm.teacherId);
    onUpdateClass(editingClass.id, {
      name: editForm.name.trim(),
      nameUrdu: editForm.nameUrdu.trim(),
      department: editForm.department,
      teacherId: editForm.teacherId,
      teacherName: t ? t.fullNameUrdu || t.fullName : '',
      feeAmount: editForm.feeAmount,
      capacity: editForm.capacity,
      schedule: editForm.schedule,
      campusId: editForm.campusId || 'main',
    });
    setEditingClass(null);
  };

  // ── Delete Handler ────────────────────────────────────────────────────────
  const confirmDelete = () => {
    if (!deletingClass) return;
    if (enrolledOf(deletingClass.id) > 0) return; // blocked in modal too
    onDeleteClass(deletingClass.id);
    setDeletingClass(null);
  };

  const campusOptions = dataService.getCampuses().filter((c) => c.isActive !== false);

  // ── Shared form fields renderer ───────────────────────────────────────────
  const renderFormFields = (
    form: typeof emptyForm,
    setForm: React.Dispatch<React.SetStateAction<typeof emptyForm>>
  ) => (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
            کلاس کا نام (اردو) *
          </label>
          <input
            type="text"
            required
            value={form.nameUrdu}
            onChange={(e) => setForm((p) => ({ ...p, nameUrdu: e.target.value }))}
            placeholder="مثلاً: جماعت نہم / بی ایس کمپیوٹر سائنس"
            className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
            کلاس کا نام (انگلش) *
          </label>
          <input
            type="text"
            required
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            placeholder="e.g. Grade 9 / BSCS-1"
            className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
            شعبہ (Department)
          </label>
          <select
            value={form.department}
            onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))}
            className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
          >
            {DEPARTMENTS.map((d) => (
              <option key={d.value} value={d.value}>{d.label}</option>
            ))}
          </select>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
              نگران استاد *
            </label>
            <InlineAdd kind="teacher" label="+ Naya Teacher" onCreated={(t) => setForm((p) => ({ ...p, teacherId: t.id }))} />
          </div>
          <select
            value={form.teacherId}
            onChange={(e) => setForm((p) => ({ ...p, teacherId: Number(e.target.value) }))}
            className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
          >
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.fullNameUrdu || t.fullName}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
            ماہانہ فیس (PKR) *
          </label>
          <input
            type="number"
            required
            value={form.feeAmount}
            onChange={(e) => setForm((p) => ({ ...p, feeAmount: Number(e.target.value) }))}
            className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
            گنجائش (Capacity) *
          </label>
          <input
            type="number"
            required
            min={1}
            max={500}
            value={form.capacity}
            onChange={(e) => setForm((p) => ({ ...p, capacity: Number(e.target.value) }))}
            className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
            کلاس کے اوقات
          </label>
          <input
            type="text"
            value={form.schedule}
            onChange={(e) => setForm((p) => ({ ...p, schedule: e.target.value }))}
            placeholder="07:00 – 10:00"
            className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
          />
        </div>
      </div>

      {campusOptions.length > 1 && (
        <div>
          <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
            Campus / Branch
          </label>
          <select
            value={form.campusId}
            onChange={(e) => setForm((p) => ({ ...p, campusId: e.target.value }))}
            className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
          >
            {campusOptions.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6 pb-20 lg:pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
            شعبہ جات و درجات (Classes & Departments)
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            حفظ، ناظرہ، تجوید، حدیث، عربی اور عصری تعلیم کے تمام درجات کا انتظام
          </p>
        </div>

        <button
          onClick={() => setIsAddOpen(true)}
          className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm transition-all shadow-sm active:scale-95 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          نئی کلاس شامل کریں (Add Class)
        </button>
      </div>

      {/* Grid of classes */}
      {classes.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-stone-900 border border-dashed border-stone-300 dark:border-stone-700">
          <EmptyState
            icon={BookOpen}
            title="No classes or sections created yet (کوئی کلاس شامل نہیں کی گئی)"
            description="Create your first Grade / Class section to set fees, capacity and class teacher."
            actionLabel="Add Class"
            onAction={() => setIsAddOpen(true)}
          />
        </div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {classes.map((cls) => {
          const enrolledCount = enrolledOf(cls.id);
          const liveTeacher = teachers.find((t) => t.id === cls.teacherId);
          return (
          <div
            key={cls.id}
            className="p-5 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-xs space-y-3.5 hover:border-emerald-500/40 transition-all flex flex-col justify-between"
          >
            <div>
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                    شعبہ: {cls.department || 'School'}
                  </span>
                  <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100 mt-1.5">
                    {cls.nameUrdu || cls.name}
                  </h3>
                  <p className="text-xs text-stone-500">{cls.name}</p>
                </div>
                <div className="p-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                  <BookOpen className="h-5 w-5" />
                </div>
              </div>

              <div className="space-y-2 text-xs pt-3 border-t border-stone-100 dark:border-stone-800 mt-3">
                <div className="flex items-center justify-between text-stone-600 dark:text-stone-300">
                  <span className="text-stone-500">نگران استاد:</span>
                  <span className="font-bold text-stone-900 dark:text-stone-100">
                    {liveTeacher ? (liveTeacher.fullNameUrdu || liveTeacher.fullName) : (cls.teacherName || '—')}
                  </span>
                </div>

                <div className="flex items-center justify-between text-stone-600 dark:text-stone-300">
                  <span className="text-stone-500">اوقات کار:</span>
                  <span className="font-mono text-stone-800 dark:text-stone-200">
                    {cls.schedule || '08:00 – 11:00'}
                  </span>
                </div>

                <div className="flex items-center justify-between text-stone-600 dark:text-stone-300">
                  <span className="text-stone-500">اندراج / گنجائش (Enrolled / Cap):</span>
                  <span className="font-semibold text-stone-800 dark:text-stone-200">
                    {enrolledCount} / {cls.capacity} طلباء
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between">
              <span className="text-base font-black text-emerald-700 dark:text-emerald-400">
                {formatCurrency(cls.feeAmount)}
              </span>

              {/* Edit / Delete Buttons */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => openEdit(cls)}
                  title="ترمیم کریں (Edit)"
                  className="p-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setDeletingClass(cls)}
                  title="حذف کریں (Delete)"
                  className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/60 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
          );
        })}
      </div>
      )}

      {/* ── Add Class Modal ────────────────────────────────────────────────── */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-lg max-h-[92dvh] overflow-y-auto border border-stone-200 dark:border-stone-800">
            <div className="flex items-center justify-between p-6 border-b border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                نئی کلاس کا اندراج (Add Class)
              </h3>
              <button
                onClick={() => setIsAddOpen(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="p-6 space-y-4">
              {renderFormFields(addForm, setAddForm as React.Dispatch<React.SetStateAction<typeof emptyForm>>)}
              <div className="flex flex-wrap justify-end gap-3 pt-4 border-t border-stone-100 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 font-semibold text-xs hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  منسوخ کریں
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm cursor-pointer"
                >
                  کلاس شامل کریں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Edit Class Modal ───────────────────────────────────────────────── */}
      {editingClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-lg max-h-[92dvh] overflow-y-auto border border-stone-200 dark:border-stone-800">
            <div className="flex items-center justify-between p-6 border-b border-stone-100 dark:border-stone-800 bg-blue-50 dark:bg-blue-950/30">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <Pencil className="h-4 w-4 text-blue-600" />
                کلاس میں ترمیم (Edit Class)
              </h3>
              <button
                onClick={() => setEditingClass(null)}
                className="p-1.5 rounded-xl text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="p-6 space-y-4">
              {renderFormFields(editForm, setEditForm as React.Dispatch<React.SetStateAction<typeof emptyForm>>)}
              <div className="flex flex-wrap justify-end gap-3 pt-4 border-t border-stone-100 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => setEditingClass(null)}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 font-semibold text-xs hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  منسوخ کریں
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm cursor-pointer"
                >
                  تبدیلیاں محفوظ کریں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Delete Confirmation Modal ──────────────────────────────────────── */}
      {deletingClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-sm max-h-[92dvh] overflow-y-auto border border-rose-200 dark:border-rose-900/60">
            <div className="p-6 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-rose-100 dark:bg-rose-950/60 flex items-center justify-center mx-auto">
                <Trash2 className="h-7 w-7 text-rose-600 dark:text-rose-400" />
              </div>
              <div>
                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                  کلاس حذف کریں؟
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                  <span className="font-bold text-stone-700 dark:text-stone-300">
                    {deletingClass.nameUrdu || deletingClass.name}
                  </span>{' '}
                  کو مستقل حذف کر دیا جائے گا۔ یہ عمل واپس نہیں ہو سکتا۔
                </p>
                {enrolledOf(deletingClass.id) > 0 && (
                  <p className="text-xs font-bold text-rose-600 dark:text-rose-400 mt-2">
                    اس کلاس میں {enrolledOf(deletingClass.id)} طلباء داخل ہیں — پہلے انہیں دوسری کلاس میں منتقل کریں، پھر حذف کریں۔
                  </p>
                )}
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => setDeletingClass(null)}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 font-semibold text-xs hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  منسوخ کریں
                </button>
                <button
                  onClick={confirmDelete}
                  disabled={enrolledOf(deletingClass.id) > 0}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  ہاں، حذف کریں
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
