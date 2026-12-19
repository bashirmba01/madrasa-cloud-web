import { describe, it, expect } from 'vitest';
import {
  reconcileStudentCredit,
  buildReceiptLines,
  type PeriodCreditState,
} from '../src/services/feeEngine';
import { trendAriaLabel } from '../src/components/common/Charts';

describe('Round-16 Bilal FIFO credit (first unpaid billed month wins)', () => {
  // Bilal live shape: Dec 2025 overpaid by Rs 500 (paid 2,750 vs net
  // 2,250). Jan 2026 is billed but unpaid with NO fee record. A later
  // record-bearing month (Feb 2026) carries a creditApplied=500 stamp
  // from the old record-only reconcile. The credit belongs to January.
  const bilalPeriods: PeriodCreditState[] = [
    { periodMonth: 12, periodYear: 2025, net: 2250, paid: 2750, creditRecorded: 0, depositedRecorded: 0, hasRecords: true },
    { periodMonth: 1, periodYear: 2026, net: 2250, paid: 0, creditRecorded: 0, depositedRecorded: 0, hasRecords: false },
    { periodMonth: 2, periodYear: 2026, net: 2250, paid: 0, creditRecorded: 500, depositedRecorded: 0, hasRecords: true },
    { periodMonth: 3, periodYear: 2026, net: 2250, paid: 0, creditRecorded: 0, depositedRecorded: 0, hasRecords: true },
  ];

  it('January 2026 gets the Rs 500: Net 1,750, not 2,250', () => {
    const r = reconcileStudentCredit(bilalPeriods);
    const jan = r.adjustments.find((a) => a.periodMonth === 1 && a.periodYear === 2026)!;
    expect(jan.applyDelta).toBe(500);
    expect(jan.creditAppliedTarget).toBe(500);
    expect(jan.remaining).toBe(1750);
    expect(jan.walletAfter).toBe(0);
  });

  it('February misallocated stamp is corrected away (credit counted once)', () => {
    const r = reconcileStudentCredit(bilalPeriods);
    const feb = r.adjustments.find((a) => a.periodMonth === 2 && a.periodYear === 2026)!;
    expect(feb.creditCorrection).toBe(500);
    expect(feb.creditAppliedTarget).toBe(0);
    expect(feb.remaining).toBe(2250);
    expect(r.walletBalance).toBe(0);
    const totalApplied = r.adjustments.reduce((s, a) => s + a.creditAppliedTarget, 0);
    expect(totalApplied).toBe(500);
  });

  it('allocation history explains the consumption (Family ledger line)', () => {
    const r = reconcileStudentCredit(bilalPeriods);
    expect(r.allocations).toEqual([
      { periodMonth: 1, periodYear: 2026, amount: 500, recordedPart: 0, allocatedPart: 500 },
    ]);
  });

  it('idempotent after write-back: Jan record carries the credit, Feb corrected', () => {
    const written: PeriodCreditState[] = [
      { periodMonth: 12, periodYear: 2025, net: 2250, paid: 2750, creditRecorded: 0, depositedRecorded: 500, hasRecords: true },
      { periodMonth: 1, periodYear: 2026, net: 2250, paid: 1750, creditRecorded: 500, depositedRecorded: 0, hasRecords: true },
      { periodMonth: 2, periodYear: 2026, net: 2250, paid: 0, creditRecorded: 0, depositedRecorded: 0, hasRecords: true },
    ];
    const r = reconcileStudentCredit(written);
    for (const a of r.adjustments) {
      expect(a.applyDelta).toBe(0);
      expect(a.creditCorrection).toBe(0);
      expect(a.depositDelta).toBe(0);
    }
    const jan = r.adjustments.find((a) => a.periodMonth === 1)!;
    expect(jan.remaining).toBe(0);
    expect(r.allocations).toEqual([
      { periodMonth: 1, periodYear: 2026, amount: 500, recordedPart: 500, allocatedPart: 0 },
    ]);
  });

  it('Ahmed regression: Jan net 1,000 with recorded credit honoured', () => {
    const ahmed: PeriodCreditState[] = [
      { periodMonth: 12, periodYear: 2025, net: 1500, paid: 2000, creditRecorded: 0, depositedRecorded: 500, hasRecords: true },
      { periodMonth: 1, periodYear: 2026, net: 1500, paid: 0, creditRecorded: 500, depositedRecorded: 0, hasRecords: true },
      { periodMonth: 2, periodYear: 2026, net: 1500, paid: 0, creditRecorded: 0, depositedRecorded: 0, hasRecords: false },
    ];
    const r = reconcileStudentCredit(ahmed);
    const jan = r.adjustments.find((a) => a.periodMonth === 1)!;
    expect(jan.creditAppliedTarget).toBe(500);
    expect(jan.creditCorrection).toBe(0);
    expect(jan.remaining).toBe(1000);
    expect(r.walletBalance).toBe(0);
  });

  it('credit larger than one month spills FIFO into the next billed month', () => {
    const periods: PeriodCreditState[] = [
      { periodMonth: 12, periodYear: 2025, net: 2250, paid: 5250, creditRecorded: 0, depositedRecorded: 0, hasRecords: true },
      { periodMonth: 1, periodYear: 2026, net: 2250, paid: 0, creditRecorded: 0, depositedRecorded: 0, hasRecords: false },
      { periodMonth: 2, periodYear: 2026, net: 2250, paid: 0, creditRecorded: 0, depositedRecorded: 0, hasRecords: false },
    ];
    const r = reconcileStudentCredit(periods);
    expect(r.allocations.map((a) => [a.periodMonth, a.amount])).toEqual([[1, 2250], [2, 750]]);
    expect(r.walletBalance).toBe(0);
  });
});

describe('Round-16 trend alt text', () => {
  const fmt = (v: number) => `${v}%`;

  it('marks exist -> aria label describes data, never the weekend empty text', () => {
    const label = trendAriaLabel(
      [
        { label: 'Mon', value: null },
        { label: 'Tue', value: 100 },
        { label: 'Wed', value: null },
        { label: 'Thu', value: 95 },
        { label: 'Fri', value: null },
        { label: 'Sat', value: null },
        { label: 'Today', value: null },
      ],
      fmt
    );
    expect(label).toContain('2 of 7 days marked');
    expect(label).toContain('Tue 100%');
    expect(label).not.toContain('Weekend');
    expect(label).not.toContain('no attendance');
  });

  it('zero marks -> null (caller uses the weekend/empty label)', () => {
    const label = trendAriaLabel(
      [
        { label: 'Mon', value: null },
        { label: 'Tue', value: null },
      ],
      fmt
    );
    expect(label).toBeNull();
  });
});

describe('Round-16 print parity (voucher = Details)', () => {
  it('late fine joins the printed net: 1,500 + 100 fine = 1,600', () => {
    const r = buildReceiptLines({
      grossFee: 2000,
      concessionPct: 25,
      creditApplied: 0,
      lateFine: 100,
      previouslyPaid: 0,
      paidNow: 1500,
    });
    const byKey = Object.fromEntries(r.lines.map((l) => [l.key, l.amount]));
    expect(byKey.lateFine).toBe(100);
    expect(byKey.net).toBe(1600);
    expect(byKey.paid).toBe(1500);
    expect(byKey.balance).toBe(100);
    expect(r.net).toBe(1600);
    expect(r.balance).toBe(100);
  });

  it('fine + credit + partial: balance matches Pending remaining', () => {
    const r = buildReceiptLines({
      grossFee: 3000,
      concessionPct: 25,
      creditApplied: 500,
      lateFine: 250,
      previouslyPaid: 1000,
      paidNow: 500,
    });
    // Net 3,000 − 750 − 500 + 250 = 2,000; paid total 1,500; balance 500.
    expect(r.net).toBe(2000);
    expect(r.balance).toBe(500);
    const keys = r.lines.map((l) => l.key);
    expect(keys).toContain('lateFine');
    expect(keys).toContain('advanceCredit');
    expect(keys).toContain('balance');
  });
});
