import { describe, it, expect } from 'vitest';
import {
  summarizeTransactions,
  summarizeFees,
  validateTransactionForm,
  safeAmount,
} from '../src/utils/financialSummary';

describe('summarizeTransactions', () => {
  const txns = [
    { type: 'Income', amount: 10000, category: 'Fees', date: '2026-12-01' },
    { type: 'Expense', amount: 2500, category: 'Rent', date: '2026-12-05' },
    { type: 'Income', amount: 5000, category: 'Donation', date: '2025-12-01' },
    { type: 'Expense', amount: 'oops' as any, category: 'Rent', date: '2026-12-06' },
    { type: 'Income', amount: undefined, category: 'Fees', date: '2026-12-07' },
  ];

  it('year filter excludes other years (Reports "current year" bug)', () => {
    const s = summarizeTransactions(txns, { year: 2026 });
    expect(s.income).toBe(10000);
    expect(s.expense).toBe(2500);
    expect(s.net).toBe(7500);
  });

  it('all-time when no year given', () => {
    const s = summarizeTransactions(txns);
    expect(s.income).toBe(15000);
    expect(s.net).toBe(12500);
  });

  it('bad amounts do not NaN-poison totals', () => {
    expect(safeAmount('oops')).toBe(0);
    expect(safeAmount(undefined)).toBe(0);
    expect(safeAmount('123.45')).toBe(123.45);
    const s = summarizeTransactions(txns, { year: 2026 });
    expect(Number.isFinite(s.net)).toBe(true);
  });

  it('category totals aggregate and sort', () => {
    const s = summarizeTransactions(txns, { year: 2026 });
    expect(s.byCategory[0]).toMatchObject({ category: 'Fees', type: 'Income', total: 10000 });
    expect(s.byCategory.find((c) => c.category === 'Rent')?.total).toBe(2500);
  });
});

describe('summarizeFees', () => {
  it('collected totals by period year', () => {
    const fees = [
      { periodYear: 2026, amountPaid: 3250, studentId: 1 },
      { periodYear: 2026, amountPaid: 1000, studentId: 1 },
      { periodYear: 2025, amountPaid: 9999, studentId: 2 },
    ];
    expect(summarizeFees(fees, { year: 2026 })).toEqual({ collected: 4250, records: 2, studentsPaid: 1 });
  });
});

describe('validateTransactionForm', () => {
  it('rejects whitespace party and non-positive amounts; rounds to 2dp', () => {
    expect(validateTransactionForm({ type: 'Income', category: 'Fees', party: '   ', amount: 100 }).ok).toBe(false);
    expect(validateTransactionForm({ type: 'Income', category: 'Fees', party: 'Ali', amount: 0 }).ok).toBe(false);
    expect(validateTransactionForm({ type: 'Income', category: 'Fees', party: 'Ali', amount: -5 }).ok).toBe(false);
    const r = validateTransactionForm({ type: 'Expense', category: ' Rent ', party: ' Landlord ', amount: '100.999', description: ' Dec ' });
    expect(r.ok).toBe(true);
    expect(r.value).toEqual({ type: 'Expense', category: 'Rent', party: 'Landlord', amount: 101, description: 'Dec' });
  });
});
