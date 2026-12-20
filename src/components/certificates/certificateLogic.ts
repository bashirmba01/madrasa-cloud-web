/**
 * Pure certificate/DMC/datesheet logic (Group C sweep).
 *
 * Defects this module exists to prevent:
 * - DMC print rounded the percentage before grading (84.6% -> 85 -> A+),
 *   displayed `totalMarks || 100` per row while the footer summed
 *   `totalMarks || 0`, graded rows on raw obtained marks (30/100 = "C /
 *   Passed"), and always printed PASSED + "1st Position" + "Exemplary".
 * - Certificate numbers `${type}-${year}-${certificates.length + 1}`
 *   collided after any deletion.
 * - Datesheets allowed free-text times, a manually overridden day that
 *   disagreed with the date, and overlapping room/invigilator/class slots.
 */

import { gradeForPercentage } from '../../services/examEngine';

export interface MarkRow {
  subject: string;
  subjectUrdu?: string;
  totalMarks: number;
  obtainedMarks: number;
  grade?: string;
  remarks?: string;
}

/** Grade bands used by the DMC print engine — delegates to the
 * exam engine so the scale can never drift from Marks Sheet/DMC. */
export function gradeFromPercentage(pct: number): string {
  if (!Number.isFinite(pct)) return '—';
  return gradeForPercentage(pct);
}

export function subjectPercentage(row: Pick<MarkRow, 'totalMarks' | 'obtainedMarks'>): number | null {
  const total = Number(row.totalMarks) || 0;
  if (total <= 0) return null;
  return ((Number(row.obtainedMarks) || 0) / total) * 100;
}

export function subjectGrade(row: Pick<MarkRow, 'totalMarks' | 'obtainedMarks'>): string {
  const pct = subjectPercentage(row);
  return pct === null ? '—' : gradeFromPercentage(pct);
}

export function subjectRemark(row: Pick<MarkRow, 'totalMarks' | 'obtainedMarks'>, isUrdu = false): string {
  const pct = subjectPercentage(row);
  if (pct === null) return '—';
  if (pct >= 85) return isUrdu ? 'شاندار' : 'Excellent';
  if (pct >= 50) return isUrdu ? 'کامیاب' : 'Passed';
  return isUrdu ? 'ناکام' : 'Failed';
}

export interface DmcTotals {
  total: number;
  obtained: number;
  /** Exact percentage (not pre-rounded) — grading uses this. */
  percentage: number;
  /** One-decimal display percentage, e.g. "88.6". */
  percentageDisplay: string;
  grade: string;
  passed: boolean;
}

export function computeDmcTotals(marks: MarkRow[]): DmcTotals {
  const rows = marks || [];
  const total = rows.reduce((s, m) => s + (Number(m.totalMarks) || 0), 0);
  const obtained = rows.reduce((s, m) => s + (Number(m.obtainedMarks) || 0), 0);
  const percentage = total > 0 ? (obtained / total) * 100 : 0;
  const grade = rows.length === 0 || total <= 0 ? '—' : gradeFromPercentage(percentage);
  return {
    total,
    obtained,
    percentage,
    percentageDisplay: (Math.round(percentage * 10) / 10).toFixed(1),
    grade,
    passed: grade !== 'F' && grade !== '—',
  };
}

export function validateMarks(marks: MarkRow[]): string[] {
  const errors: string[] = [];
  const rows = (marks || []).filter((m) => String(m.subject || '').trim() !== '' || (Number(m.totalMarks) || 0) > 0 || (Number(m.obtainedMarks) || 0) > 0);
  if (rows.length === 0) {
    errors.push('Add at least one subject with marks before issuing a DMC.');
    return errors;
  }
  rows.forEach((m, i) => {
    const label = String(m.subject || '').trim() || `Subject ${i + 1}`;
    const total = Number(m.totalMarks);
    const obtained = Number(m.obtainedMarks);
    if (!String(m.subject || '').trim()) errors.push(`Row ${i + 1}: subject name is required.`);
    if (!Number.isFinite(total) || total <= 0) errors.push(`${label}: total marks must be greater than 0.`);
    if (!Number.isFinite(obtained) || obtained < 0) errors.push(`${label}: obtained marks cannot be negative.`);
    else if (Number.isFinite(total) && obtained > total) errors.push(`${label}: obtained (${obtained}) exceeds total (${total}).`);
  });
  const t = computeDmcTotals(rows);
  if (t.total > 0 && t.obtained === 0) {
    errors.push('All obtained marks are 0 — enter the real marks before issuing.');
  }
  return errors;
}

/** Rows with computed grade/remarks (stored grade text is never trusted). */
export function withComputedGrades(marks: MarkRow[]): MarkRow[] {
  return (marks || []).map((m) => ({
    ...m,
    totalMarks: Number(m.totalMarks) || 0,
    obtainedMarks: Number(m.obtainedMarks) || 0,
    grade: subjectGrade(m),
    remarks: subjectRemark(m),
  }));
}

/**
 * Next certificate number for a type+year: max existing suffix + 1.
 * `existingNos` are full numbers like "DMC-2026-0007".
 */
export function nextCertificateNo(type: string, year: number, existingNos: string[]): string {
  const prefix = `${type}-${year}-`;
  let max = 0;
  for (const no of existingNos || []) {
    const s = String(no || '');
    if (!s.startsWith(prefix)) continue;
    const n = parseInt(s.slice(prefix.length), 10);
    if (Number.isFinite(n)) max = Math.max(max, n);
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

/** QR payload: verifiable text (the old `${origin}/verify/...` URL 404s — no such route). */
export function certificateQrPayload(doc: {
  type: string;
  certificateNo: string;
  studentName: string;
  admissionNo: string;
  className: string;
  issueDate: string;
  instituteName?: string;
}): string {
  return [
    'OFFICIAL VERIFICATION',
    `Doc: ${doc.type}`,
    `Ref: ${doc.certificateNo}`,
    `Name: ${doc.studentName}`,
    `Roll: ${doc.admissionNo}`,
    `Class: ${doc.className}`,
    `Date: ${doc.issueDate}`,
    `Institute: ${doc.instituteName || ''}`.trim(),
  ].join('\n');
}

export interface DocumentValidationInput {
  type: string;
  studentName: string;
  admissionNo: string;
  className: string;
  issueDate: string;
  marksData?: MarkRow[];
  periodFrom?: string;
  periodTo?: string;
  validUntil?: string;
  departureTime?: string;
  leaveReason?: string;
  leaveReasonUrdu?: string;
  authorizedPerson?: string;
  guardianPhone?: string;
}

export function validateDocument(input: DocumentValidationInput): string[] {
  const errors: string[] = [];
  if (!String(input.studentName || '').trim()) errors.push('Name is required.');
  if (!String(input.admissionNo || '').trim()) errors.push('Roll / employee number is required.');
  if (!String(input.className || '').trim()) {
    errors.push(input.type === 'Experience' ? 'Department is required.' : 'Class is required.');
  }
  if (!String(input.issueDate || '').trim()) errors.push('Issue date is required.');

  if (input.type === 'DMC') {
    errors.push(...validateMarks(input.marksData || []));
  }
  if (input.type === 'Experience') {
    if (!String(input.periodFrom || '').trim()) {
      errors.push('Service start date is required (use the real joining date).');
    } else if (input.periodTo && input.periodFrom && input.periodTo < input.periodFrom) {
      errors.push('Service end date cannot be before the start date.');
    }
  }
  if (input.type === 'StudentID') {
    if (!String(input.validUntil || '').trim()) errors.push('Card expiry date is required.');
    else if (input.issueDate && input.validUntil && input.validUntil < input.issueDate) {
      errors.push('Card expiry cannot be before the issue date.');
    }
  }
  if (input.type === 'GatePass') {
    if (!String(input.departureTime || '').trim()) errors.push('Departure time is required.');
    if (!String(input.leaveReason || '').trim() && !String(input.leaveReasonUrdu || '').trim()) {
      errors.push('Leave reason is required.');
    }
    if (!String(input.authorizedPerson || '').trim()) errors.push('Escort / guardian name is required.');
    if (!String(input.guardianPhone || '').trim()) errors.push('Guardian phone is required.');
  }
  return errors;
}

// ---------------------------------------------------------------------------
// Datesheet logic
// ---------------------------------------------------------------------------

/** Parse "9:00 AM", "09:00", "13:30" to minutes since midnight; null if invalid. */
export function parseTimeToMinutes(value: string | undefined | null): number | null {
  const s = String(value || '').trim();
  if (!s) return null;
  const m = /^(\d{1,2}):(\d{2})\s*([AaPp][Mm])?$/.exec(s);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (min > 59) return null;
  const suffix = m[3]?.toUpperCase();
  if (suffix) {
    if (h < 1 || h > 12) return null;
    if (suffix === 'PM' && h !== 12) h += 12;
    if (suffix === 'AM' && h === 12) h = 0;
  } else if (h > 23) return null;
  return h * 60 + min;
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Day name derived from the date itself (never a manually overridden field). */
export function dayOfWeekForDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || ''));
  if (!m) return '';
  const d = new Date(Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10)));
  return DAY_NAMES[d.getUTCDay()];
}

export interface DatesheetItemLike {
  id?: string;
  examId: number;
  classId: number;
  subject?: string;
  subjectName?: string;
  examDate: string;
  startTime: string;
  endTime: string;
  roomNo: string;
  invigilatorName?: string;
}

function subjectOf(item: DatesheetItemLike): string {
  return String(item.subject || item.subjectName || '').trim().toLowerCase();
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Validate a new datesheet entry against existing ones. Blocks: bad times,
 * end <= start, duplicate subject for the same exam+class, overlapping
 * slots for the same class, the same room, or the same invigilator.
 */
export function validateDatesheetItem(
  candidate: DatesheetItemLike,
  existing: DatesheetItemLike[]
): string[] {
  const errors: string[] = [];
  if (!String(candidate.examDate || '').trim()) errors.push('Exam date is required.');
  if (!subjectOf(candidate)) errors.push('Subject is required.');
  if (!String(candidate.roomNo || '').trim()) errors.push('Exam room is required.');

  const start = parseTimeToMinutes(candidate.startTime);
  const end = parseTimeToMinutes(candidate.endTime);
  if (start === null) errors.push(`Start time "${candidate.startTime}" is not a valid time (use e.g. 9:00 AM).`);
  if (end === null) errors.push(`End time "${candidate.endTime}" is not a valid time (use e.g. 12:00 PM).`);
  if (start !== null && end !== null && end <= start) errors.push('End time must be after start time.');
  if (errors.length > 0 || start === null || end === null) return errors;

  for (const other of existing || []) {
    if (candidate.id && other.id === candidate.id) continue;
    if (other.examDate !== candidate.examDate) continue;

    if (
      other.examId === candidate.examId &&
      other.classId === candidate.classId &&
      subjectOf(other) === subjectOf(candidate)
    ) {
      errors.push(`"${candidate.subject || candidate.subjectName}" is already scheduled for this class in this exam.`);
      continue;
    }

    const oStart = parseTimeToMinutes(other.startTime);
    const oEnd = parseTimeToMinutes(other.endTime);
    if (oStart === null || oEnd === null) continue;
    if (!overlaps(start, end, oStart, oEnd)) continue;

    if (other.examId === candidate.examId && other.classId === candidate.classId) {
      errors.push(`Class already has "${other.subject || other.subjectName}" at ${other.startTime}–${other.endTime} on this date.`);
    }
    if (
      String(other.roomNo || '').trim().toLowerCase() ===
      String(candidate.roomNo || '').trim().toLowerCase()
    ) {
      errors.push(`Room ${candidate.roomNo} is already booked at ${other.startTime}–${other.endTime} on this date.`);
    }
    const inv = String(candidate.invigilatorName || '').trim().toLowerCase();
    if (inv && inv === String(other.invigilatorName || '').trim().toLowerCase()) {
      errors.push(`Invigilator ${candidate.invigilatorName} already supervises another paper at ${other.startTime}–${other.endTime}.`);
    }
  }
  return errors;
}
