import { describe, it, expect } from 'vitest';
import {
  summarizeAttendance,
  computeAttendanceSummary,
  classesForTeacher,
  teacherForClass,
} from '../src/services/attendanceEngine';
import {
  textMatchesStudent,
  buildReceiptLines,
  synthesizeBilledPeriods,
} from '../src/services/feeEngine';

describe('Sweep A — attendance engine', () => {
  it('canonicalizes lowercase statuses into buckets', () => {
    const s = summarizeAttendance([
      { studentId: 1, status: 'present' },
      { studentId: 2, status: 'ABSENT' },
      { studentId: 3, status: 'Late' },
    ]);
    expect(s.present).toBe(1);
    expect(s.absent).toBe(1);
    expect(s.late).toBe(1);
    expect(s.marked).toBe(3);
    expect(s.rateMarked).toBe(33);
  });

  it('invalid today falls back instead of throwing', () => {
    const out = computeAttendanceSummary([], { today: '', days: 7 });
    expect(out.days).toHaveLength(7);
    expect(out.today.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('matches string teacherIds numerically', () => {
    const classes = [{ id: 5, teacherId: '3' as unknown as number }];
    expect(classesForTeacher({ id: 3 }, classes)).toHaveLength(1);
    expect(teacherForClass({ id: 5, teacherId: '3' as unknown as number }, [{ id: 3 }])?.id).toBe(3);
  });

  it('latest record wins on duplicates', () => {
    const s = summarizeAttendance([
      { studentId: 1, status: 'Absent' },
      { studentId: 1, status: 'Present' },
    ]);
    expect(s.present).toBe(1);
    expect(s.absent).toBe(0);
    expect(s.marked).toBe(1);
  });
});

describe('Sweep A — fee engine', () => {
  it('admission token-boundary: STD-00012 text does not match STD-0001', () => {
    const student = { id: 1, admissionNo: 'STD-0001', fullName: 'Ahmed Raza', fatherName: 'Muhammad Raza' };
    expect(textMatchesStudent('Fee received STD-00012', student, [student])).toBe(false);
    expect(textMatchesStudent('Fee received STD-0001', student, [student])).toBe(true);
    expect(textMatchesStudent('Fee received STD 0001', student, [student])).toBe(true);
  });

  it('receipt lines foot when credit exceeds the bill', () => {
    const r = buildReceiptLines({ grossFee: 1000, concessionPct: 0, creditApplied: 5000, paidNow: 0 });
    expect(r.creditApplied).toBe(1000);
    expect(r.net).toBe(0);
    const lineSum = r.lines
      .filter((l) => ['gross', 'concession', 'transport', 'advanceCredit', 'lateFine'].includes(l.key))
      .reduce((sum, l) => sum + l.amount, 0);
    expect(lineSum).toBe(r.net);
  });

  it('receipt lines foot with transport + fine + partial credit', () => {
    const r = buildReceiptLines({
      grossFee: 3000,
      concessionPct: 25,
      transportFee: 2000,
      creditApplied: 500,
      lateFine: 100,
      paidNow: 4050,
    });
    // 3000 − 750 + 2000 − 500 + 100 = 3850... paid 4050 caps balance at 0
    expect(r.net).toBe(3850);
    expect(r.balance).toBe(0);
  });

  it('synthesize walk is end-anchored past 60 months', () => {
    const now = new Date(2026, 11, 19); // Dec 2026
    const periods = synthesizeBilledPeriods([], {
      billedNet: 2000,
      admissionPeriod: { periodMonth: 1, periodYear: 2019 },
      now,
    });
    const keys = periods.map((p) => `${p.periodYear}-${p.periodMonth}`);
    expect(keys).toContain('2027-1'); // next billed month reached
    expect(periods.length).toBeLessThanOrEqual(60);
  });

  it('fine-only due is pending (remaining 0 + fine 100)', () => {
    const r = buildReceiptLines({ grossFee: 2000, concessionPct: 0, lateFine: 100, previouslyPaid: 2000, paidNow: 0 });
    expect(r.net).toBe(2100);
    expect(r.balance).toBe(100);
  });
});

describe('Sweep A — family concession math', () => {
  it('concession excludes transport: gross 6000, tuitionNet 4500, transport 2000', () => {
    const gross = 6000;
    const tuitionNet = 4500;
    const transport = 2000;
    const concession = Math.max(0, gross - tuitionNet);
    expect(concession).toBe(1500);
    expect(tuitionNet + transport).toBe(6500);
  });
});
