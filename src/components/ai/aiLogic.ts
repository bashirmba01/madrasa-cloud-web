/**
 * Pure AI-assistant safety/stats logic (Group C sweep).
 *
 * Defects this module exists to prevent:
 * - "UpdateStudentFee" mutated a student's fee from free text with fuzzy
 *   first-word matching, no role check, and no question guard — a student
 *   asking "is Ahmed fee 5000?" could change Ahmed's fee.
 * - "AddStoreProduct" invented price 100 / stock 30 / cost 80% when the
 *   user never stated them, and triggered on the word "dalo".
 * - School-wide fee/defaulter aggregates were shown to the student role.
 * - Tajweed average counted missing ratings as 5 (`rating || 5`).
 * - Pending-fee stats used remainingBalance (excludes late fine).
 */

export type AiRole = 'admin' | 'teacher' | 'student' | string;

/** Read/question intent: the user is asking, not commanding a change. */
export function isReadOrQuestionIntent(text: string): boolean {
  const q = String(text || '').trim().toLowerCase();
  if (!q) return true;
  if (q.endsWith('?') || q.endsWith('؟')) return true;
  const questionStarts = [
    'is ', 'are ', 'was ', 'were ', 'do ', 'does ', 'did ', 'can ', 'could ',
    'what', 'how', 'when', 'where', 'who', 'why', 'which',
    'kya ', 'kitna', 'kitni', 'kitne', 'kab ', 'kaun', 'kon ', 'kahan', 'kyun', 'kese', 'kaise',
    'show', 'tell', 'list', 'check', 'batao', 'bata ', 'dikhao', 'maloom',
  ];
  if (questionStarts.some((p) => q.startsWith(p))) return true;
  const questionPhrases = [
    'how much', 'how many', 'fee kitni', 'kitni fee', 'kitna hai', 'kitni hai',
    'baqaya kitna', 'pending kitna', 'is the fee', 'fee hai', 'fee ha ',
  ];
  return questionPhrases.some((p) => q.includes(p));
}

export function isAffirmative(text: string): boolean {
  const q = String(text || '').trim().toLowerCase().replace(/[.!]+$/, '');
  return ['yes', 'y', 'confirm', 'confirmed', 'ok', 'okay', 'haan', 'han', 'ji haan', 'ji han', 'theek hai', 'thik hai', 'kar do', 'kardo', 'جی ہاں', 'ہاں'].includes(q);
}

export function isNegative(text: string): boolean {
  const q = String(text || '').trim().toLowerCase().replace(/[.!]+$/, '');
  return ['no', 'n', 'cancel', 'nahi', 'nahin', 'na', 'mat karo', 'نہیں'].includes(q);
}

export interface FeeUpdateParse {
  amount: number | null;
}

/** Extract an explicit fee amount: "fee 3000", "3000 kardo", "rs 3000". */
export function parseFeeAmount(text: string): FeeUpdateParse {
  const q = String(text || '');
  const m = /(?:fee|fees|rs\.?|pkr|rupees?)\s*[:=]?\s*(\d[\d,]*)/i.exec(q) || /(\d[\d,]*)\s*(?:kardo|kar do|set|update|change)/i.exec(q);
  if (!m) return { amount: null };
  const amount = Number(m[1].replace(/,/g, ''));
  return { amount: Number.isFinite(amount) && amount >= 0 ? amount : null };
}

export interface StudentMatchResult {
  status: 'unique' | 'none' | 'ambiguous';
  student?: { id: number; fullName: string; admissionNo?: string };
  candidates?: { id: number; fullName: string; admissionNo?: string }[];
}

/**
 * Exact-ish student match for mutations: full name (case-insensitive) or
 * admission number must appear in the text. First-word fuzzy matching is
 * what made "Ahmed" hit the first Ahmed in the list.
 */
export function matchStudentExact(
  text: string,
  students: { id: number; fullName: string; admissionNo?: string }[]
): StudentMatchResult {
  const q = ` ${String(text || '').toLowerCase()} `;
  const matches = (students || []).filter((s) => {
    const name = String(s.fullName || '').trim().toLowerCase();
    const adm = String(s.admissionNo || '').trim().toLowerCase();
    return (name.length >= 3 && q.includes(name)) || (adm.length >= 3 && q.includes(adm));
  });
  if (matches.length === 1) return { status: 'unique', student: matches[0] };
  if (matches.length > 1) return { status: 'ambiguous', candidates: matches.slice(0, 5) };
  return { status: 'none' };
}

export interface MutationGate {
  allowed: boolean;
  reason?: string;
}

/** Gate for fee/product mutations from chat: admin only, never on questions. */
export function gateMutation(role: AiRole, text: string): MutationGate {
  if (role !== 'admin') {
    return { allowed: false, reason: 'Only an admin account can change records through the assistant.' };
  }
  if (isReadOrQuestionIntent(text)) {
    return { allowed: false, reason: 'That reads like a question, so nothing was changed.' };
  }
  return { allowed: true };
}

export interface StoreProductParse {
  name: string | null;
  price: number | null;
  stock: number | null;
}

/** Parse "add notebook price 250 stock 40" — price AND stock must be explicit. */
export function parseStoreProduct(text: string): StoreProductParse {
  const q = String(text || '');
  const priceM = /(?:price|rate|rs\.?|pkr)\s*[:=]?\s*(\d[\d,]*)/i.exec(q);
  const stockM = /(?:stock|qty|quantity|pieces?|pcs)\s*[:=]?\s*(\d[\d,]*)/i.exec(q);
  const price = priceM ? Number(priceM[1].replace(/,/g, '')) : null;
  const stock = stockM ? Number(stockM[1].replace(/,/g, '')) : null;

  let name: string | null = null;
  const nameM = /(?:add|create|new product|product add|store mein|store me)\s+(.+?)(?=\s+(?:price|rate|stock|qty|quantity|rs\.?|pkr)\b|$)/i.exec(q);
  if (nameM) {
    const candidate = nameM[1].replace(/\b(karo|kardo|kar do|dalo|daalo|add)\b/gi, '').trim();
    if (candidate.length >= 2) name = candidate;
  }
  return {
    name,
    price: price !== null && Number.isFinite(price) && price > 0 ? price : null,
    stock: stock !== null && Number.isFinite(stock) && stock >= 0 ? Math.floor(stock) : null,
  };
}

/** Average over records that actually have a numeric rating; null when none. */
export function averageRating(records: { rating?: number | null }[]): number | null {
  const rated = (records || []).filter((r) => typeof r?.rating === 'number' && Number.isFinite(r.rating));
  if (rated.length === 0) return null;
  return Math.round((rated.reduce((s, r) => s + (r.rating as number), 0) / rated.length) * 10) / 10;
}

/** Tabs each role may open through assistant navigation (mirrors App gating). */
export function allowedTabsForRole(role: AiRole): string[] | null {
  if (role === 'admin') return null; // null = unrestricted
  if (role === 'student') return ['student_portal', 'timetable'];
  if (role === 'teacher') {
    return [
      'teacher_portal', 'dashboard', 'students', 'attendance', 'timetable',
      'exams', 'results', 'syllabus', 'communications', 'certificates', 'transport', 'store',
    ];
  }
  return [];
}

export function canNavigateTo(role: AiRole, tab: string): boolean {
  const allowed = allowedTabsForRole(role);
  if (allowed === null) return true;
  return allowed.includes(tab);
}

/** Pending-fee total using remaining WITH fine (the amount actually owed). */
export function pendingFeeTotal(
  detailsList: { remainingWithFine?: number; remainingBalance?: number }[]
): { total: number; defaulters: number } {
  let total = 0;
  let defaulters = 0;
  for (const d of detailsList || []) {
    const remaining = Number(d?.remainingWithFine ?? d?.remainingBalance) || 0;
    if (remaining > 0) {
      total += remaining;
      defaulters += 1;
    }
  }
  return { total: Math.round(total * 100) / 100, defaulters };
}
