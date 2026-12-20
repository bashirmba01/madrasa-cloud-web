import React from 'react';
import { X, Printer } from 'lucide-react';
import { MadrasaSettings } from '../../types';
import { formatCurrency, getLocalTodayIso } from '../../utils/formatters';
import { buildReceiptLines } from '../../services/feeEngine';
import { recomputeResult, gradeLabel } from '../../services/examEngine';
import { netForSalary } from '../../services/salaryEngine';
import { toAssetUrl } from '../../utils/assets';
import { useLanguage } from '../../context/LanguageContext';
import { SlipHeader } from './SlipHeader';

export type PrintDocumentType = 'admission' | 'fee' | 'salary' | 'result';

interface PrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: PrintDocumentType;
  data: any;
  settings: MadrasaSettings;
}

export const PrintModal: React.FC<PrintModalProps> = ({
  isOpen,
  onClose,
  type,
  data,
  settings,
}) => {
  const { language, t, dir } = useLanguage();

  if (!isOpen || !data) return null;

  const handlePrint = () => {
    window.print();
  };

  const getDocTitle = () => {
    switch (type) {
      case 'admission':
        return t('AdmissionCardTitle');
      case 'fee':
        return t('FeeVoucherTitle');
      case 'salary':
        return t('SalarySlipTitle');
      case 'result':
        return t('ResultCardTitle');
      default:
        return t('FeeVoucherTitle');
    }
  };

  const isEnglish = language === 'en';
  // D10: ID/admission card orientation from settings drives the print layout.
  const cardHorizontal = type === 'admission' && settings.studentCardOrientation === 'horizontal';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm fade-in">
      <div className="modal-enter bg-white dark:bg-stone-900 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden border border-stone-200 dark:border-stone-800 animate-in fade-in zoom-in-95 duration-150">
        {/* Modal Header */}
        <div className="no-print shrink-0 flex items-center justify-between px-6 py-4 border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
          <div className="flex items-center gap-2">
            <Printer className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            <h3 className="font-bold text-stone-900 dark:text-stone-100">
              {getDocTitle()}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-sm transition-colors shadow-xs cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              {t('Print')}
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-stone-500 hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Printable Paper Content (A5 Format with dynamic language & direction) */}
        <div className="flex-1 overflow-y-auto min-h-0 p-6 bg-stone-100 dark:bg-stone-950/70 flex justify-center">
          <div
            dir={dir}
            className={`${cardHorizontal ? 'print-page-a4-landscape w-full max-w-[210mm]' : 'print-page-a5 w-full max-w-[148mm]'} bg-white text-stone-900 p-6 rounded-xl shadow-md border border-stone-200 print:border-none print:shadow-none ${
              isEnglish ? 'font-sans' : 'font-serif'
            }`}
          >
            {/* Document Header */}
            <div className="text-center border-b-2 border-emerald-800 pb-3 mb-4">
              <SlipHeader
                settings={{ ...settings, logoUrl: settings.logoUrl || './assets/logo.jpg' }}
                name={isEnglish ? (settings.schoolNameEn || settings.madrasaNameEn) : (settings.schoolNameUr || settings.madrasaNameUr)}
                baseNamePx={20}
                baseImagePx={56}
                maxImageWidthPx={140}
                nameClassName="text-emerald-900 tracking-wide font-sans"
              />
              {(() => {
                const primary = isEnglish ? (settings.schoolNameEn || settings.madrasaNameEn) : (settings.schoolNameUr || settings.madrasaNameUr);
                const secondary = isEnglish ? (settings.schoolNameUr || settings.madrasaNameUr) : (settings.schoolNameEn || settings.madrasaNameEn);
                return secondary && secondary !== primary ? (
                  <p className="text-xs font-semibold text-stone-700 mt-0.5 font-sans">{secondary}</p>
                ) : null;
              })()}
              <p className="text-[11px] text-stone-500 mt-0.5">
                {(isEnglish ? (settings.principalNameEn || settings.principalNameUr || settings.founderUr) : (settings.principalNameUr || settings.principalNameEn || settings.founderUr))} • {(isEnglish ? (settings.address || settings.addressUr) : (settings.addressUr || settings.address))}
              </p>
              <p className="text-[10px] text-stone-500">
                {t('ContactLabel')} {settings.phonePrimary} {settings.phoneSecondary ? `| ${settings.phoneSecondary}` : ''}
              </p>
            </div>

            {/* Document Title Banner */}
            <div className="text-center bg-emerald-50 border border-emerald-200 rounded-lg py-1.5 px-3 mb-3">
              <h3 className="text-sm font-black text-emerald-950 tracking-wide">
                {getDocTitle()}
              </h3>
            </div>

            {/* 1. FEE RECEIPT VOUCHER */}
            {type === 'fee' && (
              <div className="space-y-3 text-sm">
                <div className="flex justify-between items-center bg-stone-50 p-2 rounded-lg border border-stone-200 text-xs font-bold text-stone-800 font-sans">
                  <span>{t('ReceiptNo')}: {data.receiptNo}</span>
                  <span>{t('Date')}: {data.paymentDate || getLocalTodayIso()}</span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs py-2 border-b border-stone-200">
                  <div>
                    <span className="text-stone-500">{t('StudentName')}:</span>
                    <p className="font-bold text-sm text-stone-900">{data.studentName}</p>
                  </div>
                  <div>
                    <span className="text-stone-500">{t('AdmissionNo')}:</span>
                    <p className="font-bold text-sm text-stone-900">{data.admissionNo || '—'}</p>
                  </div>
                  <div>
                    <span className="text-stone-500">{t('MonthYear')}:</span>
                    <p className="font-bold text-stone-800">
                      {data.periodMonth}/{data.periodYear}
                    </p>
                  </div>
                  <div>
                    <span className="text-stone-500">{t('PaymentMethod')}:</span>
                    <p className="font-bold text-stone-800">
                      {data.paymentMethod === 'Cash'
                        ? t('Cash')
                        : data.paymentMethod === 'Bank Transfer' || data.paymentMethod === 'Bank'
                        ? t('BankTransfer')
                        : data.paymentMethod === 'Online'
                        ? t('EasyPaisaJazzCash')
                        : data.paymentMethod || '—'}
                    </p>
                  </div>
                </div>

                {/* Amount Details Table — Round-16: rendered from
                    buildReceiptLines (the same builder as Fees Details /
                    challan / Collect) so Gross, Concession, Transport,
                    Advance Credit, Late Fine, Net, Paid and Balance can
                    never disagree with the screen. The old hand-built
                    rows used the stored netDue, which excludes the fine. */}
                {(() => {
                  const receipt = buildReceiptLines({
                    grossFee: data.monthlyFee || 0,
                    concessionPct: data.concessionPct || 0,
                    transportFee: data.transportFee || 0,
                    creditApplied: data.creditApplied || 0,
                    lateFine: Math.max(data.lateFine || 0, data.lateFineAssessed || 0, data.lateFinePaid || 0),
                    previouslyPaid: data.previouslyPaid || 0,
                    paidNow: data.amountPaid || 0,
                  });
                  const labelFor = (key: string): string => {
                    switch (key) {
                      case 'gross': return t('OriginalFee');
                      case 'concession': return `${t('ConcessionScholarship')} (${data.concessionPct || 0}%${data.concessionReason ? ` · ${data.concessionReason}` : ''})`;
                      case 'transport': return language === 'en' ? 'Transport Fee' : 'ٹرانسپورٹ فیس';
                      case 'advanceCredit': return language === 'en' ? 'Advance Credit' : 'ایڈوانس کریڈٹ';
                      case 'lateFine': return language === 'en' ? 'Late Fine' : 'تاخیری جرمانہ';
                      case 'net': return language === 'en' ? 'Net Payable' : 'کل واجب الادا';
                      case 'previouslyPaid': return language === 'en' ? 'Previously Paid' : 'پہلے سے ادا شدہ';
                      case 'paid': return t('PaidAmount');
                      case 'balance': return language === 'en' ? 'Remaining Balance' : 'بقایا بیلنس';
                      default: return key;
                    }
                  };
                  return (
                    <table className="w-full min-w-[300px] print:min-w-0 text-xs text-start border-collapse my-2">
                      <tbody>
                        {receipt.lines.map((line) => {
                          if (line.key === 'paid') {
                            return (
                              <tr key={line.key} className="border-t-2 border-emerald-800 font-bold text-sm text-emerald-950 bg-emerald-50/50">
                                <td className="py-2 px-1">{labelFor(line.key)}</td>
                                <td className="py-2 px-1 text-end text-base money">{formatCurrency(line.amount)}</td>
                              </tr>
                            );
                          }
                          if (line.key === 'balance') {
                            return (
                              <tr key={line.key} className="border-b border-stone-200 font-bold text-xs text-rose-700 bg-rose-50/40">
                                <td className="py-1.5 px-1">{labelFor(line.key)}</td>
                                <td className="py-1.5 px-1 text-end money">{formatCurrency(line.amount)}</td>
                              </tr>
                            );
                          }
                          const tone =
                            line.key === 'concession' ? 'text-emerald-700'
                            : line.key === 'advanceCredit' ? 'text-indigo-700'
                            : line.key === 'lateFine' ? 'text-rose-700'
                            : line.key === 'net' ? 'font-bold'
                            : 'text-stone-600';
                          return (
                            <tr key={line.key} className={`border-b border-stone-200 ${tone}`}>
                              <td className="py-1.5">{labelFor(line.key)}</td>
                              <td className="py-1.5 text-end font-semibold money">
                                {line.amount < 0 ? `-${formatCurrency(Math.abs(line.amount))}` : line.key === 'lateFine' || line.key === 'transport' ? `+${formatCurrency(line.amount)}` : formatCurrency(line.amount)}
                              </td>
                            </tr>
                          );
                        })}
                        {(data.advanceDeposited || 0) > 0 && (
                          <tr className="border-b border-stone-200 text-indigo-700">
                            <td className="py-1.5">{language === 'en' ? 'Advance Credit Saved' : 'ایڈوانس کریڈٹ محفوظ'}</td>
                            <td className="py-1.5 text-end font-semibold">+{formatCurrency(data.advanceDeposited)}</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  );
                })()}

                {data.notes && (
                  <p className="text-[11px] text-stone-500 italic bg-stone-50 p-2 rounded">
                    {t('Notes')}: {data.notes}
                  </p>
                )}
              </div>
            )}

            {/* 2. ADMISSION CARD */}
            {type === 'admission' && (
              <div className="space-y-3 text-sm">
                <div className="flex justify-between items-center bg-stone-50 p-2 rounded-lg border border-stone-200 text-xs font-bold text-stone-800 font-sans">
                  <span>{t('AdmissionCardForYear')} {settings.academicYear}</span>
                  <span>{t('AdmissionNo')}: {data.admissionNo}</span>
                </div>

                <div className={`flex gap-4 items-start py-2 border-b border-stone-200 ${cardHorizontal ? 'flex-row' : 'flex-col sm:flex-row'}`}>
                  {settings.studentCardShowPhoto !== false && (
                    <div className={`${cardHorizontal ? 'h-28 w-24' : 'h-24 w-20'} rounded-lg border border-stone-300 overflow-hidden bg-stone-100 shrink-0 flex items-center justify-center text-stone-400 font-bold text-xs`}>
                      {data.photoPath ? (
                        <img
                          src={toAssetUrl(data.photoPath)}
                          alt="Student"
                          className="h-full w-full object-cover"
                          onError={(e) => {
                            (e.target as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      ) : (
                        <span>PHOTO</span>
                      )}
                    </div>
                  )}
                  <div className={`grid ${cardHorizontal ? 'grid-cols-3' : 'grid-cols-2'} gap-2 text-xs flex-1`}>
                    <div>
                      <span className="text-stone-500">{t('StudentName')}:</span>
                      <p className="font-bold text-sm text-stone-900">
                        {isEnglish ? (data.fullName || data.fullNameUrdu) : (data.fullNameUrdu || data.fullName)}
                      </p>
                    </div>
                    <div>
                      <span className="text-stone-500">{t('FatherName')}:</span>
                      <p className="font-bold text-sm text-stone-900">
                        {isEnglish ? (data.fatherName || data.fatherNameUrdu) : (data.fatherNameUrdu || data.fatherName)}
                      </p>
                    </div>
                    <div>
                      <span className="text-stone-500">{t('DOB')}:</span>
                      <p className="font-bold text-stone-800">{data.dob || '—'}</p>
                    </div>
                    <div>
                      <span className="text-stone-500">{t('CNICFormB')}:</span>
                      <p className="font-bold text-stone-800">{data.cnicFormB || '—'}</p>
                    </div>
                    {settings.studentCardShowEmergencyPhone !== false && (
                      <div>
                        <span className="text-stone-500">{t('ContactPhone')}:</span>
                        <p className="font-bold text-stone-800">{settings.studentCardEmergencyText || data.guardianPhone || data.phone || '—'}</p>
                      </div>
                    )}
                    {settings.studentCardShowBloodGroup !== false && (
                      <div>
                        <span className="text-stone-500">{t('BloodGroup')}:</span>
                        <p className="font-bold text-stone-800">{data.bloodGroup || '—'}</p>
                      </div>
                    )}
                    {settings.studentCardValiditySession && (
                      <div>
                        <span className="text-stone-500">{isEnglish ? 'Valid Session:' : 'میعاد:'}</span>
                        <p className="font-bold text-stone-800">{settings.studentCardValiditySession}</p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="text-xs space-y-1">
                  <p>
                    <span className="text-stone-500">{t('Address')}:</span> {data.address || '—'}
                  </p>
                  <p>
                    <span className="text-stone-500">{t('OriginalFee')}:</span>{' '}
                    <span className="font-bold money">{formatCurrency(data.monthlyFee)}</span>
                  </p>
                </div>
              </div>
            )}

            {/* 3. SALARY PAY SLIP */}
            {type === 'salary' && (
              <div className="space-y-3 text-sm">
                <div className="flex justify-between items-center bg-stone-50 p-2 rounded-lg border border-stone-200 text-xs font-bold text-stone-800 font-sans">
                  <span>{t('SlipNo')}: {data.slipNo}</span>
                  <span>{t('MonthYear')}: {data.periodMonth}/{data.periodYear}</span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs py-2 border-b border-stone-200">
                  <div>
                    <span className="text-stone-500">{t('EmployeeName')}:</span>
                    <p className="font-bold text-sm text-stone-900">{data.teacherName}</p>
                  </div>
                  <div>
                    <span className="text-stone-500">{t('EmployeeID')}:</span>
                    <p className="font-bold text-stone-800">{data.employeeNo || '—'}</p>
                  </div>
                  <div>
                    <span className="text-stone-500">{t('PaymentMethod')}:</span>
                    <p className="font-bold text-stone-800">{data.paymentMethod || '—'}</p>
                  </div>
                  <div>
                    <span className="text-stone-500">{t('Date')}:</span>
                    <p className="font-bold text-stone-800">{data.paymentDate || '—'}</p>
                  </div>
                </div>

                <table className="w-full min-w-[300px] print:min-w-0 text-xs text-start border-collapse my-2">
                  <tbody>
                    <tr className="border-b border-stone-200">
                      <td className="py-1.5 text-stone-600">{t('BasicPay')}</td>
                      <td className="py-1.5 text-end font-semibold">{formatCurrency(data.basic)}</td>
                    </tr>
                    <tr className="border-b border-stone-200 text-emerald-700">
                      <td className="py-1.5">{t('Allowances')}</td>
                      <td className="py-1.5 text-end font-semibold">+{formatCurrency(data.allowances || 0)}</td>
                    </tr>
                    <tr className="border-b border-stone-200 text-rose-700">
                      <td className="py-1.5">{t('Deductions')}</td>
                      <td className="py-1.5 text-end font-semibold">-{formatCurrency(data.deductions || 0)}</td>
                    </tr>
                    {(data.advanceDeduction || 0) > 0 && (
                      <tr className="border-b border-stone-200 text-rose-700">
                        <td className="py-1.5">{isEnglish ? 'Advance Recovery' : 'ایڈوانس وصولی'}</td>
                        <td className="py-1.5 text-end font-semibold">-{formatCurrency(data.advanceDeduction)}</td>
                      </tr>
                    )}
                    <tr className="border-t-2 border-emerald-800 font-bold text-sm text-emerald-950 bg-emerald-50/50">
                      <td className="py-2 px-1">{t('NetAmountPaid')}</td>
                      {/* Sweep B: net recomputed from components, never the stored value */}
                      <td className="py-2 px-1 text-end text-base money">{formatCurrency(netForSalary(data))}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            {/* 4. RESULT CARD */}
            {type === 'result' && (() => {
              // Sweep B: totals/percentage/grade recomputed from the
              // components clamped to the exam maxes; maxes are the
              // exam's real ones (never invented 50/50).
              const rec = recomputeResult(data, {
                examMode: data.examMode,
                subjects: data.subjects,
                oralMax: data.oralMax,
                writtenMax: data.writtenMax,
                totalMax: data.totalMax,
              });
              const resultGrade = gradeLabel(rec.grade, language);
              return (
              <div className="space-y-4 text-sm">
                <div className="flex justify-between items-center bg-stone-50 p-2.5 rounded-lg border border-stone-200 text-xs font-bold text-stone-800 font-sans">
                  <span>{t('ExamTitle')}: {data.examName || data.examNameUrdu || t('ExamTitle')}</span>
                  <span>{t('Date')}: {data.examDate || getLocalTodayIso()}</span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs py-2 border-b border-stone-200">
                  <div>
                    <span className="text-stone-500">{t('StudentName')}:</span>
                    <p className="font-bold text-sm text-stone-900">{data.studentName}</p>
                  </div>
                  <div>
                    <span className="text-stone-500">{t('FatherName')}:</span>
                    <p className="font-bold text-sm text-stone-900">{data.fatherName || '—'}</p>
                  </div>
                  <div>
                    <span className="text-stone-500">{t('AdmissionNo')}:</span>
                    <p className="font-bold font-mono text-stone-800">{data.admissionNo}</p>
                  </div>
                  <div>
                    <span className="text-stone-500">{isEnglish ? 'Class' : 'کلاس'}:</span>
                    <p className="font-bold text-stone-800">{data.className || '—'}</p>
                  </div>
                </div>

                <div className="overflow-x-auto print:overflow-visible"><table className="w-full min-w-[420px] print:min-w-0 text-xs text-center border-collapse my-3">
                  <thead>
                    <tr className="bg-stone-100 font-bold border border-stone-300">
                      <th className="p-2 border border-stone-300">{t('ExamDepartment')}</th>
                      <th className="p-2 border border-stone-300">{t('TotalMarksHeader')}</th>
                      <th className="p-2 border border-stone-300">{t('ObtainedMarksHeader')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rec.subjectMarks && rec.subjectMarks.length > 0 ? (
                      rec.subjectMarks.map((sm, i) => (
                        <tr key={i}>
                          <td className="p-2 border border-stone-300 font-semibold text-start">{sm.subject}</td>
                          <td className="p-2 border border-stone-300">{sm.maxMarks}</td>
                          <td className="p-2 border border-stone-300 font-bold text-emerald-700">{sm.obtained}</td>
                        </tr>
                      ))
                    ) : (
                      <>
                        {Number(data.oralMax) > 0 && (
                          <tr>
                            <td className="p-2 border border-stone-300 font-semibold text-start">{t('OralExam')}</td>
                            <td className="p-2 border border-stone-300">{data.oralMax}</td>
                            <td className="p-2 border border-stone-300 font-bold text-emerald-700">{data.oralMarks ?? '—'}</td>
                          </tr>
                        )}
                        {Number(data.writtenMax) > 0 && (
                          <tr>
                            <td className="p-2 border border-stone-300 font-semibold text-start">{t('WrittenExam')}</td>
                            <td className="p-2 border border-stone-300">{data.writtenMax}</td>
                            <td className="p-2 border border-stone-300 font-bold text-emerald-700">{data.writtenMarks ?? '—'}</td>
                          </tr>
                        )}
                        {!(Number(data.oralMax) > 0) && !(Number(data.writtenMax) > 0) && (
                          <tr>
                            <td colSpan={3} className="p-2 border border-stone-300 text-stone-400">{isEnglish ? 'No subject marks recorded for this result.' : 'اس رزلٹ کے مضامین کے نمبر درج نہیں۔'}</td>
                          </tr>
                        )}
                      </>
                    )}
                    {(() => {
                      // Group C: footer is recomputed from the rows above —
                      // the stored totalMarks/percentage used to be trusted
                      // even when they disagreed with the subject rows.
                      const hasSubjects = Array.isArray(data.subjectMarks) && data.subjectMarks.length > 0;
                      const totalMax = hasSubjects
                        ? data.subjectMarks.reduce((s: number, sm: any) => s + (Number(sm.maxMarks) || 0), 0)
                        : (Number(data.oralMax) || 0) + (Number(data.writtenMax) || 0);
                      const totalObt = hasSubjects
                        ? data.subjectMarks.reduce((s: number, sm: any) => s + (Number(sm.obtained) || 0), 0)
                        : (Number(data.oralMarks) || 0) + (Number(data.writtenMarks) || 0);
                      const pct = totalMax > 0 ? Math.round((totalObt / totalMax) * 1000) / 10 : null;
                      return (
                        <tr className="bg-emerald-50/60 font-bold text-emerald-950">
                          <td className="p-2.5 border border-stone-300 text-start">{t('CumulativeTotal')}</td>
                          <td className="p-2.5 border border-stone-300">{totalMax > 0 ? totalMax : '—'}</td>
                          <td className="p-2.5 border border-stone-300 text-base">{totalMax > 0 ? `${totalObt} (${pct}%${data.position ? ` • Pos #${data.position}` : ''})` : '—'}</td>
                        </tr>
                      );
                    })()}
                  </tbody>
                </table></div>

                <div className="p-3 bg-stone-50 rounded-xl border border-stone-200 flex justify-between items-center text-xs">
                  <div>
                    <span className="text-stone-500 block">{t('GradeResult')}</span>
                    <span className={`font-bold text-sm ${rec.grade === 'F' ? 'text-rose-700' : 'text-emerald-800'}`}>{resultGrade}</span>
                  </div>
                  <div>
                    <span className="text-stone-500 block">{t('RemarksResult')}</span>
                    <span className="font-medium text-stone-800">{data.remarks || '—'}</span>
                  </div>
                </div>
              </div>
              );
            })()}

            {/* Footer Signatures */}
            <div className="pt-8 mt-6 border-t border-dashed border-stone-300 grid grid-cols-2 text-center text-xs">
              <div>
                <div className="w-28 border-b border-stone-400 mx-auto mb-1"></div>
                <span className="text-stone-500 font-sans">
                  {type === 'result'
                    ? (isEnglish ? 'Controller of Exams' : 'ناظمِ امتحانات')
                    : type === 'admission'
                    ? (isEnglish ? 'Admission Incharge' : 'داخلہ انچارج')
                    : t('SignCashier')}
                </span>
              </div>
              <div>
                {(settings.principalNameEn || settings.principalNameUr) && (
                  <div className="font-serif italic text-stone-700 text-[11px] mb-0.5">
                    {isEnglish ? (settings.principalNameEn || settings.principalNameUr) : (settings.principalNameUr || settings.principalNameEn)}
                  </div>
                )}
                <div className="w-28 border-b border-stone-400 mx-auto mb-1"></div>
                <span className="text-stone-500 font-sans">{t('SignPrincipal')}</span>
              </div>
            </div>

            <div className="text-center text-[9px] text-stone-400 mt-4 leading-relaxed">
              {t('ComputerGeneratedNotice')}
            </div>
          </div>
        </div>

        {/* D8: sticky footer — Print/Close always visible */}
        <div className="no-print shrink-0 flex flex-wrap items-center justify-end gap-2 px-6 py-3 border-t border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 font-semibold text-sm hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
          >
            {t('Cancel')}
          </button>
          <button
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-sm transition-colors shadow-xs cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            {t('Print')}
          </button>
        </div>
      </div>
    </div>
  );
};
