import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BadgeDollarSign,
  Plus,
  Printer,
  MessageCircle,
  Search,
  Check,
  X,
  Send,
  Handshake,
  Clock,
} from 'lucide-react';
import { Student, StudentFee } from '../../types';
import { dataService } from '../../services/dataService';
import { formatCurrency, generateReceiptNo, createWhatsAppLink, getLocalTodayIso } from '../../utils/formatters';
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
  // Selected billing period persists across navigation (Round-11: it
  // used to reset to the current month on every re-entry).
  const [selectedMonth, setSelectedMonthState] = useState<number>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('mba_fees_period') || 'null');
      if (saved?.month >= 1 && saved?.month <= 12) return saved.month;
    } catch {}
    return new Date().getMonth() + 1;
  });
  const [selectedYear, setSelectedYearState] = useState<number>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('mba_fees_period') || 'null');
      if (saved?.year >= 2000 && saved?.year <= 2100) return saved.year;
    } catch {}
    return new Date().getFullYear();
  });
  const setSelectedMonth = (m: number) => {
    setSelectedMonthState(m);
    try { localStorage.setItem('mba_fees_period', JSON.stringify({ month: m, year: selectedYear })); } catch {}
  };
  const setSelectedYear = (y: number) => {
    setSelectedYearState(y);
    try { localStorage.setItem('mba_fees_period', JSON.stringify({ month: selectedMonth, year: y })); } catch {}
  };
  const [search, setSearch] = useState<string>('');
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [activeFeeTab, setActiveFeeTab] = useState<'paid' | 'pending' | 'handover'>('paid');
  const [challanModalStudent, setChallanModalStudent] = useState<{
    student: Student;
    grossFee: number;
    discountedTuition: number;
    transportFee: number;
    creditApplied: number;
    concessionPct: number;
    concessionReason: string;
    netDue: number;
    paidAmount: number;
    remainingBalance: number;
    challanNo: string;
  } | null>(null);
  const [feeToast, setFeeToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [handoverTick, setHandoverTick] = useState(0);

  const settings = dataService.getSettings();
  const challanCfg = dataService.getChallanConfig();
  const classes = dataService.getClasses();
  const pendingHandovers = React.useMemo(
    () => dataService.getPendingTeacherFees(),
    [fees, handoverTick]
  );
  const schoolDisplayName = language === 'en'
    ? (settings.schoolNameEn || settings.madrasaNameEn || 'Educational Institute')
    : (settings.schoolNameUr || settings.madrasaNameUr || 'تعلیمی ادارہ');

  const showToast = (ok: boolean, text: string) => {
    setFeeToast({ ok, text });
    setTimeout(() => setFeeToast(null), 4000);
  };

  // Fee collection form state
  const [formStudentId, setFormStudentId] = useState<number>(students[0]?.id || 1);
  const [formAmount, setFormAmount] = useState<number>(3500);
  const [formMethod, setFormMethod] = useState<'Cash' | 'Bank Transfer' | 'Online'>('Cash');
  const [formNotes, setFormNotes] = useState<string>('ماہانہ فیس وصول شدہ');
  const [allowAdvanceCredit, setAllowAdvanceCredit] = useState<boolean>(false);

  const selectedStudent = students.find((s) => s.id === formStudentId);
  const selectedFeeInfo = selectedStudent
    ? dataService.getStudentEffectiveFeeDetails(selectedStudent, selectedMonth, selectedYear, students, fees)
    : null;

  const handleOpenCollect = (studentId?: number) => {
    setAllowAdvanceCredit(false);
    const targetStudent = students.find((s) => s.id === (studentId || formStudentId)) || students[0];
    if (targetStudent) {
      setFormStudentId(targetStudent.id);
      const info = dataService.getStudentEffectiveFeeDetails(targetStudent, selectedMonth, selectedYear, students, fees);
      setFormAmount(info.remainingBalance > 0 ? info.remainingBalance : 0);
    }
    setIsModalOpen(true);
  };

  const handleStudentChange = (id: number) => {
    setAllowAdvanceCredit(false);
    setFormStudentId(id);
    const target = students.find((s) => s.id === id);
    if (target) {
      const info = dataService.getStudentEffectiveFeeDetails(target, selectedMonth, selectedYear, students, fees);
      setFormAmount(info.remainingBalance > 0 ? info.remainingBalance : 0);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent) return;
    if (!formAmount || formAmount <= 0 || Number.isNaN(formAmount)) {
      showToast(false, language === 'en' ? 'Please enter a valid positive payment amount.' : 'براہ کرم درست فیس رقم درج کریں۔');
      return;
    }

    const info = dataService.getStudentEffectiveFeeDetails(selectedStudent, selectedMonth, selectedYear, students, fees);
    if (info.remainingBalance <= 0 && !allowAdvanceCredit) {
      showToast(
        false,
        language === 'en'
          ? 'This month balance is already Rs. 0. Check "Record as Advance Credit" below to deposit credit for future months.'
          : 'اس ماہ کا بقایا پہلے ہی صفر ہے۔ پیشگی کریڈٹ جمع کرنے کے لیے نیچے Advance Credit منتخب کریں۔'
      );
      return;
    }
    if (info.remainingBalance > 0 && formAmount > info.remainingBalance && !allowAdvanceCredit) {
      showToast(
        false,
        language === 'en'
          ? `Amount cannot exceed remaining balance (${formatCurrency(info.remainingBalance)}) unless Advance Credit is checked.`
          : `رقم بقایا بیلنس (${formatCurrency(info.remainingBalance)}) سے زیادہ نہیں ہو سکتی۔`
      );
      return;
    }

    const excessCredit = Math.max(0, formAmount - info.remainingBalance);
    const appliedTowardMonth = Math.min(formAmount, info.remainingBalance);
    const receiptNo = generateReceiptNo('FEE');
    const newRemaining = Math.max(0, info.remainingBalance - appliedTowardMonth);
    onAddFee({
      studentId: selectedStudent.id,
      studentName: selectedStudent.fullNameUrdu || selectedStudent.fullName,
      admissionNo: selectedStudent.admissionNo,
      periodYear: selectedYear,
      periodMonth: selectedMonth,
      monthlyFee: selectedStudent.monthlyFee,
      concessionPct: info.concessionPct,
      concessionReason: info.concessionReason,
      netDue: info.netDue,
      previouslyPaid: info.paidAmount,
      remainingBalance: newRemaining,
      amountPaid: formAmount,
      paymentDate: getLocalTodayIso(),
      paymentMethod: formMethod,
      receiptNo,
      notes: excessCredit > 0 ? `${formNotes ? formNotes + ' · ' : ''}Advance Credit Added: ${formatCurrency(excessCredit)}` : formNotes,
    });

    setIsModalOpen(false);
    showToast(
      true,
      language === 'en'
        ? `Fee saved (${receiptNo}). Remaining balance: ${formatCurrency(newRemaining)}${excessCredit > 0 ? ` · Advance Credit +${formatCurrency(excessCredit)}` : ''}`
        : `فیس محفوظ ہو گئی (${receiptNo})۔ بقایا رقم: ${formatCurrency(newRemaining)}`
    );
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

  // Unpaid & Partially-Paid Students Calculation using unified concession + partial-balance engine
  const pendingRows = students
    .filter((s) => s.status !== 'Graduated' && s.status !== 'LeftMadrasa')
    .map((s) => ({
      student: s,
      ...dataService.getStudentEffectiveFeeDetails(s, selectedMonth, selectedYear, students, fees),
    }))
    .filter((row) => row.netDue > 0 && row.remainingBalance > 0)
    .filter((row) => {
      if (!search) return true;
      const q = search.toLowerCase();
      return (
        row.student.fullName.toLowerCase().includes(q) ||
        (row.student.fullNameUrdu && row.student.fullNameUrdu.includes(q)) ||
        row.student.admissionNo.toLowerCase().includes(q)
      );
    });

  const pendingStudents = pendingRows.map((r) => r.student);
  const totalPendingAmount = pendingRows.reduce((sum, r) => sum + r.remainingBalance, 0);

  const openBankChallan = (row: {
    student: Student;
    grossFee: number;
    discountedTuition: number;
    transportFee: number;
    creditApplied: number;
    concessionPct: number;
    concessionReason: string;
    netDue: number;
    paidAmount: number;
    remainingBalance: number;
  }) => {
    setChallanModalStudent({
      ...row,
      challanNo: `CHL-${selectedYear}${String(selectedMonth).padStart(2, '0')}-${row.student.admissionNo.replace(/[^A-Z0-9]/gi, '')}`,
    });
  };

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

      {feeToast && (
        <div className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between ${feeToast.ok ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 text-emerald-800 dark:text-emerald-300' : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 text-rose-800 dark:text-rose-300'}`}>
          <span>{feeToast.text}</span>
          <button onClick={() => setFeeToast(null)} className="cursor-pointer"><X className="h-4 w-4" /></button>
        </div>
      )}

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
      <div className="flex flex-wrap border-b border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 rounded-2xl p-2 gap-2 shadow-xs">
        <button
          onClick={() => setActiveFeeTab('paid')}
          className={`flex-1 min-w-[160px] py-2.5 px-3 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer ${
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
          className={`flex-1 min-w-[180px] py-2.5 px-3 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeFeeTab === 'pending'
              ? 'bg-amber-500 text-stone-950 shadow-xs'
              : 'text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800'
          }`}
        >
          <Send className="h-4 w-4" />
          {language === 'en' ? 'Pending Balances & 3-Part Challans' : 'بقایا جات و 3-پارٹ چالان'} ({pendingRows.length})
        </button>
        <button
          onClick={() => setActiveFeeTab('handover')}
          className={`flex-1 min-w-[170px] py-2.5 px-3 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeFeeTab === 'handover'
              ? 'bg-teal-600 text-white shadow-xs'
              : 'text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800'
          }`}
        >
          <Handshake className="h-4 w-4" />
          {language === 'en' ? 'Teacher Handover Queue' : 'اساتذہ فیس تصدیق'} ({pendingHandovers.length})
        </button>
      </div>

      {/* Fees Records Table */}
      {activeFeeTab === 'handover' ? (
        <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                {language === 'en' ? 'Teacher Cash Collection Handover Verification' : 'اساتذہ کی وصول کردہ فیس تصدیقی قطار'}
              </h3>
              <p className="text-xs text-stone-500">
                {language === 'en' ? 'Verify and deposit fees collected in-class by teachers into Admin Treasury.' : 'اساتذہ کی کلاس میں جمع کردہ فیسیں تصدیق کر کے ایڈمن کھاتے میں جمع کریں۔'}
              </p>
            </div>
            {pendingHandovers.length > 0 && (
              <button
                onClick={() => {
                  const res = dataService.depositTeacherFees(pendingHandovers.map((f) => f.id));
                  setHandoverTick((t) => t + 1);
                  showToast(true, language === 'en' ? `Verified ${res.count} handovers (${formatCurrency(res.totalAmount)}).` : `${res.count} رسیدیں (${formatCurrency(res.totalAmount)}) تصدیق ہو گئیں۔`);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                {language === 'en' ? `Verify & Deposit All (${pendingHandovers.length})` : `سب کی تصدیق کریں (${pendingHandovers.length})`}
              </button>
            )}
          </div>
          {pendingHandovers.length === 0 ? (
            <p className="text-xs text-stone-400 text-center py-8">
              {language === 'en' ? 'No pending teacher fee handovers right now.' : 'فی الحال کسی استاد کی فیس تصدیق کے لیے زیرِ التواء نہیں۔'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-start border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/40 text-stone-600 dark:text-stone-400 font-bold">
                    <th className="py-2.5 px-3 text-start">{t('ReceiptNo')}</th>
                    <th className="py-2.5 px-3 text-start">{t('StudentName')}</th>
                    <th className="py-2.5 px-3 text-start">{language === 'en' ? 'Collected By' : 'استاد'}</th>
                    <th className="py-2.5 px-3 text-start">{t('PaidAmount')}</th>
                    <th className="py-2.5 px-3 text-start">{t('Date')}</th>
                    <th className="py-2.5 px-3 text-end">{t('Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {pendingHandovers.map((f) => (
                    <tr key={f.id}>
                      <td className="py-2.5 px-3 font-mono font-bold text-teal-600">{f.receiptNo}</td>
                      <td className="py-2.5 px-3 font-bold">{f.studentName} ({f.admissionNo})</td>
                      <td className="py-2.5 px-3">{f.collectedByTeacherName || 'Teacher'}</td>
                      <td className="py-2.5 px-3 font-bold text-emerald-700">{formatCurrency(f.amountPaid)}</td>
                      <td className="py-2.5 px-3">{f.paymentDate}</td>
                      <td className="py-2.5 px-3 text-end">
                        <button
                          onClick={() => {
                            dataService.depositTeacherFees(f.id);
                            setHandoverTick((t) => t + 1);
                            showToast(true, language === 'en' ? `Verified handover ${f.receiptNo}` : `رسید ${f.receiptNo} تصدیق ہو گئی`);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                        >
                          {language === 'en' ? 'Verify' : 'تصدیق کریں'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : activeFeeTab === 'paid' ? (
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
                  <th className="py-3 px-3 text-start">{language === 'en' ? 'Tuition' : 'ٹیوشن فیس'}</th>
                  <th className="py-3 px-3 text-start">{language === 'en' ? 'Concession' : 'رعایت'}</th>
                  <th className="py-3 px-3 text-start">{language === 'en' ? 'Net Due Amount' : 'خالص واجب الادا'}</th>
                  <th className="py-3 px-3 text-start">{language === 'en' ? 'Status' : 'حیثیت'}</th>
                  <th className="py-3 px-4 text-end">{language === 'en' ? '1-Click Action' : 'فوری کارروائی'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {pendingRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-stone-400">
                      {language === 'en'
                        ? 'Alhamdulillah! All student fees have been collected for this month.'
                        : 'الحمد للہ! اس ماہ کے تمام طلباء کی فیسیں وصول ہو چکی ہیں۔'}
                    </td>
                  </tr>
                ) : (
                  pendingRows.map((row) => {
                    const { student, grossFee, discountedTuition, transportFee, creditApplied, concessionPct, concessionReason, netDue, paidAmount, remainingBalance } = row;
                    const sName = language === 'en' ? student.fullName : (student.fullNameUrdu || student.fullName);
                    const waChallanText = `محترم سرپرست! طالب علم ${sName} (داخلہ نمبر: ${student.admissionNo}) کی ماہ ${selectedMonth}/${selectedYear} کی اسکول فیس بقایا مبلغ ${formatCurrency(
                      remainingBalance
                    )} واجب الادا ہے۔ برائے مہربانی اسکول دفتر میں جمع کروا کر رسید حاصل فرمائیں۔ شکریہ، ${schoolDisplayName}۔`;
                    const phone = student.whatsapp || student.guardianPhone || student.phone || '';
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
                            {language === 'en' ? student.fatherName : (student.fatherNameUrdu || student.fatherName)}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-stone-600 dark:text-stone-300 font-medium">
                          {formatCurrency(discountedTuition)}
                          {grossFee !== discountedTuition && (
                            <span className="block text-[10px] text-stone-400 line-through">{formatCurrency(grossFee)}</span>
                          )}
                          {transportFee > 0 && (
                            <span className="block text-[10px] text-teal-600 font-bold">
                              {language === 'en' ? `+ Transport ${formatCurrency(transportFee)}` : `+ ٹرانسپورٹ ${formatCurrency(transportFee)}`}
                            </span>
                          )}
                          {creditApplied > 0 && (
                            <span className="block text-[10px] text-emerald-600 font-bold">
                              {language === 'en' ? `Advance credit −${formatCurrency(creditApplied)}` : `ایڈوانس کریڈٹ −${formatCurrency(creditApplied)}`}
                            </span>
                          )}
                          {paidAmount > 0 && (
                            <span className="block text-[10px] text-emerald-600 font-bold">
                              {language === 'en' ? `Paid: ${formatCurrency(paidAmount)}` : `وصول: ${formatCurrency(paidAmount)}`}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          {concessionPct > 0 ? (
                            <span className="text-emerald-600 font-bold">
                              {concessionPct}% {concessionReason ? `(${concessionReason})` : ''}
                            </span>
                          ) : (
                            <span className="text-stone-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-black text-rose-600 dark:text-rose-400 text-sm">
                          {formatCurrency(remainingBalance)}
                        </td>
                        <td className="py-3 px-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${paidAmount > 0 ? 'bg-orange-100 dark:bg-orange-950 text-orange-800 dark:text-orange-300' : 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'}`}>
                            {paidAmount > 0 ? (language === 'en' ? 'Partial Balance' : 'جزوی بقایا') : (language === 'en' ? 'Pending Due' : 'واجب الادا')}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-end">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => openBankChallan(row)}
                              title="3-Part Bank Challan"
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/60 dark:hover:bg-sky-900 text-sky-700 dark:text-sky-300 font-semibold text-xs transition-colors cursor-pointer"
                            >
                              <Printer className="h-3.5 w-3.5" />
                              {language === 'en' ? '3-Part Challan' : '3-پارٹ چالان'}
                            </button>

                            {waLink ? (
                              <a
                                href={waLink}
                                target="_blank"
                                rel="noreferrer"
                                title="WhatsApp چالان بھیجیں"
                                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-green-50 hover:bg-green-100 dark:bg-green-950/60 dark:hover:bg-green-900 text-green-700 dark:text-green-300 font-semibold text-xs transition-colors cursor-pointer"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                {language === 'en' ? 'WhatsApp' : 'واٹس ایپ'}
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
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-lg overflow-y-auto max-h-[92dvh] border border-stone-200 dark:border-stone-800 my-auto">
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
                  {students.map((s) => {
                    const eff = dataService.getStudentEffectiveFeeDetails(s, selectedMonth, selectedYear, students, fees);
                    const adv = eff.advanceCreditAvailable;
                    return (
                      <option key={s.id} value={s.id}>
                        {language === 'en' ? s.fullName : (s.fullNameUrdu || s.fullName)} ({s.admissionNo}) — {language === 'en' ? 'Net Due' : 'واجب الادا'}: {formatCurrency(eff.remainingBalance)}
                        {eff.concessionPct > 0 ? ` (${eff.concessionPct}% Off Net: ${formatCurrency(eff.netDue)})` : ''}
                        {adv > 0 ? ` · Credit: ${formatCurrency(adv)}` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              {selectedStudent && selectedFeeInfo && (selectedFeeInfo.concessionPct > 0 || selectedFeeInfo.paidAmount > 0 || selectedFeeInfo.remainingBalance === 0 || selectedFeeInfo.advanceCreditAvailable > 0 || Number(selectedStudent.advanceCredit || 0) > 0) && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 space-y-1">
                  {selectedFeeInfo.concessionPct > 0 && (
                    <div>
                      <span className="font-bold">{t('ConcessionScholarship')}: </span>
                      {selectedFeeInfo.concessionPct}% ({selectedFeeInfo.concessionReason || 'Concession'})
                    </div>
                  )}
                  <div className="flex flex-wrap justify-between gap-2">
                    <span>{language === 'en' ? 'Tuition' : 'ٹیوشن'}: {formatCurrency(selectedFeeInfo.discountedTuition)}</span>
                    {selectedFeeInfo.transportFee > 0 && (
                      <span>{language === 'en' ? 'Transport' : 'ٹرانسپورٹ'}: {formatCurrency(selectedFeeInfo.transportFee)}</span>
                    )}
                    {selectedFeeInfo.creditApplied > 0 && (
                      <span className="text-indigo-700 dark:text-indigo-300">
                        {language === 'en' ? 'Credit Applied' : 'کریڈٹ لاگو'}: −{formatCurrency(selectedFeeInfo.creditApplied)}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 font-bold">
                    <span>{language === 'en' ? 'Net Payable' : 'قابل ادا رقم'}: {formatCurrency(selectedFeeInfo.netDue)}</span>
                    <span>{language === 'en' ? 'Paid Earlier' : 'سابقہ ادا'}: {formatCurrency(selectedFeeInfo.paidAmount)}</span>
                    <span className={selectedFeeInfo.remainingBalance > 0 ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'}>
                      {language === 'en' ? 'Remaining' : 'بقایا'}: {formatCurrency(selectedFeeInfo.remainingBalance)}
                    </span>
                  </div>
                  {selectedFeeInfo.advanceCreditAvailable > 0 && (
                    <div className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                      {language === 'en' ? 'Advance Credit available:' : 'موجود پیشگی کریڈٹ:'} {formatCurrency(selectedFeeInfo.advanceCreditAvailable)}
                      {selectedFeeInfo.creditAvailableNow > 0 && (
                        <span className="font-semibold"> ({language === 'en' ? 'applied to this bill' : 'اس بل میں لاگو'}: −{formatCurrency(selectedFeeInfo.creditAvailableNow)})</span>
                      )}
                    </div>
                  )}
                  {selectedFeeInfo.remainingBalance <= 0 && (
                    <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                      {language === 'en' ? '✅ Current month fee is already settled (Rs. 0 remaining).' : '✅ اس ماہ کی فیس مکمل ادا ہو چکی ہے۔'}
                    </div>
                  )}
                </div>
              )}

              {selectedStudent && selectedFeeInfo && (selectedFeeInfo.remainingBalance <= 0 || formAmount > selectedFeeInfo.remainingBalance) && (
                <label className="flex items-center gap-2 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 px-3 py-2 rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowAdvanceCredit}
                    onChange={(e) => setAllowAdvanceCredit(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    {language === 'en'
                      ? 'Record excess / payment above balance as Advance Wallet Credit'
                      : 'اضافی رقم کو پیشگی کریڈٹ (Advance Credit) میں محفوظ کریں'}
                  </span>
                </label>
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

      {/* 3-Part Bank Fee Challan Print Modal — Round-14: portalled to
          document.body. Inside the page tree, an ancestor transform
          (page-transition wrapper) becomes the containing block for
          position:fixed, anchoring the modal to the scrolled document
          so its header opens above the viewport. The portal escapes
          every transformed ancestor: fixed inset-0 always means the
          viewport, header visible on open at any scroll position. */}
      {challanModalStudent && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs print:bg-white print:p-0 print:items-start">
          <div className="bg-white text-stone-900 rounded-2xl shadow-2xl w-full max-w-5xl p-6 space-y-4 max-h-[92vh] overflow-y-auto print:shadow-none print:max-w-none print:max-h-none print:overflow-visible">
            <div className="flex items-center justify-between border-b pb-3 no-print">
              <h3 className="text-base font-black">
                {language === 'en' ? '3-Part Bank Fee Challan' : 'بینک فیس چالان (تین نقول)'} — {challanModalStudent.challanNo}
              </h3>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="h-4 w-4" />
                  {language === 'en' ? 'Print 3-Part Challan' : 'چالان پرنٹ کریں'}
                </button>
                <button
                  type="button"
                  onClick={() => setChallanModalStudent(null)}
                  className="px-3 py-2 rounded-xl bg-stone-200 dark:bg-stone-700 text-stone-800 dark:text-stone-100 text-xs font-bold cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 print:grid-cols-3">
              {[
                { key: 'bank', title: 'Bank Copy' },
                { key: 'school', title: 'School / Office Copy' },
                { key: 'student', title: 'Student / Parent Copy' },
              ].map((copy) => {
                const clsName = classes.find((c) => c.id === challanModalStudent.student.classId)?.name || challanModalStudent.student.className || '—';
                return (
                  <div key={copy.key} className="border-2 border-dashed border-stone-400 rounded-xl p-3.5 text-[11px] space-y-2.5 bg-white">
                    <div className="text-center border-b border-stone-300 pb-2">
                      <div className="preserve-dark text-[10px] font-black uppercase tracking-wider px-2 py-0.5 bg-stone-900 text-white rounded inline-block mb-1">
                        {copy.title}
                      </div>
                      {settings.logoUrl && (
                        <img
                          src={settings.logoUrl}
                          alt="School Logo"
                          className="mx-auto object-contain mb-1"
                          style={{ height: `${Math.round(36 * ((settings.logoScale || 100) / 100))}px`, maxWidth: '120px' }}
                        />
                      )}
                      <h4 className="font-black text-sm">{schoolDisplayName}</h4>
                      {settings.phonePrimary && (
                        <p className="text-[10px] font-mono text-stone-600">Tel: {settings.phonePrimary}</p>
                      )}
                      <p className="text-[10px] text-stone-600">{challanCfg.bankName} {challanCfg.accountNumber ? `• A/C: ${challanCfg.accountNumber}` : ''}</p>
                      <p className="text-[10px] font-mono text-stone-700">Challan #: {challanModalStudent.challanNo}</p>
                    </div>
                    <div className="space-y-1 text-[11px]">
                      <div className="flex justify-between"><span>Student:</span><strong>{challanModalStudent.student.fullName}</strong></div>
                      <div className="flex justify-between"><span>Father:</span><strong>{challanModalStudent.student.fatherName}</strong></div>
                      <div className="flex justify-between"><span>Adm No / Class:</span><strong>{challanModalStudent.student.admissionNo} ({clsName})</strong></div>
                      <div className="flex justify-between"><span>Period:</span><strong>{selectedMonth}/{selectedYear}</strong></div>
                      <div className="flex justify-between"><span>Due Date:</span><strong>{selectedYear}-{String(selectedMonth).padStart(2, '0')}-{String(challanCfg.dueDayOfMonth || 10).padStart(2, '0')}</strong></div>
                    </div>
                    <table className="w-full border-t border-b border-stone-300 text-[11px]">
                      <tbody>
                        <tr><td className="py-1">Tuition Fee</td><td className="py-1 text-end font-mono">{formatCurrency(challanModalStudent.grossFee)}</td></tr>
                        {challanModalStudent.concessionPct > 0 && (
                          <tr className="text-emerald-700">
                            <td className="py-1">Concession ({challanModalStudent.concessionPct}%)</td>
                            <td className="py-1 text-end font-mono">-{formatCurrency(challanModalStudent.grossFee - challanModalStudent.discountedTuition)}</td>
                          </tr>
                        )}
                        {challanModalStudent.transportFee > 0 && (
                          <tr>
                            <td className="py-1">Transport Fee</td>
                            <td className="py-1 text-end font-mono">+{formatCurrency(challanModalStudent.transportFee)}</td>
                          </tr>
                        )}
                        {challanModalStudent.creditApplied > 0 && (
                          <tr className="text-indigo-700">
                            <td className="py-1">Advance Credit</td>
                            <td className="py-1 text-end font-mono">-{formatCurrency(challanModalStudent.creditApplied)}</td>
                          </tr>
                        )}
                        <tr className="font-bold border-t border-stone-200">
                          <td className="py-1">Net Payable</td>
                          <td className="py-1 text-end font-mono">{formatCurrency(challanModalStudent.netDue)}</td>
                        </tr>
                        {challanModalStudent.paidAmount > 0 && (
                          <tr className="text-sky-700">
                            <td className="py-1">Already Paid</td>
                            <td className="py-1 text-end font-mono">-{formatCurrency(challanModalStudent.paidAmount)}</td>
                          </tr>
                        )}
                        <tr className="font-black border-t border-stone-300 bg-stone-50">
                          <td className="py-1.5">Payable Balance</td>
                          <td className="py-1.5 text-end font-mono text-sm">{formatCurrency(challanModalStudent.remainingBalance)}</td>
                        </tr>
                      </tbody>
                    </table>
                    <div className="pt-4 flex justify-between text-[9px] text-stone-500">
                      <span>Depositor Sign</span>
                      <span>Bank Officer Stamp</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
