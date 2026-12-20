/**
 * Shared income/expense summarization for Accounts + Reports (Group C sweep).
 *
 * Defects this module exists to prevent:
 * - Reports summed ALL-TIME transactions under "current year" headings.
 * - `sum + t.amount` NaN-poisoned every total when one record had a
 *   missing/string amount.
 * - Accounts stored raw floats (100.999) and accepted whitespace parties.
 */

export interface TransactionLike {
  type?: string;
  amount?: number | string | null;
  category?: string;
  date?: string;
  party?: string;
  description?: string;
}

/** NaN-safe amount: strings that parse count, everything else is 0. */
export function safeAmount(value: number | string | null | undefined): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function roundMoney(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/** Year of a transaction date string (YYYY-MM-DD or ISO datetime); null if unparseable. */
export function transactionYear(dateStr: string | undefined | null): number | null {
  const m = /^(\d{4})-\d{2}-\d{2}/.exec(String(dateStr || ''));
  return m ? parseInt(m[1], 10) : null;
}

export interface FinancialSummary {
  income: number;
  expense: number;
  net: number;
  incomeCount: number;
  expenseCount: number;
  byCategory: { category: string; type: 'Income' | 'Expense'; total: number; count: number }[];
}

export function summarizeTransactions(
  transactions: TransactionLike[],
  opts: { year?: number } = {}
): FinancialSummary {
  let income = 0;
  let expense = 0;
  let incomeCount = 0;
  let expenseCount = 0;
  const catMap = new Map<string, { category: string; type: 'Income' | 'Expense'; total: number; count: number }>();

  for (const t of transactions || []) {
    if (!t) continue;
    if (opts.year !== undefined && transactionYear(t.date) !== opts.year) continue;
    const amount = safeAmount(t.amount);
    const type = t.type === 'Expense' ? 'Expense' : t.type === 'Income' ? 'Income' : null;
    if (!type) continue;
    if (type === 'Income') {
      income += amount;
      incomeCount += 1;
    } else {
      expense += amount;
      expenseCount += 1;
    }
    const category = String(t.category || 'Other').trim() || 'Other';
    const key = `${type}|${category}`;
    const entry = catMap.get(key) || { category, type, total: 0, count: 0 };
    entry.total += amount;
    entry.count += 1;
    catMap.set(key, entry);
  }

  return {
    income: roundMoney(income),
    expense: roundMoney(expense),
    net: roundMoney(income - expense),
    incomeCount,
    expenseCount,
    byCategory: Array.from(catMap.values())
      .map((c) => ({ ...c, total: roundMoney(c.total) }))
      .sort((a, b) => b.total - a.total),
  };
}

export interface TransactionFormInput {
  type: string;
  category: string;
  party: string;
  amount: string | number;
  description?: string;
}

export function validateTransactionForm(
  input: TransactionFormInput
): { ok: boolean; errors: string[]; value?: { type: 'Income' | 'Expense'; category: string; party: string; amount: number; description: string } } {
  const errors: string[] = [];
  const type = input.type === 'Expense' ? 'Expense' : input.type === 'Income' ? 'Income' : null;
  if (!type) errors.push('Select Income or Expense.');

  const party = String(input.party || '').trim();
  if (!party) errors.push('Party name is required.');

  const category = String(input.category || '').trim();
  if (!category) errors.push('Category is required.');

  const amount = Number(input.amount);
  if (!Number.isFinite(amount)) errors.push('Amount must be a number.');
  else if (amount <= 0) errors.push('Amount must be greater than 0.');

  if (errors.length > 0 || !type) return { ok: false, errors };
  return {
    ok: true,
    errors,
    value: {
      type,
      category,
      party,
      amount: roundMoney(amount),
      description: String(input.description || '').trim(),
    },
  };
}

export interface FeeSummary {
  collected: number;
  records: number;
  studentsPaid: number;
}

/** Fee collections for a period year (by periodYear, matching fee records). */
export function summarizeFees(
  fees: { periodYear?: number; amountPaid?: number | string | null; studentId?: number }[],
  opts: { year?: number } = {}
): FeeSummary {
  let collected = 0;
  let records = 0;
  const students = new Set<number>();
  for (const f of fees || []) {
    if (!f) continue;
    if (opts.year !== undefined && Number(f.periodYear) !== opts.year) continue;
    collected += safeAmount(f.amountPaid);
    records += 1;
    if (f.studentId) students.add(f.studentId);
  }
  return { collected: roundMoney(collected), records, studentsPaid: students.size };
}
