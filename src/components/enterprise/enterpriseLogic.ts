/**
 * Pure enterprise-services logic (Group C sweep).
 *
 * Defects this module exists to prevent:
 * - Bulk import split CSV on commas naively (quoted names broke), matched
 *   headers case-sensitively, generated colliding random admission/employee
 *   numbers, gave every imported teacher the password "password123",
 *   ignored the phone/class columns, and silently skipped bad rows.
 * - Support tickets/training requests were never recorded (fake success).
 * - Backup export used localStorage-prefixed keys that restore rejects.
 */

/** RFC-4180-ish CSV parser: quoted fields, escaped quotes, CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const src = String(text || '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}

const HEADER_ALIASES: Record<string, string[]> = {
  fullName: ['fullname', 'full name', 'name', 'student name', 'teacher name'],
  fatherName: ['fathername', 'father name', 'father', 'guardian', 'guardian name'],
  className: ['classname', 'class name', 'class', 'grade'],
  monthlyFee: ['monthlyfee', 'monthly fee', 'fee'],
  phone: ['phone', 'guardianphone', 'guardian phone', 'mobile', 'contact'],
  admissionNo: ['admissionno', 'admission no', 'admission number', 'roll', 'roll no'],
  username: ['username', 'user name', 'login'],
  email: ['email', 'e-mail'],
  salary: ['salary', 'monthly salary', 'pay'],
  designation: ['designation', 'title', 'role'],
  subjectSpecialty: ['subjectspecialty', 'subject specialty', 'subject', 'specialty'],
  employeeNo: ['employeeno', 'employee no', 'employee number', 'staff id'],
};

/** Map header cells to canonical field names (case/space-insensitive). */
export function mapCsvHeaders(headerRow: string[]): Record<string, number> {
  const map: Record<string, number> = {};
  (headerRow || []).forEach((cell, idx) => {
    const norm = String(cell || '').trim().toLowerCase();
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      if (aliases.includes(norm) && map[field] === undefined) map[field] = idx;
    }
  });
  return map;
}

export function csvCell(row: string[], map: Record<string, number>, field: string): string {
  const idx = map[field];
  return idx === undefined ? '' : String(row[idx] ?? '').trim();
}

export interface StudentImportRow {
  line: number;
  fullName: string;
  fatherName: string;
  className: string;
  monthlyFee: number;
  phone: string;
  admissionNo: string;
  errors: string[];
}

export function parseStudentImportRows(
  rows: string[][],
  ctx: { classNames: string[]; existingAdmissionNos: string[]; existingKeys: Set<string> }
): StudentImportRow[] {
  if (!rows || rows.length < 2) return [];
  const map = mapCsvHeaders(rows[0]);
  const classByLower = new Map(ctx.classNames.map((c) => [c.trim().toLowerCase(), c]));
  const takenAdm = new Set(ctx.existingAdmissionNos.map((a) => a.trim().toLowerCase()));
  const seenKeys = new Set<string>();

  return rows.slice(1).map((row, i) => {
    const errors: string[] = [];
    const fullName = csvCell(row, map, 'fullName');
    const fatherName = csvCell(row, map, 'fatherName');
    const classRaw = csvCell(row, map, 'className');
    const feeRaw = csvCell(row, map, 'monthlyFee');
    const phone = csvCell(row, map, 'phone');
    const admissionNo = csvCell(row, map, 'admissionNo');

    if (!fullName) errors.push('FullName is empty');
    if (!fatherName) errors.push('FatherName is empty');

    const className = classRaw ? classByLower.get(classRaw.toLowerCase()) || '' : '';
    if (classRaw && !className) errors.push(`Class "${classRaw}" not found`);
    if (!classRaw && ctx.classNames.length > 1) errors.push('Class column is empty and multiple classes exist');

    let monthlyFee = 0;
    if (feeRaw !== '') {
      monthlyFee = Number(feeRaw.replace(/,/g, ''));
      if (!Number.isFinite(monthlyFee) || monthlyFee < 0) errors.push(`MonthlyFee "${feeRaw}" is not a valid amount`);
    }

    if (admissionNo && takenAdm.has(admissionNo.toLowerCase())) {
      errors.push(`AdmissionNo ${admissionNo} already exists`);
    }

    const dupKey = `${fullName.toLowerCase()}|${fatherName.toLowerCase()}|${className.toLowerCase()}`;
    if (fullName && (ctx.existingKeys.has(dupKey) || seenKeys.has(dupKey))) {
      errors.push('Duplicate of an existing student (same name, father and class)');
    }
    seenKeys.add(dupKey);

    return { line: i + 2, fullName, fatherName, className, monthlyFee, phone, admissionNo, errors };
  });
}

export interface TeacherImportRow {
  line: number;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  salary: number;
  designation: string;
  subjectSpecialty: string;
  employeeNo: string;
  errors: string[];
}

export function parseTeacherImportRows(
  rows: string[][],
  ctx: { existingUsernames: string[]; existingEmployeeNos: string[] }
): TeacherImportRow[] {
  if (!rows || rows.length < 2) return [];
  const map = mapCsvHeaders(rows[0]);
  const takenUsers = new Set(ctx.existingUsernames.map((u) => u.trim().toLowerCase()));
  const takenEmp = new Set(ctx.existingEmployeeNos.map((e) => e.trim().toLowerCase()));
  const seenUsers = new Set<string>();

  return rows.slice(1).map((row, i) => {
    const errors: string[] = [];
    const fullName = csvCell(row, map, 'fullName');
    const username = csvCell(row, map, 'username').toLowerCase();
    const email = csvCell(row, map, 'email');
    const phone = csvCell(row, map, 'phone');
    const salaryRaw = csvCell(row, map, 'salary');
    const designation = csvCell(row, map, 'designation');
    const subjectSpecialty = csvCell(row, map, 'subjectSpecialty');
    const employeeNo = csvCell(row, map, 'employeeNo');

    if (!fullName) errors.push('FullName is empty');
    if (!username) errors.push('Username is empty (needed for login)');
    else if (takenUsers.has(username) || seenUsers.has(username)) errors.push(`Username "${username}" already exists`);
    seenUsers.add(username);

    let salary = 0;
    if (salaryRaw !== '') {
      salary = Number(salaryRaw.replace(/,/g, ''));
      if (!Number.isFinite(salary) || salary < 0) errors.push(`Salary "${salaryRaw}" is not a valid amount`);
    }
    if (employeeNo && takenEmp.has(employeeNo.toLowerCase())) {
      errors.push(`EmployeeNo ${employeeNo} already exists`);
    }

    return { line: i + 2, fullName, username, email, phone, salary, designation, subjectSpecialty, employeeNo, errors };
  });
}

/** One-time password for imported teachers (shown once, must be changed). */
export function generateOneTimePassword(rand: () => number = Math.random): string {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 10; i++) out += chars[Math.floor(rand() * chars.length)];
  return out;
}

/** Sequential employee number: max numeric suffix + 1. */
export function nextEmployeeNo(existing: { employeeNo?: string }[]): string {
  let max = 0;
  for (const t of existing || []) {
    const m = /(\d+)\s*$/.exec(String(t?.employeeNo || ''));
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `EMP-${String(max + 1).padStart(3, '0')}`;
}

/** Support ticket number: date + sequential suffix from existing tickets. */
export function nextTicketNo(existingNos: string[], todayIso: string): string {
  const ymd = String(todayIso || '').replace(/-/g, '').slice(0, 8);
  const prefix = `TKT-${ymd}-`;
  let max = 0;
  for (const no of existingNos || []) {
    const s = String(no || '');
    if (!s.startsWith(prefix)) continue;
    const n = parseInt(s.slice(prefix.length), 10);
    if (Number.isFinite(n)) max = Math.max(max, n);
  }
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
}

const SECRET_KEY_RE = /(pin|secret|password|token|apikey|api_key|backupcode|backup_code|key)/i;

/** Deep-redact secret-looking values (restore merges real secrets back). */
export function redactSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEY_RE.test(k) && v ? '***REDACTED***' : redactSecrets(v);
    }
    return out;
  }
  return value;
}

/**
 * Build a restore-compatible backup from raw localStorage entries.
 * Storage keys look like `madrasa_<key>` or `madrasa_<slug>_<key>`; the
 * restore path expects bare IDB key names (students, fees, ...).
 */
export function buildRestorableBackup(
  entries: { key: string; value: string }[],
  idbKeys: string[]
): { backup: Record<string, unknown>; includedKeys: string[] } {
  const backup: Record<string, unknown> = {};
  const includedKeys: string[] = [];
  for (const idbKey of idbKeys) {
    const suffix = `_${idbKey}`;
    const match = (entries || []).find(
      (e) => e.key === `madrasa${suffix}` || (e.key.startsWith('madrasa_') && e.key.endsWith(suffix))
    );
    if (!match) continue;
    try {
      backup[idbKey] = redactSecrets(JSON.parse(match.value));
      includedKeys.push(idbKey);
    } catch {
      // skip unparseable entries rather than shipping a broken backup
    }
  }
  return { backup, includedKeys };
}
