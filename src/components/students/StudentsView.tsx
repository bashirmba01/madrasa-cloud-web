import React, { useState, useMemo } from 'react';
import {
  Search,
  Plus,
  Printer,
  MessageCircle,
  Edit2,
  Trash2,
  X,
  Camera,
  Filter,
  Users,
  Sparkles,
  GraduationCap,
  History,
  CheckCircle2,
  Download,
  Upload,
} from 'lucide-react';
import { Badge } from '../common/Badge';
import { EmptyState } from '../common/EmptyState';
import { InlineAdd } from '../common/InlineAdd';
import { PageHeader } from '../common/PageHeader';
import { SortableTh, nextSort, SortDirection } from '../common/SortableTh';
import { Student, ClassItem, ConcessionReason, Role, AcademicPromotionHistory } from '../../types';
import { dataService } from '../../services/dataService';
import { formatCurrency, createWhatsAppLink, getLocalTodayIso, isValidPhone } from '../../utils/formatters';
import { toAssetUrl } from '../../utils/assets';
import { isHashedSecret } from '../../utils/secretHash';
import { useLanguage } from '../../context/LanguageContext';

interface StudentsViewProps {
  students: Student[];
  classes: ClassItem[];
  onAddStudent: (student: Omit<Student, 'id'>) => void;
  onUpdateStudent: (id: number, student: Partial<Student>) => void;
  onDeleteStudent: (id: number) => void;
  onPrintAdmission: (student: Student) => void;
  /** CSV import path: creates or updates without opening the admission card. */
  onImportStudent?: (student: Omit<Student, 'id'>, existingId?: number) => Student;
  role?: Role;
  /** Ctrl+K focus: filter to this student, scroll + highlight + open. */
  focusRequest?: { id: number; query: string; nonce: number } | null;
  /** Called once the focus request has been applied, so returning to
   *  this view later does not reopen the edit modal (Round-11). */
  onFocusConsumed?: () => void;
}

export const StudentsView: React.FC<StudentsViewProps> = ({
  students,
  classes,
  onAddStudent,
  onUpdateStudent,
  onDeleteStudent,
  onPrintAdmission,
  onImportStudent,
  role = 'admin',
  focusRequest,
  onFocusConsumed,
}) => {
  const { t, language } = useLanguage();
  const currentSettings = dataService.getSettings();
  const [search, setSearch] = useState('');
  const [highlightId, setHighlightId] = useState<number | null>(null);
  const [classFilter, setClassFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [deleteTargetStudent, setDeleteTargetStudent] = useState<Student | null>(null);
  const [studentFormErr, setStudentFormErr] = useState('');
  // Field-level inline errors (shown under the offending input)
  const [fieldErrors, setFieldErrors] = useState<{ fullName?: string; fatherName?: string; phone?: string }>({});
  const [studentToast, setStudentToast] = useState('');

  // Form State (clean empty defaults for optional DOB/Blood/Gender so cards never fabricate values)
  const [formData, setFormData] = useState({
    admissionNo: dataService.getNextAdmissionNo(),
    fullName: '',
    fullNameUrdu: '',
    fatherName: '',
    fatherNameUrdu: '',
    dob: '',
    gender: '' as '' | 'Male' | 'Female',
    cnicFormB: '',
    classId: classes[0]?.id || 1,
    admissionDate: getLocalTodayIso(),
    address: '',
    phone: '',
    guardianPhone: '',
    whatsapp: '',
    bloodGroup: '',
    portalPin: '',
    monthlyFee: 3500,
    feeConcessionPct: 0,
    feeConcessionReason: '' as ConcessionReason | '',
    status: 'Regular' as Student['status'],
    notes: '',
    photoPath: '',
    transportEnabled: false,
    transportRouteId: '',
    transportMonthlyFee: 0,
    transportStop: '',
    campusId: 'main',
  });

  const handleOpenAdd = () => {
    setEditingStudent(null);
    setStudentFormErr('');
    setFormData({
      admissionNo: dataService.getNextAdmissionNo(),
      fullName: '',
      fullNameUrdu: '',
      fatherName: '',
      fatherNameUrdu: '',
      dob: '',
      gender: '' as '' | 'Male' | 'Female',
      cnicFormB: '',
      classId: classes[0]?.id || 1,
      admissionDate: getLocalTodayIso(),
      address: '',
      phone: '',
      guardianPhone: '',
      whatsapp: '',
      bloodGroup: '',
      portalPin: '', // D21: blank = auto-generate on save; never prefill a PIN
      monthlyFee: classes[0]?.feeAmount ?? 3500,
      feeConcessionPct: 0,
      feeConcessionReason: '',
      status: 'Regular',
      notes: '',
      photoPath: '',
      transportEnabled: false,
      transportRouteId: '',
      transportMonthlyFee: 0,
      transportStop: '',
      campusId: 'main',
    });
    setIsModalOpen(true);
  };

  React.useEffect(() => {
    const onOpenAdmission = () => handleOpenAdd();
    window.addEventListener('school_open_new_admission', onOpenAdmission);
    return () => window.removeEventListener('school_open_new_admission', onOpenAdmission);
  });

  const handleOpenEdit = (student: Student) => {
    setStudentFormErr('');
    setEditingStudent(student);
    setFormData({
      admissionNo: student.admissionNo,
      fullName: student.fullName,
      fullNameUrdu: student.fullNameUrdu || '',
      fatherName: student.fatherName,
      fatherNameUrdu: student.fatherNameUrdu || '',
      dob: student.dob || '',
      gender: (student.gender as '' | 'Male' | 'Female') || '',
      cnicFormB: student.cnicFormB || '',
      classId: student.classId || classes[0]?.id || 1,
      admissionDate: student.admissionDate || getLocalTodayIso(),
      address: student.address || '',
      phone: student.phone || '',
      guardianPhone: student.guardianPhone || '',
      whatsapp: student.whatsapp || '',
      bloodGroup: student.bloodGroup || '',
      portalPin: '', // blank = keep current PIN (stored hashed, never displayed)
      monthlyFee: student.monthlyFee,
      feeConcessionPct: student.feeConcessionPct,
      feeConcessionReason: (student.feeConcessionReason as ConcessionReason) || '',
      status: student.status,
      notes: student.notes || '',
      photoPath: student.photoPath || '',
      campusId: student.campusId || 'main',
      ...(() => {
        const enr = dataService.getTransportEnrollments().find((e) => Number(e.studentId) === Number(student.id));
        return {
          transportEnabled: !!enr && enr.isActive !== false,
          transportRouteId: enr?.routeId || '',
          transportMonthlyFee: enr?.monthlyFee || 0,
          transportStop: enr?.stopName || '',
        };
      })(),
    });
    setIsModalOpen(true);
  };

  const studentSubmittingRef = React.useRef(false);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (studentSubmittingRef.current) return; // double-click guard
    setStudentFormErr('');
    setFieldErrors({});
    if (!formData.fullName.trim() || !formData.fatherName.trim()) {
      setFieldErrors({
        fullName: !formData.fullName.trim() ? (language === 'en' ? 'Student name is required.' : 'طالب علم کا نام ضروری ہے۔') : undefined,
        fatherName: !formData.fatherName.trim() ? (language === 'en' ? 'Father name is required.' : 'والد کا نام ضروری ہے۔') : undefined,
      });
      setStudentFormErr(language === 'en' ? 'Please enter Student Name and Father Name.' : 'براہ کرم طالب علم اور والد کا نام درج کریں۔');
      document.getElementById(!formData.fullName.trim() ? 'student-fullName' : 'student-fatherName')?.focus();
      return;
    }
    const phoneToCheck = (formData.whatsapp || formData.guardianPhone || formData.phone || '').trim();
    if (phoneToCheck && !isValidPhone(phoneToCheck)) {
      setFieldErrors({ phone: language === 'en' ? 'Enter a valid 7–15 digit number (digits only).' : 'درست 7 تا 15 ہندسوں کا نمبر درج کریں۔' });
      setStudentFormErr(language === 'en' ? 'Please enter a valid 7–15 digit phone/WhatsApp number (digits only).' : 'براہ کرم درست فون / واٹس ایپ نمبر (صرف ہندسے) درج کریں۔');
      document.getElementById('student-whatsapp')?.focus();
      return;
    }

    const cleanAdm = String(formData.admissionNo || '').trim();
    if (!cleanAdm) {
      setStudentFormErr(language === 'en' ? 'Admission No is required.' : 'داخلہ نمبر ضروری ہے۔');
      return;
    }
    const dupAdm = students.some(
      (s) => s.admissionNo.trim().toLowerCase() === cleanAdm.toLowerCase() && (!editingStudent || s.id !== editingStudent.id)
    );
    if (dupAdm) {
      setStudentFormErr(language === 'en' ? `Admission No "${cleanAdm}" is already assigned to another student.` : `داخلہ نمبر "${cleanAdm}" پہلے سے موجود ہے۔`);
      return;
    }
    const feeVal = Number(formData.monthlyFee);
    if (!Number.isFinite(feeVal) || feeVal < 0) {
      setStudentFormErr(language === 'en' ? 'Monthly fee must be 0 or more.' : 'ماہانہ فیس صفر یا اس سے زیادہ ہونی چاہیے۔');
      return;
    }
    if (formData.dob && formData.dob > getLocalTodayIso()) {
      setStudentFormErr(language === 'en' ? 'Date of birth cannot be in the future.' : 'تاریخ پیدائش مستقبل میں نہیں ہو سکتی۔');
      return;
    }
    const pinVal = (formData.portalPin || '').trim();
    if (pinVal && !isHashedSecret(pinVal)) {
      if (!/^\d{4,}$/.test(pinVal)) {
        setStudentFormErr(language === 'en' ? 'Portal PIN must be at least 4 digits.' : 'پورٹل پن کم از کم 4 ہندسوں کا ہونا چاہیے۔');
        return;
      }
      if (pinVal === '1234') {
        setStudentFormErr(language === 'en' ? 'PIN 1234 is too weak — choose a different PIN.' : 'پن 1234 کمزور ہے — کوئی اور پن منتخب کریں۔');
        return;
      }
    }

    const cleanPayload: any = {
      ...formData,
      admissionNo: cleanAdm,
      gender: formData.gender || undefined,
      dob: formData.dob || undefined,
      bloodGroup: formData.bloodGroup || undefined,
      portalPin: (formData.portalPin || '').trim() || undefined, // blank: new admission auto-generates, edit keeps current
      guardianPhone: formData.guardianPhone || formData.whatsapp || formData.phone || undefined,
    };

    studentSubmittingRef.current = true;
    try {
      if (editingStudent) {
        onUpdateStudent(editingStudent.id, cleanPayload);
        dataService.syncStudentTransport(editingStudent.id, {
          enabled: !!formData.transportEnabled,
          routeId: formData.transportRouteId,
          monthlyFee: Number(formData.transportMonthlyFee) || 0,
          stopName: formData.transportStop,
        });
        setStudentToast(language === 'en' ? `Updated ${formData.fullName}` : `${formData.fullName} کا ریکارڈ اپ ڈیٹ ہو گیا`);
      } else {
        onAddStudent(cleanPayload);
        const created = dataService.getStudents().find((st) => st.admissionNo.trim().toLowerCase() === cleanAdm.toLowerCase());
        if (created) {
          dataService.syncStudentTransport(created.id, {
            enabled: !!formData.transportEnabled,
            routeId: formData.transportRouteId,
            monthlyFee: Number(formData.transportMonthlyFee) || 0,
            stopName: formData.transportStop,
          });
        }
        setStudentToast(language === 'en' ? `Admitted ${formData.fullName}` : `${formData.fullName} کا داخلہ محفوظ ہو گیا`);
      }
    } catch (err: any) {
      studentSubmittingRef.current = false;
      setStudentFormErr(err?.message || 'Could not save student record.');
      return;
    }
    setTimeout(() => setStudentToast(''), 3500);
    setTimeout(() => { studentSubmittingRef.current = false; }, 1200);
    setIsModalOpen(false);
  };

  // Promotion Wizard State
  const [isPromotionModalOpen, setIsPromotionModalOpen] = useState(false);
  const [promoSourceClassId, setPromoSourceClassId] = useState<number>(classes[0]?.id || 1);
  const [promoTargetClassId, setPromoTargetClassId] = useState<number>(classes[1]?.id || classes[0]?.id || 1);
  const [promoAcademicYear, setPromoAcademicYear] = useState<string>(currentSettings.academicYear || '2026-2027');
  const [promoPreserveFees, setPromoPreserveFees] = useState<boolean>(true);
  const [selectedPromoStudents, setSelectedPromoStudents] = useState<number[]>([]);
  const [promotionHistory, setPromotionHistory] = useState<AcademicPromotionHistory[]>(() => dataService.getPromotionHistory());
  const [activePromoTab, setActivePromoTab] = useState<'promote' | 'history'>('promote');

  const handleOpenPromotion = () => {
    const srcId = classes[0]?.id || 1;
    const tgtId = classes[1]?.id || classes[0]?.id || 1;
    setPromoSourceClassId(srcId);
    setPromoTargetClassId(tgtId);
    const srcStudents = students.filter(s => s.classId === srcId && s.status !== 'Graduated' && s.status !== 'LeftMadrasa').map(s => s.id);
    setSelectedPromoStudents(srcStudents);
    setPromotionHistory(dataService.getPromotionHistory());
    setIsPromotionModalOpen(true);
  };

  const handleSourceClassChange = (newSrcId: number) => {
    setPromoSourceClassId(newSrcId);
    const srcStudents = students.filter(s => s.classId === newSrcId && s.status !== 'Graduated' && s.status !== 'LeftMadrasa').map(s => s.id);
    setSelectedPromoStudents(srcStudents);
  };

  const handleTogglePromoStudent = (id: number) => {
    setSelectedPromoStudents(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleExecutePromotion = (mode: 'Promoted' | 'Graduated') => {
    if (selectedPromoStudents.length === 0) {
      alert(language === 'en' ? 'Please select at least one student.' : 'براہ کرم کم از کم ایک طالب علم منتخب کریں۔');
      return;
    }
    if (mode === 'Promoted' && promoSourceClassId === promoTargetClassId) {
      alert(language === 'en' ? 'Source and target class are the same — choose a different target class.' : 'ماخذ اور منزل کلاس ایک ہی ہے — کوئی اور کلاس منتخب کریں۔');
      return;
    }
    const instructions = selectedPromoStudents.map(studentId => ({
      studentId,
      toClassId: mode === 'Graduated' ? promoSourceClassId : promoTargetClassId,
      status: mode,
      preserveFees: promoPreserveFees,
      academicYear: promoAcademicYear,
      remarks: mode === 'Graduated'
        ? `Graduated from session ${promoAcademicYear}`
        : `Promoted to ${classes.find(c => c.id === promoTargetClassId)?.name || 'Next Class'} for session ${promoAcademicYear}`,
    }));

    const tgtCls = classes.find(c => c.id === promoTargetClassId);
    dataService.promoteStudents(instructions);
    selectedPromoStudents.forEach(id => {
      onUpdateStudent(
        id,
        mode === 'Graduated'
          ? { status: 'Graduated' }
          : {
              classId: promoTargetClassId,
              className: tgtCls?.name,
              ...(!promoPreserveFees && tgtCls && tgtCls.feeAmount > 0 ? { monthlyFee: tgtCls.feeAmount } : {}),
            }
      );
    });
    setPromotionHistory(dataService.getPromotionHistory());
    alert(
      language === 'en'
        ? `Successfully updated ${selectedPromoStudents.length} students!`
        : `${selectedPromoStudents.length} طلباء کی سالانہ پروموشن کامیابی سے مکمل ہو گئی!`
    );
    setIsPromotionModalOpen(false);
  };

  // Photo upload handler
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setStudentFormErr(language === 'en' ? 'Please choose an image file (JPG/PNG/WebP).' : 'براہ کرم تصویر منتخب کریں۔');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setStudentFormErr(language === 'en' ? 'Photo is larger than 2 MB — please choose a smaller image.' : 'تصویر 2 MB سے بڑی ہے — چھوٹی تصویر منتخب کریں۔');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      setFormData((prev) => ({ ...prev, photoPath: reader.result as string }));
    };
    reader.onerror = () => {
      setStudentFormErr(language === 'en' ? 'Could not read the photo file.' : 'تصویر پڑھی نہیں جا سکی۔');
    };
    reader.readAsDataURL(file);
  };

  const handleExportCsv = () => {
    const headers = ['admissionNo', 'fullName', 'fatherName', 'gender', 'className', 'guardianPhone', 'monthlyFee', 'status'];
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filtered.map((s) => {
      const clsName = classes.find((c) => c.id === s.classId)?.name || s.className || '';
      const phone = s.guardianPhone || s.whatsapp || s.phone || '';
      const rowMap: Record<string, any> = { ...s, className: clsName, guardianPhone: phone, gender: s.gender || '' };
      return headers.map((h) => esc(rowMap[h])).join(',');
    });
    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `school-students-${getLocalTodayIso()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleDownloadSampleCsv = () => {
    const sample = [
      'admissionNo,fullName,fatherName,gender,className,guardianPhone,monthlyFee',
      'STD-0501,Muhammad Bilal,Ahmed Raza,Male,Class 5,0300-1122334,3500',
      'STD-0502,Ayesha Siddiqa,Tariq Mehmood,Female,Class 6,0321-4455667,4000',
    ].join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF' + sample], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'school-students-template.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  // CSV import: parse -> preview -> confirm. Rejected rows are reported
  // in-app with reasons and a downloadable error-report CSV (never silent).
  interface CsvRejectedRow { rowNum: number; name: string; reasons: string[]; raw: string }
  interface CsvValidRow {
    rowNum: number;
    payload: Omit<Student, 'id'>;
    /** Explicit upsert: 'update' when admission no / identity matches an existing student. */
    action: 'create' | 'update';
    existingId?: number;
    /** Human-readable field changes for update rows (e.g. "Fee Rs 2,250 → Rs 3,000"). */
    changes: string[];
    /** Net payable under the shared fee contract (gross − concession + transport). */
    netFee: number;
    concessionPct: number;
    transportFee: number;
  }
  interface CsvPreview {
    valid: CsvValidRow[];
    rejected: CsvRejectedRow[];
    headerWarnings: string[];
    fileError?: string;
    done?: { created: Student[]; updated: number; skipped: CsvRejectedRow[] };
  }
  const [csvPreview, setCsvPreview] = useState<CsvPreview | null>(null);

  const parseCsvImport = (text: string): CsvPreview => {
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) {
      return { valid: [], rejected: [], headerWarnings: [], fileError: language === 'en' ? 'CSV file has no data rows.' : 'CSV فائل میں کوئی ڈیٹا موجود نہیں۔' };
    }
    const parseLine = (line: string) => {
      const out: string[] = [];
      let cur = '';
      let inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
          else inQ = !inQ;
        } else if (ch === ',' && !inQ) {
          out.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
      out.push(cur.trim());
      return out;
    };
    const hdrs = parseLine(lines[0]).map((h) => h.toLowerCase());
    const knownHeaders = new Set(['admissionno','admission_no','fullname','full_name','name','fullnameurdu','fathername','father_name','gender','dob','classid','classname','class','phone','guardianphone','guardian_phone','whatsapp','monthlyfee','monthly_fee','address','b_form','cnicformb','bloodgroup','blood_group']);
    const headerWarnings = hdrs.filter((h) => h && !knownHeaders.has(h)).map((h) => `Unknown column "${h}" will be ignored`);
    const hasName = hdrs.some((h) => ['fullname','full_name','name'].includes(h));
    const hasClass = hdrs.some((h) => ['classid','classname','class'].includes(h));
    const hasFee = hdrs.some((h) => ['monthlyfee','monthly_fee'].includes(h));
    if (!hasName || !hasClass || !hasFee) {
      const missing = [!hasName && 'fullName', !hasClass && 'className', !hasFee && 'monthlyFee'].filter(Boolean).join(', ');
      return { valid: [], rejected: [], headerWarnings, fileError: `Missing required column(s): ${missing}. Download the sample template and match its headers.` };
    }

    const byAdmissionNo = new Map(students.map((s) => [s.admissionNo.trim().toLowerCase(), s]));
    const normKey = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ');
    const identityKey = (name: string, father: string, phone: string) =>
      `${normKey(name)}|${normKey(father)}|${phone.replace(/[^0-9]/g, '')}`;
    const byIdentity = new Map(
      students
        .filter((s) => s.fatherName && (s.guardianPhone || s.phone))
        .map((s) => [identityKey(s.fullName, s.fatherName, s.guardianPhone || s.phone || ''), s])
    );
    const fileAdms = new Set<string>();
    const fileIdentities = new Set<string>();
    // Sequential admission numbers for create rows (getNextAdmissionNo is
    // stateless, so track the sequence locally to avoid duplicate IDs).
    let nextSeq = (() => {
      const m = dataService.getNextAdmissionNo().match(/(\d+)$/);
      return m ? parseInt(m[1], 10) : students.length + 1;
    })();
    const allocAdmissionNo = (): string => {
      let candidate = `STD-${String(nextSeq).padStart(4, '0')}`;
      while (byAdmissionNo.has(candidate.toLowerCase()) || fileAdms.has(candidate.toLowerCase())) {
        nextSeq++;
        candidate = `STD-${String(nextSeq).padStart(4, '0')}`;
      }
      nextSeq++;
      return candidate;
    };
    const valid: CsvPreview['valid'] = [];
    const rejected: CsvRejectedRow[] = [];

    for (let i = 1; i < lines.length; i++) {
      const vals = parseLine(lines[i]);
      const row: Record<string, string> = {};
      hdrs.forEach((h, idx) => { row[h] = vals[idx] || ''; });
      const rowErrors: string[] = [];
      const fullName = (row.fullname || row.full_name || row.name || '').trim();
      const fatherName = (row.fathername || row.father_name || '').trim();
      if (!fullName) rowErrors.push('missing full name');

      const rawClassId = row.classid ? Number(row.classid) : NaN;
      const rawClassName = String(row.classname || row.class || '').trim();
      const clsMatch = Number.isFinite(rawClassId) && rawClassId > 0
        ? classes.find((c) => c.id === rawClassId)
        : classes.find((c) => c.name.toLowerCase() === rawClassName.toLowerCase() || `${c.name} - ${c.section || ''}`.toLowerCase() === rawClassName.toLowerCase());
      if (!clsMatch) {
        rowErrors.push(rawClassName ? `class "${rawClassName}" not found` : 'missing class');
      }

      const rawPhone = String(row.phone || row.guardianphone || row.guardian_phone || '').trim();
      if (rawPhone && !/^[0-9+\-\s()]{7,18}$/.test(rawPhone)) {
        rowErrors.push(`invalid phone "${rawPhone}"`);
      }

      const rawFeeStr = String(row.monthlyfee || row.monthly_fee || '').trim();
      const parsedFee = rawFeeStr !== '' ? Number(rawFeeStr) : NaN;
      if (rawFeeStr === '' || !Number.isFinite(parsedFee) || parsedFee < 0) {
        rowErrors.push(`invalid fee "${rawFeeStr || 'empty'}"`);
      }

      const rawAdm = String(row.admissionno || row.admission_no || '').trim();
      if (rawAdm && fileAdms.has(rawAdm.toLowerCase())) {
        rowErrors.push(`duplicate admission no "${rawAdm}" in this file`);
      }

      const rawG = String(row.gender || '').trim().toLowerCase();
      const parsedGender = rawG.startsWith('m') ? 'Male' : rawG.startsWith('f') ? 'Female' : undefined;
      if (rawG && !parsedGender) {
        rowErrors.push(`invalid gender "${row.gender}" (use Male or Female)`);
      }

      const rawDob = String(row.dob || '').trim();
      if (rawDob && Number.isNaN(Date.parse(rawDob))) {
        rowErrors.push(`invalid date of birth "${rawDob}" (use YYYY-MM-DD)`);
      }

      if (rowErrors.length > 0) {
        rejected.push({ rowNum: i + 1, name: fullName || 'unnamed', reasons: rowErrors, raw: lines[i] });
        continue;
      }

      // Explicit upsert: admission-no match wins; otherwise an identity
      // match (name + father + guardian phone) updates that student.
      const matched =
        (rawAdm ? byAdmissionNo.get(rawAdm.toLowerCase()) : undefined) ||
        (fatherName && rawPhone ? byIdentity.get(identityKey(fullName, fatherName, rawPhone)) : undefined);
      // Same new student twice in one file must not create two records.
      const idKey = fatherName && rawPhone ? identityKey(fullName, fatherName, rawPhone) : '';
      if (!matched && idKey && fileIdentities.has(idKey)) {
        rejected.push({ rowNum: i + 1, name: fullName || 'unnamed', reasons: ['duplicate student row in this file'], raw: lines[i] });
        continue;
      }
      if (idKey) fileIdentities.add(idKey);
      const admToUse = matched ? matched.admissionNo : rawAdm || allocAdmissionNo();
      fileAdms.add(admToUse.toLowerCase());

      // Net fee under the shared contract (gross − concession + transport),
      // so the preview shows the same payable the directory list shows.
      const guardianPhoneVal = String(row.guardianphone || row.guardian_phone || rawPhone).trim();
      let netConcessionPct = 0;
      let netTransport = 0;
      if (matched) {
        const eff = dataService.getStudentEffectiveFeeDetails(matched, undefined, undefined, students);
        netConcessionPct = eff.concessionPct;
        netTransport = eff.transportFee;
      } else {
        // New student joining an existing family gets the sibling concession.
        const famKey = (guardianPhoneVal || rawPhone || fatherName).trim().toLowerCase();
        const joinsFamily =
          famKey &&
          students.some(
            (s) => s.status !== 'Graduated' && (s.guardianPhone || s.phone || s.whatsapp || s.fatherName || '').trim().toLowerCase() === famKey
          );
        netConcessionPct = joinsFamily ? 25 : 0;
      }
      const netFee = Math.round(parsedFee * (1 - netConcessionPct / 100)) + netTransport;

      const changes: string[] = [];
      if (matched) {
        const oldNet = dataService.getStudentEffectiveFeeDetails(matched, undefined, undefined, students).netBeforeCredit;
        if (Number(matched.monthlyFee) !== parsedFee) {
          changes.push(`Fee ${formatCurrency(Number(matched.monthlyFee) || 0)} → ${formatCurrency(parsedFee)}`);
        }
        if (oldNet !== netFee) {
          changes.push(`Net payable ${formatCurrency(oldNet)} → ${formatCurrency(netFee)}`);
        }
        if (clsMatch && matched.classId !== clsMatch.id) {
          changes.push(`Class ${classes.find((c) => c.id === matched.classId)?.name || matched.classId} → ${clsMatch.name}`);
        }
        if (normKey(matched.fullName) !== normKey(fullName)) changes.push(`Name ${matched.fullName} → ${fullName}`);
        if (fatherName && normKey(matched.fatherName || '') !== normKey(fatherName)) changes.push(`Father ${matched.fatherName || '—'} → ${fatherName}`);
        if (rawPhone && (matched.phone || '') !== rawPhone) changes.push(`Phone ${matched.phone || '—'} → ${rawPhone}`);
        if (guardianPhoneVal && (matched.guardianPhone || '') !== guardianPhoneVal) changes.push(`Guardian phone ${matched.guardianPhone || '—'} → ${guardianPhoneVal}`);
        const waVal = String(row.whatsapp || '').trim();
        if (waVal && (matched.whatsapp || '') !== waVal) changes.push(`WhatsApp ${matched.whatsapp || '—'} → ${waVal}`);
        if (parsedGender && matched.gender && matched.gender !== parsedGender) changes.push(`Gender ${matched.gender} → ${parsedGender}`);
        if (rawDob && (matched.dob || '') !== rawDob) changes.push(`DOB ${matched.dob || '—'} → ${rawDob}`);
        const addrVal = String(row.address || '').trim();
        if (addrVal && normKey(matched.address || '') !== normKey(addrVal)) changes.push(`Address ${matched.address || '—'} → ${addrVal}`);
        const bloodVal = String(row.bloodgroup || row.blood_group || '').trim();
        if (bloodVal && (matched.bloodGroup || '') !== bloodVal) changes.push(`Blood group ${matched.bloodGroup || '—'} → ${bloodVal}`);
        const cnicVal = String(row.b_form || row.cnicformb || '').trim();
        if (cnicVal && (matched.cnicFormB || '') !== cnicVal) changes.push(`B-Form/CNIC ${matched.cnicFormB || '—'} → ${cnicVal}`);
        if (changes.length === 0) changes.push('No field changes');
      }
      valid.push({
        rowNum: i + 1,
        action: matched ? 'update' : 'create',
        existingId: matched?.id,
        changes,
        netFee,
        concessionPct: netConcessionPct,
        transportFee: netTransport,
        payload: {
          admissionNo: admToUse,
          fullName,
          fullNameUrdu: row.fullnameurdu || matched?.fullNameUrdu || '',
          fatherName: fatherName || matched?.fatherName || '—',
          fatherNameUrdu: matched?.fatherNameUrdu || '',
          // Update rows preserve existing values for fields the CSV
          // leaves empty (never wipe photo/notes/DOB/address).
          dob: rawDob || matched?.dob || '',
          gender: parsedGender || matched?.gender,
          cnicFormB: row.b_form || row.cnicformb || matched?.cnicFormB || '',
          classId: clsMatch!.id,
          admissionDate: matched?.admissionDate || getLocalTodayIso(),
          address: row.address || matched?.address || '',
          phone: rawPhone || matched?.phone || '',
          guardianPhone: String(row.guardianphone || row.guardian_phone || rawPhone).trim() || matched?.guardianPhone || '',
          whatsapp: String(row.whatsapp || row.guardianphone || rawPhone).trim() || matched?.whatsapp || '',
          bloodGroup: row.bloodgroup || row.blood_group || matched?.bloodGroup || '',
          monthlyFee: parsedFee,
          feeConcessionPct: matched?.feeConcessionPct ?? 0,
          status: matched?.status ?? 'Regular',
          notes: matched?.notes || '',
          photoPath: matched?.photoPath || '',
        },
      });
    }
    return { valid, rejected, headerWarnings };
  };

  const handleImportCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '').replace(/^\uFEFF/, '');
      setCsvPreview(parseCsvImport(text));
    };
    reader.readAsText(file, 'UTF-8');
  };

  const confirmCsvImport = () => {
    if (!csvPreview) return;
    const created: Student[] = [];
    let updated = 0;
    const skipped: CsvRejectedRow[] = [];
    for (const v of csvPreview.valid) {
      try {
        if (onImportStudent) {
          const saved = onImportStudent(v.payload, v.existingId);
          if (v.action === 'update') updated++;
          else created.push(saved);
        } else if (v.action === 'update' && v.existingId) {
          onUpdateStudent(v.existingId, v.payload);
          updated++;
        } else {
          onAddStudent(v.payload);
          created.push({ ...v.payload, id: 0 } as Student);
        }
      } catch (err) {
        skipped.push({
          rowNum: v.rowNum,
          name: v.payload.fullName,
          reasons: [err instanceof Error ? err.message : 'import failed'],
          raw: '',
        });
      }
    }
    setCsvPreview({ ...csvPreview, done: { created, updated, skipped }, valid: [] });
  };

  const closeCsvSummaryAndPrint = () => {
    const first = csvPreview?.done?.created[0];
    setCsvPreview(null);
    if (first) onPrintAdmission(first);
  };

  const downloadCsvErrorReport = () => {
    if (!csvPreview) return;
    const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = [
      ['Row', 'Student Name', 'Rejection Reasons', 'Original Line'].map(esc).join(','),
      ...[...csvPreview.rejected, ...(csvPreview.done?.skipped || [])].map((r) => [String(r.rowNum), r.name, r.reasons.join('; '), r.raw].map(esc).join(',')),
    ];
    const url = URL.createObjectURL(new Blob(['\uFEFF' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'csv-import-errors.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  // Sort state (default: admission order, matching historical list)
  type StudentSortKey = 'name' | 'admissionNo' | 'fatherName' | 'class' | 'fee';
  const [sort, setSort] = useState<{ key: StudentSortKey; dir: SortDirection }>({ key: 'admissionNo', dir: 'asc' });

  // Filter + sort students (memoized: directory can hold thousands)
  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    const rows = students.filter((s) => {
      const matchSearch =
        s.fullName.toLowerCase().includes(q) ||
        (s.fullNameUrdu && s.fullNameUrdu.includes(search)) ||
        s.admissionNo.toLowerCase().includes(q) ||
        s.fatherName.toLowerCase().includes(q);
      const matchClass = classFilter === 'all' || s.classId === Number(classFilter);
      const matchStatus = statusFilter === 'all' || dataService.getEffectiveStudentStatus(s) === statusFilter;
      return matchSearch && matchClass && matchStatus;
    });
    const className = (id: number) => classes.find((c) => c.id === id)?.name ?? '';
    const value = (s: Student): string | number => {
      switch (sort.key) {
        case 'name':
          return s.fullName.toLowerCase();
        case 'fatherName':
          return s.fatherName.toLowerCase();
        case 'class':
          return className(s.classId ?? -1).toLowerCase();
        case 'fee':
          return s.monthlyFee ?? 0;
        default:
          return s.admissionNo.toLowerCase();
      }
    };
    return [...rows].sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      const cmp = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb));
      return sort.dir === 'asc' ? cmp : -cmp;
    });
  }, [students, search, classFilter, statusFilter, sort, classes]);

  // Ctrl+K focus: apply the search filter, highlight + scroll to the
  // student, and open their record.
  React.useEffect(() => {
    if (!focusRequest) return;
    const target = students.find((s) => s.id === focusRequest.id);
    if (!target) return;
    setSearch(focusRequest.query);
    setClassFilter('all');
    setStatusFilter('all');
    setHighlightId(target.id);
    const scrollTimer = setTimeout(() => {
      document.getElementById(`student-row-${target.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
    const openTimer = setTimeout(() => {
      handleOpenEdit(target);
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

  return (
    <div className="space-y-6 pb-20 lg:pb-8">
      {studentToast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800 dark:border-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4" /> {studentToast}
        </div>
      )}
      {/* Header & Controls */}
      <PageHeader
        icon={Users}
        title={role === 'teacher' ? t('MyStudents') : t('StudentsTitle')}
        subtitle={role === 'teacher' ? t('TeacherSubtitle') : t('StudentsSubtitle')}
      >
        {role !== 'teacher' && (
          <>
            <button
              onClick={handleExportCsv}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-100 font-bold text-xs transition-all cursor-pointer"
              title="Export Students CSV"
            >
              <Download className="h-3.5 w-3.5" />
              {language === 'en' ? 'Export CSV' : 'ایکسپورٹ CSV'}
            </button>
            <button
              onClick={handleDownloadSampleCsv}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 font-bold text-xs transition-all cursor-pointer"
              title="Download Sample Student CSV Template"
            >
              📄 {language === 'en' ? 'Template' : 'سانچہ'}
            </button>
            <label className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs transition-all cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              {language === 'en' ? 'Import CSV' : 'امپورٹ CSV'}
              <input type="file" accept=".csv" onChange={handleImportCsv} className="hidden" />
            </label>
            <button
              onClick={handleOpenPromotion}
              className="flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-bold text-xs transition-all shadow-sm active:scale-95 cursor-pointer"
            >
              <Sparkles className="h-4 w-4" />
              {language === 'en' ? 'Session Promotion Wizard' : 'سالانہ کلاس پروموشن وزرڈ'}
            </button>
            <button
              onClick={handleOpenAdd}
              className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm transition-all shadow-sm active:scale-95 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              {t('NewAdmissionBtn')}
            </button>
          </>
        )}
      </PageHeader>

      {/* Filter Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-xs">
        {/* Search */}
        <div className="relative">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
          <input
            type="search"
            autoFocus
            aria-label={t('Search')}
            placeholder={t('Search')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && search) setSearch('');
            }}
            className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl ps-9 pe-8 py-2.5 text-stone-800 dark:text-stone-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          {search && (
            <button
              type="button"
              aria-label={language === 'en' ? 'Clear search' : 'تلاش صاف کریں'}
              onClick={() => setSearch('')}
              className="btn-press absolute end-2 top-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6 rounded-full text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-200/70 dark:hover:bg-stone-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Class Filter */}
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
        >
          <option value="all">
            {role === 'teacher' ? t('MyStudents') : t('Classes')}
          </option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {language === 'en' ? c.name : `${c.name} — ${c.nameUrdu}`}
            </option>
          ))}
        </select>

        {/* Status Filter */}
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
        >
          <option value="all">{t('All')} ({t('Status')})</option>
          <option value="Regular">{t('StudentStatusRegular')}</option>
          <option value="New">{t('StudentStatusNew')}</option>
          <option value="FeeDue">{t('StudentStatusFeeDue')}</option>
          <option value="Graduated">{t('StudentStatusGraduated')}</option>
        </select>
      </div>

      {/* Students Table & Card List */}
      <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 overflow-hidden shadow-xs">
        <div className="overflow-x-auto max-h-[70vh] overflow-y-auto">
          <table className="w-full min-w-[720px] text-start text-xs border-collapse sticky-first-col sticky-last-col table-sticky-head table-row-hover">
            <thead>
              <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/50 text-stone-600 dark:text-stone-400 font-bold">
                <SortableTh label={t('PhotoAndStudent')} active={sort.key === 'name'} direction={sort.dir} onSort={() => setSort((s) => nextSort(s, 'name'))} className="px-4" />
                <SortableTh label={t('AdmissionNo')} active={sort.key === 'admissionNo'} direction={sort.dir} onSort={() => setSort((s) => nextSort(s, 'admissionNo'))} />
                <SortableTh label={t('FatherName')} active={sort.key === 'fatherName'} direction={sort.dir} onSort={() => setSort((s) => nextSort(s, 'fatherName'))} />
                <SortableTh label={t('ClassName')} active={sort.key === 'class'} direction={sort.dir} onSort={() => setSort((s) => nextSort(s, 'class'))} />
                <SortableTh label={t('OriginalFee')} active={sort.key === 'fee'} direction={sort.dir} onSort={() => setSort((s) => nextSort(s, 'fee'))} />
                <th className="py-3.5 px-3 text-start">{t('ConcessionScholarship')}</th>
                <th className="py-3.5 px-3 text-start">{t('Status')}</th>
                <th className="py-3.5 px-4 text-end">{t('Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-0">
                    {students.length === 0 ? (
                      <EmptyState
                        icon={GraduationCap}
                        title={language === 'en' ? 'No students enrolled yet' : 'ابھی کوئی طالب علم شامل نہیں ہے'}
                        description={
                          language === 'en'
                            ? 'Enroll your first student to start attendance, fees and report cards.'
                            : 'حاضری، فیس اور رپورٹ کارڈ شروع کرنے کے لیے پہلا داخلہ درج کریں۔'
                        }
                        actionLabel={role !== 'teacher' ? t('NewAdmissionBtn') : undefined}
                        onAction={role !== 'teacher' ? handleOpenAdd : undefined}
                      />
                    ) : (
                      <EmptyState
                        icon={Search}
                        compact
                        title={language === 'en' ? 'No matching students' : 'کوئی طالب علم نہیں ملا'}
                        description={
                          language === 'en'
                            ? 'No students match your current search or filters.'
                            : 'تلاش یا فلٹر کے مطابق کوئی طالب علم نہیں ملا۔'
                        }
                        secondaryLabel={language === 'en' ? 'Clear search & filters' : 'تلاش اور فلٹر صاف کریں'}
                        onSecondary={() => {
                          setSearch('');
                          setClassFilter('all');
                          setStatusFilter('all');
                        }}
                      />
                    )}
                  </td>
                </tr>
              ) : filtered.map((student) => {
                const cls = classes.find((c) => c.id === student.classId);
                const rawWaPhone = student.whatsapp || student.guardianPhone || student.phone || '';
                const waLink = rawWaPhone
                  ? createWhatsAppLink(
                      rawWaPhone,
                      `السلام علیکم ورحمۃ اللہ، محترم سرپرست! طالب علم ${
                        student.fullNameUrdu || student.fullName
                      } (داخلہ نمبر: ${student.admissionNo}) ${currentSettings.schoolNameUr || currentSettings.schoolNameEn || 'ہمارے تعلیمی ادارے'} میں زیر تعلیم ہے۔`
                    )
                  : '';

                return (
                  <tr
                    key={student.id}
                    id={`student-row-${student.id}`}
                    className={`hover:bg-stone-50/80 dark:hover:bg-stone-800/40 transition-colors ${highlightId === student.id ? 'bg-emerald-50 dark:bg-emerald-950/50 ring-2 ring-inset ring-emerald-400' : ''}`}
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-full overflow-hidden bg-stone-200 dark:bg-stone-700 shrink-0 border border-stone-300 dark:border-stone-600">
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
                          {student.fullNameUrdu && student.fullNameUrdu !== student.fullName && (
                            <p className="text-[11px] text-stone-500 dark:text-stone-400">
                              {language === 'en' ? student.fullNameUrdu : student.fullName}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {student.admissionNo}
                    </td>
                    <td className="py-3 px-3 font-medium text-stone-700 dark:text-stone-300">
                      {student.fatherNameUrdu || student.fatherName}
                    </td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 font-semibold text-stone-700 dark:text-stone-300">
                        {cls?.name || '—'}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-bold text-stone-900 dark:text-stone-100">
                      {(() => {
                        const eff = dataService.getStudentEffectiveFeeDetails(student);
                        return (
                          <div>
                            <div className="money">{formatCurrency(eff.netBeforeCredit)}</div>
                            {eff.transportFee > 0 && (
                              <div className="text-[10px] font-semibold text-stone-500 dark:text-stone-400">
                                {language === 'en' ? 'Tuition' : 'ٹیوشن'} {formatCurrency(eff.discountedTuition)} + {language === 'en' ? 'Transport' : 'ٹرانسپورٹ'} {formatCurrency(eff.transportFee)}
                              </div>
                            )}
                            {eff.creditApplied > 0 && (
                              <div className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-300">
                                {language === 'en' ? 'Credit applied' : 'کریڈٹ لاگو'}: −{formatCurrency(eff.creditApplied)}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="py-3 px-3">
                      {(() => {
                        const eff = dataService.getStudentEffectiveFeeDetails(student);
                        return eff.concessionPct > 0 ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                            {eff.concessionPct}% ({eff.concessionReason || 'رعایت'})
                          </span>
                        ) : (
                          <span className="text-stone-400">—</span>
                        );
                      })()}
                    </td>
                    <td className="py-3 px-3">
                      {(() => {
                        const effStatus = dataService.getEffectiveStudentStatus(student);
                        return (
                          <Badge
                            tone={
                              effStatus === 'Regular'
                                ? 'green'
                                : effStatus === 'FeeDue'
                                ? 'orange'
                                : effStatus === 'New'
                                ? 'blue'
                                : 'teal'
                            }
                          >
                            {effStatus === 'FeeDue'
                              ? (language === 'en' ? 'Fee Due' : 'فیس باقی')
                              : effStatus}
                          </Badge>
                        );
                      })()}
                    </td>
                    <td className="py-3 px-4 text-end">
                      <div className="flex flex-nowrap items-center justify-end gap-1.5 ms-auto">
                        <button
                          onClick={() => onPrintAdmission(student)}
                          title={t('AdmissionCardTitle')}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900 text-emerald-700 dark:text-emerald-300 transition-colors cursor-pointer"
                        >
                          <Printer className="h-4 w-4" />
                        </button>

                        {waLink && (
                          <a
                            href={waLink}
                            target="_blank"
                            rel="noreferrer"
                            title={t('SendWhatsApp')}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-green-50 hover:bg-green-100 dark:bg-green-950/60 dark:hover:bg-green-900 text-green-700 dark:text-green-300 transition-colors"
                          >
                            <MessageCircle className="h-4 w-4" />
                          </a>
                        )}

                        <button
                          onClick={() => handleOpenEdit(student)}
                          title={t('Edit')}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 transition-colors cursor-pointer"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>

                        {role !== 'teacher' && (
                          <button
                            type="button"
                            onClick={() => setDeleteTargetStudent(student)}
                            title={t('Delete')}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 dark:hover:bg-rose-900 text-rose-700 dark:text-rose-300 transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Student Modal */}
      {csvPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden border border-stone-200 dark:border-stone-800">
            <div className="shrink-0 p-6 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
              <h3 className="font-bold text-lg text-stone-900 dark:text-white">
                {language === 'en' ? 'CSV Import Summary' : 'CSV درآمد کا خلاصہ'}
              </h3>
              <button onClick={() => setCsvPreview(null)} className="p-2 rounded-xl hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto min-h-0 p-6 space-y-4 text-xs">
              {csvPreview.fileError && (
                <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 font-bold">
                  {csvPreview.fileError}
                </div>
              )}
              {csvPreview.done !== undefined && (
                <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 font-bold flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5" />
                  {language === 'en'
                    ? `Import complete: ${csvPreview.done.created.length} created, ${csvPreview.done.updated} updated, ${csvPreview.rejected.length + csvPreview.done.skipped.length} skipped/rejected.`
                    : `درآمد مکمل: ${csvPreview.done.created.length} نئے، ${csvPreview.done.updated} اپڈیٹ، ${csvPreview.rejected.length + csvPreview.done.skipped.length} مسترد۔`}
                </div>
              )}
              {!csvPreview.fileError && csvPreview.done === undefined && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center">
                    <p className="text-2xl font-black text-emerald-700 dark:text-emerald-300">{csvPreview.valid.length}</p>
                    <p className="font-bold text-emerald-800 dark:text-emerald-200">{language === 'en' ? `Ready: ${csvPreview.valid.filter((v) => v.action === 'create').length} new, ${csvPreview.valid.filter((v) => v.action === 'update').length} updates` : 'درآمد کے لیے تیار'}</p>
                  </div>
                  <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-center">
                    <p className="text-2xl font-black text-rose-700 dark:text-rose-300">{csvPreview.rejected.length}</p>
                    <p className="font-bold text-rose-800 dark:text-rose-200">{language === 'en' ? 'Rejected rows' : 'مسترد قطاریں'}</p>
                  </div>
                </div>
              )}
              {csvPreview.headerWarnings.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 font-semibold">
                  {csvPreview.headerWarnings.map((w, i) => <p key={i}>{w}</p>)}
                </div>
              )}
              {csvPreview.valid.length > 0 && (
                <div>
                  <p className="font-bold text-stone-700 dark:text-stone-200 mb-2">{language === 'en' ? 'Students to be added (preview)' : 'شامل کیے جانے والے طلباء'}</p>
                  <div className="max-h-40 overflow-y-auto rounded-xl border border-stone-200 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800">
                    {csvPreview.valid.slice(0, 20).map((v) => (
                      <div key={v.rowNum} className="px-3 py-2 flex justify-between gap-2">
                        <span className="font-semibold text-stone-800 dark:text-stone-100">
                          {v.payload.fullName}{' '}
                          {v.action === 'update' ? (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 font-bold border border-sky-300 dark:border-sky-800">
                              {language === 'en' ? 'Update existing' : 'موجودہ اپڈیٹ'}
                            </span>
                          ) : (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-bold border border-emerald-300 dark:border-emerald-800">
                              {language === 'en' ? 'New' : 'نیا'}
                            </span>
                          )}
                          {v.action === 'update' && v.changes.length > 0 && (
                            <span className="block text-[10px] font-semibold text-sky-700 dark:text-sky-300">{v.changes.join(' · ')}</span>
                          )}
                        </span>
                        <span className="text-stone-500">
                          {v.payload.admissionNo} • {classes.find((c) => c.id === v.payload.classId)?.name || ''} •{' '}
                          {v.netFee !== v.payload.monthlyFee
                            ? `${language === 'en' ? 'Fee' : 'فیس'} ${formatCurrency(v.payload.monthlyFee)} → ${language === 'en' ? 'Net' : 'خالص'} ${formatCurrency(v.netFee)}${v.concessionPct > 0 ? ` (−${v.concessionPct}%)` : ''}${v.transportFee > 0 ? ` + ${language === 'en' ? 'Transport' : 'ٹرانسپورٹ'} ${formatCurrency(v.transportFee)}` : ''}`
                            : `${language === 'en' ? 'Net' : 'خالص'} ${formatCurrency(v.netFee)}`}
                        </span>
                      </div>
                    ))}
                    {csvPreview.valid.length > 20 && (
                      <div className="px-3 py-2 text-stone-500 dark:text-stone-400 font-semibold">…{language === 'en' ? `and ${csvPreview.valid.length - 20} more` : `مزید ${csvPreview.valid.length - 20}`}</div>
                    )}
                  </div>
                </div>
              )}
              {(csvPreview.rejected.length > 0 || (csvPreview.done?.skipped.length ?? 0) > 0) && (
                <div>
                  <p className="font-bold text-rose-700 dark:text-rose-300 mb-2">{language === 'en' ? 'Rejected / skipped rows — fix these and re-import' : 'مسترد قطاریں — درست کر کے دوبارہ درآمد کریں'}</p>
                  <div className="max-h-48 overflow-y-auto rounded-xl border border-rose-200 dark:border-rose-800 divide-y divide-rose-100 dark:divide-rose-900">
                    {[...csvPreview.rejected, ...(csvPreview.done?.skipped || [])].map((r) => (
                      <div key={r.rowNum} className="px-3 py-2">
                        <span className="font-bold text-stone-800 dark:text-stone-100">{language === 'en' ? 'Row' : 'قطار'} {r.rowNum} — {r.name}:</span>{' '}
                        <span className="text-rose-700 dark:text-rose-300 font-semibold">{r.reasons.join('; ')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="shrink-0 p-6 border-t border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50 flex flex-wrap gap-3 justify-end">
              {(csvPreview.rejected.length > 0 || (csvPreview.done?.skipped.length ?? 0) > 0) && (
                <button
                  onClick={downloadCsvErrorReport}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  {language === 'en' ? 'Download Error Report (CSV)' : 'غلطیوں کی رپورٹ ڈاؤن لوڈ کریں'}
                </button>
              )}
              {csvPreview.done !== undefined && csvPreview.done.created.length > 0 && (
                <button
                  onClick={closeCsvSummaryAndPrint}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
                >
                  <Printer className="h-4 w-4" />
                  {language === 'en' ? 'Close & Print Admission Card' : 'بند کر کے داخلہ کارڈ چھاپیں'}
                </button>
              )}
              {csvPreview.done === undefined && !csvPreview.fileError && csvPreview.valid.length > 0 && (
                <button
                  onClick={confirmCsvImport}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
                >
                  <Upload className="h-4 w-4" />
                  {language === 'en' ? `Import ${csvPreview.valid.length} Student(s)` : `${csvPreview.valid.length} طلباء درآمد کریں`}
                </button>
              )}
              <button
                onClick={() => setCsvPreview(null)}
                className="px-5 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 font-bold text-xs cursor-pointer"
              >
                {csvPreview.done !== undefined || csvPreview.fileError ? (language === 'en' ? 'Close' : 'بند کریں') : (language === 'en' ? 'Cancel' : 'منسوخ کریں')}
              </button>
            </div>
          </div>
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs fade-in">
          <div className="modal-enter bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-3xl overflow-hidden border border-stone-200 dark:border-stone-800 max-h-[92dvh] flex flex-col">
            <div className="shrink-0 flex items-center justify-between p-6 border-b border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
              <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100">
                {editingStudent
                  ? (language === 'en' ? 'Edit Student Record' : 'طالب علم کے کوائف میں ترمیم')
                  : (language === 'en' ? 'New Student Admission' : 'نئے طالب علم / طالبہ کا داخلہ')}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-xl text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form key={editingStudent?.id ?? 'new'} onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto min-h-0 p-6 space-y-4">
              {/* Photo & Admission No */}
              <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/50 dark:border-emerald-800/40">
                <div className="relative group">
                  <div className="h-20 w-20 rounded-2xl overflow-hidden bg-stone-200 dark:bg-stone-700 border-2 border-emerald-500 shadow-sm flex items-center justify-center">
                    {formData.photoPath ? (
                      <img
                        src={formData.photoPath}
                        alt="Preview"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Camera className="h-8 w-8 text-stone-400" />
                    )}
                  </div>
                  <label className="absolute inset-0 flex items-center justify-center bg-black/40 text-white text-xs opacity-0 group-hover:opacity-100 transition-opacity rounded-2xl cursor-pointer">
                    تصویر منتخب کریں
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
                <div className="space-y-1 text-center sm:text-start flex-1">
                  <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                    داخلہ نمبر (Admission Number): {formData.admissionNo}
                  </p>
                  <p className="text-[11px] text-stone-500">
                    تصویر کیمرہ سے یا فائل سے اپلوڈ کریں۔ تصویر کارڈ اور ریکارڈ کا حصہ بنے گی۔
                  </p>
                </div>
              </div>

              {/* Names */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    نام (اردو) *
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={formData.fullNameUrdu}
                    onChange={(e) => setFormData({ ...formData, fullNameUrdu: e.target.value })}
                    placeholder="مثلاً: فاطمہ بی بی"
                    className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    نام (انگلش) *
                  </label>
                  <input
                    id="student-fullName"
                    type="text"
                    required
                    aria-invalid={!!fieldErrors.fullName}
                    value={formData.fullName}
                    onChange={(e) => {
                      setFormData({ ...formData, fullName: e.target.value });
                      if (fieldErrors.fullName) setFieldErrors((f) => ({ ...f, fullName: undefined }));
                    }}
                    placeholder="e.g. Fatima Bibi"
                    className={`w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 ${fieldErrors.fullName ? 'input-error' : ''}`}
                  />
                  {fieldErrors.fullName && <p className="field-error" role="alert">{fieldErrors.fullName}</p>}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    ولدیت (اردو) *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.fatherNameUrdu}
                    onChange={(e) => setFormData({ ...formData, fatherNameUrdu: e.target.value })}
                    placeholder="مثلاً: محمد اسحاق"
                    className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    ولدیت (انگلش) *
                  </label>
                  <input
                    id="student-fatherName"
                    type="text"
                    required
                    aria-invalid={!!fieldErrors.fatherName}
                    value={formData.fatherName}
                    onChange={(e) => {
                      setFormData({ ...formData, fatherName: e.target.value });
                      if (fieldErrors.fatherName) setFieldErrors((f) => ({ ...f, fatherName: undefined }));
                    }}
                    placeholder="e.g. Muhammad Ishaq"
                    className={`w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 ${fieldErrors.fatherName ? 'input-error' : ''}`}
                  />
                  {fieldErrors.fatherName && <p className="field-error" role="alert">{fieldErrors.fatherName}</p>}
                </div>
              </div>

              {/* Campus (multi-branch; hidden for single-campus schools) */}
              {dataService.getCampuses().filter((c) => c.isActive !== false).length > 1 && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                      {language === 'en' ? 'Campus / Branch' : 'کیمپس / برانچ'}
                    </label>
                    <InlineAdd kind="campus" label="+ Add Campus" onCreated={(c) => setFormData({ ...formData, campusId: c.id })} />
                  </div>
                  <select
                    value={formData.campusId}
                    onChange={(e) => setFormData({ ...formData, campusId: e.target.value })}
                    className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                  >
                    {dataService.getCampuses().filter((c) => c.isActive !== false).map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {/* Class, Fee, Concessions */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                      کلاس / شعبہ *
                    </label>
                    <InlineAdd kind="class" label="+ Nayi Class" onCreated={(c) => setFormData({ ...formData, classId: c.id, monthlyFee: c.feeAmount })} />
                  </div>
                  <select
                    value={formData.classId}
                    onChange={(e) => {
                      const cid = Number(e.target.value);
                      const selectedCls = classes.find((c) => c.id === cid);
                      // Edit mode: never silently overwrite a custom fee.
                      const keepFee =
                        editingStudent &&
                        Number(formData.monthlyFee) !== Number(classes.find((c) => c.id === formData.classId)?.feeAmount ?? NaN);
                      setFormData({
                        ...formData,
                        classId: cid,
                        monthlyFee: keepFee ? formData.monthlyFee : selectedCls ? selectedCls.feeAmount : formData.monthlyFee,
                      });
                    }}
                    className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} — {c.nameUrdu}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    ماہانہ فیس (PKR) *
                  </label>
                  <input
                    type="number"
                    value={formData.monthlyFee}
                    onChange={(e) =>
                      setFormData({ ...formData, monthlyFee: Number(e.target.value) })
                    }
                    className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    فیس رعایت (Concession %)
                  </label>
                  <select
                    value={formData.feeConcessionReason}
                    onChange={(e) => {
                      const reason = e.target.value as ConcessionReason | '';
                      let pct = 0;
                      if (reason === 'Yateem') pct = 50;
                      if (reason === 'Ghareeb') pct = 100;
                      if (reason === 'Mazoor/Disabled') pct = 50;
                      setFormData({
                        ...formData,
                        feeConcessionReason: reason,
                        feeConcessionPct: pct,
                      });
                    }}
                    className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">کوئی رعایت نہیں (0%)</option>
                    <option value="Yateem">یتیم کوٹہ (50% رعایت)</option>
                    <option value="Ghareeb">مستحق و نادار (100% وظیفہ)</option>
                    <option value="Mazoor/Disabled">معذور طالبہ (50% رعایت)</option>
                  </select>
                </div>
              </div>

              {/* Transport (fleet enrollment is the single source — this form syncs it) */}
              <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 text-xs space-y-2">
                <label className="flex items-center gap-2 font-bold text-sky-900 dark:text-sky-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!!formData.transportEnabled}
                    onChange={(e) => setFormData({ ...formData, transportEnabled: e.target.checked })}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  {language === 'en' ? 'School Transport (billed monthly with fee)' : 'اسکول ٹرانسپورٹ (فیس کے ساتھ ماہانہ بل)'}
                </label>
                {formData.transportEnabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="block font-semibold text-stone-600 dark:text-stone-300 mb-1">{language === 'en' ? 'Route' : 'روٹ'}</label>
                      <select
                        value={formData.transportRouteId}
                        onChange={(e) => {
                          const route = dataService.getTransportRoutes().find((r) => r.id === e.target.value);
                          setFormData({ ...formData, transportRouteId: e.target.value, transportMonthlyFee: route ? route.monthlyFee : formData.transportMonthlyFee });
                        }}
                        className="w-full bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-2 py-2"
                      >
                        <option value="">{language === 'en' ? '— Custom / no route —' : '— کسٹم —'}</option>
                        {dataService.getTransportRoutes().filter((r) => r.isActive).map((r) => (
                          <option key={r.id} value={r.id}>{r.routeName} (Rs {r.monthlyFee}/mo)</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-stone-600 dark:text-stone-300 mb-1">{language === 'en' ? 'Transport Fee / month (Rs)' : 'ٹرانسپورٹ فیس / ماہ (روپے)'}</label>
                      <input
                        type="number"
                        min={0}
                        value={formData.transportMonthlyFee}
                        onChange={(e) => setFormData({ ...formData, transportMonthlyFee: Number(e.target.value) || 0 })}
                        className="w-full bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-2 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-stone-600 dark:text-stone-300 mb-1">{language === 'en' ? 'Stop' : 'اسٹاپ'}</label>
                      <input
                        type="text"
                        value={formData.transportStop}
                        onChange={(e) => setFormData({ ...formData, transportStop: e.target.value })}
                        className="w-full bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-2 py-2"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Effective fee breakdown: explains gross → net (discount source) */}
              {(() => {
                const base: Student = editingStudent
                  ? { ...editingStudent, monthlyFee: formData.monthlyFee, feeConcessionPct: formData.feeConcessionPct, feeConcessionReason: formData.feeConcessionReason || undefined, guardianPhone: formData.guardianPhone, phone: formData.phone, whatsapp: formData.whatsapp, fatherName: formData.fatherName }
                  : ({ id: -1, monthlyFee: formData.monthlyFee, feeConcessionPct: formData.feeConcessionPct, feeConcessionReason: formData.feeConcessionReason || undefined, guardianPhone: formData.guardianPhone, phone: formData.phone, whatsapp: formData.whatsapp, fatherName: formData.fatherName, status: 'Regular' } as Student);
                const effRaw = dataService.getStudentEffectiveFeeDetails(base, undefined, undefined, students);
                // Preview reflects the form's transport choice (enrollment syncs on save).
                const formTransport = formData.transportEnabled ? Math.max(0, Number(formData.transportMonthlyFee) || 0) : 0;
                const eff = { ...effRaw, transportFee: formTransport, netDue: Math.max(0, effRaw.netDue - effRaw.transportFee + formTransport) };
                const discountAmt = eff.grossFee - eff.discountedTuition;
                return (
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                    <div className="flex justify-between"><span>{language === 'en' ? 'Gross fee' : 'مجموعی فیس'}</span><span className="font-bold money">{formatCurrency(eff.grossFee)}</span></div>
                    {eff.concessionPct > 0 && (
                      <div className="flex justify-between">
                        <span>
                          {`${language === 'en' ? 'Discount' : 'رعایت'} ${eff.concessionPct}%`} —{' '}
                          {eff.isSiblingDiscount
                            ? language === 'en' ? 'Sibling Concession (derived: another sibling in this family)' : 'بھائی بہن رعایت (خودکار: اس خاندان کا دوسرا بچہ)'
                            : eff.concessionReason || (language === 'en' ? 'Concession' : 'رعایت')}
                        </span>
                        <span className="font-bold">−{formatCurrency(discountAmt)}</span>
                      </div>
                    )}
                    {eff.transportFee > 0 && (
                      <div className="flex justify-between"><span>{language === 'en' ? 'Transport' : 'ٹرانسپورٹ'}</span><span className="font-bold">+{formatCurrency(eff.transportFee)}</span></div>
                    )}
                    {eff.creditApplied > 0 && (
                      <div className="flex justify-between"><span>{language === 'en' ? 'Advance credit applied' : 'ایڈوانس کریڈٹ لاگو'}</span><span className="font-bold">−{formatCurrency(eff.creditApplied)}</span></div>
                    )}
                    {eff.advanceCreditAvailable > 0 && (
                      <div className="flex justify-between"><span>{language === 'en' ? 'Advance Credit available' : 'موجود پیشگی کریڈٹ'}</span><span className="font-bold">{formatCurrency(eff.advanceCreditAvailable)}</span></div>
                    )}
                    <div className="flex justify-between border-t border-emerald-200 dark:border-emerald-800 pt-1 font-black">
                      <span>{language === 'en' ? 'Net payable' : 'قابل ادا'}</span><span>{formatCurrency(eff.netDue)}</span>
                    </div>
                  </div>
                );
              })()}

              {/* Contacts & WhatsApp */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    والدین کا WhatsApp نمبر *
                  </label>
                  <input
                    id="student-whatsapp"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    aria-invalid={!!fieldErrors.phone}
                    value={formData.whatsapp}
                    onChange={(e) => {
                      setFormData({ ...formData, whatsapp: e.target.value });
                      if (fieldErrors.phone) setFieldErrors((f) => ({ ...f, phone: undefined }));
                    }}
                    placeholder="مثلاً: 03331234567"
                    className={`w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 ${fieldErrors.phone ? 'input-error' : ''}`}
                  />
                  {fieldErrors.phone && <p className="field-error" role="alert">{fieldErrors.phone}</p>}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    ب فارم / CNIC نمبر
                  </label>
                  <input
                    type="text"
                    value={formData.cnicFormB}
                    onChange={(e) => setFormData({ ...formData, cnicFormB: e.target.value })}
                    placeholder="مثلاً: 54400-1234567-2"
                    className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* Personal Metadata (DOB, Gender, Blood Group, Admission Date) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {language === 'en' ? 'Gender' : 'جنس'}
                  </label>
                  <select
                    value={formData.gender}
                    onChange={(e) => setFormData({ ...formData, gender: e.target.value as '' | 'Male' | 'Female' })}
                    className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-2.5 py-2.5 text-stone-800 dark:text-stone-200"
                  >
                    <option value="">—</option>
                    <option value="Male">Male / لڑکا</option>
                    <option value="Female">Female / لڑکی</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {language === 'en' ? 'Date of Birth' : 'تاریخ پیدائش'}
                  </label>
                  <input
                    type="date"
                    value={formData.dob}
                    onChange={(e) => setFormData({ ...formData, dob: e.target.value })}
                    className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-2.5 py-2 text-stone-800 dark:text-stone-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {language === 'en' ? 'Blood Group' : 'بلڈ گروپ'}
                  </label>
                  <select
                    value={formData.bloodGroup}
                    onChange={(e) => setFormData({ ...formData, bloodGroup: e.target.value })}
                    className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-2.5 py-2.5 text-stone-800 dark:text-stone-200"
                  >
                    <option value="">—</option>
                    {['A+','A-','B+','B-','AB+','AB-','O+','O-'].map((bg) => (
                      <option key={bg} value={bg}>{bg}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {language === 'en' ? 'Admission Date' : 'تاریخ داخلہ'}
                  </label>
                  <input
                    type="date"
                    value={formData.admissionDate}
                    onChange={(e) => setFormData({ ...formData, admissionDate: e.target.value })}
                    className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-2.5 py-2 text-stone-800 dark:text-stone-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {language === 'en' ? 'Student/Parent Portal PIN' : 'اسٹوڈنٹ / پیرنٹ پورٹل پن'}
                  </label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={formData.portalPin}
                    onChange={(e) => setFormData({ ...formData, portalPin: e.target.value })}
                    placeholder={editingStudent ? (language === 'en' ? 'New PIN (blank = keep current)' : 'نیا پن (خالی = موجودہ برقرار)') : (language === 'en' ? 'PIN (blank = auto-generate)' : 'پن (خالی = خودکار)')}
                    className="w-full text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-2.5 py-2 text-stone-800 dark:text-stone-200"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  مکمل پتہ (Address)
                </label>
                <input
                  type="text"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  placeholder="گھر یا علاقے کا مکمل پتہ"
                  className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {studentFormErr && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 text-rose-700 dark:text-rose-300 text-xs font-bold">
                  {studentFormErr}
                </div>
              )}

              </div>
              <div className="shrink-0 flex flex-wrap justify-end gap-3 px-6 py-4 border-t border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 font-semibold text-xs hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  {language === 'en' ? 'Cancel' : 'منسوخ کریں'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm cursor-pointer"
                >
                  {language === 'en' ? 'Save Student' : 'محفوظ کریں'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* In-App Delete Confirmation Modal */}
      {deleteTargetStudent && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto p-4 bg-black/70 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-2xl border border-rose-300 dark:border-rose-800 max-w-sm w-full max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex-1 overflow-y-auto min-h-0 p-6 space-y-3">
            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
              {language === 'en' ? 'Delete Student Record?' : 'طالب علم کا ریکارڈ حذف کریں؟'}
            </h3>
            <p className="text-xs text-stone-600 dark:text-stone-300">
              {language === 'en'
                ? `Are you sure you want to permanently remove ${deleteTargetStudent.fullName} (${deleteTargetStudent.admissionNo}) and all their linked records? This action is logged.`
                : `کیا آپ واقعی ${deleteTargetStudent.fullNameUrdu || deleteTargetStudent.fullName} (${deleteTargetStudent.admissionNo}) کو حذف کرنا چاہتے ہیں؟`}
            </p>
            </div>
            <div className="shrink-0 flex flex-wrap justify-end gap-2 px-6 py-4 border-t border-rose-100 dark:border-rose-900/50 bg-stone-50 dark:bg-stone-800/50">
              <button
                type="button"
                onClick={() => setDeleteTargetStudent(null)}
                className="px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-semibold cursor-pointer"
              >
                {t('Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteStudent(deleteTargetStudent.id);
                  setStudentToast(language === 'en' ? `Deleted ${deleteTargetStudent.fullName}` : `${deleteTargetStudent.fullName} حذف ہو گیا`);
                  setTimeout(() => setStudentToast(''), 3500);
                  setDeleteTargetStudent(null);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                {t('Delete')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Annual Academic Promotion Wizard Modal */}
      {isPromotionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs fade-in">
          <div className="modal-enter bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-3xl overflow-hidden border border-stone-200 dark:border-stone-800 max-h-[92dvh] flex flex-col">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-5 border-b border-stone-100 dark:border-stone-800 bg-amber-500/10 dark:bg-amber-500/5">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-500 text-stone-950 font-black">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-stone-900 dark:text-stone-100">
                    {language === 'en' ? 'Annual Academic Session Promotion Wizard' : 'سالانہ کلاس پروموشن وزرڈ (Session Upgrade)'}
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    {language === 'en'
                      ? 'Promote entire batches or individual students to the next class or mark them graduated.'
                      : 'پوری کلاس یا منتخب طلباء کو اگلے تعلیمی سال کے لیے نئی کلاس میں اپ گریڈ یا فارغ التحصیل کریں۔'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsPromotionModalOpen(false)}
                className="p-1 rounded-xl text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Tabs */}
            <div className="flex border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/40 px-5 pt-3 gap-3">
              <button
                onClick={() => setActivePromoTab('promote')}
                className={`pb-2.5 text-xs font-bold border-b-2 transition-all cursor-pointer ${
                  activePromoTab === 'promote'
                    ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                    : 'border-transparent text-stone-500 dark:text-stone-400 hover:text-stone-700 dark:hover:text-stone-300'
                }`}
              >
                {language === 'en' ? 'Batch Class Promotion' : 'کلاس پروموشن لاگو کریں'}
              </button>
              <button
                onClick={() => setActivePromoTab('history')}
                className={`pb-2.5 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
                  activePromoTab === 'history'
                    ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                    : 'border-transparent text-stone-500 dark:text-stone-400 hover:text-stone-700 dark:hover:text-stone-300'
                }`}
              >
                <History className="h-3.5 w-3.5" />
                {language === 'en' ? 'Promotion Audit History' : 'پروموشن لاگ و ہسٹری'}
                {promotionHistory.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-500/20 text-amber-700 dark:text-amber-300 font-mono">
                    {promotionHistory.length}
                  </span>
                )}
              </button>
            </div>

            {/* Modal Content */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {activePromoTab === 'promote' ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 text-xs">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block font-bold text-stone-700 dark:text-stone-300">
                          {language === 'en' ? 'From Class (Source)' : 'موجودہ کلاس (جہاں سے طلباء لینے ہیں)'}
                        </label>
                        <InlineAdd kind="class" label="+ Add Class" onCreated={(c) => handleSourceClassChange(c.id)} />
                      </div>
                      <select
                        value={promoSourceClassId}
                        onChange={(e) => handleSourceClassChange(Number(e.target.value))}
                        className="w-full bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 font-bold cursor-pointer"
                      >
                        {classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {language === 'en' ? c.name : `${c.name} — ${c.nameUrdu}`}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block font-bold text-stone-700 dark:text-stone-300">
                          {language === 'en' ? 'To Class (Target)' : 'اگلی نئی کلاس (جہاں پروموٹ کرنا ہے)'}
                        </label>
                        <InlineAdd kind="class" label="+ Add Class" onCreated={(c) => setPromoTargetClassId(c.id)} />
                      </div>
                      <select
                        value={promoTargetClassId}
                        onChange={(e) => setPromoTargetClassId(Number(e.target.value))}
                        className="w-full bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 font-bold cursor-pointer"
                      >
                        {classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {language === 'en' ? c.name : `${c.name} — ${c.nameUrdu}`}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 dark:text-stone-300 mb-1">
                        {language === 'en' ? 'Target Session' : 'نیا تعلیمی سال / سیشن'}
                      </label>
                      <input
                        type="text"
                        value={promoAcademicYear}
                        onChange={(e) => setPromoAcademicYear(e.target.value)}
                        placeholder="2026-2027"
                        className="w-full bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 font-bold"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2 rounded-xl cursor-pointer">
                    <input
                      type="checkbox"
                      checked={promoPreserveFees}
                      onChange={(e) => setPromoPreserveFees(e.target.checked)}
                      className="rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>
                      {language === 'en'
                        ? 'Preserve existing student fees, sibling concessions & scholarships (uncheck to apply target class fee)'
                        : 'طلباء کی موجودہ فیس اور بہن بھائیوں کی رعایت برقرار رکھیں (نئی کلاس کی فیس لگانے کے لیے ان چیک کریں)'}
                    </span>
                  </label>

                  {/* Student list selection header */}
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-bold text-stone-700 dark:text-stone-300">
                      {language === 'en' ? 'Eligible Class Students' : 'کلاس کے طلباء کی فہرست'} (
                      <span className="text-amber-600 font-extrabold">{selectedPromoStudents.length}</span>{' '}
                      {language === 'en' ? 'selected' : 'منتخب'})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const classStudents = students.filter(s => s.classId === promoSourceClassId && s.status !== 'Graduated').map(s => s.id);
                        if (selectedPromoStudents.length === classStudents.length) {
                          setSelectedPromoStudents([]);
                        } else {
                          setSelectedPromoStudents(classStudents);
                        }
                      }}
                      className="text-xs text-amber-600 dark:text-amber-400 font-bold hover:underline cursor-pointer"
                    >
                      {selectedPromoStudents.length === students.filter(s => s.classId === promoSourceClassId && s.status !== 'Graduated').length
                        ? (language === 'en' ? 'Deselect All' : 'تمام غیر منتخب کریں')
                        : (language === 'en' ? 'Select All' : 'تمام منتخب کریں')}
                    </button>
                  </div>

                  {/* Table of students */}
                  <div className="border border-stone-200 dark:border-stone-700 rounded-2xl max-h-64 overflow-auto">
                    <table className="w-full min-w-[520px] text-xs text-start">
                      <thead className="bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-bold sticky top-0">
                        <tr>
                          <th className="py-2.5 px-3 text-start w-10">#</th>
                          <th className="py-2.5 px-3 text-start">{language === 'en' ? 'Student' : 'طالب علم'}</th>
                          <th className="py-2.5 px-3 text-start">{language === 'en' ? 'Admission #' : 'داخلہ نمبر'}</th>
                          <th className="py-2.5 px-3 text-start">{language === 'en' ? 'Father Name' : 'والد کا نام'}</th>
                          <th className="py-2.5 px-3 text-end">{language === 'en' ? 'Fee' : 'ماہانہ فیس'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                        {students.filter(s => s.classId === promoSourceClassId && s.status !== 'Graduated').length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-stone-400">
                              {language === 'en' ? 'No active students found in this class.' : 'اس کلاس میں فی الوقت کوئی زیر تعلیم طالب علم موجود نہیں ہے۔'}
                            </td>
                          </tr>
                        ) : (
                          students.filter(s => s.classId === promoSourceClassId && s.status !== 'Graduated').map((s) => {
                            const isChecked = selectedPromoStudents.includes(s.id);
                            return (
                              <tr
                                key={s.id}
                                onClick={() => handleTogglePromoStudent(s.id)}
                                className={`cursor-pointer transition-colors ${
                                  isChecked
                                    ? 'bg-amber-500/10 dark:bg-amber-500/15'
                                    : 'hover:bg-stone-50 dark:hover:bg-stone-800/40'
                                }`}
                              >
                                <td className="py-2.5 px-3">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => handleTogglePromoStudent(s.id)}
                                    className="rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                                  />
                                </td>
                                <td className="py-2.5 px-3 font-bold text-stone-900 dark:text-stone-100">
                                  {language === 'en' ? s.fullName : (s.fullNameUrdu || s.fullName)}
                                </td>
                                <td className="py-2.5 px-3 font-mono text-stone-500">{s.admissionNo}</td>
                                <td className="py-2.5 px-3 text-stone-600 dark:text-stone-400">
                                  {language === 'en' ? s.fatherName : (s.fatherNameUrdu || s.fatherName)}
                                </td>
                                <td className="py-2.5 px-3 text-end money font-bold text-stone-800 dark:text-stone-200">
                                  {formatCurrency(s.monthlyFee)}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                /* History Tab */
                <div className="space-y-3">
                  <div className="border border-stone-200 dark:border-stone-700 rounded-2xl max-h-80 overflow-auto">
                    <table className="w-full min-w-[520px] text-xs text-start">
                      <thead className="bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-bold sticky top-0">
                        <tr>
                          <th className="py-2.5 px-3 text-start">{language === 'en' ? 'Student' : 'طالب علم'}</th>
                          <th className="py-2.5 px-3 text-start">{language === 'en' ? 'From -> To Class' : 'کلاس منتقلی'}</th>
                          <th className="py-2.5 px-3 text-start">{language === 'en' ? 'Session' : 'سیشن'}</th>
                          <th className="py-2.5 px-3 text-start">{language === 'en' ? 'Status' : 'حیثیت'}</th>
                          <th className="py-2.5 px-3 text-end">{language === 'en' ? 'Date' : 'تاریخ'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                        {promotionHistory.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-stone-400">
                              {language === 'en' ? 'No promotion history recorded yet.' : 'ابھی تک کوئی پروموشن ریکارڈ محفوظ نہیں ہے۔'}
                            </td>
                          </tr>
                        ) : (
                          promotionHistory.map((h) => {
                            const fromC = classes.find(c => c.id === h.fromClassId);
                            const toC = classes.find(c => c.id === h.toClassId);
                            return (
                              <tr key={h.id} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                                <td className="py-2.5 px-3 font-bold text-stone-900 dark:text-stone-100">
                                  {h.studentName}
                                </td>
                                <td className="py-2.5 px-3 text-stone-700 dark:text-stone-300 font-medium">
                                  {fromC?.name || 'Class'} → <span className="font-bold text-emerald-600 dark:text-emerald-400">{toC?.name || 'Class'}</span>
                                </td>
                                <td className="py-2.5 px-3 font-mono text-stone-600 dark:text-stone-400">
                                  {h.academicYear}
                                </td>
                                <td className="py-2.5 px-3">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                      h.status === 'Graduated'
                                        ? 'bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300'
                                        : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                    }`}
                                  >
                                    {h.status}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-end font-mono text-stone-400 text-[11px]">
                                  {new Date(h.promotedAt).toLocaleDateString()}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            {activePromoTab === 'promote' && (
              <div className="shrink-0 flex flex-col sm:flex-row items-center justify-between gap-3 p-4 border-t border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
                <span className="text-xs text-stone-500">
                  {language === 'en'
                    ? 'Promoting updates their active class & creates an academic audit record.'
                    : 'پروموشن سے طلباء کی کلاس تبدیل ہوگی اور مستقل آڈٹ لاگ محفوظ رہے گا۔'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleExecutePromotion('Graduated')}
                    disabled={selectedPromoStudents.length === 0}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-xs disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {language === 'en' ? 'Mark Graduated' : 'فارغ التحصیل مارک کریں'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExecutePromotion('Promoted')}
                    disabled={selectedPromoStudents.length === 0}
                    className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-black text-xs shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    <GraduationCap className="h-4 w-4" />
                    {language === 'en' ? 'Promote Selected' : 'منتخب طلباء اگلی کلاس میں پروموٹ کریں'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
