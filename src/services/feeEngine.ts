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
  for (const p of sorted) {
    const net = Math.max(0, Number(p.net) || 0);
    const paid = Math.max(0, Number(p.paid) || 0);
    const creditRecorded = Math.max(0, Number(p.creditRecorded) || 0);
    const depositedRecorded = Math.max(0, Number(p.depositedRecorded) || 0);
    const externalHere = externalKey === `${p.periodYear}:${p.periodMonth}` ? externalDeposit : 0;

    // Credit already recorded on this period was funded by the wallet.
    wallet = Math.max(0, wallet - creditRecorded);

    let uncovered = net - paid - creditRecorded;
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
    const excess = paid + creditRecorded + applyDelta - net;
    const totalDepositThisPeriod = Math.max(depositedRecorded + externalHere, excess > 0 ? excess : 0);
    const depositDelta = totalDepositThisPeriod - depositedRecorded;
    wallet += totalDepositThisPeriod;

    adjustments.push({
      periodMonth: p.periodMonth,
      periodYear: p.periodYear,
      applyDelta,
      depositDelta,
      remaining: Math.max(0, uncovered),
    });
  }
  return { adjustments, walletBalance: wallet, externalDepositApplied: externalKey ? externalDeposit : 0 };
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
  if (adm && hay.includes(adm)) return true;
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
