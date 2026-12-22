import React, { useState, useMemo, useEffect } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { dataService } from '../../services/dataService';
import { InlineAdd } from '../common/InlineAdd';
import { percentageFor, clampMark } from '../../services/examEngine';
import { StudentCertificate, ExamDatesheetItem, Student, Teacher } from '../../types';
import { createWhatsAppLink, getLocalTodayIso, toLocalIsoDate } from '../../utils/formatters';
import {
  Award,
  Calendar,
  Clock,
  Printer,
  Plus,
  Trash2,
  CheckCircle2,
  FileText,
  Search,
  Building2,
  Sparkles,
  QrCode,
  ShieldCheck,
  X,
  Layers,
  MapPin,
  CalendarDays,
  UserCheck,
  GraduationCap,
  IdCard,
  DoorOpen,
  BookOpen,
  Palette,
  Maximize2,
  SlidersHorizontal,
  Upload,
  Eye,
  RefreshCw,
  FileSpreadsheet,
  Edit3,
  MessageCircle,
  Share2,
} from 'lucide-react';
import { DocumentPrintEngine, DocumentPrintData } from './DocumentPrintEngine';
import {
  computeDmcTotals,
  withComputedGrades,
  validateDocument,
  nextCertificateNo,
  certificateQrPayload,
  validateDatesheetItem,
  dayOfWeekForDate,
} from './certificateLogic';

// Group C: subject NAMES only as a blank template — the old defaults
// prefilled marks (95/90/86...) and a 1st position, so saving without
// edits issued a fabricated DMC. Obtained marks start at 0 and saving
// is blocked until real marks are entered or loaded from Results.
const BLANK_DMC_SUBJECTS = [
  { subject: 'Holy Quran & Tajweed', subjectUrdu: 'قرآن کریم و تجوید', totalMarks: 100, obtainedMarks: 0 },
  { subject: 'Islamic Studies / Fiqh', subjectUrdu: 'اسلامیات و دینیات', totalMarks: 100, obtainedMarks: 0 },
  { subject: 'Urdu Literature', subjectUrdu: 'اردو زبان و ادب', totalMarks: 100, obtainedMarks: 0 },
  { subject: 'English Language', subjectUrdu: 'انگریزی زبان و گرامر', totalMarks: 100, obtainedMarks: 0 },
  { subject: 'Mathematics', subjectUrdu: 'ریاضی / حساب', totalMarks: 100, obtainedMarks: 0 },
  { subject: 'General Science', subjectUrdu: 'جنرل سائنس', totalMarks: 100, obtainedMarks: 0 },
  { subject: 'Social Studies & Pak Studies', subjectUrdu: 'مطالعہ پاکستان و معاشرتی علوم', totalMarks: 100, obtainedMarks: 0 },
];

export const CertificatesAndDatesheetsView: React.FC = () => {
  const { language } = useLanguage();
  const isEn = language === 'en';
  const isUrdu = language === 'ur';

  const settings = dataService.getSettings();
  const students = dataService.getStudents();
  const classes = dataService.getClasses();
  const exams = dataService.getExams();
  const teachers = dataService.getTeachers();

  const [activeSubTab, setActiveSubTab] = useState<'certificates' | 'datesheet'>('certificates');

  // ===================== 1. CERTIFICATE MANAGEMENT STATE =====================
  const [certificates, setCertificates] = useState<StudentCertificate[]>(() => dataService.getCertificates());
  useEffect(() => {
    const refresh = () => setCertificates(dataService.getCertificates());
    window.addEventListener('madrasa_db_ready', refresh);
    window.addEventListener('madrasa_data_updated', refresh);
    return () => {
      window.removeEventListener('madrasa_db_ready', refresh);
      window.removeEventListener('madrasa_data_updated', refresh);
    };
  }, []);
  const [certSearch, setCertSearch] = useState('');
  const [selectedCertFilter, setSelectedCertFilter] = useState<string>('all');
  const [isStudioOpen, setIsStudioOpen] = useState(false);
  const [studioActiveTab, setStudioActiveTab] = useState<'controls' | 'preview'>('controls');
  const [editingCertId, setEditingCertId] = useState<string | null>(null);

  // Standalone Quick Print Modal State
  const [quickPrintDoc, setQuickPrintDoc] = useState<DocumentPrintData | null>(null);

  // Studio Form Data (holds all customizable properties)
  const defaultStudent = students[0];
  const [formData, setFormData] = useState<DocumentPrintData>({
    type: 'DMC',
    certificateNo: `DMC-${new Date().getFullYear()}-0001`,
    studentId: defaultStudent?.id,
    studentName: defaultStudent?.fullName || '',
    studentNameUrdu: defaultStudent?.fullNameUrdu || '',
    fatherName: defaultStudent?.fatherName || '',
    fatherNameUrdu: defaultStudent?.fatherNameUrdu || '',
    admissionNo: defaultStudent?.admissionNo || '',
    className: classes.find((c) => c.id === defaultStudent?.classId)?.name || '',
    issueDate: getLocalTodayIso(),
    conduct: '',
    remarks: '',
    remarksUrdu: '',
    docLanguage: 'auto',
    themeColor: 'gold',
    borderStyle: 'luxury',
    fontFamily: 'nastaliq',
    paperOrientation: 'portrait',
    watermarkOpacity: 5,
    instituteName: settings.schoolNameEn || settings.madrasaNameEn || '',
    instituteNameUrdu: settings.schoolNameUr || settings.madrasaNameUr || '',
    instituteAddress: settings.address || '',
    institutePhone: settings.phonePrimary || '',
    logoUrl: settings.logoUrl || '',
    showLogo: true,
    showWatermark: true,
    showSeal: true,
    showQrCode: true,
    sealText: 'ادارہ جاتی مہر • OFFICIAL SEAL',
    signatory1: 'کلاس انچارج استاد',
    signatory2: 'ناظمِ امتحانات / کنٹرولر',
    signatory3: 'پرنسپل / مہتمم ادارہ',
    // Gate pass specifics (blank until the real pass details are entered)
    departureTime: '',
    leaveReason: '',
    leaveReasonUrdu: '',
    authorizedPerson: '',
    guardianPhone: defaultStudent?.guardianPhone || defaultStudent?.phone || '',
    gateExitStatus: 'واپسی متوقع نہیں (گھر روانگی)',
    // Experience specifics
    designation: '',
    department: '',
    periodFrom: '',
    periodTo: getLocalTodayIso(),
    // DMC specifics
    examTitle: '',
    marksData: BLANK_DMC_SUBJECTS,
    position: '',
    // Student ID specifics
    bloodGroup: defaultStudent?.bloodGroup || '',
    emergencyContact: defaultStudent?.guardianPhone || '',
    dob: defaultStudent?.dob || '',
    validUntil: '',
    photoUrl: defaultStudent?.photoPath || '',
  });
  const [docErrors, setDocErrors] = useState<string[]>([]);
  const [logoError, setLogoError] = useState('');

  // Load a student's latest real result into the DMC form (subjectMarks
  // when present, else the oral/written split with the exam's maximums).
  const loadResultIntoDmc = (studentId: number): Partial<DocumentPrintData> => {
    const results = dataService.getResults().filter((r) => r.studentId === studentId);
    if (results.length === 0) return { marksData: BLANK_DMC_SUBJECTS, position: '', examTitle: '' };
    const latest = results[results.length - 1];
    const exam = exams.find((e) => e.id === latest.examId);
    let marksData: DocumentPrintData['marksData'];
    if (latest.subjectMarks && latest.subjectMarks.length > 0) {
      marksData = latest.subjectMarks.map((sm) => ({
        subject: sm.subject,
        totalMarks: Number(sm.maxMarks) || 0,
        obtainedMarks: Number(sm.obtained) || 0,
      }));
    } else if (exam && (Number((exam as any).oralMax) > 0 || Number((exam as any).writtenMax) > 0)) {
      marksData = [];
      if (Number((exam as any).oralMax) > 0) {
        marksData.push({ subject: 'Oral Exam', subjectUrdu: 'زبانی امتحان', totalMarks: Number((exam as any).oralMax), obtainedMarks: Number(latest.oralMarks) || 0 });
      }
      if (Number((exam as any).writtenMax) > 0) {
        marksData.push({ subject: 'Written Exam', subjectUrdu: 'تحریری امتحان', totalMarks: Number((exam as any).writtenMax), obtainedMarks: Number(latest.writtenMarks) || 0 });
      }
    } else {
      marksData = BLANK_DMC_SUBJECTS;
    }
    const positionText = latest.position
      ? (isEn ? `Position ${latest.position}` : `پوزیشن نمبر ${latest.position}`)
      : '';
    return {
      marksData: withComputedGrades(marksData || []),
      position: positionText,
      examTitle: exam ? (isEn ? exam.name : exam.nameUrdu || exam.name) : '',
    };
  };

  // SLC dues: total outstanding across every billed period + current one.
  const computeStudentDues = (studentId: number): { duesCleared: boolean; duesAmount: number } => {
    const st = students.find((s) => s.id === studentId);
    if (!st) return { duesCleared: false, duesAmount: 0 };
    const today = getLocalTodayIso();
    const [cy, cm] = today.split('-').map(Number);
    const periods = new Map<string, { month: number; year: number }>();
    periods.set(`${cm}/${cy}`, { month: cm, year: cy });
    for (const f of dataService.getFees()) {
      if (f.studentId === studentId && f.periodMonth && f.periodYear) {
        periods.set(`${f.periodMonth}/${f.periodYear}`, { month: f.periodMonth, year: f.periodYear });
      }
    }
    let outstanding = 0;
    for (const p of periods.values()) {
      outstanding += Math.max(0, dataService.getStudentEffectiveFeeDetails(st, p.month, p.year).remainingWithFine || 0);
    }
    const duesAmount = Math.round(outstanding * 100) / 100;
    return { duesCleared: duesAmount <= 0, duesAmount };
  };

  // Filtered Certificates
  const filteredCerts = useMemo(() => {
    return certificates.filter((c) => {
      const matchType = selectedCertFilter === 'all' || c.type === selectedCertFilter;
      const matchQuery =
        (c.studentName || '').toLowerCase().includes(certSearch.toLowerCase()) ||
        (c.studentNameUrdu || '').toLowerCase().includes(certSearch.toLowerCase()) ||
        (c.admissionNo || '').toLowerCase().includes(certSearch.toLowerCase()) ||
        (c.certificateNo || '').toLowerCase().includes(certSearch.toLowerCase()) ||
        (c.type || '').toLowerCase().includes(certSearch.toLowerCase());
      return matchType && matchQuery;
    });
  }, [certificates, selectedCertFilter, certSearch]);

  // Open Studio with Preset Document Type
  const handleOpenStudio = (type: string) => {
    const certNo = nextCertificateNo(type, new Date().getFullYear(), certificates.map((c) => c.certificateNo));
    setEditingCertId(null);
    setDocErrors([]);

    let signatory1 = isUrdu ? 'کلاس انچارج' : 'Class Incharge';
    let signatory2 = isUrdu ? 'ناظمِ امتحانات' : 'Exam Controller';
    let signatory3 = isUrdu ? 'پرنسپل / مہتمم' : 'Principal';

    if (type === 'GatePass') {
      signatory1 = isUrdu ? 'دستخط کلاس انچارج' : 'Class Teacher Sign';
      signatory2 = isUrdu ? 'دستخط و مہر پرنسپل' : 'Principal Approval';
      signatory3 = isUrdu ? 'سیکیورٹی گیٹ کیپر' : 'Gatekeeper Signature';
    } else if (type === 'Experience') {
      signatory1 = isUrdu ? 'ڈائریکٹر ایڈمنسٹریشن' : 'Admin Director';
      signatory2 = isUrdu ? 'پرنسپل / مہتمم ادارہ' : 'Principal';
    } else if (type === 'Diploma') {
      signatory1 = isUrdu ? 'ناظم تعلیمات' : 'Academics Director';
      signatory2 = isUrdu ? 'صدر مدرس / مہتمم' : 'Principal / President';
    }

    setFormData((prev) => {
      const dmc = type === 'DMC' && prev.studentId ? loadResultIntoDmc(prev.studentId) : {};
      const dues = type === 'SLC' && prev.studentId ? computeStudentDues(prev.studentId) : {};
      return {
        ...prev,
        type,
        certificateNo: certNo,
        signatory1,
        signatory2,
        signatory3,
        // Gate passes start blank — no prefilled illness/time/escort.
        ...(type === 'GatePass'
          ? { departureTime: '', leaveReason: '', leaveReasonUrdu: '', authorizedPerson: '' }
          : {}),
        ...dmc,
        ...dues,
      };
    });
    setIsStudioOpen(true);
    setStudioActiveTab('controls');
  };

  // Populate form from Student selection
  const handleSelectStudent = (stId: number) => {
    const st = students.find((s) => s.id === stId);
    if (!st) return;
    const stClass = classes.find((c) => c.id === st.classId)?.name || '';

    // Group C: NEVER fall back to prev.* here — the previous student's
    // phone/blood group/DOB/photo used to leak onto the next student's
    // gate pass / ID card.
    setFormData((prev) => {
      const dmc = prev.type === 'DMC' ? loadResultIntoDmc(st.id) : {};
      const dues = prev.type === 'SLC' ? computeStudentDues(st.id) : {};
      return {
        ...prev,
        studentId: st.id,
        studentName: st.fullName,
        studentNameUrdu: st.fullNameUrdu || '',
        fatherName: st.fatherName,
        fatherNameUrdu: st.fatherNameUrdu || '',
        admissionNo: st.admissionNo,
        className: stClass,
        guardianPhone: st.guardianPhone || st.phone || '',
        emergencyContact: st.guardianPhone || st.phone || '',
        bloodGroup: st.bloodGroup || '',
        dob: st.dob || '',
        photoUrl: st.photoPath || '',
        ...dmc,
        ...dues,
      };
    });
  };

  // Populate form from Teacher selection (for Experience Certificate)
  const handleSelectTeacher = (tId: number) => {
    const tch = teachers.find((t) => t.id === tId);
    if (!tch) return;

    setFormData((prev) => ({
      ...prev,
      // Group C: an Experience certificate is not a student document —
      // clear the student link and student-specific fields, and never
      // fabricate a joining date.
      studentId: undefined,
      studentName: tch.fullName,
      studentNameUrdu: tch.fullNameUrdu || '',
      admissionNo: tch.employeeNo || `EMP-${tch.id}`,
      designation: tch.designation || '',
      department: tch.subjectSpecialty || '',
      periodFrom: tch.joiningDate || '',
      periodTo: getLocalTodayIso(),
      fatherName: '',
      fatherNameUrdu: '',
      className: tch.subjectSpecialty || '',
      guardianPhone: '',
      emergencyContact: '',
      bloodGroup: '',
      dob: '',
      photoUrl: '',
      duesCleared: undefined,
      duesAmount: undefined,
    }));
  };

  // Handle Logo File Upload (validated + downscaled, mirrors Settings)
  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoError('');
    if (!file.type.startsWith('image/')) {
      setLogoError(isEn ? 'Please choose an image file for the logo.' : 'لوگو کے لیے تصویر منتخب کریں۔');
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setLogoError(isEn ? 'Could not read that file.' : 'فائل پڑھی نہیں جا سکی۔');
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => setLogoError(isEn ? 'That file is not a valid image.' : 'یہ درست تصویر نہیں ہے۔');
      img.onload = () => {
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setLogoError(isEn ? 'Image processing failed.' : 'تصویر پراسیس نہیں ہوئی۔');
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setFormData((prev) => ({ ...prev, logoUrl: canvas.toDataURL('image/png'), showLogo: true }));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  // DMC: Add Subject Row (blank — no prefilled marks)
  const handleAddDmcSubject = () => {
    setFormData((prev) => ({
      ...prev,
      marksData: [
        ...(prev.marksData || []),
        { subject: '', subjectUrdu: '', totalMarks: 100, obtainedMarks: 0 },
      ],
    }));
  };

  // DMC: Remove Subject Row
  const handleRemoveDmcSubject = (idx: number) => {
    setFormData((prev) => ({
      ...prev,
      marksData: (prev.marksData || []).filter((_, i) => i !== idx),
    }));
  };

  // DMC: Update Subject Field
  const handleUpdateDmcSubject = (idx: number, field: string, val: any) => {
    setFormData((prev) => {
      const updated = [...(prev.marksData || [])];
      if (updated[idx]) {
        updated[idx] = { ...updated[idx], [field]: val };
      }
      return { ...prev, marksData: updated };
    });
  };

  // Save Certificate Record to DataService
  const handleSaveDocument = () => {
    // Group C: full validation before anything is saved/printed, grades
    // recomputed from marks, SLC dues recomputed from fee records.
    const errors = validateDocument({
      type: formData.type,
      studentName: formData.studentName,
      admissionNo: formData.admissionNo,
      className: formData.type === 'Experience' ? (formData.department || formData.className) : formData.className,
      issueDate: formData.issueDate,
      marksData: formData.marksData,
      periodFrom: formData.periodFrom,
      periodTo: formData.periodTo,
      validUntil: formData.validUntil,
      departureTime: formData.departureTime,
      leaveReason: formData.leaveReason,
      leaveReasonUrdu: formData.leaveReasonUrdu,
      authorizedPerson: formData.authorizedPerson,
      guardianPhone: formData.guardianPhone,
    });
    if (errors.length > 0) {
      setDocErrors(errors);
      setStudioActiveTab('controls');
      return;
    }
    setDocErrors([]);

    const marksData = formData.type === 'DMC' ? withComputedGrades(formData.marksData || []) : formData.marksData;
    const totals = formData.type === 'DMC' ? computeDmcTotals(marksData || []) : null;
    const dues = formData.type === 'SLC' && formData.studentId
      ? computeStudentDues(formData.studentId)
      : { duesCleared: formData.duesCleared, duesAmount: formData.duesAmount };
    const instituteName = formData.instituteName || settings.schoolNameEn || settings.madrasaNameEn || '';

    const newCert: StudentCertificate = {
      id: editingCertId || `cert_${Date.now()}`,
      certificateNo: formData.certificateNo,
      type: formData.type,
      studentId: formData.studentId,
      studentName: formData.studentName.trim(),
      studentNameUrdu: formData.studentNameUrdu,
      fatherName: formData.fatherName,
      fatherNameUrdu: formData.fatherNameUrdu,
      admissionNo: formData.admissionNo.trim(),
      className: formData.className,
      issueDate: formData.issueDate,
      conduct: formData.conduct,
      remarks: formData.remarks || '',
      remarksUrdu: formData.remarksUrdu || '',
      // Verifiable text payload — the old /verify/<no> URL has no route.
      qrCodeText: certificateQrPayload({
        type: formData.type,
        certificateNo: formData.certificateNo,
        studentName: formData.studentName.trim(),
        admissionNo: formData.admissionNo.trim(),
        className: formData.className,
        issueDate: formData.issueDate,
        instituteName,
      }),
      duesCleared: dues.duesCleared,
      duesAmount: dues.duesAmount,
      // Extended fields
      docLanguage: formData.docLanguage,
      themeColor: formData.themeColor,
      borderStyle: formData.borderStyle,
      instituteName: formData.instituteName,
      instituteNameUrdu: formData.instituteNameUrdu,
      instituteAddress: formData.instituteAddress,
      institutePhone: formData.institutePhone,
      logoUrl: formData.logoUrl,
      showLogo: formData.showLogo,
      showWatermark: formData.showWatermark,
      showSeal: formData.showSeal,
      signatory1: formData.signatory1,
      signatory2: formData.signatory2,
      signatory3: formData.signatory3,
      departureTime: formData.departureTime,
      leaveReason: formData.leaveReason,
      leaveReasonUrdu: formData.leaveReasonUrdu,
      authorizedPerson: formData.authorizedPerson,
      guardianPhone: formData.guardianPhone,
      gateExitStatus: formData.gateExitStatus,
      designation: formData.designation,
      department: formData.department,
      periodFrom: formData.periodFrom,
      periodTo: formData.periodTo,
      examTitle: formData.examTitle,
      marksData,
      totalMarks: totals ? totals.total : formData.totalMarks,
      obtainedMarks: totals ? totals.obtained : formData.obtainedMarks,
      percentage: totals ? Math.round(totals.percentage * 10) / 10 : formData.percentage,
      grade: totals ? totals.grade : formData.grade,
      position: formData.position,
      bloodGroup: formData.bloodGroup,
      emergencyContact: formData.emergencyContact,
      dob: formData.dob,
      validUntil: formData.validUntil,
      photoUrl: formData.photoUrl,
    };

    dataService.saveCertificate(newCert);
    setCertificates(dataService.getCertificates());
    alert(isEn ? 'Official document record saved successfully!' : 'دستاویز کا ریکارڈ کامیابی کے ساتھ محفوظ کر لیا گیا ہے!');
    setIsStudioOpen(false);
    setQuickPrintDoc({ ...formData, marksData, ...dues, qrCodeText: newCert.qrCodeText });
  };

  // Delete Certificate Record
  const handleDeleteCert = (id: string) => {
    if (window.confirm(isEn ? 'Delete this document record permanently?' : 'کیا آپ یہ دستاویز ریکارڈ مستقل حذف کرنا چاہتے ہیں؟')) {
      dataService.deleteCertificate(id);
      setCertificates(dataService.getCertificates());
    }
  };

  // Re-open existing record in Studio
  const handleEditCert = (cert: StudentCertificate) => {
    setEditingCertId(cert.id);
    setDocErrors([]);
    setFormData({
      ...cert,
      docLanguage: cert.docLanguage || 'auto',
      themeColor: cert.themeColor || 'gold',
      borderStyle: cert.borderStyle || 'luxury',
      marksData: cert.marksData || [],
      instituteName: cert.instituteName || settings.schoolNameEn || settings.madrasaNameEn || '',
      instituteNameUrdu: cert.instituteNameUrdu || settings.schoolNameUr || settings.madrasaNameUr || '',
    });
    setIsStudioOpen(true);
    setStudioActiveTab('controls');
  };

  // Dispatch WhatsApp Message directly to Parent
  const handleSendParentWhatsApp = (doc: DocumentPrintData) => {
    let phone = doc.guardianPhone || '';
    if (!phone) {
      const st = students.find((s) => s.id === doc.studentId);
      phone = st?.guardianPhone || st?.phone || '';
    }
    if (!phone) {
      const prompted = prompt(
        isEn
          ? "Please enter Parent's WhatsApp Number (e.g. 03001234567):"
          : 'براہ کرم سرپرست کا واٹس ایپ نمبر درج کریں (مثلاً: 03001234567):',
        '03001234567'
      );
      if (!prompted) return;
      phone = prompted;
    }

    const schoolName = doc.instituteNameUrdu || doc.instituteName || settings.schoolNameUr || settings.schoolNameEn || 'اسکول و یونیورسٹی';
    const sName = doc.studentNameUrdu || doc.studentName;
    const fName = doc.fatherNameUrdu || doc.fatherName;

    let message = '';
    if (doc.type === 'GatePass') {
      message = `السلام علیکم ورحمۃ اللہ!
معزز سرپرست، طالب علم *${sName}* ولد *${fName}*، کلاس *${doc.className}* (داخلہ نمبر: ${doc.admissionNo}) کو دورانِ کلاس وقت *${doc.departureTime || '—'}* بجے *${doc.leaveReasonUrdu || doc.leaveReason || '—'}* کی بنا پر کلاس چھوڑنے اور گھر جانے کا باضابطہ ایمرجنسی گیٹ پاس جاری کیا گیا ہے۔
ہمراہ سرپرست: ${doc.authorizedPerson || '—'}
پاس نمبر: ${doc.certificateNo}
شکریہ۔
*${schoolName}*`;
    } else if (doc.type === 'DMC') {
      // Same totals as the printed DMC (real totals, one-decimal %).
      const t = computeDmcTotals(doc.marksData || []);
      const lines = [
        'السلام علیکم ورحمۃ اللہ!',
        `معزز والدین، طالب علم *${sName}* ولد *${fName}*، کلاس *${doc.className}* کا تفصیلی امتحانی رزلٹ کارڈ (DMC) جاری ہو چکا ہے۔`,
        `• سیشن: ${doc.examTitle || '—'}`,
        `• مجموعی حاصل کردہ نمبر: *${t.obtained} / ${t.total}*`,
        `• فیصد: *${t.percentageDisplay}%* (گریڈ: ${t.grade})`,
      ];
      if (doc.position) lines.push(`• پوزیشن: *${doc.position}*`);
      if (doc.conduct) lines.push(`• اخلاق و کردار: *${doc.conduct}*`);
      lines.push('شکریہ۔', `*${schoolName}*`);
      message = lines.join('\n');
    } else {
      message = `السلام علیکم ورحمۃ اللہ!
معزز سرپرست، طالب علم *${sName}* ولد *${fName}*، کلاس *${doc.className}* (داخلہ نمبر: ${doc.admissionNo}) کا باضابطہ دستاویز/سرٹیفکیٹ *${doc.type}* بمطابق ریفرنس نمبر *${doc.certificateNo}* بتاریخ *${doc.issueDate}* کامیابی کے ساتھ جاری کر دیا گیا ہے۔
شکریہ۔
*${schoolName}*`;
    }

    const waUrl = createWhatsAppLink(phone, message);
    window.open(waUrl, '_blank');
  };

  const dayOfWeekFromIso = (iso: string): string => {
    const dt = iso ? new Date(`${iso}T00:00:00`) : new Date();
    return Number.isNaN(dt.getTime()) ? 'Monday' : dt.toLocaleDateString('en-US', { weekday: 'long' });
  };
  const defaultDsDate = toLocalIsoDate(new Date(Date.now() + 7 * 86400000));

  // ===================== 2. DATE SHEET GENERATOR STATE =====================
  const [datesheetItems, setDatesheetItems] = useState<ExamDatesheetItem[]>(() => dataService.getDatesheetItems());
  const [selectedExamId, setSelectedExamId] = useState<number>(exams[0]?.id || 1);
  const [selectedClassId, setSelectedClassId] = useState<number | 'all'>('all');
  const [isAddDatesheetOpen, setIsAddDatesheetOpen] = useState(false);
  const [dsError, setDsError] = useState('');
  const [dsToast, setDsToast] = useState('');

  useEffect(() => {
    const refresh = () => setDatesheetItems([...dataService.getDatesheetItems()]);
    window.addEventListener('madrasa_db_ready', refresh);
    window.addEventListener('madrasa_data_updated', refresh);
    return () => {
      window.removeEventListener('madrasa_db_ready', refresh);
      window.removeEventListener('madrasa_data_updated', refresh);
    };
  }, []);

  useEffect(() => {
    if (exams.length > 0 && !exams.some((e) => e.id === selectedExamId)) {
      setSelectedExamId(exams[0].id);
    }
  }, [exams, selectedExamId]);

  const [dsForm, setDsForm] = useState({
    examId: exams[0]?.id || 0,
    classId: classes[0]?.id || 0,
    subject: '',
    examDate: defaultDsDate,
    dayOfWeek: dayOfWeekForDate(defaultDsDate),
    startTime: '08:30 AM',
    endTime: '11:00 AM',
    roomNo: '',
    invigilatorName: teachers[0]?.fullName || '',
  });

  const filteredDatesheet = useMemo(() => {
    return datesheetItems
      .filter((d) => {
        const matchExam = d.examId === selectedExamId;
        const matchClass = selectedClassId === 'all' || d.classId === selectedClassId;
        return matchExam && matchClass;
      })
      .sort((a, b) => new Date(a.examDate).getTime() - new Date(b.examDate).getTime());
  }, [datesheetItems, selectedExamId, selectedClassId]);

  const handleAddDatesheetItem = (e: React.FormEvent) => {
    e.preventDefault();
    setDsError('');
    const ex = exams.find((x) => x.id === Number(dsForm.examId));
    const cls = classes.find((c) => c.id === Number(dsForm.classId));
    if (!ex) {
      setDsError(isEn ? 'Please create or select an Exam before scheduling a paper.' : 'پرچہ شامل کرنے سے پہلے براہ کرم امتحان منتخب کریں۔');
      return;
    }
    if (!cls) {
      setDsError(isEn ? 'Please create or select a Class before scheduling a paper.' : 'پرچہ شامل کرنے سے پہلے براہ کرم کلاس منتخب کریں۔');
      return;
    }
    if (!String(dsForm.subject || '').trim()) {
      setDsError(isEn ? 'Subject name is required.' : 'مضمون کا نام ضروری ہے۔');
      return;
    }
    // Group C: clash detection (class/room/invigilator overlaps, duplicate
    // subject) + valid times. The day is always derived from the date.
    const clashErrors = validateDatesheetItem(
      {
        examId: ex.id,
        classId: cls.id,
        subject: dsForm.subject.trim(),
        examDate: dsForm.examDate,
        startTime: dsForm.startTime,
        endTime: dsForm.endTime,
        roomNo: dsForm.roomNo,
        invigilatorName: dsForm.invigilatorName,
      },
      datesheetItems
    );
    if (clashErrors.length > 0) {
      setDsError(clashErrors.join(' '));
      return;
    }
    const newItem: ExamDatesheetItem & { subjectName?: string } = {
      id: `ds_${Date.now()}`,
      examId: ex.id,
      classId: cls.id,
      className: cls.name,
      subject: dsForm.subject.trim(),
      subjectName: dsForm.subject.trim(),
      examDate: dsForm.examDate,
      dayOfWeek: dayOfWeekForDate(dsForm.examDate),
      startTime: dsForm.startTime.trim(),
      endTime: dsForm.endTime.trim(),
      roomNo: dsForm.roomNo.trim(),
      invigilatorName: dsForm.invigilatorName.trim(),
    };

    dataService.saveDatesheetItem(newItem);
    setSelectedExamId(newItem.examId);
    if (selectedClassId !== 'all' && selectedClassId !== newItem.classId) {
      setSelectedClassId('all');
    }
    setDatesheetItems([...dataService.getDatesheetItems()]);
    setIsAddDatesheetOpen(false);
    setDsToast(isEn ? `Scheduled ${newItem.subject} for ${cls.name}.` : `ڈیٹ شیٹ میں ${newItem.subject} شامل کر دیا گیا۔`);
    setTimeout(() => setDsToast(''), 4000);
  };

  const handleDeleteDatesheetItem = (id: string) => {
    if (window.confirm(isEn ? 'Delete this exam slot from datesheet?' : 'کیا آپ ڈیٹ شیٹ سے یہ پرچہ حذف کرنا چاہتے ہیں؟')) {
      dataService.deleteDatesheetItem(id);
      setDatesheetItems(dataService.getDatesheetItems());
      setDsToast(isEn ? 'Datesheet paper slot removed.' : 'پرچہ ڈیٹ شیٹ سے حذف کر دیا گیا۔');
      setTimeout(() => setDsToast(''), 4000);
    }
  };

  // Quick Action Document Cards definitions
  const QUICK_TEMPLATES = [
    {
      type: 'DMC',
      labelEn: 'Detailed Marks (DMC)',
      labelUr: 'تفصیلی نمبرات سند (DMC)',
      descEn: 'Full Subject Marks Table, Grades & Positions',
      descUr: 'مضامین، نمبرات، گریڈ، پوزیشن و رپورٹ کارڈ',
      icon: Award,
      color: 'from-amber-600 to-amber-700',
    },
    {
      type: 'GatePass',
      labelEn: 'Student Class Gate Pass',
      labelUr: 'طلبہ رخصت گیٹ پاس (کلاس ٹائم)',
      descEn: 'Emergency class leave during school hours',
      descUr: 'دورانِ کلاس گھر جانے یا بیماری پر ہنگامی رخصت نامہ',
      icon: DoorOpen,
      color: 'from-rose-600 to-rose-700',
    },
    {
      type: 'StudentID',
      labelEn: 'Student ID Card',
      labelUr: 'طلبہ شناختی اسٹوڈنٹ کارڈ',
      descEn: 'Front & Back Photo Badge with Barcode',
      descUr: 'تصویر، رول نمبر اور بلڈ گروپ شناختی کارڈ',
      icon: IdCard,
      color: 'from-blue-600 to-blue-700',
    },
    {
      type: 'Diploma',
      labelEn: 'Sanad / Graduation Diploma',
      labelUr: 'سند الفراغ و دستار فضیلت',
      descEn: 'Prestigious Islamic & Academic Graduation',
      descUr: 'تکمیل علوم اسلامیہ و دستار فضیلت شاہی سند',
      icon: GraduationCap,
      color: 'from-emerald-600 to-emerald-700',
    },
    {
      type: 'SLC',
      labelEn: 'School Leaving (SLC)',
      labelUr: 'اسکول چھوڑنے کا سرٹیفکیٹ (SLC)',
      descEn: 'Transfer & clearance certificate',
      descUr: 'اخراج و منتقلی کی باضابطہ سند',
      icon: FileSpreadsheet,
      color: 'from-indigo-600 to-indigo-700',
    },
    {
      type: 'Experience',
      labelEn: 'Experience Certificate',
      labelUr: 'ملازمت و تدریسی تجربہ سند',
      descEn: 'For Teachers, Staff & Administrators',
      descUr: 'اساتذہ و ملازمین کا مدت و کارکردگی تجربہ',
      icon: UserCheck,
      color: 'from-cyan-600 to-cyan-700',
    },
    {
      type: 'Character',
      labelEn: 'Character & Conduct',
      labelUr: 'سیرت و کردار کا سرٹیفکیٹ',
      descEn: 'Moral discipline and student integrity',
      descUr: 'حسنِ اخلاق و باوقار طرزِ عمل کی سند',
      icon: ShieldCheck,
      color: 'from-teal-600 to-teal-700',
    },
    {
      type: 'Merit',
      labelEn: 'Merit & Excellence Award',
      labelUr: 'شاندار کارکردگی و تعریفی سند',
      descEn: 'Academic rank, Quranic & sports honors',
      descUr: 'امتیازی پوزیشن و ہم نصابی سرگرمیوں کا اعتراف',
      icon: Sparkles,
      color: 'from-purple-600 to-purple-700',
    },
  ];

  return (
    <div className="p-3 sm:p-5 lg:p-6 space-y-6 max-w-[1920px] w-full mx-auto font-sans">
      {/* ===================== TOP HERO BANNER ===================== */}
      <div className="bg-gradient-to-r from-amber-50 via-white to-emerald-50 dark:from-amber-900/40 dark:via-stone-900/70 dark:to-emerald-950/40 rounded-3xl p-5 sm:p-6 border border-amber-500/25 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-600 text-white flex items-center justify-center font-black shadow-lg shadow-amber-500/25 shrink-0">
            <Award className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl sm:text-2xl font-black text-stone-900 dark:text-stone-100">
                {isEn ? 'Academic Document & Certificate Studio' : 'سرکاری اسناد، ڈی ایم سی و گیٹ پاس سینٹر'}
              </h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-400 font-bold border border-amber-500/20">
                Auto Urdu & English
              </span>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 max-w-2xl">
              {isEn
                ? 'Generate, customize, and print high-resolution DMCs, Graduation Diplomas, School Leaving Certificates, Student ID Cards, Experience Letters, and Class Emergency Gate Passes.'
                : 'ڈی ایم سی، سند الفراغ و دستار، اسکول چھوڑنے کا سرٹیفکیٹ، کریکٹر سرٹیفکیٹ، تجربہ لیٹر، شناختی کارڈز اور دورانِ کلاس گھر روانگی گیٹ پاس مکمل خودکار اردو یا انگریزی میں بنائیں اور پرنٹ کریں۔'}
            </p>
          </div>
        </div>

        {/* Subtab Switcher */}
        <div className="tab-scroll items-center gap-1.5 p-1 rounded-2xl bg-stone-100 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 max-w-full">
          <button
            onClick={() => setActiveSubTab('certificates')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeSubTab === 'certificates'
                ? 'bg-amber-600 text-white shadow-md'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
            }`}
          >
            <Award className="w-4 h-4" />
            <span>{isEn ? 'Certificates & Documents' : 'اسناد و دستاویزات'}</span>
          </button>
          <button
            onClick={() => setActiveSubTab('datesheet')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeSubTab === 'datesheet'
                ? 'bg-amber-600 text-white shadow-md'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
            }`}
          >
            <CalendarDays className="w-4 h-4" />
            <span>{isEn ? 'Exam Date Sheets' : 'امتحانی ڈیٹ شیٹ'}</span>
          </button>
        </div>
      </div>

      {/* ===================== TAB 1: CERTIFICATES & OFFICIAL DOCUMENTS ===================== */}
      {activeSubTab === 'certificates' && (
        <div className="space-y-6">
          {/* Quick Launch Cards Grid */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mb-3">
              <h3 className="text-sm font-black text-stone-800 dark:text-stone-200 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-500" />
                <span>{isEn ? 'Create Official Document / Certificate' : 'نیا سرٹیفکیٹ یا دستاویز بنائیں'}</span>
              </h3>
              <span className="text-xs text-stone-400">
                {isEn ? 'Select template to customize & print' : 'کوئی بھی ٹیمپلیٹ منتخب کر کے ترمیم و پرنٹ کریں'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
              {QUICK_TEMPLATES.map((item) => {
                const IconComponent = item.icon;
                return (
                  <button
                    key={item.type}
                    onClick={() => handleOpenStudio(item.type)}
                    className="group bg-white dark:bg-stone-900 p-3 rounded-2xl border border-stone-200 dark:border-stone-800 hover:border-amber-500 hover:shadow-md transition-all text-start flex flex-col justify-between cursor-pointer"
                  >
                    <div
                      className={`w-10 h-10 rounded-xl bg-gradient-to-tr ${item.color} text-white flex items-center justify-center shadow-sm mb-2 group-hover:scale-105 transition-transform`}
                    >
                      <IconComponent className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-bold text-xs text-stone-900 dark:text-stone-100 line-clamp-1">
                        {isEn ? item.labelEn : item.labelUr}
                      </h4>
                      <p className="text-[10px] text-stone-400 line-clamp-2 mt-0.5 leading-tight">
                        {isEn ? item.descEn : item.descUr}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search, Filter & Action Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-stone-900 p-4 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="w-4 h-4 text-stone-400 absolute start-3 top-3" />
                <input
                  type="text"
                  value={certSearch}
                  onChange={(e) => setCertSearch(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Search by name, roll # or ref #...'
                      : 'نام طالب علم، رول نمبر یا ریفرنس نمبر سے تلاش کریں...'
                  }
                  className="w-full py-2 ps-9 pe-3 rounded-2xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs font-bold focus:outline-none"
                />
              </div>

              <select
                value={selectedCertFilter}
                onChange={(e) => setSelectedCertFilter(e.target.value)}
                className="py-2 px-3 rounded-2xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs font-bold focus:outline-none"
              >
                <option value="all">{isEn ? 'All Document Types' : 'تمام دستاویزات کی اقسام'}</option>
                <option value="DMC">{isEn ? 'DMC / Marks Sheet' : 'تفصیلی نمبرات سند (DMC)'}</option>
                <option value="GatePass">{isEn ? 'Emergency Gate Pass' : 'طالب علم رخصت گیٹ پاس'}</option>
                <option value="StudentID">{isEn ? 'Student ID Card' : 'طلبہ شناختی کارڈ'}</option>
                <option value="Diploma">{isEn ? 'Graduation Diploma / Sanad' : 'سند الفراغ و دستار فضیلت'}</option>
                <option value="SLC">{isEn ? 'School Leaving (SLC)' : 'اسکول چھوڑنے کا سرٹیفکیٹ'}</option>
                <option value="Experience">{isEn ? 'Experience Certificate' : 'ملازمت و تدریسی تجربہ سند'}</option>
                <option value="Character">{isEn ? 'Character Certificate' : 'سیرت و کردار کی سند'}</option>
                <option value="Merit">{isEn ? 'Academic Merit Certificate' : 'شاندار کارکردگی و اعزازی سند'}</option>
              </select>
            </div>

            <button
              onClick={() => handleOpenStudio('DMC')}
              className="px-5 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-black text-xs shadow-md transition-all flex items-center gap-2 cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{isEn ? 'Open Custom Studio' : 'نیا کسٹم سرٹیفکیٹ بنائیں'}</span>
            </button>
          </div>

          {/* Issued Documents Records Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredCerts.length === 0 ? (
              <div className="col-span-full p-12 text-center bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800">
                <FileText className="w-12 h-12 text-stone-300 mx-auto mb-3" />
                <h4 className="font-bold text-stone-700 dark:text-stone-300 text-sm">
                  {isEn ? 'No documents issued yet' : 'کوئی جاری شدہ دستاویز موجود نہیں'}
                </h4>
                <p className="text-xs text-stone-400 mt-1">
                  {isEn ? 'Click any card above to generate a new document.' : 'اوپر موجود کسی بھی کارڈ پر کلک کر کے فوری دستاویز تیار کریں۔'}
                </p>
              </div>
            ) : (
              filteredCerts.map((cert) => (
                <div
                  key={cert.id}
                  className="bg-white dark:bg-stone-900 rounded-3xl p-5 border border-stone-200 dark:border-stone-800 space-y-3 hover:border-amber-500/40 transition-all shadow-xs relative flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between border-b border-stone-100 dark:border-stone-800 pb-2.5">
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-400 font-bold border border-amber-500/20">
                        {cert.certificateNo}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300">
                        {cert.type === 'DMC'
                          ? (isUrdu ? 'تفصیلی مارکس شیٹ' : 'DMC')
                          : cert.type === 'GatePass'
                          ? (isUrdu ? 'کلاس گیٹ پاس' : 'Gate Pass')
                          : cert.type === 'StudentID'
                          ? (isUrdu ? 'اسٹوڈنٹ کارڈ' : 'Student ID')
                          : cert.type === 'Diploma'
                          ? (isUrdu ? 'سند الفراغ' : 'Diploma')
                          : cert.type === 'SLC'
                          ? (isUrdu ? 'اسکول چھوڑنے کا سرٹیفکیٹ' : 'SLC')
                          : cert.type === 'Experience'
                          ? (isUrdu ? 'تجربہ لیٹر' : 'Experience')
                          : cert.type}
                      </span>
                    </div>

                    <div className="mt-2.5">
                      <h4 className="font-black text-base text-stone-900 dark:text-stone-100">
                        {isUrdu ? (cert.studentNameUrdu || cert.studentName) : cert.studentName}
                      </h4>
                      <p className="text-xs text-stone-500 mt-0.5">
                        {isEn ? "Father's Name" : 'ولدیت'}:{' '}
                        <strong>{isUrdu ? (cert.fatherNameUrdu || cert.fatherName) : cert.fatherName}</strong> •{' '}
                        {cert.className}
                      </p>
                      <p className="text-[11px] text-stone-400 font-mono mt-0.5">
                        {isEn ? 'Roll / Emp #' : 'رول نمبر'}: {cert.admissionNo}
                      </p>
                    </div>

                    <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-stone-800/60 text-[11px] text-stone-600 dark:text-stone-300 space-y-1 mt-3">
                      {cert.type === 'GatePass' ? (
                        <>
                          <div className="flex justify-between">
                            <span className="text-stone-400">{isEn ? 'Departure:' : 'وقت رخصت:'}</span>
                            <strong className="text-rose-600 font-mono">{cert.departureTime || '—'}</strong>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-stone-400">{isEn ? 'Reason:' : 'وجہ:'}</span>
                            <span className="font-bold text-stone-700 dark:text-stone-200 truncate max-w-[150px]">
                              {cert.leaveReasonUrdu || cert.leaveReason || '—'}
                            </span>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="flex justify-between">
                            <span className="text-stone-400">{isEn ? 'Conduct / Grade:' : 'کردار / گریڈ:'}</span>
                            <strong className="text-emerald-600">{cert.conduct || cert.grade || '—'}</strong>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-stone-400">{isEn ? 'Issue Date:' : 'تاریخ اجرا:'}</span>
                            <span className="font-mono">{cert.issueDate}</span>
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 flex items-center justify-between border-t border-stone-100 dark:border-stone-800">
                    <button
                      onClick={() => setQuickPrintDoc(cert as any)}
                      className="px-3.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-700 text-xs font-bold flex items-center gap-1.5 hover:bg-amber-100 transition-all cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Print' : 'پرنٹ کریں'}</span>
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleSendParentWhatsApp(cert as any)}
                        className="p-1.5 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 rounded-lg cursor-pointer"
                        title={isEn ? 'Send to Parent via WhatsApp' : 'والدین کو واٹس ایپ بھیجیں'}
                      >
                        <MessageCircle className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleEditCert(cert)}
                        className="p-1.5 text-stone-500 hover:text-amber-600 rounded-lg cursor-pointer"
                        title={isEn ? 'Edit / Customize' : 'ترمیم کریں'}
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteCert(cert.id)}
                        className="p-1.5 text-stone-400 hover:text-rose-600 rounded-lg cursor-pointer"
                        title={isEn ? 'Delete Record' : 'حذف کریں'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ===================== TAB 2: EXAM DATE SHEET GENERATOR ===================== */}
      {activeSubTab === 'datesheet' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-stone-900 rounded-3xl p-5 border border-stone-200 dark:border-stone-800 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-amber-500" />
                <span className="text-xs font-bold text-stone-700 dark:text-stone-300">{isEn ? 'Exam:' : 'امتحان:'}</span>
                <select
                  value={selectedExamId}
                  onChange={(e) => setSelectedExamId(Number(e.target.value))}
                  className="py-1.5 px-3 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs font-bold focus:outline-none"
                >
                  {exams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-stone-400" />
                <span className="text-xs font-bold text-stone-700 dark:text-stone-300">{isEn ? 'Class:' : 'کلاس:'}</span>
                <select
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                  className="py-1.5 px-3 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs font-bold focus:outline-none"
                >
                  <option value="all">{isEn ? 'All Classes' : 'تمام کلاسیں'}</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => window.print()}
                className="px-3.5 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 text-stone-800 dark:text-stone-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-amber-500" />
                <span>{isEn ? 'Print Complete Datesheet' : 'مکمل ڈیٹ شیٹ پرنٹ کریں'}</span>
              </button>
              <button
                onClick={() => {
                  setDsError('');
                  setDsForm((prev) => ({
                    ...prev,
                    examId: prev.examId || exams[0]?.id || 0,
                    classId: prev.classId || classes[0]?.id || 0,
                  }));
                  setIsAddDatesheetOpen(true);
                }}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-black flex items-center gap-1.5 shadow-md cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{isEn ? 'Schedule Paper' : 'پرچہ شامل کریں'}</span>
              </button>
            </div>
          </div>

          {dsToast && (
            <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
              {dsToast}
            </div>
          )}

          {/* Datesheet Table */}
          <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 overflow-hidden shadow-sm">
            <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-start text-xs border-collapse">
              <thead>
                <tr className="bg-stone-50 dark:bg-stone-800/80 border-b border-stone-200 dark:border-stone-700 text-stone-500 font-bold">
                  <th className="py-3 px-4 text-start">{isEn ? 'Date & Day' : 'تاریخ و دن'}</th>
                  <th className="py-3 px-4 text-start">{isEn ? 'Class' : 'کلاس'}</th>
                  <th className="py-3 px-4 text-start">{isEn ? 'Subject' : 'مضمون'}</th>
                  <th className="py-3 px-4 text-start">{isEn ? 'Timing' : 'اوقات'}</th>
                  <th className="py-3 px-4 text-start">{isEn ? 'Exam Room' : 'امتحانی ہال'}</th>
                  <th className="py-3 px-4 text-start">{isEn ? 'Invigilator' : 'نگران استاد'}</th>
                  <th className="py-3 px-4 text-end">{isEn ? 'Actions' : 'عمل'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {filteredDatesheet.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-stone-400">
                      {isEn ? 'No exam papers scheduled for this selection.' : 'اس انتخاب کے لیے کوئی پرچہ شیڈول نہیں ہے۔'}
                    </td>
                  </tr>
                ) : (
                  filteredDatesheet.map((d) => (
                    <tr key={d.id} className="hover:bg-stone-50/50 dark:hover:bg-stone-800/40">
                      <td className="py-3 px-4">
                        <div className="font-bold text-stone-900 dark:text-stone-100">{d.examDate}</div>
                        <div className="text-[10px] text-stone-400">{d.dayOfWeek}</div>
                      </td>
                      <td className="py-3 px-4 font-bold text-stone-800 dark:text-stone-200">{d.className}</td>
                      <td className="py-3 px-4 font-black text-emerald-600 dark:text-emerald-400 text-sm">{d.subject}</td>
                      <td className="py-3 px-4 font-mono text-stone-600 dark:text-stone-300">
                        {d.startTime} – {d.endTime}
                      </td>
                      <td className="py-3 px-4 font-mono">
                        <span className="px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300">
                          {d.roomNo}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-bold text-stone-700 dark:text-stone-300">{d.invigilatorName || 'Faculty'}</td>
                      <td className="py-3 px-4 text-end">
                        <button
                          onClick={() => handleDeleteDatesheetItem(d.id)}
                          className="p-1 text-stone-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table></div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. INTERACTIVE DOCUMENT STUDIO & LIVE CUSTOMIZER MODAL                    */}
      {/* ========================================================================= */}
      {isStudioOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-stone-900 rounded-3xl w-full max-w-7xl max-h-[96vh] flex flex-col border border-stone-200 dark:border-stone-800 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 my-auto">
            {/* Studio Header Toolbar */}
            <div className="px-6 py-3.5 border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950/80 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-500 text-stone-950 flex items-center justify-center font-black">
                  <SlidersHorizontal className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-stone-900 dark:text-stone-100 text-sm sm:text-base flex items-center gap-2">
                    <span>{isEn ? 'Official Document Studio' : 'سرکاری اسناد و سرٹیفکیٹ اسٹوڈیو'}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold">
                      {formData.type}
                    </span>
                  </h3>
                  <p className="text-[11px] text-stone-400">
                    {isEn ? 'Customize all text, colors, logo & borders live before printing' : 'پرنٹ کرنے سے قبل تمام تحریر، رنگ، لوگو، مہر اور بارڈر اپنی مرضی سے تبدیل کریں'}
                  </p>
                </div>
              </div>

              {/* Action Buttons & Tabs */}
              <div className="flex items-center gap-2">
                {/* Mobile Tab Toggle */}
                <div className="flex lg:hidden bg-stone-200 dark:bg-stone-800 p-1 rounded-xl">
                  <button
                    onClick={() => setStudioActiveTab('controls')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold ${
                      studioActiveTab === 'controls' ? 'bg-white dark:bg-stone-900 shadow-xs' : 'text-stone-500 dark:text-stone-400'
                    }`}
                  >
                    {isEn ? 'Controls' : 'ترمیم'}
                  </button>
                  <button
                    onClick={() => setStudioActiveTab('preview')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold ${
                      studioActiveTab === 'preview' ? 'bg-white dark:bg-stone-900 shadow-xs' : 'text-stone-500 dark:text-stone-400'
                    }`}
                  >
                    {isEn ? 'Live Preview' : 'پریویو'}
                  </button>
                </div>

                {/* WhatsApp Parent Button */}
                <button
                  type="button"
                  onClick={() => handleSendParentWhatsApp(formData)}
                  className="px-3.5 py-2 rounded-xl bg-green-600 hover:bg-green-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span className="hidden sm:inline">{isEn ? 'WhatsApp Parent' : 'والدین کو واٹس ایپ'}</span>
                </button>

                {/* Print Button */}
                <button
                  onClick={() => {
                    setQuickPrintDoc(formData);
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>{isEn ? 'Print Document' : 'پرنٹ کریں'}</span>
                </button>

                {/* Save Record Button */}
                <button
                  onClick={handleSaveDocument}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-black text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isEn ? 'Save Record' : 'محفوظ کریں'}</span>
                </button>

                {/* Close Button */}
                <button
                  onClick={() => setIsStudioOpen(false)}
                  className="p-2 rounded-xl text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Studio Body: Split View (Controls Left, Live Preview Right) */}
            <div className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-0">
              {/* LEFT CONTROL PANEL (Cols 5) */}
              <div
                className={`lg:col-span-5 border-e border-stone-200 dark:border-stone-800 overflow-y-auto p-4 sm:p-5 space-y-5 bg-stone-50/50 dark:bg-stone-900/50 ${
                  studioActiveTab === 'preview' ? 'hidden lg:block' : 'block'
                }`}
              >
                {docErrors.length > 0 && (
                  <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold space-y-1">
                    <p>{isEn ? 'Fix these before saving/printing:' : 'محفوظ/پرنٹ سے پہلے یہ درست کریں:'}</p>
                    {docErrors.map((err, i) => <p key={i}>• {err}</p>)}
                  </div>
                )}
                {formData.type === 'SLC' && formData.studentId && (
                  <div className={`p-3 rounded-2xl border text-xs font-bold ${formData.duesCleared ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300' : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'}`}>
                    {formData.duesCleared
                      ? (isEn ? 'Fee records show all dues cleared — the SLC will state clearance.' : 'فیس ریکارڈ کے مطابق تمام واجبات ادا ہیں — سند میں کلیئرنس لکھی جائے گی۔')
                      : (isEn ? `Outstanding dues: Rs. ${(formData.duesAmount || 0).toLocaleString()} — the SLC will state this amount instead of claiming clearance.` : `بقایا واجبات: Rs. ${(formData.duesAmount || 0).toLocaleString()} — سند میں کلیئرنس کے بجائے یہ رقم لکھی جائے گی۔`)}
                  </div>
                )}

                {/* Section 1: Template Type & Language Engine */}
                <div className="p-4 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 space-y-3 shadow-xs">
                  <h4 className="font-black text-xs uppercase tracking-wider text-amber-600 flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Document Type & Language' : 'دستاویز کی قسم و زبان'}</span>
                  </h4>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-1">
                        {isEn ? 'Document Preset:' : 'دستاویز کی قسم:'}
                      </label>
                      <select
                        value={formData.type}
                        onChange={(e) => handleOpenStudio(e.target.value)}
                        className="w-full p-2 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                      >
                        <option value="DMC">DMC / تفصیلی مارکس شیٹ</option>
                        <option value="GatePass">Emergency Gate Pass / رخصت گیٹ پاس</option>
                        <option value="StudentID">Student ID Card / اسٹوڈنٹ کارڈ</option>
                        <option value="Diploma">Graduation Diploma / سند الفراغ</option>
                        <option value="SLC">School Leaving (SLC) / اخراج سند</option>
                        <option value="Experience">Experience Letter / تجربہ سرٹیفکیٹ</option>
                        <option value="Character">Character Certificate / سیرت و کردار</option>
                        <option value="Merit">Academic Merit / شاندار کارکردگی</option>
                        <option value="Completion">Course Completion / تکمیل کورس</option>
                        <option value="Bonafide">Bonafide / عارضی تصدیق نامہ</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-1">
                        {isEn ? 'Language Output:' : 'زبان کا انتخاب:'}
                      </label>
                      <select
                        value={formData.docLanguage || 'auto'}
                        onChange={(e) => setFormData({ ...formData, docLanguage: e.target.value as any })}
                        className="w-full p-2 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold text-amber-700 dark:text-amber-400"
                      >
                        <option value="auto">{isEn ? '⚡ Auto (System Language)' : '⚡ آٹو (سسٹم کے مطابق)'}</option>
                        <option value="ur">اردو (Urdu Nastaliq / Noto)</option>
                        <option value="en">English (Academic Standard)</option>
                        <option value="bilingual">Bilingual / دو لسانی</option>
                      </select>
                    </div>
                  </div>

                  {/* Theme Color & Border Style */}
                  <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                    <div>
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-1">
                        {isEn ? 'Color Theme:' : 'رنگین تھیم:'}
                      </label>
                      <select
                        value={formData.themeColor || 'gold'}
                        onChange={(e) => setFormData({ ...formData, themeColor: e.target.value as any })}
                        className="w-full p-2 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                      >
                        <option value="gold">👑 Imperial Gold (شاہی سنہرا)</option>
                        <option value="emerald">🌿 Royal Emerald (شاہی زمردی)</option>
                        <option value="navy">🌊 Academic Navy (اکادمک نیلا)</option>
                        <option value="burgundy">🍷 Classic Burgundy (یاقوتی سرخ)</option>
                        <option value="slate">🏛️ Monochrome Slate (کلاسک سیاہ)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-1">
                        {isEn ? 'Border Style:' : 'فریم / بارڈر اسٹائل:'}
                      </label>
                      <select
                        value={formData.borderStyle || 'luxury'}
                        onChange={(e) => setFormData({ ...formData, borderStyle: e.target.value as any })}
                        className="w-full p-2 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                      >
                        <option value="luxury">Double Luxury (دوہری سنہری)</option>
                        <option value="royal">Royal Arabesque (روایتی اسلامی)</option>
                        <option value="academic">Academic Ridge (اکادمک فریم)</option>
                        <option value="modern">Modern Clean (جدید سادہ)</option>
                      </select>
                    </div>
                  </div>

                  {/* Calligraphy Font & Orientation / Aspect Ratio */}
                  <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                    <div>
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-1">
                        {isEn ? 'Calligraphy & Font:' : 'خط و رسم الخط:'}
                      </label>
                      <select
                        value={formData.fontFamily || 'nastaliq'}
                        onChange={(e) => setFormData({ ...formData, fontFamily: e.target.value as any })}
                        className="w-full p-2 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                      >
                        <option value="nastaliq">✍️ Noto Nastaliq (نستعلیق)</option>
                        <option value="ruqaa">🖋️ Aref Ruqaa (خطِ رقعہ)</option>
                        <option value="diwani">📜 Amiri Diwani (خطِ دیوانی و امیری)</option>
                        <option value="naskh">📖 Classical Naskh (عربی نسخ)</option>
                        <option value="kufi">🏛️ Reem Kufi (خطِ کوفی)</option>
                        <option value="imperial">👑 Imperial Classic (شاہی لاطینی)</option>
                        <option value="modern">✨ Modern Clean (جدید صاف خط)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-1">
                        {isEn ? 'Paper Size & Ratio:' : 'سائز و رخ (اورینٹیشن):'}
                      </label>
                      <select
                        value={formData.paperOrientation || 'portrait'}
                        onChange={(e) => setFormData({ ...formData, paperOrientation: e.target.value as any })}
                        className="w-full p-2 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                      >
                        <option value="portrait">📄 Portrait (عمودی A4)</option>
                        <option value="landscape">📜 Landscape (افقی A4)</option>
                        <option value="widescreen">🖥️ Widescreen 16:9 (16:9 پریزنٹیشن)</option>
                        <option value="compact">📑 Compact A5 (مختصر A5)</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Section 2: Person Selector & Biodata Matrix */}
                <div className="p-4 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 space-y-3 shadow-xs">
                  <div className="flex items-center justify-between">
                    <h4 className="font-black text-xs uppercase tracking-wider text-amber-600 flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Candidate / Student Details' : 'طالب علم یا ملازم کی تفصیلات'}</span>
                    </h4>
                    <span className="text-[10px] text-stone-400">100% Editable</span>
                  </div>

                  {/* Auto-fill from student/teacher dropdown */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-bold text-[11px] text-stone-500">
                        {formData.type === 'Experience'
                          ? (isEn ? '⚡ Auto-fill from Teachers:' : '⚡ اساتذہ لسٹ سے خودکار منتخب کریں:')
                          : (isEn ? '⚡ Auto-fill from Students:' : '⚡ طلبہ لسٹ سے خودکار منتخب کریں:')}
                      </label>
                      {formData.type === 'Experience' ? (
                        <InlineAdd kind="teacher" label="+ Add Teacher" onCreated={(t) => handleSelectTeacher(t.id)} />
                      ) : (
                        <InlineAdd kind="student" label="+ Add Student" onCreated={(s) => handleSelectStudent(s.id)} />
                      )}
                    </div>
                    {formData.type === 'Experience' ? (
                      <select
                        onChange={(e) => handleSelectTeacher(Number(e.target.value))}
                        className="w-full p-2 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs font-bold"
                      >
                        <option value="">{isEn ? '-- Select a Teacher --' : '-- استاد منتخب کریں --'}</option>
                        {teachers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.employeeNo}: {t.fullName} ({t.designation || 'Faculty'})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <select
                        onChange={(e) => handleSelectStudent(Number(e.target.value))}
                        className="w-full p-2 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs font-bold"
                      >
                        <option value="">{isEn ? '-- Select a Student --' : '-- طالب علم منتخب کریں --'}</option>
                        {students.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.admissionNo}: {st.fullName} (S/O {st.fatherName})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* Editable Text Fields */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                        {isEn ? 'Student / Staff Name (English):' : 'نام طالب علم (انگریزی):'}
                      </label>
                      <input
                        type="text"
                        value={formData.studentName}
                        onChange={(e) => setFormData({ ...formData, studentName: e.target.value })}
                        className="w-full p-2 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                        {isEn ? 'Name in Urdu (اردو نام):' : 'نام طالب علم (اردو):'}
                      </label>
                      <input
                        type="text"
                        dir="rtl"
                        value={formData.studentNameUrdu || ''}
                        onChange={(e) => setFormData({ ...formData, studentNameUrdu: e.target.value })}
                        className="w-full p-2 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-serif font-bold text-right"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                        {isEn ? "Father's Name (English):" : 'ولدیت (انگریزی):'}
                      </label>
                      <input
                        type="text"
                        value={formData.fatherName}
                        onChange={(e) => setFormData({ ...formData, fatherName: e.target.value })}
                        className="w-full p-2 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                        {isEn ? "Father's Name in Urdu (اردو):" : 'ولدیت (اردو):'}
                      </label>
                      <input
                        type="text"
                        dir="rtl"
                        value={formData.fatherNameUrdu || ''}
                        onChange={(e) => setFormData({ ...formData, fatherNameUrdu: e.target.value })}
                        className="w-full p-2 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-serif font-bold text-right"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div>
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                        {isEn ? 'Roll / Adm No:' : 'داخلہ / رول نمبر:'}
                      </label>
                      <input
                        type="text"
                        value={formData.admissionNo}
                        onChange={(e) => setFormData({ ...formData, admissionNo: e.target.value })}
                        className="w-full p-2 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                        {isEn ? 'Class / Group:' : 'کلاس / شعبہ:'}
                      </label>
                      <input
                        type="text"
                        value={formData.className}
                        onChange={(e) => setFormData({ ...formData, className: e.target.value })}
                        className="w-full p-2 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                        {isEn ? 'Issue Date:' : 'تاریخ اجرا:'}
                      </label>
                      <input
                        type="date"
                        value={formData.issueDate}
                        onChange={(e) => setFormData({ ...formData, issueDate: e.target.value })}
                        className="w-full p-2 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-mono font-bold"
                      />
                    </div>
                  </div>
                </div>

                {/* Section 3: Specialized Fields Based on Document Type */}
                {/* A. GATE PASS SPECIFICS */}
                {formData.type === 'GatePass' && (
                  <div className="p-4 bg-rose-50/60 dark:bg-rose-950/20 rounded-2xl border border-rose-200 dark:border-rose-900/40 space-y-3 shadow-xs">
                    <h4 className="font-black text-xs uppercase tracking-wider text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
                      <DoorOpen className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Class Exit & Gate Pass Details' : 'دورانِ کلاس رخصت و گیٹ پاس تفصیلات'}</span>
                    </h4>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                          {isEn ? 'Departure Time (وقت رخصت):' : 'کلاس چھوڑنے کا وقت:'}
                        </label>
                        <input
                          type="text"
                          value={formData.departureTime || ''}
                          onChange={(e) => setFormData({ ...formData, departureTime: e.target.value })}
                          placeholder="e.g. 11:15 AM"
                          className="w-full p-2 rounded-xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-mono font-bold"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                          {isEn ? 'Return Status:' : 'واپسی کی حیثیت:'}
                        </label>
                        <select
                          value={formData.gateExitStatus || 'واپسی متوقع نہیں (گھر روانگی)'}
                          onChange={(e) => setFormData({ ...formData, gateExitStatus: e.target.value })}
                          className="w-full p-2 rounded-xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                        >
                          <option value="واپسی متوقع نہیں (گھر روانگی)">واپسی متوقع نہیں (گھر روانگی)</option>
                          <option value="ڈاکٹر چیک اپ - واپسی 1 گھنٹہ بعد">ڈاکٹر چیک اپ - واپسی 1 گھنٹہ بعد</option>
                          <option value="امتحان کے بعد گھر روانگی">امتحان کے بعد گھر روانگی</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                          {isEn ? 'Leave Reason (Urdu):' : 'رخصت کی وجہ (اردو):'}
                        </label>
                        <input
                          type="text"
                          dir="rtl"
                          value={formData.leaveReasonUrdu || ''}
                          onChange={(e) => setFormData({ ...formData, leaveReasonUrdu: e.target.value })}
                          placeholder="مثلاً: طبیعت ناساز ہے / علالت"
                          className="w-full p-2 rounded-xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-serif font-bold text-right"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                          {isEn ? 'Guardian / Escort Name:' : 'ہمراہ سرپرست کا نام و رشتہ:'}
                        </label>
                        <input
                          type="text"
                          value={formData.authorizedPerson || ''}
                          onChange={(e) => setFormData({ ...formData, authorizedPerson: e.target.value })}
                          placeholder="مثلاً: والد صاحب / خود بذریعہ فون"
                          className="w-full p-2 rounded-xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                        />
                      </div>
                    </div>

                    <div className="text-xs">
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                        {isEn ? 'Guardian Phone Number:' : 'سرپرست کا رابطہ فون نمبر:'}
                      </label>
                      <input
                        type="text"
                        value={formData.guardianPhone || ''}
                        onChange={(e) => setFormData({ ...formData, guardianPhone: e.target.value })}
                        className="w-full p-2 rounded-xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-mono font-bold"
                      />
                    </div>
                  </div>
                )}

                {/* B. DMC / RESULT CARD SPECIFICS */}
                {formData.type === 'DMC' && (
                  <div className="p-4 bg-amber-50/60 dark:bg-amber-950/20 rounded-2xl border border-amber-200 dark:border-amber-900/40 space-y-3 shadow-xs">
                    <div className="flex items-center justify-between">
                      <h4 className="font-black text-xs uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                        <Award className="w-3.5 h-3.5" />
                        <span>{isEn ? 'DMC Marks Table Builder' : 'تفصیلی نمبرات ٹیبل و مضامین'}</span>
                      </h4>
                      <button
                        onClick={handleAddDmcSubject}
                        className="px-2.5 py-1 rounded-lg bg-amber-500 text-stone-950 font-black text-[10px] flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{isEn ? 'Add Subject' : 'نیا مضمون شامل کریں'}</span>
                      </button>
                    </div>

                    <div className="text-xs">
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                        {isEn ? 'Examination Session Title:' : 'امتحانی سیشن و عنوان:'}
                      </label>
                      <input
                        type="text"
                        value={formData.examTitle || ''}
                        onChange={(e) => setFormData({ ...formData, examTitle: e.target.value })}
                        placeholder="e.g. Annual Examination Session 2026"
                        className="w-full p-2 rounded-xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                          {isEn ? 'Class Position (from result):' : 'کلاس پوزیشن (رزلٹ سے):'}
                        </label>
                        <input
                          type="text"
                          value={formData.position || ''}
                          onChange={(e) => setFormData({ ...formData, position: e.target.value })}
                          placeholder={isEn ? 'e.g. Position 3 (blank = none)' : 'مثلاً: پوزیشن نمبر 3'}
                          className="w-full p-2 rounded-xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                        />
                      </div>
                      <div className="flex items-end">
                        <button
                          type="button"
                          onClick={() => {
                            if (!formData.studentId) {
                              setDocErrors([isEn ? 'Select a student first, then load their result.' : 'پہلے طالب علم منتخب کریں۔']);
                              return;
                            }
                            setFormData((prev) => ({ ...prev, ...loadResultIntoDmc(prev.studentId!) }));
                          }}
                          className="w-full px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black text-[11px] cursor-pointer"
                        >
                          {isEn ? 'Load Latest Result Marks' : 'تازہ رزلٹ کے نمبر لوڈ کریں'}
                        </button>
                      </div>
                    </div>

                    {(() => {
                      const t = computeDmcTotals(formData.marksData || []);
                      return (
                        <div className="p-2.5 rounded-xl bg-white dark:bg-stone-800 border border-amber-200 dark:border-amber-800/50 text-[11px] font-bold text-stone-700 dark:text-stone-200 flex flex-wrap gap-x-4 gap-y-1">
                          <span>{isEn ? 'Total:' : 'کل:'} {t.obtained} / {t.total}</span>
                          <span>{isEn ? 'Percentage:' : 'فیصد:'} {t.percentageDisplay}%</span>
                          <span>{isEn ? 'Grade:' : 'گریڈ:'} {t.grade}</span>
                          <span className={t.passed ? 'text-emerald-600' : 'text-rose-600'}>{t.passed ? (isEn ? 'PASSED' : 'کامیاب') : (isEn ? 'FAILED' : 'ناکام')}</span>
                        </div>
                      );
                    })()}

                    {/* Subject list */}
                    <div className="space-y-2 max-h-56 overflow-y-auto pe-1">
                      {(formData.marksData || []).map((m, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-1.5 p-2 bg-white dark:bg-stone-800 rounded-xl border border-stone-200 dark:border-stone-700 text-xs"
                        >
                          <input
                            type="text"
                            placeholder="Subject (Eng)"
                            value={m.subject}
                            onChange={(e) => handleUpdateDmcSubject(idx, 'subject', e.target.value)}
                            className="flex-1 p-1 bg-stone-50 dark:bg-stone-900 rounded font-bold text-[11px]"
                          />
                          <input
                            type="text"
                            placeholder="مضمون (اردو)"
                            dir="rtl"
                            value={m.subjectUrdu || ''}
                            onChange={(e) => handleUpdateDmcSubject(idx, 'subjectUrdu', e.target.value)}
                            className="flex-1 p-1 bg-stone-50 dark:bg-stone-900 rounded font-serif font-bold text-[11px] text-right"
                          />
                          <input
                            type="number"
                            placeholder="Total"
                            value={m.totalMarks}
                            onChange={(e) => handleUpdateDmcSubject(idx, 'totalMarks', Number(e.target.value))}
                            className="w-14 p-1 bg-stone-50 dark:bg-stone-900 rounded font-mono font-bold text-[11px] text-center"
                          />
                          <input
                            type="number"
                            placeholder="Obtained"
                            value={m.obtainedMarks}
                            onChange={(e) => handleUpdateDmcSubject(idx, 'obtainedMarks', Number(e.target.value))}
                            className="w-16 p-1 bg-stone-50 dark:bg-stone-900 rounded font-mono font-black text-emerald-600 text-[11px] text-center"
                          />
                          <button
                            onClick={() => handleRemoveDmcSubject(idx)}
                            className="p-1 text-stone-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* C. STUDENT ID SPECIFICS */}
                {formData.type === 'StudentID' && (
                  <div className="p-4 bg-blue-50/60 dark:bg-blue-950/20 rounded-2xl border border-blue-200 dark:border-blue-900/40 space-y-3 shadow-xs">
                    <h4 className="font-black text-xs uppercase tracking-wider text-blue-700 dark:text-blue-400 flex items-center gap-1.5">
                      <IdCard className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Student ID Card Specifics' : 'اسٹوڈنٹ کارڈ برائے طلبہ'}</span>
                    </h4>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                          {isEn ? 'Blood Group:' : 'بلڈ گروپ:'}
                        </label>
                        <select
                          value={formData.bloodGroup || ''}
                          onChange={(e) => setFormData({ ...formData, bloodGroup: e.target.value })}
                          className="w-full p-2 rounded-xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold font-mono"
                        >
                          <option value="">{isEn ? '— Not Specified —' : '— منتخب نہیں —'}</option>
                          <option value="A+">A+</option>
                          <option value="A-">A-</option>
                          <option value="B+">B+</option>
                          <option value="B-">B-</option>
                          <option value="O+">O+</option>
                          <option value="O-">O-</option>
                          <option value="AB+">AB+</option>
                          <option value="AB-">AB-</option>
                        </select>
                      </div>

                      <div>
                        <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                          {isEn ? 'Valid Until / Expiry:' : 'میعاد / تاریخ اختتام:'}
                        </label>
                        <input
                          type="date"
                          value={formData.validUntil || ''}
                          onChange={(e) => setFormData({ ...formData, validUntil: e.target.value })}
                          className="w-full p-2 rounded-xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-mono font-bold"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Section 4: Custom Body Paragraphs & Remarks */}
                <div className="p-4 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 space-y-3 shadow-xs">
                  <h4 className="font-black text-xs uppercase tracking-wider text-amber-600 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Custom Body Text & Remarks' : 'سرٹیفکیٹ کی عبارت و کسٹم ریمارکس'}</span>
                  </h4>

                  <div className="space-y-2 text-xs">
                    <div>
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                        {isEn ? 'Conduct / Moral Grade:' : 'کردار و چال چلن:'}
                      </label>
                      <select
                        value={formData.conduct || ''}
                        onChange={(e) => setFormData({ ...formData, conduct: e.target.value })}
                        className="w-full p-2 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                      >
                        <option value="">{isEn ? '— Not specified —' : '— منتخب نہیں —'}</option>
                        <option value="Exemplary">Exemplary (نمایاں و ممتاز)</option>
                        <option value="Very Good">Very Good (بہت اچھا / جید جداً)</option>
                        <option value="Good">Good (اچھا / جید)</option>
                        <option value="Satisfactory">Satisfactory (اطمینان بخش / مقبول)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                        {isEn ? 'Custom Remarks in Urdu (اردو میں مخصوص عبارت):' : 'اردو میں مخصوص عبارت / ریمارکس:'}
                      </label>
                      <textarea
                        rows={2}
                        dir="rtl"
                        value={formData.remarksUrdu || ''}
                        onChange={(e) => setFormData({ ...formData, remarksUrdu: e.target.value })}
                        placeholder="اگر آپ خود سے کوئی مخصوص تحریر یا عبارت پرنٹ کرنا چاہتے ہیں تو یہاں لکھیں..."
                        className="w-full p-2.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-serif font-bold text-right"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                        {isEn ? 'Custom Remarks in English:' : 'انگریزی عبارت / نوٹ:'}
                      </label>
                      <textarea
                        rows={2}
                        value={formData.remarks || ''}
                        onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
                        placeholder="Leave blank to use default high-quality academic wording or type custom paragraph..."
                        className="w-full p-2.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                      />
                    </div>
                  </div>
                </div>

                {/* Section 5: Institutional Branding, Logo, Watermark & Signatures */}
                <div className="p-4 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 space-y-3 shadow-xs">
                  <h4 className="font-black text-xs uppercase tracking-wider text-amber-600 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Branding, Logo & Official Seal' : 'ادارہ کا نام، لوگو، مہر و دستخط'}</span>
                  </h4>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                        {isEn ? 'School Name (Urdu):' : 'ادارہ کا نام (اردو):'}
                      </label>
                      <input
                        type="text"
                        dir="rtl"
                        value={formData.instituteNameUrdu || ''}
                        onChange={(e) => setFormData({ ...formData, instituteNameUrdu: e.target.value })}
                        className="w-full p-2 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-serif font-bold text-right"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                        {isEn ? 'School Name (English):' : 'ادارہ کا نام (انگریزی):'}
                      </label>
                      <input
                        type="text"
                        value={formData.instituteName || ''}
                        onChange={(e) => setFormData({ ...formData, instituteName: e.target.value })}
                        className="w-full p-2 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                      />
                    </div>
                  </div>

                  {/* Logo Upload & Toggles */}
                  <div className="space-y-2 text-xs pt-1">
                    <div className="flex items-center justify-between p-2 rounded-xl bg-stone-50 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700">
                      <span className="font-bold">{isEn ? 'Custom Logo:' : 'لوگو اپ لوڈ / تبدیل:'}</span>
                      <label className="px-3 py-1.5 rounded-lg bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Upload File' : 'فائل منتخب کریں'}</span>
                        <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                      </label>
                    </div>
                    {logoError && (
                      <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">{logoError}</p>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <label className="flex items-center gap-2 p-2 rounded-xl bg-stone-100 dark:bg-stone-800 cursor-pointer font-bold">
                        <input
                          type="checkbox"
                          checked={formData.showLogo !== false}
                          onChange={(e) => setFormData({ ...formData, showLogo: e.target.checked })}
                          className="rounded text-amber-600"
                        />
                        <span>{isEn ? 'Show Logo' : 'لوگو دکھائیں'}</span>
                      </label>

                      <label className="flex items-center gap-2 p-2 rounded-xl bg-stone-100 dark:bg-stone-800 cursor-pointer font-bold">
                        <input
                          type="checkbox"
                          checked={formData.showWatermark !== false}
                          onChange={(e) => setFormData({ ...formData, showWatermark: e.target.checked })}
                          className="rounded text-amber-600"
                        />
                        <span>{isEn ? 'Watermark' : 'واٹر مارک'}</span>
                      </label>

                      <label className="flex items-center gap-2 p-2 rounded-xl bg-stone-100 dark:bg-stone-800 cursor-pointer font-bold">
                        <input
                          type="checkbox"
                          checked={formData.showSeal !== false}
                          onChange={(e) => setFormData({ ...formData, showSeal: e.target.checked })}
                          className="rounded text-amber-600"
                        />
                        <span>{isEn ? 'Official Seal' : 'سرکاری مہر'}</span>
                      </label>
                    </div>

                    {/* Watermark Intensity Slider (Halka / Tez) */}
                    {formData.showWatermark !== false && (
                      <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-stone-700 dark:text-stone-300">
                            {isEn ? 'Watermark Intensity (Faint / Bold):' : 'واٹر مارک شدت (ہلکا / تیز):'}
                          </span>
                          <span className="font-mono font-black text-amber-600">
                            {formData.watermarkOpacity ?? 5}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="40"
                          step="1"
                          value={formData.watermarkOpacity ?? 5}
                          onChange={(e) => setFormData({ ...formData, watermarkOpacity: Number(e.target.value) })}
                          className="w-full accent-amber-500 cursor-pointer"
                        />
                        <div className="flex items-center justify-between gap-1 text-[10px] text-stone-500">
                          <button
                            type="button"
                            onClick={() => setFormData({ ...formData, watermarkOpacity: 0 })}
                            className="px-2 py-0.5 rounded bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 font-bold cursor-pointer"
                          >
                            0% (بند)
                          </button>
                          <button
                            type="button"
                            onClick={() => setFormData({ ...formData, watermarkOpacity: 4 })}
                            className="px-2 py-0.5 rounded bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 font-bold cursor-pointer"
                          >
                            4% (ہلکا)
                          </button>
                          <button
                            type="button"
                            onClick={() => setFormData({ ...formData, watermarkOpacity: 12 })}
                            className="px-2 py-0.5 rounded bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 font-bold cursor-pointer"
                          >
                            12% (متوازن)
                          </button>
                          <button
                            type="button"
                            onClick={() => setFormData({ ...formData, watermarkOpacity: 25 })}
                            className="px-2 py-0.5 rounded bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 font-bold cursor-pointer"
                          >
                            25% (تیز و واضح)
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Signatories titles */}
                  <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                    <div>
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                        {isEn ? 'Signatory 1 Title:' : 'دستخط 1 عنوان:'}
                      </label>
                      <input
                        type="text"
                        value={formData.signatory1 || ''}
                        onChange={(e) => setFormData({ ...formData, signatory1: e.target.value })}
                        className="w-full p-2 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-stone-600 dark:text-stone-400 mb-0.5">
                        {isEn ? 'Signatory 2 Title:' : 'دستخط 2 عنوان:'}
                      </label>
                      <input
                        type="text"
                        value={formData.signatory2 || ''}
                        onChange={(e) => setFormData({ ...formData, signatory2: e.target.value })}
                        className="w-full p-2 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* RIGHT LIVE PREVIEW CANVAS (Cols 7) */}
              <div
                className={`lg:col-span-7 bg-stone-200 dark:bg-stone-950 p-4 sm:p-8 overflow-y-auto flex flex-col items-center justify-start ${
                  studioActiveTab === 'controls' ? 'hidden lg:flex' : 'flex'
                }`}
              >
                <div className="w-full max-w-[210mm] flex items-center justify-between mb-4">
                  <span className="text-xs font-bold text-stone-500 uppercase tracking-wider flex items-center gap-1.5">
                    <Eye className="w-4 h-4 text-emerald-600" />
                    <span>Live Interactive Canvas</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        const errs = validateDocument({
                          type: formData.type,
                          studentName: formData.studentName,
                          admissionNo: formData.admissionNo,
                          className: formData.type === 'Experience' ? (formData.department || formData.className) : formData.className,
                          issueDate: formData.issueDate,
                          marksData: formData.marksData,
                          periodFrom: formData.periodFrom,
                          periodTo: formData.periodTo,
                          validUntil: formData.validUntil,
                          departureTime: formData.departureTime,
                          leaveReason: formData.leaveReason,
                          leaveReasonUrdu: formData.leaveReasonUrdu,
                          authorizedPerson: formData.authorizedPerson,
                          guardianPhone: formData.guardianPhone,
                        });
                        if (errs.length > 0) {
                          setDocErrors(errs);
                          setStudioActiveTab('controls');
                          return;
                        }
                        setDocErrors([]);
                        const dues = formData.type === 'SLC' && formData.studentId ? computeStudentDues(formData.studentId) : {};
                        setQuickPrintDoc({
                          ...formData,
                          marksData: formData.type === 'DMC' ? withComputedGrades(formData.marksData || []) : formData.marksData,
                          ...dues,
                        });
                      }}
                      className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Print / Download PDF' : 'پرنٹ / پی ڈی ایف'}</span>
                    </button>
                  </div>
                </div>

                {/* Printable Engine Render */}
                <div className="w-full flex justify-center shadow-xl rounded-2xl overflow-hidden bg-white">
                  <DocumentPrintEngine
                    doc={formData}
                    settings={settings}
                    systemLanguage={language}
                    isCompactView={false}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. QUICK STANDALONE PRINT MODAL (TRIGGERED DIRECTLY FOR WINDOW.PRINT)     */}
      {/* ========================================================================= */}
      {quickPrintDoc && (
        <div className="fixed inset-0 z-[9999] bg-black/90 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-y-auto print:p-0 print:m-0 print:bg-white print:fixed print:inset-0">
          <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[96vh] flex flex-col shadow-2xl overflow-hidden border border-stone-300 print:border-none print:shadow-none print:max-w-none print:w-full print:rounded-none my-auto">
            {/* Toolbar (hidden on print) */}
            <div className="preserve-dark no-print flex items-center justify-between px-6 py-4 bg-stone-900 text-white">
              <div className="flex items-center gap-2">
                <Printer className="w-5 h-5 text-amber-400" />
                <span className="font-bold text-sm sm:text-base">
                  {isEn ? 'Print Preview / Ready to Print' : 'دستاویز پرنٹ پریویو'}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30">
                  {quickPrintDoc.type}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSendParentWhatsApp(quickPrintDoc)}
                  className="px-4 py-2 rounded-xl bg-green-600 hover:bg-green-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>{isEn ? 'WhatsApp to Parent' : 'والدین کو واٹس ایپ'}</span>
                </button>
                <button
                  onClick={() => window.print()}
                  className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-black text-xs flex items-center gap-1.5 shadow-md cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>{isEn ? 'Confirm Print (A4)' : 'پرنٹ کریں (A4)'}</span>
                </button>
                <button
                  onClick={() => setQuickPrintDoc(null)}
                  className="p-1.5 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Document Sheet Container */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-8 bg-stone-100 flex justify-center print:p-0 print:bg-white print:overflow-visible">
              <DocumentPrintEngine
                doc={quickPrintDoc}
                settings={settings}
                systemLanguage={language}
                isCompactView={false}
              />
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 5. SCHEDULE PAPER IN DATESHEET MODAL                                      */}
      {/* ========================================================================= */}
      {isAddDatesheetOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto bg-white dark:bg-stone-900 rounded-3xl p-6 border border-stone-200 dark:border-stone-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
              <h3 className="font-black text-base text-stone-900 dark:text-stone-100">
                {isEn ? 'Schedule Paper in Date Sheet' : 'ڈیٹ شیٹ میں پرچہ شامل کریں'}
              </h3>
              <button onClick={() => setIsAddDatesheetOpen(false)} className="text-stone-400 hover:text-stone-900">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddDatesheetItem} className="space-y-4 text-xs">
              {dsError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold">
                  {dsError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-bold">{isEn ? 'Exam *' : 'امتحان *'}</label>
                    <InlineAdd kind="exam" label="+ Add Exam" onCreated={(ex) => setDsForm({ ...dsForm, examId: ex.id })} />
                  </div>
                  <select
                    value={dsForm.examId}
                    onChange={(e) => { setDsError(''); setDsForm({ ...dsForm, examId: Number(e.target.value) }); }}
                    className="w-full p-2.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                  >
                    {exams.length === 0 && (
                      <option value={0}>{isEn ? '— Create Exam First —' : '— پہلے امتحان بنائیں —'}</option>
                    )}
                    {exams.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-bold">{isEn ? 'Class *' : 'کلاس *'}</label>
                    <InlineAdd kind="class" label="+ Add Class" onCreated={(c) => setDsForm({ ...dsForm, classId: c.id })} />
                  </div>
                  <select
                    value={dsForm.classId}
                    onChange={(e) => { setDsError(''); setDsForm({ ...dsForm, classId: Number(e.target.value) }); }}
                    className="w-full p-2.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                  >
                    {classes.length === 0 && (
                      <option value={0}>{isEn ? '— Create Class First —' : '— پہلے کلاس بنائیں —'}</option>
                    )}
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1">{isEn ? 'Subject Name *' : 'مضمون کا نام *'}</label>
                <input
                  type="text"
                  required
                  value={dsForm.subject}
                  onChange={(e) => setDsForm({ ...dsForm, subject: e.target.value })}
                  placeholder="e.g. General Science, Mathematics, English"
                  className="w-full p-2.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">{isEn ? 'Exam Date *' : 'تاریخ امتحان *'}</label>
                  <input
                    type="date"
                    required
                    value={dsForm.examDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDsForm({ ...dsForm, examDate: val, dayOfWeek: dayOfWeekFromIso(val) });
                    }}
                    className="w-full p-2.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">{isEn ? 'Day of Week (from date)' : 'دن (تاریخ سے خودکار)'}</label>
                  <input
                    type="text"
                    readOnly
                    value={dayOfWeekForDate(dsForm.examDate)}
                    className="w-full p-2.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold opacity-80"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">{isEn ? 'Start Time' : 'شروع وقت'}</label>
                  <input
                    type="text"
                    value={dsForm.startTime}
                    onChange={(e) => setDsForm({ ...dsForm, startTime: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">{isEn ? 'End Time' : 'اختتام وقت'}</label>
                  <input
                    type="text"
                    value={dsForm.endTime}
                    onChange={(e) => setDsForm({ ...dsForm, endTime: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">{isEn ? 'Exam Room' : 'امتحانی کمرہ'}</label>
                  <input
                    type="text"
                    value={dsForm.roomNo}
                    onChange={(e) => setDsForm({ ...dsForm, roomNo: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-bold">{isEn ? 'Invigilator' : 'نگران استاد'}</label>
                    <InlineAdd kind="teacher" label="+ Add Teacher" onCreated={(t) => setDsForm({ ...dsForm, invigilatorName: t.fullName })} />
                  </div>
                  <select
                    value={dsForm.invigilatorName}
                    onChange={(e) => setDsForm({ ...dsForm, invigilatorName: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                  >
                    <option value="">{isEn ? '— Select teacher —' : '— استاد منتخب کریں —'}</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.fullName}>{t.fullName}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddDatesheetOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 font-bold text-stone-600 dark:text-stone-300"
                >
                  {isEn ? 'Cancel' : 'منسوخ'}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-black shadow-md cursor-pointer"
                >
                  {isEn ? 'Add to Date Sheet' : 'ڈیٹ شیٹ میں شامل کریں'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
