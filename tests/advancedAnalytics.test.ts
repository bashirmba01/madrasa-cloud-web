import { describe, it, expect } from 'vitest';
import {
  buildDefaulterReport,
  buildExamAnalytics,
  buildPromotionPlan,
  buildReminderQueue,
  buildReportCard,
  detectTimetableClashes,
  findFreeSlots,
  getCurrentPeriod,
  planBulkConcession,
  previewBulkMessages,
  refreshReminderQueue,
  renderTemplate,
  smsSegments,
  suggestTimetableFixes,
  teacherWorkloads,
  updateReminderStatus,
  FeeDetailLike,
} from '../src/services/advancedAnalytics';
import type { Student, ClassItem, Exam, Result, TimetablePeriod } from '../src/types';

const cls = (id: number, name: string, feeAmount = 2000, capacity = 40): ClassItem => ({
  id,
  name,
  feeAmount,
  capacity,
  isActive: true,
});

const stu = (id: number, classId: number, monthlyFee = 2000, extra: Partial<Student> = {}): Student => ({
  id,
  admissionNo: `STD-${String(id).padStart(4, '0')}`,
  fullName: `Student ${id}`,
  fatherName: 'Father',
  admissionDate: '2026-04-01',
  classId,
  monthlyFee,
  feeConcessionPct: 0,
  status: 'Regular',
  guardianPhone: '03001234567',
  ...extra,
});

const detail = (remaining: number, fine = 0): FeeDetailLike => ({
  grossFee: 2000,
  transportFee: 0,
  discountedTuition: 2000,
  concessionPct: 0,
  netBeforeCredit: 2000,
  netDue: 2000,
  paidAmount: 2000 - remaining,
  remainingBalance: remaining,
  lateFine: fine,
  remainingWithFine: remaining + fine,
  daysOverdue: remaining > 0 ? 15 : 0,
  advanceCreditAvailable: 0,
});

describe('defaulter analytics', () => {
  const classes = [cls(1, 'Grade 4 - Green'), cls(2, 'Grade 5 - Blue')];
  const students = [stu(1, 1), stu(2, 1), stu(3, 2), stu(4, 2, 2000, { status: 'Graduated' })];
  // Student 1 owes Dec + Jan; student 2 owes Jan only; student 3 clear.
  const getDetails = (s: Student, m: number, y: number): FeeDetailLike => {
    if (s.id === 1 && ((y === 2026 && m === 12) || (y === 2027 && m === 1))) return detail(2000, m === 12 ? 200 : 0);
    if (s.id === 2 && y === 2027 && m === 1) return detail(1000);
    return detail(0);
  };
  const report = buildDefaulterReport({
    students,
    classes,
    getDetails,
    asOf: { month: 1, year: 2027 },
    monthsBack: 3,
  });

  it('finds defaulters with aging, fines and risk ranking', () => {
    expect(report.totals.students).toBe(3); // graduated excluded
    expect(report.totals.defaulters).toBe(2);
    const top = report.rows[0];
    expect(top.studentId).toBe(1);
    expect(top.totalArrears).toBe(4200); // 2000+200 fine + 2000
    expect(top.totalLateFine).toBe(200);
    expect(top.monthsOverdue).toBe(2);
    expect(top.oldestBucket).toBe('oneMonth');
    expect(top.riskScore).toBeGreaterThan(report.rows[1].riskScore);
  });

  it('computes class summaries and collection trend', () => {
    const g4 = report.classSummaries.find((c) => c.className === 'Grade 4 - Green')!;
    expect(g4.defaulters).toBe(2);
    expect(g4.arrears).toBe(5200);
    expect(report.trend).toHaveLength(3);
    expect(report.trend[2].label).toBe('Jan 2027');
    expect(report.trend[2].billed).toBe(6000);
    expect(report.trend[2].collected).toBe(3000);
    expect(report.totals.buckets.oneMonth.students).toBe(1);
    expect(report.totals.buckets.current.students).toBe(1);
  });

  it('reminder queue dedupes per student+period and renders template', () => {
    const first = buildReminderQueue({ report, existing: [], schoolName: 'QA School' });
    expect(first.added).toBe(2);
    expect(first.queue[0].message).toContain('Rs 4,200');
    expect(first.queue[0].message).toContain('QA School');
    const second = buildReminderQueue({ report, existing: first.queue, schoolName: 'QA School' });
    expect(second.added).toBe(0);
    expect(second.skipped).toBe(2);
  });

  it('reminder status transitions and snooze refresh work', () => {
    const { queue } = buildReminderQueue({ report, existing: [], schoolName: 'QA School' });
    const id = queue[0].id;
    const sent = updateReminderStatus(queue, id, 'sent', { nowIso: '2027-01-20T00:00:00Z' });
    expect(sent.find((r) => r.id === id)?.status).toBe('sent');
    const snoozed = updateReminderStatus(queue, id, 'snoozed', { snoozeDays: 3, nowIso: '2027-01-20T00:00:00Z' });
    expect(snoozed.find((r) => r.id === id)?.snoozeUntil).toBe('2027-01-23T00:00:00.000Z');
    const refreshed = refreshReminderQueue(snoozed, '2027-01-24T00:00:00Z');
    expect(refreshed.find((r) => r.id === id)?.status).toBe('pending');
  });
});

describe('exam analytics', () => {
  const classes = [cls(1, 'Grade 4 - Green'), cls(2, 'Grade 5 - Blue')];
  const students = [stu(1, 1), stu(2, 1), stu(3, 2)];
  const exam: Exam = {
    id: 10, name: 'Final Term', examType: 'Final', oralMax: 0, writtenMax: 300, totalMax: 300, status: 'Completed',
  };
  const prev: Exam = { ...exam, id: 9, name: 'Mid Term', examType: 'MidTerm' };
  const mk = (studentId: number, examId: number, maths: number, english: number): Result => ({
    id: studentId * 100 + examId,
    examId,
    studentId,
    oralMarks: 0,
    writtenMarks: maths + english,
    totalMarks: maths + english,
    subjectMarks: [
      { subject: 'Maths', obtained: maths, maxMarks: 100 },
      { subject: 'English', obtained: english, maxMarks: 100 },
    ],
    grade: '',
  });
  const results = [mk(1, 10, 30, 80), mk(2, 10, 90, 85), mk(3, 10, 60, 55), mk(1, 9, 50, 70), mk(2, 9, 80, 80)];
  const analytics = buildExamAnalytics({
    exam,
    results,
    students,
    classes,
    previousExam: prev,
    previousResults: results,
  });

  it('ranks subjects weakest first and flags weak subjects', () => {
    expect(analytics.subjectStats[0].subject).toBe('Maths');
    expect(analytics.subjectStats[0].avgPct).toBe(60);
    expect(analytics.subjectStats.find((s) => s.subject === 'English')?.avgPct).toBe(73.3);
  });

  it('identifies student weak areas with class-average gap', () => {
    const w = analytics.weakAreas.find((x) => x.studentId === 1)!;
    expect(w.weakSubjects[0].subject).toBe('Maths');
    expect(w.weakSubjects[0].pct).toBe(30);
    expect(w.strongSubjects[0].subject).toBe('English');
  });

  it('compares classes and computes improvement', () => {
    expect(analytics.classComparison[0].className).toBe('Grade 4 - Green');
    expect(analytics.classComparison[0].topperName).toBe('Student 2');
    expect(analytics.improvement?.previousExamName).toBe('Mid Term');
    expect(analytics.overall.students).toBe(3);
  });
});

describe('promotion plan', () => {
  const classes = [cls(1, 'Grade 4', 2000), cls(2, 'Grade 5', 2500), cls(3, 'Grade 6', 3000)];
  const students = [stu(1, 1), stu(2, 1), stu(3, 3), stu(4, 3)];
  const exam: Exam = { id: 5, name: 'Annual', examType: 'Final', oralMax: 0, writtenMax: 100, totalMax: 100, status: 'Completed' };
  const res = (studentId: number, pct: number): Result => ({
    id: studentId, examId: 5, studentId, oralMarks: 0, writtenMarks: pct, totalMarks: pct, percentage: pct, grade: '',
  });
  const results = [res(1, 72), res(2, 25), res(3, 88), res(4, 30)];
  const getDetails = (s: Student): FeeDetailLike => (s.id === 1 ? detail(1500) : detail(0));

  it('promotes passers, retains failures, graduates final class, carries arrears', () => {
    const plan = buildPromotionPlan({
      students, classes, results, exams: [exam], getDetails,
      asOf: { month: 3, year: 2027 }, passThresholdPct: 40, adoptTargetFee: true,
    });
    const byId = new Map(plan.rows.map((r) => [r.studentId, r]));
    expect(byId.get(1)?.decision).toBe('Promoted');
    expect(byId.get(1)?.toClassName).toBe('Grade 5');
    expect(byId.get(1)?.newMonthlyFee).toBe(2500);
    expect(byId.get(1)?.arrearsCarried).toBe(9000); // 6 months × 1500
    expect(byId.get(2)?.decision).toBe('Retained');
    expect(byId.get(3)?.decision).toBe('Graduated');
    expect(byId.get(4)?.decision).toBe('Retained'); // final class but failed
    expect(plan.summary.promoted).toBe(1);
    expect(plan.summary.totalArrearsCarried).toBe(9000);
  });

  it('honours manual overrides and capacity warnings', () => {
    const tiny = [cls(1, 'Grade 4', 2000), cls(2, 'Grade 5', 2500, 1)];
    const plan = buildPromotionPlan({
      students: [stu(1, 1), stu(2, 1)], classes: tiny, results, exams: [exam], getDetails,
      asOf: { month: 3, year: 2027 }, overrides: { 2: 'Promoted' },
    });
    expect(plan.rows.find((r) => r.studentId === 2)?.decision).toBe('Promoted');
    expect(plan.summary.capacityWarnings.length).toBeGreaterThan(0);
  });
});

describe('timetable suggestions', () => {
  const period = (id: string, over: Partial<TimetablePeriod>): TimetablePeriod => ({
    id, classId: 1, className: 'Grade 4', subjectName: 'Maths', teacherId: 1, teacherName: 'Ali',
    dayOfWeek: 'Monday', periodNumber: 1, startTime: '08:00 AM', endTime: '08:45 AM', roomNo: 'R1', ...over,
  });
  const periods: TimetablePeriod[] = [
    period('p1', {}),
    period('p2', { classId: 2, className: 'Grade 5', subjectName: 'English', roomNo: 'R2' }), // teacher clash with p1
    period('p3', { periodNumber: 2, startTime: '08:45 AM', endTime: '09:30 AM', subjectName: 'Urdu' }),
  ];

  it('detects teacher clash and suggests a free slot', () => {
    const clashes = detectTimetableClashes(periods);
    expect(clashes.some((c) => c.type === 'teacher')).toBe(true);
    const fixes = suggestTimetableFixes(periods);
    const fix = fixes.find((f) => f.clash.type === 'teacher')!;
    expect(fix.suggestions.length).toBeGreaterThan(0);
    const s = fix.suggestions[0];
    // Suggested slot must not clash for teacher 1 or class 2.
    const moved = { ...periods[1], dayOfWeek: s.dayOfWeek, periodNumber: s.periodNumber, startTime: s.startTime, endTime: s.endTime, roomNo: s.roomNo };
    const others = periods.filter((p) => p.id !== 'p2');
    expect(others.some((p) => p.teacherId === moved.teacherId && p.dayOfWeek === moved.dayOfWeek && p.periodNumber === moved.periodNumber)).toBe(false);
  });

  it('findFreeSlots prefers same day and workload counts periods', () => {
    const slots = findFreeSlots(periods[1], periods);
    expect(slots[0].dayOfWeek).toBe('Monday');
    const wl = teacherWorkloads(periods);
    expect(wl[0].teacherName).toBe('Ali');
    expect(wl[0].periodsPerWeek).toBe(3);
  });
});

describe('report card', () => {
  it('builds subject rows, totals, attendance and weak subjects', () => {
    const exam: Exam = { id: 7, name: 'Final', examType: 'Final', oralMax: 0, writtenMax: 200, totalMax: 200, status: 'Completed' };
    const card = buildReportCard({
      student: stu(1, 1),
      exam,
      results: [{
        id: 1, examId: 7, studentId: 1, oralMarks: 0, writtenMarks: 120, totalMarks: 120, grade: 'B',
        subjectMarks: [
          { subject: 'Maths', obtained: 35, maxMarks: 100 },
          { subject: 'English', obtained: 85, maxMarks: 100 },
        ],
      }],
      attendance: [
        { id: 1, studentId: 1, classId: 1, date: '2027-01-05', status: 'Present' },
        { id: 2, studentId: 1, classId: 1, date: '2027-01-06', status: 'Absent' },
        { id: 3, studentId: 1, classId: 1, date: '2027-01-07', status: 'Late' },
        { id: 4, studentId: 1, classId: 1, date: '2027-01-08', status: 'Present' },
      ],
      className: 'Grade 4',
      classSize: 25,
    })!;
    expect(card.totalObtained).toBe(120);
    expect(card.percentage).toBe(60);
    expect(card.weakSubjects).toEqual(['Maths']);
    expect(card.attendance.ratePct).toBe(75);
    expect(card.rows[1].grade).toBe('A+');
  });

  it('returns null when no result exists', () => {
    const exam: Exam = { id: 7, name: 'Final', examType: 'Final', oralMax: 0, writtenMax: 100, totalMax: 100, status: 'Completed' };
    expect(buildReportCard({ student: stu(9, 1), exam, results: [], attendance: [], className: 'G4', classSize: 10 })).toBeNull();
  });
});

describe('bulk operations', () => {
  const classes = [cls(1, 'Grade 4'), cls(2, 'Grade 5')];
  const students = [stu(1, 1, 2000), stu(2, 1, 3000, { feeConcessionPct: 10 }), stu(3, 2, 2500)];

  it('plans bulk concession with monthly impact', () => {
    const plan = planBulkConcession({ students, classes, newPct: 25, classId: 1 });
    expect(plan.affected).toBe(2);
    expect(plan.rows[0].newNet).toBe(1500);
    expect(plan.rows[1].currentNet).toBe(2700);
    expect(plan.rows[1].newNet).toBe(2250);
    expect(plan.totalMonthlyDelta).toBe(-950);
  });

  it('previews bulk messages with amounts and SMS segments', () => {
    const preview = previewBulkMessages({
      students,
      classes,
      template: 'Fee Rs {amount} for {studentName}',
      schoolName: 'QA',
      amountsByStudent: new Map([[1, 4200]]),
    });
    expect(preview[0].message).toBe('Fee Rs 4,200 for Student 1');
    expect(preview[0].segments).toBe(1);
    expect(smsSegments('x'.repeat(161))).toBe(2);
    expect(smsSegments('ف'.repeat(71))).toBe(2);
    expect(renderTemplate('{a} {missing}', { a: 1 })).toBe('1 {missing}');
  });

  it('getCurrentPeriod returns a sane period', () => {
    const p = getCurrentPeriod(new Date(2027, 0, 15));
    expect(p).toEqual({ month: 1, year: 2027 });
  });
});
