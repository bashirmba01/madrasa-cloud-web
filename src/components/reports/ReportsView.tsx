import React from 'react';
import { BarChart3, Printer, Download, FileText, CheckCircle2 } from 'lucide-react';
import { Student, ClassItem, StudentFee, Transaction } from '../../types';
import { formatCurrency, getLocalTodayIso } from '../../utils/formatters';
import { summarizeTransactions, summarizeFees } from '../../utils/financialSummary';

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

  // Group C: the sheet is headed "current year" but used to sum ALL-TIME
  // transactions (and NaN-poison on any bad amount). Totals now come from
  // the tested summarizer, filtered to the current local year.
  const currentYear = Number(getLocalTodayIso().slice(0, 4));
  const summary = summarizeTransactions(transactions, { year: currentYear });
  const allTime = summarizeTransactions(transactions);
  const feeSummary = summarizeFees(fees, { year: currentYear });
  const totalIncome = summary.income;
  const totalExpense = summary.expense;
  const netReserve = summary.net;
  const activeStudents = students.filter((s) => s.status !== 'Graduated' && s.status !== 'LeftMadrasa').length;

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
        <div className="p-5 rounded-3xl bg-white dark:bg-[#0d1f1c] border border-emerald-500/20 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <span className="p-2.5 rounded-2xl bg-gradient-to-br from-emerald-500/15 to-lime-400/15 text-emerald-600 dark:text-lime-400 inline-block border border-emerald-500/20">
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
            className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-lime-400/90 to-emerald-400/90 hover:from-lime-300 hover:to-emerald-300 text-xs font-black text-slate-950 transition-all cursor-pointer shadow-xs"
          >
            مالیات کھاتہ کھولیں →
          </button>
        </div>

        <div className="p-5 rounded-3xl bg-white dark:bg-[#0d1f1c] border border-sky-500/20 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <span className="p-2.5 rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 inline-block border border-sky-500/20">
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
            className="w-full py-2.5 rounded-2xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-xs font-bold text-stone-800 dark:text-stone-200 transition-colors cursor-pointer"
          >
            فیس پورٹل کھولیں
          </button>
        </div>

        <div className="p-5 rounded-3xl bg-white dark:bg-[#0d1f1c] border border-amber-500/20 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <span className="p-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 inline-block border border-amber-500/20">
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
            className="w-full py-2.5 rounded-2xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-xs font-bold text-stone-800 dark:text-stone-200 transition-colors cursor-pointer"
          >
            حاضری پورٹل کھولیں
          </button>
        </div>
      </div>

      {/* Printable Financial Summary Sheet */}
      <div className="p-6 rounded-3xl bg-white dark:bg-[#0d1f1c] border border-stone-200/80 dark:border-emerald-950/60 shadow-xs space-y-4">
        <div className="flex justify-between items-center pb-3 border-b border-stone-100 dark:border-stone-800">
          <div>
            <h3 className="font-bold text-base text-stone-900 dark:text-stone-100">
              جامع مالیاتی خلاصہ برائے سالِ رواں ({currentYear})
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {currentYear} کے لین دین سے حساب • All-time net: {formatCurrency(allTime.net)} • Active students: {activeStudents} • Classes: {classes.length}
            </p>
          </div>
          <span className={`font-mono text-xs font-bold px-3 py-1 rounded-full border ${netReserve >= 0 ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800' : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'}`}>
            {netReserve >= 0 ? 'Status: Surplus / Balanced' : 'Status: Deficit'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-800/40 text-center">
            <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              کل آمدنی (Total Inflow)
            </span>
            <p className="text-2xl font-black font-mono tabular-nums text-emerald-900 dark:text-emerald-100 mt-1">
              {formatCurrency(totalIncome)}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/60 dark:border-rose-800/40 text-center">
            <span className="text-xs font-semibold text-rose-800 dark:text-rose-300">
              کل اخراجات (Total Outflow)
            </span>
            <p className="text-2xl font-black font-mono tabular-nums text-rose-900 dark:text-rose-100 mt-1">
              {formatCurrency(totalExpense)}
            </p>
          </div>

          <div className={`preserve-dark p-4 rounded-2xl border text-center flex flex-col justify-between space-y-2 ${netReserve < 0 ? 'bg-gradient-to-br from-rose-950 via-stone-950 to-rose-900/60 border-rose-400/40 text-rose-100' : 'tokari-wallet-card border-lime-400/35'}`}>
            <span className="text-xs font-extrabold uppercase tracking-wider opacity-85">
              {netReserve < 0 ? 'خالص خسارہ (Net Deficit)' : 'خالص محفوظ کیش (Net Reserve)'}
            </span>
            <p className={`text-2xl font-black font-mono tabular-nums ${netReserve < 0 ? 'text-rose-300' : ''}`}>
              {formatCurrency(netReserve)}
            </p>
            <div className="grid gap-0.5 h-3.5 items-end" style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}>
              {Array.from({ length: 24 }).map((_, i) => {
                const reserve = netReserve;
                const ratio = reserve < 0 ? 0 : totalIncome > 0 ? Math.max(4, Math.min(100, Math.round((reserve / totalIncome) * 100))) : 0;
                const lit = i < Math.round((ratio / 100) * 24);
                return <div key={i} className={`h-full rounded-xs ${lit ? 'bg-current opacity-95' : 'bg-current opacity-20'}`} />;
              })}
            </div>
            {netReserve < 0 && (
              <p className="text-[10px] font-bold text-rose-300/90">اخراجات آمدنی سے زیادہ ہیں (Expenses exceed income)</p>
            )}
          </div>
        </div>

        {/* Fee collection + category breakdown (from source records) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200/70 dark:border-stone-700/60">
            <h4 className="text-xs font-black text-stone-800 dark:text-stone-100 mb-2">
              فیس وصولی {currentYear} (Fee Collection {currentYear})
            </h4>
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-stone-500">Total collected</span>
                <span className="font-black font-mono text-emerald-700 dark:text-emerald-300">{formatCurrency(feeSummary.collected)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">Payment records</span>
                <span className="font-bold font-mono">{feeSummary.records}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">Students who paid</span>
                <span className="font-bold font-mono">{feeSummary.studentsPaid} / {activeStudents}</span>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200/70 dark:border-stone-700/60">
            <h4 className="text-xs font-black text-stone-800 dark:text-stone-100 mb-2">
              زمرہ وائز تفصیل {currentYear} (By Category)
            </h4>
            {summary.byCategory.length === 0 ? (
              <p className="text-xs text-stone-400">No transactions recorded in {currentYear} yet.</p>
            ) : (
              <div className="space-y-1.5 text-xs max-h-40 overflow-y-auto">
                {summary.byCategory.map((c) => (
                  <div key={`${c.type}-${c.category}`} className="flex justify-between">
                    <span className="text-stone-500">
                      {c.category} <span className="text-[10px] font-mono">({c.type} × {c.count})</span>
                    </span>
                    <span className={`font-bold font-mono ${c.type === 'Income' ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'}`}>
                      {formatCurrency(c.total)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
