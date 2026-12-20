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
 * sessionStorage and re-shown after reload.
 *
 * Lifecycle (the read-then-delete trap): restoring dispatches a data
 * refresh that can remount Settings BEFORE the reload fires. A mount
 * effect that reads the park and deletes it immediately consumes the
 * feedback pre-reload, and the reload then wipes the component state
 * — banner gone. So the park is bound to the page load that created
 * it: a mount in the SAME load shows the banner but keeps the park;
 * the first mount in a LATER load (post-reload) shows it and marks
 * it shown; a mount in a load after that clears it. Dismiss clears
 * it at any point.
 */
export const RESTORE_FEEDBACK_KEY = 'mba_restore_feedback';
export const RESTORE_RELOAD_DELAY_MS = 4000;
export const RESTORE_FEEDBACK_MAX_AGE_MS = 5 * 60 * 1000;

/** One id per page load: module state resets on reload but survives
 * remounts within the same load, which is exactly the distinction
 * the lifecycle needs. */
export const RESTORE_PAGE_LOAD_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export interface RestoreFeedback {
  ok: boolean;
  message: string;
}

export interface RestoreFeedbackRecord extends RestoreFeedback {
  ts: number;
  /** Page load that parked the feedback (pre-reload). */
  loadId?: string;
  /** When the banner was first displayed after the reload. */
  shownAt?: number;
  /** Page load in which it was shown post-reload. */
  shownLoadId?: string;
}

export function serializeRestoreFeedback(fb: RestoreFeedback, now: number, loadId: string = RESTORE_PAGE_LOAD_ID): string {
  return JSON.stringify({ ok: fb.ok, message: fb.message, ts: now, loadId });
}

export function parseRestoreFeedbackRecord(raw: string | null | undefined, now: number): RestoreFeedbackRecord | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.message !== 'string' || !parsed.message) return null;
    const ts = Number(parsed.ts || 0);
    if (!Number.isFinite(ts) || now - ts > RESTORE_FEEDBACK_MAX_AGE_MS) return null;
    return {
      ok: parsed.ok !== false,
      message: parsed.message,
      ts,
      loadId: typeof parsed.loadId === 'string' ? parsed.loadId : undefined,
      shownAt: Number.isFinite(Number(parsed.shownAt)) && parsed.shownAt ? Number(parsed.shownAt) : undefined,
      shownLoadId: typeof parsed.shownLoadId === 'string' ? parsed.shownLoadId : undefined,
    };
  } catch {
    return null;
  }
}

export function parseRestoreFeedback(raw: string | null | undefined, now: number): RestoreFeedback | null {
  const record = parseRestoreFeedbackRecord(raw, now);
  return record ? { ok: record.ok, message: record.message } : null;
}

/** Serialize the record again after its first post-reload display. */
export function markRestoreFeedbackShown(record: RestoreFeedbackRecord, now: number, loadId: string): string {
  return JSON.stringify({ ...record, shownAt: now, shownLoadId: loadId });
}

/**
 * Decide what a Settings mount should do with the parked feedback:
 * - 'keep': display it, leave the park untouched (pre-reload remount,
 *   or a remount within the load that already showed it).
 * - 'mark-shown': display it and stamp it shown (first mount after
 *   the reload) — the park survives until dismiss or a later load.
 * - 'clear': do not display; remove the park (stale, or already
 *   shown in an earlier page load).
 */
export function restoreFeedbackLifecycle(
  record: RestoreFeedbackRecord | null,
  currentLoadId: string,
  now: number
): { show: RestoreFeedback | null; action: 'keep' | 'mark-shown' | 'clear' } {
  if (!record || now - record.ts > RESTORE_FEEDBACK_MAX_AGE_MS) return { show: null, action: 'clear' };
  const show: RestoreFeedback = { ok: record.ok, message: record.message };
  if (record.shownAt) {
    return record.shownLoadId === currentLoadId ? { show, action: 'keep' } : { show: null, action: 'clear' };
  }
  if (record.loadId && record.loadId === currentLoadId) return { show, action: 'keep' };
  return { show, action: 'mark-shown' };
}
