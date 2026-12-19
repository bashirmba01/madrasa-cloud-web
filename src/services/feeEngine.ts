/**
 * Pure fee math — single source of truth for student fee computation.
 *
 * Money rules (Round-7 fix for the overpayment double-count bug):
 * - Every fee record carries numeric `creditApplied` (advance wallet credit
 *   consumed by that payment) and `advanceDeposited` (overpayment added to
 *   the wallet by that payment). Notes text is display-only.
 * - Remaining for a period = gross − Σ cash paid − Σ creditApplied − credit
 *   still available in the wallet that can cover this period.
 * - Wallet balance is derived: Σ advanceDeposited − Σ creditApplied across
 *   all periods (reconciled on load; legacy note-parsed records included).
 */

export interface FeeRecordLike {
  amountPaid?: number;
  creditApplied?: number;
  advanceDeposited?: number;
  notes?: string;
  periodMonth: number;
  periodYear: number;
}

export interface FeeComputation {
  grossFee: number;
  transportFee: number;
  discountedTuition: number;
  concessionPct: number;
  netBeforeCredit: number;
  /** Cash actually received for the period (Σ amountPaid). */
  paidAmount: number;
  /** Advance credit already recorded on fee records for the period. */
  creditRecorded: number;
  /** Wallet credit still available that can cover this period. */
  creditAvailableNow: number;
  /** Total credit counting toward this period (recorded + available). */
  creditApplied: number;
  advanceCreditAvailable: number;
  /** Cash still to collect for the period after all credit. */
  netDue: number;
  remainingBalance: number;
}

export function computeFeeDetails(input: {
  grossFee: number;
  concessionPct: number;
  transportFee: number;
  walletBalance: number;
  periodFees: FeeRecordLike[];
}): FeeComputation {
  const grossFee = Math.max(0, Number(input.grossFee) || 0);
  const concessionPct = Math.max(0, Math.min(100, Number(input.concessionPct) || 0));
  const transportFee = Math.max(0, Number(input.transportFee) || 0);
  const discountedTuition = Math.max(0, Math.round(grossFee * (1 - concessionPct / 100)));
  const netBeforeCredit = discountedTuition + transportFee;

  const paidAmount = input.periodFees.reduce((s, f) => s + (Number(f.amountPaid) || 0), 0);
  const creditRecorded = input.periodFees.reduce((s, f) => s + (Number(f.creditApplied) || 0), 0);
  const wallet = Math.max(0, Number(input.walletBalance) || 0);
  const uncovered = Math.max(0, netBeforeCredit - paidAmount - creditRecorded);
  const creditAvailableNow = Math.min(wallet, uncovered);
  const creditApplied = creditRecorded + creditAvailableNow;
  const netDue = Math.max(0, netBeforeCredit - creditApplied);
  const remainingBalance = Math.max(0, netDue - paidAmount);

  return {
    grossFee,
    transportFee,
    discountedTuition,
    concessionPct,
    netBeforeCredit,
    paidAmount,
    creditRecorded,
    creditAvailableNow,
    creditApplied,
    advanceCreditAvailable: wallet,
    netDue,
    remainingBalance,
  };
}

export interface PaymentApplication {
  creditUsed: number;
  advanceDepositedNow: number;
  tuitionAppliedNow: number;
  remainingBalance: number;
  nextWalletBalance: number;
  netDue: number;
}

/**
 * Apply a new cash payment against a period computation.
 * The wallet credit is consumed exactly once (recorded as creditApplied on
 * the new fee record), and any cash beyond the uncovered balance becomes a
 * new wallet deposit.
 */
export function applyPayment(comp: FeeComputation, paidNowRaw: number): PaymentApplication {
  const paidNow = Math.max(0, Number(paidNowRaw) || 0);
  const creditUsed = comp.creditAvailableNow;
  const uncoveredAfterCredit = Math.max(0, comp.netBeforeCredit - comp.paidAmount - comp.creditRecorded - creditUsed);
  const tuitionAppliedNow = Math.min(paidNow, uncoveredAfterCredit);
  const advanceDepositedNow = Math.max(0, paidNow - tuitionAppliedNow);
  const remainingBalance = Math.max(0, uncoveredAfterCredit - tuitionAppliedNow);
  const nextWalletBalance = Math.max(0, comp.advanceCreditAvailable - creditUsed + advanceDepositedNow);
  const netDue = Math.max(0, comp.netBeforeCredit - comp.creditRecorded - creditUsed);
  return { creditUsed, advanceDepositedNow, tuitionAppliedNow, remainingBalance, nextWalletBalance, netDue };
}

/** Derive the wallet balance from fee records (deposits − applied credit). */
export function deriveWalletBalance(allFees: FeeRecordLike[]): number {
  const deposits = allFees.reduce((s, f) => s + (Number(f.advanceDeposited) || 0), 0);
  const applied = allFees.reduce((s, f) => s + (Number(f.creditApplied) || 0), 0);
  return Math.max(0, deposits - applied);
}

const ADVANCE_ADJUSTED_RE = /Advance Adjusted:\s*-?\s*Rs\.?\s*([\d,]+)/i;
const ADVANCE_ADDED_RE = /Advance Credit Added:\s*\+?\s*Rs\.?\s*([\d,]+)/i;
const ADVANCE_SAVED_RE = /Advance Credit Saved:\s*Rs\.?\s*([\d,]+)/i;

function parseAmount(m: RegExpMatchArray | null): number {
  if (!m) return 0;
  const n = Number(String(m[1]).replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * One-time legacy migration: fee records written before numeric credit
 * fields existed stored credit movements only in notes text. Parse them
 * into numeric fields. Returns true when the record changed.
 */
export function migrateLegacyFeeCredit<T extends FeeRecordLike>(fee: T): boolean {
  let changed = false;
  const notes = String(fee.notes || '');
  if (fee.creditApplied === undefined) {
    const v = parseAmount(notes.match(ADVANCE_ADJUSTED_RE));
    if (v > 0) {
      fee.creditApplied = v;
      changed = true;
    }
  }
  if (fee.advanceDeposited === undefined) {
    const v = parseAmount(notes.match(ADVANCE_ADDED_RE)) || parseAmount(notes.match(ADVANCE_SAVED_RE));
    if (v > 0) {
      fee.advanceDeposited = v;
      changed = true;
    }
  }
  return changed;
}
