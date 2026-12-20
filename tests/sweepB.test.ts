import { describe, expect, it } from 'vitest';
import {
  gradeForPercentage,
  percentageFor,
  clampMark,
  examTotalMax,
  recomputeResult,
  rankResults,
  rankForStudent,
  validRank,
  validateExamInput,
} from '../src/services/examEngine';
import {
  parseTimeToMinutes,
  validatePeriodTimes,
  findClash,
  isExactDuplicate,
  planBatchPeriods,
  classDisplayName,
} from '../src/services/timetableEngine';
import {
  computeSalaryAmounts,
  netForSalary,
  validateSalaryInput,
  findDuplicateSalary,
  salaryYearOptions,
} from '../src/services/salaryEngine';
import {
  nextEmployeeNo,
  isUsernameTaken,
  validateTeacherInput,
  syllabusPct,
  topicSyllabusPct,
  teacherStatusBadgeClass,
} from '../src/services/teacherEngine';
import {
  validateHifzEntry,
  clampRating,
  starCount,
  isSameHifzEntry,
  sortHifzHistory,
  computeHifzStats,
} from '../src/services/hifzEngine';

describe('examEngine grades — one 85/75/65/50 scale', () => {
  it('maps boundary percentages to the single scale', () => {
    expect(gradeForPercentage(85)).toBe('A+');
    expect(gradeForPercentage(84.9)).toBe('A');
    expect(gradeForPercentage(75)).toBe('A');
    expect(gradeForPercentage(74.9)).toBe('B');
    expect(gradeForPercentage(65)).toBe('B');
    // Sweep B regression: 62% was B on the sheet but C on the DMC.
    expect(gradeForPercentage(62)).toBe('C');
    expect(gradeForPercentage(50)).toBe('C');
    expect(gradeForPercentage(49.9)).toBe('F');
  });

  it('percentage never exceeds 100 and clamps marks to the max', () => {
    expect(percentageFor(150, 100)).toBe(100);
    expect(percentageFor(62, 100)).toBe(62);
    expect(percentageFor(10, 0)).toBe(0);
    expect(clampMark(80, 70)).toBe(70);
    expect(clampMark(-5, 70)).toBe(0);
  });

  it('examTotalMax derives from components, never invents a max', () => {
    expect(examTotalMax({ subjects: [{ name: 'Math', maxMarks: 50 }, { name: 'Urdu', maxMarks: 50 }] })).toBe(100);
    expect(examTotalMax({ oralMax: 70, writtenMax: 30 })).toBe(100);
    expect(examTotalMax({})).toBe(0);
    expect(examTotalMax(undefined)).toBe(0);
  });
});

describe('examEngine recomputeResult', () => {
  const oralExam = { examMode: 'oral_written', oralMax: 70, writtenMax: 30, totalMax: 100 };

  it('clamps oral/written to exam maxes and recomputes total/pct/grade', () => {
    const rec = recomputeResult({ oralMarks: 90, writtenMarks: 45, totalMarks: 135 }, oralExam);
    expect(rec.oralMarks).toBe(70);
    expect(rec.writtenMarks).toBe(30);
    expect(rec.totalMarks).toBe(100);
    expect(rec.percentage).toBe(100);
    expect(rec.grade).toBe('A+');
  });

  it('62/100 grades C everywhere (sheet and DMC agree)', () => {
    const rec = recomputeResult({ oralMarks: 40, writtenMarks: 22, totalMarks: 999 }, oralExam);
    expect(rec.totalMarks).toBe(62);
    expect(rec.percentage).toBe(62);
    expect(rec.grade).toBe('C');
  });

  it('rebuilds subject rows from the exam subjects with clamping', () => {
    const exam = {
      examMode: 'subject_based',
      subjects: [
        { name: 'Math', maxMarks: 50 },
        { name: 'Urdu', maxMarks: 50 },
      ],
    };
    const rec = recomputeResult(
      { subjectMarks: [{ subject: 'Math', obtained: 60, maxMarks: 50 }, { subject: 'Urdu', obtained: 25, maxMarks: 50 }] },
      exam
    );
    expect(rec.subjectMarks?.[0].obtained).toBe(50);
    expect(rec.totalMarks).toBe(75);
    expect(rec.totalMax).toBe(100);
    expect(rec.percentage).toBe(75);
    expect(rec.grade).toBe('A');
  });
});

describe('examEngine ranks — computed competition ranking', () => {
  it('ties share a rank and the next rank skips (1, 2, 2, 4)', () => {
    const ranked = rankResults([
      { studentId: 1, totalMarks: 90 },
      { studentId: 2, totalMarks: 80 },
      { studentId: 3, totalMarks: 80 },
      { studentId: 4, totalMarks: 70 },
    ]);
    expect(ranked.map((r) => r.computedPosition)).toEqual([1, 2, 2, 4]);
  });

  it('rankForStudent + validRank guard against stale/impossible ranks', () => {
    const results = [
      { studentId: 1, totalMarks: 50 },
      { studentId: 2, totalMarks: 90 },
    ];
    expect(rankForStudent(results, 1)).toBe(2);
    expect(validRank(2, 30)).toBe(2);
    expect(validRank(31, 30)).toBeUndefined();
    expect(validRank(0, 30)).toBeUndefined();
  });
});

describe('examEngine validateExamInput', () => {
  it('rejects duplicate subject names (trimmed, case-insensitive)', () => {
    const v = validateExamInput({
      examMode: 'subject_based',
      subjects: [
        { name: 'Math', maxMarks: 50 },
        { name: ' math ', maxMarks: 50 },
      ],
    });
    expect(v.ok).toBe(false);
  });

  it('rejects zero/NaN component maxes and accepts a valid exam', () => {
    expect(validateExamInput({ examMode: 'subject_based', subjects: [{ name: 'Math', maxMarks: 0 }] }).ok).toBe(false);
    expect(validateExamInput({ examMode: 'oral_written', oralMax: Number.NaN, writtenMax: 30 }).ok).toBe(false);
    const good = validateExamInput({
      examMode: 'subject_based',
      subjects: [
        { name: ' Math ', maxMarks: 50 },
        { name: 'Urdu', maxMarks: 50 },
      ],
    });
    expect(good.ok).toBe(true);
    expect(good.totalMax).toBe(100);
    expect(good.subjects[0].name).toBe('Math');
  });
});

describe('timetableEngine strict times', () => {
  it('parses valid 12h/24h times and rejects impossible ones', () => {
    expect(parseTimeToMinutes('08:00 AM')).toBe(480);
    expect(parseTimeToMinutes('12:15 PM')).toBe(735);
    expect(parseTimeToMinutes('12:00 AM')).toBe(0);
    expect(parseTimeToMinutes('14:30')).toBe(870);
    expect(parseTimeToMinutes('24:00')).toBeNull();
    expect(parseTimeToMinutes('8:60')).toBeNull();
    expect(parseTimeToMinutes('13:00 PM')).toBeNull();
    expect(parseTimeToMinutes('0:30 AM')).toBeNull();
    expect(parseTimeToMinutes('garbage')).toBeNull();
  });

  it('requires end after start', () => {
    expect(validatePeriodTimes('08:00 AM', '08:45 AM').ok).toBe(true);
    expect(validatePeriodTimes('08:45 AM', '08:00 AM').ok).toBe(false);
    expect(validatePeriodTimes('08:00 AM', '08:00 AM').ok).toBe(false);
  });
});

describe('timetableEngine clashes (teacher + class + room)', () => {
  const base = {
    id: 'p1',
    classId: 1,
    className: 'Class 5',
    subjectName: 'Math',
    teacherId: 10,
    teacherName: 'Sir A',
    dayOfWeek: 'Monday',
    periodNumber: 1,
    startTime: '08:00 AM',
    endTime: '08:45 AM',
    roomNo: 'Room 101',
  };

  it('detects a class clash even with a different teacher and room', () => {
    const clash = findClash({ ...base, id: 'p2', teacherId: 11, teacherName: 'Sir B', roomNo: 'Room 202' }, [base]);
    expect(clash.hasClash).toBe(true);
    expect(clash.clashType).toBe('class');
  });

  it('detects teacher and room clashes on overlapping clock times', () => {
    const teacher = findClash({ ...base, id: 'p2', classId: 2, periodNumber: 2, startTime: '08:30 AM', endTime: '09:15 AM', roomNo: 'Room 202' }, [base]);
    expect(teacher.clashType).toBe('teacher');
    const room = findClash({ ...base, id: 'p3', classId: 2, teacherId: 11, periodNumber: 2, startTime: '08:30 AM', endTime: '09:15 AM' }, [base]);
    expect(room.clashType).toBe('room');
  });

  it('no clash on a different day; invalid time is reported', () => {
    expect(findClash({ ...base, id: 'p2', dayOfWeek: 'Tuesday' }, [base]).hasClash).toBe(false);
    expect(findClash({ ...base, id: 'p2', startTime: '25:00' }, [base]).clashType).toBe('time');
  });
});

describe('timetableEngine batch planning', () => {
  const existing = [
    {
      id: 'p1', classId: 1, className: 'Class 5', subjectName: 'Math', teacherId: 10, teacherName: 'Sir A',
      dayOfWeek: 'Monday', periodNumber: 1, startTime: '08:00 AM', endTime: '08:45 AM', roomNo: 'Room 101',
    },
  ];

  it('skips exact duplicates, intra-batch clashes and invalid times with reasons', () => {
    const plan = planBatchPeriods(
      [
        { ...existing[0], id: 'b1' }, // exact duplicate of existing
        { id: 'b2', classId: 2, className: 'Class 6', subjectName: 'Urdu', teacherId: 10, teacherName: 'Sir A', dayOfWeek: 'Monday', periodNumber: 2, startTime: '08:45 AM', endTime: '09:30 AM', roomNo: 'Room 102' },
        { id: 'b3', classId: 3, className: 'Class 7', subjectName: 'Science', teacherId: 10, teacherName: 'Sir A', dayOfWeek: 'Monday', periodNumber: 2, startTime: '08:45 AM', endTime: '09:30 AM', roomNo: 'Room 103' }, // teacher clash with b2
        { id: 'b4', classId: 4, className: 'Class 8', subjectName: 'English', teacherId: 10, teacherName: 'Sir A', dayOfWeek: 'Monday', periodNumber: 3, startTime: '9:99 AM', endTime: '10:15 AM', roomNo: 'Room 104' }, // invalid time
      ],
      existing
    );
    expect(plan.toCreate.map((p) => p.id)).toEqual(['b2']);
    expect(plan.skipped).toHaveLength(3);
    expect(plan.skipped[0].reason).toMatch(/duplicate/i);
    expect(plan.skipped.every((s) => s.reason.length > 0)).toBe(true);
  });

  it('isExactDuplicate and classDisplayName never print "undefined"', () => {
    expect(isExactDuplicate(existing[0], { ...existing[0], id: 'x' })).toBe(true);
    expect(isExactDuplicate(existing[0], { ...existing[0], id: 'x', subjectName: 'Urdu' })).toBe(false);
    expect(classDisplayName({ name: 'Class 5' })).toBe('Class 5');
    expect(classDisplayName({ name: 'Class 5', section: 'A' })).toBe('Class 5 - A');
  });
});

describe('salaryEngine amounts + validation', () => {
  it('net = basic + allowances − deductions − advance', () => {
    const amounts = computeSalaryAmounts({ basic: 35000, allowances: 5000, deductions: 2000, advanceDeduction: 3000 });
    expect(amounts.gross).toBe(40000);
    expect(amounts.net).toBe(35000);
  });

  it('netForSalary recomputes from components and ignores stored netAmount', () => {
    expect(netForSalary({ basic: 30000, allowances: 0, deductions: 5000, advanceDeduction: 5000 })).toBe(20000);
    expect(netForSalary({ basic: 10000, allowances: 0, deductions: 20000 })).toBe(0);
  });

  it('rejects deductions + advance above gross and negative/NaN components', () => {
    expect(validateSalaryInput({ basic: 10000, allowances: 0, deductions: 6000, advanceDeduction: 5000, periodMonth: 1, periodYear: 2026 }).ok).toBe(false);
    expect(validateSalaryInput({ basic: -1, allowances: 0, deductions: 0, periodMonth: 1, periodYear: 2026 }).ok).toBe(false);
    expect(validateSalaryInput({ basic: Number.NaN, allowances: 0, deductions: 0, periodMonth: 1, periodYear: 2026 }).ok).toBe(false);
    expect(validateSalaryInput({ basic: 35000, allowances: 0, deductions: 0, advanceDeduction: 0, periodMonth: 12, periodYear: 2026 }).ok).toBe(true);
  });

  it('finds duplicate teacher+month+year disbursements', () => {
    const salaries = [{ id: 1, teacherId: 7, periodMonth: 12, periodYear: 2026 }];
    expect(findDuplicateSalary(salaries, 7, 12, 2026)?.id).toBe(1);
    expect(findDuplicateSalary(salaries, 7, 11, 2026)).toBeUndefined();
    expect(findDuplicateSalary(salaries, 8, 12, 2026)).toBeUndefined();
  });

  it('year options are dynamic and keep old salary years reachable', () => {
    const years = salaryYearOptions(2026, [{ periodYear: 2019 }]);
    expect(years).toContain(2019);
    expect(years).toContain(2026);
    expect(years).toContain(2028);
    expect(years[0]).toBe(2019);
  });
});

describe('teacherEngine numbering + usernames', () => {
  it('nextEmployeeNo uses max suffix + 1 (deletions cannot collide)', () => {
    expect(nextEmployeeNo([])).toBe('TCH-001');
    // TCH-002 was deleted: length+1 would wrongly reuse TCH-003.
    expect(nextEmployeeNo([{ employeeNo: 'TCH-001' }, { employeeNo: 'TCH-003' }])).toBe('TCH-004');
    expect(nextEmployeeNo([{ employeeNo: 'EMP-900' }, { employeeNo: 'TCH-002' }])).toBe('TCH-901');
  });

  it('username uniqueness is case-insensitive across teachers and users', () => {
    const teachers = [{ id: 1, username: 'tariq' }];
    const users = [{ username: 'admin', teacherId: undefined }, { username: 'sana', teacherId: 2 }];
    expect(isUsernameTaken('TARIQ', teachers, users)).toBe(true);
    expect(isUsernameTaken('admin', teachers, users)).toBe(true);
    expect(isUsernameTaken('tariq', teachers, users, 1)).toBe(false);
    expect(isUsernameTaken('newuser', teachers, users)).toBe(false);
  });

  it('salary 0 is valid; blank name/username and negative salary are not', () => {
    expect(validateTeacherInput({ fullName: 'A', username: 'a', monthlySalary: 0 }, []).ok).toBe(true);
    expect(validateTeacherInput({ fullName: '  ', username: 'a', monthlySalary: 100 }, []).ok).toBe(false);
    expect(validateTeacherInput({ fullName: 'A', username: ' ', monthlySalary: 100 }, []).ok).toBe(false);
    expect(validateTeacherInput({ fullName: 'A', username: 'a', monthlySalary: -5 }, []).ok).toBe(false);
  });
});

describe('teacherEngine syllabus + status', () => {
  it('syllabus percentages clamp to 0..100', () => {
    expect(syllabusPct([{ totalLectures: 10, completedLectures: 15 }])).toBe(100);
    expect(syllabusPct([{ totalLectures: 10, completedLectures: 5 }, { totalLectures: 10, completedLectures: 10 }])).toBe(75);
    expect(syllabusPct([])).toBe(0);
    expect(topicSyllabusPct({ totalLectures: 4, completedLectures: 3 })).toBe(75);
    expect(topicSyllabusPct({ totalLectures: 0, completedLectures: 0, status: 'Completed' })).toBe(100);
  });

  it('Resigned badge is never green', () => {
    expect(teacherStatusBadgeClass('Resigned')).toContain('rose');
    expect(teacherStatusBadgeClass('Active')).toContain('emerald');
    expect(teacherStatusBadgeClass('OnLeave')).toContain('amber');
  });
});

describe('hifzEngine validation + stats', () => {
  const today = '2026-12-19';

  it('requires trimmed sabaq and a valid non-future date', () => {
    expect(validateHifzEntry({ sabaq: '  ', reportDate: today }, today).ok).toBe(false);
    expect(validateHifzEntry({ sabaq: 'Para 1', reportDate: '' }, today).ok).toBe(false);
    expect(validateHifzEntry({ sabaq: 'Para 1', reportDate: '2026-02-30' }, today).ok).toBe(false);
    expect(validateHifzEntry({ sabaq: 'Para 1', reportDate: '2026-12-20' }, today).ok).toBe(false);
    expect(validateHifzEntry({ sabaq: 'Para 1', reportDate: today }, today).ok).toBe(true);
  });

  it('ratings clamp to 0..5 for storage and stars', () => {
    expect(clampRating(9)).toBe(5);
    expect(clampRating(-2)).toBe(0);
    expect(starCount(4.6)).toBe(5);
    expect(starCount(Number.NaN)).toBe(0);
  });

  it('upsert key is student + report date; history sorts newest first', () => {
    expect(isSameHifzEntry({ studentId: 1, reportDate: '2026-12-19' }, { studentId: 1, reportDate: '2026-12-19' })).toBe(true);
    expect(isSameHifzEntry({ studentId: 1, reportDate: '2026-12-19' }, { studentId: 1, reportDate: '2026-12-18' })).toBe(false);
    const sorted = sortHifzHistory([
      { id: 1, studentId: 1, reportDate: '2026-12-10' },
      { id: 2, studentId: 1, reportDate: '2026-12-19' },
      { id: 3, studentId: 1, reportDate: '2026-12-15' },
    ]);
    expect(sorted.map((r) => r.id)).toEqual([2, 3, 1]);
  });

  it('computeHifzStats: count, avg rating 1dp clamped, coverage, month, last date', () => {
    const stats = computeHifzStats(
      [
        { id: 1, studentId: 1, reportDate: '2026-12-01', rating: 5, sabaq: 'A', sabqi: 'x', manzil: '' },
        { id: 2, studentId: 1, reportDate: '2026-12-10', rating: 9, sabaq: 'B', sabqi: '', manzil: 'y' },
        { id: 3, studentId: 1, reportDate: '2026-11-20', rating: 3, sabaq: 'C', sabqi: 'x', manzil: 'y' },
      ],
      today
    );
    expect(stats.count).toBe(3);
    expect(stats.avgRating).toBe(4.3); // (5 + clamped 5 + 3) / 3 = 4.33 → 4.3
    expect(stats.sabqiCoveragePct).toBe(67);
    expect(stats.manzilCoveragePct).toBe(67);
    expect(stats.entriesThisMonth).toBe(2);
    expect(stats.lastEntryDate).toBe('2026-12-10');
    expect(computeHifzStats([], today).count).toBe(0);
  });
});
