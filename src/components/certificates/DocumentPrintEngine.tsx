import React, { useEffect, useState } from 'react';
import { MadrasaSettings } from '../../types';
import { generateQrDataUrl } from '../../utils/totp';

export interface DocumentPrintData {
  id?: string;
  certificateNo: string;
  type: string; // 'DMC' | 'Diploma' | 'SLC' | 'Character' | 'Experience' | 'Merit' | 'Achievement' | 'Completion' | 'ResultCard' | 'GatePass' | 'StudentID' | 'Bonafide'
  studentId?: number;
  studentName: string;
  studentNameUrdu?: string;
  fatherName: string;
  fatherNameUrdu?: string;
  admissionNo: string;
  className: string;
  issueDate: string;
  conduct?: string;
  remarks?: string;
  remarksUrdu?: string;
  qrCodeText?: string;

  // Custom visual & branding attributes
  docLanguage?: 'auto' | 'ur' | 'en' | 'bilingual';
  themeColor?: 'gold' | 'emerald' | 'navy' | 'burgundy' | 'slate';
  borderStyle?: 'luxury' | 'royal' | 'academic' | 'modern';
  fontFamily?: 'nastaliq' | 'ruqaa' | 'diwani' | 'naskh' | 'kufi' | 'imperial' | 'modern';
  paperOrientation?: 'portrait' | 'landscape' | 'widescreen' | 'compact';
  watermarkOpacity?: number; // 0 to 40% (default 5%)
  instituteName?: string;
  instituteNameUrdu?: string;
  instituteAddress?: string;
  institutePhone?: string;
  logoUrl?: string;
  showLogo?: boolean;
  showWatermark?: boolean;
  showSeal?: boolean;
  showQrCode?: boolean;
  sealText?: string;
  signatory1?: string;
  signatory2?: string;
  signatory3?: string;

  // Gate Pass specific fields
  departureTime?: string;
  leaveReason?: string;
  leaveReasonUrdu?: string;
  authorizedPerson?: string;
  guardianPhone?: string;
  gateExitStatus?: string;

  // Experience Certificate specific fields
  designation?: string;
  department?: string;
  periodFrom?: string;
  periodTo?: string;

  // DMC / Result Card specific fields
  examTitle?: string;
  marksData?: {
    subject: string;
    subjectUrdu?: string;
    totalMarks: number;
    obtainedMarks: number;
    grade?: string;
    remarks?: string;
  }[];
  totalMarks?: number;
  obtainedMarks?: number;
  percentage?: number;
  grade?: string;
  position?: string;

  // Student ID Card specific fields
  bloodGroup?: string;
  emergencyContact?: string;
  dob?: string;
  validUntil?: string;
  photoUrl?: string;
}

interface DocumentPrintEngineProps {
  doc: DocumentPrintData;
  settings: MadrasaSettings;
  systemLanguage?: string;
  isCompactView?: boolean;
}

export const DocumentPrintEngine: React.FC<DocumentPrintEngineProps> = ({
  doc,
  settings,
  systemLanguage = 'ur',
  isCompactView = false,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  // Determine effective language
  const effectiveLang: 'ur' | 'en' | 'bilingual' = (() => {
    if (doc.docLanguage && doc.docLanguage !== 'auto') {
      return doc.docLanguage;
    }
    return systemLanguage === 'en' ? 'en' : 'ur';
  })();

  const isUrdu = effectiveLang === 'ur';
  const isBilingual = effectiveLang === 'bilingual';
  const isEn = effectiveLang === 'en';
  const dir = isEn ? 'ltr' : 'rtl';

  // Font family resolution
  const getFontClass = () => {
    switch (doc.fontFamily) {
      case 'ruqaa':
        return 'font-ruqaa';
      case 'diwani':
        return 'font-diwani';
      case 'naskh':
        return 'font-naskh';
      case 'kufi':
        return 'font-kufi';
      case 'imperial':
        return 'font-imperial';
      case 'modern':
        return 'font-modern';
      case 'nastaliq':
      default:
        return isUrdu ? 'font-nastaliq' : 'font-sans';
    }
  };

  // Orientation and sizing
  const orientation = doc.paperOrientation || 'portrait';
  const isLandscape = orientation === 'landscape' || orientation === 'widescreen';
  const getOrientationClass = () => {
    switch (orientation) {
      case 'landscape':
        return 'w-full max-w-[297mm] min-h-[210mm] print:print-page-a4-landscape print-landscape-page';
      case 'widescreen':
        return 'w-full max-w-[297mm] aspect-[16/9] min-h-[190mm] print:print-page-a4-landscape print-landscape-page';
      case 'compact':
        return 'w-full max-w-[148mm] min-h-[210mm] print:print-page-a5';
      case 'portrait':
      default:
        return 'w-full max-w-[210mm] min-h-[297mm] print:print-page-a4';
    }
  };

  // Watermark Opacity (0 to 40%, default 5%)
  const watermarkOpacity = typeof doc.watermarkOpacity === 'number' ? doc.watermarkOpacity / 100 : 0.05;

  // Theme styling definitions
  const theme = doc.themeColor || 'gold';
  const themeClasses = {
    gold: {
      outerBorder: 'border-amber-600',
      innerBorder: 'border-amber-500/60',
      accentBg: 'bg-amber-50/80',
      accentText: 'text-amber-900',
      badgeBg: 'bg-amber-100 text-amber-950 border-amber-300',
      tableHeadBg: 'bg-amber-700 text-white',
      sealBorder: 'border-amber-700 text-amber-800',
      sealBg: 'bg-amber-50/90',
      flourishColor: 'text-amber-600',
      divider: 'bg-amber-600',
    },
    emerald: {
      outerBorder: 'border-emerald-700',
      innerBorder: 'border-emerald-600/60',
      accentBg: 'bg-emerald-50/80',
      accentText: 'text-emerald-950',
      badgeBg: 'bg-emerald-100 text-emerald-950 border-emerald-300',
      tableHeadBg: 'bg-emerald-800 text-white',
      sealBorder: 'border-emerald-800 text-emerald-900',
      sealBg: 'bg-emerald-50/90',
      flourishColor: 'text-emerald-700',
      divider: 'bg-emerald-700',
    },
    navy: {
      outerBorder: 'border-blue-900',
      innerBorder: 'border-blue-700/60',
      accentBg: 'bg-blue-50/80',
      accentText: 'text-blue-950',
      badgeBg: 'bg-blue-100 text-blue-950 border-blue-300',
      tableHeadBg: 'bg-blue-900 text-white',
      sealBorder: 'border-blue-900 text-blue-950',
      sealBg: 'bg-blue-50/90',
      flourishColor: 'text-blue-800',
      divider: 'bg-blue-800',
    },
    burgundy: {
      outerBorder: 'border-rose-900',
      innerBorder: 'border-rose-700/60',
      accentBg: 'bg-rose-50/80',
      accentText: 'text-rose-950',
      badgeBg: 'bg-rose-100 text-rose-950 border-rose-300',
      tableHeadBg: 'bg-rose-900 text-white',
      sealBorder: 'border-rose-900 text-rose-950',
      sealBg: 'bg-rose-50/90',
      flourishColor: 'text-rose-800',
      divider: 'bg-rose-800',
    },
    slate: {
      outerBorder: 'border-stone-800',
      innerBorder: 'border-stone-500/60',
      accentBg: 'bg-stone-50',
      accentText: 'text-stone-900',
      badgeBg: 'bg-stone-200 text-stone-900 border-stone-400',
      tableHeadBg: 'bg-stone-900 text-white',
      sealBorder: 'border-stone-800 text-stone-900',
      sealBg: 'bg-stone-50',
      flourishColor: 'text-stone-700',
      divider: 'bg-stone-800',
    },
  }[theme];

  // Border style definitions
  const borderStyle = doc.borderStyle || 'luxury';
  const getBorderContainerClass = () => {
    switch (borderStyle) {
      case 'luxury':
        return `border-8 border-double ${themeClasses.outerBorder} p-6 sm:p-8 rounded-2xl`;
      case 'royal':
        return `border-4 border-solid ${themeClasses.outerBorder} p-6 sm:p-8 rounded-3xl outline outline-2 outline-offset-4 ${themeClasses.outerBorder}`;
      case 'academic':
        return `border-[6px] border-ridge ${themeClasses.outerBorder} p-6 sm:p-8 rounded-xl`;
      case 'modern':
      default:
        return `border-2 border-solid ${themeClasses.outerBorder} p-6 sm:p-8 rounded-xl shadow-xs`;
    }
  };

  // Generate QR Code
  useEffect(() => {
    async function makeQr() {
      const qrPayload =
        doc.qrCodeText ||
        `OFFICIAL VERIFICATION\nDoc: ${doc.type}\nRef: ${doc.certificateNo}\nName: ${doc.studentName}\nRoll: ${doc.admissionNo}\nClass: ${doc.className}\nDate: ${doc.issueDate}\nInstitute: ${settings.schoolNameEn || settings.madrasaNameEn}`;
      try {
        const url = await generateQrDataUrl(qrPayload);
        setQrDataUrl(url);
      } catch (e) {
        console.error('Error generating QR', e);
      }
    }
    if (doc.showQrCode !== false) {
      makeQr();
    }
  }, [doc, settings]);

  // Derived Institutional Names
  const schoolNameUrdu =
    doc.instituteNameUrdu || settings.schoolNameUr || settings.madrasaNameUr || 'آکسفورڈ پبلک ہائی اسکول و یونیورسٹی';
  const schoolNameEnglish =
    doc.instituteName || settings.schoolNameEn || settings.madrasaNameEn || 'Oxford Public School & University';
  const addressText = doc.instituteAddress || settings.address || 'کوئٹہ، بلوچستان، پاکستان';
  const phoneText = doc.institutePhone || settings.phonePrimary || '081-2839201';
  const activeLogo = doc.logoUrl || settings.logoUrl || './assets/logo.jpg';

  // =========================================================================
  // SUB-RENDERER: GATE PASS (STUDENT EMERGENCY CLASS LEAVE PASS)
  // =========================================================================
  if (doc.type === 'GatePass') {
    return (
      <div
        id="printable-gate-pass"
        dir={dir}
        className={`print-sheet-root w-full max-w-[210mm] mx-auto bg-white text-stone-900 ${
          isCompactView ? 'p-3' : 'p-6'
        } ${getFontClass()}`}
      >
        <div className="space-y-6">
          {/* Slip 1: Student / Parent Copy */}
          <div className="border-2 border-stone-800 rounded-2xl p-5 relative bg-white overflow-hidden shadow-xs">
            {/* Header Badge */}
            <div className="flex items-center justify-between border-b-2 border-stone-800 pb-3 mb-4">
              <div className="flex items-center gap-3">
                {doc.showLogo !== false && (
                  <img
                    src={activeLogo}
                    alt="Logo"
                    className="h-14 w-auto max-w-[90px] max-h-14 object-contain bg-transparent"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                  />
                )}
                <div>
                  <h2 className="text-base sm:text-lg font-black tracking-tight text-stone-900">
                    {isUrdu ? schoolNameUrdu : schoolNameEnglish}
                  </h2>
                  <p className="text-[10px] text-stone-500 font-sans">
                    {addressText} • فون: {phoneText}
                  </p>
                </div>
              </div>
              <div className="text-end">
                <span className="inline-block px-3 py-1 rounded-full bg-rose-100 text-rose-950 font-black text-xs border border-rose-300 uppercase">
                  {isUrdu ? 'طلبہ ہنگامی رخصت نامہ / گیٹ پاس' : 'Student Emergency Gate Pass'}
                </span>
                <p className="text-[10px] font-mono text-stone-500 mt-1">
                  {isUrdu ? 'پاس نمبر:' : 'Pass #:'} <strong>{doc.certificateNo}</strong>
                </p>
                <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-stone-100 text-stone-700">
                  {isUrdu ? 'طالب علم و سرپرست کاپی' : 'Student & Parent Copy'}
                </span>
              </div>
            </div>

            {/* Content Details Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-stone-50 p-3.5 rounded-xl border border-stone-200">
              <div>
                <span className="text-stone-500 block text-[10px]">{isUrdu ? 'طالب علم کا نام:' : 'Student Name:'}</span>
                <strong className="text-stone-900 text-sm">
                  {isUrdu ? (doc.studentNameUrdu || doc.studentName) : doc.studentName}
                </strong>
              </div>
              <div>
                <span className="text-stone-500 block text-[10px]">{isUrdu ? 'ولدیت:' : "Father's Name:"}</span>
                <strong className="text-stone-900 text-sm">
                  {isUrdu ? (doc.fatherNameUrdu || doc.fatherName) : doc.fatherName}
                </strong>
              </div>
              <div>
                <span className="text-stone-500 block text-[10px]">{isUrdu ? 'داخلہ / رول نمبر:' : 'Roll / Adm No:'}</span>
                <strong className="font-mono text-stone-900 text-sm">{doc.admissionNo}</strong>
              </div>
              <div>
                <span className="text-stone-500 block text-[10px]">{isUrdu ? 'کلاس / سیکشن:' : 'Class / Section:'}</span>
                <strong className="text-stone-900 text-sm">{doc.className}</strong>
              </div>
            </div>

            {/* Leave Specifics */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 my-4 text-xs">
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200">
                <span className="text-amber-800 text-[10px] font-bold block">
                  {isUrdu ? 'کلاس چھوڑنے کا وقت:' : 'Class Exit Time:'}
                </span>
                <p className="font-black text-amber-950 text-sm font-mono mt-0.5">
                  {doc.departureTime || '11:15 AM'} • {doc.issueDate}
                </p>
              </div>

              <div className="p-3 bg-rose-50 rounded-xl border border-rose-200">
                <span className="text-rose-800 text-[10px] font-bold block">
                  {isUrdu ? 'رخصت کی وجہ:' : 'Reason for Leave:'}
                </span>
                <p className="font-bold text-rose-950 text-xs mt-0.5">
                  {doc.leaveReasonUrdu || doc.leaveReason || (isUrdu ? 'علالت / طبیعت ناسازگی' : 'Sudden Illness / Health Issue')}
                </p>
              </div>

              <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200">
                <span className="text-emerald-800 text-[10px] font-bold block">
                  {isUrdu ? 'ہمراہ سرپرست / رابطہ:' : 'Escort / Guardian Contact:'}
                </span>
                <p className="font-bold text-emerald-950 text-xs mt-0.5">
                  {doc.authorizedPerson || (isUrdu ? 'والد صاحب / خود بذریعہ کال' : 'Parent / Authorized Escort')}{' '}
                  {doc.guardianPhone ? `(${doc.guardianPhone})` : ''}
                </p>
              </div>
            </div>

            {/* Return status */}
            <div className="text-[11px] p-2 bg-stone-100 rounded-lg text-stone-700 flex items-center justify-between">
              <span>
                {isUrdu ? 'واپسی کی حیثیت:' : 'Return Status:'}{' '}
                <strong>
                  {doc.gateExitStatus || (isUrdu ? 'واپسی متوقع نہیں (گھر روانگی)' : 'Not Expected Back Today (Home Exit)')}
                </strong>
              </span>
              <span className="text-[10px] text-stone-500 font-mono">
                {isUrdu ? 'سیکیورٹی سگنل: منظور شدہ' : 'Security Clearance: Verified'}
              </span>
            </div>

            {/* 3-Way Signatures */}
            <div className="grid grid-cols-3 gap-4 pt-6 mt-4 border-t border-dashed border-stone-300 text-center text-xs">
              <div>
                <div className="w-28 border-b border-stone-700 mx-auto mb-1" />
                <p className="font-bold text-[10px] text-stone-800">
                  {doc.signatory1 || (isUrdu ? 'دستخط کلاس انچارج' : 'Class Teacher')}
                </p>
              </div>
              <div>
                <div className="w-28 border-b border-stone-700 mx-auto mb-1" />
                <p className="font-bold text-[10px] text-stone-800">
                  {doc.signatory2 || (isUrdu ? 'دستخط و مہر پرنسپل' : 'Principal Approval')}
                </p>
              </div>
              <div>
                <div className="w-28 border-b border-stone-700 mx-auto mb-1" />
                <p className="font-bold text-[10px] text-stone-800">
                  {doc.signatory3 || (isUrdu ? 'سیکیورٹی گیٹ کیپر' : 'Gatekeeper Signature')}
                </p>
              </div>
            </div>
          </div>

          {/* Perforation Cut Line */}
          <div className="relative flex items-center justify-center my-2 text-stone-400 font-mono text-[10px]">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-dashed border-stone-400" />
            </div>
            <span className="relative bg-white px-4 text-stone-500 font-bold flex items-center gap-2">
              <span>✂</span>
              <span>
                {isUrdu
                  ? 'یہاں سے کاٹ کر نیچے والا حصہ مین گیٹ سیکیورٹی گارڈ کو جمع کروائیں'
                  : 'Detach and submit bottom section to Main Gate Security'}
              </span>
              <span>✂</span>
            </span>
          </div>

          {/* Slip 2: Gatekeeper Security Copy */}
          <div className="border-2 border-dashed border-stone-700 rounded-2xl p-5 relative bg-stone-50/60 overflow-hidden">
            <div className="flex items-center justify-between border-b border-stone-300 pb-2 mb-3">
              <div>
                <h3 className="text-sm font-black text-stone-900">
                  {isUrdu ? schoolNameUrdu : schoolNameEnglish} —{' '}
                  <span className="text-rose-700">{isUrdu ? 'مین گیٹ سیکیورٹی کاپی' : 'Main Gate Security Slip'}</span>
                </h3>
                <p className="text-[10px] text-stone-500">
                  {isUrdu ? 'تاریخ:' : 'Date:'} {doc.issueDate} • {isUrdu ? 'پاس #:' : 'Pass #:'} {doc.certificateNo}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded bg-stone-900 text-white font-mono font-bold text-[10px]">
                GATE ENTRY RECORD
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div>
                <span className="text-stone-400 block text-[9px]">{isUrdu ? 'طالب علم:' : 'Student:'}</span>
                <strong className="text-stone-800">
                  {isUrdu ? (doc.studentNameUrdu || doc.studentName) : doc.studentName} ({doc.admissionNo})
                </strong>
              </div>
              <div>
                <span className="text-stone-400 block text-[9px]">{isUrdu ? 'کلاس:' : 'Class:'}</span>
                <strong className="text-stone-800">{doc.className}</strong>
              </div>
              <div>
                <span className="text-stone-400 block text-[9px]">{isUrdu ? 'نکلنے کا وقت:' : 'Exit Time:'}</span>
                <strong className="text-stone-800 font-mono">{doc.departureTime || '11:15 AM'}</strong>
              </div>
              <div>
                <span className="text-stone-400 block text-[9px]">{isUrdu ? 'ہمراہ سرپرست:' : 'Escort:'}</span>
                <strong className="text-stone-800">
                  {doc.authorizedPerson || (isUrdu ? 'والد صاحب' : 'Guardian')}
                </strong>
              </div>
            </div>

            <div className="mt-3 pt-3 border-t border-stone-300 flex items-center justify-between text-[10px]">
              <span className="text-stone-500">
                {isUrdu
                  ? 'گیٹ سے نکلنے کی تصدیق بذریعہ سیکیورٹی انچارج'
                  : 'Exit verified by Campus Security Guard on Duty'}
              </span>
              <div className="flex items-center gap-6">
                <div>
                  <div className="w-24 border-b border-stone-600 mb-0.5" />
                  <span className="text-stone-700 font-bold">{isUrdu ? 'گیٹ کیپر دستخط' : 'Guard Sign'}</span>
                </div>
                <div>
                  <div className="w-20 border-b border-stone-600 mb-0.5" />
                  <span className="text-stone-700 font-bold">{isUrdu ? 'اصل وقت خروج' : 'Actual Time'}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SUB-RENDERER: STUDENT ID CARD (FRONT & BACK BADGE)
  // =========================================================================
  if (doc.type === 'StudentID') {
    return (
      <div
        id="printable-student-card"
        dir={dir}
        className={`print-sheet-root w-full max-w-[210mm] mx-auto bg-white text-stone-900 ${
          isCompactView ? 'p-2' : 'p-6'
        } ${getFontClass()}`}
      >
        <div className="flex flex-col sm:flex-row items-center justify-center gap-6 print:flex-row print:gap-8">
          {/* FRONT CARD */}
          <div className="w-[86mm] h-[54mm] rounded-2xl border-2 border-stone-800 p-3 bg-gradient-to-br from-stone-50 via-white to-stone-100 shadow-md relative overflow-hidden flex flex-col justify-between print:shadow-none shrink-0">
            {/* Top Bar with School Name & Logo (No Yellow Frame) */}
            <div className="flex items-center gap-2 border-b border-stone-300 pb-1.5">
              {doc.showLogo !== false && (
                <img
                  src={activeLogo}
                  alt="Logo"
                  className="h-9 w-auto max-w-[60px] max-h-9 object-contain bg-transparent shrink-0"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
              )}
              <div className="flex-1 overflow-hidden">
                <h3 className="font-black text-xs text-stone-900 truncate">
                  {isUrdu ? schoolNameUrdu : schoolNameEnglish}
                </h3>
                <p className="text-[8px] font-sans text-stone-500 truncate">{addressText}</p>
              </div>
              <span className="text-[8px] font-mono px-1.5 py-0.5 rounded bg-amber-600 text-white font-bold">
                STUDENT
              </span>
            </div>

            {/* Middle: Photo & Details */}
            <div className="flex items-center gap-3 my-1">
              <div className="w-14 h-16 rounded-xl border border-stone-400 bg-stone-200 overflow-hidden shrink-0 flex items-center justify-center text-stone-400 font-bold text-xs">
                {doc.photoUrl ? (
                  <img src={doc.photoUrl} alt="Student" className="w-full h-full object-cover" />
                ) : (
                  <span>PHOTO</span>
                )}
              </div>

              <div className="flex-1 text-[10px] space-y-0.5">
                <div>
                  <span className="text-stone-400 text-[8px]">{isUrdu ? 'نام:' : 'Name:'} </span>
                  <strong className="text-stone-900 text-xs">
                    {isUrdu ? (doc.studentNameUrdu || doc.studentName) : doc.studentName}
                  </strong>
                </div>
                <div>
                  <span className="text-stone-400 text-[8px]">{isUrdu ? 'ولدیت:' : 'Father:'} </span>
                  <strong className="text-stone-800">
                    {isUrdu ? (doc.fatherNameUrdu || doc.fatherName) : doc.fatherName}
                  </strong>
                </div>
                <div className="flex items-center gap-2">
                  <div>
                    <span className="text-stone-400 text-[8px]">{isUrdu ? 'کلاس:' : 'Class:'} </span>
                    <strong className="text-stone-800">{doc.className}</strong>
                  </div>
                  <div>
                    <span className="text-stone-400 text-[8px]">{isUrdu ? 'گروپ:' : 'Blood:'} </span>
                    <strong className="text-rose-700 font-bold">{doc.bloodGroup || 'B+'}</strong>
                  </div>
                </div>
                <div>
                  <span className="text-stone-400 text-[8px]">{isUrdu ? 'رول نمبر:' : 'Roll #:'} </span>
                  <strong className="font-mono text-stone-900">{doc.admissionNo}</strong>
                </div>
              </div>
            </div>

            {/* Bottom Bar: QR & Principal Signature */}
            <div className="flex items-center justify-between border-t border-stone-300 pt-1 text-[8px]">
              <div className="font-mono text-stone-500">
                <span>EXP: {doc.validUntil || '2027-12-31'}</span>
              </div>
              <div className="text-center">
                <div className="w-16 border-b border-stone-700 mb-0.5" />
                <span className="text-[7px] font-bold text-stone-700">
                  {doc.signatory1 || (isUrdu ? 'دستخط پرنسپل' : 'Principal Sign')}
                </span>
              </div>
            </div>
          </div>

          {/* BACK CARD */}
          <div className="w-[86mm] h-[54mm] rounded-2xl border-2 border-stone-800 p-3 bg-stone-50 shadow-md relative overflow-hidden flex flex-col justify-between print:shadow-none shrink-0">
            <div className="text-center border-b border-stone-300 pb-1">
              <h4 className="font-black text-[10px] text-stone-800">
                {isUrdu ? 'ضروری ہدایات برائے کارڈ دارندہ' : 'Cardholder Terms & Emergency Contacts'}
              </h4>
            </div>

            <div className="text-[8px] space-y-1 text-stone-600 leading-tight">
              <p>• {isUrdu ? 'یہ کارڈ ادارے کی ملکیت ہے اور ہر وقت ہمراہ رکھنا لازمی ہے۔' : 'This ID card is the property of the institute and must be worn at all times.'}</p>
              <p>• {isUrdu ? 'کارڈ گم ہونے کی صورت میں فوری اسکول آفس سے رجوع کریں۔' : 'In case of loss or theft, report immediately to the campus administrative office.'}</p>
              <p>• {isUrdu ? 'ایمرجنسی رابطہ:' : 'Emergency Contact:'} <strong className="font-mono">{doc.emergencyContact || doc.guardianPhone || phoneText}</strong></p>
              <p>• {isUrdu ? 'پتہ:' : 'Address:'} {doc.instituteAddress || addressText}</p>
            </div>

            <div className="flex items-center justify-between pt-1 border-t border-stone-300 text-[8px]">
              {qrDataUrl && (
                <img src={qrDataUrl} alt="QR" className="w-8 h-8 object-contain" />
              )}
              <div className="text-end">
                <span className="text-[7px] text-stone-400 font-mono block">Secured ID Node</span>
                <strong className="text-[8px] text-emerald-800">OFFICIALLY VERIFIED</strong>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SUB-RENDERER: DMC (DETAILED MARKS CERTIFICATE)
  // =========================================================================
  if (doc.type === 'DMC') {
    const marks = doc.marksData && doc.marksData.length > 0 ? doc.marksData : [
      { subject: 'Holy Quran & Tajweed', subjectUrdu: 'قرآن کریم و تجوید', totalMarks: 100, obtainedMarks: 96, grade: 'A+' },
      { subject: 'Islamic Studies / Fiqh', subjectUrdu: 'اسلامیات و فقہ', totalMarks: 100, obtainedMarks: 91, grade: 'A+' },
      { subject: 'Urdu Literature', subjectUrdu: 'اردو ادب و انشا', totalMarks: 100, obtainedMarks: 88, grade: 'A' },
      { subject: 'English Language', subjectUrdu: 'انگریزی زبان و گرامر', totalMarks: 100, obtainedMarks: 84, grade: 'A' },
      { subject: 'Mathematics', subjectUrdu: 'ریاضی / حساب', totalMarks: 100, obtainedMarks: 94, grade: 'A+' },
      { subject: 'General Science', subjectUrdu: 'جنرل سائنس', totalMarks: 100, obtainedMarks: 89, grade: 'A' },
      { subject: 'Social Studies & Pak Studies', subjectUrdu: 'مطالعہ پاکستان و معاشرتی علوم', totalMarks: 100, obtainedMarks: 85, grade: 'A' },
    ];

    const computedTotal = marks.reduce((acc, m) => acc + (m.totalMarks || 100), 0);
    const computedObtained = marks.reduce((acc, m) => acc + (m.obtainedMarks || 0), 0);
    const computedPct = computedTotal > 0 ? Math.round((computedObtained / computedTotal) * 100) : 89;

    let computedGrade = 'A+';
    if (computedPct >= 85) computedGrade = 'A+';
    else if (computedPct >= 75) computedGrade = 'A';
    else if (computedPct >= 65) computedGrade = 'B';
    else if (computedPct >= 50) computedGrade = 'C';
    else computedGrade = 'F';

    return (
      <div
        id="printable-dmc"
        dir={dir}
        className={`print-sheet-root mx-auto bg-white text-stone-900 ${
          isCompactView ? 'p-3' : 'p-6'
        } ${getOrientationClass()} ${getFontClass()}`}
      >
        <div className={getBorderContainerClass()}>
          {/* Inner Frame */}
          <div className={`border-2 ${themeClasses.innerBorder} p-4 sm:p-6 rounded-xl relative`}>
            {/* Watermark Crest with Custom Opacity (Halka / Tez) */}
            {doc.showWatermark !== false && (
              <div
                style={{ opacity: watermarkOpacity }}
                className="absolute inset-0 flex items-center justify-center pointer-events-none select-none"
              >
                <img
                  src={activeLogo}
                  alt="Watermark"
                  className="w-80 h-80 sm:w-96 sm:h-96 object-contain filter grayscale"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
              </div>
            )}

            {/* Bismillah */}
            <div className="text-center pb-2">
              <span className="text-sm sm:text-base font-bold text-stone-700 tracking-wider">
                بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
              </span>
            </div>

            {/* Institution Header (Clean Logo without yellow circle) */}
            <div className="text-center pb-4 border-b-2 border-stone-300 relative z-10">
              <div className="flex items-center justify-center gap-3 mb-1">
                {doc.showLogo !== false && (
                  <img
                    src={activeLogo}
                    alt="Logo"
                    className="h-16 w-auto max-w-[120px] max-h-16 object-contain bg-transparent"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                  />
                )}
                <div>
                  <h1 className="text-xl sm:text-2xl font-black text-stone-900 tracking-wide">
                    {isUrdu ? schoolNameUrdu : schoolNameEnglish}
                  </h1>
                  <p className="text-xs font-bold text-stone-600 uppercase font-sans">
                    {isUrdu ? schoolNameEnglish : schoolNameUrdu}
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-stone-500 font-sans">
                {addressText} • فون: {phoneText}
              </p>

              {/* Title Badge */}
              <div className="mt-3 inline-block">
                <span className={`px-6 py-1.5 rounded-full text-xs sm:text-sm font-black uppercase tracking-wider border-2 shadow-xs ${themeClasses.badgeBg}`}>
                  {isUrdu ? 'تفصیلی نمبرات سرٹیفکیٹ (DMC / رزلٹ کارڈ)' : 'Detailed Marks Certificate (DMC)'}
                </span>
                <p className="text-[11px] font-bold text-stone-600 mt-1">
                  {doc.examTitle || (isUrdu ? 'سالانہ امتحانات تعلیمی سیشن' : 'Annual Examination Session')}
                </p>
              </div>
            </div>

            {/* Student Biodata Matrix */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 my-4 p-3 bg-stone-50 rounded-xl border border-stone-200 text-xs">
              <div>
                <span className="text-stone-400 block text-[10px]">{isUrdu ? 'طالب علم کا نام:' : 'Student Name:'}</span>
                <strong className="text-stone-900 text-sm">
                  {isUrdu ? (doc.studentNameUrdu || doc.studentName) : doc.studentName}
                </strong>
              </div>
              <div>
                <span className="text-stone-400 block text-[10px]">{isUrdu ? 'ولدیت:' : "Father's Name:"}</span>
                <strong className="text-stone-900 text-sm">
                  {isUrdu ? (doc.fatherNameUrdu || doc.fatherName) : doc.fatherName}
                </strong>
              </div>
              <div>
                <span className="text-stone-400 block text-[10px]">{isUrdu ? 'داخلہ / رول نمبر:' : 'Roll / Reg #:'}</span>
                <strong className="font-mono text-stone-900 text-sm">{doc.admissionNo}</strong>
              </div>
              <div>
                <span className="text-stone-400 block text-[10px]">{isUrdu ? 'کلاس / سیکشن:' : 'Class / Group:'}</span>
                <strong className="text-stone-900 text-sm">{doc.className}</strong>
              </div>
            </div>

            {/* Marks Table */}
            <div className="overflow-x-auto my-4 rounded-xl border border-stone-300">
              <table className="w-full text-xs text-center border-collapse">
                <thead>
                  <tr className={`${themeClasses.tableHeadBg} font-bold text-[11px]`}>
                    <th className="py-2 px-2 text-center w-12">{isUrdu ? 'نمبر' : 'Sr.'}</th>
                    <th className="py-2 px-3 text-start">{isUrdu ? 'مضامین نصاب' : 'Subjects of Curriculum'}</th>
                    <th className="py-2 px-2 w-20">{isUrdu ? 'کل نمبر' : 'Total'}</th>
                    <th className="py-2 px-2 w-24">{isUrdu ? 'حاصل نمبر' : 'Obtained'}</th>
                    <th className="py-2 px-2 w-16">{isUrdu ? 'گریڈ' : 'Grade'}</th>
                    <th className="py-2 px-3 text-start w-32">{isUrdu ? 'کیفیت' : 'Remarks'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200 bg-white">
                  {marks.map((m, idx) => (
                    <tr key={idx} className="hover:bg-stone-50 transition-colors">
                      <td className="py-2 px-2 font-mono text-stone-500">{idx + 1}</td>
                      <td className="py-2 px-3 text-start font-bold text-stone-800">
                        {isUrdu ? (m.subjectUrdu || m.subject) : m.subject}
                      </td>
                      <td className="py-2 px-2 font-mono text-stone-600">{m.totalMarks || 100}</td>
                      <td className="py-2 px-2 font-mono font-black text-stone-900">{m.obtainedMarks}</td>
                      <td className="py-2 px-2 font-bold font-mono">
                        <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-800">
                          {m.grade || (m.obtainedMarks >= 80 ? 'A+' : m.obtainedMarks >= 60 ? 'B' : 'C')}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-start text-[11px] text-stone-600">
                        {m.remarks || (m.obtainedMarks >= 85 ? (isUrdu ? 'شاندار' : 'Excellent') : (isUrdu ? 'کامیاب' : 'Passed'))}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-stone-100 border-t-2 border-stone-300 font-bold text-stone-900">
                    <td colSpan={2} className="py-2.5 px-3 text-start font-black">
                      {isUrdu ? 'مجموعی خلاصہ نمبرات:' : 'Grand Total Marks:'}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-stone-700">{computedTotal}</td>
                    <td className="py-2.5 px-2 font-mono font-black text-emerald-800 text-sm">
                      {computedObtained}
                    </td>
                    <td className="py-2.5 px-2 font-mono font-black text-emerald-800 text-sm">
                      {computedGrade}
                    </td>
                    <td className="py-2.5 px-3 text-start text-xs font-black text-emerald-800">
                      {computedPct}% • {isUrdu ? 'کامیاب' : 'PASSED'}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Performance Indicators */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 my-3 text-xs text-center font-bold">
              <div className="p-2 bg-stone-50 rounded-lg border border-stone-200">
                <span className="text-[10px] text-stone-400 block">{isUrdu ? 'فیصد:' : 'Percentage:'}</span>
                <span className="font-mono text-stone-800">{computedPct}%</span>
              </div>
              <div className="p-2 bg-stone-50 rounded-lg border border-stone-200">
                <span className="text-[10px] text-stone-400 block">{isUrdu ? 'پوزیشن:' : 'Class Rank:'}</span>
                <span className="text-amber-800 font-black">{doc.position || (isUrdu ? 'اول پوزیشن' : '1st Position')}</span>
              </div>
              <div className="p-2 bg-stone-50 rounded-lg border border-stone-200">
                <span className="text-[10px] text-stone-400 block">{isUrdu ? 'اخلاق و کردار:' : 'Moral Conduct:'}</span>
                <span className="text-emerald-700">{doc.conduct || (isUrdu ? 'مثالی و ممتاز' : 'Exemplary')}</span>
              </div>
              <div className="p-2 bg-stone-50 rounded-lg border border-stone-200">
                <span className="text-[10px] text-stone-400 block">{isUrdu ? 'تاریخ اجرا:' : 'Issue Date:'}</span>
                <span className="font-mono text-stone-700">{doc.issueDate}</span>
              </div>
            </div>

            {/* Bottom Signatures & Seal */}
            <div className="pt-6 mt-4 border-t-2 border-stone-200 grid grid-cols-3 items-end text-center text-xs">
              <div>
                <div className="w-32 border-b-2 border-stone-800 mx-auto mb-1" />
                <p className="font-bold text-stone-900">{doc.signatory1 || (isUrdu ? 'کلاس انچارج' : 'Class Incharge')}</p>
                <p className="text-[9px] text-stone-400">Class Faculty</p>
              </div>

              {/* Official Seal */}
              <div>
                {doc.showSeal !== false && (
                  <div className={`w-20 h-20 rounded-full border-2 border-dashed ${themeClasses.sealBorder} ${themeClasses.sealBg} mx-auto flex flex-col items-center justify-center rotate-6 shadow-xs p-1`}>
                    <span className="text-[8px] font-black uppercase text-center leading-tight">
                      {doc.sealText || (isUrdu ? 'ادارہ جاتی مہر' : 'OFFICIAL SEAL')}
                    </span>
                    <span className="text-[7px] text-stone-500 font-mono mt-0.5">VERIFIED</span>
                  </div>
                )}
              </div>

              <div>
                <div className="w-32 border-b-2 border-stone-800 mx-auto mb-1" />
                <p className="font-bold text-stone-900">
                  {doc.signatory2 || (isUrdu ? 'ناظمِ امتحانات / پرنسپل' : 'Principal / Controller')}
                </p>
                <p className="text-[9px] text-stone-400">Head of Institution</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SUB-RENDERER: DIPLOMA / SANAD-E-FARAGHAT (فراغت و دستار فضیلت سند)
  // =========================================================================
  if (doc.type === 'Diploma') {
    return (
      <div
        id="printable-diploma"
        dir={dir}
        className={`print-sheet-root mx-auto bg-white text-stone-900 ${
          isCompactView ? 'p-3' : 'p-6'
        } ${getOrientationClass()} ${getFontClass()}`}
      >
        <div className={getBorderContainerClass()}>
          <div className={`border-2 ${themeClasses.innerBorder} p-6 sm:p-10 rounded-2xl relative text-center space-y-5`}>
            {/* Watermark Crest with Custom Opacity */}
            {doc.showWatermark !== false && (
              <div
                style={{ opacity: watermarkOpacity }}
                className="absolute inset-0 flex items-center justify-center pointer-events-none select-none"
              >
                <img
                  src={activeLogo}
                  alt="Watermark"
                  className="w-96 h-96 object-contain filter grayscale"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
              </div>
            )}

            {/* Bismillah & Quranic Verse */}
            <div className="space-y-1">
              <h4 className="text-lg sm:text-xl font-black text-stone-800">
                بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
              </h4>
              <p className="text-xs text-amber-900 font-bold">
                « يَرْفَعِ اللَّهُ الَّذِينَ آمَنُوا مِنكُمْ وَالَّذِينَ أُوتُوا الْعِلْمَ دَرَجَاتٍ »
              </p>
            </div>

            {/* Institution Heading (Clean Logo without yellow circle) */}
            <div className="space-y-1 border-b pb-3 border-stone-200">
              {doc.showLogo !== false && (
                <div className="flex justify-center mb-1">
                  <img
                    src={activeLogo}
                    alt="Logo"
                    className="h-16 w-auto max-w-[120px] max-h-16 object-contain bg-transparent"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                  />
                </div>
              )}
              <h1 className="font-black text-2xl sm:text-3xl text-stone-900 tracking-wide">
                {isUrdu ? schoolNameUrdu : schoolNameEnglish}
              </h1>
              <p className="text-xs text-stone-500 font-sans">{addressText}</p>
            </div>

            {/* Diploma Title */}
            <div>
              <span className={`px-8 py-2 rounded-full text-base sm:text-lg font-black uppercase tracking-wider border-2 shadow-sm ${themeClasses.badgeBg}`}>
                {isUrdu ? 'سند الفراغ و دستارِ فضیلت' : 'Certificate of Graduation & Islamic Diploma'}
              </span>
              <p className="text-xs text-stone-400 font-mono mt-1">Ref No: {doc.certificateNo}</p>
            </div>

            {/* Main Text Content */}
            <div className="text-sm sm:text-base leading-loose text-stone-800 max-w-2xl mx-auto space-y-4 text-justify">
              {doc.remarksUrdu || doc.remarks ? (
                <p className="text-center">{isUrdu ? (doc.remarksUrdu || doc.remarks) : doc.remarks}</p>
              ) : (
                <>
                  <p>
                    {isUrdu ? (
                      <>
                        الحمد لله رب العالمين والصلاة والسلام على رسوله الكريم، أما بعد: تصدیق کی جاتی ہے کہ محترم / عزیزم{' '}
                        <strong className="text-amber-900 text-lg underline decoration-amber-600 underline-offset-4">
                          {doc.studentNameUrdu || doc.studentName}
                        </strong>{' '}
                        ولد{' '}
                        <strong className="text-stone-900 font-bold">{doc.fatherNameUrdu || doc.fatherName}</strong>، داخلہ نمبر{' '}
                        <strong className="font-mono text-stone-900">{doc.admissionNo}</strong> نے اس ادارے میں شعبہ{' '}
                        <strong className="text-stone-900">{doc.className}</strong> کا تمام تعلیمی و تدریسی نصاب باقاعدگی اور
                        خوش اسلوبی سے مکمل کر کے متعلقہ امتحانات میں شاندار کامیابی حاصل کی ہے۔
                      </>
                    ) : (
                      <>
                        This is to certify that{' '}
                        <strong className="text-amber-900 text-base">{doc.studentName}</strong>, Child of{' '}
                        <strong>{doc.fatherName}</strong>, bearing Roll No.{' '}
                        <strong className="font-mono">{doc.admissionNo}</strong>, has successfully completed the prescribed
                        academic curriculum of <strong>{doc.className}</strong> with distinction and exemplary moral discipline.
                      </>
                    )}
                  </p>
                  <p className="text-center italic text-stone-600 text-xs sm:text-sm">
                    {isUrdu
                      ? 'چونکہ انہوں نے دورانِ تعلیم تقویٰ، حسنِ اخلاق اور علمی محنت کا ثبوت دیا ہے، لہٰذا انہیں یہ سند الفراغ عطا کی جاتی ہے۔'
                      : 'In witness whereof, this formal Diploma and Sanad is conferred upon the graduate with all honors and privileges pertaining thereto.'}
                  </p>
                </>
              )}
            </div>

            {/* Signatures & Seal */}
            <div className="pt-8 border-t-2 border-stone-200 grid grid-cols-3 items-end text-xs">
              <div className="text-center">
                <p className="font-mono text-[10px] text-stone-500">{doc.issueDate}</p>
                <div className="w-28 border-b-2 border-stone-700 mx-auto my-1" />
                <p className="font-bold text-stone-900">{doc.signatory1 || (isUrdu ? 'ناظم تعلیمات' : 'Director Academics')}</p>
              </div>

              {/* Official Seal */}
              <div>
                {doc.showSeal !== false && (
                  <div className={`w-20 h-20 rounded-full border-2 border-dashed ${themeClasses.sealBorder} ${themeClasses.sealBg} mx-auto flex flex-col items-center justify-center rotate-6 shadow-xs p-1`}>
                    <span className="text-[8px] font-black uppercase text-center leading-tight">
                      {doc.sealText || (isUrdu ? 'مہر دستارِ فضیلت' : 'OFFICIAL SEAL')}
                    </span>
                    <span className="text-[7px] text-stone-500 font-mono mt-0.5">ESTD 1998</span>
                  </div>
                )}
              </div>

              <div className="text-center">
                <div className="w-28 border-b-2 border-stone-700 mx-auto mb-1" />
                <p className="font-bold text-stone-900">
                  {doc.signatory2 || (isUrdu ? 'مہتمم / صدر مدرس' : 'Principal / President')}
                </p>
                <p className="text-[9px] text-stone-400">Head of Institution</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SUB-RENDERER: ALL GENERAL CERTIFICATES (SLC, CHARACTER, EXPERIENCE, MERIT, ETC.)
  // =========================================================================
  const getCertificateTitle = () => {
    switch (doc.type) {
      case 'SLC':
        return isUrdu ? 'اخراج و منتقلی سند (اسکول چھوڑنے کا سرٹیفکیٹ)' : 'School Leaving Certificate (SLC)';
      case 'Character':
        return isUrdu ? 'سیرت و کردار اور حسنِ اخلاق کی سند' : 'Character & Moral Conduct Certificate';
      case 'Experience':
        return isUrdu ? 'ملازمت و تدریسی تجربہ کا سرٹیفکیٹ' : 'Teaching & Experience Certificate';
      case 'Merit':
        return isUrdu ? 'شاندار کارکردگی و اعزازی تعریفی سند' : 'Certificate of Academic Merit & Excellence';
      case 'Achievement':
        return isUrdu ? 'ہم نصابی و کھیل کود کارکردگی ایوارڈ' : 'Co-Curricular Achievement Award';
      case 'Completion':
        return isUrdu ? 'سرٹیفکیٹ برائے تکمیل کورس' : 'Certificate of Course Completion';
      case 'ResultCard':
        return isUrdu ? 'امتحانی رزلٹ کارڈ' : 'Examination Result Card';
      case 'Bonafide':
        return isUrdu ? 'عارضی تعلیمی سرٹیفکیٹ / تصدیق نامہ' : 'Provisional & Bonafide Certificate';
      default:
        return isUrdu ? 'سرکاری تعلیمی سرٹیفکیٹ' : 'Official Academic Certificate';
    }
  };

  return (
    <div
      id="printable-general-certificate"
      dir={dir}
      className={`print-sheet-root mx-auto bg-white text-stone-900 ${
        isCompactView ? 'p-3' : 'p-6'
      } ${getOrientationClass()} ${getFontClass()}`}
    >
      <div className={getBorderContainerClass()}>
        <div className={`border-2 ${themeClasses.innerBorder} p-6 sm:p-10 rounded-2xl relative space-y-6 text-center`}>
          {/* Watermark Crest with Custom Opacity */}
          {doc.showWatermark !== false && (
            <div
              style={{ opacity: watermarkOpacity }}
              className="absolute inset-0 flex items-center justify-center pointer-events-none select-none"
            >
              <img
                src={activeLogo}
                alt="Watermark"
                className="w-96 h-96 object-contain filter grayscale"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = 'none';
                }}
              />
            </div>
          )}

          {/* Bismillah */}
          <div className="text-center">
            <span className="text-sm sm:text-base font-bold text-stone-700 tracking-wider">
              بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
            </span>
          </div>

          {/* Institution Header (Clean Logo without yellow circle) */}
          <div className="space-y-1.5 border-b pb-4 border-stone-200">
            <div className="flex items-center justify-center gap-3">
              {doc.showLogo !== false && (
                <img
                  src={activeLogo}
                  alt="Logo"
                  className="h-16 w-auto max-w-[120px] max-h-16 object-contain bg-transparent"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
              )}
              <div>
                <h1 className="font-black text-2xl sm:text-3xl text-stone-900 tracking-wide">
                  {isUrdu ? schoolNameUrdu : schoolNameEnglish}
                </h1>
                <p className="text-xs font-bold text-stone-500 uppercase font-sans">
                  {isUrdu ? schoolNameEnglish : schoolNameUrdu}
                </p>
              </div>
            </div>
            <p className="text-[11px] text-stone-500 font-sans">
              {addressText} • فون: {phoneText}
            </p>
          </div>

          {/* Document Title Badge */}
          <div>
            <span className={`px-6 py-2 rounded-full text-xs sm:text-sm font-black uppercase tracking-wider border-2 shadow-xs ${themeClasses.badgeBg}`}>
              {getCertificateTitle()}
            </span>
            <p className="text-[11px] font-mono text-stone-400 mt-1.5">
              Ref: <strong className="text-stone-700">{doc.certificateNo}</strong>
            </p>
          </div>

          {/* Body Content Paragraphs */}
          <div className="text-xs sm:text-sm leading-relaxed sm:leading-loose text-stone-700 max-w-2xl mx-auto space-y-4 text-justify">
            {doc.remarksUrdu || doc.remarks ? (
              <p>{isUrdu ? (doc.remarksUrdu || doc.remarks) : doc.remarks}</p>
            ) : doc.type === 'SLC' ? (
              isUrdu ? (
                <>
                  <p>
                    تصدیق کی جاتی ہے کہ مسمی / مسماۃ{' '}
                    <strong className="text-amber-950 font-black text-base">{doc.studentNameUrdu || doc.studentName}</strong>{' '}
                    ولد / بنت{' '}
                    <strong className="text-stone-900 font-bold">{doc.fatherNameUrdu || doc.fatherName}</strong>، داخلہ نمبر{' '}
                    <strong className="font-mono text-stone-900">{doc.admissionNo}</strong>، اس ادارے میں جماعت{' '}
                    <strong className="text-stone-900">{doc.className}</strong> کے باقاعدہ طالب علم رہے ہیں۔
                  </p>
                  <p>
                    دورانِ تعلیم ان کا طرزِ عمل، اخلاق و کردار{' '}
                    <strong className="text-emerald-800 underline decoration-emerald-500 underline-offset-4 font-bold">
                      {doc.conduct || 'نہایت شاندار و مثالی'}
                    </strong>{' '}
                    رہا ہے۔ انہوں نے تمام واجبات ادا کر دیے ہیں اور ان کے ذمے ادارے کا کوئی مالی یا نصابی بقایا موجود نہیں۔
                  </p>
                  <p>
                    ان کا اخراج سرپرست کی درخواست / سیشن کی تکمیل پر کیا گیا ہے۔ ہم ان کے روشن مستقبل کے لیے دعا گو ہیں۔
                  </p>
                </>
              ) : (
                <>
                  <p>
                    This is to certify that <strong>{doc.studentName}</strong>, Child of{' '}
                    <strong>{doc.fatherName}</strong>, bearing Admission / Roll No.{' '}
                    <strong className="font-mono">{doc.admissionNo}</strong>, was a bonafide student of this institution in{' '}
                    <strong>{doc.className}</strong>.
                  </p>
                  <p>
                    During the period of enrollment, the student's moral conduct, discipline, and academic diligence has been found to be{' '}
                    <strong className="text-emerald-800 underline decoration-emerald-500 underline-offset-4">
                      {doc.conduct || 'Exemplary'}
                    </strong>
                    . All school dues have been cleared up to date.
                  </p>
                  <p>We wish the student every success in all future educational pursuits and career aspirations.</p>
                </>
              )
            ) : doc.type === 'Experience' ? (
              isUrdu ? (
                <>
                  <p>
                    تصدیق کی جاتی ہے کہ محترم / محترمہ{' '}
                    <strong className="text-amber-950 font-black text-base">{doc.studentNameUrdu || doc.studentName}</strong>{' '}
                    ولد / زوجہ{' '}
                    <strong className="text-stone-900 font-bold">{doc.fatherNameUrdu || doc.fatherName}</strong>، ایمپلائی کوڈ{' '}
                    <strong className="font-mono text-stone-900">{doc.admissionNo}</strong> ہمارے ادارے میں بطور{' '}
                    <strong className="text-stone-900">{doc.designation || 'سینئر مدرس / سبجیکٹ اسپیشلسٹ'}</strong> شعبہ{' '}
                    <strong className="text-stone-900">{doc.department || doc.className}</strong> بتاریخ{' '}
                    <strong className="font-mono">{doc.periodFrom || '2022-01-01'}</strong> تا{' '}
                    <strong className="font-mono">{doc.periodTo || doc.issueDate}</strong> خدمات انجام دیتے رہے ہیں۔
                  </p>
                  <p>
                    دورانِ ملازمت ان کی تدریسی خدمات، قابلیت، محنت اور انتظامی فرائض کی انجام دہی قابلِ صد ستائش رہی۔
                    ان کا رویہ ساتھی اساتذہ اور طلبہ کے ساتھ مشفقانہ اور مثالی رہا ہے۔
                  </p>
                  <p>ہم ان کے شاندار اور تابناک مستقبل کے لیے نیک خواہشات کا اظہار کرتے ہیں۔</p>
                </>
              ) : (
                <>
                  <p>
                    This is to officially certify that <strong>{doc.studentName}</strong>, S/O / D/O{' '}
                    <strong>{doc.fatherName}</strong>, bearing Staff ID{' '}
                    <strong className="font-mono">{doc.admissionNo}</strong>, served as{' '}
                    <strong>{doc.designation || 'Senior Faculty Member'}</strong> in the department of{' '}
                    <strong>{doc.department || doc.className}</strong> from{' '}
                    <strong className="font-mono">{doc.periodFrom || '2022-01-01'}</strong> to{' '}
                    <strong className="font-mono">{doc.periodTo || doc.issueDate}</strong>.
                  </p>
                  <p>
                    Throughout their tenure, their performance was marked by dedication, academic proficiency, and exemplary
                    professional integrity. They leave on amicable terms for personal pursuits.
                  </p>
                  <p>We sincerely appreciate their services and wish them the best in all future endeavors.</p>
                </>
              )
            ) : (
              isUrdu ? (
                <>
                  <p>
                    تصدیق کی جاتی ہے کہ محترم / عزیزم{' '}
                    <strong className="text-amber-950 font-black text-base">{doc.studentNameUrdu || doc.studentName}</strong>{' '}
                    ولد{' '}
                    <strong className="text-stone-900 font-bold">{doc.fatherNameUrdu || doc.fatherName}</strong>، داخلہ نمبر{' '}
                    <strong className="font-mono text-stone-900">{doc.admissionNo}</strong>، کلاس{' '}
                    <strong className="text-stone-900">{doc.className}</strong> ہمارے ادارے کے باقاعدہ و رجسٹرڈ طالب علم ہیں۔
                  </p>
                  <p>
                    ان کا کردار، حسنِ اخلاق اور نظم و ضبط دورانِ تعلیم{' '}
                    <strong className="text-emerald-800 underline decoration-emerald-500 underline-offset-4 font-bold">
                      {doc.conduct || 'انتہائی ممتاز و قابلِ تقلید'}
                    </strong>{' '}
                    رہا ہے۔
                  </p>
                  <p>یہ سند ان کی تعلیمی و اخلاقی کامیابیوں کے اعتراف میں جاری کی جاتی ہے۔</p>
                </>
              ) : (
                <>
                  <p>
                    This is to certify that <strong>{doc.studentName}</strong>, Child of{' '}
                    <strong>{doc.fatherName}</strong>, Roll No.{' '}
                    <strong className="font-mono">{doc.admissionNo}</strong>, Class{' '}
                    <strong>{doc.className}</strong>, has been a bonafide student of this institution.
                  </p>
                  <p>
                    During their academic journey, the student's moral conduct, discipline, and integrity has been adjudged to be{' '}
                    <strong className="text-emerald-800 underline decoration-emerald-500 underline-offset-4">
                      {doc.conduct || 'Exemplary'}
                    </strong>
                    .
                  </p>
                  <p>This certificate is issued with best wishes for their upcoming academic endeavors.</p>
                </>
              )
            )}
          </div>

          {/* Signatures & Seal */}
          <div className="pt-8 border-t-2 border-stone-200 grid grid-cols-3 items-end text-xs">
            <div className="text-center">
              <p className="font-mono text-[10px] text-stone-500">Date: {doc.issueDate}</p>
              <div className="w-28 border-b-2 border-stone-700 mx-auto my-1" />
              <p className="font-bold text-stone-900">{doc.signatory1 || (isUrdu ? 'کلاس انچارج' : 'Class Teacher')}</p>
            </div>

            {/* Official Seal */}
            <div>
              {doc.showSeal !== false && (
                <div className={`w-20 h-20 rounded-full border-2 border-dashed ${themeClasses.sealBorder} ${themeClasses.sealBg} mx-auto flex flex-col items-center justify-center rotate-6 shadow-xs p-1`}>
                  <span className="text-[8px] font-black uppercase text-center leading-tight">
                    {doc.sealText || (isUrdu ? 'ادارہ جاتی مہر' : 'OFFICIAL SEAL')}
                  </span>
                  <span className="text-[7px] text-stone-500 font-mono mt-0.5">VERIFIED</span>
                </div>
              )}
            </div>

            <div className="text-center">
              <div className="w-28 border-b-2 border-stone-700 mx-auto mb-1" />
              <p className="font-bold text-stone-900">
                {doc.signatory2 || (isUrdu ? 'پرنسپل / مہتمم ادارہ' : 'Principal / Headmaster')}
              </p>
              <p className="text-[9px] text-stone-400">Head of Institution</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
