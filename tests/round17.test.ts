import { describe, it, expect } from 'vitest';
import {
  synthesizeBilledPeriods,
  reconcileStudentCredit,
  computeStudentWallet,
  computeFeeDetails,
  computePeriodFineTotal,
  buildReceiptLines,
  type PeriodCreditState,
} from '../src/services/feeEngine';

// Round-17 regression tests built from the REAL dummy-tenant backup
// shapes (madrasa_backup_2026-12-20.json, exported 2026-12-19):
//   Ahmed QA (STD-0001): Dec 2026 fee record monthlyFee 2000,
//     netDue 1500, amountPaid 2000, advanceDeposited 500,
//     concessionPct 0 (sibling 25% at runtime), student
//     advanceCredit 500, admissionDate 2026-12-10.
//   Bilal QA (STD-0005): NO fee records, NO transactions, monthlyFee
//     3000, sibling 25% -> billed net 2250, admissionDate 2026-12-10.
//     His Rs 500 credit exists only as an external (audit-proven)
//     deposit — the backup export carries no audit log.
//   Fatima QA (STD-0002): FEE-261212050649, monthlyFee 2000,
//     concessionPct 25, netDue 1500, amountPaid 1500,
//     paymentDate 2026-12-12 (due Dec 10 -> 2 days late).
const NOW = new Date(2026, 11, 19); // 2026-12-19, backup day

describe('Round-17 Ahmed real shape: viewed next month deducts credit', () => {
  const ahmedRecords: PeriodCreditState[] = [
    { periodMonth: 12, periodYear: 2026, net: 1500, paid: 2000, creditRecorded: 0, depositedRecorded: 500, hasRecords: true },
  ];

  it('synthesis covers January 2027 (viewed month) and the next billed month', () => {
    const periods = synthesizeBilledPeriods(ahmedRecords, {
      billedNet: 1500,
      admissionPeriod: { periodMonth: 12, periodYear: 2026 },
      throughPeriod: { periodMonth: 1, periodYear: 2027 },
      now: NOW,
    });
    expect(periods.map((p) => `${p.periodYear}:${p.periodMonth}`)).toEqual(['2026:12', '2027:1']);
  });

  it('January 2027: Rs 500 deducted, Net 1,000 (not "available" 1,500)', () => {
    const periods = synthesizeBilledPeriods(ahmedRecords, {
      billedNet: 1500,
      admissionPeriod: { periodMonth: 12, periodYear: 2026 },
      throughPeriod: { periodMonth: 1, periodYear: 2027 },
      now: NOW,
    });
    const r = reconcileStudentCredit(periods);
    const jan = r.adjustments.find((a) => a.periodMonth === 1 && a.periodYear === 2027)!;
    expect(jan.applyDelta).toBe(500);
    expect(jan.remaining).toBe(1000);
    // December keeps the wallet visible as "adjusts next month".
    const dec = r.adjustments.find((a) => a.periodMonth === 12)!;
    expect(dec.walletAfter).toBe(500);

    // The exact computation Pending/challan/Collect render for January:
    const comp = computeFeeDetails({
      grossFee: 2000,
      concessionPct: 25,
      transportFee: 0,
      walletBalance: jan.applyDelta,
      periodFees: [],
    });
    expect(comp.creditApplied).toBe(500);
    expect(comp.netDue).toBe(1000);
  });

  it('misallocation correction preserved: Feb stamp corrected, Jan keeps credit', () => {
    const periods: PeriodCreditState[] = [
      { periodMonth: 12, periodYear: 2026, net: 1500, paid: 2000, creditRecorded: 0, depositedRecorded: 500, hasRecords: true },
      { periodMonth: 1, periodYear: 2027, net: 1500, paid: 0, creditRecorded: 0, depositedRecorded: 0, hasRecords: false },
      { periodMonth: 2, periodYear: 2027, net: 1500, paid: 0, creditRecorded: 500, depositedRecorded: 0, hasRecords: true },
    ];
    const r = reconcileStudentCredit(periods);
    const jan = r.adjustments.find((a) => a.periodMonth === 1)!;
    const feb = r.adjustments.find((a) => a.periodMonth === 2)!;
    expect(jan.creditAppliedTarget).toBe(500);
    expect(jan.remaining).toBe(1000);
    expect(feb.creditCorrection).toBe(500);
    expect(feb.creditAppliedTarget).toBe(0);
    expect(r.adjustments.reduce((s, a) => s + a.creditAppliedTarget, 0)).toBe(500);
  });
});

describe('Round-17 Bilal real shape: recordless student, external deposit allocates', () => {
  it('synthesis builds billed months from admission with no records', () => {
    const periods = synthesizeBilledPeriods([], {
      billedNet: 2250,
      admissionPeriod: { periodMonth: 12, periodYear: 2026 },
      throughPeriod: { periodMonth: 1, periodYear: 2027 },
      now: NOW,
    });
    expect(periods.map((p) => `${p.periodYear}:${p.periodMonth}`)).toEqual(['2026:12', '2027:1']);
    expect(periods.every((p) => p.net === 2250 && p.hasRecords === false)).toBe(true);
  });

  it('January 2027: external Rs 500 deducted, Net 1,750; Family ledger line exists', () => {
    const periods = synthesizeBilledPeriods([], {
      billedNet: 2250,
      admissionPeriod: { periodMonth: 12, periodYear: 2026 },
      throughPeriod: { periodMonth: 1, periodYear: 2027 },
      now: NOW,
    });
    // Wallet proof: audit-proven deposit, nothing on fee records.
    const wallet = computeStudentWallet([], { auditWalletProof: 500 });
    expect(wallet.externalDeposit).toBe(500);

    const r = reconcileStudentCredit(periods, {
      externalDeposit: wallet.externalDeposit,
      externalPeriod: { periodMonth: 12, periodYear: 2026 },
    });
    const jan = r.adjustments.find((a) => a.periodMonth === 1 && a.periodYear === 2027)!;
    expect(jan.applyDelta).toBe(500);
    expect(jan.remaining).toBe(1750);

    const comp = computeFeeDetails({
      grossFee: 3000,
      concessionPct: 25,
      transportFee: 0,
      walletBalance: jan.applyDelta,
      periodFees: [],
    });
    expect(comp.creditApplied).toBe(500);
    expect(comp.netDue).toBe(1750);

    // Family ledger "Advance Credit applied — January 2027" line source.
    expect(r.allocations).toEqual([
      { periodMonth: 1, periodYear: 2027, amount: 500, recordedPart: 0, allocatedPart: 500 },
    ]);
  });

  it('no deposit proof -> no invented credit (backup-only world stays 2,250)', () => {
    const periods = synthesizeBilledPeriods([], {
      billedNet: 2250,
      admissionPeriod: { periodMonth: 12, periodYear: 2026 },
      throughPeriod: { periodMonth: 1, periodYear: 2027 },
      now: NOW,
    });
    const r = reconcileStudentCredit(periods);
    const jan = r.adjustments.find((a) => a.periodMonth === 1)!;
    expect(jan.applyDelta).toBe(0);
    expect(jan.remaining).toBe(2250);
    expect(r.allocations).toEqual([]);
  });
});

describe('Round-17 Fatima voucher parity: late settlement fine on every print path', () => {
  const fine = computePeriodFineTotal({
    periodMonth: 12,
    periodYear: 2026,
    dueDayOfMonth: 10,
    ratePerDay: 50,
    asOf: '2026-12-19',
    netBeforeFine: 1500,
    payments: [{ date: '2026-12-12', amount: 1500 }],
    fineSettled: 0,
    assessedRecorded: 0,
  });

  it('fine assessed at settlement: 2 days x Rs 50 = Rs 100 (not zeroed)', () => {
    expect(fine.fineTotal).toBe(100);
    expect(fine.lateFine).toBe(100);
    expect(fine.daysOverdue).toBe(2);
  });

  it('voucher lines include Late Fine + Balance: Net 1,600, Balance 100', () => {
    const receipt = buildReceiptLines({
      grossFee: 2000,
      concessionPct: 25,
      creditApplied: 0,
      lateFine: fine.fineTotal,
      previouslyPaid: 0,
      paidNow: 1500,
    });
    expect(receipt.lines.find((l) => l.key === 'lateFine')?.amount).toBe(100);
    expect(receipt.net).toBe(1600);
    expect(receipt.balance).toBe(100);
  });

  it('on-time settlement earns no fine; settled fine cash is not re-charged', () => {
    const onTime = computePeriodFineTotal({
      periodMonth: 12, periodYear: 2026, dueDayOfMonth: 10, ratePerDay: 50,
      asOf: '2026-12-19', netBeforeFine: 1500,
      payments: [{ date: '2026-12-09', amount: 1500 }],
    });
    expect(onTime.fineTotal).toBe(0);

    const settled = computePeriodFineTotal({
      periodMonth: 12, periodYear: 2026, dueDayOfMonth: 10, ratePerDay: 50,
      asOf: '2026-12-19', netBeforeFine: 1500,
      payments: [{ date: '2026-12-12', amount: 1500 }],
      fineSettled: 100, assessedRecorded: 100,
    });
    expect(settled.fineTotal).toBe(100);
    expect(settled.lateFine).toBe(0);
  });

  it('still-outstanding balance keeps accruing to today', () => {
    const open = computePeriodFineTotal({
      periodMonth: 12, periodYear: 2026, dueDayOfMonth: 10, ratePerDay: 50,
      asOf: '2026-12-20', netBeforeFine: 1500,
      payments: [{ date: '2026-12-12', amount: 1000 }],
    });
    expect(open.fineTotal).toBe(500); // 10 days x 50
    expect(open.daysOverdue).toBe(10);
  });
});
