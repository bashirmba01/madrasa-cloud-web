/** Pure backup-file validation (restore feedback + tests). */
export function validateBackupData(
  backupData: any,
  knownKeys: Iterable<string>
): { ok: boolean; error?: string; counts: Record<string, number> } {
  const counts: Record<string, number> = {};
  if (!backupData || typeof backupData !== 'object' || Array.isArray(backupData)) {
    return { ok: false, error: 'Backup file is not a valid school backup (expected a JSON object).', counts };
  }
  let recognized = 0;
  for (const key of knownKeys) {
    const v = backupData[key];
    if (v === undefined) continue;
    recognized++;
    if (Array.isArray(v)) counts[key] = v.length;
    else if (v && typeof v === 'object') counts[key] = 1;
  }
  if (recognized === 0) {
    return { ok: false, error: 'No recognizable school data found in this file.', counts };
  }
  if (backupData.students !== undefined && !Array.isArray(backupData.students)) {
    return { ok: false, error: 'Backup file is corrupted (students section is not a list).', counts };
  }
  return { ok: true, counts };
}

export function backupSummaryText(counts: Record<string, number>): string {
  return `Backup restored: ${counts.students || 0} students, ${counts.teachers || 0} teachers, ${counts.fees || 0} fee records, ${counts.attendance || 0} attendance records, ${counts.transactions || 0} ledger entries.`;
}

/**
 * Restore feedback must survive the post-restore reload: the banner
 * state lived only in the Settings component, so the reload (or a
 * remount when the restored users table refreshed the session)
 * wiped it before anyone saw the counts. The feedback is parked in
 * sessionStorage and re-shown once after reload.
 */
export const RESTORE_FEEDBACK_KEY = 'mba_restore_feedback';
export const RESTORE_RELOAD_DELAY_MS = 4000;
export const RESTORE_FEEDBACK_MAX_AGE_MS = 5 * 60 * 1000;

export interface RestoreFeedback {
  ok: boolean;
  message: string;
}

export function serializeRestoreFeedback(fb: RestoreFeedback, now: number): string {
  return JSON.stringify({ ok: fb.ok, message: fb.message, ts: now });
}

export function parseRestoreFeedback(raw: string | null | undefined, now: number): RestoreFeedback | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.message !== 'string' || !parsed.message) return null;
    const ts = Number(parsed.ts || 0);
    if (!Number.isFinite(ts) || now - ts > RESTORE_FEEDBACK_MAX_AGE_MS) return null;
    return { ok: parsed.ok !== false, message: parsed.message };
  } catch {
    return null;
  }
}
