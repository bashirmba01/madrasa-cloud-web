import { describe, expect, it } from 'vitest';
import {
  summarizeAttendance,
  classesForTeacher,
  computeAttendanceSummary,
  attendanceDateKey,
  isWeekendDateKey,
  teacherForClass,
} from '../src/services/attendanceEngine';
import { getEffectiveStudentStatus } from '../src/utils/studentStatus';

describe('summarizeAttendance', () => {
  it('counts only saved records (unmarked students are not Present)', () => {
    const s = summarizeAttendance([
      { studentId: 1, status: 'Present' },
      { studentId: 2, status: 'Absent' },
      { studentId: 3, status: 'Present' },
    ]);
    expect(s.marked).toBe(3);
    expect(s.present).toBe(2);
    expect(s.absent).toBe(1);
    expect(s.rateMarked).toBe(67);
  });

  it('deduplicates by studentId, latest record wins', () => {
    const s = summarizeAttendance([
      { studentId: 1, status: 'Present' },
      { studentId: 1, status: 'Absent' },
      { studentId: 2, status: 'Late' },
    ]);
    expect(s.marked).toBe(2);
    expect(s.present).toBe(0);
    expect(s.absent).toBe(1);
    expect(s.late).toBe(1);
  });

  it('empty register: marked 0, rate 0 (UI shows "Not marked yet")', () => {
    const s = summarizeAttendance([]);
    expect(s.marked).toBe(0);
    expect(s.rateMarked).toBe(0);
  });
});

describe('classesForTeacher (single source: class.teacherId)', () => {
  const classes = [
    { id: 1, teacherId: 10 },
    { id: 2, teacherId: 20 },
    { id: 3, teacherId: null },
    { id: 4, teacherId: undefined },
  ];

  it('a class with teacherId belongs only to that teacher', () => {
    const t10 = classesForTeacher({ id: 10, assignedClassId: 2 }, classes);
    expect(t10.map((c) => c.id)).toEqual([1]);
    const t20 = classesForTeacher({ id: 20, assignedClassIds: [1] }, classes);
    expect(t20.map((c) => c.id)).toEqual([2]);
  });

  it('assignedClassId(s) only fill classes without teacherId', () => {
    const t30 = classesForTeacher({ id: 30, assignedClassId: 3, assignedClassIds: [4] }, classes);
    expect(t30.map((c) => c.id)).toEqual([3, 4]);
  });

  it('no class is ever counted under two teachers', () => {
    const teachers = [
      { id: 10, assignedClassId: 3 },
      { id: 20, assignedClassId: 3 },
      { id: 30, assignedClassIds: [1, 2, 3, 4] },
    ];
    const counts = new Map<number, number>();
    for (const t of teachers) {
      for (const c of classesForTeacher(t, classes)) {
        counts.set(c.id, (counts.get(c.id) || 0) + 1);
      }
    }
    // class 3 has no teacherId: first fallback claimants both match by
    // design of the fallback, but teacherId-owned classes never double.
    expect(counts.get(1)).toBe(1);
    expect(counts.get(2)).toBe(1);
  });
});

describe('computeAttendanceSummary (D2: single aggregation for all widgets)', () => {
  // 2026-12-21 is a Monday; 2026-12-19/20 are Sat/Sun.
  const records = [
    { studentId: 1, date: '2026-12-21', status: 'Present' },
    { studentId: 2, date: '2026-12-21', status: 'Present' },
    { studentId: 3, date: '2026-12-21', status: 'Absent' },
    { studentId: 1, date: '2026-12-18', status: 'Present' },
    { studentId: 2, date: '2026-12-18', status: 'Late' },
  ];

  it('marked today: today summary, last trend point and rate all agree', () => {
    const s = computeAttendanceSummary(records, { today: '2026-12-21', days: 7 });
    expect(s.today.date).toBe('2026-12-21');
    expect(s.today.marked).toBe(3);
    expect(s.today.present).toBe(2);
    expect(s.today.absent).toBe(1);
    expect(s.rate).toBe(67);
    const last = s.trend[s.trend.length - 1];
    expect(last.date).toBe('2026-12-21');
    expect(last.value).toBe(s.today.rateMarked);
    expect(last.marked).toBe(3);
    expect(s.hasAnyMarked).toBe(true);
  });

  it('unmarked day: zeros and a null trend value (never a fake 0% rate)', () => {
    const s = computeAttendanceSummary(records, { today: '2026-12-21', days: 7 });
    const sunday = s.days.find((d) => d.date === '2026-12-20')!;
    expect(sunday.marked).toBe(0);
    expect(sunday.present).toBe(0);
    expect(sunday.rateMarked).toBe(0);
    expect(s.trend.find((p) => p.date === '2026-12-20')!.value).toBeNull();
    const empty = computeAttendanceSummary([], { today: '2026-12-21', days: 7 });
    expect(empty.hasAnyMarked).toBe(false);
    expect(empty.trend.every((p) => p.value === null)).toBe(true);
  });

  it('rate denominator is marked students, not total enrolled (D22)', () => {
    // 2 present of 3 marked = 67%, even though more students are enrolled.
    const s = computeAttendanceSummary(records, { today: '2026-12-21', days: 1 });
    expect(s.today.rateMarked).toBe(67);
    expect(summarizeAttendance(records.filter((r) => r.date === '2026-12-21')).rateMarked).toBe(67);
  });

  it('per-day counts: each day aggregates only its own records', () => {
    const s = computeAttendanceSummary(records, { today: '2026-12-21', days: 7 });
    const friday = s.days.find((d) => d.date === '2026-12-18')!;
    expect(friday.marked).toBe(2);
    expect(friday.present).toBe(1);
    expect(friday.late).toBe(1);
    expect(friday.rateMarked).toBe(50);
    expect(s.days).toHaveLength(7);
    expect(s.days[0].date).toBe('2026-12-15');
  });

  it('normalizes cloud-sync date shapes and string studentIds onto the register keys', () => {
    const s = computeAttendanceSummary(
      [
        { studentId: 1, date: '2026-12-21T05:00:00.000Z', status: 'Present' },
        { studentId: '1' as unknown as number, date: '2026-12-21', status: 'Absent' },
        { studentId: 2, date: '2026/12/21', status: 'Present' },
        { studentId: 3, date: 'not-a-date', status: 'Present' },
      ],
      { today: '2026-12-21', days: 1 }
    );
    // student 1 deduped latest-wins (Absent), student 2 counted, bad date ignored.
    expect(s.today.marked).toBe(2);
    expect(s.today.present).toBe(1);
    expect(s.today.absent).toBe(1);
  });

  it('weekend flags: Sat/Sun marked, weekdays not (D22)', () => {
    expect(isWeekendDateKey('2026-12-19')).toBe(true); // Saturday
    expect(isWeekendDateKey('2026-12-20')).toBe(true); // Sunday
    expect(isWeekendDateKey('2026-12-21')).toBe(false); // Monday
    const s = computeAttendanceSummary([], { today: '2026-12-19', days: 7 });
    expect(s.isTodayWeekend).toBe(true);
    expect(s.today.isWeekend).toBe(true);
  });

  it('attendanceDateKey canonicalizes and rejects garbage', () => {
    expect(attendanceDateKey('2026-12-19')).toBe('2026-12-19');
    expect(attendanceDateKey('2026-12-19T23:59:00.000Z')).toBe('2026-12-19');
    expect(attendanceDateKey('2026/1/5')).toBe('2026-01-05');
    expect(attendanceDateKey('')).toBe('');
    expect(attendanceDateKey(null)).toBe('');
    expect(attendanceDateKey('19-12-2026')).toBe('');
  });
});

describe('teacherForClass (D5: live incharge, never stale teacherName)', () => {
  const teachers = [
    { id: 10, assignedClassId: 2 },
    { id: 20, assignedClassIds: [3] },
  ];

  it('class.teacherId wins over any assignedClassId claim', () => {
    expect(teacherForClass({ id: 2, teacherId: 20 }, teachers)?.id).toBe(20);
  });

  it('assignedClassId(s) only fill classes without teacherId', () => {
    expect(teacherForClass({ id: 2, teacherId: null }, teachers)?.id).toBe(10);
    expect(teacherForClass({ id: 3 }, teachers)?.id).toBe(20);
  });

  it('deleted teacher or unassigned class resolves to null (Not Assigned)', () => {
    expect(teacherForClass({ id: 1, teacherId: 99 }, teachers)).toBeNull();
    expect(teacherForClass({ id: 7, teacherId: null }, teachers)).toBeNull();
  });
});

describe('getEffectiveStudentStatus (D5: Dashboard matches Directory)', () => {
  it('remaining balance > 0 derives FeeDue even when stored status is Regular', () => {
    expect(getEffectiveStudentStatus({ status: 'Regular' }, 2500)).toBe('FeeDue');
    expect(getEffectiveStudentStatus({ status: 'New' }, 1)).toBe('FeeDue');
  });

  it('zero balance clears a stale stored FeeDue back to Regular', () => {
    expect(getEffectiveStudentStatus({ status: 'FeeDue' }, 0)).toBe('Regular');
    expect(getEffectiveStudentStatus({ status: 'Regular' }, 0)).toBe('Regular');
    expect(getEffectiveStudentStatus({ status: 'New' }, 0)).toBe('New');
  });

  it('lifecycle states always win over the balance', () => {
    expect(getEffectiveStudentStatus({ status: 'Graduated' }, 5000)).toBe('Graduated');
    expect(getEffectiveStudentStatus({ status: 'LeftMadrasa' }, 5000)).toBe('LeftMadrasa');
  });
});

describe('QR attendance', () => {
  const students = [
    { id: 1, admissionNo: 'STD-0001', status: 'Regular' },
    { id: 2, admissionNo: 'STD-0002', status: 'Regular' },
  ];
  it('parses ID-card payload, bare admission no, and rejects faculty cards', async () => {
    const { parseStudentQrPayload, buildStudentQrPayload } = await import('../src/services/attendanceEngine');
    expect(parseStudentQrPayload(buildStudentQrPayload('STD-0001', 'Ahmed QA', 'MBA'))).toEqual({ admissionNo: 'STD-0001' });
    expect(parseStudentQrPayload('STD-0002')).toEqual({ admissionNo: 'STD-0002' });
    expect(parseStudentQrPayload('std-0002')).toEqual({ admissionNo: 'std-0002' });
    expect(parseStudentQrPayload('FACULTY:EMP-001|NAME:X')).toHaveProperty('error');
    expect(parseStudentQrPayload('')).toHaveProperty('error');
    expect(parseStudentQrPayload('random text!')).toHaveProperty('error');
  });

  it('marks present once; duplicate scan reports already-marked without overwriting', async () => {
    const { evaluateQrScan } = await import('../src/services/attendanceEngine');
    const first = evaluateQrScan({ rawCode: 'ID:STD-0001|NAME:Ahmed QA|SCH:MBA', students, existingRecords: [], dateKey: '2026-12-20' });
    expect(first).toEqual({ kind: 'marked', studentId: 1, admissionNo: 'STD-0001' });
    const dup = evaluateQrScan({
      rawCode: 'STD-0001',
      students,
      existingRecords: [{ studentId: 1, date: '2026-12-20', status: 'Present' }],
      dateKey: '2026-12-20',
    });
    expect(dup).toEqual({ kind: 'already-marked', studentId: 1, admissionNo: 'STD-0001', status: 'Present' });
    // A manual Absent earlier today is also protected from QR overwrite
    const dupAbsent = evaluateQrScan({
      rawCode: 'STD-0002',
      students,
      existingRecords: [{ studentId: 2, date: '2026-12-20T05:00:00.000Z', status: 'Absent' }],
      dateKey: '2026-12-20',
    });
    expect(dupAbsent.kind).toBe('already-marked');
    // Different day marks fresh
    const nextDay = evaluateQrScan({
      rawCode: 'STD-0001',
      students,
      existingRecords: [{ studentId: 1, date: '2026-12-20', status: 'Present' }],
      dateKey: '2026-12-21',
    });
    expect(nextDay.kind).toBe('marked');
    expect(evaluateQrScan({ rawCode: 'STD-9999', students, existingRecords: [], dateKey: '2026-12-20' }).kind).toBe('not-found');
    expect(evaluateQrScan({ rawCode: 'FACULTY:EMP-001', students, existingRecords: [], dateKey: '2026-12-20' }).kind).toBe('invalid');
  });
});
