/**
 * Pure teacher-record rules — employee numbering, username
 * uniqueness, input validation and syllabus progress.
 *
 * Sweep B: employee numbers were `teachers.length + 1`, so deleting
 * a teacher made the next number collide with an existing one;
 * duplicate usernames silently produced teachers with no working
 * login; a salary of 0 could not be saved; and syllabus percentages
 * could exceed 100. Teacher→class scope itself lives in
 * attendanceEngine.classesForTeacher (single source of truth).
 */

export interface TeacherNumberLike {
  employeeNo?: string;
}

/** Numeric suffix of an employee number ("TCH-007" → 7), or null. */
export function employeeNoSuffix(employeeNo?: string): number | null {
  const m = String(employeeNo ?? '').trim().match(/(\d+)$/);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return Number.isFinite(n) ? n : null;
}

/**
 * Next employee number: highest existing numeric suffix + 1, skipping
 * any number already taken. Deleting a teacher can never cause a
 * collision (unlike length + 1).
 */
export function nextEmployeeNo(teachers: TeacherNumberLike[], prefix = 'TCH'): string {
  const taken = new Set(
    (teachers || []).map((t) => String(t?.employeeNo ?? '').trim().toLowerCase()).filter(Boolean)
  );
  let max = 0;
  for (const t of teachers || []) {
    const suffix = employeeNoSuffix(t?.employeeNo);
    if (suffix !== null && suffix > max) max = suffix;
  }
  let next = max + 1;
  let candidate = `${prefix}-${String(next).padStart(3, '0')}`;
  while (taken.has(candidate.toLowerCase())) {
    next += 1;
    candidate = `${prefix}-${String(next).padStart(3, '0')}`;
  }
  return candidate;
}

export function normalizeUsername(username?: string): string {
  return String(username ?? '').trim().toLowerCase();
}

export interface UsernameTeacherLike {
  id: number;
  username?: string;
}

export interface UsernameUserLike {
  username?: string;
  teacherId?: number;
}

/**
 * True when another teacher or login account already owns this
 * username (case-insensitive). The teacher being edited
 * (`excludeTeacherId`) never counts against themselves.
 */
export function isUsernameTaken(
  username: string,
  teachers: UsernameTeacherLike[],
  users: UsernameUserLike[] = [],
  excludeTeacherId?: number
): boolean {
  const wanted = normalizeUsername(username);
  if (!wanted) return false;
  const teacherClash = (teachers || []).some(
    (t) => t && t.id !== excludeTeacherId && normalizeUsername(t.username) === wanted
  );
  if (teacherClash) return true;
  return (users || []).some(
    (u) =>
      u &&
      // Only the excluded teacher's own login is exempt; accounts
      // with no teacherId (admins) always count as taken.
      !(excludeTeacherId !== undefined && u.teacherId === excludeTeacherId) &&
      normalizeUsername(u.username) === wanted
  );
}

export interface TeacherInputLike {
  fullName?: string;
  fullNameUrdu?: string;
  username?: string;
  monthlySalary?: number;
}

export interface TeacherValidation {
  ok: boolean;
  errors: string[];
}

/**
 * Teacher create/edit validation: a trimmed non-empty name (English
 * or Urdu), a trimmed non-empty unique username, and a finite
 * salary ≥ 0 (0 is a valid salary).
 */
export function validateTeacherInput(
  input: TeacherInputLike,
  teachers: UsernameTeacherLike[],
  users: UsernameUserLike[] = [],
  excludeTeacherId?: number
): TeacherValidation {
  const errors: string[] = [];
  const name = String(input?.fullName ?? '').trim() || String(input?.fullNameUrdu ?? '').trim();
  if (!name) errors.push('Teacher name is required.');
  const username = normalizeUsername(input?.username);
  if (!username) {
    errors.push('Username is required.');
  } else if (isUsernameTaken(username, teachers, users, excludeTeacherId)) {
    errors.push(`Username "${username}" is already in use. Please choose another.`);
  }
  const salary = Number(input?.monthlySalary);
  if (!Number.isFinite(salary) || salary < 0) {
    errors.push('Monthly salary must be a number of 0 or more.');
  }
  return { ok: errors.length === 0, errors };
}

export interface SyllabusTopicLike {
  totalLectures?: number;
  completedLectures?: number;
  status?: string;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

/** One topic's completion %, clamped to 0..100. */
export function topicSyllabusPct(topic: SyllabusTopicLike): number {
  const total = Number(topic?.totalLectures);
  const completed = Number(topic?.completedLectures);
  if (!Number.isFinite(total) || total <= 0) {
    return topic?.status === 'Completed' ? 100 : 0;
  }
  const done = Number.isFinite(completed) ? Math.min(Math.max(completed, 0), total) : 0;
  return clampPct((done / total) * 100);
}

/**
 * Overall syllabus coverage % across topics: completed lectures
 * (clamped per topic) over total lectures, clamped to 0..100.
 */
export function syllabusPct(topics: SyllabusTopicLike[]): number {
  let total = 0;
  let completed = 0;
  for (const topic of topics || []) {
    const t = Number(topic?.totalLectures);
    if (!Number.isFinite(t) || t <= 0) continue;
    const c = Number(topic?.completedLectures);
    total += t;
    completed += Number.isFinite(c) ? Math.min(Math.max(c, 0), t) : 0;
  }
  if (total <= 0) return 0;
  return clampPct((completed / total) * 100);
}

/** Status badge classes — Resigned is never green. */
export function teacherStatusBadgeClass(status?: string): string {
  switch (status) {
    case 'Resigned':
      return 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300';
    case 'OnLeave':
      return 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300';
    default:
      return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300';
  }
}

/** Null-safe avatar initial. */
export function teacherInitial(fullName?: string | null): string {
  const name = String(fullName ?? '').trim();
  return name ? name.charAt(0) : '?';
}

/** Null-safe display name. */
export function teacherDisplayName(
  teacher?: { fullName?: string; fullNameUrdu?: string } | null,
  isEn?: boolean
): string {
  if (!teacher) return '';
  const en = String(teacher.fullName ?? '').trim();
  const ur = String(teacher.fullNameUrdu ?? '').trim();
  return isEn ? en || ur : ur || en;
}
