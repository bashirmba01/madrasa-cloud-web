/**
 * Pure exam math — single source of truth for grades, percentages,
 * totals and ranks on every surface (Marks Sheet, Merit List, DMC,
 * Result Card, Dashboard buckets, certificates).
 *
 * Sweep B: before this, the Marks Sheet graded 62% as B (60 cutoff)
 * while the DMC graded the same 62% as C (65 cutoff), stored
 * positions went stale, and totals/percentages trusted whatever the
 * caller passed. Every surface now recomputes from components
 * clamped to the exam's maxes, so a stored total/percentage/grade
 * can never disagree with the components.
 */

export type GradeLetter = 'A+' | 'A' | 'B' | 'C' | 'F';

/**
 * The one grade scale: 85 / 75 / 65 / 50 — the scale published in
 * Settings and on the DMC. Every surface (Marks Sheet, DMC,
 * certificates, portal report card, Advanced Center analytics)
 * must grade through gradeForPercentage; local copies of the bands
 * drifted (portal shifted letters, analytics used B>=60) and
 * graded 62% as B/D instead of C.
 */
export const GRADE_BANDS: { min: number; grade: GradeLetter }[] = [
  { min: 85, grade: 'A+' },
  { min: 75, grade: 'A' },
  { min: 65, grade: 'B' },
  { min: 50, grade: 'C' },
];

export function gradeForPercentage(pct: number): GradeLetter {
  const p = Number.isFinite(pct) ? pct : 0;
  for (const band of GRADE_BANDS) {
    if (p >= band.min) return band.grade;
  }
  return 'F';
}

const URDU_GRADE_LABELS: Record<GradeLetter, string> = {
  'A+': 'ممتاز (A+)',
  A: 'جید جداً (A)',
  B: 'جید (B)',
  C: 'مقبول (C)',
  F: 'راسب (F)',
};

/** Display label for a grade letter (English surfaces show the letter). */
export function gradeLabel(letter: GradeLetter, language?: string): string {
  return language === 'en' ? letter : URDU_GRADE_LABELS[letter];
}

export function gradeLabelForPercentage(pct: number, language?: string): string {
  return gradeLabel(gradeForPercentage(pct), language);
}

export function isPassing(pct: number): boolean {
  return Number.isFinite(pct) && pct >= 50;
}

function finiteOr(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** Clamp a mark into 0..max. A non-positive/non-finite max clamps to 0. */
export function clampMark(value: unknown, max: unknown): number {
  const m = finiteOr(max, 0);
  if (m <= 0) return 0;
  const v = finiteOr(value, 0);
  return Math.min(Math.max(v, 0), m);
}

/** Percentage (1 decimal) of obtained/max, always within 0..100. */
export function percentageFor(obtained: unknown, max: unknown): number {
  const m = finiteOr(max, 0);
  if (m <= 0) return 0;
  const pct = Math.round((finiteOr(obtained, 0) / m) * 1000) / 10;
  return Math.min(100, Math.max(0, pct));
}

export interface ExamLike {
  examMode?: string;
  subjects?: { name: string; maxMarks: number }[];
  oralMax?: number;
  writtenMax?: number;
  totalMax?: number;
}

/**
 * The exam's real total max, derived from its components — subject
 * maxes for subject-based exams, oral+written otherwise. The stored
 * totalMax is only a fallback when no components exist. Never
 * invents a max (no 100/70/30 defaults): unknown components give 0.
 */
export function examTotalMax(exam?: ExamLike | null): number {
  if (!exam) return 0;
  if (Array.isArray(exam.subjects) && exam.subjects.length > 0) {
    return exam.subjects.reduce((sum, s) => sum + Math.max(0, finiteOr(s?.maxMarks, 0)), 0);
  }
  const oral = Math.max(0, finiteOr(exam.oralMax, 0));
  const written = Math.max(0, finiteOr(exam.writtenMax, 0));
  if (oral + written > 0) return oral + written;
  return Math.max(0, finiteOr(exam.totalMax, 0));
}

export interface ResultLike {
  oralMarks?: number;
  writtenMarks?: number;
  totalMarks?: number;
  subjectMarks?: { subject: string; obtained: number; maxMarks: number }[];
}

export interface RecomputedResult {
  oralMarks: number;
  writtenMarks: number;
  subjectMarks?: { subject: string; obtained: number; maxMarks: number }[];
  totalMarks: number;
  totalMax: number;
  percentage: number;
  grade: GradeLetter;
}

/**
 * Recompute a result from its components, clamped to the exam's
 * maxes. Subject rows are rebuilt from the exam's subject list when
 * the exam is known (marks matched by subject name); oral/written
 * marks are clamped to the exam's oral/written maxes. The returned
 * total/percentage/grade always agree with the components, and the
 * percentage can never exceed 100.
 */
export function recomputeResult(result: ResultLike, exam?: ExamLike | null): RecomputedResult {
  const examSubjects = Array.isArray(exam?.subjects) && exam.subjects.length > 0 ? exam.subjects : null;
  const resultSubjects = Array.isArray(result?.subjectMarks) && result.subjectMarks.length > 0 ? result.subjectMarks : null;

  if (examSubjects || resultSubjects) {
    const defs = examSubjects ?? resultSubjects!.map((sm) => ({ name: sm.subject, maxMarks: sm.maxMarks }));
    const subjectMarks = defs.map((def) => {
      const maxMarks = Math.max(0, finiteOr(def.maxMarks, 0));
      const found = resultSubjects?.find((sm) => sm.subject === def.name);
      return { subject: def.name, obtained: clampMark(found?.obtained, maxMarks), maxMarks };
    });
    const totalMarks = subjectMarks.reduce((sum, sm) => sum + sm.obtained, 0);
    const totalMax = subjectMarks.reduce((sum, sm) => sum + sm.maxMarks, 0);
    const percentage = percentageFor(totalMarks, totalMax);
    return {
      oralMarks: 0,
      writtenMarks: totalMarks,
      subjectMarks,
      totalMarks,
      totalMax,
      percentage,
      grade: gradeForPercentage(percentage),
    };
  }

  const oralMax = Math.max(0, finiteOr(exam?.oralMax, 0));
  const writtenMax = Math.max(0, finiteOr(exam?.writtenMax, 0));
  const totalMax = oralMax + writtenMax > 0 ? oralMax + writtenMax : examTotalMax(exam);
  const oralMarks = clampMark(result?.oralMarks, oralMax);
  const writtenMarks = clampMark(result?.writtenMarks, writtenMax);
  // With no component maxes at all, fall back to the stored total
  // clamped to the exam total so legacy rows still render sanely.
  const totalMarks = oralMax + writtenMax > 0 ? oralMarks + writtenMarks : clampMark(result?.totalMarks, totalMax);
  const percentage = percentageFor(totalMarks, totalMax);
  return {
    oralMarks,
    writtenMarks,
    totalMarks,
    totalMax,
    percentage,
    grade: gradeForPercentage(percentage),
  };
}

export interface RankableResult {
  studentId: number;
  totalMarks?: number;
}

/**
 * Competition ranking ("1224"): equal totals share a rank and the
 * next rank skips. Always computed from totals — a stored position
 * is never trusted. Returns rows sorted by total descending.
 */
export function rankResults<T extends RankableResult>(results: T[]): (T & { computedPosition: number })[] {
  const sorted = [...(results || [])].sort((a, b) => finiteOr(b.totalMarks, 0) - finiteOr(a.totalMarks, 0));
  let position = 0;
  let prev: number | null = null;
  return sorted.map((r, idx) => {
    const total = finiteOr(r.totalMarks, 0);
    if (prev === null || total < prev) {
      position = idx + 1;
      prev = total;
    }
    return { ...r, computedPosition: position };
  });
}

/** Computed rank for one student within an exam's results, or undefined. */
export function rankForStudent(results: RankableResult[], studentId: number): number | undefined {
  return rankResults(results).find((r) => r.studentId === studentId)?.computedPosition;
}

/**
 * A rank is only displayable when it is a positive integer no larger
 * than the class size (guards against stale/impossible positions).
 */
export function validRank(rank: unknown, classSize?: number): number | undefined {
  const r = Number(rank);
  if (!Number.isInteger(r) || r < 1) return undefined;
  if (classSize !== undefined && Number.isFinite(classSize) && r > classSize) return undefined;
  return r;
}

export interface ExamInputLike {
  examMode?: string;
  subjects?: { name: string; maxMarks: number }[];
  oralMax?: number;
  writtenMax?: number;
}

export interface ExamValidation {
  ok: boolean;
  errors: string[];
  /** Trimmed subjects (subject-based mode only). */
  subjects: { name: string; maxMarks: number }[];
  totalMax: number;
}

/**
 * Exam-creation validation: every component max must be finite and
 * > 0, the total must be > 0, and subject names must be unique after
 * trimming (case-insensitive).
 */
export function validateExamInput(input: ExamInputLike): ExamValidation {
  const errors: string[] = [];
  const mode = input?.examMode === 'oral_written' ? 'oral_written' : 'subject_based';

  if (mode === 'subject_based') {
    const raw = Array.isArray(input.subjects) ? input.subjects : [];
    const subjects = raw
      .map((s) => ({ name: String(s?.name ?? '').trim(), maxMarks: Number(s?.maxMarks) }))
      .filter((s) => s.name.length > 0);
    if (subjects.length === 0) {
      errors.push('Add at least one subject.');
    }
    const seen = new Set<string>();
    for (const s of subjects) {
      if (!Number.isFinite(s.maxMarks) || s.maxMarks <= 0) {
        errors.push(`Max marks for "${s.name}" must be a number greater than 0.`);
      }
      const key = s.name.toLowerCase();
      if (seen.has(key)) {
        errors.push(`Duplicate subject "${s.name}". Subject names must be unique.`);
      }
      seen.add(key);
    }
    const totalMax = subjects.reduce((sum, s) => sum + (Number.isFinite(s.maxMarks) ? s.maxMarks : 0), 0);
    if (subjects.length > 0 && totalMax <= 0) {
      errors.push('Total max marks must be greater than 0.');
    }
    return { ok: errors.length === 0, errors, subjects, totalMax };
  }

  const oralMax = Number(input.oralMax);
  const writtenMax = Number(input.writtenMax);
  if (!Number.isFinite(oralMax) || oralMax <= 0) {
    errors.push('Oral max marks must be a number greater than 0.');
  }
  if (!Number.isFinite(writtenMax) || writtenMax <= 0) {
    errors.push('Written max marks must be a number greater than 0.');
  }
  const totalMax = (Number.isFinite(oralMax) ? oralMax : 0) + (Number.isFinite(writtenMax) ? writtenMax : 0);
  if (totalMax <= 0) {
    errors.push('Total max marks must be greater than 0.');
  }
  return { ok: errors.length === 0, errors, subjects: [], totalMax };
}
