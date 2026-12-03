import React from 'react';
import { BarChart3, Printer, Download, FileText, CheckCircle2 } from 'lucide-react';
import { Student, ClassItem, StudentFee, Transaction } from '../../types';
import { formatCurrency } from '../../utils/formatters';

interface ReportsViewProps {
  students: Student[];
  classes: ClassItem[];
  fees: StudentFee[];
  transactions: Transaction[];
  onNavigate: (tab: string) => void;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  students,
  classes,
  fees,
  transactions,
  onNavigate,
}) => {
  const handlePrintReport = () => {
    window.print();
  };

  const totalIncome = transactions
    .filter((t) => t.type === 'Income')
    .reduce((sum, t) => sum + t.amount, 0);

  const totalExpense = transactions
    .filter((t) => t.type === 'Expense')
    .reduce((sum, t) => sum + t.amount, 0);

  return (
    <div className="space-y-6 pb-20 lg:pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
            رپورٹس سینٹر (Reports & Data Center)
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            ماہانہ مالیاتی رپورٹ، فیس واجبات، حاضری گوشوارہ اور تعلیمی نتائج
          </p>
        </div>

        <button
          onClick={handlePrintReport}
          className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm transition-all shadow-sm active:scale-95 cursor-pointer"
        >
          <Printer className="h-4 w-4" />
          موجودہ رپورٹ پرنٹ کریں (Print Report)
        </button>
      </div>

      {/* Report Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        <div className="p-5 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-xs space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <span className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 inline-block">
              <FileText className="h-5 w-5" />
            </span>
            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
              ماہانہ مالیاتی گوشوارہ (Financial Statement)
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              کل آمدنی، عطیات، زکوٰۃ، فیس وصولی، اساتذہ تنخواہیں اور ماہانہ اخراجات کا جامع بیلنس۔
            </p>
          </div>
          <button
            onClick={() => onNavigate('accounts')}
            className="w-full py-2.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-xs font-bold text-stone-800 dark:text-stone-200 transition-colors cursor-pointer"
          >
            مالیات کھاتہ کھولیں
          </button>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-xs space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <span className="p-2 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 inline-block">
              <FileText className="h-5 w-5" />
            </span>
            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
              فیس وصولی و واجبات فہرست (Fee Dues Report)
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              کلاس وائز ادا شدہ فیس، رعایت حاصل کرنے والے طلباء اور بقایا جات کی مکمل فہرست۔
            </p>
          </div>
          <button
            onClick={() => onNavigate('fees')}
            className="w-full py-2.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-xs font-bold text-stone-800 dark:text-stone-200 transition-colors cursor-pointer"
          >
            فیس پورٹل کھولیں
          </button>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-xs space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <span className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 inline-block">
              <FileText className="h-5 w-5" />
            </span>
            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
              حاضری و غیر حاضری رجسٹر (Attendance Register)
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              طلباء و طالبات کی کلاس وائز یومیہ حاضری اور ماہانہ حاضری کا تناسب۔
            </p>
          </div>
          <button
            onClick={() => onNavigate('attendance')}
            className="w-full py-2.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-xs font-bold text-stone-800 dark:text-stone-200 transition-colors cursor-pointer"
          >
            حاضری پورٹل کھولیں
          </button>
        </div>
      </div>

      {/* Printable Financial Summary Sheet */}
      <div className="p-6 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-xs space-y-4">
        <div className="flex justify-between items-center pb-3 border-b border-stone-100 dark:border-stone-800">
          <div>
            <h3 className="font-bold text-base text-stone-900 dark:text-stone-100">
              جامع مالیاتی خلاصہ برائے سالِ رواں
            </h3>
            <p className="text-xs text-stone-500">کلاؤڈ ڈیٹا بیس سے خودکار حساب کتاب</p>
          </div>
          <span className="font-mono text-xs font-bold px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
            Status: Balanced
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/60 text-center">
            <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              کل آمدنی (Total Inflow)
            </span>
            <p className="text-2xl font-black text-emerald-900 dark:text-emerald-100 mt-1">
              {formatCurrency(totalIncome)}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/60 text-center">
            <span className="text-xs font-semibold text-rose-800 dark:text-rose-300">
              کل اخراجات (Total Outflow)
            </span>
            <p className="text-2xl font-black text-rose-900 dark:text-rose-100 mt-1">
              {formatCurrency(totalExpense)}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-teal-50/50 dark:bg-teal-950/20 border border-teal-200/60 text-center">
            <span className="text-xs font-semibold text-teal-800 dark:text-teal-300">
              خالص محفوظ کیش (Net Reserve)
            </span>
            <p className="text-2xl font-black text-teal-900 dark:text-teal-100 mt-1">
              {formatCurrency(totalIncome - totalExpense)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
