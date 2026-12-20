/**
 * Pure timetable math — strict time parsing, slot overlap, clash
 * detection and batch planning.
 *
 * Sweep B: checkTimetableClash only checked teacher and room, so the
 * same class could be double-booked in one slot; the batch scheduler
 * saved every generated period blindly (creating clashes and exact
 * duplicates, and printing "Class - undefined" for section-less
 * classes); and loose time parsing accepted impossible times like
 * 24:00 or 8:60. All three now go through this engine.
 */

export interface PeriodLike {
  id?: string;
  classId: number;
  className?: string;
  subjectName: string;
  teacherId: number;
  teacherName?: string;
  dayOfWeek: string;
  periodNumber: number;
  startTime: string;
  endTime: string;
  roomNo: string;
}

/**
 * Strict "HH:MM" parse → minutes since midnight, or null.
 * Accepts 24-hour times (00:00–23:59) and 12-hour times with AM/PM
 * (1:00–12:59). Rejects 24:00, 8:60, 13:00 PM, 0:30 AM and garbage.
 */
export function parseTimeToMinutes(value?: string | null): number | null {
  const m = String(value ?? '').trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!m) return null;
  let hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  const ap = (m[3] || '').toUpperCase();
  if (mm > 59) return null;
  if (ap) {
    if (hh < 1 || hh > 12) return null;
    if (ap === 'PM' && hh < 12) hh += 12;
    if (ap === 'AM' && hh === 12) hh = 0;
  } else if (hh > 23) {
    return null;
  }
  return hh * 60 + mm;
}

export interface TimeValidation {
  ok: boolean;
  error?: string;
}

/** Both times must parse strictly and end must be after start. */
export function validatePeriodTimes(startTime?: string, endTime?: string): TimeValidation {
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);
  if (start === null) return { ok: false, error: `Invalid start time "${startTime ?? ''}". Use HH:MM (e.g. 08:00 AM).` };
  if (end === null) return { ok: false, error: `Invalid end time "${endTime ?? ''}". Use HH:MM (e.g. 08:45 AM).` };
  if (end <= start) return { ok: false, error: 'End time must be after start time.' };
  return { ok: true };
}

/**
 * Two periods share a slot when they fall on the same day and either
 * carry the same period number or their clock times overlap.
 */
export function slotsOverlap(a: PeriodLike, b: PeriodLike): boolean {
  if (!a || !b || a.dayOfWeek !== b.dayOfWeek) return false;
  if (a.periodNumber === b.periodNumber) return true;
  const aStart = parseTimeToMinutes(a.startTime);
  const aEnd = parseTimeToMinutes(a.endTime);
  const bStart = parseTimeToMinutes(b.startTime);
  const bEnd = parseTimeToMinutes(b.endTime);
  if (aStart === null || aEnd === null || bStart === null || bEnd === null) return false;
  if (aEnd <= aStart || bEnd <= bStart) return false;
  return aStart < bEnd && bStart < aEnd;
}

function normalizeRoom(room?: string): string {
  return String(room ?? '').trim().toLowerCase();
}

export type ClashType = 'teacher' | 'class' | 'room' | 'time';

export interface ClashResult {
  hasClash: boolean;
  clashType?: ClashType;
  reason?: string;
  conflict?: PeriodLike;
}

/**
 * Full clash check for one candidate period against existing ones:
 * invalid times, teacher clash, class clash and room clash (same day
 * + overlapping slot). `excludeId` skips the period being edited.
 */
export function findClash(
  period: PeriodLike,
  existing: PeriodLike[],
  excludeId?: string
): ClashResult {
  const timeCheck = validatePeriodTimes(period?.startTime, period?.endTime);
  if (!timeCheck.ok) {
    return { hasClash: true, clashType: 'time', reason: timeCheck.error };
  }
  const others = (existing || []).filter((p) => p && p.id !== excludeId && p.id !== period.id);

  const teacherConflict = others.find((p) => p.teacherId === period.teacherId && slotsOverlap(p, period));
  if (teacherConflict) {
    return {
      hasClash: true,
      clashType: 'teacher',
      conflict: teacherConflict,
      reason: `Teacher "${period.teacherName || ''}" is already scheduled with "${teacherConflict.className || ''}" (${teacherConflict.startTime}–${teacherConflict.endTime}, Period ${teacherConflict.periodNumber}) on ${period.dayOfWeek}!`,
    };
  }

  const classConflict = others.find((p) => p.classId === period.classId && slotsOverlap(p, period));
  if (classConflict) {
    return {
      hasClash: true,
      clashType: 'class',
      conflict: classConflict,
      reason: `Class "${period.className || classConflict.className || ''}" already has "${classConflict.subjectName}" (${classConflict.startTime}–${classConflict.endTime}, Period ${classConflict.periodNumber}) on ${period.dayOfWeek}!`,
    };
  }

  const roomConflict = others.find(
    (p) => normalizeRoom(p.roomNo) !== '' && normalizeRoom(p.roomNo) === normalizeRoom(period.roomNo) && slotsOverlap(p, period)
  );
  if (roomConflict) {
    return {
      hasClash: true,
      clashType: 'room',
      conflict: roomConflict,
      reason: `Room "${period.roomNo}" is already occupied by "${roomConflict.className || ''}" (${roomConflict.subjectName}, ${roomConflict.startTime}–${roomConflict.endTime}) on ${period.dayOfWeek}!`,
    };
  }

  return { hasClash: false };
}

/** Exact duplicate: same class, teacher, day, slot, times, subject and room. */
export function isExactDuplicate(a: PeriodLike, b: PeriodLike): boolean {
  if (!a || !b) return false;
  return (
    a.classId === b.classId &&
    a.teacherId === b.teacherId &&
    a.dayOfWeek === b.dayOfWeek &&
    a.periodNumber === b.periodNumber &&
    parseTimeToMinutes(a.startTime) === parseTimeToMinutes(b.startTime) &&
    parseTimeToMinutes(a.endTime) === parseTimeToMinutes(b.endTime) &&
    String(a.subjectName ?? '').trim().toLowerCase() === String(b.subjectName ?? '').trim().toLowerCase() &&
    normalizeRoom(a.roomNo) === normalizeRoom(b.roomNo)
  );
}

export interface BatchPlan<T extends PeriodLike> {
  toCreate: T[];
  skipped: { period: T; reason: string }[];
}

/**
 * Plan a batch before saving anything: each candidate is validated
 * against the existing timetable AND the periods already planned in
 * this batch. Exact duplicates and clashes are skipped with a
 * reason instead of being saved blindly.
 */
export function planBatchPeriods<T extends PeriodLike>(candidates: T[], existing: PeriodLike[]): BatchPlan<T> {
  const toCreate: T[] = [];
  const skipped: { period: T; reason: string }[] = [];
  for (const candidate of candidates || []) {
    const pool = [...(existing || []), ...toCreate];
    if (pool.some((p) => isExactDuplicate(p, candidate))) {
      skipped.push({ period: candidate, reason: 'Exact duplicate of an existing period.' });
      continue;
    }
    const clash = findClash(candidate, pool);
    if (clash.hasClash) {
      skipped.push({ period: candidate, reason: clash.reason || 'Schedule clash.' });
      continue;
    }
    toCreate.push(candidate);
  }
  return { toCreate, skipped };
}

/** "Class 5 - A" when a section exists, otherwise just "Class 5". */
export function classDisplayName(cls?: { name?: string; section?: string } | null): string {
  const name = String(cls?.name ?? '').trim();
  const section = String(cls?.section ?? '').trim();
  if (!name) return section;
  return section ? `${name} - ${section}` : name;
}
