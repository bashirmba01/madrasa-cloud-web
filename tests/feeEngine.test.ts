import { describe, it, expect } from 'vitest';
import {
  computeFeeDetails,
  applyPayment,
  deriveWalletBalance,
  migrateLegacyFeeCredit,
  FeeRecordLike,
} from '../src/services/feeEngine';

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
