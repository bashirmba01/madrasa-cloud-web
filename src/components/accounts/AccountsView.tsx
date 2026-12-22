import React, { useState, useMemo } from 'react';
import {
  Wallet,
  Plus,
  ArrowDownLeft,
  ArrowUpRight,
  Search,
  Filter,
  X,
  Printer,
  Calendar,
} from 'lucide-react';
import { Transaction } from '../../types';
import { formatCurrency, generateReceiptNo, getLocalTodayIso } from '../../utils/formatters';
import { summarizeTransactions, validateTransactionForm } from '../../utils/financialSummary';
import { useLanguage } from '../../context/LanguageContext';
import { dataService } from '../../services/dataService';
import { InlineAdd } from '../common/InlineAdd';

interface AccountsViewProps {
  transactions: Transaction[];
  onAddTransaction: (tx: Omit<Transaction, 'id'>) => void;
}

export const AccountsView: React.FC<AccountsViewProps> = ({
  transactions,
  onAddTransaction,
}) => {
  const { language } = useLanguage();
  const isEn = language === 'en';
  const settings = dataService.getSettings();
  const enableDonations = settings.enableDonations === true;

  const [filterType, setFilterType] = useState<'All' | 'Income' | 'Expense'>('All');
  const [search, setSearch] = useState<string>('');
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [catTick, setCatTick] = useState(0);
  void catTick;
  const customCategories: string[] = Array.isArray(settings.customAccountCategories) ? settings.customAccountCategories : [];

  const incomeCategories = useMemo(() => {
    if (enableDonations) {
      return ['Donation (Chanda)', 'Zakat', 'Sadqa', 'Fitrana', 'Student Fee', 'Other Income', ...customCategories];
    }
    return [
      'Student Tuition Fee',
      'Admission & Registration Fee',
      'Examination Fee',
      'Uniform & Books Sale',
      'Canteen / Store Income',
      'Transport Fee',
      'Other Educational Income',
      ...customCategories,
    ];
  }, [enableDonations, catTick]);

  const expenseCategories = [
    'Staff Salaries',
    'Utility Bills (Electricity/Gas/Water)',
    'Building & Campus Maintenance',
    'Printing & Stationery',
    'Lab & Sports Equipment',
    'Events & Functions',
    'Other Expenses',
    ...customCategories,
  ];

  // Form State
  const [formType, setFormType] = useState<'Income' | 'Expense'>('Income');
  const [formCategory, setFormCategory] = useState<string>(() => incomeCategories[0]);
  const [formAmount, setFormAmount] = useState<string>(''); // D21: start blank, never prefill money
  const [formParty, setFormParty] = useState<string>('');
  const [formDesc, setFormDesc] = useState<string>('');

  const [formErrors, setFormErrors] = useState<string[]>([]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Group C: whitespace-only party used to pass, and amounts were stored
    // as raw floats (100.999). Validation trims and rounds to 2dp.
    const result = validateTransactionForm({
      type: formType,
      category: formCategory,
      party: formParty,
      amount: formAmount,
      description: formDesc,
    });
    if (!result.ok || !result.value) {
      setFormErrors(result.errors);
      return;
    }
    setFormErrors([]);

    const receiptNo = generateReceiptNo('RCT');
    onAddTransaction({
      type: result.value.type,
      category: result.value.category,
      amount: result.value.amount,
      date: getLocalTodayIso(),
      partyName: result.value.party,
      description: result.value.description || `${result.value.type}: ${result.value.category}`,
      receiptNo,
    });

    setIsModalOpen(false);
    setFormParty('');
    setFormDesc('');
    setFormAmount('');
  };

  // NaN-safe totals from the shared summarizer.
  const summary = summarizeTransactions(transactions);
  const totalIncome = summary.income;
  const totalExpense = summary.expense;
  const netBalance = summary.net;

  const filtered = transactions.filter((t) => {
    const matchesType = filterType === 'All' || t.type === filterType;
    const matchesSearch =
      !search ||
      (t.category && t.category.toLowerCase().includes(search.toLowerCase())) ||
      (t.partyName && t.partyName.toLowerCase().includes(search.toLowerCase())) ||
      (t.description && t.description.toLowerCase().includes(search.toLowerCase())) ||
      (t.receiptNo && t.receiptNo.toLowerCase().includes(search.toLowerCase()));
    return matchesType && matchesSearch;
  });

  return (
    <div className="space-y-6 pb-20 lg:pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <Wallet className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
            {isEn ? 'Accounts & Financial Ledger' : 'شعبۂ آمدنی، چندہ و اخراجات (Income & Expense Ledger)'}
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {isEn
              ? 'Campus income, fees, vouchers, bills, operational expenses, and cash ledger records'
              : 'اسکول و یونیورسٹی کی تمام تر مالیاتی لین دین، فیس، فنڈز، بلز اور یومیہ اخراجات کا ریکارڈ'}
          </p>
        </div>

        <button
          onClick={() => { setFormAmount(''); setFormParty(''); setFormDesc(''); setFormType('Income'); setFormCategory(incomeCategories[0]); setFormErrors([]); setIsModalOpen(true); }}
          className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm transition-all shadow-sm active:scale-95 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          {isEn ? 'Record Transaction' : 'نیا لین دین (Record Transaction)'}
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500">
              {isEn ? 'Total Cash Income' : 'کل آمدنی (Total Income)'}
            </span>
            <div className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600">
              <ArrowDownLeft className="h-5 w-5" />
            </div>
          </div>
          <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-2">
            <span className="money">{formatCurrency(totalIncome)}</span>
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500">
              {isEn ? 'Total Campus Expense' : 'کل اخراجات (Total Expense)'}
            </span>
            <div className="p-2 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600">
              <ArrowUpRight className="h-5 w-5" />
            </div>
          </div>
          <p className="text-2xl font-black text-rose-700 dark:text-rose-400 mt-2">
            <span className="money">{formatCurrency(totalExpense)}</span>
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              {isEn ? 'Net Available Balance' : 'خالص بیلنس (Net Cash Balance)'}
            </span>
            <div className="p-2 rounded-xl bg-emerald-600 text-white">
              <Wallet className="h-5 w-5" />
            </div>
          </div>
          <p className="text-2xl font-black text-emerald-950 dark:text-emerald-100 mt-2">
            <span className="money">{formatCurrency(netBalance)}</span>
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row items-center gap-3 p-4 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-xs">
        <div className="relative flex-1 w-full">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
          <input
            type="text"
            placeholder={isEn ? "Search by party, description, receipt no..." : "پارٹی، تفصیل، رسید نمبر تلاش کریں..."}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl ps-9 pe-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <div className="flex gap-1.5 p-1 bg-stone-100 dark:bg-stone-800 rounded-xl w-full sm:w-auto">
          {(['All', 'Income', 'Expense'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setFilterType(t)}
              className={`flex-1 sm:flex-initial px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                filterType === t
                  ? 'bg-white dark:bg-stone-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900'
              }`}
            >
              {t === 'All' && (isEn ? 'All' : 'تمام (All)')}
              {t === 'Income' && (isEn ? 'Income' : 'آمدنی (Income)')}
              {t === 'Expense' && (isEn ? 'Expense' : 'اخراجات (Expense)')}
            </button>
          ))}
        </div>
      </div>

      {/* Ledger Table */}
      <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-start text-xs border-collapse sticky-first-col">
            <thead>
              <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/50 text-stone-600 dark:text-stone-400 font-bold">
                <th className="py-3 px-4 text-start">{isEn ? 'Receipt #' : 'رسید نمبر'}</th>
                <th className="py-3 px-3 text-start">{isEn ? 'Type' : 'نوعیت (Type)'}</th>
                <th className="py-3 px-3 text-start">{isEn ? 'Category' : 'مد / کیٹیگری'}</th>
                <th className="py-3 px-3 text-start">{isEn ? 'Party / Person' : 'پارٹی کا نام'}</th>
                <th className="py-3 px-3 text-start">{isEn ? 'Description' : 'تفصیل'}</th>
                <th className="py-3 px-3 text-start">{isEn ? 'Date' : 'تاریخ'}</th>
                <th className="py-3 px-4 text-end">{isEn ? 'Amount' : 'رقم (Amount)'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {filtered.map((tx) => (
                <tr
                  key={tx.id}
                  className="hover:bg-stone-50/80 dark:hover:bg-stone-800/40 transition-colors"
                >
                  <td className="py-3 px-4 font-mono font-bold text-stone-600 dark:text-stone-300">
                    {tx.receiptNo || '—'}
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`inline-flex items-center gap-1 font-bold px-2 py-0.5 rounded-full text-[11px] ${
                        tx.type === 'Income'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                      }`}
                    >
                      {tx.type === 'Income' ? (isEn ? 'Income (+)' : 'آمدنی (+)') : (isEn ? 'Expense (-)' : 'خرچ (-)')}
                    </span>
                  </td>
                  <td className="py-3 px-3 font-semibold text-stone-900 dark:text-stone-100">
                    {tx.category}
                  </td>
                  <td className="py-3 px-3 text-stone-700 dark:text-stone-300 font-medium">
                    {tx.partyName || '—'}
                  </td>
                  <td className="py-3 px-3 text-stone-500 max-w-xs truncate">
                    {tx.description || '—'}
                  </td>
                  <td className="py-3 px-3 font-mono text-[11px] text-stone-500">
                    {tx.date}
                  </td>
                  <td
                    className={`py-3 px-4 text-end font-extrabold text-sm ${
                      tx.type === 'Income'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {tx.type === 'Income' ? '+' : '-'}
                    <span className="money">{formatCurrency(tx.amount)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Transaction Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden border border-stone-200 dark:border-stone-800">
            <div className="shrink-0 flex items-center justify-between p-6 border-b border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                {isEn ? 'Record Financial Transaction' : 'نیا لین دین درج کریں (New Transaction)'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto min-h-0 p-6 space-y-4">
              {formErrors.length > 0 && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold space-y-1">
                  {formErrors.map((err, i) => <p key={i}>• {err}</p>)}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Type *' : 'قسم (Type) *'}
                  </label>
                  <select
                    value={formType}
                    onChange={(e) => {
                      const type = e.target.value as 'Income' | 'Expense';
                      setFormType(type);
                      setFormCategory(type === 'Income' ? incomeCategories[0] : expenseCategories[0]);
                    }}
                    className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                  >
                    <option value="Income">{isEn ? 'Income (+)' : 'آمدنی / چندہ (Income)'}</option>
                    <option value="Expense">{isEn ? 'Expense (-)' : 'اخراجات / بلز (Expense)'}</option>
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                      {isEn ? 'Category *' : 'مد / کیٹیگری *'}
                    </label>
                    <InlineAdd kind="category" label="+ Add Category" onCreated={(c) => { setCatTick((t) => t + 1); setFormCategory(c.name); }} />
                  </div>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                  >
                    {(formType === 'Income' ? incomeCategories : expenseCategories).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  {isEn ? 'Party Name (Paid By / Paid To) *' : 'پارٹی کا نام (جس سے لیا / جسے دیا) *'}
                </label>
                <input
                  type="text"
                  required
                  value={formParty}
                  onChange={(e) => setFormParty(e.target.value)}
                  placeholder={isEn ? "e.g. Student Parent, Board Fee, Wapda Electricity Bill" : "مثلاً: حاجی محمد اسماعیل صاحب / واپڈا بل"}
                  className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  {isEn ? 'Amount (PKR) *' : 'رقم (PKR) *'}
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  value={formAmount}
                  placeholder={isEn ? 'e.g. 2500' : 'مثلاً 2500'}
                  onChange={(e) => setFormAmount(e.target.value)}
                  className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  {isEn ? 'Description / Remarks' : 'تفصیل / مقصد (Description)'}
                </label>
                <textarea
                  rows={2}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder={isEn ? "Brief description of transaction..." : "لین دین کی مختصر تفصیل لکھیں..."}
                  className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              </div>
              <div className="shrink-0 flex flex-wrap justify-end gap-3 px-6 py-4 border-t border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 font-semibold text-xs hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'منسوخ کریں'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm cursor-pointer"
                >
                  {isEn ? 'Save Transaction' : 'محفوظ کریں (Save Transaction)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
