import React, { useState } from 'react';
import { CreditCard, Plus, Printer, Check, X, Calendar } from 'lucide-react';
import { Teacher, Salary } from '../../types';
import { formatCurrency, generateReceiptNo, getLocalTodayIso } from '../../utils/formatters';
import { useLanguage } from '../../context/LanguageContext';
import { InlineAdd } from '../common/InlineAdd';
import { computeSalaryAmounts, validateSalaryInput, findDuplicateSalary, netForSalary, salaryYearOptions } from '../../services/salaryEngine';

interface SalariesViewProps {
  teachers: Teacher[];
  salaries: Salary[];
  onAddSalary: (salary: Omit<Salary, 'id'>) => void;
  onPrintSlip: (salary: Salary) => void;
}

export const SalariesView: React.FC<SalariesViewProps> = ({
  teachers,
  salaries,
  onAddSalary,
  onPrintSlip,
}) => {
  const { t, language } = useLanguage();
  const [selectedMonth, setSelectedMonth] = useState<number>(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);

  // Form State
  const [teacherId, setTeacherId] = useState<number>(teachers[0]?.id || 1);
  const [basic, setBasic] = useState<number>(35000);
  const [allowances, setAllowances] = useState<number>(0);
  const [deductions, setDeductions] = useState<number>(0);
  const [advanceDeduction, setAdvanceDeduction] = useState<number>(0);
  const [method, setMethod] = useState<string>('Bank Transfer');
  const [salaryError, setSalaryError] = useState<string>('');

  const selectedTeacher = teachers.find((t) => t.id === teacherId);
  // Sweep B: net = basic + allowances − deductions − advance.
  const amounts = computeSalaryAmounts({ basic, allowances, deductions, advanceDeduction });
  const netAmount = amounts.net;
  const yearOptions = salaryYearOptions(new Date().getFullYear(), salaries);

  const handleOpenDisburse = () => {
    const t = teachers[0];
    if (t) {
      setTeacherId(t.id);
      setBasic(t.monthlySalary);
    }
    setAllowances(0);
    setDeductions(0);
    setAdvanceDeduction(0);
    setSalaryError('');
    setIsModalOpen(true);
  };

  const handleTeacherChange = (id: number) => {
    setTeacherId(id);
    const t = teachers.find((x) => x.id === id);
    if (t) {
      setBasic(t.monthlySalary);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSalaryError('');
    if (!selectedTeacher) {
      setSalaryError(language === 'en' ? 'Please select a teacher.' : 'براہ کرم استاد منتخب کریں۔');
      return;
    }
    // Sweep B: components finite >= 0, deductions + advance <= gross,
    // and the same teacher cannot be paid twice for one month.
    const validation = validateSalaryInput({
      basic,
      allowances,
      deductions,
      advanceDeduction,
      periodMonth: selectedMonth,
      periodYear: selectedYear,
    });
    if (!validation.ok) {
      setSalaryError(validation.errors[0]);
      return;
    }
    const duplicate = findDuplicateSalary(salaries, selectedTeacher.id, selectedMonth, selectedYear);
    if (duplicate) {
      setSalaryError(
        language === 'en'
          ? `Salary already disbursed for ${selectedTeacher.fullName} for ${selectedMonth}/${selectedYear} (Slip ${duplicate.slipNo}).`
          : `${selectedTeacher.fullNameUrdu || selectedTeacher.fullName} کی ${selectedMonth}/${selectedYear} کی تنخواہ پہلے ہی ادا ہو چکی ہے (سلپ ${duplicate.slipNo})۔`
      );
      return;
    }

    const slipNo = generateReceiptNo('SLP');
    try {
      onAddSalary({
        teacherId: selectedTeacher.id,
        teacherName: selectedTeacher.fullNameUrdu || selectedTeacher.fullName,
        employeeNo: selectedTeacher.employeeNo,
        periodYear: selectedYear,
        periodMonth: selectedMonth,
        basic,
        allowances,
        deductions,
        advanceDeduction,
        netAmount: validation.amounts.net,
        isPaid: true,
        paymentDate: getLocalTodayIso(),
        paymentMethod: method,
        slipNo,
      });
    } catch (err) {
      setSalaryError(err instanceof Error ? err.message : (language === 'en' ? 'Could not disburse salary.' : 'تنخواہ ادا نہیں ہو سکی۔'));
      return;
    }

    setIsModalOpen(false);
  };

  const filtered = salaries.filter(
    (s) => s.periodMonth === selectedMonth && s.periodYear === selectedYear
  );

  // Sweep B: KPI recomputed from components, never stored netAmount.
  const totalDisbursed = filtered.reduce((sum, s) => sum + netForSalary(s), 0);

  return (
    <div className="space-y-6 pb-20 lg:pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <CreditCard className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
            {t('SalariesTitle')}
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {t('SalariesSubtitle')}
          </p>
        </div>

        <button
          onClick={handleOpenDisburse}
          disabled={teachers.length === 0}
          className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-sm transition-all shadow-sm active:scale-95 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          {t('DisburseSalaryBtn')}
        </button>
      </div>

      {teachers.length === 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs font-bold text-amber-800 dark:text-amber-200">
          {language === 'en'
            ? 'No teachers yet — add a teacher in the Teachers section before disbursing salaries.'
            : 'ابھی کوئی استاد درج نہیں ہے — تنخواہ ادا کرنے سے پہلے اساتذہ کے سیکشن میں استاد شامل کریں۔'}
        </div>
      )}

      {/* Filter and Period */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-xs">
        <div>
          <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
            {t('MonthYear')}:
          </label>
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
          <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
            {t('AcademicYear')}:
          </label>
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Summary KPI */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/10 to-teal-500/10 border border-emerald-500/20 flex items-center justify-between">
        <div>
          <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            {t('SalariesTitle')}:
          </span>
          <p className="text-2xl font-black text-emerald-950 dark:text-emerald-100 mt-0.5">
            {formatCurrency(totalDisbursed)}
          </p>
        </div>
        <div className="text-end">
          <span className="text-xs text-stone-500">{t('SalarySlipTitle')}:</span>
          <p className="text-lg font-bold text-stone-800 dark:text-stone-200">
            {filtered.length}
          </p>
        </div>
      </div>

      {/* Salaries Table */}
      <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-start text-xs border-collapse sticky-first-col">
            <thead>
              <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/50 text-stone-600 dark:text-stone-400 font-bold">
                <th className="py-3 px-4 text-start">{t('SlipNo')}</th>
                <th className="py-3 px-3 text-start">{t('EmployeeName')}</th>
                <th className="py-3 px-3 text-start">{t('BasicPay')}</th>
                <th className="py-3 px-3 text-start">{t('Allowances')} (+)</th>
                <th className="py-3 px-3 text-start">{t('Deductions')} (-)</th>
                <th className="py-3 px-3 text-start">{language === 'en' ? 'Advance' : 'ایڈوانس'} (-)</th>
                <th className="py-3 px-3 text-start">{t('NetAmountPaid')}</th>
                <th className="py-3 px-3 text-start">{t('PaymentMethod')}</th>
                <th className="py-3 px-4 text-end">{t('SalarySlipTitle')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-stone-400">
                    اس ماہ کے لیے ابھی تک کوئی تنخواہ ریکارڈ درج نہیں ہے۔
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr
                    key={s.id}
                    className="hover:bg-stone-50/80 dark:hover:bg-stone-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {s.slipNo}
                    </td>
                    <td className="py-3 px-3 font-bold text-stone-900 dark:text-stone-100">
                      {s.teacherName} ({s.employeeNo})
                    </td>
                    <td className="py-3 px-3 text-stone-600 dark:text-stone-300">
                      {formatCurrency(s.basic)}
                    </td>
                    <td className="py-3 px-3 text-emerald-600 font-medium">
                      +{formatCurrency(s.allowances)}
                    </td>
                    <td className="py-3 px-3 text-rose-600 font-medium">
                      -{formatCurrency(s.deductions)}
                    </td>
                    <td className="py-3 px-3 text-rose-600 font-medium">
                      -{formatCurrency(s.advanceDeduction || 0)}
                    </td>
                    <td className="py-3 px-3 font-extrabold text-sm text-stone-900 dark:text-stone-100">
                      {formatCurrency(netForSalary(s))}
                    </td>
                    <td className="py-3 px-3 font-medium text-stone-700 dark:text-stone-300">
                      {s.paymentMethod || 'Bank'}
                    </td>
                    <td className="py-3 px-4 text-end">
                      <button
                        onClick={() => onPrintSlip(s)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900 text-emerald-700 dark:text-emerald-300 font-semibold text-xs cursor-pointer"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        سلپ پرنٹ کریں
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Disburse Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-lg max-h-[92dvh] overflow-y-auto border border-stone-200 dark:border-stone-800">
            <div className="flex items-center justify-between p-6 border-b border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                ماہانہ تنخواہ ادائیگی (Salary Disbursement)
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
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                    استاد / ملازم منتخب کریں *
                  </label>
                  <InlineAdd kind="teacher" label="+ Naya Teacher" onCreated={(t) => handleTeacherChange(t.id)} />
                </div>
                <select
                  value={teacherId}
                  onChange={(e) => handleTeacherChange(Number(e.target.value))}
                  className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                >
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullNameUrdu || t.fullName} ({t.designation}) — تنخواہ: {formatCurrency(t.monthlySalary)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    بنیادی رقم (Basic)
                  </label>
                  <input
                    type="number"
                    required
                    value={basic}
                    onChange={(e) => setBasic(Number(e.target.value))}
                    className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    الاؤنسز (+)
                  </label>
                  <input
                    type="number"
                    value={allowances}
                    onChange={(e) => setAllowances(Number(e.target.value))}
                    className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-emerald-600 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    کٹوتیاں (-)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={deductions}
                    onChange={(e) => setDeductions(Number(e.target.value))}
                    className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-rose-600 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    ایڈوانس وصولی (-)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={advanceDeduction}
                    onChange={(e) => setAdvanceDeduction(Number(e.target.value))}
                    className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-rose-600 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {salaryError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300">
                  {salaryError}
                </div>
              )}

              {/* Net Payable Pill */}
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex justify-between items-center">
                <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  خالص قابلِ ادائیگی رقم (Net Payable):
                </span>
                <span className="text-lg font-black text-emerald-900 dark:text-emerald-100">
                  {formatCurrency(netAmount)}
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  طریقۂ ادائیگی
                </label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                >
                  <option value="Bank Transfer">بینک ٹرانسفر (Bank Transfer)</option>
                  <option value="Cash">نقدی (Cash)</option>
                  <option value="EasyPaisa / JazzCash">ایزی پیسہ / جاز کیش</option>
                  <option value="Cheque">بینک چیک (Cheque)</option>
                </select>
              </div>

              <div className="flex flex-wrap justify-end gap-3 pt-4 border-t border-stone-100 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 font-semibold text-xs hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  منسوخ کریں
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm cursor-pointer"
                >
                  تنخواہ ادا و محفوظ کریں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
