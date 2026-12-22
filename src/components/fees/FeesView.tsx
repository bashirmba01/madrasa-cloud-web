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
import { InlineAdd } from '../common/InlineAdd';
import { campusNameFor } from '../../services/campus';
import {
  resolveFeePeriod,
  computePeriodLateFine,
  feeDueDateIso,
  buildReceiptLines,
  ReceiptLines,
} from '../../services/feeEngine';
import { formatCurrency, generateReceiptNo, createWhatsAppLink, getLocalTodayIso } from '../../utils/formatters';
import { shouldAutoSendFeeReceived, buildFeeReceivedParams, feeReceivedBodyText } from '../../services/whatsapp';
import { useLanguage } from '../../context/LanguageContext';
import { SlipHeader } from '../print/SlipHeader';
import { EmptyState } from '../common/EmptyState';

const MONTH_NAMES = [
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
];
const MONTH_NAMES_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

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
  // Round-15 D3: Fees opens on the current month (local date). The last
  // selected period is restored within the same browser session only
  // (sessionStorage) — the old localStorage copy pinned the view to a
  // stale January 2026 across sessions.
  const [initialPeriod] = useState(() => {
    try {
      return resolveFeePeriod(JSON.parse(sessionStorage.getItem('mba_fees_period') || 'null'));
    } catch {
      return resolveFeePeriod(null);
    }
  });
  const [selectedMonth, setSelectedMonthState] = useState<number>(initialPeriod.month);
  const [selectedYear, setSelectedYearState] = useState<number>(initialPeriod.year);
  const setSelectedMonth = (m: number) => {
    setSelectedMonthState(m);
    try { sessionStorage.setItem('mba_fees_period', JSON.stringify({ month: m, year: selectedYear })); } catch {}
  };
  const setSelectedYear = (y: number) => {
    setSelectedYearState(y);
    try { sessionStorage.setItem('mba_fees_period', JSON.stringify({ month: selectedMonth, year: y })); } catch {}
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
    lateFine: number;
    daysOverdue: number;
    dueDate: string;
    challanNo: string;
  } | null>(null);
  const [expandedReceiptId, setExpandedReceiptId] = useState<number | null>(null);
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

  // Round-15 D6: late fine from the existing challan settings
  // (lateFeeFinePerDay + dueDayOfMonth; cap honoured when configured).
  const lateFineCap = Number((challanCfg as any).lateFeeCap ?? (challanCfg as any).lateFeeFineCap) || undefined;
  const lateFineFor = (month: number, year: number, outstandingBeforeFine: number, asOf?: string) =>
    computePeriodLateFine({
      periodMonth: month,
      periodYear: year,
      dueDayOfMonth: challanCfg.dueDayOfMonth || 10,
      ratePerDay: challanCfg.lateFeeFinePerDay || 0,
      cap: lateFineCap,
      asOf: asOf || getLocalTodayIso(),
      outstandingBeforeFine,
    });

  const periodLabel = `${language === 'en' ? MONTH_NAMES_EN[selectedMonth - 1] : MONTH_NAMES[selectedMonth - 1]} ${selectedYear}`;
  const yearOptions = Array.from(
    new Set([initialPeriod.year - 1, initialPeriod.year, initialPeriod.year + 1, selectedYear])
  ).sort((a, b) => a - b);

  // Round-15 D7: receipt lines for one fee record, built from the live
  // effective fee details of its period so the receipt math matches
  // Pending exactly (gross, concession, credit, late fine, net, paid,
  // balance). Falls back to the record's own fields when the student
  // record is gone.
  const receiptLinesForFee = (fee: StudentFee): ReceiptLines => {
    const student = students.find((s) => s.id === fee.studentId);
    const paidNow = Math.max(0, Number(fee.amountPaid) || 0);
    if (student) {
      const info = dataService.getStudentEffectiveFeeDetails(student, fee.periodMonth, fee.periodYear, students, fees);
      // Previously Paid = tuition cash on records BEFORE this receipt
      // (date/id order) — later payments must not rewrite old receipts.
      const feeDate = fee.paymentDate || '';
      const previouslyPaid = fees
        .filter(
          (f) =>
            f.studentId === fee.studentId &&
            f.periodMonth === fee.periodMonth &&
            f.periodYear === fee.periodYear &&
            ((f.paymentDate || '') < feeDate || ((f.paymentDate || '') === feeDate && f.id < fee.id))
        )
        .reduce((sum, f) => sum + Math.max(0, (Number(f.amountPaid) || 0) - (Number(f.lateFinePaid) || 0)), 0);
      const fine = lateFineFor(
        fee.periodMonth,
        fee.periodYear,
        Math.max(0, info.netDue - previouslyPaid),
        fee.paymentDate || getLocalTodayIso()
      );
      return buildReceiptLines({
        grossFee: info.grossFee,
        concessionPct: info.concessionPct,
        transportFee: info.transportFee,
        creditApplied: info.creditApplied,
        lateFine: fine.lateFine,
        previouslyPaid,
        paidNow,
      });
    }
    // Round-17: fallback (student record gone) must still carry the
    // late fine — assessed on the record, or earned by paying after
    // the due date (same rule as the live path).
    const recordFine = Math.max(fee.lateFine || 0, fee.lateFineAssessed || 0, fee.lateFinePaid || 0);
    const netBeforeFine = Math.round((fee.monthlyFee || 0) * (1 - (fee.concessionPct || 0) / 100)) - (fee.creditApplied || 0);
    const settledFine = lateFineFor(
      fee.periodMonth,
      fee.periodYear,
      Math.max(0, netBeforeFine - (fee.previouslyPaid || 0)),
      fee.paymentDate || getLocalTodayIso()
    ).lateFine;
    return buildReceiptLines({
      grossFee: fee.monthlyFee || 0,
      concessionPct: fee.concessionPct || 0,
      creditApplied: fee.creditApplied || 0,
      lateFine: Math.max(recordFine, settledFine),
      previouslyPaid: fee.previouslyPaid || 0,
      paidNow,
    });
  };

  const receiptLineLabel = (key: string): string => {
    const en: Record<string, string> = {
      gross: 'Gross Fee',
      concession: 'Concession',
      transport: 'Transport Fee',
      advanceCredit: 'Advance Credit',
      lateFine: 'Late Fine',
      net: 'Net Payable',
      previouslyPaid: 'Previously Paid',
      paid: 'Paid',
      balance: 'Balance',
    };
    const ur: Record<string, string> = {
      gross: 'کل فیس',
      concession: 'رعایت',
      transport: 'ٹرانسپورٹ فیس',
      advanceCredit: 'ایڈوانس کریڈٹ',
      lateFine: 'لیٹ فائن',
      net: 'قابل ادا رقم',
      previouslyPaid: 'سابقہ ادا',
      paid: 'وصول شدہ',
      balance: 'بقایا بیلنس',
    };
    return (language === 'en' ? en : ur)[key] || key;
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
  // Round-15 D6/D3: the Collect dialog works on the currently selected
  // period (current month by default) and its total includes the late
  // fine, exactly like the challan and Pending.
  const selectedFine = selectedFeeInfo
    ? { dueDate: feeDueDateIso(selectedMonth, selectedYear, challanCfg.dueDayOfMonth || 10), daysOverdue: selectedFeeInfo.daysOverdue, lateFine: selectedFeeInfo.lateFine }
    : { dueDate: '', daysOverdue: 0, lateFine: 0 };
  const selectedRemainingWithFine = selectedFeeInfo
    ? selectedFeeInfo.remainingBalance + selectedFine.lateFine
    : 0;
  const selectedNetWithFine = selectedFeeInfo ? selectedFeeInfo.netDue + selectedFine.lateFine : 0;

  const handleOpenCollect = (studentId?: number) => {
    setAllowAdvanceCredit(false);
    const targetStudent = students.find((s) => s.id === (studentId || formStudentId)) || students[0];
    if (targetStudent) {
      setFormStudentId(targetStudent.id);
      const info = dataService.getStudentEffectiveFeeDetails(targetStudent, selectedMonth, selectedYear, students, fees);
      const fine = { dueDate: feeDueDateIso(selectedMonth, selectedYear, challanCfg.dueDayOfMonth || 10), daysOverdue: info.daysOverdue, lateFine: info.lateFine }; // Round-17: settlement-aware fine from eff
      const due = info.remainingBalance + fine.lateFine;
      setFormAmount(due > 0 ? due : 0);
    }
    setIsModalOpen(true);
  };

  const handleStudentChange = (id: number) => {
    setAllowAdvanceCredit(false);
    setFormStudentId(id);
    const target = students.find((s) => s.id === id);
    if (target) {
      const info = dataService.getStudentEffectiveFeeDetails(target, selectedMonth, selectedYear, students, fees);
      const fine = { dueDate: feeDueDateIso(selectedMonth, selectedYear, challanCfg.dueDayOfMonth || 10), daysOverdue: info.daysOverdue, lateFine: info.lateFine }; // Round-17: settlement-aware fine from eff
      const due = info.remainingBalance + fine.lateFine;
      setFormAmount(due > 0 ? due : 0);
    }
  };

  // Period change inside Collect must recalc the prefill (was stale).
  const recalcCollectAmount = (month: number, year: number) => {
    const target = students.find((s) => s.id === formStudentId);
    if (!target) return;
    const info = dataService.getStudentEffectiveFeeDetails(target, month, year, students, fees);
    const due = info.remainingBalance + info.lateFine;
    setFormAmount(due > 0 ? due : 0);
  };

  const collectSubmittingRef = React.useRef(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (collectSubmittingRef.current) return; // double-click = double record
    if (!selectedStudent) return;
    collectSubmittingRef.current = true;
    setTimeout(() => { collectSubmittingRef.current = false; }, 1500);
    if (!formAmount || formAmount <= 0 || Number.isNaN(formAmount)) {
      showToast(false, language === 'en' ? 'Please enter a valid positive payment amount.' : 'براہ کرم درست فیس رقم درج کریں۔');
      return;
    }

    const info = dataService.getStudentEffectiveFeeDetails(selectedStudent, selectedMonth, selectedYear, students, fees);
    // Round-15 D6: Collect total = remaining balance + late fine, the
    // same total the challan and Pending show.
    const fine = { dueDate: feeDueDateIso(selectedMonth, selectedYear, challanCfg.dueDayOfMonth || 10), daysOverdue: info.daysOverdue, lateFine: info.lateFine }; // Round-17: settlement-aware fine from eff
    const remainingWithFine = info.remainingBalance + fine.lateFine;
    if (remainingWithFine <= 0 && !allowAdvanceCredit) {
      showToast(
        false,
        language === 'en'
          ? `This month balance is already ${formatCurrency(0)}. Check "Record as Advance Credit" below to deposit credit for future months.`
          : 'اس ماہ کا بقایا پہلے ہی صفر ہے۔ پیشگی کریڈٹ جمع کرنے کے لیے نیچے Advance Credit منتخب کریں۔'
      );
      return;
    }
    if (remainingWithFine > 0 && formAmount > remainingWithFine && !allowAdvanceCredit) {
      showToast(
        false,
        language === 'en'
          ? `Amount cannot exceed remaining balance (${formatCurrency(remainingWithFine)}) unless Advance Credit is checked.`
          : `رقم بقایا بیلنس (${formatCurrency(remainingWithFine)}) سے زیادہ نہیں ہو سکتی۔`
      );
      return;
    }

    const excessCredit = Math.max(0, formAmount - remainingWithFine);
    const appliedTowardMonth = Math.min(formAmount, remainingWithFine);
    const receiptNo = generateReceiptNo('FEE');
    const newRemaining = Math.max(0, remainingWithFine - appliedTowardMonth);
    const fineNote =
      fine.lateFine > 0
        ? `Late Fine: ${formatCurrency(fine.lateFine)} (${fine.daysOverdue} days × ${formatCurrency(challanCfg.lateFeeFinePerDay || 0)})`
        : '';
    onAddFee({
      studentId: selectedStudent.id,
      studentName: selectedStudent.fullNameUrdu || selectedStudent.fullName,
      admissionNo: selectedStudent.admissionNo,
      periodYear: selectedYear,
      periodMonth: selectedMonth,
      monthlyFee: selectedStudent.monthlyFee,
      concessionPct: info.concessionPct,
      concessionReason: info.concessionReason,
      netDue: info.netDue + fine.lateFine,
      previouslyPaid: info.paidAmount,
      remainingBalance: newRemaining,
      amountPaid: formAmount,
      paymentDate: getLocalTodayIso(),
      paymentMethod: formMethod,
      receiptNo,
      notes: [
        formNotes,
        fineNote,
        excessCredit > 0 ? `Advance Credit Added: ${formatCurrency(excessCredit)}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
    });

    setIsModalOpen(false);
    showToast(
      true,
      language === 'en'
        ? `Fee saved (${receiptNo}). Remaining balance: ${formatCurrency(newRemaining)}${excessCredit > 0 ? ` · Advance Credit +${formatCurrency(excessCredit)}` : ''}`
        : `فیس محفوظ ہو گئی (${receiptNo})۔ بقایا رقم: ${formatCurrency(newRemaining)}`
    );

    // WhatsApp fee_received auto-send: only after the fee save above
    // succeeded, and only when WhatsApp is live AND the per-event
    // auto toggle is ON (Settings → WhatsApp Alerts, default OFF).
    // A WhatsApp failure never affects the saved fee — it is logged
    // and reported in the toast.
    const waSettings = dataService.getSettings();
    if (shouldAutoSendFeeReceived(waSettings)) {
      const waPhone = selectedStudent.guardianPhone || selectedStudent.whatsapp || selectedStudent.phone || '';
      const waParams = buildFeeReceivedParams({
        parentName: selectedStudent.fatherName,
        studentName: selectedStudent.fullName,
        month: selectedMonth,
        year: selectedYear,
        amount: formAmount,
        schoolName: waSettings.schoolNameEn || waSettings.madrasaNameEn || schoolDisplayName,
        receiptNo,
      });
      void dataService
        .sendWhatsAppAlert(waPhone, feeReceivedBodyText(waParams), { kind: 'fee_received', params: waParams })
        .then((result) => {
          showToast(
            result.ok,
            result.ok
              ? (language === 'en'
                  ? `Fee saved (${receiptNo}). WhatsApp fee receipt sent to parent.`
                  : `فیس محفوظ ہو گئی (${receiptNo})۔ والدین کو WhatsApp رسید بھیج دی گئی۔`)
              : (language === 'en'
                  ? `Fee saved (${receiptNo}). WhatsApp receipt failed: ${result.error || 'unknown error'}`
                  : `فیس محفوظ ہو گئی (${receiptNo})۔ WhatsApp رسید نہیں گئی: ${result.error || 'unknown error'}`)
          );
        })
        .catch(() => {
          /* sendWhatsAppAlert resolves with ok:false on failure; a
             rejection here must never surface as a fee-save error. */
        });
    }
  };

  // Filter fees
  const filteredFees = fees.filter((f) => {
    const matchesPeriod = f.periodMonth === selectedMonth && f.periodYear === selectedYear;
    const matchesSearch =
      !search ||
      (f.studentName && f.studentName.toLowerCase().includes(search.toLowerCase())) ||
      (f.admissionNo && f.admissionNo.toLowerCase().includes(search.toLowerCase())) ||
      (f.receiptNo && f.receiptNo.toLowerCase().includes(search.toLowerCase()));
    return matchesPeriod && matchesSearch;
  });

  // KPI is a period total — search must not change it.
  const totalCollected = fees
    .filter((f) => f.periodMonth === selectedMonth && f.periodYear === selectedYear)
    .reduce((sum, f) => sum + f.amountPaid, 0);

  // Unpaid & Partially-Paid Students Calculation using unified concession + partial-balance engine
  // Round-15 D6: each pending row carries its late fine; Net Payable and
  // the remaining balance include it everywhere (table, KPI, challan,
  // WhatsApp, Collect).
  const pendingRows = students
    .filter((s) => s.status !== 'Graduated' && s.status !== 'LeftMadrasa')
    .map((s) => {
      const info = dataService.getStudentEffectiveFeeDetails(s, selectedMonth, selectedYear, students, fees);
      const fine = { dueDate: feeDueDateIso(selectedMonth, selectedYear, challanCfg.dueDayOfMonth || 10), daysOverdue: info.daysOverdue, lateFine: info.lateFine }; // Round-17: settlement-aware fine from eff
      return {
        student: s,
        ...info,
        lateFine: fine.lateFine,
        daysOverdue: fine.daysOverdue,
        dueDate: fine.dueDate,
        netDueWithFine: info.netDue + fine.lateFine,
        remainingWithFine: info.remainingBalance + fine.lateFine,
      };
    })
    .filter((row) => row.remainingWithFine > 0)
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
  const totalPendingAmount = pendingRows.reduce((sum, r) => sum + r.remainingWithFine, 0);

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
    lateFine: number;
    daysOverdue: number;
    dueDate: string;
    netDueWithFine: number;
    remainingWithFine: number;
  }) => {
    setChallanModalStudent({
      student: row.student,
      grossFee: row.grossFee,
      discountedTuition: row.discountedTuition,
      transportFee: row.transportFee,
      creditApplied: row.creditApplied,
      concessionPct: row.concessionPct,
      concessionReason: row.concessionReason,
      // Challan Net Payable / Payable Balance include the late fine (D6).
      netDue: row.netDueWithFine,
      paidAmount: row.paidAmount,
      remainingBalance: row.remainingWithFine,
      lateFine: row.lateFine,
      daysOverdue: row.daysOverdue,
      dueDate: row.dueDate,
      challanNo: `CHL-${selectedYear}${String(selectedMonth).padStart(2, '0')}-${row.student.admissionNo.replace(/[^A-Z0-9]/gi, '')}`,
    });
  };

  return (
    <div className="space-y-6 pb-40">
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
            type="search"
            autoFocus
            aria-label={t('Search')}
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
            {MONTH_NAMES.map((m, idx) => (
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
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Paid KPI — Round-15 D22: both KPI banners name the same
            selected period the same way ("Collected · December 2026" /
            "Pending · December 2026"), matching the tables below. */}
        <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/10 to-teal-500/10 border border-emerald-500/20 flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              {language === 'en' ? `Total Collected · ${periodLabel}` : `کل وصول شدہ · ${periodLabel}`}:
            </span>
            <p className="text-2xl font-black text-emerald-950 dark:text-emerald-100 mt-0.5 tabular-nums">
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
              {language === 'en' ? `Total Pending · ${periodLabel}` : `کل بقایا · ${periodLabel}`}:
            </span>
            <p className="text-2xl font-black text-amber-950 dark:text-amber-100 mt-0.5 tabular-nums">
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
      <div className="tab-scroll border-b border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 rounded-2xl p-2 gap-2 shadow-xs">
        <button
          onClick={() => setActiveFeeTab('paid')}
          className={`flex-1 py-2.5 px-3 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer ${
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
          className={`flex-1 py-2.5 px-3 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer ${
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
          className={`flex-1 py-2.5 px-3 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer ${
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
            <EmptyState
              compact
              title={language === 'en' ? 'No pending handovers' : 'کوئی زیرِ التواء حوالگی نہیں'}
              description={language === 'en' ? 'Teacher fee handovers awaiting verification will appear here.' : 'تصدیق کے منتظر اساتذہ کی فیس حوالگیاں یہاں ظاہر ہوں گی۔'}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-xs text-start border-collapse sticky-first-col sticky-last-col table-sticky-head table-row-hover">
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
                      <td className="py-2.5 px-3 font-bold text-emerald-700 tabular-nums">{formatCurrency(f.amountPaid)}</td>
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
            <table className="w-full min-w-[720px] text-start text-xs border-collapse sticky-first-col sticky-last-col table-sticky-head table-row-hover">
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
                    <td colSpan={8} className="p-0"><div className="sticky left-0 w-[calc(100vw-2rem)] sm:w-auto">
                      <EmptyState
                        compact
                        title={language === 'en' ? 'No fee records for this period' : 'اس ماہ کوئی فیس ریکارڈ نہیں'}
                        description={language === 'en' ? 'Collected fees for the selected month will appear here. Try another period or collect a fee from Pending.' : 'منتخب ماہ کی وصول شدہ فیس یہاں ظاہر ہوگی۔ دوسرا ماہ دیکھیں یا زیرِ التواء سے فیس وصول کریں۔'}
                        secondaryLabel={search ? (language === 'en' ? 'Clear search' : 'تلاش صاف کریں') : undefined}
                        onSecondary={search ? () => setSearch('') : undefined}
                      /></div>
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

                    // Round-15 D7: receipt lines from the live fee engine
                    // (gross, concession amount, credit, late fine, net,
                    // paid, balance) — never a bare dash hiding the
                    // concession behind a gross figure.
                    const receipt = receiptLinesForFee(fee);
                    const isExpanded = expandedReceiptId === fee.id;
                    return (
                      <React.Fragment key={fee.id}>
                      <tr
                        className="hover:bg-stone-50/80 dark:hover:bg-stone-800/40 transition-colors"
                      >
                        <td className="py-3 px-4 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                          {fee.receiptNo}
                        </td>
                        <td className="py-3 px-3 font-bold text-stone-900 dark:text-stone-100">
                          {fee.studentName} ({fee.admissionNo})
                        </td>
                        <td className="py-3 px-3 text-stone-600 dark:text-stone-300 font-medium tabular-nums">
                          {formatCurrency(receipt.grossFee)}
                        </td>
                        <td className="py-3 px-3">
                          {receipt.concessionAmount > 0 ? (
                            <span className="text-emerald-600 font-bold tabular-nums">
                              −{formatCurrency(receipt.concessionAmount)}
                              <span className="block text-[10px] font-semibold text-stone-500">
                                {receipt.concessionPct}%{fee.concessionReason ? ` · ${fee.concessionReason}` : ''}
                              </span>
                            </span>
                          ) : (
                            <span className="text-stone-500 tabular-nums">{formatCurrency(0)}</span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-extrabold text-stone-900 dark:text-stone-100 text-sm tabular-nums">
                          {formatCurrency(fee.amountPaid)}
                          <span className="block text-[10px] font-semibold text-stone-500 tabular-nums">
                            {language === 'en' ? 'Net' : 'قابل ادا'}: {formatCurrency(receipt.net)} · {language === 'en' ? 'Balance' : 'بقایا'}: {formatCurrency(receipt.balance)}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-medium text-stone-700 dark:text-stone-300">
                          {fee.paymentMethod || 'Cash'}
                        </td>
                        <td className="py-3 px-3 text-stone-500 font-mono text-[11px]">
                          {fee.paymentDate || '—'}
                        </td>
                        <td className="py-3 px-4 text-end">
                          <div className="flex flex-wrap items-center justify-end gap-2">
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

                            <button
                              onClick={() => setExpandedReceiptId(isExpanded ? null : fee.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 font-semibold text-xs transition-colors cursor-pointer"
                            >
                              {isExpanded
                                ? language === 'en' ? 'Hide Details' : 'تفصیل چھپائیں'
                                : language === 'en' ? 'Receipt Details' : 'رسید کی تفصیل'}
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-emerald-50/50 dark:bg-emerald-950/20">
                          <td colSpan={8} className="py-3 px-4">
                            <div className="max-w-md space-y-1 text-xs">
                              {receipt.lines.map((line) => (
                                <div
                                  key={line.key}
                                  className={`flex justify-between gap-4 tabular-nums ${
                                    line.key === 'net' || line.key === 'balance'
                                      ? 'font-black text-stone-900 dark:text-stone-100 border-t border-stone-300 dark:border-stone-700 pt-1'
                                      : line.key === 'paid'
                                      ? 'font-bold text-emerald-800 dark:text-emerald-300'
                                      : 'text-stone-600 dark:text-stone-300'
                                  }`}
                                >
                                  <span>
                                    {receiptLineLabel(line.key)}
                                    {line.key === 'concession' && receipt.concessionPct > 0 ? ` (${receipt.concessionPct}%)` : ''}
                                  </span>
                                  <span>
                                    {line.amount < 0
                                      ? `−${formatCurrency(Math.abs(line.amount))}`
                                      : line.key === 'transport' || line.key === 'lateFine'
                                      ? `+${formatCurrency(line.amount)}`
                                      : formatCurrency(line.amount)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Pending Challans Table — Round-16: pb-40 bottom spacer so the
           last row scrolls clear of the fixed AI pill (bottom-[140px]). */
        <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 overflow-hidden shadow-xs pb-40">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-start text-xs border-collapse sticky-first-col sticky-last-col table-sticky-head table-row-hover">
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
                    const { student, grossFee, discountedTuition, transportFee, creditApplied, concessionPct, concessionReason, paidAmount, lateFine, daysOverdue, remainingWithFine } = row;
                    const sName = language === 'en' ? student.fullName : (student.fullNameUrdu || student.fullName);
                    const waChallanText = `محترم سرپرست! طالب علم ${sName} (داخلہ نمبر: ${student.admissionNo}) کی ماہ ${selectedMonth}/${selectedYear} کی اسکول فیس بقایا مبلغ ${formatCurrency(
                      remainingWithFine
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
                        <td className="py-3 px-3 text-stone-600 dark:text-stone-300 font-medium tabular-nums">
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
                              {language === 'en' ? `Advance Credit −${formatCurrency(creditApplied)}` : `ایڈوانس کریڈٹ −${formatCurrency(creditApplied)}`}
                            </span>
                          )}
                          {lateFine > 0 && (
                            <span className="block text-[10px] text-rose-600 font-bold">
                              {language === 'en'
                                ? `Late Fine +${formatCurrency(lateFine)} (${daysOverdue} days overdue)`
                                : `لیٹ فائن +${formatCurrency(lateFine)} (${daysOverdue} دن تاخیر)`}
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
                            <span className="text-emerald-600 font-bold tabular-nums">
                              −{formatCurrency(grossFee - discountedTuition)}
                              <span className="block text-[10px] font-semibold text-stone-500">
                                {concessionPct}%{concessionReason ? ` · ${concessionReason}` : ''}
                              </span>
                            </span>
                          ) : (
                            <span className="text-stone-500 tabular-nums">{formatCurrency(0)}</span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-black text-rose-600 dark:text-rose-400 text-sm tabular-nums">
                          {formatCurrency(remainingWithFine)}
                        </td>
                        <td className="py-3 px-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${paidAmount > 0 ? 'bg-orange-100 dark:bg-orange-950 text-orange-800 dark:text-orange-300' : 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'}`}>
                            {paidAmount > 0 ? (language === 'en' ? 'Partial Balance' : 'جزوی بقایا') : (language === 'en' ? 'Pending Due' : 'واجب الادا')}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-end">
                          <div className="flex flex-wrap items-center justify-end gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => openBankChallan(row)}
                              title="3-Part Bank Challan"
                              className="flex items-center gap-1 px-2.5 py-1.5 min-h-[40px] rounded-lg bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/60 dark:hover:bg-sky-900 text-sky-700 dark:text-sky-300 font-semibold text-xs transition-colors cursor-pointer"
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
                                className="flex items-center gap-1 px-2.5 py-1.5 min-h-[40px] rounded-lg bg-green-50 hover:bg-green-100 dark:bg-green-950/60 dark:hover:bg-green-900 text-green-700 dark:text-green-300 font-semibold text-xs transition-colors cursor-pointer"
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
                              className="flex items-center gap-1 px-2.5 py-1.5 min-h-[40px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors cursor-pointer shadow-xs"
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
                aria-label="Close"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {/* Round-15 D3: Collect defaults to the currently selected
                  period (current month on first open) — shown and
                  changeable here, never silently January. */}
              <div className="grid grid-cols-[3fr_2fr] gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {language === 'en' ? 'Fee Month' : 'فیس کا مہینہ'}
                  </label>
                  <select
                    value={selectedMonth}
                    onChange={(e) => { const m = Number(e.target.value); setSelectedMonth(m); recalcCollectAmount(m, selectedYear); }}
                    className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                  >
                    {MONTH_NAMES.map((m, idx) => (
                      <option key={idx + 1} value={idx + 1}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {language === 'en' ? 'Fee Year' : 'فیس کا سال'}
                  </label>
                  <select
                    value={selectedYear}
                    onChange={(e) => { const y = Number(e.target.value); setSelectedYear(y); recalcCollectAmount(selectedMonth, y); }}
                    className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                  >
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                    {t('StudentName')} *
                  </label>
                  <InlineAdd kind="student" label="+ Add New Student" onCreated={(s) => handleStudentChange(s.id)} />
                </div>
                <select
                  value={formStudentId}
                  onChange={(e) => handleStudentChange(Number(e.target.value))}
                  className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                >
                  {students
                    .filter((s) => s.status !== 'Graduated' && s.status !== 'LeftMadrasa')
                    .map((s) => {
                    const eff = dataService.getStudentEffectiveFeeDetails(s, selectedMonth, selectedYear, students, fees);
                    const adv = eff.advanceCreditAvailable;
                    const fine = { dueDate: feeDueDateIso(selectedMonth, selectedYear, challanCfg.dueDayOfMonth || 10), daysOverdue: eff.daysOverdue, lateFine: eff.lateFine }; // Round-17
                    return (
                      <option key={s.id} value={s.id}>
                        {language === 'en' ? s.fullName : (s.fullNameUrdu || s.fullName)} ({s.admissionNo}) — {language === 'en' ? 'Net Due' : 'واجب الادا'}: {formatCurrency(eff.remainingBalance + fine.lateFine)}
                        {eff.concessionPct > 0 ? ` (${eff.concessionPct}% Off · Net: ${formatCurrency(eff.netDue + fine.lateFine)})` : ''}
                        {fine.lateFine > 0 ? ` · Late Fine: ${formatCurrency(fine.lateFine)}` : ''}
                        {adv > 0 ? ` · Credit: ${formatCurrency(adv)}` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Round-15 D6/D7: Collect shows the same receipt lines as
                  the challan and receipt — gross, concession, credit,
                  late fine, net payable, paid earlier, remaining. */}
              {selectedStudent && selectedFeeInfo && (() => {
                const receipt = buildReceiptLines({
                  grossFee: selectedFeeInfo.grossFee,
                  concessionPct: selectedFeeInfo.concessionPct,
                  transportFee: selectedFeeInfo.transportFee,
                  creditApplied: selectedFeeInfo.creditApplied,
                  lateFine: selectedFine.lateFine,
                  previouslyPaid: selectedFeeInfo.paidAmount,
                  paidNow: 0,
                });
                return (
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 space-y-1 tabular-nums [&>div>span:last-child]:shrink-0 [&>div>span:last-child]:whitespace-nowrap">
                    <div className="flex justify-between gap-4">
                      <span>{receiptLineLabel('gross')}</span>
                      <span>{formatCurrency(receipt.grossFee)}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span>
                        {receiptLineLabel('concession')}
                        {receipt.concessionPct > 0 ? ` (${receipt.concessionPct}%${selectedFeeInfo.concessionReason ? ` · ${selectedFeeInfo.concessionReason}` : ''})` : ''}
                      </span>
                      <span>−{formatCurrency(receipt.concessionAmount)}</span>
                    </div>
                    {receipt.transportFee > 0 && (
                      <div className="flex justify-between gap-4">
                        <span>{receiptLineLabel('transport')}</span>
                        <span>+{formatCurrency(receipt.transportFee)}</span>
                      </div>
                    )}
                    {receipt.creditApplied > 0 && (
                      <div className="flex justify-between gap-4 text-indigo-700 dark:text-indigo-300">
                        <span>{receiptLineLabel('advanceCredit')}</span>
                        <span>−{formatCurrency(receipt.creditApplied)}</span>
                      </div>
                    )}
                    {receipt.lateFine > 0 && (
                      <div className="flex justify-between gap-4 text-rose-700 dark:text-rose-300 font-bold">
                        <span>
                          {receiptLineLabel('lateFine')} ({selectedFine.daysOverdue} {language === 'en' ? 'days overdue' : 'دن تاخیر'} · {language === 'en' ? 'Due' : 'آخری تاریخ'} {selectedFine.dueDate})
                        </span>
                        <span>+{formatCurrency(receipt.lateFine)}</span>
                      </div>
                    )}
                    <div className="flex justify-between gap-4 font-black border-t border-emerald-200 dark:border-emerald-800 pt-1">
                      <span>{receiptLineLabel('net')}</span>
                      <span>{formatCurrency(selectedNetWithFine)}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span>{receiptLineLabel('previouslyPaid')}</span>
                      <span>{formatCurrency(selectedFeeInfo.paidAmount)}</span>
                    </div>
                    <div className={`flex justify-between gap-4 font-black ${selectedRemainingWithFine > 0 ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'}`}>
                      <span>{receiptLineLabel('balance')}</span>
                      <span>{formatCurrency(selectedRemainingWithFine)}</span>
                    </div>
                    {selectedFeeInfo.advanceCreditAvailable > 0 && (
                      <div className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                        {language === 'en' ? 'Advance Credit available:' : 'موجود پیشگی کریڈٹ:'} {formatCurrency(selectedFeeInfo.advanceCreditAvailable)}
                        {selectedFeeInfo.creditAvailableNow > 0 && (
                          <span className="font-semibold"> ({language === 'en' ? 'applied to this bill' : 'اس بل میں لاگو'}: −{formatCurrency(selectedFeeInfo.creditAvailableNow)})</span>
                        )}
                      </div>
                    )}
                    {selectedRemainingWithFine <= 0 && (
                      <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        {language === 'en' ? `✅ Fee for ${periodLabel} is already settled (${formatCurrency(0)} remaining).` : '✅ اس ماہ کی فیس مکمل ادا ہو چکی ہے۔'}
                      </div>
                    )}
                  </div>
                );
              })()}

              {selectedStudent && selectedFeeInfo && (selectedRemainingWithFine <= 0 || formAmount > selectedRemainingWithFine) && (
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

              <div className="flex flex-wrap justify-end gap-3 pt-4 border-t border-stone-100 dark:border-stone-800">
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
          <div className="bg-white text-stone-900 rounded-2xl shadow-2xl w-full max-w-5xl p-6 space-y-4 max-h-[92dvh] overflow-y-auto print:shadow-none print:max-w-none print:max-h-none print:overflow-visible">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 no-print">
              <h3 className="text-base font-black">
                {language === 'en' ? '3-Part Bank Fee Challan' : 'بینک فیس چالان (تین نقول)'} — {challanModalStudent.challanNo}
              </h3>
              <div className="flex flex-wrap gap-2 shrink-0">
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
                      <SlipHeader
                        settings={settings}
                        name={schoolDisplayName}
                        baseNamePx={14}
                        baseImagePx={36}
                        maxImageWidthPx={120}
                        nameClassName="text-stone-900"
                      />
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
                      {dataService.getCampuses().filter((c) => c.isActive !== false).length > 1 && (
                        <div className="flex justify-between"><span>Campus:</span><strong>{campusNameFor(dataService.getCampuses(), challanModalStudent.student.campusId)}</strong></div>
                      )}
                      <div className="flex justify-between"><span>Period:</span><strong>{selectedMonth}/{selectedYear}</strong></div>
                      <div className="flex justify-between"><span>Due Date:</span><strong>{challanModalStudent.dueDate}</strong></div>
                    </div>
                    <table className="w-full border-t border-b border-stone-300 text-[11px]">
                      <tbody>
                        <tr><td className="py-1">Tuition Fee</td><td className="py-1 text-end tabular-nums">{formatCurrency(challanModalStudent.grossFee)}</td></tr>
                        {challanModalStudent.concessionPct > 0 && (
                          <tr className="text-emerald-700">
                            <td className="py-1">Concession ({challanModalStudent.concessionPct}%)</td>
                            <td className="py-1 text-end tabular-nums">-{formatCurrency(challanModalStudent.grossFee - challanModalStudent.discountedTuition)}</td>
                          </tr>
                        )}
                        {challanModalStudent.transportFee > 0 && (
                          <tr>
                            <td className="py-1">Transport Fee</td>
                            <td className="py-1 text-end tabular-nums">+{formatCurrency(challanModalStudent.transportFee)}</td>
                          </tr>
                        )}
                        {challanModalStudent.creditApplied > 0 && (
                          <tr className="text-indigo-700">
                            <td className="py-1">Advance Credit</td>
                            <td className="py-1 text-end tabular-nums">-{formatCurrency(challanModalStudent.creditApplied)}</td>
                          </tr>
                        )}
                        {challanModalStudent.lateFine > 0 && (
                          <tr className="text-rose-700 font-bold">
                            <td className="py-1">Late Fine ({challanModalStudent.daysOverdue} days × {formatCurrency(challanCfg.lateFeeFinePerDay || 0)})</td>
                            <td className="py-1 text-end tabular-nums">+{formatCurrency(challanModalStudent.lateFine)}</td>
                          </tr>
                        )}
                        <tr className="font-bold border-t border-stone-200">
                          <td className="py-1">Net Payable</td>
                          <td className="py-1 text-end tabular-nums">{formatCurrency(challanModalStudent.netDue)}</td>
                        </tr>
                        {challanModalStudent.paidAmount > 0 && (
                          <tr className="text-sky-700">
                            <td className="py-1">Already Paid</td>
                            <td className="py-1 text-end tabular-nums">-{formatCurrency(challanModalStudent.paidAmount)}</td>
                          </tr>
                        )}
                        <tr className="font-black border-t border-stone-300 bg-stone-50">
                          <td className="py-1.5">Payable Balance</td>
                          <td className="py-1.5 text-end tabular-nums text-sm">{formatCurrency(challanModalStudent.remainingBalance)}</td>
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
