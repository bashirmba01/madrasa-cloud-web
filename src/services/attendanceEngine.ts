/**
 * Pure attendance math — single source of truth for every surface
 * (Dashboard Radar, Attendance sheet, AI answers, reports).
 * Counts come from saved records only; duplicates resolve latest-wins.
 *
 * Round 15 (D2): every widget must derive from computeAttendanceSummary()
 * over the SAME record list the register reads, keyed by ONE canonical
 * local date (getLocalTodayIso(), Asia/Karachi). Before this, Dashboard
 * trend/radar read dataService storage with browser-local day keys while
 * the register saved/read Karachi day keys, so widgets could say
 * "No attendance marked" while the register showed marks.
 */

export interface AttendanceLike {
  studentId: number;
  status: string;
}

export interface DailyAttendanceSummary {
  marked: number;
  present: number;
  absent: number;
  late: number;
  leave: number;
  /** Present / Marked as a whole percent; 0 when nothing is marked. */
  rateMarked: number;
}

export function summarizeAttendance(records: AttendanceLike[]): DailyAttendanceSummary {
  const byStudent = new Map<number, AttendanceLike>();
  for (const r of records) {
    if (!r) continue;
    // Tolerate string studentIds arriving from cloud sync ("12" vs 12)
    // so the same student can never be counted twice under two keys.
    const id = Number(r.studentId);
    if (Number.isFinite(id) && id > 0) byStudent.set(id, r);
  }
  const deduped = Array.from(byStudent.values());
  // Canonicalize status casing ('present' from cloud/legacy rows must
  // land in the Present bucket, not just inflate `marked`).
  const canonical = (s: string) => {
    const v = String(s || '').trim().toLowerCase();
    if (v === 'present') return 'Present';
    if (v === 'absent') return 'Absent';
    if (v === 'late') return 'Late';
    if (v === 'leave') return 'Leave';
    return '';
  };
  const count = (status: string) => deduped.filter((r) => canonical(r.status) === status).length;
  const present = count('Present');
  const absent = count('Absent');
  const late = count('Late');
  const leave = count('Leave');
  const marked = deduped.length;
  return {
    marked,
    present,
    absent,
    late,
    leave,
    // D22: the rate denominator is MARKED students, never total enrolled —
    // unmarked students must not drag the rate down.
    rateMarked: marked > 0 ? Math.round((present / marked) * 100) : 0,
  };
}

/**
 * Canonical YYYY-MM-DD key for any stored attendance date. Accepts plain
 * 'YYYY-MM-DD', ISO datetimes ('2026-12-19T05:00:00.000Z' from cloud
 * sync) and 'YYYY/MM/DD'. Returns '' for anything unparseable so bad
 * rows are ignored instead of silently landing on the wrong day.
 */
export function attendanceDateKey(value?: string | null): string {
  if (!value) return '';
  const m = String(value).trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (!m) return '';
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return '';
  return `${m[1]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Saturday/Sunday test on a YYYY-MM-DD key (UTC math — timezone-safe). */
export function isWeekendDateKey(key: string): boolean {
  const k = attendanceDateKey(key);
  if (!k) return false;
  const dow = new Date(`${k}T12:00:00Z`).getUTCDay();
  return dow === 0 || dow === 6;
}

function shiftDateKey(key: string, deltaDays: number): string {
  const safe = attendanceDateKey(key) || fallbackTodayKey();
  const d = new Date(`${safe}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

/** Local YYYY-MM-DD for "now" — used only when a caller passes an invalid today. */
function fallbackTodayKey(): string {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

export interface DatedAttendanceLike extends AttendanceLike {
  date?: string | null;
}

export interface AttendanceDaySummary extends DailyAttendanceSummary {
  date: string;
  isWeekend: boolean;
}

export interface AttendanceSummary {
  /** Per-day summaries, oldest → newest; the last entry is `today`. */
  days: AttendanceDaySummary[];
  today: AttendanceDaySummary;
  /** Trend points for charts: rate per day, null when unmarked. */
  trend: { date: string; value: number | null; marked: number }[];
  /** Today's rate (present / marked). */
  rate: number;
  hasAnyMarked: boolean;
  isTodayWeekend: boolean;
}

/**
 * THE attendance aggregation for Dashboard + register summaries.
 * `today` must be the canonical local date key (getLocalTodayIso()) —
 * the same key AttendanceView saves records under — so every widget
 * agrees with the register by construction.
 */
export function computeAttendanceSummary(
  records: DatedAttendanceLike[],
  opts: { today: string; days?: number }
): AttendanceSummary {
  // Invalid/empty today (e.g. a cleared date input) must never reach
  // shiftDateKey — fall back to the real local today instead of throwing.
  const todayKey = attendanceDateKey(opts.today) || fallbackTodayKey();
  const dayCount = Math.max(1, Math.floor(opts.days ?? 7));

  const byDate = new Map<string, DatedAttendanceLike[]>();
  for (const r of records || []) {
    const key = attendanceDateKey(r?.date);
    if (!key) continue;
    const list = byDate.get(key);
    if (list) list.push(r);
    else byDate.set(key, [r]);
  }

  const days: AttendanceDaySummary[] = [];
  for (let offset = dayCount - 1; offset >= 0; offset--) {
    const date = shiftDateKey(todayKey, -offset);
    days.push({
      date,
      isWeekend: isWeekendDateKey(date),
      ...summarizeAttendance(byDate.get(date) || []),
    });
  }

  const today = days[days.length - 1];
  return {
    days,
    today,
    trend: days.map((d) => ({
      date: d.date,
      value: d.marked > 0 ? d.rateMarked : null,
      marked: d.marked,
    })),
    rate: today.rateMarked,
    hasAnyMarked: days.some((d) => d.marked > 0),
    isTodayWeekend: today.isWeekend,
  };
}

export interface ClassLike {
  id: number;
  teacherId?: number | null;
}

export interface TeacherLike {
  id: number;
  assignedClassId?: number | null;
  assignedClassIds?: number[] | null;
}

/**
 * Single source of truth for teacher→class assignment: class.teacherId.
 * assignedClassId(s) only fill classes that have no teacherId set, so a
 * class can never be counted under two teachers.
 */
export function classesForTeacher<T extends ClassLike>(teacher: TeacherLike, classes: T[]): T[] {
  const tid = Number(teacher.id);
  const assigned = new Set<number>([
    ...(teacher.assignedClassId != null ? [Number(teacher.assignedClassId)] : []),
    ...(Array.isArray(teacher.assignedClassIds) ? teacher.assignedClassIds.map(Number) : []),
  ]);
  return classes.filter((c) => {
    const ct = c.teacherId != null ? Number(c.teacherId) : null;
    return ct === tid || (!ct && assigned.has(Number(c.id)));
  });
}

/**
 * Round 15 (D5): the live incharge of a class, derived from
 * class.teacherId (assignedClassId(s) only as the no-teacherId
 * fallback). Returns null when unassigned or the teacher no longer
 * exists — callers must show "Not Assigned", never the stale
 * denormalized class.teacherName seed text.
 */
export function teacherForClass<T extends TeacherLike>(cls: ClassLike, teachers: T[]): T | null {
  const cid = Number(cls.id);
  if (cls.teacherId != null && Number(cls.teacherId) > 0) {
    return teachers.find((t) => Number(t.id) === Number(cls.teacherId)) ?? null;
  }
  return (
    teachers.find(
      (t) =>
        (t.assignedClassId != null && Number(t.assignedClassId) === cid) ||
        (Array.isArray(t.assignedClassIds) && t.assignedClassIds.map(Number).includes(cid))
    ) ?? null
  );
}

/** Student ID QR payload: `ID:<admissionNo>|NAME:<name>|SCH:<school>`. */
export function buildStudentQrPayload(admissionNo: string, fullName: string, schoolName: string): string {
  return `ID:${admissionNo}|NAME:${fullName}|SCH:${schoolName || 'MBA'}`;
}

/**
 * Parse a scanned/typed code into an admission number. Accepts the ID
 * card payload (`ID:STD-0001|...`), a bare admission number, or a
 * FACULTY payload (rejected for student attendance).
 */
export function parseStudentQrPayload(raw: string): { admissionNo: string } | { error: string } {
  const text = String(raw || '').trim();
  if (!text) return { error: 'Empty code.' };
  if (/^FACULTY:/i.test(text)) return { error: 'This is a faculty card, not a student card.' };
  const idMatch = text.match(/(?:^|\|)ID:([^|]+)/i);
  if (idMatch) {
    const adm = idMatch[1].trim();
    return adm ? { admissionNo: adm } : { error: 'Card has no student ID.' };
  }
  if (/^[A-Za-z]{2,}[- ]?\d+$/.test(text)) return { admissionNo: text.replace(/\s+/g, '-') };
  return { error: 'Unrecognized code. Scan a student ID card or type the admission number.' };
}

export type QrScanOutcome =
  | { kind: 'marked'; studentId: number; admissionNo: string }
  | { kind: 'already-marked'; studentId: number; admissionNo: string; status: string }
  | { kind: 'not-found'; admissionNo: string }
  | { kind: 'invalid'; error: string };

/**
 * Pure QR-scan decision: resolve the code to a student and decide the
 * mark for `dateKey`. Duplicate scan on the same day reports
 * already-marked instead of overwriting (a register correction stays
 * a deliberate manual action).
 */
export function evaluateQrScan(input: {
  rawCode: string;
  students: { id: number; admissionNo: string; status?: string }[];
  existingRecords: { studentId: number; date: string; status: string }[];
  dateKey: string;
}): QrScanOutcome {
  const parsed = parseStudentQrPayload(input.rawCode);
  if ('error' in parsed) return { kind: 'invalid', error: parsed.error };
  const adm = parsed.admissionNo.trim().toLowerCase();
  const student = input.students.find((s) => String(s.admissionNo || '').trim().toLowerCase() === adm);
  if (!student) return { kind: 'not-found', admissionNo: parsed.admissionNo };
  const existing = input.existingRecords.find(
    (r) => Number(r.studentId) === Number(student.id) && attendanceDateKey(r.date) === input.dateKey
  );
  if (existing) {
    return { kind: 'already-marked', studentId: student.id, admissionNo: student.admissionNo, status: existing.status };
  }
  return { kind: 'marked', studentId: student.id, admissionNo: student.admissionNo };
}
