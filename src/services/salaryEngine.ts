/**
 * Pure salary math — one net-pay formula and one validation rule set
 * for the disbursement form, the salaries table/KPI, the payslip and
 * the ledger.
 *
 * Sweep B: net pay trusted the stored netAmount, deductions could
 * exceed gross (negative pay), the same teacher could be paid twice
 * for one month, and advance-salary recovery had nowhere to live.
 * Net is now always recomputed as
 *   basic + allowances − deductions − advanceDeduction
 * and every write is validated before it is stored.
 */

export interface SalaryAmountsLike {
  basic?: number;
  allowances?: number;
  deductions?: number;
  advanceDeduction?: number;
}

export interface SalaryAmounts {
  gross: number;
  deductionsTotal: number;
  net: number;
}

function finiteOrZero(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** Raw amounts from components (net may be negative for bad input). */
export function computeSalaryAmounts(input: SalaryAmountsLike): SalaryAmounts {
  const gross = finiteOrZero(input?.basic) + finiteOrZero(input?.allowances);
  const deductionsTotal = finiteOrZero(input?.deductions) + finiteOrZero(input?.advanceDeduction);
  return { gross, deductionsTotal, net: gross - deductionsTotal };
}

/**
 * Display/ledger net for a stored salary: recomputed from components
 * (the stored netAmount is never trusted) and clamped at 0 so legacy
 * bad rows cannot show negative pay.
 */
export function netForSalary(salary: SalaryAmountsLike): number {
  return Math.max(0, computeSalaryAmounts(salary).net);
}

export interface SalaryValidation {
  ok: boolean;
  errors: string[];
  amounts: SalaryAmounts;
}

/**
 * Disbursement validation: every component finite and ≥ 0,
 * deductions + advance may not exceed gross, net may not be
 * negative, and the period must be a real month/year.
 */
export function validateSalaryInput(
  input: SalaryAmountsLike & { periodMonth?: number; periodYear?: number }
): SalaryValidation {
  const errors: string[] = [];
  const fields: [string, unknown][] = [
    ['Basic pay', input?.basic],
    ['Allowances', input?.allowances],
    ['Deductions', input?.deductions],
    ['Advance deduction', input?.advanceDeduction ?? 0],
  ];
  for (const [label, value] of fields) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
      errors.push(`${label} must be a number of 0 or more.`);
    }
  }
  const month = Number(input?.periodMonth);
  const year = Number(input?.periodYear);
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    errors.push('Salary month must be between 1 and 12.');
  }
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    errors.push('Salary year is invalid.');
  }
  const amounts = computeSalaryAmounts(input);
  if (amounts.deductionsTotal > amounts.gross) {
    errors.push('Deductions + advance cannot exceed basic + allowances.');
  }
  if (amounts.net < 0) {
    errors.push('Net pay cannot be negative.');
  }
  return { ok: errors.length === 0, errors, amounts };
}

export interface SalaryPeriodLike {
  id?: number;
  teacherId: number;
  periodMonth: number;
  periodYear: number;
}

/** An existing salary for the same teacher + month + year, if any. */
export function findDuplicateSalary<T extends SalaryPeriodLike>(
  salaries: T[],
  teacherId: number,
  periodMonth: number,
  periodYear: number,
  excludeId?: number
): T | undefined {
  return (salaries || []).find(
    (s) =>
      s &&
      s.teacherId === teacherId &&
      s.periodMonth === periodMonth &&
      s.periodYear === periodYear &&
      s.id !== excludeId
  );
}

/**
 * Dynamic year choices for the salary filter: a window around the
 * current year, widened to include any year that already has salary
 * records (so old slips stay reachable as years pass).
 */
export function salaryYearOptions(currentYear: number, salaries: { periodYear?: number }[] = []): number[] {
  const years = new Set<number>();
  const base = Number.isFinite(currentYear) ? Math.floor(currentYear) : new Date().getFullYear();
  for (let y = base - 5; y <= base + 2; y++) years.add(y);
  for (const s of salaries || []) {
    const y = Number(s?.periodYear);
    if (Number.isInteger(y) && y >= 2000 && y <= 2100) years.add(y);
  }
  return Array.from(years).sort((a, b) => a - b);
}
