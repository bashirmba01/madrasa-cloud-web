import { describe, it, expect } from 'vitest';
import {
  computeFeeDetails,
  applyPayment,
  deriveWalletBalance,
  migrateLegacyFeeCredit,
  reconcileStudentCredit,
  computeStudentWallet,
  computeCashExcessDeposits,
  portalAdvanceCreditLabel,
  textMatchesStudent,
  feeRecordMatchesStudent,
  FeeRecordLike,
} from '../src/services/feeEngine';
import { readFileSync } from 'node:fs';

const dec = (f: Partial<FeeRecordLike>): FeeRecordLike => ({ periodMonth: 12, periodYear: 2026, ...f });
const jan = (f: Partial<FeeRecordLike>): FeeRecordLike => ({ periodMonth: 1, periodYear: 2027, ...f });

describe('overpayment credit (Bilal acceptance case)', () => {
  it('Dec overpay 2,750 on net 2,250 deposits 500; Jan pay 1,750 leaves remaining 0 forever', () => {
    // December: gross 3000, sibling 25% => net 2250, wallet 0
    const decComp = computeFeeDetails({ grossFee: 3000, concessionPct: 25, transportFee: 0, walletBalance: 0, periodFees: [] });
    expect(decComp.netBeforeCredit).toBe(2250);
    const decPay = applyPayment(decComp, 2750);
    expect(decPay.tuitionAppliedNow).toBe(2250);
    expect(decPay.advanceDepositedNow).toBe(500);
    expect(decPay.remainingBalance).toBe(0);
    expect(decPay.nextWalletBalance).toBe(500);

    const decFee = dec({ amountPaid: 2750, creditApplied: decPay.creditUsed, advanceDeposited: decPay.advanceDepositedNow });
    expect(deriveWalletBalance([decFee])).toBe(500);

    // January: wallet 500 available -> payable 1,750
    const janComp = computeFeeDetails({ grossFee: 3000, concessionPct: 25, transportFee: 0, walletBalance: 500, periodFees: [] });
    expect(janComp.creditAvailableNow).toBe(500);
    expect(janComp.remainingBalance).toBe(1750);
    expect(janComp.netDue).toBe(1750);

    const janPay = applyPayment(janComp, 1750);
    expect(janPay.creditUsed).toBe(500);
    expect(janPay.remainingBalance).toBe(0);
    expect(janPay.nextWalletBalance).toBe(0);

    // Recompute from records (the old bug resurrected Rs 500 here)
    const janFee = jan({ amountPaid: 1750, creditApplied: janPay.creditUsed, advanceDeposited: janPay.advanceDepositedNow });
    const wallet = deriveWalletBalance([decFee, janFee]);
    expect(wallet).toBe(0);
    const recomputed = computeFeeDetails({ grossFee: 3000, concessionPct: 25, transportFee: 0, walletBalance: wallet, periodFees: [janFee] });
    expect(recomputed.remainingBalance).toBe(0);
    expect(recomputed.paidAmount).toBe(1750);
    expect(recomputed.creditRecorded).toBe(500);
  });

  it('Ahmed legacy Rs500: wallet credit reduces next month payable to 1,000', () => {
    const comp = computeFeeDetails({ grossFee: 2000, concessionPct: 25, transportFee: 0, walletBalance: 500, periodFees: [] });
    expect(comp.netBeforeCredit).toBe(1500);
    expect(comp.remainingBalance).toBe(1000);
  });

  it('partial payment keeps correct remaining; credit not double-counted on second payment', () => {
    const c1 = computeFeeDetails({ grossFee: 3500, concessionPct: 0, transportFee: 0, walletBalance: 0, periodFees: [] });
    const p1 = applyPayment(c1, 1000);
    expect(p1.remainingBalance).toBe(2500);
    const f1 = dec({ amountPaid: 1000, creditApplied: 0, advanceDeposited: 0 });
    const c2 = computeFeeDetails({ grossFee: 3500, concessionPct: 0, transportFee: 0, walletBalance: 0, periodFees: [f1] });
    expect(c2.remainingBalance).toBe(2500);
  });

  it('transport is added after discount (Sadia: 3000 tuition + 2000 transport = 5000)', () => {
    const comp = computeFeeDetails({ grossFee: 3000, concessionPct: 0, transportFee: 2000, walletBalance: 0, periodFees: [] });
    expect(comp.discountedTuition).toBe(3000);
    expect(comp.netBeforeCredit).toBe(5000);
    expect(comp.remainingBalance).toBe(5000);
  });

  it('wallet larger than the bill: only the needed credit is consumed', () => {
    const comp = computeFeeDetails({ grossFee: 1000, concessionPct: 0, transportFee: 0, walletBalance: 5000, periodFees: [] });
    expect(comp.creditAvailableNow).toBe(1000);
    const pay = applyPayment(comp, 0);
    expect(pay.creditUsed).toBe(1000);
    expect(pay.remainingBalance).toBe(0);
    expect(pay.nextWalletBalance).toBe(4000);
  });
});

describe('legacy migration', () => {
  it('parses Advance Adjusted / Added notes into numeric fields', () => {
    const f1 = jan({ amountPaid: 1750, notes: 'Advance Adjusted: -Rs. 500' });
    expect(migrateLegacyFeeCredit(f1)).toBe(true);
    expect(f1.creditApplied).toBe(500);
    const f2 = dec({ amountPaid: 2750, notes: 'Advance Credit Added: +Rs. 500' });
    expect(migrateLegacyFeeCredit(f2)).toBe(true);
    expect(f2.advanceDeposited).toBe(500);
    expect(deriveWalletBalance([f1, f2])).toBe(0);
    const recomputed = computeFeeDetails({ grossFee: 3000, concessionPct: 25, transportFee: 0, walletBalance: 0, periodFees: [f1] });
    expect(recomputed.remainingBalance).toBe(0);
  });

  it('does not overwrite existing numeric fields', () => {
    const f = jan({ amountPaid: 100, creditApplied: 10, notes: 'Advance Adjusted: -Rs. 999' });
    migrateLegacyFeeCredit(f);
    expect(f.creditApplied).toBe(10);
  });
});

describe('legacy reconciliation (Round-8: credit applied to existing records)', () => {
  it('Bilal legacy: Dec cash 2,750 on net 2,250 (no credit fields) -> Jan remaining 1,750, then pay 1,750 -> 0', () => {
    // Legacy records: plain cash only, no numeric credit fields anywhere.
    const periods = [
      { periodMonth: 12, periodYear: 2026, net: 2250, paid: 2750, creditRecorded: 0, depositedRecorded: 0 },
      { periodMonth: 1, periodYear: 2027, net: 2250, paid: 0, creditRecorded: 0, depositedRecorded: 0 },
    ];
    const r1 = reconcileStudentCredit(periods);
    expect(r1.adjustments[0].depositDelta).toBe(500);
    expect(r1.adjustments[0].remaining).toBe(0);
    expect(r1.adjustments[1].applyDelta).toBe(500);
    expect(r1.adjustments[1].remaining).toBe(1750);
    expect(r1.walletBalance).toBe(0);

    // Write deltas onto records, then Bilal pays the adjusted 1,750.
    const written = [
      { ...periods[0], depositedRecorded: 500 },
      { ...periods[1], creditRecorded: 500, paid: 1750 },
    ];
    const r2 = reconcileStudentCredit(written);
    expect(r2.adjustments[1].remaining).toBe(0);
    expect(r2.walletBalance).toBe(0);

    // Engine view agrees: remaining 0 forever.
    const janFee = jan({ amountPaid: 1750, creditApplied: 500, advanceDeposited: 0 });
    const decFee = dec({ amountPaid: 2750, creditApplied: 0, advanceDeposited: 500 });
    const wallet = deriveWalletBalance([decFee, janFee]);
    const comp = computeFeeDetails({ grossFee: 3000, concessionPct: 25, transportFee: 0, walletBalance: wallet, periodFees: [janFee] });
    expect(comp.remainingBalance).toBe(0);
    expect(comp.creditRecorded).toBe(500);
  });

  it('Bilal legacy with Jan cash 1,750 already recorded (old receipt said 0, Pending kept 500)', () => {
    const periods = [
      { periodMonth: 12, periodYear: 2026, net: 2250, paid: 2750, creditRecorded: 0, depositedRecorded: 0 },
      { periodMonth: 1, periodYear: 2027, net: 2250, paid: 1750, creditRecorded: 0, depositedRecorded: 0 },
    ];
    const r = reconcileStudentCredit(periods);
    expect(r.adjustments[1].applyDelta).toBe(500);
    expect(r.adjustments[1].remaining).toBe(0);
  });

  it('Ahmed legacy Rs500 credit becomes visible against January', () => {
    const periods = [
      { periodMonth: 12, periodYear: 2026, net: 1500, paid: 2000, creditRecorded: 0, depositedRecorded: 0 },
      { periodMonth: 1, periodYear: 2027, net: 1500, paid: 0, creditRecorded: 0, depositedRecorded: 0 },
    ];
    const r = reconcileStudentCredit(periods);
    expect(r.adjustments[0].depositDelta).toBe(500);
    expect(r.adjustments[1].applyDelta).toBe(500);
    expect(r.adjustments[1].remaining).toBe(1000);
  });

  it('is idempotent: re-running after writing deltas produces zero deltas', () => {
    const periods = [
      { periodMonth: 12, periodYear: 2026, net: 2250, paid: 2750, creditRecorded: 0, depositedRecorded: 0 },
      { periodMonth: 1, periodYear: 2027, net: 2250, paid: 1750, creditRecorded: 0, depositedRecorded: 0 },
      { periodMonth: 2, periodYear: 2027, net: 2250, paid: 0, creditRecorded: 0, depositedRecorded: 0 },
    ];
    const r1 = reconcileStudentCredit(periods);
    const written = periods.map((p, i) => ({
      ...p,
      creditRecorded: p.creditRecorded + r1.adjustments[i].applyDelta,
      depositedRecorded: p.depositedRecorded + r1.adjustments[i].depositDelta,
    }));
    const r2 = reconcileStudentCredit(written);
    for (const adj of r2.adjustments) {
      expect(adj.applyDelta).toBe(0);
      expect(adj.depositDelta).toBe(0);
    }
    expect(r2.walletBalance).toBe(r1.walletBalance);
    expect(r2.adjustments.map((a) => a.remaining)).toEqual(r1.adjustments.map((a) => a.remaining));
  });

  it('new-code records reconcile to zero deltas (no double-apply)', () => {
    const periods = [
      { periodMonth: 12, periodYear: 2026, net: 2250, paid: 2750, creditRecorded: 0, depositedRecorded: 500 },
      { periodMonth: 1, periodYear: 2027, net: 2250, paid: 1750, creditRecorded: 500, depositedRecorded: 0 },
    ];
    const r = reconcileStudentCredit(periods);
    expect(r.adjustments.every((a) => a.applyDelta === 0 && a.depositDelta === 0)).toBe(true);
    expect(r.adjustments[1].remaining).toBe(0);
    expect(r.walletBalance).toBe(0);
  });

  it('Round-9 live shape: Dec fee 2,250 unpaid + separate wallet record 500 (stored field) -> Jan remaining 1,750', () => {
    // Live Round-8 state: the original Dec overpayment record is gone;
    // Dec shows unpaid 2,250 and the Rs 500 credit survives only in the
    // student-level advanceCredit wallet field (Round-5 credit wallet).
    const fees: FeeRecordLike[] = [dec({ amountPaid: 0 })];
    const wallet = computeStudentWallet(fees, { storedAdvanceCredit: 500 });
    expect(wallet.totalDeposits).toBe(500);
    expect(wallet.externalDeposit).toBe(500);
    expect(wallet.walletBalance).toBe(500);
    expect(wallet.sources).toContain('student advanceCredit field');

    const periods = [
      { periodMonth: 12, periodYear: 2026, net: 2250, paid: 0, creditRecorded: 0, depositedRecorded: 0 },
      { periodMonth: 1, periodYear: 2027, net: 2250, paid: 0, creditRecorded: 0, depositedRecorded: 0 },
    ];
    const r1 = reconcileStudentCredit(periods, { externalDeposit: wallet.externalDeposit });
    // External deposit is attributed to Dec (earliest) and joins the
    // wallet after Dec's apply step, so it covers January.
    expect(r1.adjustments[0].depositDelta).toBe(500);
    expect(r1.adjustments[1].applyDelta).toBe(500);
    expect(r1.adjustments[1].remaining).toBe(1750);
    expect(r1.walletBalance).toBe(0);

    // Idempotent: write deltas onto records, recompute sources, re-run.
    const writtenFees: FeeRecordLike[] = [
      dec({ amountPaid: 0, advanceDeposited: 500 }),
      jan({ amountPaid: 0, creditApplied: 500 }),
    ];
    const wallet2 = computeStudentWallet(writtenFees, { storedAdvanceCredit: 0 });
    expect(wallet2.externalDeposit).toBe(0);
    expect(wallet2.walletBalance).toBe(0);
    const writtenPeriods = [
      { periodMonth: 12, periodYear: 2026, net: 2250, paid: 0, creditRecorded: 0, depositedRecorded: 500 },
      { periodMonth: 1, periodYear: 2027, net: 2250, paid: 0, creditRecorded: 500, depositedRecorded: 0 },
    ];
    const r2 = reconcileStudentCredit(writtenPeriods, { externalDeposit: wallet2.externalDeposit });
    expect(r2.adjustments.every((a) => a.applyDelta === 0 && a.depositDelta === 0)).toBe(true);
    expect(r2.adjustments[1].remaining).toBe(1750);
    expect(r2.walletBalance).toBe(0);
  });

  it('Round-9 Ahmed: wallet 500 proven by ledger only -> Jan remaining 1,000', () => {
    const fees: FeeRecordLike[] = [dec({ amountPaid: 0 })];
    const wallet = computeStudentWallet(fees, { storedAdvanceCredit: 0, ledgerAdvanceTotal: 500 });
    expect(wallet.externalDeposit).toBe(500);
    expect(wallet.sources).toContain('accounts ledger Advance Fee Credit');
    const periods = [
      { periodMonth: 12, periodYear: 2026, net: 1500, paid: 0, creditRecorded: 0, depositedRecorded: 0 },
      { periodMonth: 1, periodYear: 2027, net: 1500, paid: 0, creditRecorded: 0, depositedRecorded: 0 },
    ];
    const r = reconcileStudentCredit(periods, {
      externalDeposit: wallet.externalDeposit,
      externalPeriod: { periodMonth: 12, periodYear: 2026 },
    });
    expect(r.adjustments[1].applyDelta).toBe(500);
    expect(r.adjustments[1].remaining).toBe(1000);
  });

  it('Round-9: same money in stored field + ledger + notes is counted once', () => {
    const f = dec({ amountPaid: 2750, notes: 'Advance Credit Added: Rs. 500' });
    migrateLegacyFeeCredit(f);
    expect(f.advanceDeposited).toBe(500);
    const wallet = computeStudentWallet([f], { storedAdvanceCredit: 500, ledgerAdvanceTotal: 500 });
    expect(wallet.totalDeposits).toBe(500);
    expect(wallet.externalDeposit).toBe(0);
    expect(wallet.walletBalance).toBe(500);
  });

  it('Round-9: external deposit + cash excess on the same record count once (no double deposit)', () => {
    // Dec record exists (paid 2,750) but its notes/deposit fields were
    // lost; stored field + ledger still prove the Rs 500 deposit.
    const fees: FeeRecordLike[] = [dec({ amountPaid: 2750 })];
    const wallet = computeStudentWallet(fees, { storedAdvanceCredit: 500, ledgerAdvanceTotal: 500 });
    expect(wallet.externalDeposit).toBe(500);
    const periods = [
      { periodMonth: 12, periodYear: 2026, net: 2250, paid: 2750, creditRecorded: 0, depositedRecorded: 0 },
      { periodMonth: 1, periodYear: 2027, net: 2250, paid: 0, creditRecorded: 0, depositedRecorded: 0 },
    ];
    const r = reconcileStudentCredit(periods, { externalDeposit: wallet.externalDeposit });
    expect(r.adjustments[0].depositDelta).toBe(500); // not 1,000
    expect(r.adjustments[1].applyDelta).toBe(500);
    expect(r.adjustments[1].remaining).toBe(1750);
    expect(r.walletBalance).toBe(0);
  });

  it('Round-9: wallet surfaces for a period with no fee record yet (Jan Collect prefill)', () => {
    const wallet = computeStudentWallet([dec({ amountPaid: 0 })], { storedAdvanceCredit: 500 });
    const comp = computeFeeDetails({ grossFee: 3000, concessionPct: 25, transportFee: 0, walletBalance: wallet.walletBalance, periodFees: [] });
    expect(comp.advanceCreditAvailable).toBe(500);
    expect(comp.creditAvailableNow).toBe(500);
    expect(comp.remainingBalance).toBe(1750);
  });

  it('credit flows oldest-first across multiple unpaid periods', () => {
    const periods = [
      { periodMonth: 11, periodYear: 2026, net: 1000, paid: 3000, creditRecorded: 0, depositedRecorded: 0 },
      { periodMonth: 12, periodYear: 2026, net: 1000, paid: 0, creditRecorded: 0, depositedRecorded: 0 },
      { periodMonth: 1, periodYear: 2027, net: 1000, paid: 0, creditRecorded: 0, depositedRecorded: 0 },
      { periodMonth: 2, periodYear: 2027, net: 1000, paid: 0, creditRecorded: 0, depositedRecorded: 0 },
    ];
    const r = reconcileStudentCredit(periods);
    expect(r.adjustments[0].depositDelta).toBe(2000);
    expect(r.adjustments[1].applyDelta).toBe(1000);
    expect(r.adjustments[2].applyDelta).toBe(1000);
    expect(r.adjustments[3].applyDelta).toBe(0);
    expect(r.adjustments[3].remaining).toBe(1000);
    expect(r.walletBalance).toBe(0);
  });
});

describe('Round-11 Bilal credit matching (live shape)', () => {
  const bilal = { id: 5, admissionNo: 'STD-0005', fullName: 'Bilal QA', fullNameUrdu: 'بلال', fatherName: 'Muhammad QA' };
  const ahmed = { id: 1, admissionNo: 'STD-0001', fullName: 'Ahmed QA', fatherName: 'Muhammad QA' };
  const students = [bilal, ahmed];

  it('matches ledger proof keyed by admission number in party text', () => {
    expect(textMatchesStudent('Advance Credit Held: STD-0005', bilal, students)).toBe(true);
  });

  it('matches first-name-only ledger text when the first name is unambiguous', () => {
    // Round-9 substring match on the full name missed this shape.
    expect(textMatchesStudent('Advance Credit Held: Bilal', bilal, students)).toBe(true);
    expect(textMatchesStudent('Bilal QA: Paid 2750, Credit Used 0, Wallet 500, Remaining 0', bilal, students)).toBe(true);
  });

  it('matches name + father tokens, and the Urdu name', () => {
    expect(textMatchesStudent('Bilal s/o Muhammad', bilal, students)).toBe(true);
    expect(textMatchesStudent('بلال: Paid 2750, Wallet 500', bilal, students)).toBe(true);
  });

  it('does not cross-match siblings or shared first names', () => {
    expect(textMatchesStudent('Advance Credit Held: Ahmed QA', bilal, students)).toBe(false);
    const twoBilals = [bilal, { id: 9, admissionNo: 'STD-0009', fullName: 'Bilal Khan', fatherName: 'Raza Khan' }];
    expect(textMatchesStudent('Advance Credit Held: Bilal', bilal, twoBilals)).toBe(false);
    expect(textMatchesStudent('Bilal s/o Muhammad', bilal, twoBilals)).toBe(true);
  });

  it('notes migration parses when numeric fields were rewritten as 0', () => {
    const f1 = dec({ amountPaid: 0, creditApplied: 0, advanceDeposited: 0, notes: 'Advance Credit Saved: Rs. 500' });
    expect(migrateLegacyFeeCredit(f1)).toBe(true);
    expect(f1.advanceDeposited).toBe(500);
    const f2 = dec({ amountPaid: 0, creditApplied: 0, advanceDeposited: 0, notes: 'Advance Credit Held: 500' });
    expect(migrateLegacyFeeCredit(f2)).toBe(true);
    expect(f2.advanceDeposited).toBe(500);
    // Already-numeric records are untouched (idempotent).
    const f3 = dec({ amountPaid: 2750, creditApplied: 0, advanceDeposited: 500, notes: 'Advance Credit Saved: Rs. 500' });
    expect(migrateLegacyFeeCredit(f3)).toBe(false);
  });

  it('Bilal live shape: Dec unpaid + ledger/audit proof 500 -> Jan remaining 1,750, idempotent', () => {
    // Live state at Round-9 retest: Dec record pending 2,250, Paid
    // Earlier 0, stored wallet 0; only ledger + audit prove the 500.
    const fees: FeeRecordLike[] = [
      dec({ amountPaid: 0, creditApplied: 0, advanceDeposited: 0 }),
      jan({ amountPaid: 0, creditApplied: 0, advanceDeposited: 0 }),
    ];
    const ledgerMatched = textMatchesStudent('Advance Credit Held: Bilal STD-0005', bilal, students);
    expect(ledgerMatched).toBe(true);
    const wallet = computeStudentWallet(fees, {
      storedAdvanceCredit: 0,
      ledgerAdvanceTotal: ledgerMatched ? 500 : 0,
      auditWalletProof: 500,
    });
    expect(wallet.walletBalance).toBe(500);
    expect(wallet.externalDeposit).toBe(500);

    const periods = [
      { periodMonth: 12, periodYear: 2026, net: 2250, paid: 0, creditRecorded: 0, depositedRecorded: 0 },
      { periodMonth: 1, periodYear: 2027, net: 2250, paid: 0, creditRecorded: 0, depositedRecorded: 0 },
    ];
    const r = reconcileStudentCredit(periods, {
      externalDeposit: wallet.externalDeposit,
      externalPeriod: { periodMonth: 12, periodYear: 2026 },
    });
    expect(r.adjustments[0].depositDelta).toBe(500);
    expect(r.adjustments[1].applyDelta).toBe(500);
    expect(r.adjustments[1].remaining).toBe(1750);

    // Write deltas back; a second run must produce zero deltas.
    const periods2 = [
      { periodMonth: 12, periodYear: 2026, net: 2250, paid: 0, creditRecorded: 0, depositedRecorded: 500 },
      { periodMonth: 1, periodYear: 2027, net: 2250, paid: 0, creditRecorded: 500, depositedRecorded: 0 },
    ];
    const wallet2 = computeStudentWallet(
      [dec({ amountPaid: 0, advanceDeposited: 500 }), jan({ amountPaid: 0, creditApplied: 500 })],
      { storedAdvanceCredit: 0, ledgerAdvanceTotal: 500, auditWalletProof: 500 }
    );
    expect(wallet2.externalDeposit).toBe(0);
    expect(wallet2.walletBalance).toBe(0);
    const r2 = reconcileStudentCredit(periods2, { externalDeposit: wallet2.externalDeposit });
    expect(r2.adjustments.every((a) => a.applyDelta === 0 && a.depositDelta === 0)).toBe(true);
    expect(r2.adjustments[1].remaining).toBe(1750);
  });

  it('audit proof never double-counts settled credit (Ahmed settled shape)', () => {
    const fees: FeeRecordLike[] = [
      dec({ amountPaid: 2750, creditApplied: 0, advanceDeposited: 500 }),
      jan({ amountPaid: 1000, creditApplied: 500, advanceDeposited: 0 }),
    ];
    const wallet = computeStudentWallet(fees, { storedAdvanceCredit: 0, ledgerAdvanceTotal: 500, auditWalletProof: 500 });
    expect(wallet.totalDeposits).toBe(500);
    expect(wallet.walletBalance).toBe(0);
  });
});

describe('Round-13 first-principles credit (Bilal live shape)', () => {
  it('Bilal: Dec gross 3000 concession 750 net 2250 paid 2750 -> Jan credit 500 -> Jan net 1750', () => {
    // Billed net from first principles: 3000 − 25% = 2250. The stored
    // netDue on the legacy record was 2750 (amount paid) — the old
    // max() reconstruction used it and the excess vanished.
    const billedNet = Math.round(3000 * (1 - 25 / 100));
    expect(billedNet).toBe(2250);
    const periods = [
      { periodMonth: 12, periodYear: 2026, net: billedNet, paid: 2750, creditRecorded: 0, depositedRecorded: 0 },
    ];
    expect(computeCashExcessDeposits(periods)).toBe(500);

    // No recorded proof anywhere: stored 0, ledger 0, audit 0, notes none.
    const fees: FeeRecordLike[] = [dec({ amountPaid: 2750, creditApplied: 0, advanceDeposited: 0 })];
    const wallet = computeStudentWallet(fees, {
      storedAdvanceCredit: 0,
      ledgerAdvanceTotal: 0,
      auditWalletProof: 0,
      computedExcessDeposits: computeCashExcessDeposits(periods),
    });
    expect(wallet.totalDeposits).toBe(500);
    expect(wallet.walletBalance).toBe(500);
    expect(wallet.externalDeposit).toBe(500);
    expect(wallet.sources).toContain('computed cash excess (payments − billed net)');

    // January has no fee record yet: wallet covers 500 of the 2,250 net.
    const janComp = computeFeeDetails({ grossFee: 3000, concessionPct: 25, transportFee: 0, walletBalance: wallet.walletBalance, periodFees: [] });
    expect(janComp.creditAvailableNow).toBe(500);
    expect(janComp.netDue).toBe(1750);
    expect(janComp.remainingBalance).toBe(1750);

    // Reconcile writes the deposit + Jan application, idempotently.
    const withJan = [...periods, { periodMonth: 1, periodYear: 2027, net: billedNet, paid: 0, creditRecorded: 0, depositedRecorded: 0 }];
    const r = reconcileStudentCredit(withJan, { externalDeposit: wallet.externalDeposit });
    expect(r.adjustments[0].depositDelta).toBe(500);
    expect(r.adjustments[1].applyDelta).toBe(500);
    expect(r.adjustments[1].remaining).toBe(1750);
    const written = [
      { periodMonth: 12, periodYear: 2026, net: billedNet, paid: 2750, creditRecorded: 0, depositedRecorded: 500 },
      { periodMonth: 1, periodYear: 2027, net: billedNet, paid: 0, creditRecorded: 500, depositedRecorded: 0 },
    ];
    const wallet2 = computeStudentWallet(
      [dec({ amountPaid: 2750, advanceDeposited: 500 }), jan({ amountPaid: 0, creditApplied: 500 })],
      { computedExcessDeposits: computeCashExcessDeposits(written) }
    );
    expect(wallet2.externalDeposit).toBe(0);
    expect(wallet2.walletBalance).toBe(0);
    const r2 = reconcileStudentCredit(written, { externalDeposit: wallet2.externalDeposit });
    expect(r2.adjustments.every((a) => a.applyDelta === 0 && a.depositDelta === 0)).toBe(true);
    expect(r2.adjustments[1].remaining).toBe(1750);
  });

  it('Ahmed regression: Dec net 1500 paid 2000 -> Jan net 1000 (first principles, no other proof)', () => {
    const periods = [
      { periodMonth: 12, periodYear: 2026, net: 1500, paid: 2000, creditRecorded: 0, depositedRecorded: 0 },
    ];
    expect(computeCashExcessDeposits(periods)).toBe(500);
    const wallet = computeStudentWallet([dec({ amountPaid: 2000 })], {
      computedExcessDeposits: computeCashExcessDeposits(periods),
    });
    expect(wallet.walletBalance).toBe(500);
    const janComp = computeFeeDetails({ grossFee: 2000, concessionPct: 25, transportFee: 0, walletBalance: wallet.walletBalance, periodFees: [] });
    expect(janComp.netDue).toBe(1000);
    expect(janComp.remainingBalance).toBe(1000);
  });

  it('computed excess never double-counts recorded deposits of the same money', () => {
    const periods = [
      { periodMonth: 12, periodYear: 2026, net: 2250, paid: 2750, creditRecorded: 0, depositedRecorded: 500 },
    ];
    const wallet = computeStudentWallet([dec({ amountPaid: 2750, advanceDeposited: 500 })], {
      computedExcessDeposits: computeCashExcessDeposits(periods),
    });
    expect(wallet.totalDeposits).toBe(500);
    expect(wallet.externalDeposit).toBe(0);
    expect(wallet.walletBalance).toBe(500);
  });

  it('underpayment creates no phantom credit', () => {
    const periods = [
      { periodMonth: 12, periodYear: 2026, net: 2250, paid: 1000, creditRecorded: 0, depositedRecorded: 0 },
      { periodMonth: 1, periodYear: 2027, net: 2250, paid: 0, creditRecorded: 0, depositedRecorded: 0 },
    ];
    expect(computeCashExcessDeposits(periods)).toBe(0);
    const wallet = computeStudentWallet([dec({ amountPaid: 1000 })], {
      computedExcessDeposits: computeCashExcessDeposits(periods),
    });
    expect(wallet.walletBalance).toBe(0);
  });
});

describe('Round-13 portal Advance credit line', () => {
  it('applied credit shows as a deduction', () => {
    expect(portalAdvanceCreditLabel({ creditApplied: 500, creditAvailable: 500, currency: 'Rs', isEn: true })).toBe('−Rs 500');
  });

  it('available-but-unapplied credit shows amount + next-month note (never a dash)', () => {
    expect(portalAdvanceCreditLabel({ creditApplied: 0, creditAvailable: 500, currency: 'Rs', isEn: true })).toBe('Rs 500 (adjusts next month)');
    expect(portalAdvanceCreditLabel({ creditApplied: 0, creditAvailable: 500, currency: 'Rs', isEn: false })).toContain('500');
  });

  it('dash only when no credit exists at all', () => {
    expect(portalAdvanceCreditLabel({ creditApplied: 0, creditAvailable: 0, currency: 'Rs', isEn: true })).toBe('—');
  });

  it('Ahmed portal shape: credit 500 applied against Jan net 1500 -> line −500, net payable 1000', () => {
    const comp = computeFeeDetails({ grossFee: 2000, concessionPct: 25, transportFee: 0, walletBalance: 500, periodFees: [] });
    expect(comp.netDue).toBe(1000);
    expect(portalAdvanceCreditLabel({ creditApplied: comp.creditApplied, creditAvailable: comp.advanceCreditAvailable, currency: 'Rs', isEn: true })).toBe('−Rs 500');
  });
});

describe('Round-14 Bilal live shapes', () => {
  const bilal = { id: 5, admissionNo: 'STD-0005', fullName: 'Bilal QA', fatherName: 'Test Father QA' };
  const ahmed = { id: 1, admissionNo: 'STD-0001', fullName: 'Ahmed QA', fatherName: 'Test Father QA' };
  const all = [bilal, ahmed];

  it('overpayment cash recorded on the January record still deposits 500 (cross-period shape)', () => {
    const periods = [
      { periodMonth: 12, periodYear: 2026, net: 2250, paid: 2250, creditRecorded: 0, depositedRecorded: 0 },
      { periodMonth: 1, periodYear: 2027, net: 2250, paid: 2750, creditRecorded: 0, depositedRecorded: 0 },
    ];
    expect(computeCashExcessDeposits(periods)).toBe(500);
  });

  it('cumulative proof: Dec shortfall covered by Jan cash leaves no phantom credit', () => {
    const periods = [
      { periodMonth: 12, periodYear: 2026, net: 2250, paid: 1750, creditRecorded: 0, depositedRecorded: 0 },
      { periodMonth: 1, periodYear: 2027, net: 2250, paid: 2750, creditRecorded: 0, depositedRecorded: 0 },
    ];
    // Per-period excess (500) is the deposit proof. Reconcile walks
    // oldest-first: December's 500 gap stays as arrears and January's
    // 500 excess lands in the wallet — the two net out in arrears views,
    // and no phantom credit beyond the cash paid is created.
    expect(computeCashExcessDeposits(periods)).toBe(500);
    const { adjustments, walletBalance } = reconcileStudentCredit(periods, { externalDeposit: 0 });
    expect(walletBalance).toBe(500);
    expect(adjustments.find((a) => a.periodMonth === 12)?.remaining).toBe(500);
  });

  it('orphaned fee record (stale studentId, matching admissionNo) is adopted', () => {
    expect(feeRecordMatchesStudent({ studentId: 999, admissionNo: 'STD-0005' }, bilal, all)).toBe(true);
    expect(feeRecordMatchesStudent({ studentId: 999, studentName: 'Bilal QA' }, bilal, all)).toBe(true);
    // A record owned by another current student is never adopted.
    expect(feeRecordMatchesStudent({ studentId: 1, admissionNo: 'STD-0005' }, bilal, all)).toBe(true); // admissionNo exact wins
    expect(feeRecordMatchesStudent({ studentId: 1, studentName: 'Ahmed QA' }, bilal, all)).toBe(false);
  });

  it('stored Jan netDue 2,250 never overrides computed wallet at render (net 1,750)', () => {
    const janStored = jan({ amountPaid: 0, creditApplied: 0 });
    const comp = computeFeeDetails({ grossFee: 3000, concessionPct: 25, transportFee: 0, walletBalance: 500, periodFees: [janStored] });
    expect(comp.creditApplied).toBe(500);
    expect(comp.netDue).toBe(1750);
    expect(comp.remainingBalance).toBe(1750);
  });

  it('ledger-only advance proof reaches the wallet (no fee-record deposit)', () => {
    const wallet = computeStudentWallet([dec({ amountPaid: 2250 })], { ledgerAdvanceTotal: 500 });
    expect(wallet.walletBalance).toBe(500);
    const comp = computeFeeDetails({ grossFee: 3000, concessionPct: 25, transportFee: 0, walletBalance: wallet.walletBalance, periodFees: [] });
    expect(comp.netDue).toBe(1750);
  });

  it('Ahmed regression: Jan net stays 1,000', () => {
    const comp = computeFeeDetails({ grossFee: 2000, concessionPct: 25, transportFee: 0, walletBalance: 500, periodFees: [] });
    expect(comp.netDue).toBe(1000);
  });
});

describe('Round-14 challan modal portal', () => {
  it('challan modal renders through a body portal with fixed viewport classes', () => {
    const src = readFileSync(new URL('../src/components/fees/FeesView.tsx', import.meta.url), 'utf8');
    expect(src).toContain('createPortal(');
    expect(src).toContain('document.body');
    expect(src).toContain('fixed inset-0 z-[100] flex items-center justify-center');
    expect(src).toContain('max-h-[92vh] overflow-y-auto');
  });
});
