/**
 * Pure Hifz-diary rules — entry validation, rating clamping,
 * history ordering and summary statistics.
 *
 * Sweep B: whitespace-only sabaq passed as a lesson, future or
 * invalid report dates were stored, saving twice on one day created
 * duplicate diary rows, history rendered in storage order, and
 * ratings outside 0–5 broke the star display. Entries now upsert
 * by student + date and every figure derives from this engine.
 */

export interface HifzEntryLike {
  id?: number;
  studentId: number;
  reportDate: string;
  rating?: number;
  sabaq?: string;
  sabqi?: string;
  manzil?: string;
}

/**
 * Strict YYYY-MM-DD calendar-date check (2026-02-30 is invalid).
 * Returns the normalized key or '' when unparseable.
 */
export function hifzDateKey(value?: string | null): string {
  const m = String(value ?? '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return '';
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return '';
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return '';
  return `${m[1]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export interface HifzValidation {
  ok: boolean;
  errors: string[];
}

/**
 * Diary-entry validation: trimmed sabaq is required; the report
 * date is required, must be a real date, and may not be in the
 * future relative to `todayIso`.
 */
export function validateHifzEntry(
  entry: { sabaq?: string; reportDate?: string },
  todayIso: string
): HifzValidation {
  const errors: string[] = [];
  if (!String(entry?.sabaq ?? '').trim()) {
    errors.push('Sabaq (today’s lesson) is required.');
  }
  const dateKey = hifzDateKey(entry?.reportDate);
  if (!String(entry?.reportDate ?? '').trim()) {
    errors.push('Report date is required.');
  } else if (!dateKey) {
    errors.push('Report date is not a valid date.');
  } else {
    const todayKey = hifzDateKey(todayIso);
    if (todayKey && dateKey > todayKey) {
      errors.push('Report date cannot be in the future.');
    }
  }
  return { ok: errors.length === 0, errors };
}

/** Rating clamped into 0..5 (non-finite → 0). */
export function clampRating(rating?: number): number {
  const r = Number(rating);
  if (!Number.isFinite(r)) return 0;
  return Math.min(5, Math.max(0, r));
}

/** Whole stars to render for a rating: rounded, clamped 0..5. */
export function starCount(rating?: number): number {
  return Math.round(clampRating(rating));
}

/** Same student + same report date = the same diary entry (upsert key). */
export function isSameHifzEntry(a: HifzEntryLike, b: HifzEntryLike): boolean {
  if (!a || !b) return false;
  const aKey = hifzDateKey(a.reportDate);
  const bKey = hifzDateKey(b.reportDate);
  return a.studentId === b.studentId && aKey !== '' && aKey === bKey;
}

/** History order: newest report date first (invalid dates last). */
export function sortHifzHistory<T extends HifzEntryLike>(records: T[]): T[] {
  return [...(records || [])].sort((a, b) => {
    const aKey = hifzDateKey(a?.reportDate);
    const bKey = hifzDateKey(b?.reportDate);
    if (aKey !== bKey) return bKey.localeCompare(aKey);
    return (Number(b?.id) || 0) - (Number(a?.id) || 0);
  });
}

export interface HifzStats {
  count: number;
  /** Mean rating (clamped per entry), 1 decimal; 0 with no entries. */
  avgRating: number;
  /** % of entries with a non-empty sabqi. */
  sabqiCoveragePct: number;
  /** % of entries with a non-empty manzil. */
  manzilCoveragePct: number;
  entriesThisMonth: number;
  /** Newest valid report date (YYYY-MM-DD), or '' when none. */
  lastEntryDate: string;
}

export function computeHifzStats(records: HifzEntryLike[], todayIso: string): HifzStats {
  const list = (records || []).filter(Boolean);
  const count = list.length;
  if (count === 0) {
    return { count: 0, avgRating: 0, sabqiCoveragePct: 0, manzilCoveragePct: 0, entriesThisMonth: 0, lastEntryDate: '' };
  }
  const ratingSum = list.reduce((sum, r) => sum + clampRating(r.rating), 0);
  const avgRating = Math.round((ratingSum / count) * 10) / 10;
  const coverage = (pick: (r: HifzEntryLike) => string | undefined) =>
    Math.round((list.filter((r) => String(pick(r) ?? '').trim().length > 0).length / count) * 100);
  const todayKey = hifzDateKey(todayIso);
  const monthPrefix = todayKey ? todayKey.slice(0, 7) : '';
  const entriesThisMonth = monthPrefix
    ? list.filter((r) => hifzDateKey(r.reportDate).startsWith(monthPrefix)).length
    : 0;
  const lastEntryDate = sortHifzHistory(list).map((r) => hifzDateKey(r.reportDate)).find(Boolean) || '';
  return {
    count,
    avgRating,
    sabqiCoveragePct: coverage((r) => r.sabqi),
    manzilCoveragePct: coverage((r) => r.manzil),
    entriesThisMonth,
    lastEntryDate,
  };
}
