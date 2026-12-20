import { getLocalTodayIso } from '../../utils/formatters';
import React, { useEffect, useState } from 'react';
import { X, Printer, Award, ShieldCheck, QrCode } from 'lucide-react';
import { Student, Result, Exam, MadrasaSettings } from '../../types';
import QRCode from 'qrcode';
import { useLanguage } from '../../context/LanguageContext';
import { recomputeResult, gradeForPercentage, percentageFor, examTotalMax, validRank, isPassing } from '../../services/examEngine';

interface DmcCertificateModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: Student;
  results: Result[];
  exam?: Exam;
  settings: MadrasaSettings;
  className?: string;
  attendanceRate?: number;
  classRank?: number;
  totalStudentsInClass?: number;
}

export const DmcCertificateModal: React.FC<DmcCertificateModalProps> = ({
  isOpen,
  onClose,
  student,
  results,
  exam,
  settings,
  className = '',
  attendanceRate = 0,
  classRank,
  totalStudentsInClass,
}: DmcCertificateModalProps) => {
  const { language, t, dir } = useLanguage();
  const isEn = language === 'en';
  const [qrUrl, setQrUrl] = useState<string>('');

  const theme = settings.dmcTheme || 'gold_luxury';

  // Sweep B: rows are scoped to this exam (when one is given) and
  // this student, and every figure is recomputed from components
  // clamped to the exam maxes — no invented 30/70/100 fallbacks and
  // never above 100%. Grades use the one 85/75/65/50 scale.
  const scopedResults = React.useMemo(
    () =>
      (results || []).filter(
        (r) => r && r.studentId === student.id && (!exam || r.examId === exam.id)
      ),
    [results, exam, student.id]
  );

  const expandedRows = React.useMemo(() => {
    const out: { subject: string; writtenMax: number; oralMax: number; totalMax: number; obtained: number; grade: string; remarks: string }[] = [];
    scopedResults.forEach((res, idx) => {
      const rec = recomputeResult(res, exam);
      if (rec.subjectMarks && rec.subjectMarks.length > 0) {
        rec.subjectMarks.forEach((sm) => {
          const pct = percentageFor(sm.obtained, sm.maxMarks);
          out.push({
            subject: sm.subject,
            writtenMax: sm.maxMarks,
            oralMax: 0,
            totalMax: sm.maxMarks,
            obtained: sm.obtained,
            grade: gradeForPercentage(pct),
            remarks: isPassing(pct) ? (isEn ? 'Passed' : 'کامیاب') : (isEn ? 'Needs Work' : 'محنت کی ضرورت'),
          });
        });
      } else if (exam && exam.examMode !== 'subject_based') {
        // Oral/written: obtained is oral + written, each clamped to
        // its own max; maxes come from the exam only.
        out.push({
          subject: exam.name || `Assessment ${idx + 1}`,
          writtenMax: exam.writtenMax ?? 0,
          oralMax: exam.oralMax ?? 0,
          totalMax: rec.totalMax,
          obtained: rec.totalMarks,
          grade: rec.grade,
          remarks: res.remarks || '—',
        });
      } else {
        const totalMax = examTotalMax(exam);
        out.push({
          subject: exam?.name || `Assessment ${idx + 1}`,
          writtenMax: totalMax,
          oralMax: 0,
          totalMax,
          obtained: rec.totalMarks,
          grade: rec.grade,
          remarks: res.remarks || '—',
        });
      }
    });
    return out;
  }, [scopedResults, exam, isEn]);

  // Sweep B: rank comes from the caller-computed class rank only
  // (never a stale stored position) and must fit the class size.
  const effectiveRank = validRank(classRank, totalStudentsInClass);

  // Calculate totals
  const totalMaxMarks = expandedRows.length > 0
    ? expandedRows.reduce((sum, r) => sum + (r.totalMax || 0), 0)
    : 0;
  const totalObtained = expandedRows.reduce((sum, r) => sum + (r.obtained || 0), 0);
  const percentage = percentageFor(totalObtained, totalMaxMarks);

  const overallGrade = gradeForPercentage(percentage);
  const overallRemarks =
    overallGrade === 'A+'
      ? isEn ? 'Outstanding Academic Performance' : 'شاندار تعلیمی کارکردگی • ممتاز'
      : overallGrade === 'A'
        ? isEn ? 'Excellent Performance' : 'بہترین کارکردگی • جید جداً'
        : overallGrade === 'B'
          ? isEn ? 'Very Good Performance' : 'اچھی کارکردگی • جید'
          : overallGrade === 'C'
            ? isEn ? 'Satisfactory' : 'اطمینان بخش • مقبول'
            : isEn ? 'Needs Significant Improvement' : 'محنت کی ضرورت ہے';

  const isPassed = isPassing(percentage);

  const showQr = settings.dmcShowQrCode !== false;
  useEffect(() => {
    let cancelled = false;
    async function makeQr() {
      // D11: QR encodes the student/result identifier plus a tenant-scoped
      // verification URL (bare domains can open a different school).
      const tenant = typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('tenant') || ''
        : '';
      const portal = typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}${tenant ? `?tenant=${encodeURIComponent(tenant)}` : ''}`
        : '';
      const verifyData = [
        'DMC-VERIFY',
        `School: ${settings.schoolNameEn || settings.madrasaNameEn || ''}`,
        `Student: ${student.fullName}`,
        `Roll: ${student.admissionNo}`,
        `Exam: ${exam?.name || ''}`,
        `Total: ${totalObtained}/${totalMaxMarks} (${percentage}%)`,
        `Grade: ${overallGrade} ${isPassed ? 'PASSED' : 'FAILED'}`,
        `Date: ${getLocalTodayIso()}`,
        portal ? `Verify: ${portal}` : '',
      ].filter(Boolean).join('\n');
      try {
        const url = await QRCode.toDataURL(verifyData, { width: 220, margin: 1.5, errorCorrectionLevel: 'M' });
        if (!cancelled) setQrUrl(url);
      } catch {
        // Fall back to a minimal identifier payload if the full text is rejected.
        try {
          const url = await QRCode.toDataURL(`DMC-VERIFY|${student.admissionNo}|${totalObtained}/${totalMaxMarks}|${overallGrade}`, { width: 220, margin: 1.5 });
          if (!cancelled) setQrUrl(url);
        } catch {
          if (!cancelled) setQrUrl('');
        }
      }
    }
    if (showQr) {
      makeQr();
    } else {
      setQrUrl('');
    }
    return () => { cancelled = true; };
  }, [showQr, student, exam, totalObtained, totalMaxMarks, percentage, overallGrade, isPassed, settings.schoolNameEn, settings.madrasaNameEn]);

  if (!isOpen) return null;

  const handlePrint = () => {
    window.print();
  };

  // Theme styling definitions
  const themeStyles = {
    gold_luxury: {
      outerBorder: 'border-amber-600/80',
      innerBorder: 'border-amber-500/50',
      cornerFlourish: 'text-amber-600',
      headerBadge: 'bg-amber-100 text-amber-900 border-amber-300',
      headerTitle: 'text-amber-950',
      tableHeader: 'bg-amber-700 text-white',
      accentBg: 'bg-amber-50/70 border-amber-200',
      accentText: 'text-amber-900',
    },
    academic_navy: {
      outerBorder: 'border-blue-900',
      innerBorder: 'border-blue-700/60',
      cornerFlourish: 'text-blue-900',
      headerBadge: 'bg-blue-100 text-blue-950 border-blue-300',
      headerTitle: 'text-blue-950',
      tableHeader: 'bg-blue-900 text-white',
      accentBg: 'bg-blue-50/70 border-blue-200',
      accentText: 'text-blue-950',
    },
    classic_emerald: {
      outerBorder: 'border-emerald-800',
      innerBorder: 'border-emerald-600/60',
      cornerFlourish: 'text-emerald-700',
      headerBadge: 'bg-emerald-100 text-emerald-950 border-emerald-300',
      headerTitle: 'text-emerald-950',
      tableHeader: 'bg-emerald-800 text-white',
      accentBg: 'bg-emerald-50/70 border-emerald-200',
      accentText: 'text-emerald-950',
    },
    modern_minimal: {
      outerBorder: 'border-stone-800',
      innerBorder: 'border-stone-400',
      cornerFlourish: 'text-stone-700',
      headerBadge: 'bg-stone-100 text-stone-900 border-stone-300',
      headerTitle: 'text-stone-900',
      tableHeader: 'bg-[#1c1917] text-white',
      accentBg: 'bg-stone-50 border-stone-200',
      accentText: 'text-stone-900',
    },
  }[theme];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-sm fade-in">
      <div className="modal-enter bg-white rounded-3xl shadow-2xl w-full max-w-4xl max-h-[92dvh] flex flex-col overflow-hidden border border-stone-200 animate-in fade-in zoom-in-95 duration-150">
        {/* Modal Toolbar (hidden on print) */}
        <div className="no-print shrink-0 flex items-center justify-between px-6 py-4 border-b border-stone-200 bg-stone-50">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-amber-600" />
            <h3 className="font-bold text-stone-900 text-sm sm:text-base">
              {isEn ? 'Official Detailed Marks Certificate (DMC)' : 'تفصیلی تعلیمی رزلٹ کارڈ (DMC)'}
            </h3>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 uppercase font-mono">
              {theme.replace('_', ' ')}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              {isEn ? 'Print DMC (A4)' : 'پرنٹ ڈی ایم سی'}
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-stone-500 hover:bg-stone-200 transition-colors cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Printable Canvas Container */}
        <div className="flex-1 overflow-y-auto min-h-0 p-4 sm:p-8 bg-stone-100 flex justify-center">
          <div
            id="dmc-printable-card"
            dir={dir}
            className={`w-full max-w-[210mm] bg-white text-stone-900 p-6 sm:p-8 rounded-2xl shadow-xl border-4 ${themeStyles.outerBorder} relative overflow-hidden print:border-4 print:shadow-none print:m-0`}
          >
            {/* Inner Guilloche Double Border */}
            <div className={`border-2 ${themeStyles.innerBorder} p-5 sm:p-6 rounded-xl relative`}>
              {/* Corner Watermarks */}
              <div className="absolute top-2 start-2 font-serif text-lg leading-none opacity-40 select-none">❖</div>
              <div className="absolute top-2 end-2 font-serif text-lg leading-none opacity-40 select-none">❖</div>
              <div className="absolute bottom-2 start-2 font-serif text-lg leading-none opacity-40 select-none">❖</div>
              <div className="absolute bottom-2 end-2 font-serif text-lg leading-none opacity-40 select-none">❖</div>

              {/* Watermark Crest in Center Background */}
              <div className="absolute inset-0 flex items-center justify-center opacity-[0.03] pointer-events-none select-none">
                <img
                  src={settings.logoUrl || './assets/logo.jpg'}
                  alt="Watermark"
                  className="w-96 h-96 object-contain filter grayscale"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
              </div>

              {/* Header: School Branding */}
              <div className="text-center pb-4 border-b-2 border-stone-300 relative z-10">
                <div className="flex items-center justify-center gap-3 mb-2">
                  <img
                    src={settings.logoUrl || './assets/logo.jpg'}
                    alt="School Logo"
                    className="h-16 w-16 object-cover rounded-full border-2 border-amber-600 shadow-sm"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                  />
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black tracking-wide text-stone-900 font-serif">
                      {isEn ? (settings.schoolNameEn || settings.madrasaNameEn || 'Educational Institute') : (settings.schoolNameUr || settings.madrasaNameUr || 'تعلیمی ادارہ')}
                    </h1>
                    <p className="text-xs font-bold text-stone-600 tracking-wider uppercase font-sans">
                      {isEn ? (settings.schoolNameUr || settings.madrasaNameUr) : (settings.schoolNameEn || settings.madrasaNameEn)}
                    </p>
                  </div>
                </div>

                <p className="text-[11px] text-stone-500 font-sans">
                  {settings.address || '—'} {settings.phonePrimary ? `• Tel: ${settings.phonePrimary}` : ''}
                </p>
                {settings.dmcHeaderNote && (
                  <p className="text-[10px] text-stone-500 italic mt-0.5 font-sans">
                    {settings.dmcHeaderNote}
                  </p>
                )}

                {/* DMC Certificate Title Capsule */}
                <div className="mt-3 inline-block">
                  <span className={`px-6 py-1.5 rounded-full text-xs sm:text-sm font-black uppercase tracking-wider border-2 shadow-xs ${themeStyles.headerBadge}`}>
                    {isEn ? 'Detailed Marks Certificate' : 'تفصیلی تعلیمی رزلٹ کارڈ (DMC)'}
                  </span>
                  <div className="text-[11px] font-bold text-stone-700 mt-1">
                    {exam ? (isEn ? exam.name : (exam.nameUrdu || exam.name)) : 'Annual Examination 2026/2027'} • Session {settings.academicYear || '2026/2027'}
                  </div>
                </div>
              </div>

              {/* Student Identification Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 py-3 border-b border-stone-200 text-xs my-2 font-sans relative z-10 bg-stone-50/80 p-3 rounded-xl border">
                <div>
                  <span className="text-stone-500 text-[10px] block">{isEn ? 'Student Name' : 'طالب علم کا نام'}:</span>
                  <strong className="text-stone-900 text-sm font-bold">{isEn ? student.fullName : (student.fullNameUrdu || student.fullName)}</strong>
                </div>
                <div>
                  <span className="text-stone-500 text-[10px] block">{isEn ? "Father's Name" : 'ولدیت'}:</span>
                  <strong className="text-stone-900 text-sm font-bold">{isEn ? student.fatherName : (student.fatherNameUrdu || student.fatherName)}</strong>
                </div>
                <div>
                  <span className="text-stone-500 text-[10px] block">{isEn ? 'Roll / Admission No' : 'رول / داخلہ نمبر'}:</span>
                  <strong className="text-stone-900 text-sm font-mono font-bold">{student.admissionNo}</strong>
                </div>
                <div>
                  <span className="text-stone-500 text-[10px] block">{isEn ? 'Class & Section' : 'کلاس و سیکشن'}:</span>
                  <strong className="text-stone-900 text-sm font-bold">{className}</strong>
                </div>
              </div>

              {/* Subject Wise Marks Table */}
              <div className="my-4 overflow-x-auto relative z-10">
                <table className="w-full min-w-[480px] print:min-w-0 text-xs text-start border-collapse border border-stone-300">
                  <thead>
                    <tr className={`${themeStyles.tableHeader} text-[11px] font-bold`}>
                      <th className="py-2.5 px-3 text-start border border-stone-300">#</th>
                      <th className="py-2.5 px-3 text-start border border-stone-300">{isEn ? 'Subject' : 'مضمون'}</th>
                      <th className="py-2.5 px-2 text-center border border-stone-300">{isEn ? 'Theory Max' : 'تحریری'}</th>
                      <th className="py-2.5 px-2 text-center border border-stone-300">{isEn ? 'Oral Max' : 'زبانی / پریکٹیکل'}</th>
                      <th className="py-2.5 px-2 text-center border border-stone-300">{isEn ? 'Total Max' : 'کل نمبر'}</th>
                      <th className="py-2.5 px-2 text-center border border-stone-300">{isEn ? 'Obtained' : 'حاصل کردہ'}</th>
                      <th className="py-2.5 px-2 text-center border border-stone-300">{isEn ? 'Grade' : 'گریڈ'}</th>
                      {settings.dmcShowRemarks !== false && (
                        <th className="py-2.5 px-3 text-start border border-stone-300">{isEn ? 'Remarks' : 'کیفیت'}</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200">
                    {expandedRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-4 text-center text-stone-400 italic">
                          {isEn ? 'No subject marks recorded yet for this exam.' : 'اس امتحان کے نمبرات ابھی درج نہیں کیے گئے۔'}
                        </td>
                      </tr>
                    ) : (
                      expandedRows.map((row, idx) => (
                        <tr key={idx} className="hover:bg-stone-50">
                          <td className="py-2 px-3 font-mono border border-stone-200">{idx + 1}</td>
                          <td className="py-2 px-3 font-bold text-stone-900 border border-stone-200">
                            {row.subject}
                          </td>
                          <td className="py-2 px-2 text-center font-mono border border-stone-200">{row.writtenMax}</td>
                          <td className="py-2 px-2 text-center font-mono border border-stone-200">{row.oralMax}</td>
                          <td className="py-2 px-2 text-center font-mono font-bold border border-stone-200">{row.totalMax}</td>
                          <td className={`py-2 px-2 text-center font-mono font-black text-sm border border-stone-200 ${row.grade === 'F' ? 'text-rose-700' : 'text-emerald-800'}`}>
                            {row.obtained}
                          </td>
                          <td className="py-2 px-2 text-center font-bold border border-stone-200">
                            <span className={`px-2 py-0.5 rounded font-bold ${
                              row.grade === 'F'
                                ? 'bg-rose-100 text-rose-700 border border-rose-300'
                                : row.grade === 'C'
                                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                : row.grade === 'B'
                                ? 'bg-sky-100 text-sky-800 border border-sky-300'
                                : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            }`}>
                              {row.grade}
                            </span>
                          </td>
                          {settings.dmcShowRemarks !== false && (
                            <td className="py-2 px-3 text-[11px] text-stone-600 border border-stone-200">
                              {row.remarks}
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                    {/* Cumulative Total Row */}
                    <tr className="bg-stone-100 font-bold border-t-2 border-stone-400 text-stone-900">
                      <td colSpan={4} className="py-2.5 px-3 text-end font-black uppercase tracking-wider">
                        {isEn ? 'Grand Total / Overall Result:' : 'میزان کل نمبرات:'}
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono font-black">{totalMaxMarks}</td>
                      <td className="py-2.5 px-2 text-center font-mono font-black text-emerald-900 text-base">
                        {totalObtained}
                      </td>
                      <td className={`py-2.5 px-2 text-center font-mono font-black ${overallGrade === 'F' ? 'text-rose-700' : 'text-amber-800'}`}>
                        {overallGrade}
                      </td>
                      {settings.dmcShowRemarks !== false && (
                        <td className="py-2.5 px-3 font-semibold text-emerald-800">
                          {overallRemarks}
                        </td>
                      )}
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Performance Highlights Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 py-3 bg-stone-50 rounded-xl border border-stone-200 text-center text-xs relative z-10 font-sans">
                <div>
                  <span className="text-[10px] text-stone-500 block uppercase font-bold">{isEn ? 'Percentage' : 'مجموعی فیصد'}</span>
                  <span className="text-base font-mono font-black text-stone-900">{percentage}%</span>
                </div>
                <div>
                  <span className="text-[10px] text-stone-500 block uppercase font-bold">{isEn ? 'Final Grade' : 'فائنل گریڈ'}</span>
                  <span className={`text-base font-black ${overallGrade === 'F' ? 'text-rose-700' : 'text-emerald-700'}`}>{overallGrade}</span>
                </div>
                {settings.dmcShowPosition !== false && (
                  <div>
                    <span className="text-[10px] text-stone-500 block uppercase font-bold">{isEn ? 'Class Position' : 'کلاس پوزیشن'}</span>
                    <span className="text-base font-black text-amber-700">
                      {effectiveRank
                        ? `${effectiveRank === 1 ? '1st' : effectiveRank === 2 ? '2nd' : effectiveRank === 3 ? '3rd' : `${effectiveRank}th`}${totalStudentsInClass ? ` / ${totalStudentsInClass}` : ''}`
                        : '—'}
                    </span>
                  </div>
                )}
                <div>
                  <span className="text-[10px] text-stone-500 block uppercase font-bold">{isEn ? 'Status' : 'حتمی نتیجہ'}</span>
                  <span className={`text-xs font-black uppercase px-2 py-0.5 rounded-full inline-block mt-0.5 ${
                    isPassed ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'
                  }`}>
                    {isPassed ? (isEn ? 'PASSED / PROMOTED' : 'کامیاب و ترقی یافتہ') : (isEn ? 'FAILED' : 'ناکام')}
                  </span>
                </div>
              </div>

              {/* Optional Attendance Summary Bar */}
              {settings.dmcShowAttendance !== false && (
                <div className="mt-2.5 px-3 py-1.5 bg-cyan-50/70 border border-cyan-200 rounded-lg flex items-center justify-between text-[11px] font-sans text-cyan-950 relative z-10">
                  <span className="font-semibold">
                    {isEn ? 'Annual Attendance Record:' : 'سالانہ حاضری کیفیت:'} <strong>{attendanceRate}%</strong> ({isEn ? 'Present' : 'حاضر'})
                  </span>
                  <span className="text-cyan-800 text-[10px]">
                    {isEn ? 'Regular Student Award Eligible' : 'باقاعدہ اور پابند طالب علم'}
                  </span>
                </div>
              )}

              {/* Optional Grading Scale Legend */}
              {settings.dmcShowGradingScale !== false && (
                <div className="mt-3 p-2 bg-stone-50/60 rounded-lg border border-stone-200 text-[9px] text-stone-600 font-sans relative z-10">
                  <span className="font-bold text-stone-800 block mb-0.5 uppercase tracking-wide">
                    {isEn ? 'Standard Grading Scale:' : 'معیار امتحانی گریڈنگ:'}
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-5 print:grid-cols-5 gap-1 text-center font-mono">
                    <span className="p-0.5 bg-white rounded border border-stone-200">85%+ = A+ (Outstanding)</span>
                    <span className="p-0.5 bg-white rounded border border-stone-200">75-84% = A (Excellent)</span>
                    <span className="p-0.5 bg-white rounded border border-stone-200">65-74% = B (Very Good)</span>
                    <span className="p-0.5 bg-white rounded border border-stone-200">50-64% = C (Pass)</span>
                    <span className="p-0.5 bg-white rounded border border-stone-200">&lt;50% = F (Fail)</span>
                  </div>
                </div>
              )}

              {/* Footer: Signatures & QR Code */}
              <div className="mt-6 pt-4 border-t border-stone-300 grid grid-cols-1 sm:grid-cols-4 gap-4 items-end relative z-10 text-xs font-sans">
                {/* QR Code Verification */}
                {showQr && (
                  <div className="flex flex-col items-center sm:items-start">
                    {qrUrl ? (
                      <img src={qrUrl} alt="DMC Verification QR" className="h-16 w-16 border p-0.5 bg-white rounded shadow-2xs" />
                    ) : (
                      <QrCode className="h-14 w-14 text-stone-400" />
                    )}
                    <span className="text-[8px] text-stone-400 mt-1 font-mono">{isEn ? 'Scan to Verify' : 'آن لائن تصدیقی کیو آر'}</span>
                  </div>
                )}

                {/* Signatures */}
                {settings.dmcShowSignatures !== false && (
                  <>
                    <div className="text-center">
                      <div className="w-28 border-b-2 border-stone-400 mx-auto mb-1.5"></div>
                      <span className="text-[10px] font-bold text-stone-600 block">{isEn ? 'Class Teacher' : 'دستخط کلاس انچارج'}</span>
                    </div>

                    <div className="text-center">
                      {((settings as any).dmcExamInChargeSignatureName || (settings as any).examInchargeName || (settings as any).controllerOfExamsName) && (
                        <div className="font-serif italic text-stone-700 text-[11px] mb-0.5">
                          {(settings as any).dmcExamInChargeSignatureName || (settings as any).examInchargeName || (settings as any).controllerOfExamsName}
                        </div>
                      )}
                      <div className="w-28 border-b-2 border-stone-400 mx-auto mb-1.5"></div>
                      <span className="text-[10px] font-bold text-stone-600 block">{isEn ? 'Controller of Exams' : 'ناظم امتحانات'}</span>
                    </div>

                    <div className="text-center">
                      {((settings as any).dmcPrincipalSignatureName || settings.principalNameEn || settings.principalNameUr) && (
                        <div className="font-serif italic text-stone-700 text-[11px] mb-0.5">
                          {(settings as any).dmcPrincipalSignatureName || (isEn ? (settings.principalNameEn || settings.principalNameUr) : (settings.principalNameUr || settings.principalNameEn))}
                        </div>
                      )}
                      <div className="w-28 border-b-2 border-stone-900 mx-auto mb-1.5"></div>
                      <span className="text-[10px] font-black text-stone-900 block">{isEn ? 'Principal / Headmaster' : 'دستخط و مہر پرنسپل'}</span>
                      <span className="text-[8px] text-stone-400 block mt-0.5 font-mono">{isEn ? 'Official Seal' : 'مہر ادارہ'}</span>
                    </div>
                  </>
                )}
              </div>

              {/* Bottom Note */}
              <div className="mt-4 text-center text-[9px] text-stone-400 pt-2 border-t border-dashed border-stone-200 font-sans">
                {settings.dmcFooterNote || `Knowledge is Light • ${settings.schoolNameEn || settings.madrasaNameEn || ''}`} • {isEn ? 'Computer Generated Official Transcript' : 'یہ باضابطہ کمپیوٹرائزڈ سند ہے'}
              </div>
            </div>
          </div>
        </div>

        {/* D8: sticky footer — Print/Close always visible */}
        <div className="no-print shrink-0 flex flex-wrap items-center justify-end gap-2 px-6 py-3 border-t border-stone-200 bg-stone-50">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-stone-300 text-stone-700 font-semibold text-xs hover:bg-stone-100 transition-colors cursor-pointer"
          >
            {isEn ? 'Close' : 'بند کریں'}
          </button>
          <button
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            {isEn ? 'Print DMC (A4)' : 'پرنٹ ڈی ایم سی'}
          </button>
        </div>
      </div>
    </div>
  );
};
