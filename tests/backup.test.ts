import { describe, it, expect } from 'vitest';
import { validateBackupData, backupSummaryText } from '../src/services/backup';

const KEYS = ['settings', 'students', 'teachers', 'fees', 'attendance', 'transactions'];

describe('backup restore validation + feedback', () => {
  it('accepts a real backup shape and counts restored records', () => {
    const backup = { settings: { schoolNameEn: 'MBA' }, students: [{ id: 1 }, { id: 2 }], teachers: [{ id: 1 }], fees: [{ id: 9 }], attendance: [], transactions: [{ id: 1 }] };
    const v = validateBackupData(backup, KEYS);
    expect(v.ok).toBe(true);
    expect(v.counts).toEqual({ settings: 1, students: 2, teachers: 1, fees: 1, attendance: 0, transactions: 1 });
    expect(backupSummaryText(v.counts)).toContain('2 students');
  });

  it('rejects invalid files with a clear error', () => {
    expect(validateBackupData(null, KEYS).ok).toBe(false);
    expect(validateBackupData('text', KEYS).ok).toBe(false);
    expect(validateBackupData([1, 2], KEYS).ok).toBe(false);
    expect(validateBackupData({ unrelated: true }, KEYS).error).toContain('No recognizable');
    expect(validateBackupData({ students: 'broken' }, KEYS).error).toContain('corrupted');
  });
});
