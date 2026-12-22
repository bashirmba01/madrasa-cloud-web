import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { dataService } from '../../services/dataService';

/**
 * Inline "+ Add New …" for record-picking dropdowns (بشیر hard rule
 * 2026-12-22): every dropdown that picks an existing record must let the
 * user create a new record without leaving the form. Clicking opens a
 * small essential-fields modal, saves through dataService, broadcasts
 * `madrasa_data_updated` so App-level lists refresh, and calls
 * onCreated(record) so the host form auto-selects the new value with all
 * already-entered values intact.
 */
export type InlineAddKind = 'class' | 'teacher' | 'student' | 'category' | 'route' | 'exam' | 'campus';

const TITLES: Record<InlineAddKind, string> = {
  class: 'Add New Class',
  teacher: 'Add New Teacher',
  student: 'Add New Student',
  category: 'Add New Category',
  route: 'Add New Route / Van',
  exam: 'Add New Exam',
  campus: 'Add New Campus',
};

const inputCls =
  'w-full text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500 outline-none';
const labelCls = 'block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1';

export const InlineAdd: React.FC<{
  kind: InlineAddKind;
  /** Button text; defaults to "+ Add New X". Match the host screen language. */
  label?: string;
  onCreated?: (record: any) => void;
  className?: string;
  /** Settings list key for kind="category" (default customAccountCategories). */
  settingsKey?: string;
}> = ({ kind, label, onCreated, className, settingsKey = 'customAccountCategories' }) => {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [f, setF] = useState<Record<string, string>>({});
  const [classTick, setClassTick] = useState(0);
  const set = (k: string, v: string) => setF((p) => ({ ...p, [k]: v }));
  const classes = open ? dataService.getClasses() : [];
  void classTick;

  const save = () => {
    setError('');
    try {
      let record: any;
      const today = new Date().toISOString().slice(0, 10);
      if (kind === 'class') {
        if (!f.name?.trim()) throw new Error('Class name likhein (e.g. Grade 6 - Blue).');
        record = dataService.addClass({
          name: f.name.trim(),
          nameUrdu: f.nameUrdu?.trim() || f.name.trim(),
          department: f.department?.trim() || 'Primary',
          section: f.section?.trim() || undefined,
          feeAmount: Math.max(0, Number(f.feeAmount) || 0),
          capacity: Math.max(1, Number(f.capacity) || 30),
          isActive: true,
        });
      } else if (kind === 'teacher') {
        if (!f.fullName?.trim()) throw new Error('Teacher ka naam likhein.');
        record = dataService.addTeacher({
          userId: 0,
          employeeNo: '',
          fullName: f.fullName.trim(),
          designation: f.designation?.trim() || 'Teacher',
          subjectSpecialty: f.subject?.trim() || '',
          joiningDate: today,
          monthlySalary: Math.max(0, Number(f.monthlySalary) || 0),
          phone: f.phone?.trim() || '',
          status: 'Active',
        } as any);
      } else if (kind === 'student') {
        if (!f.fullName?.trim()) throw new Error('Student ka naam likhein.');
        const cls = classes.find((c) => c.id === Number(f.classId)) || classes[0];
        record = dataService.addStudent({
          admissionNo: '',
          fullName: f.fullName.trim(),
          fatherName: f.fatherName?.trim() || '',
          classId: cls?.id,
          className: cls?.name,
          admissionDate: today,
          phone: f.phone?.trim() || '',
          guardianPhone: f.phone?.trim() || '',
          monthlyFee: cls ? cls.feeAmount : 0,
          feeConcessionPct: 0,
          status: 'Active',
        } as any);
      } else if (kind === 'category') {
        const name = f.name?.trim();
        if (!name) throw new Error('Category ka naam likhein.');
        const settings = dataService.getSettings() as any;
        const existing: string[] = Array.isArray(settings[settingsKey])
          ? settings[settingsKey]
          : [];
        if (!existing.some((c) => c.toLowerCase() === name.toLowerCase())) {
          dataService.updateSettings({ [settingsKey]: [...existing, name] } as any);
        }
        record = { id: name, name };
      } else if (kind === 'route') {
        if (!f.routeName?.trim()) throw new Error('Route ka naam likhein (e.g. Airport Road Van).');
        record = dataService.saveTransportRoute({
          id: `route-${Date.now()}`,
          routeName: f.routeName.trim(),
          vehicleNo: f.vehicleNo?.trim() || '',
          driverName: f.driverName?.trim() || '',
          driverPhone: f.driverPhone?.trim() || '',
          monthlyFee: Math.max(0, Number(f.monthlyFee) || 0),
          capacity: Math.max(1, Number(f.capacity) || 20),
          stops: [],
          isActive: true,
        });
      } else if (kind === 'exam') {
        if (!f.name?.trim()) throw new Error('Exam ka naam likhein.');
        const cls = classes.find((c) => c.id === Number(f.classId));
        record = dataService.addExam({
          name: f.name.trim(),
          classId: cls?.id,
          className: cls?.name,
          examType: (f.examType as any) || 'Monthly',
          oralMax: 0,
          writtenMax: 100,
          totalMax: 100,
          examDate: f.examDate || today,
          status: 'Scheduled',
        } as any);
      } else {
        if (!f.name?.trim()) throw new Error('Campus ka naam likhein.');
        record = dataService.saveCampus({
          id: `campus-${Date.now()}`,
          name: f.name.trim(),
          address: f.address?.trim() || '',
          phone: f.phone?.trim() || '',
          isActive: true,
        });
      }
      window.dispatchEvent(new CustomEvent('madrasa_data_updated'));
      setOpen(false);
      setF({});
      onCreated?.(record);
    } catch (e: any) {
      setError(e?.message || 'Save nahi ho saka. Dobara try karein.');
    }
  };

  const field = (key: string, labelText: string, placeholder = '', type = 'text') => (
    <div>
      <label className={labelCls}>{labelText}</label>
      <input
        type={type}
        value={f[key] || ''}
        placeholder={placeholder}
        onChange={(e) => set(key, e.target.value)}
        className={inputCls}
      />
    </div>
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          className ||
          'inline-flex items-center gap-1 shrink-0 whitespace-nowrap px-2.5 py-1.5 rounded-lg border border-emerald-500/50 text-emerald-600 dark:text-emerald-400 text-[11px] font-bold hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer'
        }
      >
        <Plus className="h-3.5 w-3.5" />
        {label || TITLES[kind]}
      </button>
      {open && (
        <div className="fixed inset-0 z-[120] flex items-start sm:items-center justify-center overflow-y-auto p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-2xl p-5 space-y-3 my-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">{TITLES[kind]}</h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {error && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 text-rose-700 dark:text-rose-300 text-xs font-bold">
                {error}
              </div>
            )}
            {kind === 'class' && (
              <>
                {field('name', 'Class Name *', 'e.g. Grade 6 - Blue')}
                <div className="grid grid-cols-2 gap-3">
                  {field('section', 'Section', 'e.g. Blue')}
                  {field('department', 'Department', 'Primary / Middle / Secondary')}
                  {field('feeAmount', 'Monthly Fee (Rs)', '3500', 'number')}
                  {field('capacity', 'Capacity', '30', 'number')}
                </div>
              </>
            )}
            {kind === 'teacher' && (
              <>
                {field('fullName', 'Teacher Name *', 'e.g. Sir Ahmed Khan')}
                <div className="grid grid-cols-2 gap-3">
                  {field('subject', 'Subject', 'e.g. Mathematics')}
                  {field('phone', 'Phone', '03xx-xxxxxxx')}
                  {field('monthlySalary', 'Monthly Salary (Rs)', '45000', 'number')}
                  {field('designation', 'Designation', 'Teacher')}
                </div>
              </>
            )}
            {kind === 'student' && (
              <>
                {field('fullName', 'Student Name *', 'e.g. Ahmed Khan')}
                {field('fatherName', 'Father Name', 'e.g. Muhammad Khan')}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className={labelCls + ' mb-0'}>Class</label>
                    <InlineAdd
                      kind="class"
                      label="+ Add New Class"
                      onCreated={(c) => {
                        setClassTick((t) => t + 1);
                        set('classId', String(c.id));
                      }}
                    />
                  </div>
                  <select
                    value={f.classId || classes[0]?.id || ''}
                    onChange={(e) => set('classId', e.target.value)}
                    className={inputCls}
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                {field('phone', 'Guardian Phone', '03xx-xxxxxxx')}
              </>
            )}
            {kind === 'category' && field('name', 'Category Name *', 'e.g. Generator Diesel')}
            {kind === 'route' && (
              <>
                {field('routeName', 'Route Name *', 'e.g. Airport Road Van')}
                <div className="grid grid-cols-2 gap-3">
                  {field('vehicleNo', 'Vehicle No', 'e.g. ABC-123')}
                  {field('driverName', 'Driver Name', '')}
                  {field('driverPhone', 'Driver Phone', '03xx-xxxxxxx')}
                  {field('monthlyFee', 'Monthly Fee (Rs)', '2000', 'number')}
                </div>
              </>
            )}
            {kind === 'exam' && (
              <>
                {field('name', 'Exam Name *', 'e.g. Monthly Exam - January')}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls}>Class</label>
                    <select value={f.classId || ''} onChange={(e) => set('classId', e.target.value)} className={inputCls}>
                      <option value="">All Classes</option>
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Type</label>
                    <select value={f.examType || 'Monthly'} onChange={(e) => set('examType', e.target.value)} className={inputCls}>
                      <option value="Monthly">Monthly</option>
                      <option value="MidTerm">Mid-Term</option>
                      <option value="Final">Final</option>
                      <option value="Surprise">Surprise</option>
                    </select>
                  </div>
                </div>
                {field('examDate', 'Exam Date', '', 'date')}
              </>
            )}
            {kind === 'campus' && (
              <>
                {field('name', 'Campus Name *', 'e.g. Girls Campus')}
                {field('address', 'Address', '')}
                {field('phone', 'Phone', '03xx-xxxxxxx')}
              </>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-bold text-stone-700 dark:text-stone-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={save}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                Save &amp; Select
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
