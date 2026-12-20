import { describe, it, expect } from 'vitest';
import {
  dedupedAttendanceStats,
  filterNoticesForStudent,
  computeClassRank,
  dmcRowsForResult,
  syllabusProgress,
  validateSyllabusTopic,
  feeDueStatus,
  collectDueAmount,
  nextAdmissionNo,
  validateStudentRegistration,
} from '../src/components/portals/portalLogic';

describe('dedupedAttendanceStats', () => {
  it('collapses duplicate same-day records (latest wins) and skips bad dates', () => {
    const s = dedupedAttendanceStats([
      { date: '2026-12-18', status: 'Present' },
      { date: '2026-12-18T09:00:00', status: 'Absent' }, // duplicate day, latest wins
      { date: '2026-12-19', status: 'Present' },
      { date: 'not-a-date', status: 'Present' },
    ]);
    expect(s.marked).toBe(2);
    expect(s.present).toBe(1);
    expect(s.absent).toBe(1);
    expect(s.rate).toBe(50);
  });
});

describe('filterNoticesForStudent', () => {
  it('hides teacher/staff notices from students', () => {
    const out = filterNoticesForStudent([
      { targetAudience: 'all' },
      { targetAudience: 'Teachers' },
      { targetAudience: 'parents' },
      { targetAudience: 'staff' },
      {},
    ]);
    expect(out).toHaveLength(3);
  });
});

describe('computeClassRank', () => {
  const results = [
    { studentId: 1, examId: 7, percentage: 90 },
    { studentId: 2, examId: 7, percentage: 95 },
    { studentId: 3, examId: 7, percentage: 90 },
    { studentId: 4, examId: 7, percentage: 80 },
    { studentId: 9, examId: 7, percentage: 99 }, // other class
    { studentId: 1, examId: 8, percentage: 10 }, // other exam
  ];
  it('competition ranking with ties: 95=1st, 90=2nd (shared), 80=4th', () => {
    expect(computeClassRank(results, 7, 2, [1, 2, 3, 4])).toEqual({ rank: 1, totalWithResults: 4 });
    expect(computeClassRank(results, 7, 1, [1, 2, 3, 4]).rank).toBe(2);
    expect(computeClassRank(results, 7, 3, [1, 2, 3, 4]).rank).toBe(2);
    expect(computeClassRank(results, 7, 4, [1, 2, 3, 4]).rank).toBe(4);
  });
  it('no result -> null rank (never a fabricated 1st)', () => {
    expect(computeClassRank(results, 7, 5, [1, 2, 3, 4, 5]).rank).toBeNull();
  });
});

describe('dmcRowsForResult', () => {
  it('uses subjectMarks when present', () => {
    const rows = dmcRowsForResult({ studentId: 1, subjectMarks: [{ subject: 'Math', obtained: 80, maxMarks: 100 }] });
    expect(rows).toEqual([{ subject: 'Math', obtained: 80, max: 100 }]);
  });
  it("falls back to the exam's real oral/written maximums (not invented 50/50)", () => {
    const rows = dmcRowsForResult({ studentId: 1, oralMarks: 18, writtenMarks: 65 }, { oralMax: 20, writtenMax: 80 });
    expect(rows).toEqual([
      { subject: 'Oral Exam', obtained: 18, max: 20 },
      { subject: 'Written Exam', obtained: 65, max: 80 },
    ]);
  });
  it('returns no rows when neither subjects nor exam maximums exist', () => {
    expect(dmcRowsForResult({ studentId: 1, oralMarks: 10 }, null)).toEqual([]);
  });
});

describe('syllabusProgress', () => {
  it('no invented denominator: total 0 -> pct null', () => {
    expect(syllabusProgress({ totalLectures: 0, completedLectures: 3 }).pct).toBeNull();
  });
  it('clamps completed to total (12/10 cannot display)', () => {
    expect(syllabusProgress({ totalLectures: 10, completedLectures: 12 })).toEqual({ total: 10, completed: 10, pct: 100 });
  });
  it('validates completed <= total', () => {
    expect(validateSyllabusTopic({ totalLectures: 10, completedLectures: 11 }).length).toBeGreaterThan(0);
    expect(validateSyllabusTopic({ totalLectures: 10, completedLectures: 4 })).toEqual([]);
  });
});

describe('fee due logic', () => {
  it('fully paid period has due 0 (never re-billed at netDue)', () => {
    expect(collectDueAmount({ remainingWithFine: 0, netDueWithFine: 3250 })).toBe(0);
  });
  it('due includes the late fine', () => {
    expect(collectDueAmount({ remainingWithFine: 3350 })).toBe(3350);
  });
  it('status reflects partial payments', () => {
    expect(feeDueStatus({ remainingWithFine: 0, paidAmount: 3250 }).status).toBe('Paid');
    expect(feeDueStatus({ remainingWithFine: 1000, paidAmount: 2250 }).status).toBe('Partial');
    expect(feeDueStatus({ remainingWithFine: 3250, paidAmount: 0 }).status).toBe('Pending');
  });
});

describe('nextAdmissionNo', () => {
  it('max suffix + 1 survives deletions', () => {
    expect(nextAdmissionNo([{ admissionNo: 'STD-0001' }, { admissionNo: 'STD-0007' }])).toBe('STD-0008');
  });
});

describe('validateStudentRegistration', () => {
  it('rejects negative fee and concession over 100', () => {
    expect(validateStudentRegistration({ fullName: 'A', fatherName: 'B', monthlyFee: -1, concessionPct: 0 }).length).toBeGreaterThan(0);
    expect(validateStudentRegistration({ fullName: 'A', fatherName: 'B', monthlyFee: 100, concessionPct: 150 }).length).toBeGreaterThan(0);
    expect(validateStudentRegistration({ fullName: 'A', fatherName: 'B', monthlyFee: 0, concessionPct: 100 })).toEqual([]);
  });
});
