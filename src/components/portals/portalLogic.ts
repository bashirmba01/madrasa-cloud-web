import { attendanceDateKey } from '../../services/attendanceEngine';

/**
 * Pure portal logic (Group C sweep).
 *
 * Defects this module exists to prevent:
 * - Student portal fell back to `students[0]` when the logged-in student's
 *   record was not found — one student saw another student's data.
 * - DMC modal was fed classRank={1}, totalStudentsInClass={32} and
 *   scheduledExams[0] — fabricated rank for every student.
 * - Notices were shown unfiltered (teacher-targeted notices visible to
 *   students).
 * - Attendance stats counted duplicate same-day records twice.
 * - Syllabus percentage divided by an invented `totalLectures || 10`.
 * - Every fee row was labeled "Paid" regardless of the remaining balance.
 * - Teacher fee collection re-billed fully-paid students at full netDue
 *   and ignored the late fine.
 */

/** Attendance stats with same-day duplicates collapsed (latest record wins). */
export function dedupedAttendanceStats(
  records: { date?: string; status?: string }[]
): { present: number; absent: number; late: number; leave: number; marked: number; rate: number } {
  const byDate = new Map<string, { date?: string; status?: string }>();
  for (const r of records || []) {
    const key = attendanceDateKey(r?.date);
    if (!key) continue;
    byDate.set(key, r);
  }
  // summarizeAttendance dedupes by studentId (built for class-day lists);
  // here the input is ONE student's history, so count days directly with
  // the same status vocabulary and present/marked rate.
  const days = Array.from(byDate.values());
  const count = (status: string) => days.filter((r) => String(r.status || '').trim() === status).length;
  const present = count('Present');
  const marked = days.length;
  return {
    present,
    absent: count('Absent'),
    late: count('Late'),
    leave: count('Leave'),
    marked,
    rate: marked > 0 ? Math.round((present / marked) * 100) : 0,
  };
}

const STUDENT_VISIBLE_AUDIENCES = new Set(['all', 'students', 'student', 'parents', 'parent', '']);

/** Notices a student/parent may see: all/students/parents only. */
export function filterNoticesForStudent<T extends { targetAudience?: string }>(notices: T[]): T[] {
  return (notices || []).filter((n) =>
    STUDENT_VISIBLE_AUDIENCES.has(String(n?.targetAudience || '').trim().toLowerCase())
  );
}

export interface ResultLike {
  id?: number;
  studentId: number;
  examId?: number;
  totalMarks?: number;
  percentage?: number;
  position?: number;
  subjectMarks?: { subject: string; obtained: number; maxMarks: number }[];
  oralMarks?: number;
  writtenMarks?: number;
}

/**
 * Competition ranking ("1224" style, ties share a rank) for one exam among
 * the given class students — mirrors dataService.saveResult semantics.
 * Returns rank (1-based) and how many class students have a result.
 */
export function computeClassRank(
  results: ResultLike[],
  examId: number,
  studentId: number,
  classStudentIds: number[]
): { rank: number | null; totalWithResults: number } {
  const classSet = new Set(classStudentIds || []);
  const examResults = (results || []).filter(
    (r) => r && r.examId === examId && classSet.has(r.studentId)
  );
  // One result per student (latest wins if duplicated).
  const byStudent = new Map<number, ResultLike>();
  for (const r of examResults) byStudent.set(r.studentId, r);
  const list = Array.from(byStudent.values());
  const mine = byStudent.get(studentId);
  if (!mine) return { rank: null, totalWithResults: list.length };
  const myScore = Number(mine.percentage) || 0;
  const rank = 1 + list.filter((r) => (Number(r.percentage) || 0) > myScore).length;
  return { rank, totalWithResults: list.length };
}

/** Latest result for a student (by exam date when available, else last record). */
export function latestResultForStudent<T extends ResultLike & { examDate?: string }>(
  results: T[],
  studentId: number
): T | null {
  const mine = (results || []).filter((r) => r && r.studentId === studentId);
  if (mine.length === 0) return null;
  return [...mine].sort((a, b) => String(a.examDate || '').localeCompare(String(b.examDate || ''))).at(-1) || null;
}

export interface DmcRow {
  subject: string;
  obtained: number;
  max: number;
}

/**
 * Real DMC rows for a result: subjectMarks when present; otherwise the
 * oral/written split using the EXAM's real maximums (never invented 50/50).
 */
export function dmcRowsForResult(
  result: ResultLike,
  exam?: { oralMax?: number; writtenMax?: number } | null
): DmcRow[] {
  if (result.subjectMarks && result.subjectMarks.length > 0) {
    return result.subjectMarks.map((sm) => ({
      subject: String(sm.subject || 'Subject'),
      obtained: Number(sm.obtained) || 0,
      max: Number(sm.maxMarks) || 0,
    }));
  }
  const rows: DmcRow[] = [];
  if (exam && Number(exam.oralMax) > 0) {
    rows.push({ subject: 'Oral Exam', obtained: Number(result.oralMarks) || 0, max: Number(exam.oralMax) });
  }
  if (exam && Number(exam.writtenMax) > 0) {
    rows.push({ subject: 'Written Exam', obtained: Number(result.writtenMarks) || 0, max: Number(exam.writtenMax) });
  }
  return rows;
}

/** Syllabus progress without invented denominators. */
export function syllabusProgress(topic: { totalLectures?: number; completedLectures?: number }): {
  total: number;
  completed: number;
  pct: number | null;
} {
  const total = Math.max(0, Math.floor(Number(topic?.totalLectures) || 0));
  const completed = Math.min(total > 0 ? total : Math.max(0, Math.floor(Number(topic?.completedLectures) || 0)), Math.max(0, Math.floor(Number(topic?.completedLectures) || 0)));
  return { total, completed, pct: total > 0 ? Math.round((completed / total) * 100) : null };
}

export function validateSyllabusTopic(input: { totalLectures: number; completedLectures: number }): string[] {
  const errors: string[] = [];
  const total = Number(input.totalLectures);
  const completed = Number(input.completedLectures);
  if (!Number.isFinite(total) || total < 1) errors.push('Total lectures must be at least 1.');
  if (!Number.isFinite(completed) || completed < 0) errors.push('Completed lectures cannot be negative.');
  else if (Number.isFinite(total) && completed > total) errors.push('Completed lectures cannot exceed total lectures.');
  return errors;
}

export type FeeDueStatus = 'Paid' | 'Partial' | 'Pending';

export function feeDueStatus(details: { remainingWithFine?: number; paidAmount?: number }): {
  status: FeeDueStatus;
  remaining: number;
} {
  const remaining = Math.max(0, Number(details?.remainingWithFine) || 0);
  const paid = Number(details?.paidAmount) || 0;
  if (remaining <= 0) return { status: 'Paid', remaining: 0 };
  return { status: paid > 0 ? 'Partial' : 'Pending', remaining };
}

/**
 * Amount due for teacher fee collection: the period's remaining balance
 * INCLUDING late fine. A fully paid period has due 0 (extra payment becomes
 * advance credit — it must never silently re-bill the full net due).
 */
export function collectDueAmount(details: { remainingWithFine?: number; netDueWithFine?: number }): number {
  return Math.max(0, Math.round((Number(details?.remainingWithFine) || 0) * 100) / 100);
}

export function validateCollectAmount(amount: number): string[] {
  const errors: string[] = [];
  if (!Number.isFinite(amount)) errors.push('Enter a valid amount.');
  else if (amount <= 0) errors.push('Amount must be greater than 0.');
  return errors;
}

/** Next admission number: max numeric suffix + 1 (never count + 1). */
export function nextAdmissionNo(existing: { admissionNo?: string }[], prefix = 'STD-'): string {
  let max = 0;
  for (const s of existing || []) {
    const m = new RegExp(`^${prefix.replace('-', '\\-')}(\\d+)$`, 'i').exec(String(s?.admissionNo || '').trim());
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

export function validateStudentRegistration(input: {
  fullName: string;
  fatherName: string;
  monthlyFee: number;
  concessionPct: number;
}): string[] {
  const errors: string[] = [];
  if (!String(input.fullName || '').trim()) errors.push('Student name is required.');
  if (!String(input.fatherName || '').trim()) errors.push("Father's name is required.");
  if (!Number.isFinite(input.monthlyFee) || input.monthlyFee < 0) errors.push('Monthly fee cannot be negative.');
  if (!Number.isFinite(input.concessionPct) || input.concessionPct < 0 || input.concessionPct > 100) {
    errors.push('Concession must be between 0 and 100%.');
  }
  return errors;
}
