/**
 * Advanced analytics — pure functions powering the Advanced Center:
 * fee defaulter analytics + in-app reminder queue, exam analytics,
 * promotion planning with arrears carry-forward, timetable clash
 * suggestions, report-card assembly, and bulk operations previews.
 *
 * Everything here is deterministic and side-effect free: callers pass
 * real records (students, fees, results, timetable) and a fee-detail
 * provider bound to dataService.getStudentEffectiveFeeDetails, so the
 * numbers always come from the same fee engine the Collect screen uses.
 * No external messaging is performed anywhere — reminders are an
 * in-app queue the office works through manually.
 */
import type {
  Student,
  ClassItem,
  Exam,
  Result,
  TimetablePeriod,
  AttendanceRecord,
} from '../types';
import { gradeForPercentage } from './examEngine';

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

export interface FeePeriodRef {
  month: number; // 1-12
  year: number;
}

/** Subset of dataService.getStudentEffectiveFeeDetails used by analytics. */
export interface FeeDetailLike {
  grossFee: number;
  transportFee: number;
  discountedTuition: number;
  concessionPct: number;
  netBeforeCredit: number;
  netDue: number;
  paidAmount: number;
  remainingBalance: number;
  lateFine: number;
  remainingWithFine: number;
  daysOverdue: number;
  advanceCreditAvailable: number;
}

export type FeeDetailProvider = (
  student: Student,
  month: number,
  year: number
) => FeeDetailLike;

export function periodKey(p: FeePeriodRef): string {
  return `${p.year}-${String(p.month).padStart(2, '0')}`;
}

export function addMonths(p: FeePeriodRef, delta: number): FeePeriodRef {
  const total = p.year * 12 + (p.month - 1) + delta;
  return { year: Math.floor(total / 12), month: (total % 12) + 1 };
}

/** Whole months from `from` to `to` (to − from); negative when `to` is earlier. */
export function monthsBetween(from: FeePeriodRef, to: FeePeriodRef): number {
  return (to.year - from.year) * 12 + (to.month - from.month);
}

export function periodLabel(p: FeePeriodRef): string {
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${names[p.month - 1]} ${p.year}`;
}

const money = (n: number) => Math.max(0, Math.round(Number(n) || 0));

export function getCurrentPeriod(now: Date = new Date()): FeePeriodRef {
  return { month: now.getMonth() + 1, year: now.getFullYear() };
}

// ---------------------------------------------------------------------------
// 1) Fee defaulter analytics
// ---------------------------------------------------------------------------

export type AgingBucket = 'current' | 'oneMonth' | 'twoMonths' | 'threePlus';

export interface DefaulterPeriodLine {
  period: FeePeriodRef;
  label: string;
  netDue: number;
  paid: number;
  remaining: number;
  lateFine: number;
  remainingWithFine: number;
  daysOverdue: number;
  bucket: AgingBucket;
}

export interface DefaulterRow {
  studentId: number;
  studentName: string;
  admissionNo: string;
  classId?: number;
  className: string;
  guardianPhone: string;
  periods: DefaulterPeriodLine[];
  monthsOverdue: number;
  totalArrears: number;
  totalLateFine: number;
  oldestBucket: AgingBucket;
  /** 0-100 risk score: aging depth + amount + missed months. */
  riskScore: number;
  riskBand: 'Low' | 'Medium' | 'High' | 'Critical';
}

export interface DefaulterClassSummary {
  classId?: number;
  className: string;
  students: number;
  defaulters: number;
  arrears: number;
  lateFine: number;
  collectionRatePct: number;
}

export interface CollectionTrendPoint {
  period: FeePeriodRef;
  label: string;
  billed: number;
  collected: number;
  ratePct: number;
}

export interface DefaulterReport {
  asOf: FeePeriodRef;
  rows: DefaulterRow[];
  classSummaries: DefaulterClassSummary[];
  trend: CollectionTrendPoint[];
  totals: {
    students: number;
    defaulters: number;
    arrears: number;
    lateFine: number;
    billed: number;
    collected: number;
    collectionRatePct: number;
    buckets: Record<AgingBucket, { students: number; amount: number }>;
  };
}

function bucketFor(ageMonths: number): AgingBucket {
  if (ageMonths <= 0) return 'current';
  if (ageMonths === 1) return 'oneMonth';
  if (ageMonths === 2) return 'twoMonths';
  return 'threePlus';
}

const BUCKET_ORDER: AgingBucket[] = ['current', 'oneMonth', 'twoMonths', 'threePlus'];

export function buildDefaulterReport(input: {
  students: Student[];
  classes: ClassItem[];
  getDetails: FeeDetailProvider;
  asOf: FeePeriodRef;
  /** How many months back to scan for arrears (default 6, includes asOf). */
  monthsBack?: number;
}): DefaulterReport {
  const monthsBack = Math.max(1, Math.min(24, input.monthsBack ?? 6));
  const classNameById = new Map<number, string>();
  input.classes.forEach((c) => classNameById.set(c.id, c.name));

  const activeStudents = input.students.filter(
    (s) => s.status !== 'Graduated' && s.status !== 'LeftMadrasa'
  );

  const periods: FeePeriodRef[] = [];
  for (let i = monthsBack - 1; i >= 0; i--) periods.push(addMonths(input.asOf, -i));

  const rows: DefaulterRow[] = [];
  const trendAgg = new Map<string, { billed: number; collected: number }>();
  periods.forEach((p) => trendAgg.set(periodKey(p), { billed: 0, collected: 0 }));

  const classAgg = new Map<string, DefaulterClassSummary & { billed: number; collected: number }>();

  for (const student of activeStudents) {
    const className =
      (student.classId !== undefined ? classNameById.get(student.classId) : undefined) ||
      student.className ||
      'Unassigned';
    const cKey = String(student.classId ?? className);
    if (!classAgg.has(cKey)) {
      classAgg.set(cKey, {
        classId: student.classId,
        className,
        students: 0,
        defaulters: 0,
        arrears: 0,
        lateFine: 0,
        collectionRatePct: 0,
        billed: 0,
        collected: 0,
      });
    }
    const cAgg = classAgg.get(cKey)!;
    cAgg.students += 1;

    const lines: DefaulterPeriodLine[] = [];
    for (const p of periods) {
      const d = input.getDetails(student, p.month, p.year);
      const billed = money(d.netBeforeCredit);
      const collected = money(Math.min(d.paidAmount, billed));
      const t = trendAgg.get(periodKey(p))!;
      t.billed += billed;
      t.collected += collected;
      cAgg.billed += billed;
      cAgg.collected += collected;

      const remaining = money(d.remainingWithFine);
      if (remaining > 0) {
        const age = monthsBetween(p, input.asOf);
        lines.push({
          period: p,
          label: periodLabel(p),
          netDue: money(d.netDue),
          paid: money(d.paidAmount),
          remaining: money(d.remainingBalance),
          lateFine: money(d.lateFine),
          remainingWithFine: remaining,
          daysOverdue: Math.max(0, d.daysOverdue || 0),
          bucket: bucketFor(age),
        });
      }
    }

    if (lines.length > 0) {
      const totalArrears = lines.reduce((s, l) => s + l.remainingWithFine, 0);
      const totalLateFine = lines.reduce((s, l) => s + l.lateFine, 0);
      const oldestBucket = lines.reduce<AgingBucket>(
        (worst, l) => (BUCKET_ORDER.indexOf(l.bucket) > BUCKET_ORDER.indexOf(worst) ? l.bucket : worst),
        'current'
      );
      const maxAge = Math.max(...lines.map((l) => monthsBetween(l.period, input.asOf)));
      const riskScore = Math.min(
        100,
        Math.round(
          BUCKET_ORDER.indexOf(oldestBucket) * 22 +
            Math.min(25, lines.length * 6) +
            Math.min(20, totalArrears / 500) +
            Math.min(10, maxAge * 2)
        )
      );
      const riskBand: DefaulterRow['riskBand'] =
        riskScore >= 75 ? 'Critical' : riskScore >= 50 ? 'High' : riskScore >= 25 ? 'Medium' : 'Low';
      rows.push({
        studentId: student.id,
        studentName: student.fullName,
        admissionNo: student.admissionNo,
        classId: student.classId,
        className,
        guardianPhone: student.guardianPhone || student.whatsapp || student.phone || '',
        periods: lines,
        monthsOverdue: lines.length,
        totalArrears,
        totalLateFine,
        oldestBucket,
        riskScore,
        riskBand,
      });
      cAgg.defaulters += 1;
      cAgg.arrears += totalArrears;
      cAgg.lateFine += totalLateFine;
    }
  }

  rows.sort((a, b) => b.riskScore - a.riskScore || b.totalArrears - a.totalArrears);

  const classSummaries = Array.from(classAgg.values())
    .map(({ billed, collected, ...rest }) => ({
      ...rest,
      collectionRatePct: billed > 0 ? Math.round((collected / billed) * 1000) / 10 : 100,
    }))
    .sort((a, b) => b.arrears - a.arrears);

  const trend: CollectionTrendPoint[] = periods.map((p) => {
    const t = trendAgg.get(periodKey(p))!;
    return {
      period: p,
      label: periodLabel(p),
      billed: t.billed,
      collected: t.collected,
      ratePct: t.billed > 0 ? Math.round((t.collected / t.billed) * 1000) / 10 : 100,
    };
  });

  const buckets: DefaulterReport['totals']['buckets'] = {
    current: { students: 0, amount: 0 },
    oneMonth: { students: 0, amount: 0 },
    twoMonths: { students: 0, amount: 0 },
    threePlus: { students: 0, amount: 0 },
  };
  rows.forEach((r) => {
    buckets[r.oldestBucket].students += 1;
    buckets[r.oldestBucket].amount += r.totalArrears;
  });

  const billedTotal = trend.reduce((s, t) => s + t.billed, 0);
  const collectedTotal = trend.reduce((s, t) => s + t.collected, 0);

  return {
    asOf: input.asOf,
    rows,
    classSummaries,
    trend,
    totals: {
      students: activeStudents.length,
      defaulters: rows.length,
      arrears: rows.reduce((s, r) => s + r.totalArrears, 0),
      lateFine: rows.reduce((s, r) => s + r.totalLateFine, 0),
      billed: billedTotal,
      collected: collectedTotal,
      collectionRatePct:
        billedTotal > 0 ? Math.round((collectedTotal / billedTotal) * 1000) / 10 : 100,
      buckets,
    },
  };
}

// ---------------------------------------------------------------------------
// 2) In-app reminder queue (no external sending)
// ---------------------------------------------------------------------------

export type ReminderChannel = 'WhatsApp' | 'SMS' | 'Call' | 'InPerson';
export type ReminderStatus = 'pending' | 'sent' | 'dismissed' | 'snoozed';

export interface FeeReminder {
  id: string;
  studentId: number;
  studentName: string;
  admissionNo: string;
  className: string;
  guardianPhone: string;
  channel: ReminderChannel;
  message: string;
  amountDue: number;
  oldestPeriodLabel: string;
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
  status: ReminderStatus;
  createdAt: string;
  snoozeUntil?: string;
  resolvedAt?: string;
  /** Period key (YYYY-MM) the reminder was generated for — dedupe anchor. */
  forPeriod: string;
  /** Last WhatsApp send failure detail; cleared on a successful send. */
  lastError?: string;
  /** Meta message id of the successful WhatsApp send. */
  waMessageId?: string;
}

export const DEFAULT_REMINDER_TEMPLATE =
  'Assalam-o-Alaikum, {studentName} ({className}) ki fee Rs {amount} baqaya hai ({periods}). Barah-e-karam jald ada kar dein. Shukriya — {schoolName}';

export function renderTemplate(
  template: string,
  vars: Record<string, string | number>
): string {
  return template.replace(/\{(\w+)\}/g, (m, key) =>
    vars[key] !== undefined ? String(vars[key]) : m
  );
}

export function buildReminderQueue(input: {
  report: DefaulterReport;
  existing: FeeReminder[];
  schoolName: string;
  template?: string;
  channel?: ReminderChannel;
  /** Minimum arrears to enqueue (default 1). */
  minAmount?: number;
  nowIso?: string;
}): { queue: FeeReminder[]; added: number; skipped: number } {
  const template = input.template || DEFAULT_REMINDER_TEMPLATE;
  const channel = input.channel || 'WhatsApp';
  const minAmount = input.minAmount ?? 1;
  const nowIso = input.nowIso || new Date().toISOString();
  const forPeriod = periodKey(input.report.asOf);

  const activeKeys = new Set(
    input.existing
      .filter((r) => r.status === 'pending' || r.status === 'snoozed')
      .map((r) => `${r.studentId}:${r.forPeriod}`)
  );

  const queue = [...input.existing];
  let added = 0;
  let skipped = 0;

  for (const row of input.report.rows) {
    if (row.totalArrears < minAmount) {
      skipped += 1;
      continue;
    }
    if (activeKeys.has(`${row.studentId}:${forPeriod}`)) {
      skipped += 1;
      continue;
    }
    const periodsText = row.periods.map((p) => p.label).join(', ');
    queue.unshift({
      id: `rem-${row.studentId}-${forPeriod}-${Date.now().toString(36)}${added}`,
      studentId: row.studentId,
      studentName: row.studentName,
      admissionNo: row.admissionNo,
      className: row.className,
      guardianPhone: row.guardianPhone,
      channel,
      message: renderTemplate(template, {
        studentName: row.studentName,
        className: row.className,
        amount: row.totalArrears.toLocaleString('en-PK'),
        periods: periodsText,
        schoolName: input.schoolName,
        admissionNo: row.admissionNo,
      }),
      amountDue: row.totalArrears,
      oldestPeriodLabel: row.periods[0]?.label || '',
      priority: row.riskBand,
      status: 'pending',
      createdAt: nowIso,
      forPeriod,
    });
    added += 1;
  }

  const priorityRank = { Critical: 0, High: 1, Medium: 2, Low: 3 } as const;
  queue.sort(
    (a, b) =>
      priorityRank[a.priority] - priorityRank[b.priority] ||
      b.amountDue - a.amountDue ||
      b.createdAt.localeCompare(a.createdAt)
  );
  return { queue, added, skipped };
}

export function updateReminderStatus(
  queue: FeeReminder[],
  id: string,
  status: ReminderStatus,
  opts?: { snoozeDays?: number; nowIso?: string }
): FeeReminder[] {
  const now = opts?.nowIso || new Date().toISOString();
  return queue.map((r) => {
    if (r.id !== id) return r;
    if (status === 'snoozed') {
      const until = new Date(new Date(now).getTime() + (opts?.snoozeDays ?? 3) * 86400000);
      return { ...r, status, snoozeUntil: until.toISOString() };
    }
    if (status === 'pending') return { ...r, status, snoozeUntil: undefined, resolvedAt: undefined };
    return { ...r, status, resolvedAt: now };
  });
}

/**
 * Apply a real WhatsApp send outcome to the reminder queue: a
 * successful send marks the reminder Sent (with Meta's message id);
 * a failure keeps it queued and records the error so the admin sees
 * why instead of a fake "sent".
 */
export function applyReminderSendResult(
  queue: FeeReminder[],
  id: string,
  result: { ok: boolean; error?: string; messageId?: string | null },
  nowIso?: string
): FeeReminder[] {
  const now = nowIso || new Date().toISOString();
  return queue.map((r) => {
    if (r.id !== id) return r;
    if (result.ok) {
      return { ...r, status: 'sent' as ReminderStatus, resolvedAt: now, lastError: undefined, waMessageId: result.messageId || undefined };
    }
    return { ...r, lastError: result.error || 'WhatsApp send failed' };
  });
}

/** Snoozed reminders whose snooze has expired come back as pending. */
export function refreshReminderQueue(queue: FeeReminder[], nowIso?: string): FeeReminder[] {
  const now = nowIso || new Date().toISOString();
  return queue.map((r) =>
    r.status === 'snoozed' && r.snoozeUntil && r.snoozeUntil <= now
      ? { ...r, status: 'pending' as ReminderStatus, snoozeUntil: undefined }
      : r
  );
}

// ---------------------------------------------------------------------------
// 3) Exam analytics
// ---------------------------------------------------------------------------

export interface SubjectStat {
  subject: string;
  students: number;
  avgPct: number;
  passPct: number;
  highestPct: number;
  lowestPct: number;
  /** avgPct below the weak threshold or pass rate under 60%. */
  isWeak: boolean;
}

export interface StudentWeakArea {
  studentId: number;
  studentName: string;
  admissionNo: string;
  classId?: number;
  className: string;
  overallPct: number;
  weakSubjects: { subject: string; pct: number; classAvgPct: number; gap: number }[];
  strongSubjects: { subject: string; pct: number }[];
}

export interface ClassExamComparison {
  classId?: number;
  className: string;
  students: number;
  avgPct: number;
  passPct: number;
  topperName: string;
  topperPct: number;
  gradeCounts: Record<string, number>;
}

export interface ExamAnalytics {
  examId: number;
  examName: string;
  subjectStats: SubjectStat[];
  weakAreas: StudentWeakArea[];
  classComparison: ClassExamComparison[];
  gradeDistribution: Record<string, number>;
  overall: { students: number; avgPct: number; passPct: number };
  /** Improvement vs the previous comparable exam, when provided. */
  improvement?: { previousExamName: string; avgDeltaPct: number; improvedStudents: number; declinedStudents: number };
}

export function resultPct(r: Result): number {
  if (typeof r.percentage === 'number' && r.percentage > 0) return r.percentage;
  const subjectMax = (r.subjectMarks || []).reduce((s, m) => s + (m.maxMarks || 0), 0);
  const subjectObt = (r.subjectMarks || []).reduce((s, m) => s + (m.obtained || 0), 0);
  if (subjectMax > 0) return (subjectObt / subjectMax) * 100;
  return r.totalMarks > 0 ? Math.min(100, r.totalMarks) : 0;
}

/** Grades come from the exam engine's one scale (85/75/65/50).
 * The local copy used B>=60 and a D band, grading 62% as B while
 * the DMC said C. */
export function gradeForPct(pct: number): string {
  return gradeForPercentage(pct);
}

export function buildExamAnalytics(input: {
  exam: Exam;
  results: Result[];
  students: Student[];
  classes: ClassItem[];
  previousExam?: Exam;
  previousResults?: Result[];
  passThresholdPct?: number;
  weakSubjectThresholdPct?: number;
}): ExamAnalytics {
  const passThreshold = input.passThresholdPct ?? 40;
  const weakThreshold = input.weakSubjectThresholdPct ?? 55;
  const studentById = new Map(input.students.map((s) => [s.id, s]));
  const classNameById = new Map(input.classes.map((c) => [c.id, c.name]));
  const examResults = input.results.filter((r) => r.examId === input.exam.id);

  // Subject stats from subjectMarks when present; fall back to a single
  // pseudo-subject per result so oral/written exams still analyse.
  const subjectAgg = new Map<string, { pcts: number[] }>();
  const perStudentSubjects = new Map<number, { subject: string; pct: number }[]>();
  for (const r of examResults) {
    const rows =
      r.subjectMarks && r.subjectMarks.length > 0
        ? r.subjectMarks.map((m) => ({
            subject: m.subject,
            pct: m.maxMarks > 0 ? (m.obtained / m.maxMarks) * 100 : 0,
          }))
        : [{ subject: input.exam.name, pct: resultPct(r) }];
    perStudentSubjects.set(r.studentId, rows);
    rows.forEach((row) => {
      if (!subjectAgg.has(row.subject)) subjectAgg.set(row.subject, { pcts: [] });
      subjectAgg.get(row.subject)!.pcts.push(row.pct);
    });
  }

  const subjectStats: SubjectStat[] = Array.from(subjectAgg.entries())
    .map(([subject, agg]) => {
      const avg = agg.pcts.reduce((s, v) => s + v, 0) / agg.pcts.length;
      const pass = (agg.pcts.filter((v) => v >= passThreshold).length / agg.pcts.length) * 100;
      return {
        subject,
        students: agg.pcts.length,
        avgPct: Math.round(avg * 10) / 10,
        passPct: Math.round(pass * 10) / 10,
        highestPct: Math.round(Math.max(...agg.pcts) * 10) / 10,
        lowestPct: Math.round(Math.min(...agg.pcts) * 10) / 10,
        isWeak: avg < weakThreshold || pass < 60,
      };
    })
    .sort((a, b) => a.avgPct - b.avgPct);

  const subjectAvg = new Map(subjectStats.map((s) => [s.subject, s.avgPct]));

  const weakAreas: StudentWeakArea[] = [];
  for (const r of examResults) {
    const student = studentById.get(r.studentId);
    const rows = perStudentSubjects.get(r.studentId) || [];
    const weak = rows
      .filter((row) => row.pct < passThreshold || row.pct < (subjectAvg.get(row.subject) ?? 0) - 15)
      .map((row) => ({
        subject: row.subject,
        pct: Math.round(row.pct * 10) / 10,
        classAvgPct: subjectAvg.get(row.subject) ?? 0,
        gap: Math.round(((subjectAvg.get(row.subject) ?? 0) - row.pct) * 10) / 10,
      }))
      .sort((a, b) => b.gap - a.gap);
    if (weak.length === 0) continue;
    weakAreas.push({
      studentId: r.studentId,
      studentName: student?.fullName || r.studentName || `Student ${r.studentId}`,
      admissionNo: student?.admissionNo || r.admissionNo || '',
      classId: student?.classId,
      className:
        (student?.classId !== undefined ? classNameById.get(student.classId) : undefined) ||
        student?.className ||
        input.exam.className ||
        '—',
      overallPct: Math.round(resultPct(r) * 10) / 10,
      weakSubjects: weak,
      strongSubjects: rows
        .filter((row) => row.pct >= 75)
        .map((row) => ({ subject: row.subject, pct: Math.round(row.pct * 10) / 10 })),
    });
  }
  weakAreas.sort((a, b) => a.overallPct - b.overallPct);

  const classAgg = new Map<string, { classId?: number; className: string; pcts: number[]; topper: { name: string; pct: number }; grades: Record<string, number> }>();
  const gradeDistribution: Record<string, number> = {};
  for (const r of examResults) {
    const student = studentById.get(r.studentId);
    const classId = student?.classId ?? input.exam.classId;
    const className =
      (classId !== undefined ? classNameById.get(classId) : undefined) ||
      student?.className ||
      input.exam.className ||
      'Unassigned';
    const key = String(classId ?? className);
    if (!classAgg.has(key)) {
      classAgg.set(key, { classId, className, pcts: [], topper: { name: '', pct: -1 }, grades: {} });
    }
    const agg = classAgg.get(key)!;
    const pct = resultPct(r);
    agg.pcts.push(pct);
    const g = r.grade || gradeForPct(pct);
    agg.grades[g] = (agg.grades[g] || 0) + 1;
    gradeDistribution[g] = (gradeDistribution[g] || 0) + 1;
    if (pct > agg.topper.pct) {
      agg.topper = { name: student?.fullName || r.studentName || '', pct };
    }
  }

  const classComparison: ClassExamComparison[] = Array.from(classAgg.values())
    .map((agg) => ({
      classId: agg.classId,
      className: agg.className,
      students: agg.pcts.length,
      avgPct: Math.round((agg.pcts.reduce((s, v) => s + v, 0) / agg.pcts.length) * 10) / 10,
      passPct: Math.round((agg.pcts.filter((v) => v >= passThreshold).length / agg.pcts.length) * 1000) / 10,
      topperName: agg.topper.name,
      topperPct: Math.round(agg.topper.pct * 10) / 10,
      gradeCounts: agg.grades,
    }))
    .sort((a, b) => b.avgPct - a.avgPct);

  const allPcts = examResults.map(resultPct);
  const overall = {
    students: examResults.length,
    avgPct: allPcts.length ? Math.round((allPcts.reduce((s, v) => s + v, 0) / allPcts.length) * 10) / 10 : 0,
    passPct: allPcts.length
      ? Math.round((allPcts.filter((v) => v >= passThreshold).length / allPcts.length) * 1000) / 10
      : 0,
  };

  let improvement: ExamAnalytics['improvement'];
  if (input.previousExam && input.previousResults) {
    const prevByStudent = new Map(
      input.previousResults.filter((r) => r.examId === input.previousExam!.id).map((r) => [r.studentId, resultPct(r)])
    );
    let improved = 0;
    let declined = 0;
    let deltaSum = 0;
    let compared = 0;
    for (const r of examResults) {
      const prev = prevByStudent.get(r.studentId);
      if (prev === undefined) continue;
      const delta = resultPct(r) - prev;
      deltaSum += delta;
      compared += 1;
      if (delta > 0.5) improved += 1;
      else if (delta < -0.5) declined += 1;
    }
    if (compared > 0) {
      improvement = {
        previousExamName: input.previousExam.name,
        avgDeltaPct: Math.round((deltaSum / compared) * 10) / 10,
        improvedStudents: improved,
        declinedStudents: declined,
      };
    }
  }

  return {
    examId: input.exam.id,
    examName: input.exam.name,
    subjectStats,
    weakAreas,
    classComparison,
    gradeDistribution,
    overall,
    improvement,
  };
}

// ---------------------------------------------------------------------------
// 4) Promotion planning (result-based, arrears carry-forward)
// ---------------------------------------------------------------------------

export interface PromotionPlanRow {
  studentId: number;
  studentName: string;
  admissionNo: string;
  fromClassId: number;
  fromClassName: string;
  toClassId: number;
  toClassName: string;
  decision: 'Promoted' | 'Retained' | 'Graduated';
  reason: string;
  examPct?: number;
  arrearsCarried: number;
  currentMonthlyFee: number;
  newMonthlyFee: number;
}

export interface PromotionPlan {
  rows: PromotionPlanRow[];
  summary: {
    promoted: number;
    retained: number;
    graduated: number;
    totalArrearsCarried: number;
    capacityWarnings: string[];
  };
}

/**
 * Order classes for "next class" resolution: numeric grade extracted from
 * the name when present, otherwise creation order (id).
 */
export function orderedClasses(classes: ClassItem[]): ClassItem[] {
  const gradeOf = (c: ClassItem): number => {
    const m = `${c.name} ${c.section || ''}`.match(/(\d{1,2})/);
    return m ? parseInt(m[1], 10) : Number.MAX_SAFE_INTEGER;
  };
  return [...classes]
    .filter((c) => c.isActive !== false)
    .sort((a, b) => gradeOf(a) - gradeOf(b) || a.id - b.id);
}

export function nextClassFor(classId: number, classes: ClassItem[]): ClassItem | undefined {
  const ordered = orderedClasses(classes);
  const idx = ordered.findIndex((c) => c.id === classId);
  if (idx < 0) return undefined;
  return ordered[idx + 1];
}

export function buildPromotionPlan(input: {
  students: Student[];
  classes: ClassItem[];
  /** Latest final-exam results used for pass/fail decisions. */
  results: Result[];
  exams: Exam[];
  getDetails: FeeDetailProvider;
  asOf: FeePeriodRef;
  monthsBack?: number;
  passThresholdPct?: number;
  /** When true, promoted students adopt the target class fee; else keep current fee. */
  adoptTargetFee?: boolean;
  /** Manual overrides per studentId. */
  overrides?: Record<number, 'Promoted' | 'Retained' | 'Graduated'>;
  sourceClassId?: number;
}): PromotionPlan {
  const passThreshold = input.passThresholdPct ?? 40;
  const monthsBack = input.monthsBack ?? 6;
  const classById = new Map(input.classes.map((c) => [c.id, c]));

  // Latest result per student (prefer Final exams, then most recent exam id).
  const examRank = new Map<number, number>();
  input.exams.forEach((e) => {
    const base = e.examType === 'Final' ? 1000 : e.examType === 'MidTerm' ? 500 : 0;
    examRank.set(e.id, base + e.id);
  });
  const latestResult = new Map<number, Result>();
  for (const r of input.results) {
    const prev = latestResult.get(r.studentId);
    if (!prev || (examRank.get(r.examId) ?? 0) > (examRank.get(prev.examId) ?? 0)) {
      latestResult.set(r.studentId, r);
    }
  }

  const arrearsFor = (student: Student): number => {
    let total = 0;
    for (let i = monthsBack - 1; i >= 0; i--) {
      const p = addMonths(input.asOf, -i);
      total += money(input.getDetails(student, p.month, p.year).remainingWithFine);
    }
    return total;
  };

  const eligible = input.students.filter(
    (s) =>
      s.status !== 'Graduated' &&
      s.status !== 'LeftMadrasa' &&
      (input.sourceClassId === undefined || s.classId === input.sourceClassId)
  );

  const rows: PromotionPlanRow[] = eligible.map((student) => {
    const fromClassId = student.classId ?? 0;
    const fromClass = classById.get(fromClassId);
    const next = nextClassFor(fromClassId, input.classes);
    const result = latestResult.get(student.id);
    const pct = result ? Math.round(resultPct(result) * 10) / 10 : undefined;

    let decision: PromotionPlanRow['decision'];
    let reason: string;
    const override = input.overrides?.[student.id];
    if (override) {
      decision = override;
      reason = 'Manual override by office';
    } else if (!next) {
      decision = pct !== undefined && pct < passThreshold ? 'Retained' : 'Graduated';
      reason =
        decision === 'Graduated'
          ? 'Final class completed'
          : `Below pass threshold (${pct}% < ${passThreshold}%) in final class`;
    } else if (pct === undefined) {
      decision = 'Promoted';
      reason = 'No exam result on record — promoted by default, verify manually';
    } else if (pct >= passThreshold) {
      decision = 'Promoted';
      reason = `Passed with ${pct}% (threshold ${passThreshold}%)`;
    } else {
      decision = 'Retained';
      reason = `Below pass threshold (${pct}% < ${passThreshold}%)`;
    }

    const toClass = decision === 'Promoted' && next ? next : fromClass;
    const newMonthlyFee =
      decision === 'Promoted' && input.adoptTargetFee && toClass && toClass.feeAmount > 0
        ? toClass.feeAmount
        : student.monthlyFee;

    return {
      studentId: student.id,
      studentName: student.fullName,
      admissionNo: student.admissionNo,
      fromClassId,
      fromClassName: fromClass?.name || student.className || 'Unassigned',
      toClassId: toClass?.id ?? fromClassId,
      toClassName: toClass?.name || fromClass?.name || 'Unassigned',
      decision,
      reason,
      examPct: pct,
      arrearsCarried: arrearsFor(student),
      currentMonthlyFee: student.monthlyFee,
      newMonthlyFee,
    };
  });

  // Capacity warnings per target class.
  const incoming = new Map<number, number>();
  rows
    .filter((r) => r.decision === 'Promoted')
    .forEach((r) => incoming.set(r.toClassId, (incoming.get(r.toClassId) || 0) + 1));
  const capacityWarnings: string[] = [];
  incoming.forEach((count, classId) => {
    const cls = classById.get(classId);
    if (!cls || !cls.capacity) return;
    const staying = input.students.filter(
      (s) => s.classId === classId && !rows.some((r) => r.studentId === s.id && r.decision !== 'Retained')
    ).length;
    const projected = staying + count;
    if (projected > cls.capacity) {
      capacityWarnings.push(
        `${cls.name}: projected ${projected} students exceeds capacity ${cls.capacity}`
      );
    }
  });

  return {
    rows,
    summary: {
      promoted: rows.filter((r) => r.decision === 'Promoted').length,
      retained: rows.filter((r) => r.decision === 'Retained').length,
      graduated: rows.filter((r) => r.decision === 'Graduated').length,
      totalArrearsCarried: rows.reduce((s, r) => s + r.arrearsCarried, 0),
      capacityWarnings,
    },
  };
}

// ---------------------------------------------------------------------------
// 5) Timetable clash suggestions
// ---------------------------------------------------------------------------

export interface TimetableClash {
  type: 'teacher' | 'room' | 'class';
  dayOfWeek: TimetablePeriod['dayOfWeek'];
  periodNumber: number;
  periodIds: string[];
  description: string;
}

export interface SlotSuggestion {
  dayOfWeek: TimetablePeriod['dayOfWeek'];
  periodNumber: number;
  startTime: string;
  endTime: string;
  roomNo: string;
  score: number;
  note: string;
}

export interface ClashFix {
  clash: TimetableClash;
  movePeriodId: string;
  moveLabel: string;
  suggestions: SlotSuggestion[];
}

const DAYS: TimetablePeriod['dayOfWeek'][] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function parseTimeToMinutes(tStr?: string): number | null {
  const m = String(tStr || '').trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!m) return null;
  let hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  const ap = (m[3] || '').toUpperCase();
  if (ap === 'PM' && hh < 12) hh += 12;
  if (ap === 'AM' && hh === 12) hh = 0;
  return hh * 60 + mm;
}

export function slotsOverlap(a: TimetablePeriod, b: TimetablePeriod): boolean {
  if (a.dayOfWeek !== b.dayOfWeek) return false;
  if (a.periodNumber === b.periodNumber) return true;
  const aS = parseTimeToMinutes(a.startTime);
  const aE = parseTimeToMinutes(a.endTime);
  const bS = parseTimeToMinutes(b.startTime);
  const bE = parseTimeToMinutes(b.endTime);
  if (aS !== null && aE !== null && bS !== null && bE !== null && aE > aS && bE > bS) {
    return aS < bE && bS < aE;
  }
  return false;
}

export function detectTimetableClashes(periods: TimetablePeriod[]): TimetableClash[] {
  const clashes: TimetableClash[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < periods.length; i++) {
    for (let j = i + 1; j < periods.length; j++) {
      const a = periods[i];
      const b = periods[j];
      if (!slotsOverlap(a, b)) continue;
      const push = (type: TimetableClash['type'], description: string) => {
        const key = `${type}:${[a.id, b.id].sort().join(':')}`;
        if (seen.has(key)) return;
        seen.add(key);
        clashes.push({
          type,
          dayOfWeek: a.dayOfWeek,
          periodNumber: a.periodNumber,
          periodIds: [a.id, b.id],
          description,
        });
      };
      if (a.teacherId === b.teacherId) {
        push(
          'teacher',
          `${a.teacherName} is double-booked on ${a.dayOfWeek} Period ${a.periodNumber}: ${a.className || a.classId} (${a.subjectName}) vs ${b.className || b.classId} (${b.subjectName})`
        );
      }
      if (a.roomNo.trim().toLowerCase() === b.roomNo.trim().toLowerCase() && a.roomNo.trim() !== '') {
        push(
          'room',
          `Room ${a.roomNo} is double-booked on ${a.dayOfWeek} Period ${a.periodNumber}: ${a.className || a.classId} vs ${b.className || b.classId}`
        );
      }
      if (a.classId === b.classId) {
        push(
          'class',
          `${a.className || `Class ${a.classId}`} has two periods at once on ${a.dayOfWeek} Period ${a.periodNumber}: ${a.subjectName} vs ${b.subjectName}`
        );
      }
    }
  }
  return clashes;
}

/**
 * Find free (day, period) slots for a period's teacher + class + room.
 * Slot times are borrowed from existing periods with the same period
 * number so suggestions keep the school's bell schedule.
 */
export function findFreeSlots(
  moving: TimetablePeriod,
  all: TimetablePeriod[],
  opts?: { maxPeriodsPerDay?: number; limit?: number }
): SlotSuggestion[] {
  const maxPeriods = opts?.maxPeriodsPerDay ?? 8;
  const limit = opts?.limit ?? 5;
  const others = all.filter((p) => p.id !== moving.id);

  const timeForPeriod = new Map<number, { startTime: string; endTime: string }>();
  all.forEach((p) => {
    if (!timeForPeriod.has(p.periodNumber)) {
      timeForPeriod.set(p.periodNumber, { startTime: p.startTime, endTime: p.endTime });
    }
  });

  const rooms = Array.from(new Set(all.map((p) => p.roomNo).filter(Boolean)));
  const suggestions: SlotSuggestion[] = [];

  for (const day of DAYS) {
    for (let periodNumber = 1; periodNumber <= maxPeriods; periodNumber++) {
      if (day === moving.dayOfWeek && periodNumber === moving.periodNumber) continue;
      // Bell times: reuse the school's known slot for this period number;
      // when unknown, synthesize a sequential 45-minute slot so clock
      // overlap checks stay truthful instead of reusing the moving
      // period's own times (which falsely overlaps Period 1).
      const fmt = (mins: number) => {
        const h24 = Math.floor(mins / 60);
        const mm = mins % 60;
        const ap = h24 >= 12 ? 'PM' : 'AM';
        const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
        return `${String(h12).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${ap}`;
      };
      const knownStart = parseTimeToMinutes(timeForPeriod.get(1)?.startTime) ?? 480;
      const syntheticStart = knownStart + (periodNumber - 1) * 45;
      const times = timeForPeriod.get(periodNumber) || {
        startTime: fmt(syntheticStart),
        endTime: fmt(syntheticStart + 45),
      };
      const candidate: TimetablePeriod = {
        ...moving,
        dayOfWeek: day,
        periodNumber,
        startTime: times.startTime,
        endTime: times.endTime,
      };
      const teacherBusy = others.some(
        (p) => p.teacherId === moving.teacherId && slotsOverlap(p, candidate)
      );
      const classBusy = others.some(
        (p) => p.classId === moving.classId && slotsOverlap(p, candidate)
      );
      if (teacherBusy || classBusy) continue;

      const roomBusy = (room: string) =>
        others.some(
          (p) =>
            p.roomNo.trim().toLowerCase() === room.trim().toLowerCase() &&
            slotsOverlap(p, candidate)
        );
      let roomNo = moving.roomNo;
      let roomNote = 'same room';
      if (roomBusy(roomNo)) {
        const free = rooms.find((r) => !roomBusy(r));
        if (!free) continue;
        roomNo = free;
        roomNote = `room changed to ${free}`;
      }

      // Score: prefer same day, then closest period number, then same room.
      let score = 100;
      if (day !== moving.dayOfWeek) score -= 25;
      score -= Math.abs(periodNumber - moving.periodNumber) * 4;
      if (roomNote !== 'same room') score -= 8;
      suggestions.push({
        dayOfWeek: day,
        periodNumber,
        startTime: times.startTime,
        endTime: times.endTime,
        roomNo,
        score,
        note:
          day === moving.dayOfWeek
            ? `Same day, Period ${periodNumber} (${roomNote})`
            : `Move to ${day} Period ${periodNumber} (${roomNote})`,
      });
    }
  }
  return suggestions.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function suggestTimetableFixes(periods: TimetablePeriod[]): ClashFix[] {
  const clashes = detectTimetableClashes(periods);
  const byId = new Map(periods.map((p) => [p.id, p]));
  return clashes.map((clash) => {
    // Move the later-created period of the pair (second id).
    const moveId = clash.periodIds[1];
    const moving = byId.get(moveId)!;
    return {
      clash,
      movePeriodId: moveId,
      moveLabel: `${moving.subjectName} — ${moving.className || `Class ${moving.classId}`} (${moving.teacherName})`,
      suggestions: findFreeSlots(moving, periods),
    };
  });
}

export interface TeacherWorkload {
  teacherId: number;
  teacherName: string;
  periodsPerWeek: number;
  classesTaught: number;
  busiestDay: string;
}

export function teacherWorkloads(periods: TimetablePeriod[]): TeacherWorkload[] {
  const agg = new Map<number, { name: string; count: number; classes: Set<number>; perDay: Map<string, number> }>();
  periods.forEach((p) => {
    if (!agg.has(p.teacherId)) {
      agg.set(p.teacherId, { name: p.teacherName, count: 0, classes: new Set(), perDay: new Map() });
    }
    const a = agg.get(p.teacherId)!;
    a.count += 1;
    a.classes.add(p.classId);
    a.perDay.set(p.dayOfWeek, (a.perDay.get(p.dayOfWeek) || 0) + 1);
  });
  return Array.from(agg.entries())
    .map(([teacherId, a]) => ({
      teacherId,
      teacherName: a.name,
      periodsPerWeek: a.count,
      classesTaught: a.classes.size,
      busiestDay: Array.from(a.perDay.entries()).sort((x, y) => y[1] - x[1])[0]?.[0] || '—',
    }))
    .sort((a, b) => b.periodsPerWeek - a.periodsPerWeek);
}

// ---------------------------------------------------------------------------
// 6) Report card assembly (parent portal)
// ---------------------------------------------------------------------------

export interface ReportCardSubjectRow {
  subject: string;
  obtained: number;
  maxMarks: number;
  pct: number;
  grade: string;
  remark: string;
  isWeak: boolean;
}

export interface ReportCard {
  studentId: number;
  studentName: string;
  admissionNo: string;
  className: string;
  examId: number;
  examName: string;
  rows: ReportCardSubjectRow[];
  totalObtained: number;
  totalMax: number;
  percentage: number;
  grade: string;
  position?: number;
  classSize: number;
  attendance: { present: number; absent: number; late: number; leave: number; total: number; ratePct: number };
  weakSubjects: string[];
  teacherRemarks: string;
}

export function buildReportCard(input: {
  student: Student;
  exam: Exam;
  results: Result[];
  attendance: AttendanceRecord[];
  className: string;
  classSize: number;
}): ReportCard | null {
  const result = input.results.find(
    (r) => r.examId === input.exam.id && r.studentId === input.student.id
  );
  if (!result) return null;

  const rows: ReportCardSubjectRow[] =
    result.subjectMarks && result.subjectMarks.length > 0
      ? result.subjectMarks.map((m) => {
          const pct = m.maxMarks > 0 ? (m.obtained / m.maxMarks) * 100 : 0;
          return {
            subject: m.subject,
            obtained: m.obtained,
            maxMarks: m.maxMarks,
            pct: Math.round(pct * 10) / 10,
            grade: gradeForPct(pct),
            remark: pct >= 75 ? 'Excellent' : pct >= 50 ? 'Good' : pct >= 40 ? 'Pass' : 'Needs Work',
            isWeak: pct < 50,
          };
        })
      : [
          {
            subject: input.exam.name,
            obtained: result.totalMarks,
            maxMarks: input.exam.totalMax || 100,
            pct: Math.round(resultPct(result) * 10) / 10,
            grade: result.grade || gradeForPct(resultPct(result)),
            remark: result.remarks || '—',
            isWeak: resultPct(result) < 50,
          },
        ];

  const totalObtained = rows.reduce((s, r) => s + r.obtained, 0);
  const totalMax = rows.reduce((s, r) => s + r.maxMarks, 0);
  const percentage = totalMax > 0 ? Math.round((totalObtained / totalMax) * 1000) / 10 : 0;

  const att = input.attendance.filter((a) => a.studentId === input.student.id);
  const present = att.filter((a) => a.status === 'Present').length;
  const late = att.filter((a) => a.status === 'Late').length;
  const absent = att.filter((a) => a.status === 'Absent').length;
  const leave = att.filter((a) => a.status === 'Leave').length;
  const total = att.length;

  const weakSubjects = rows.filter((r) => r.isWeak).map((r) => r.subject);
  const teacherRemarks =
    result.remarks ||
    (percentage >= 85
      ? 'Outstanding performance. Keep it up!'
      : percentage >= 65
      ? 'Good progress. Continue the hard work.'
      : percentage >= 50
      ? 'Satisfactory. More focus needed in weak subjects.'
      : 'Needs serious improvement. Parents are requested to meet the class teacher.');

  return {
    studentId: input.student.id,
    studentName: input.student.fullName,
    admissionNo: input.student.admissionNo,
    className: input.className,
    examId: input.exam.id,
    examName: input.exam.name,
    rows,
    totalObtained,
    totalMax,
    percentage,
    grade: result.grade || gradeForPct(percentage),
    position: result.position,
    classSize: input.classSize,
    attendance: {
      present,
      absent,
      late,
      leave,
      total,
      ratePct: total > 0 ? Math.round(((present + late) / total) * 1000) / 10 : 0,
    },
    weakSubjects,
    teacherRemarks,
  };
}

// ---------------------------------------------------------------------------
// 7) Bulk operations
// ---------------------------------------------------------------------------

export interface BulkConcessionRow {
  studentId: number;
  studentName: string;
  className: string;
  monthlyFee: number;
  currentPct: number;
  newPct: number;
  currentNet: number;
  newNet: number;
  monthlyDelta: number;
}

export interface BulkConcessionPlan {
  rows: BulkConcessionRow[];
  totalMonthlyDelta: number;
  affected: number;
}

export function planBulkConcession(input: {
  students: Student[];
  classes: ClassItem[];
  newPct: number;
  classId?: number;
  studentIds?: number[];
}): BulkConcessionPlan {
  const pct = Math.max(0, Math.min(100, input.newPct));
  const classNameById = new Map(input.classes.map((c) => [c.id, c.name]));
  const targets = input.students.filter((s) => {
    if (s.status === 'Graduated' || s.status === 'LeftMadrasa') return false;
    if (input.studentIds && input.studentIds.length > 0) return input.studentIds.includes(s.id);
    if (input.classId !== undefined) return s.classId === input.classId;
    return true;
  });
  const rows: BulkConcessionRow[] = targets.map((s) => {
    const currentNet = Math.round(s.monthlyFee * (1 - (s.feeConcessionPct || 0) / 100));
    const newNet = Math.round(s.monthlyFee * (1 - pct / 100));
    return {
      studentId: s.id,
      studentName: s.fullName,
      className:
        (s.classId !== undefined ? classNameById.get(s.classId) : undefined) || s.className || '—',
      monthlyFee: s.monthlyFee,
      currentPct: s.feeConcessionPct || 0,
      newPct: pct,
      currentNet,
      newNet,
      monthlyDelta: newNet - currentNet,
    };
  });
  return {
    rows,
    totalMonthlyDelta: rows.reduce((sum, r) => sum + r.monthlyDelta, 0),
    affected: rows.length,
  };
}

export interface BulkMessagePreview {
  studentId: number;
  studentName: string;
  className: string;
  phone: string;
  message: string;
  segments: number;
}

export const BULK_MESSAGE_TEMPLATES: { id: string; label: string; body: string }[] = [
  {
    id: 'fee_reminder',
    label: 'Fee Reminder',
    body: DEFAULT_REMINDER_TEMPLATE,
  },
  {
    id: 'exam_notice',
    label: 'Exam Notice',
    body: 'Assalam-o-Alaikum, {studentName} ({className}) ke imtihanat jald shuru ho rahe hain. Datesheet school se mil jayegi. — {schoolName}',
  },
  {
    id: 'holiday',
    label: 'Holiday Notice',
    body: 'Assalam-o-Alaikum, {schoolName} me kal chutti hogi. {studentName} ko school na bhejein. Shukriya.',
  },
  {
    id: 'ptm',
    label: 'Parent-Teacher Meeting',
    body: 'Assalam-o-Alaikum, {studentName} ({className}) ke walidain se guzarish hai ke Parent-Teacher Meeting me tashreef layein. — {schoolName}',
  },
];

/** SMS segment estimate: 160 chars GSM, 70 chars when non-GSM (Urdu etc.). */
export function smsSegments(message: string): number {
  const isGsm = /^[\x00-\x7F]*$/.test(message);
  const per = isGsm ? 160 : 70;
  return Math.max(1, Math.ceil(message.length / per));
}

export function previewBulkMessages(input: {
  students: Student[];
  classes: ClassItem[];
  template: string;
  schoolName: string;
  classId?: number;
  studentIds?: number[];
  amountsByStudent?: Map<number, number>;
}): BulkMessagePreview[] {
  const classNameById = new Map(input.classes.map((c) => [c.id, c.name]));
  return input.students
    .filter((s) => {
      if (s.status === 'Graduated' || s.status === 'LeftMadrasa') return false;
      if (input.studentIds && input.studentIds.length > 0) return input.studentIds.includes(s.id);
      if (input.classId !== undefined) return s.classId === input.classId;
      return true;
    })
    .map((s) => {
      const className =
        (s.classId !== undefined ? classNameById.get(s.classId) : undefined) || s.className || '—';
      const message = renderTemplate(input.template, {
        studentName: s.fullName,
        className,
        admissionNo: s.admissionNo,
        amount: (input.amountsByStudent?.get(s.id) ?? 0).toLocaleString('en-PK'),
        schoolName: input.schoolName,
      });
      return {
        studentId: s.id,
        studentName: s.fullName,
        className,
        phone: s.guardianPhone || s.whatsapp || s.phone || '',
        message,
        segments: smsSegments(message),
      };
    });
}
