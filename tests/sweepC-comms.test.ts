import { describe, it, expect } from 'vitest';
import {
  normalizePkPhone,
  resolveBroadcastRecipients,
  validateNotice,
  validateDiaryEntry,
  validateSmsForm,
} from '../src/components/communications/commsLogic';

describe('normalizePkPhone', () => {
  it('normalizes local and international forms to 92XXXXXXXXXX', () => {
    expect(normalizePkPhone('0300-1234567')).toBe('923001234567');
    expect(normalizePkPhone('+92 300 1234567')).toBe('923001234567');
    expect(normalizePkPhone('923001234567')).toBe('923001234567');
  });
  it('rejects garbage and landlines', () => {
    expect(normalizePkPhone('abc')).toBeNull();
    expect(normalizePkPhone('')).toBeNull();
    expect(normalizePkPhone('081-2839201')).toBeNull(); // landline, not mobile
    expect(normalizePkPhone('0300-123')).toBeNull();
  });
});

describe('resolveBroadcastRecipients', () => {
  it('one message per unique guardian phone; invalid phones skipped with reason', () => {
    const { recipients, skipped } = resolveBroadcastRecipients([
      { id: 1, fullName: 'Ali', guardianPhone: '0300-1234567' },
      { id: 2, fullName: 'Sara', guardianPhone: '+92 300 1234567' }, // sibling, same phone
      { id: 3, fullName: 'Omar', guardianPhone: '0321-7654321' },
      { id: 4, fullName: 'NoPhone', guardianPhone: '' },
      { id: 5, fullName: 'Gone', guardianPhone: '0333-1111111', status: 'Graduated' },
    ]);
    expect(recipients).toHaveLength(2);
    expect(recipients.map((r) => r.guardianPhone)).toEqual(['923001234567', '923217654321']);
    expect(skipped).toHaveLength(1);
    expect(skipped[0].studentId).toBe(4);
  });
});

describe('validateNotice', () => {
  it('rejects blank and whitespace-only notices', () => {
    expect(validateNotice({ titleEn: '  ', content: 'x' }).length).toBeGreaterThan(0);
    expect(validateNotice({ titleEn: 'Holiday', content: '   ' }).length).toBeGreaterThan(0);
  });
  it('accepts Urdu-only title/content', () => {
    expect(validateNotice({ titleUrdu: 'چھٹی', contentUrdu: 'کل چھٹی ہے', targetAudience: 'parents' })).toEqual([]);
  });
  it('rejects unknown audiences', () => {
    expect(validateNotice({ titleEn: 'T', content: 'C', targetAudience: 'aliens' }).length).toBeGreaterThan(0);
  });
});

describe('validateDiaryEntry', () => {
  const ctx = { classExists: (id: number) => id === 5, teacherExists: (id: number) => id === 1 };
  const base = { classId: 5, subject: 'Math', topic: 'Fractions', homeworkTask: 'Ex 3.2', dateAssigned: '2026-12-19', submissionDate: '2026-12-20', teacherId: 1 };
  it('accepts a complete entry', () => {
    expect(validateDiaryEntry(base, ctx)).toEqual([]);
  });
  it('rejects submission before assignment and unknown class', () => {
    expect(validateDiaryEntry({ ...base, submissionDate: '2026-12-18' }, ctx).length).toBeGreaterThan(0);
    expect(validateDiaryEntry({ ...base, classId: 99 }, ctx).length).toBeGreaterThan(0);
  });
});

describe('validateSmsForm', () => {
  it('requires a valid phone for single sends but not for All broadcasts', () => {
    expect(validateSmsForm({ recipientType: 'Parent', phone: 'abc', message: 'hi' }).length).toBeGreaterThan(0);
    expect(validateSmsForm({ recipientType: 'All', message: 'hi' })).toEqual([]);
    expect(validateSmsForm({ recipientType: 'All', message: ' ' }).length).toBeGreaterThan(0);
  });
});
