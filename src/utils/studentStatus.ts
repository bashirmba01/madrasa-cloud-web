import type { Student, StudentStatus } from '../types';

/**
 * Read-time student status — the SAME rule the Student Directory uses
 * (dataService.getEffectiveStudentStatus, StudentsView.tsx): FeeDue is
 * derived from the current period's remaining balance, never trusted
 * from the stored field (which goes stale on month rollover / fee
 * edits / cloud pulls). Lifecycle states (Graduated, LeftMadrasa)
 * always win.
 *
 * Round 15 (D5): Dashboard "Recent Admissions" rendered the raw stored
 * student.status, so a student with dues showed "Regular" on the
 * Dashboard while the Directory showed "FeeDue". Dashboard now passes
 * the remaining balance from dataService.getStudentEffectiveFeeDetails
 * through this shared rule so both surfaces always agree.
 */
export function getEffectiveStudentStatus(
  student: Pick<Student, 'status'>,
  remainingBalance: number
): StudentStatus {
  if (student.status === 'Graduated' || student.status === 'LeftMadrasa') return student.status;
  if (remainingBalance > 0) return 'FeeDue';
  return student.status === 'FeeDue' ? 'Regular' : student.status;
}
