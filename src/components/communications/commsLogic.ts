/**
 * Pure communications logic (Group C sweep).
 *
 * Defects this module exists to prevent:
 * - sendSmsAlert hardcoded status 'Delivered' + cost 1.5 with no gateway —
 *   the UI showed a green "delivered" check for messages never sent.
 * - No phone validation ('abc' accepted; WhatsApp links built from empty
 *   digit strings).
 * - "All" broadcast sent to the single typed phone only.
 * - Notices published with empty/whitespace content; the diary form was
 *   prefilled with sample homework that one click published as real.
 */

/**
 * Normalize a Pakistani mobile number to international digits (92XXXXXXXXXX).
 * Accepts 03xx-xxxxxxx, 923xx..., +92 3xx..., with spaces/dashes.
 * Returns null when the number cannot be a valid PK mobile.
 */
export function normalizePkPhone(raw: string | undefined | null): string | null {
  const s = String(raw || '').trim();
  if (!s || /[a-zA-Z]/.test(s)) return null;
  let digits = s.replace(/[^0-9]/g, '');
  if (digits.startsWith('0092')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `92${digits.slice(1)}`;
  if (!digits.startsWith('92')) return null;
  // PK mobile: 92 + 3XX + 7 digits = 12 digits total, mobile prefix 3.
  if (digits.length !== 12 || digits[2] !== '3') return null;
  return digits;
}

export function isValidPkPhone(raw: string | undefined | null): boolean {
  return normalizePkPhone(raw) !== null;
}

export interface BroadcastRecipient {
  studentId: number;
  studentName: string;
  guardianPhone: string; // normalized
}

/**
 * Resolve broadcast recipients: one entry per UNIQUE guardian phone among
 * active students (a family with 3 children gets one message, not three).
 * Students whose guardian phone is missing/invalid are reported as skipped.
 */
export function resolveBroadcastRecipients(
  students: { id: number; fullName: string; guardianPhone?: string; phone?: string; status?: string }[]
): { recipients: BroadcastRecipient[]; skipped: { studentId: number; studentName: string; reason: string }[] } {
  const byPhone = new Map<string, BroadcastRecipient>();
  const skipped: { studentId: number; studentName: string; reason: string }[] = [];
  for (const st of students || []) {
    if (!st || st.status === 'Graduated' || st.status === 'LeftMadrasa') continue;
    const normalized = normalizePkPhone(st.guardianPhone || st.phone);
    if (!normalized) {
      skipped.push({ studentId: st.id, studentName: st.fullName, reason: 'No valid guardian phone on record' });
      continue;
    }
    if (!byPhone.has(normalized)) {
      byPhone.set(normalized, { studentId: st.id, studentName: st.fullName, guardianPhone: normalized });
    }
  }
  return { recipients: Array.from(byPhone.values()), skipped };
}

export interface NoticeFormInput {
  titleEn?: string;
  titleUrdu?: string;
  content?: string;
  contentUrdu?: string;
  targetAudience?: string;
  date?: string;
}

export const NOTICE_AUDIENCES = ['all', 'students', 'parents', 'teachers', 'staff'] as const;

export function validateNotice(input: NoticeFormInput): string[] {
  const errors: string[] = [];
  const title = String(input.titleEn || '').trim() || String(input.titleUrdu || '').trim();
  const content = String(input.content || '').trim() || String(input.contentUrdu || '').trim();
  if (!title) errors.push('Notice title is required (English or Urdu).');
  if (!content) errors.push('Notice content is required (English or Urdu) — blank notices are not published.');
  const audience = String(input.targetAudience || 'all').trim().toLowerCase();
  if (!(NOTICE_AUDIENCES as readonly string[]).includes(audience)) {
    errors.push(`Unknown target audience "${input.targetAudience}".`);
  }
  if (input.date && !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) errors.push('Notice date must be a valid date.');
  return errors;
}

export interface DiaryFormInput {
  classId: number;
  subject: string;
  topic: string;
  homeworkTask: string;
  dateAssigned: string;
  submissionDate: string;
  teacherId?: number;
}

export function validateDiaryEntry(
  input: DiaryFormInput,
  ctx: { classExists: (id: number) => boolean; teacherExists: (id: number) => boolean }
): string[] {
  const errors: string[] = [];
  if (!input.classId || !ctx.classExists(input.classId)) errors.push('Select a valid class.');
  if (!String(input.subject || '').trim()) errors.push('Subject is required.');
  if (!String(input.topic || '').trim()) errors.push('Topic is required.');
  if (!String(input.homeworkTask || '').trim()) errors.push('Homework task is required.');
  if (!String(input.dateAssigned || '').trim()) errors.push('Assigned date is required.');
  if (!String(input.submissionDate || '').trim()) errors.push('Submission date is required.');
  else if (input.dateAssigned && input.submissionDate < input.dateAssigned) {
    errors.push('Submission date cannot be before the assigned date.');
  }
  if (input.teacherId !== undefined && input.teacherId !== null && !ctx.teacherExists(input.teacherId)) {
    errors.push('Selected teacher no longer exists.');
  }
  return errors;
}

export function validateSmsForm(input: {
  recipientType: string;
  phone?: string;
  message: string;
}): string[] {
  const errors: string[] = [];
  if (!String(input.message || '').trim()) errors.push('Message text is required.');
  if (String(input.recipientType || '').toLowerCase() !== 'all') {
    if (!String(input.phone || '').trim()) errors.push('Recipient phone number is required.');
    else if (!isValidPkPhone(input.phone)) {
      errors.push('Enter a valid Pakistani mobile number (e.g. 0300-1234567).');
    }
  }
  return errors;
}
