import React, { useState } from 'react';
import {
  BadgeDollarSign,
  Plus,
  Printer,
  MessageCircle,
  Calendar,
  Search,
  Check,
  X,
  CreditCard,
  Clock,
  Send,
  AlertCircle,
} from 'lucide-react';
import { Student, StudentFee } from '../../types';
import { dataService } from '../../services/dataService';
import { formatCurrency, generateReceiptNo, createWhatsAppLink } from '../../utils/formatters';
import { useLanguage } from '../../context/LanguageContext';

interface FeesViewProps {
  students: Student[];
  fees: StudentFee[];
  onAddFee: (fee: Omit<StudentFee, 'id'>) => void;
  onPrintReceipt: (fee: StudentFee) => void;
}

export const FeesView: React.FC<FeesViewProps> = ({
  students,
  fees,
  onAddFee,
  onPrintReceipt,
}) => {
  const { t, language } = useLanguage();
  const [selectedMonth, setSelectedMonth] = useState<number>(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [search, setSearch] = useState<string>('');
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [activeFeeTab, setActiveFeeTab] = useState<'paid' | 'pending'>('paid');

  const settings = dataService.getSettings();
  const schoolDisplayName = language === 'en'
    ? (settings.schoolNameEn || settings.madrasaNameEn || 'Oxford Grammar Public School')
    : (settings.schoolNameUr || settings.madrasaNameUr || 'آکسفورڈ گرامر پبلک اسکول');

  // Fee collection form state
  const [formStudentId, setFormStudentId] = useState<number>(students[0]?.id || 1);
  const [formAmount, setFormAmount] = useState<number>(3500);
  const [formMethod, setFormMethod] = useState<'Cash' | 'Bank Transfer' | 'Online'>('Cash');
  const [formNotes, setFormNotes] = useState<string>('ماہانہ فیس وصول شدہ');

  const selectedStudent = students.find((s) => s.id === formStudentId);

  const handleOpenCollect = (studentId?: number) => {
    const targetStudent = students.find((s) => s.id === (studentId || formStudentId)) || students[0];
    if (targetStudent) {
      setFormStudentId(targetStudent.id);
      const discount = (targetStudent.monthlyFee * targetStudent.feeConcessionPct) / 100;
      setFormAmount(targetStudent.monthlyFee - discount);
    }
    setIsModalOpen(true);
  };

  const handleStudentChange = (id: number) => {
    setFormStudentId(id);
    const target = students.find((s) => s.id === id);
    if (target) {
      const discount = (target.monthlyFee * target.feeConcessionPct) / 100;
      setFormAmount(target.monthlyFee - discount);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent) return;

    const receiptNo = generateReceiptNo('FEE');
    onAddFee({
      studentId: selectedStudent.id,
      studentName: selectedStudent.fullNameUrdu || selectedStudent.fullName,
      admissionNo: selectedStudent.admissionNo,
      periodYear: selectedYear,
      periodMonth: selectedMonth,
      monthlyFee: selectedStudent.monthlyFee,
      concessionPct: selectedStudent.feeConcessionPct,
      concessionReason: selectedStudent.feeConcessionReason,
      amountPaid: formAmount,
      paymentDate: new Date().toISOString().split('T')[0],
      paymentMethod: formMethod,
      receiptNo,
      notes: formNotes,
    });

    setIsModalOpen(false);
  };

  // Filter fees
  const filteredFees = fees.filter((f) => {
    const matchesPeriod = f.periodMonth === selectedMonth && f.periodYear === selectedYear;
    const matchesSearch =
      !search ||
      (f.studentName && f.studentName.toLowerCase().includes(search.toLowerCase())) ||
      (f.receiptNo && f.receiptNo.toLowerCase().includes(search.toLowerCase()));
    return matchesPeriod && matchesSearch;
  });

  const totalCollected = filteredFees.reduce((sum, f) => sum + f.amountPaid, 0);

  // Unpaid / Pending Students Calculation
  const paidStudentIds = new Set(
    fees
      .filter((f) => f.periodMonth === selectedMonth && f.periodYear === selectedYear)
      .map((f) => f.studentId)
  );

  const pendingStudents = students.filter((s) => {
    if (s.status === 'Graduated') return false;
    if (paidStudentIds.has(s.id)) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      s.fullName.toLowerCase().includes(q) ||
      (s.fullNameUrdu && s.fullNameUrdu.includes(q)) ||
      s.admissionNo.toLowerCase().includes(q)
    );
  });

  const totalPendingAmount = pendingStudents.reduce((sum, s) => {
    const disc = (s.monthlyFee * (s.feeConcessionPct || 0)) / 100;
    return sum + (s.monthlyFee - disc);
  }, 0);

  return (
    <div className="space-y-6 pb-20 lg:pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <BadgeDollarSign className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
            {t('FeesTitle')}
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {t('FeesSubtitle')}
          </p>
        </div>

        <button
          onClick={() => handleOpenCollect()}
          className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm transition-all shadow-sm active:scale-95 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          {t('CollectFeeBtn')}
        </button>
      </div>

      {/* Filter and Period Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-xs">
        <div className="sm:col-span-2 relative">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
          <input
            type="text"
            placeholder={t('Search')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl ps-9 pe-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <div>
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(Number(e.target.value))}
            className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
          >
            {[
              'جنوری (January)',
              'فروری (February)',
              'مارچ (March)',
              'اپریل (April)',
              'مئی (May)',
              'جون (June)',
              'جولائی (July)',
              'اگست (August)',
              'ستمبر (September)',
              'اکتوبر (October)',
              'نومبر (November)',
              'دسمبر (December)',
            ].map((m, idx) => (
              <option key={idx + 1} value={idx + 1}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <div>
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
          >
            <option value={2025}>2025</option>
            <option value={2026}>2026</option>
            <option value={2027}>2027</option>
          </select>
        </div>
      </div>

      {/* KPI Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Paid KPI */}
        <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/10 to-teal-500/10 border border-emerald-500/20 flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              {t('TotalCollectedThisMonth')}:
            </span>
            <p className="text-2xl font-black text-emerald-950 dark:text-emerald-100 mt-0.5">
              {formatCurrency(totalCollected)}
            </p>
          </div>
          <div className="text-end">
            <span className="text-xs text-stone-500 dark:text-stone-400">
              {t('ReceiptsCount')}:
            </span>
            <p className="text-lg font-bold text-stone-800 dark:text-stone-200">
              {filteredFees.length}
            </p>
          </div>
        </div>

        {/* Pending KPI */}
        <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-500/10 to-rose-500/10 border border-amber-500/20 flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" />
              {language === 'en' ? 'Total Pending Challans' : 'ماہانہ واجب الادا فیس چالان'}:
            </span>
            <p className="text-2xl font-black text-amber-950 dark:text-amber-100 mt-0.5">
              {formatCurrency(totalPendingAmount)}
            </p>
          </div>
          <div className="text-end">
            <span className="text-xs text-stone-500 dark:text-stone-400">
              {language === 'en' ? 'Unpaid Students' : 'بقایا طلباء'}:
            </span>
            <p className="text-lg font-bold text-rose-600 dark:text-rose-400">
              {pendingStudents.length}
            </p>
          </div>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="flex border-b border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 rounded-2xl p-2 gap-2 shadow-xs">
        <button
          onClick={() => setActiveFeeTab('paid')}
          className={`flex-1 py-2.5 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeFeeTab === 'paid'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800'
          }`}
        >
          <Check className="h-4 w-4" />
          {language === 'en' ? 'Paid Receipts' : 'وصول شدہ فیسیں'} ({filteredFees.length})
        </button>
        <button
          onClick={() => setActiveFeeTab('pending')}
          className={`flex-1 py-2.5 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeFeeTab === 'pending'
              ? 'bg-amber-500 text-stone-950 shadow-xs'
              : 'text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800'
          }`}
        >
          <Send className="h-4 w-4" />
          {language === 'en' ? 'Unpaid Challans & WhatsApp Dispatch' : 'واجب الادا فیس چالان و واٹس ایپ'} ({pendingStudents.length})
        </button>
      </div>

      {/* Fees Records Table */}
      {activeFeeTab === 'paid' ? (
        <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs border-collapse">
              <thead>
                <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/50 text-stone-600 dark:text-stone-400 font-bold">
                  <th className="py-3 px-4 text-start">{t('ReceiptNo')}</th>
                  <th className="py-3 px-3 text-start">{t('StudentName')}</th>
                  <th className="py-3 px-3 text-start">{t('OriginalFee')}</th>
                  <th className="py-3 px-3 text-start">{t('ConcessionScholarship')}</th>
                  <th className="py-3 px-3 text-start">{t('PaidAmount')}</th>
                  <th className="py-3 px-3 text-start">{t('PaymentMethod')}</th>
                  <th className="py-3 px-3 text-start">{t('Date')}</th>
                  <th className="py-3 px-4 text-end">{t('Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {filteredFees.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-stone-400">
                      {language === 'en' ? 'No fee records found for this period.' : 'اس ماہ کے لیے ابھی تک کوئی فیس ریکارڈ درج نہیں ہے۔'}
                    </td>
                  </tr>
                ) : (
                  filteredFees.map((fee) => {
                    const student = students.find((s) => s.id === fee.studentId);
                    const studentPhone = student?.whatsapp || student?.guardianPhone || student?.phone;
                    const waText = `محترم سرپرست! طالب علم ${fee.studentName} کی ماہ ${fee.periodMonth}/${fee.periodYear} کی فیس مبلغ ${formatCurrency(
                      fee.amountPaid
                    )} وصول پا کر رسید نمبر ${fee.receiptNo} جاری کر دی گئی ہے۔ شکریہ، ${schoolDisplayName}۔`;
                    const waLink = studentPhone
                      ? createWhatsAppLink(studentPhone, waText)
                      : '#';

                    return (
                      <tr
                        key={fee.id}
                        className="hover:bg-stone-50/80 dark:hover:bg-stone-800/40 transition-colors"
                      >
                        <td className="py-3 px-4 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                          {fee.receiptNo}
                        </td>
                        <td className="py-3 px-3 font-bold text-stone-900 dark:text-stone-100">
                          {fee.studentName} ({fee.admissionNo})
                        </td>
                        <td className="py-3 px-3 text-stone-600 dark:text-stone-300 font-medium">
                          {formatCurrency(fee.monthlyFee)}
                        </td>
                        <td className="py-3 px-3">
                          {fee.concessionPct > 0 ? (
                            <span className="text-emerald-600 font-bold">
                              {fee.concessionPct}% ({fee.concessionReason || 'رعایت'})
                            </span>
                          ) : (
                            <span className="text-stone-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-extrabold text-stone-900 dark:text-stone-100 text-sm">
                          {formatCurrency(fee.amountPaid)}
                        </td>
                        <td className="py-3 px-3 font-medium text-stone-700 dark:text-stone-300">
                          {fee.paymentMethod || 'Cash'}
                        </td>
                        <td className="py-3 px-3 text-stone-500 font-mono text-[11px]">
                          {fee.paymentDate || '—'}
                        </td>
                        <td className="py-3 px-4 text-end">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => onPrintReceipt(fee)}
                              title={t('Print')}
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900 text-emerald-700 dark:text-emerald-300 font-semibold text-xs transition-colors cursor-pointer"
                            >
                              <Printer className="h-3.5 w-3.5" />
                              {t('Print')}
                            </button>

                            {studentPhone && (
                              <a
                                href={waLink}
                                target="_blank"
                                rel="noreferrer"
                                title={t('SendWhatsApp')}
                                className="p-1.5 rounded-lg bg-green-50 hover:bg-green-100 dark:bg-green-950/60 dark:hover:bg-green-900 text-green-700 dark:text-green-300 transition-colors"
                              >
                                <MessageCircle className="h-4 w-4" />
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Pending Challans Table */
        <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs border-collapse">
              <thead>
                <tr className="border-b border-stone-200 dark:border-stone-800 bg-amber-500/10 dark:bg-amber-500/5 text-stone-700 dark:text-stone-300 font-bold">
                  <th className="py-3 px-4 text-start">{language === 'en' ? 'Admission #' : 'داخلہ نمبر'}</th>
                  <th className="py-3 px-3 text-start">{language === 'en' ? 'Student & Father' : 'طالب علم و ولدیت'}</th>
                  <th className="py-3 px-3 text-start">{language === 'en' ? 'Standard Fee' : 'ماہانہ فیس'}</th>
                  <th className="py-3 px-3 text-start">{language === 'en' ? 'Concession' : 'رعایت'}</th>
                  <th className="py-3 px-3 text-start">{language === 'en' ? 'Net Due Amount' : 'خالص واجب الادا'}</th>
                  <th className="py-3 px-3 text-start">{language === 'en' ? 'Status' : 'حیثیت'}</th>
                  <th className="py-3 px-4 text-end">{language === 'en' ? '1-Click Action' : 'فوری کارروائی'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {pendingStudents.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-stone-400">
                      {language === 'en'
                        ? 'Alhamdulillah! All student fees have been collected for this month.'
                        : 'الحمد للہ! اس ماہ کے تمام طلباء کی فیسیں وصول ہو چکی ہیں۔'}
                    </td>
                  </tr>
                ) : (
                  pendingStudents.map((student) => {
                    const discount = (student.monthlyFee * (student.feeConcessionPct || 0)) / 100;
                    const dueAmount = student.monthlyFee - discount;
                    const sName = student.fullNameUrdu || student.fullName;
                    const waChallanText = `محترم سرپرست! طالب علم ${sName} (داخلہ نمبر: ${student.admissionNo}) کی ماہ ${selectedMonth}/${selectedYear} کی اسکول فیس چالان مبلغ ${formatCurrency(
                      dueAmount
                    )} واجب الادا ہے۔ برائے مہربانی اسکول دفتر میں جمع کروا کر رسید حاصل فرمائیں۔ شکریہ، ${schoolDisplayName}۔`;
                    const phone = student.whatsapp || student.guardianPhone || student.phone;
                    const waLink = phone
                      ? createWhatsAppLink(phone, waChallanText)
                      : '';

                    return (
                      <tr
                        key={student.id}
                        className="hover:bg-amber-500/5 dark:hover:bg-amber-500/10 transition-colors"
                      >
                        <td className="py-3 px-4 font-mono font-bold text-stone-600 dark:text-stone-400">
                          {student.admissionNo}
                        </td>
                        <td className="py-3 px-3 font-bold text-stone-900 dark:text-stone-100">
                          {sName}
                          <span className="block text-[11px] font-normal text-stone-500">
                            {student.fatherNameUrdu || student.fatherName}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-stone-600 dark:text-stone-300 font-medium">
                          {formatCurrency(student.monthlyFee)}
                        </td>
                        <td className="py-3 px-3">
                          {student.feeConcessionPct && student.feeConcessionPct > 0 ? (
                            <span className="text-emerald-600 font-bold">
                              {student.feeConcessionPct}%
                            </span>
                          ) : (
                            <span className="text-stone-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-black text-rose-600 dark:text-rose-400 text-sm">
                          {formatCurrency(dueAmount)}
                        </td>
                        <td className="py-3 px-3">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                            {language === 'en' ? 'Pending Due' : 'واجب الادا'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-end">
                          <div className="flex items-center justify-end gap-2">
                            {phone ? (
                              <a
                                href={waLink}
                                target="_blank"
                                rel="noreferrer"
                                title="WhatsApp چالان بھیجیں"
                                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-green-50 hover:bg-green-100 dark:bg-green-950/60 dark:hover:bg-green-900 text-green-700 dark:text-green-300 font-semibold text-xs transition-colors cursor-pointer"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                {language === 'en' ? 'WhatsApp Challan' : 'واٹس ایپ چالان'}
                              </a>
                            ) : (
                              <span className="text-stone-400 text-[10px]">
                                {language === 'en' ? 'No Phone' : 'نمبر نہیں'}
                              </span>
                            )}

                            <button
                              onClick={() => handleOpenCollect(student.id)}
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors cursor-pointer shadow-xs"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              {language === 'en' ? 'Collect' : 'وصول کریں'}
                            </button>
                          </div>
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

      {/* Collect Fee Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-stone-200 dark:border-stone-800">
            <div className="flex items-center justify-between p-6 border-b border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                {t('CollectFeeModalTitle')}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  {t('StudentName')} *
                </label>
                <select
                  value={formStudentId}
                  onChange={(e) => handleStudentChange(Number(e.target.value))}
                  className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {language === 'en' ? s.fullName : (s.fullNameUrdu || s.fullName)} ({s.admissionNo}) — {t('OriginalFee')}:{' '}
                      {formatCurrency(s.monthlyFee)}
                    </option>
                  ))}
                </select>
              </div>

              {selectedStudent && selectedStudent.feeConcessionPct > 0 && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300">
                  <span className="font-bold">{t('ConcessionScholarship')}: </span>
                  {selectedStudent.feeConcessionPct}% ({selectedStudent.feeConcessionReason || 'رعایت'})
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {t('PaidAmount')} (PKR) *
                  </label>
                  <input
                    type="number"
                    required
                    value={formAmount}
                    onChange={(e) => setFormAmount(Number(e.target.value))}
                    className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {t('PaymentMethod')}
                  </label>
                  <select
                    value={formMethod}
                    onChange={(e) =>
                      setFormMethod(e.target.value as 'Cash' | 'Bank Transfer' | 'Online')
                    }
                    className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                  >
                    <option value="Cash">{t('Cash')}</option>
                    <option value="Bank Transfer">{t('BankTransfer')}</option>
                    <option value="Online">{t('EasyPaisaJazzCash')}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  {t('Notes')}
                </label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-stone-100 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 font-semibold text-xs hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  {t('Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm cursor-pointer"
                >
                  {t('Save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
