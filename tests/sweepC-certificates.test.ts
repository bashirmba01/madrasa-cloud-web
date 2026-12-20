import { describe, it, expect } from 'vitest';
import {
  computeDmcTotals,
  gradeFromPercentage,
  subjectGrade,
  subjectRemark,
  validateMarks,
  validateDocument,
  nextCertificateNo,
  parseTimeToMinutes,
  dayOfWeekForDate,
  validateDatesheetItem,
  certificateQrPayload,
} from '../src/components/certificates/certificateLogic';

describe('DMC math', () => {
  it('620/700 = 88.6% -> A+ (exact percentage, one-decimal display)', () => {
    const t = computeDmcTotals([
      { subject: 'Math', totalMarks: 100, obtainedMarks: 90 },
      { subject: 'English', totalMarks: 100, obtainedMarks: 88 },
      { subject: 'Urdu', totalMarks: 100, obtainedMarks: 86 },
      { subject: 'Science', totalMarks: 100, obtainedMarks: 92 },
      { subject: 'Islamiyat', totalMarks: 100, obtainedMarks: 84 },
      { subject: 'Social', totalMarks: 100, obtainedMarks: 90 },
      { subject: 'Computer', totalMarks: 100, obtainedMarks: 90 },
    ]);
    expect(t.total).toBe(700);
    expect(t.obtained).toBe(620);
    expect(t.percentageDisplay).toBe('88.6');
    expect(t.grade).toBe('A+');
    expect(t.passed).toBe(true);
  });

  it('84.6% grades A, not A+ (old code rounded to 85 first)', () => {
    expect(gradeFromPercentage(84.6)).toBe('A');
    const t = computeDmcTotals([{ subject: 'X', totalMarks: 500, obtainedMarks: 423 }]);
    expect(t.percentageDisplay).toBe('84.6');
    expect(t.grade).toBe('A');
  });

  it('failing DMC is not passed', () => {
    const t = computeDmcTotals([{ subject: 'X', totalMarks: 100, obtainedMarks: 30 }]);
    expect(t.grade).toBe('F');
    expect(t.passed).toBe(false);
  });

  it('subject grade uses the subject percentage, not raw marks (30/100 -> F/Failed)', () => {
    expect(subjectGrade({ totalMarks: 100, obtainedMarks: 30 })).toBe('F');
    expect(subjectRemark({ totalMarks: 100, obtainedMarks: 30 })).toBe('Failed');
    expect(subjectGrade({ totalMarks: 50, obtainedMarks: 45 })).toBe('A+'); // 90%
  });

  it('row totals use real totals only (no ||100 display vs ||0 footer mismatch)', () => {
    const t = computeDmcTotals([
      { subject: 'A', totalMarks: 50, obtainedMarks: 40 },
      { subject: 'B', totalMarks: 50, obtainedMarks: 40 },
    ]);
    expect(t.total).toBe(100);
    expect(t.percentageDisplay).toBe('80.0');
  });
});

describe('validateMarks / validateDocument', () => {
  it('blocks obtained > total and negative marks', () => {
    expect(validateMarks([{ subject: 'Math', totalMarks: 100, obtainedMarks: 120 }]).length).toBeGreaterThan(0);
    expect(validateMarks([{ subject: 'Math', totalMarks: 100, obtainedMarks: -1 }]).length).toBeGreaterThan(0);
  });
  it('blocks an all-zero DMC (fabricated-template guard)', () => {
    expect(validateMarks([{ subject: 'Math', totalMarks: 100, obtainedMarks: 0 }]).join(' ')).toMatch(/0/);
  });
  it('blocks empty-name documents', () => {
    expect(validateDocument({ type: 'SLC', studentName: ' ', admissionNo: 'STD-1', className: '5', issueDate: '2026-12-19' }).length).toBeGreaterThan(0);
  });
  it('Experience requires a real start date and sane period', () => {
    expect(validateDocument({ type: 'Experience', studentName: 'T', admissionNo: 'EMP-1', className: 'Math', issueDate: '2026-12-19' }).join(' ')).toMatch(/start date/);
    expect(
      validateDocument({ type: 'Experience', studentName: 'T', admissionNo: 'EMP-1', className: 'Math', issueDate: '2026-12-19', periodFrom: '2024-01-01', periodTo: '2023-01-01' }).length
    ).toBeGreaterThan(0);
  });
  it('GatePass requires time, reason, escort and phone', () => {
    const errs = validateDocument({ type: 'GatePass', studentName: 'S', admissionNo: 'STD-1', className: '5', issueDate: '2026-12-19' });
    expect(errs.length).toBe(4);
  });
  it('StudentID expiry before issue is rejected', () => {
    expect(
      validateDocument({ type: 'StudentID', studentName: 'S', admissionNo: 'STD-1', className: '5', issueDate: '2026-12-19', validUntil: '2026-01-01' }).length
    ).toBeGreaterThan(0);
  });
});

describe('nextCertificateNo', () => {
  it('uses max suffix + 1 per type/year (deletion-safe)', () => {
    expect(nextCertificateNo('DMC', 2026, ['DMC-2026-0001', 'DMC-2026-0003', 'SLC-2026-0009', 'DMC-2025-0010'])).toBe('DMC-2026-0004');
  });
});

describe('QR payload', () => {
  it('is verifiable text, not a dead /verify URL', () => {
    const p = certificateQrPayload({ type: 'DMC', certificateNo: 'DMC-2026-0004', studentName: 'Ali', admissionNo: 'STD-1', className: '5', issueDate: '2026-12-19', instituteName: 'School' });
    expect(p).toContain('Ref: DMC-2026-0004');
    expect(p).not.toContain('/verify/');
  });
});

describe('datesheet logic', () => {
  it('parses 12h and 24h times', () => {
    expect(parseTimeToMinutes('9:00 AM')).toBe(540);
    expect(parseTimeToMinutes('12:00 PM')).toBe(720);
    expect(parseTimeToMinutes('13:30')).toBe(810);
    expect(parseTimeToMinutes('25:00')).toBeNull();
    expect(parseTimeToMinutes('morning')).toBeNull();
  });
  it('derives the day from the date (2026-12-21 is a Monday)', () => {
    expect(dayOfWeekForDate('2026-12-21')).toBe('Monday');
  });

  const existing = [
    { id: 'd1', examId: 1, classId: 5, subject: 'Math', examDate: '2026-12-21', startTime: '9:00 AM', endTime: '12:00 PM', roomNo: 'Hall A', invigilatorName: 'Teacher One' },
  ];

  it('blocks end <= start', () => {
    expect(validateDatesheetItem({ examId: 1, classId: 6, subject: 'Urdu', examDate: '2026-12-22', startTime: '12:00 PM', endTime: '9:00 AM', roomNo: 'Hall B' }, existing).length).toBeGreaterThan(0);
  });
  it('blocks duplicate subject for the same exam+class', () => {
    expect(validateDatesheetItem({ examId: 1, classId: 5, subject: 'Math', examDate: '2026-12-22', startTime: '9:00 AM', endTime: '12:00 PM', roomNo: 'Hall B' }, [
      { ...existing[0], examDate: '2026-12-22' },
    ]).join(' ')).toMatch(/already scheduled/);
  });
  it('blocks room and invigilator clashes', () => {
    const room = validateDatesheetItem({ examId: 1, classId: 6, subject: 'Urdu', examDate: '2026-12-21', startTime: '10:00 AM', endTime: '1:00 PM', roomNo: 'Hall A' }, existing);
    expect(room.join(' ')).toMatch(/already booked/);
    const inv = validateDatesheetItem({ examId: 1, classId: 6, subject: 'Urdu', examDate: '2026-12-21', startTime: '10:00 AM', endTime: '1:00 PM', roomNo: 'Hall B', invigilatorName: 'Teacher One' }, existing);
    expect(inv.join(' ')).toMatch(/Invigilator/);
  });
  it('allows a non-overlapping slot', () => {
    expect(validateDatesheetItem({ examId: 1, classId: 5, subject: 'Urdu', examDate: '2026-12-21', startTime: '1:00 PM', endTime: '3:00 PM', roomNo: 'Hall A' }, existing)).toEqual([]);
  });
});
