import { describe, it, expect } from 'vitest';
import {
  isReadOrQuestionIntent,
  isAffirmative,
  isNegative,
  gateMutation,
  matchStudentExact,
  parseFeeAmount,
  parseStoreProduct,
  averageRating,
  canNavigateTo,
  pendingFeeTotal,
} from '../src/components/ai/aiLogic';
import {
  AUTH_MAX_ATTEMPTS,
  recordFailure,
  isLocked,
  lockMinutesRemaining,
  validateNewPassword,
} from '../src/utils/authLockout';
import {
  parseCsv,
  parseStudentImportRows,
  parseTeacherImportRows,
  generateOneTimePassword,
  nextTicketNo,
  redactSecrets,
  buildRestorableBackup,
} from '../src/components/enterprise/enterpriseLogic';

describe('AI mutation safety', () => {
  it('questions never mutate', () => {
    expect(isReadOrQuestionIntent('is Ahmed fee 5000?')).toBe(true);
    expect(isReadOrQuestionIntent('Ahmed ki fee kitni hai')).toBe(true);
    expect(isReadOrQuestionIntent('Ahmed Tariq ki fee 3000 kardo')).toBe(false);
    expect(gateMutation('admin', 'is Ahmed fee 5000?').allowed).toBe(false);
  });
  it('non-admin roles cannot mutate records', () => {
    expect(gateMutation('student', 'Ahmed Tariq ki fee 3000 kardo').allowed).toBe(false);
    expect(gateMutation('teacher', 'Ahmed Tariq ki fee 3000 kardo').allowed).toBe(false);
    expect(gateMutation('admin', 'Ahmed Tariq ki fee 3000 kardo').allowed).toBe(true);
  });
  it('confirmation replies are recognized', () => {
    expect(isAffirmative('haan')).toBe(true);
    expect(isAffirmative('Confirm')).toBe(true);
    expect(isNegative('nahi')).toBe(true);
    expect(isAffirmative('Ahmed ki fee batao')).toBe(false);
  });
  it('student matching needs the full name or admission number', () => {
    const students = [
      { id: 1, fullName: 'Ahmed Tariq', admissionNo: 'STD-0001' },
      { id: 2, fullName: 'Ahmed Raza', admissionNo: 'STD-0002' },
    ];
    expect(matchStudentExact('Ahmed ki fee 3000 kardo', students).status).toBe('none');
    expect(matchStudentExact('Ahmed Raza ki fee 3000 kardo', students).student?.id).toBe(2);
    expect(matchStudentExact('STD-0001 fee 3000', students).student?.id).toBe(1);
  });
  it('fee amount must be explicit', () => {
    expect(parseFeeAmount('Ahmed Tariq ki fee 3000 kardo').amount).toBe(3000);
    expect(parseFeeAmount('Ahmed Tariq ki fee change karo').amount).toBeNull();
  });
  it('store product needs explicit price AND stock (no invented 100/30)', () => {
    expect(parseStoreProduct('add notebook price 250 stock 40')).toEqual({ name: 'notebook', price: 250, stock: 40 });
    expect(parseStoreProduct('add notebook').price).toBeNull();
    expect(parseStoreProduct('add notebook price 250').stock).toBeNull();
  });
  it('navigation is role-scoped', () => {
    expect(canNavigateTo('student', 'fees')).toBe(false);
    expect(canNavigateTo('student', 'student_portal')).toBe(true);
    expect(canNavigateTo('admin', 'fees')).toBe(true);
  });
});

describe('AI stats honesty', () => {
  it('tajweed average ignores unrated records (old ||5 bug)', () => {
    expect(averageRating([{ rating: 4 }, {}, { rating: 2 }])).toBe(3);
    expect(averageRating([{}, {}])).toBeNull();
  });
  it('pending total uses remaining WITH fine', () => {
    const r = pendingFeeTotal([
      { remainingWithFine: 3350, remainingBalance: 3250 },
      { remainingWithFine: 0 },
      { remainingWithFine: 1000 },
    ]);
    expect(r).toEqual({ total: 4350, defaulters: 2 });
  });
});

describe('auth lockout', () => {
  it('locks on the 5th failure for 15 minutes', () => {
    const now = 1_700_000_000_000;
    let s = recordFailure(null, now);
    for (let i = 1; i < AUTH_MAX_ATTEMPTS; i++) s = recordFailure(s, now);
    expect(s.fails).toBe(AUTH_MAX_ATTEMPTS);
    expect(isLocked(s, now)).toBe(true);
    expect(lockMinutesRemaining(s, now)).toBe(15);
    expect(isLocked(s, now + 16 * 60 * 1000)).toBe(false);
  });
  it('rejects space-padded and short passwords', () => {
    expect(validateNewPassword(' abc123', 6)).toMatch(/space/);
    expect(validateNewPassword('abc12', 6)).toMatch(/at least 6/);
    expect(validateNewPassword('abc123', 6)).toBeNull();
  });
});

describe('CSV import parsing', () => {
  it('quoted commas and escaped quotes survive', () => {
    const rows = parseCsv('FullName,FatherName\n"Ahmed, Jr.","Tariq ""Senior"""\n');
    expect(rows[1]).toEqual(['Ahmed, Jr.', 'Tariq "Senior"']);
  });
  it('headers match case-insensitively; unknown class is a row error', () => {
    const rows = parseCsv('fullname,FATHER NAME,class,fee\nAli Ahmed,Tariq,Grade 5,3000\nSara Khan,Imran,Grade 99,3000\n');
    const parsed = parseStudentImportRows(rows, { classNames: ['Grade 5'], existingAdmissionNos: [], existingKeys: new Set() });
    expect(parsed[0].errors).toEqual([]);
    expect(parsed[0].monthlyFee).toBe(3000);
    expect(parsed[1].errors.join(' ')).toMatch(/not found/);
  });
  it('duplicate students and usernames are flagged, not silently imported', () => {
    const rows = parseCsv('FullName,FatherName,Class\nAli Ahmed,Tariq,Grade 5\n');
    const parsed = parseStudentImportRows(rows, {
      classNames: ['Grade 5'],
      existingAdmissionNos: [],
      existingKeys: new Set(['ali ahmed|tariq|grade 5']),
    });
    expect(parsed[0].errors.join(' ')).toMatch(/Duplicate/);

    const tRows = parseCsv('FullName,Username,Salary\nTeacher One,t1,50000\nTeacher Two,t1,50000\n');
    const tParsed = parseTeacherImportRows(tRows, { existingUsernames: [], existingEmployeeNos: [] });
    expect(tParsed[0].errors).toEqual([]);
    expect(tParsed[1].errors.join(' ')).toMatch(/already exists/);
  });
  it('one-time passwords are random per teacher, never "password123"', () => {
    const seq = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.05];
    let i = 0;
    const p = generateOneTimePassword(() => seq[i++ % seq.length]);
    expect(p).toHaveLength(10);
    expect(p).not.toBe('password123');
  });
});

describe('enterprise helpers', () => {
  it('ticket numbers are sequential per day', () => {
    expect(nextTicketNo(['TKT-20261219-001', 'TKT-20261219-002'], '2026-12-19')).toBe('TKT-20261219-003');
    expect(nextTicketNo([], '2026-12-19')).toBe('TKT-20261219-001');
  });
  it('redaction covers token/apiKey/backupCode keys, not just password', () => {
    const out = redactSecrets({ apiKey: 'sk-1', nested: { twoFactorBackupCode: '1234', name: 'x' } }) as any;
    expect(out.apiKey).toBe('***REDACTED***');
    expect(out.nested.twoFactorBackupCode).toBe('***REDACTED***');
    expect(out.nested.name).toBe('x');
  });
  it('backup builder maps prefixed storage keys to restorable IDB keys', () => {
    const { backup, includedKeys } = buildRestorableBackup(
      [
        { key: 'madrasa_students', value: JSON.stringify([{ id: 1, portalPin: '9999' }]) },
        { key: 'madrasa_tenant1_fees', value: JSON.stringify([{ id: 2 }]) },
        { key: 'unrelated', value: '{}' },
      ],
      ['students', 'fees', 'teachers']
    );
    expect(includedKeys.sort()).toEqual(['fees', 'students']);
    expect((backup.students as any)[0].portalPin).toBe('***REDACTED***');
  });
});
