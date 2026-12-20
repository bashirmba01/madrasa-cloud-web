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
  /** Late fine accrued for the period (Round-15 D6; 0 when on time). */
  lateFine: number;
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
  /**
   * Late fine accrued for the period (Round-15 D6). Added to the billed
   * net so Net Payable, Collect and receipts all include it. Defaults to
   * 0 — callers that do not pass it keep the exact Round-13/14 credit
   * behaviour (Bilal/Ahmed).
   */
  lateFine?: number;
}): FeeComputation {
  const grossFee = Math.max(0, Number(input.grossFee) || 0);
  const concessionPct = Math.max(0, Math.min(100, Number(input.concessionPct) || 0));
  const transportFee = Math.max(0, Number(input.transportFee) || 0);
  const lateFine = Math.max(0, Number(input.lateFine) || 0);
  const discountedTuition = Math.max(0, Math.round(grossFee * (1 - concessionPct / 100)));
  const netBeforeCredit = discountedTuition + transportFee + lateFine;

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
    lateFine,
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

export interface TransportEnrollmentLike {
  studentId: number;
  monthlyFee?: number;
  startDate?: string;
  isActive?: boolean;
  status?: string;
}

/**
 * Monthly transport fee billed for a period (Remaining-fixes item 1).
 * Only ACTIVE enrollments bill, and only for periods on/after the
 * enrollment start month — a student who joins transport in March is
 * never billed transport for January. When several enrollments match,
 * the latest startDate wins (route change).
 */
export function transportFeeForPeriod(
  enrollments: TransportEnrollmentLike[] | undefined | null,
  studentId: number,
  periodMonth: number,
  periodYear: number
): number {
  if (!enrollments || enrollments.length === 0) return 0;
  const targetIdx = periodYear * 12 + (periodMonth - 1);
  let best: { startIdx: number; fee: number } | null = null;
  for (const e of enrollments) {
    if (Number(e.studentId) !== Number(studentId)) continue;
    if (e.isActive === false) continue;
    const st = String(e.status || '').toLowerCase();
    if (st === 'inactive' || st === 'cancelled' || st === 'canceled') continue;
    let startIdx = -Infinity;
    const m = String(e.startDate || '').match(/^(\d{4})-(\d{2})/);
    if (m) startIdx = Number(m[1]) * 12 + (Number(m[2]) - 1);
    if (startIdx > targetIdx) continue;
    const fee = Math.max(0, Number(e.monthlyFee) || 0);
    if (!best || startIdx >= best.startIdx) best = { startIdx, fee };
  }
  return best ? best.fee : 0;
}

export interface TransportEnrollmentRecord {
  id: string;
  studentId: number;
  routeId: string;
  stopName: string;
  monthlyFee: number;
  startDate: string;
  isActive: boolean;
  status?: string;
}

/**
 * Student-Edit transport sync (single source = fleet enrollment).
 * Builds the enrollment to persist from the Edit form: enabled with a
 * fee creates/updates the student's enrollment (start month preserved
 * on update); disabled deactivates it. Returns null when nothing
 * should change (disabled and no enrollment exists).
 */
export function buildTransportEnrollment(
  existing: TransportEnrollmentRecord | undefined,
  studentId: number,
  input: { enabled: boolean; routeId?: string; monthlyFee?: number; stopName?: string },
  todayIso: string,
  newId: string
): TransportEnrollmentRecord | null {
  if (!input.enabled) {
    if (!existing) return null;
    return { ...existing, isActive: false };
  }
  const fee = Math.max(0, Number(input.monthlyFee) || 0);
  if (existing) {
    return {
      ...existing,
      routeId: input.routeId || existing.routeId,
      stopName: input.stopName ?? existing.stopName,
      monthlyFee: fee,
      isActive: true,
    };
  }
  return {
    id: newId,
    studentId,
    routeId: input.routeId || '',
    stopName: input.stopName || '',
    monthlyFee: fee,
    startDate: todayIso,
    isActive: true,
  };
}

export interface ComponentSettlement {
  tuition: number;
  transport: number;
  fine: number;
}

export interface ComponentAllocation {
  /** Portions of THIS payment (cash + credit) settling each component. */
  tuitionNow: number;
  transportNow: number;
  fineNow: number;
  settledAfter: ComponentSettlement;
  remaining: ComponentSettlement;
}

/**
 * Settlement order for a period payment (Remaining-fixes item 1):
 * tuition first, then transport, then late fine. Wallet credit and
 * cash settle in the same order, so a partial payment can never mark
 * transport/fine settled while tuition is still open (the old ledger
 * split settled transport first). `settledBefore` is what earlier
 * payments + recorded credit already settled per component.
 */
export function allocateComponents(input: {
  discountedTuition: number;
  transportFee: number;
  lateFine: number;
  settledBefore: ComponentSettlement;
  /** Cash + wallet credit applied by this payment toward the period. */
  appliedNow: number;
}): ComponentAllocation {
  const due: ComponentSettlement = {
    tuition: Math.max(0, Number(input.discountedTuition) || 0),
    transport: Math.max(0, Number(input.transportFee) || 0),
    fine: Math.max(0, Number(input.lateFine) || 0),
  };
  const before: ComponentSettlement = {
    tuition: Math.min(due.tuition, Math.max(0, Number(input.settledBefore.tuition) || 0)),
    transport: Math.min(due.transport, Math.max(0, Number(input.settledBefore.transport) || 0)),
    fine: Math.min(due.fine, Math.max(0, Number(input.settledBefore.fine) || 0)),
  };
  let left = Math.max(0, Number(input.appliedNow) || 0);
  const take = (need: number) => {
    const got = Math.min(need, left);
    left -= got;
    return got;
  };
  const tuitionNow = take(due.tuition - before.tuition);
  const transportNow = take(due.transport - before.transport);
  const fineNow = take(due.fine - before.fine);
  const settledAfter: ComponentSettlement = {
    tuition: before.tuition + tuitionNow,
    transport: before.transport + transportNow,
    fine: before.fine + fineNow,
  };
  return {
    tuitionNow,
    transportNow,
    fineNow,
    settledAfter,
    remaining: {
      tuition: due.tuition - settledAfter.tuition,
      transport: due.transport - settledAfter.transport,
      fine: due.fine - settledAfter.fine,
    },
  };
}

/**
 * Replay earlier period settlements in tuition→transport→fine order
 * from record totals (legacy records without component snapshots).
 * Fine cash is tracked separately via lateFinePaid.
 */
export function settledBeforeFromRecords(
  records: (FeeRecordLike & { lateFinePaid?: number; transportPaid?: number })[],
  discountedTuition: number,
  transportFee: number
): ComponentSettlement {
  const fine = records.reduce((s, f) => s + (Number(f.lateFinePaid) || 0), 0);
  const recordedTransport = records.reduce((s, f) => s + (Number(f.transportPaid) || 0), 0);
  const cashAndCredit = records.reduce(
    (s, f) => s + Math.max(0, (Number(f.amountPaid) || 0) - (Number(f.lateFinePaid) || 0)) + (Number(f.creditApplied) || 0),
    0
  );
  if (recordedTransport > 0) {
    const transport = Math.min(Math.max(0, transportFee), recordedTransport);
    const tuition = Math.min(Math.max(0, discountedTuition), Math.max(0, cashAndCredit - transport));
    return { tuition, transport, fine };
  }
  const tuition = Math.min(Math.max(0, discountedTuition), cashAndCredit);
  const transport = Math.min(Math.max(0, transportFee), Math.max(0, cashAndCredit - tuition));
  return { tuition, transport, fine };
}

export interface PeriodCreditState {
  periodMonth: number;
  periodYear: number;
  /** Net payable for the period before any advance credit (tuition after concession + transport). */
  net: number;
  /** Σ amountPaid recorded for the period. */
  paid: number;
  /** Σ creditApplied already recorded for the period. */
  creditRecorded: number;
  /** Σ advanceDeposited already recorded for the period. */
  depositedRecorded: number;
  /**
   * Round-16: false for a billed month with no fee record yet (an
   * unpaid month nobody collected). Such months still participate in
   * FIFO allocation — credit must land on the FIRST unpaid billed
   * month, not the first month that happens to have a record.
   */
  hasRecords?: boolean;
}

export interface PeriodCreditAdjustment {
  periodMonth: number;
  periodYear: number;
  /** Additional creditApplied to write onto the period's records. */
  applyDelta: number;
  /** Additional advanceDeposited to write onto the period's records. */
  depositDelta: number;
  /** Remaining balance for the period after reconciliation. */
  remaining: number;
  /**
   * Round-16: total creditApplied this period should carry after
   * reconciliation (FIFO-allowed recorded credit + applyDelta).
   */
  creditAppliedTarget: number;
  /**
   * Round-16: recorded credit above what FIFO allows at this period
   * (a previous reconcile stamped it here because an earlier billed
   * month had no record). The caller must REMOVE this much
   * creditApplied from the period's records — the credit belongs to
   * the earlier month.
   */
  creditCorrection: number;
  /** Wallet balance after this period's allocation step. */
  walletAfter: number;
}

/** One FIFO credit application, for explainable ledger history lines. */
export interface CreditAllocation {
  periodMonth: number;
  periodYear: number;
  /** Credit applied to this period (recorded-allowed + newly allocated). */
  amount: number;
  /** Portion that was already recorded on fee records (FIFO-allowed). */
  recordedPart: number;
  /** Portion newly allocated by this reconciliation. */
  allocatedPart: number;
}

/**
 * Reconcile a student's advance credit across their whole payment history
 * (Round-8 legacy fix). Legacy overpayments were recorded as plain cash
 * (amountPaid > net) with no numeric credit fields, so the wallet derived
 * from deposits alone missed them and later periods never adjusted.
 *
 * Walks periods oldest-first carrying the wallet: recorded credit consumes
 * the wallet, uncovered balances draw from it, and cash paid beyond the
 * period net deposits into it. The deltas are what must still be written
 * onto the period's fee records. Idempotent: once the deltas are written,
 * re-running returns zero deltas (recorded fields then cover everything).
 */
export function reconcileStudentCredit(
  periods: PeriodCreditState[],
  opts?: {
    /** Deposits proven by external sources (student wallet field / ledger)
     *  that are not yet recorded on any fee record. Attributed to
     *  externalPeriod (or the earliest period) as a deposit: it joins the
     *  wallet after that period's own apply step, exactly like a recorded
     *  deposit, and is returned inside that period's depositDelta so the
     *  caller writes it onto a fee record (making the next run see it as
     *  recorded — idempotent). */
    externalDeposit?: number;
    externalPeriod?: { periodMonth: number; periodYear: number };
  }
): {
  adjustments: PeriodCreditAdjustment[];
  walletBalance: number;
  externalDepositApplied: number;
  /** Round-16: every period that received credit, oldest first. */
  allocations: CreditAllocation[];
} {
  const sorted = [...periods].sort((a, b) => a.periodYear - b.periodYear || a.periodMonth - b.periodMonth);
  const externalDeposit = Math.max(0, Number(opts?.externalDeposit) || 0);
  // Attribute the external deposit to its origin period when that period
  // has records; otherwise to the earliest period. With no periods at
  // all it simply becomes the wallet balance.
  let externalKey: string | null = null;
  if (externalDeposit > 0 && sorted.length > 0) {
    const wanted = opts?.externalPeriod
      ? `${opts.externalPeriod.periodYear}:${opts.externalPeriod.periodMonth}`
      : null;
    const found = wanted ? sorted.find((p) => `${p.periodYear}:${p.periodMonth}` === wanted) : undefined;
    const target = found || sorted[0];
    externalKey = `${target.periodYear}:${target.periodMonth}`;
  }
  let wallet = sorted.length === 0 ? externalDeposit : 0;
  const adjustments: PeriodCreditAdjustment[] = [];
  const allocations: CreditAllocation[] = [];
  for (const p of sorted) {
    const net = Math.max(0, Number(p.net) || 0);
    const paid = Math.max(0, Number(p.paid) || 0);
    const creditRecorded = Math.max(0, Number(p.creditRecorded) || 0);
    const depositedRecorded = Math.max(0, Number(p.depositedRecorded) || 0);
    const externalHere = externalKey === `${p.periodYear}:${p.periodMonth}` ? externalDeposit : 0;

    // Round-16 FIFO guard: recorded credit is only honoured up to what
    // the wallet actually holds at this point in the chronological
    // walk. A previous reconcile (record-bearing months only) could
    // stamp Bilal's Rs 500 onto a later month because January 2026 —
    // the first unpaid billed month — had no fee record and was
    // skipped. That stamp is a misallocation: the excess over the
    // FIFO-allowed amount is corrected away here, and the wallet it
    // wrongly consumed is freed for the earlier month (which the walk
    // has already visited, so the correction is what makes the total
    // applied equal total deposits exactly once).
    const allowedRecorded = Math.min(creditRecorded, wallet);
    const creditCorrection = creditRecorded - allowedRecorded;
    wallet -= allowedRecorded;

    let uncovered = net - paid - allowedRecorded;
    let applyDelta = 0;
    if (uncovered > 0 && wallet > 0) {
      applyDelta = Math.min(wallet, uncovered);
      wallet -= applyDelta;
      uncovered -= applyDelta;
    }

    // Deposits for this period: recorded + external-attributed, or the
    // cash excess beyond net — whichever proves more. The external
    // deposit and the cash excess are usually the SAME money (the
    // overpayment that created the wallet), so they must never add up.
    const excess = paid + allowedRecorded + applyDelta - net;
    const totalDepositThisPeriod = Math.max(depositedRecorded + externalHere, excess > 0 ? excess : 0);
    const depositDelta = totalDepositThisPeriod - depositedRecorded;
    wallet += totalDepositThisPeriod;

    const creditAppliedTarget = allowedRecorded + applyDelta;
    if (creditAppliedTarget > 0) {
      allocations.push({
        periodMonth: p.periodMonth,
        periodYear: p.periodYear,
        amount: creditAppliedTarget,
        recordedPart: allowedRecorded,
        allocatedPart: applyDelta,
      });
    }
    adjustments.push({
      periodMonth: p.periodMonth,
      periodYear: p.periodYear,
      applyDelta,
      depositDelta,
      remaining: Math.max(0, uncovered),
      creditAppliedTarget,
      creditCorrection,
      walletAfter: wallet,
    });
  }
  return { adjustments, walletBalance: wallet, externalDepositApplied: externalKey ? externalDeposit : 0, allocations };
}

/**
 * Round-17: synthesize every BILLED month for the FIFO walk.
 *
 * Round-16 synthesized recordless months only from the earliest RECORD
 * through the CURRENT month. Two live failures followed (real backup
 * shapes, 2026-12-19):
 *   - Ahmed (Dec 2026 record, Rs 500 deposit): January 2027 — the
 *     month being viewed — is after the current month, so no
 *     allocation entry existed; the credit rendered as "available
 *     500" and was never deducted (base 1,500 instead of 1,000).
 *   - Bilal (no fee records at all; his Rs 500 lives only as an
 *     external/audit-proven deposit): no periods were built, so the
 *     deposit never allocated (base 2,250 instead of 1,750) and no
 *     Family-ledger credit line appeared.
 *
 * The walk now starts at the admission month (or earliest record,
 * whichever is earlier) and ends at the latest of: latest record,
 * next month (the next billed month), and the period being viewed.
 * Lifecycle-ended students stop at their latest record month.
 */
export function synthesizeBilledPeriods(
  recordStates: PeriodCreditState[],
  opts: {
    /** Billed net for synthesized months (gross − concession + transport). */
    billedNet: number;
    /** Period-varying billed net (transport starts mid-year); wins over billedNet. */
    billedNetForPeriod?: (periodMonth: number, periodYear: number) => number;
    /** Student admission month (walk start when earlier than records). */
    admissionPeriod?: { periodMonth: number; periodYear: number } | null;
    /** Period being viewed/computed — always covered by the walk. */
    throughPeriod?: { periodMonth: number; periodYear: number } | null;
    /** "Today" for the current-month bound (injectable for tests). */
    now?: Date;
    /** Graduated/left students: no synthesized future months. */
    lifecycleEnded?: boolean;
  }
): PeriodCreditState[] {
  const idx = (y: number, m: number) => y * 12 + (m - 1);
  const now = opts.now instanceof Date && !Number.isNaN(opts.now.getTime()) ? opts.now : new Date();
  const currentIdx = idx(now.getFullYear(), now.getMonth() + 1);
  const recordIdx = recordStates.map((p) => idx(p.periodYear, p.periodMonth));
  const admissionIdx =
    opts.admissionPeriod &&
    Number.isInteger(opts.admissionPeriod.periodMonth) &&
    opts.admissionPeriod.periodMonth >= 1 &&
    opts.admissionPeriod.periodMonth <= 12
      ? idx(opts.admissionPeriod.periodYear, opts.admissionPeriod.periodMonth)
      : null;
  const startIdx = Math.min(
    ...(recordIdx.length > 0 ? recordIdx : [currentIdx]),
    ...(admissionIdx !== null ? [admissionIdx] : [])
  );
  const latestIdx = recordIdx.length > 0 ? Math.max(...recordIdx) : startIdx;
  const throughIdx = opts.throughPeriod
    ? idx(opts.throughPeriod.periodYear, opts.throughPeriod.periodMonth)
    : null;
  // Active students: cover through the next billed month (current+1)
  // and the viewed period, whichever is later — credit must be able
  // to land on the next billed month, not sit "available" forever.
  const endIdx = opts.lifecycleEnded
    ? latestIdx
    : Math.max(latestIdx, currentIdx + 1, throughIdx ?? 0);
  const have = new Set(recordIdx);
  const synthesized: PeriodCreditState[] = [];
  // Cap the walk at 60 months, END-anchored: a student admitted >5
  // years ago with no records must still have the walk reach the
  // current/next billed month (a start-anchored cap stopped short).
  const walkStart = Math.max(startIdx, endIdx - 59);
  for (let i = walkStart; i <= endIdx; i++) {
    if (have.has(i)) continue;
    const pm = (i % 12) + 1;
    const py = Math.floor(i / 12);
    synthesized.push({
      periodMonth: pm,
      periodYear: py,
      net: Math.max(0, Number(opts.billedNetForPeriod ? opts.billedNetForPeriod(pm, py) : opts.billedNet) || 0),
      paid: 0,
      creditRecorded: 0,
      depositedRecorded: 0,
      hasRecords: false,
    });
  }
  return [...recordStates, ...synthesized].sort(
    (a, b) => a.periodYear - b.periodYear || a.periodMonth - b.periodMonth
  );
}

/**
 * Round-13 first-principles deposit proof: for each billed period, cash
 * paid beyond the period's net (after recorded credit) is an advance
 * deposit — Σ max(0, paid + creditRecorded − net). This needs no notes,
 * ledger, audit or stored-field proof: the money itself is the proof.
 * Period `net` MUST be the billed net (gross − concession − discount +
 * transport), never a stored payable that was inflated to the amount
 * paid (that reconstruction swallowed Bilal's overpayment: stored
 * netDue 2,750 vs billed net 2,250 → excess 0).
 */
export function computeCashExcessDeposits(periods: PeriodCreditState[]): number {
  // Round-14: two proofs, take the larger. Per-period excess catches a
  // single month's overpayment; cumulative excess (Σpaid − Σnet) catches
  // overpayments whose cash was recorded against a different period than
  // the one billed (e.g. December's extra Rs 500 sitting on a January
  // record). Neither can double-count: both measure the same cash.
  let perPeriod = 0;
  let totalPaid = 0;
  let totalNet = 0;
  for (const p of periods) {
    const net = Math.max(0, Number(p.net) || 0);
    const paid = Math.max(0, Number(p.paid) || 0);
    const creditRecorded = Math.max(0, Number(p.creditRecorded) || 0);
    perPeriod += Math.max(0, paid + creditRecorded - net);
    totalPaid += paid + creditRecorded;
    totalNet += net;
  }
  const cumulative = Math.max(0, totalPaid - totalNet);
  return Math.max(perPeriod, cumulative);
}

/**
 * Round-14: does a fee record belong to this student? Primary key is
 * studentId, but legacy/CSV-imported records can be orphaned under a
 * stale studentId (student re-imported with a new id) while still
 * carrying the admission number / name. An orphaned record (its
 * studentId matches NO current student) is adopted when its admission
 * number matches exactly, or its name text matches unambiguously.
 * Records owned by a different current student are never adopted.
 */
export function feeRecordMatchesStudent(
  record: { studentId?: number | string; admissionNo?: string; studentName?: string },
  student: StudentMatchIdentity,
  allStudents: StudentMatchIdentity[] = []
): boolean {
  if (Number(record.studentId) === Number(student.id)) return true;
  const adm = normalizeMatchText(student.admissionNo || '');
  const recAdm = normalizeMatchText(record.admissionNo || '');
  if (adm && recAdm && adm === recAdm) return true;
  const ownedByOther =
    allStudents.length > 0 &&
    allStudents.some((s) => Number(s.id) === Number(record.studentId) && Number(s.id) !== Number(student.id));
  if (ownedByOther) return false;
  const text = `${record.studentName || ''} ${record.admissionNo || ''}`.trim();
  return text ? textMatchesStudent(text, student, allStudents) : false;
}

/**
 * Student-portal "Advance credit" breakdown line (Round-13). The line
 * must never show a dash while credit exists: applied credit shows as a
 * deduction, unapplied-but-available credit shows its amount with a
 * next-month note. Returns the display text (currency passed in).
 */
export function portalAdvanceCreditLabel(input: {
  creditApplied: number;
  creditAvailable: number;
  currency: string;
  isEn: boolean;
}): string {
  const applied = Math.max(0, Number(input.creditApplied) || 0);
  const available = Math.max(0, Number(input.creditAvailable) || 0);
  if (applied > 0) return `−${input.currency} ${applied.toLocaleString()}`;
  if (available > 0) {
    return input.isEn
      ? `${input.currency} ${available.toLocaleString()} (adjusts next month)`
      : `${input.currency} ${available.toLocaleString()} (اگلے ماہ ایڈجسٹ)`;
  }
  return '—';
}

export interface WalletSources {
  /** Student-level stored wallet balance (Round-5 credit wallet field). */
  storedAdvanceCredit?: number;
  /** Σ accounts-ledger 'Advance Fee Credit' entries for the student. */
  ledgerAdvanceTotal?: number;
  /**
   * Deposits proven from first principles (Round-13): cash actually paid
   * beyond each period's billed net (gross − concession − discount +
   * transport). Authoritative when larger than every recorded source —
   * Bilal's Rs 500 existed only as paid 2,750 vs billed net 2,250, and
   * every recorded proof (notes/ledger/audit/stored field) missed it.
   */
  computedExcessDeposits?: number;
  /**
   * Deposits proven by the audit log: max over matching 'Fee Payment'
   * entries of (wallet balance after that payment + credit already
   * applied by then). Last-resort proof when the original payment
   * record and ledger entry are both gone (Round-11 Bilal case).
   */
  auditWalletProof?: number;
}

/** Normalize free text for identity matching: lowercase, strip punctuation. */
export function normalizeMatchText(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchTokens(text: string): string[] {
  return normalizeMatchText(text).split(' ').filter(Boolean);
}

export interface StudentMatchIdentity {
  id: number;
  admissionNo?: string;
  fullName?: string;
  /** Fee/audit records may carry the Urdu name instead of the English one. */
  fullNameUrdu?: string;
  fatherName?: string;
}

/**
 * Does a free-text record (ledger description / party name / audit
 * details) belong to this student? Round-11: Round-9 matched only
 * `desc.includes(fullName)` or `desc.includes(admissionNo)`, which
 * missed Bilal's credit — his ledger proof was keyed by party name /
 * first name only. Match rules (any one is enough):
 *   1. admission number appears in the text;
 *   2. every token of the student's full name appears;
 *   3. first-name token + a father-name token both appear;
 *   4. first-name token appears AND no other student shares that
 *      first-name token (unambiguous first-name-only records).
 */
export function textMatchesStudent(
  text: string,
  student: StudentMatchIdentity,
  allStudents: StudentMatchIdentity[] = []
): boolean {
  const hay = normalizeMatchText(text);
  if (!hay) return false;
  const adm = normalizeMatchText(student.admissionNo || '');
  if (adm) {
    // Token-boundary admission match: 'std 00012' in text must NOT
    // match admission 'std 0001' (substring adoption would credit the
    // wrong student). Compare whole tokens and the space-compacted
    // token forms.
    const admCompact = adm.replace(/[\s-]+/g, '');
    const hayTokensAll = hay.split(' ').filter(Boolean);
    const tokenHit = hayTokensAll.some(
      (t) => t === adm || t.replace(/[\s-]+/g, '') === admCompact
    );
    const compactHit = hayTokensAll
      .map((t) => t.replace(/[\s-]+/g, ''))
      .some((t) => t === admCompact);
    const joinedHit = hayTokensAll.some(
      (_, i) => hayTokensAll.slice(i, i + 2).join('') === admCompact
    );
    if (tokenHit || compactHit || joinedHit) return true;
  }
  const urduTokens = matchTokens(student.fullNameUrdu || '');
  if (urduTokens.length > 0) {
    const haySet = new Set(hay.split(' '));
    if (urduTokens.every((t) => haySet.has(t))) return true;
  }
  const nameTokens = matchTokens(student.fullName || '');
  if (nameTokens.length === 0) return false;
  const hayTokens = new Set(hay.split(' '));
  if (nameTokens.every((t) => hayTokens.has(t))) return true;
  const first = nameTokens[0];
  if (!hayTokens.has(first)) return false;
  const fatherTokens = matchTokens(student.fatherName || '');
  if (fatherTokens.some((t) => hayTokens.has(t))) return true;
  if (allStudents.length > 0) {
    const sharesFirst = allStudents.some(
      (s) => Number(s.id) !== Number(student.id) && matchTokens(s.fullName || '')[0] === first
    );
    if (!sharesFirst) return true;
  }
  return false;
}

export interface StudentWallet {
  /** Advance credit available to apply right now. */
  walletBalance: number;
  /** Total deposits proven by any source (counted once). */
  totalDeposits: number;
  /** Σ creditApplied already recorded on fee records. */
  appliedRecorded: number;
  /** Σ advanceDeposited already recorded on fee records. */
  feeDeposits: number;
  /** Deposits proven externally but not yet on any fee record. */
  externalDeposit: number;
  /** Human-readable names of the sources that proved deposits. */
  sources: string[];
}

/**
 * Round-9 wallet derivation across EVERY credit source. The Round-5
 * credit wallet lived in three places: the student-level `advanceCredit`
 * field, fee-record notes ("Advance Credit Added: Rs. 500"), and accounts
 * ledger entries (category 'Advance Fee Credit'). Round-8 derived the
 * wallet from fee records alone, so when the original payment record was
 * lost/overwritten the credit vanished. Total deposits are the max over
 * the independent proofs (each proof counts the same money once):
 *   - fee-record deposits (numeric + notes-parsed by migration)
 *   - ledger advance total
 *   - stored balance + already-applied credit (deposits implied by the
 *     stored wallet field)
 */
export function computeStudentWallet(allFees: FeeRecordLike[], sources: WalletSources = {}): StudentWallet {
  const feeDeposits = allFees.reduce((s, f) => s + (Number(f.advanceDeposited) || 0), 0);
  const appliedRecorded = allFees.reduce((s, f) => s + (Number(f.creditApplied) || 0), 0);
  const stored = Math.max(0, Number(sources.storedAdvanceCredit) || 0);
  const ledgerTotal = Math.max(0, Number(sources.ledgerAdvanceTotal) || 0);
  const auditProof = Math.max(0, Number(sources.auditWalletProof) || 0);
  const computedExcess = Math.max(0, Number(sources.computedExcessDeposits) || 0);
  const storedImpliedDeposits = stored + appliedRecorded;
  const totalDeposits = Math.max(feeDeposits, ledgerTotal, storedImpliedDeposits, auditProof, computedExcess);
  const names: string[] = [];
  if (feeDeposits > 0) names.push('fee-record deposits');
  if (ledgerTotal > 0) names.push('accounts ledger Advance Fee Credit');
  if (stored > 0) names.push('student advanceCredit field');
  if (auditProof > 0) names.push('audit log wallet proof');
  if (computedExcess > 0) names.push('computed cash excess (payments − billed net)');
  return {
    walletBalance: Math.max(0, totalDeposits - appliedRecorded),
    totalDeposits,
    appliedRecorded,
    feeDeposits,
    externalDeposit: Math.max(0, totalDeposits - feeDeposits),
    sources: names,
  };
}

/** Derive the wallet balance from fee records (deposits − applied credit). */
export function deriveWalletBalance(allFees: FeeRecordLike[]): number {
  const deposits = allFees.reduce((s, f) => s + (Number(f.advanceDeposited) || 0), 0);
  const applied = allFees.reduce((s, f) => s + (Number(f.creditApplied) || 0), 0);
  return Math.max(0, deposits - applied);
}

const ADVANCE_ADJUSTED_RE = /Advance Adjusted:\s*-?\s*(?:Rs\.?|PKR|₨)?\s*([\d,]+)/i;
const ADVANCE_ADDED_RE = /Advance Credit Added:\s*\+?\s*(?:Rs\.?|PKR|₨)?\s*([\d,]+)/i;
const ADVANCE_SAVED_RE = /Advance Credit Saved:\s*(?:Rs\.?|PKR|₨)?\s*([\d,]+)/i;
// Round-11: older note shapes seen on legacy records whose numeric
// fields were later rewritten as 0 (sync overwrites), so the migration
// must parse whenever the numeric field is falsy, not only undefined.
const ADVANCE_HELD_RE = /Advance (?:Credit )?(?:Held|Saved|Added|Credit)[:\s]+\+?\s*(?:Rs\.?|PKR|₨)?\s*([\d,]+)/i;
const WALLET_CREDIT_RE = /Wallet Credit[:\s]+\+?\s*(?:Rs\.?|PKR|₨)?\s*([\d,]+)/i;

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
  // Parse whenever the numeric field is falsy (undefined OR 0): later
  // rewrites (cloud sync, teacher collection) stamped explicit 0 over
  // legacy records, which hid the notes-proven credit (Round-11).
  if (!fee.creditApplied) {
    const v = parseAmount(notes.match(ADVANCE_ADJUSTED_RE));
    if (v > 0) {
      fee.creditApplied = v;
      changed = true;
    }
  }
  if (!fee.advanceDeposited) {
    const v =
      parseAmount(notes.match(ADVANCE_ADDED_RE)) ||
      parseAmount(notes.match(ADVANCE_SAVED_RE)) ||
      parseAmount(notes.match(ADVANCE_HELD_RE)) ||
      parseAmount(notes.match(WALLET_CREDIT_RE));
    if (v > 0) {
      fee.advanceDeposited = v;
      changed = true;
    }
  }
  return changed;
}

// ---------------------------------------------------------------------------
// Round-15 (D3): fee period defaults
// ---------------------------------------------------------------------------

export interface FeePeriod {
  month: number; // 1-12
  year: number;
}

/** Current billing period from the local calendar date (D3 default). */
export function getCurrentFeePeriod(now: Date = new Date()): FeePeriod {
  const d = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  return { month: d.getMonth() + 1, year: d.getFullYear() };
}

export function isValidFeePeriod(p: unknown): p is FeePeriod {
  if (!p || typeof p !== 'object') return false;
  const { month, year } = p as { month?: unknown; year?: unknown };
  return (
    Number.isInteger(month) &&
    Number(month) >= 1 &&
    Number(month) <= 12 &&
    Number.isInteger(year) &&
    Number(year) >= 2000 &&
    Number(year) <= 2100
  );
}

/**
 * Resolve the period Fees should open on (D3): the period the user last
 * selected this session when it is valid, otherwise the current month
 * from the local date — never a stale January default.
 */
export function resolveFeePeriod(saved: unknown, now: Date = new Date()): FeePeriod {
  if (isValidFeePeriod(saved)) return { month: Number(saved.month), year: Number(saved.year) };
  return getCurrentFeePeriod(now);
}

// ---------------------------------------------------------------------------
// Round-15 (D6): late fine
// ---------------------------------------------------------------------------

/** Parse a YYYY-MM-DD (or Date) into a UTC day number; null when invalid. */
function toDayNumber(date: string | Date | null | undefined): number | null {
  if (date instanceof Date) {
    if (Number.isNaN(date.getTime())) return null;
    return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  }
  const m = String(date || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return Math.floor(Date.UTC(y, mo - 1, d) / 86400000);
}

/** Whole days `asOfDate` is past `dueDate` (0 when on time or invalid). */
export function daysOverdue(dueDate: string | Date, asOfDate: string | Date): number {
  const due = toDayNumber(dueDate);
  const asOf = toDayNumber(asOfDate);
  if (due === null || asOf === null) return 0;
  return Math.max(0, asOf - due);
}

/**
 * Late fine for an overdue challan (D6):
 *   max(0, daysOverdue) × ratePerDay, capped when a positive cap is set.
 * Due 2026-12-10 viewed 2026-12-20 at Rs 50/day → 10 × 50 = Rs 500.
 */
export function computeLateFine(
  dueDate: string | Date,
  asOfDate: string | Date,
  ratePerDay: number,
  cap?: number
): number {
  const rate = Math.max(0, Number(ratePerDay) || 0);
  if (rate <= 0) return 0;
  const fine = daysOverdue(dueDate, asOfDate) * rate;
  const capNum = Number(cap);
  return Number.isFinite(capNum) && capNum > 0 ? Math.min(fine, capNum) : fine;
}

/** Due-date ISO string for a billing period (due day clamped to month end). */
export function feeDueDateIso(periodMonth: number, periodYear: number, dueDayOfMonth: number): string {
  const month = Math.max(1, Math.min(12, Number(periodMonth) || 1));
  const year = Number(periodYear) || new Date().getFullYear();
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const day = Math.max(1, Math.min(lastDay, Number(dueDayOfMonth) || 10));
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export interface PeriodLateFine {
  dueDate: string;
  daysOverdue: number;
  lateFine: number;
}

/**
 * Late fine for one billing period (D6). A settled period (nothing
 * outstanding before the fine) accrues no fine — the fine only ever
 * attaches to a balance that is actually overdue.
 */
export function computePeriodLateFine(input: {
  periodMonth: number;
  periodYear: number;
  dueDayOfMonth: number;
  ratePerDay: number;
  cap?: number;
  /** ISO date the fine is viewed/paid on (defaults to today, local). */
  asOf?: string | Date;
  /** Balance outstanding before the fine; fine is 0 when this is 0. */
  outstandingBeforeFine?: number;
}): PeriodLateFine {
  const dueDate = feeDueDateIso(input.periodMonth, input.periodYear, input.dueDayOfMonth);
  const asOf = input.asOf ?? new Date();
  const overdue = daysOverdue(dueDate, asOf);
  const outstanding = input.outstandingBeforeFine;
  const lateFine =
    outstanding !== undefined && Math.max(0, Number(outstanding) || 0) <= 0
      ? 0
      : computeLateFine(dueDate, asOf, input.ratePerDay, input.cap);
  return { dueDate, daysOverdue: overdue, lateFine };
}

export interface PeriodFineTotal {
  /** Total fine assessed for the period (settled + still due). */
  fineTotal: number;
  /** Fine still due (fineTotal − fine cash already settled). */
  lateFine: number;
  /** Days overdue at settlement (or today when still outstanding). */
  daysOverdue: number;
  dueDate: string;
}

/**
 * Round-17: total late fine for a period, including a fine earned by
 * a LATE SETTLEMENT. The old accrual zeroed the fine once the tuition
 * balance reached zero, so a fee paid 2 days late (Fatima
 * FEE-261212050649: due Dec 10, paid Dec 12) showed Rs 100 fine in
 * Fees Details but Rs 0 on the printed voucher (Net 1,500 vs 1,600).
 * The fine is assessed at the moment the balance was settled: days
 * overdue on the settlement date × rate. While still outstanding it
 * keeps accruing to today. Assessed/settled record fields can only
 * raise the total (freeze), never lower it.
 */
export function computePeriodFineTotal(input: {
  periodMonth: number;
  periodYear: number;
  dueDayOfMonth: number;
  ratePerDay: number;
  cap?: number;
  asOf?: string | Date;
  /** Billed net before fine (tuition after concession + transport − credit). */
  netBeforeFine: number;
  /** Tuition cash payments for the period (fine cash excluded). */
  payments: { date?: string | null; amount: number }[];
  /** Fine cash already settled on the period's records. */
  fineSettled?: number;
  /** Fine total already assessed on the period's records (freeze floor). */
  assessedRecorded?: number;
}): PeriodFineTotal {
  const dueDate = feeDueDateIso(input.periodMonth, input.periodYear, input.dueDayOfMonth);
  const net = Math.max(0, Number(input.netBeforeFine) || 0);
  const fineSettled = Math.max(0, Number(input.fineSettled) || 0);
  const assessed = Math.max(0, Number(input.assessedRecorded) || 0);
  const pays = (input.payments || [])
    .map((p) => ({ date: p.date || null, amount: Math.max(0, Number(p.amount) || 0) }))
    .filter((p) => p.amount > 0)
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const totalPaid = pays.reduce((s, p) => s + p.amount, 0);

  let settlementFine = 0;
  let settlementDays = 0;
  if (net > 0) {
    let cum = 0;
    for (const p of pays) {
      cum += p.amount;
      if (cum >= net) {
        // Settled on this payment's date (today when undated).
        const settleDate = p.date || input.asOf || new Date();
        settlementDays = daysOverdue(dueDate, settleDate);
        settlementFine = computeLateFine(dueDate, settleDate, input.ratePerDay, input.cap);
        break;
      }
    }
  }
  const outstanding = Math.max(0, net - totalPaid);
  const accrued = computePeriodLateFine({
    periodMonth: input.periodMonth,
    periodYear: input.periodYear,
    dueDayOfMonth: input.dueDayOfMonth,
    ratePerDay: input.ratePerDay,
    cap: input.cap,
    asOf: input.asOf,
    outstandingBeforeFine: outstanding,
  });
  const fineTotal = Math.max(accrued.lateFine, settlementFine, assessed);
  return {
    fineTotal,
    lateFine: Math.max(0, fineTotal - fineSettled),
    daysOverdue: outstanding > 0 ? accrued.daysOverdue : settlementDays || accrued.daysOverdue,
    dueDate,
  };
}

// ---------------------------------------------------------------------------
// Round-15 (D7): receipt lines — one builder for receipt, challan & Collect
// ---------------------------------------------------------------------------

export type ReceiptLineKey =
  | 'gross'
  | 'concession'
  | 'transport'
  | 'advanceCredit'
  | 'lateFine'
  | 'net'
  | 'previouslyPaid'
  | 'paid'
  | 'balance';

export interface ReceiptLine {
  key: ReceiptLineKey;
  /** Signed amount: deductions are negative, additions positive. */
  amount: number;
}

export interface ReceiptLines {
  grossFee: number;
  concessionAmount: number;
  concessionPct: number;
  transportFee: number;
  creditApplied: number;
  lateFine: number;
  /** Gross − concession + transport − credit + late fine. */
  net: number;
  /** Cash paid before this receipt (0 for a first/full payment view). */
  previouslyPaid: number;
  /** Cash paid on this receipt / in this collection. */
  paidNow: number;
  /** previouslyPaid + paidNow. */
  paidTotal: number;
  /** max(0, net − paidTotal) — matches the Pending remaining balance. */
  balance: number;
  lines: ReceiptLine[];
}

/**
 * Build the receipt breakdown (D7). Every surface — printed receipt,
 * Paid Receipts table, challan, Collect dialog — renders these lines so
 * the math always agrees with Pending:
 *   Gross, Concession −X, Transport +T (if any), Advance Credit −Y
 *   (if any), Late Fine +Z (if any), Net, Paid, Balance.
 * The concession line is always present (Rs 0 when none) — a bare dash
 * at gross is what left "Paid 1,500" unexplained.
 */
export function buildReceiptLines(input: {
  grossFee: number;
  concessionPct?: number;
  /** Explicit concession amount; wins over concessionPct when provided. */
  concessionAmount?: number;
  transportFee?: number;
  creditApplied?: number;
  lateFine?: number;
  previouslyPaid?: number;
  paidNow?: number;
}): ReceiptLines {
  const grossFee = Math.max(0, Number(input.grossFee) || 0);
  const concessionPct = Math.max(0, Math.min(100, Number(input.concessionPct) || 0));
  const concessionAmount =
    input.concessionAmount !== undefined
      ? Math.max(0, Math.min(grossFee, Number(input.concessionAmount) || 0))
      : grossFee - Math.max(0, Math.round(grossFee * (1 - concessionPct / 100)));
  const transportFee = Math.max(0, Number(input.transportFee) || 0);
  const lateFine = Math.max(0, Number(input.lateFine) || 0);
  // Cap credit at the bill so the printed lines always foot to Net
  // (credit larger than the bill would make line-sum ≠ net).
  const billBeforeCredit = Math.max(0, grossFee - concessionAmount + transportFee + lateFine);
  const creditApplied = Math.min(Math.max(0, Number(input.creditApplied) || 0), billBeforeCredit);
  const previouslyPaid = Math.max(0, Number(input.previouslyPaid) || 0);
  const paidNow = Math.max(0, Number(input.paidNow) || 0);
  const paidTotal = previouslyPaid + paidNow;
  const net = Math.max(0, grossFee - concessionAmount + transportFee - creditApplied + lateFine);
  const balance = Math.max(0, net - paidTotal);

  const lines: ReceiptLine[] = [
    { key: 'gross', amount: grossFee },
    { key: 'concession', amount: -concessionAmount },
  ];
  if (transportFee > 0) lines.push({ key: 'transport', amount: transportFee });
  if (creditApplied > 0) lines.push({ key: 'advanceCredit', amount: -creditApplied });
  if (lateFine > 0) lines.push({ key: 'lateFine', amount: lateFine });
  lines.push({ key: 'net', amount: net });
  if (previouslyPaid > 0) lines.push({ key: 'previouslyPaid', amount: previouslyPaid });
  lines.push({ key: 'paid', amount: paidNow });
  lines.push({ key: 'balance', amount: balance });

  return {
    grossFee,
    concessionAmount,
    concessionPct,
    transportFee,
    creditApplied,
    lateFine,
    net,
    previouslyPaid,
    paidNow,
    paidTotal,
    balance,
    lines,
  };
}
