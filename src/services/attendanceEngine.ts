/**
 * Pure attendance math — single source of truth for every surface
 * (Dashboard Radar, Attendance sheet, AI answers, reports).
 * Counts come from saved records only; duplicates resolve latest-wins.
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
    if (r && r.studentId) byStudent.set(r.studentId, r);
  }
  const deduped = Array.from(byStudent.values());
  const present = deduped.filter((r) => r.status === 'Present').length;
  const absent = deduped.filter((r) => r.status === 'Absent').length;
  const late = deduped.filter((r) => r.status === 'Late').length;
  const leave = deduped.filter((r) => r.status === 'Leave').length;
  const marked = deduped.length;
  return {
    marked,
    present,
    absent,
    late,
    leave,
    rateMarked: marked > 0 ? Math.round((present / marked) * 100) : 0,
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
  return classes.filter(
    (c) =>
      c.teacherId === teacher.id ||
      (!c.teacherId &&
        ((teacher.assignedClassId != null && c.id === teacher.assignedClassId) ||
          (Array.isArray(teacher.assignedClassIds) && teacher.assignedClassIds.includes(c.id))))
  );
}
