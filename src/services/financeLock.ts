import { verifySecret } from '../utils/secretHash';

/**
 * Finance PIN lock — single unlock state for every finance surface
 * (Dashboard figures, Accounts & Ledger, Salaries, Reports, Family
 * Accounts). Unlocking once (correct PIN) opens all finance screens
 * for the session window; locking or expiry re-locks everywhere.
 * Pure helpers are unit-tested; storage glue stays thin.
 */

export const FINANCE_UNLOCK_KEY = 'mba_finance_unlocked_until';
export const FINANCE_UNLOCK_SESSION_KEY = 'mba_finance_unlock_session';
export const FINANCE_UNLOCK_WINDOW_MS = 15 * 60 * 1000;

/**
 * Identity of one login session (tenant + user + issue time). An
 * unlock is bound to the session that earned it: logout, a fresh
 * login, an account switch or a tenant switch all mint a new stamp,
 * so a leftover unlock from the previous session can never open
 * figures in the new one. The 15-minute window applies only within
 * the login session that unlocked.
 */
export function financeSessionStamp(
  session: { tenantSlug?: string | null; username?: string | null; sessionIssuedAt?: number | null } | null | undefined
): string | null {
  if (!session) return null;
  const issuedAt = Number(session.sessionIssuedAt) || 0;
  if (!issuedAt) return null;
  return `${session.tenantSlug || ''}|${session.username || ''}|${issuedAt}`;
}

export function financeUnlockUntil(now: number, windowMs: number = FINANCE_UNLOCK_WINDOW_MS): number {
  return now + Math.max(0, windowMs);
}

export function isFinanceUnlocked(unlockedUntil: number | null | undefined, now: number): boolean {
  return typeof unlockedUntil === 'number' && Number.isFinite(unlockedUntil) && unlockedUntil > now;
}

/** Finance data may render only when no PIN is set up yet handled by
 * the gate's setup flow, or the session is unlocked. When a session
 * stamp is supplied, the unlock must belong to that exact login
 * session — an unlock left over from a previous login (logout ->
 * re-login, account switch, tenant switch) never counts. */
export function financeGateState(input: {
  hasPin: boolean;
  unlockedUntil: number | null | undefined;
  now: number;
  unlockStamp?: string | null;
  sessionStamp?: string | null;
}): 'setup' | 'locked' | 'unlocked' {
  if (!input.hasPin) return 'setup';
  if (!isFinanceUnlocked(input.unlockedUntil, input.now)) return 'locked';
  if (input.sessionStamp !== undefined) {
    if (!input.sessionStamp || input.unlockStamp !== input.sessionStamp) return 'locked';
  }
  return 'unlocked';
}

/** Mask a money amount while locked (keeps layout, hides value). */
export function maskMoney(locked: boolean, formatted: string): string {
  return locked ? 'Rs ••••' : formatted;
}

export function readFinanceUnlockUntil(storage?: Pick<Storage, 'getItem'> | null): number | null {
  try {
    const raw = (storage ?? (typeof sessionStorage !== 'undefined' ? sessionStorage : null))?.getItem(FINANCE_UNLOCK_KEY);
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

export function writeFinanceUnlockUntil(until: number | null, storage?: Pick<Storage, 'setItem' | 'removeItem'> | null): void {
  try {
    const store = storage ?? (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
    if (!store) return;
    if (until === null) store.removeItem(FINANCE_UNLOCK_KEY);
    else store.setItem(FINANCE_UNLOCK_KEY, String(until));
  } catch {}
}

export function readFinanceUnlockSession(storage?: Pick<Storage, 'getItem'> | null): string | null {
  try {
    const raw = (storage ?? (typeof sessionStorage !== 'undefined' ? sessionStorage : null))?.getItem(FINANCE_UNLOCK_SESSION_KEY);
    return raw ? String(raw) : null;
  } catch {
    return null;
  }
}

export function writeFinanceUnlockSession(stamp: string | null, storage?: Pick<Storage, 'setItem' | 'removeItem'> | null): void {
  try {
    const store = storage ?? (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
    if (!store) return;
    if (stamp === null) store.removeItem(FINANCE_UNLOCK_SESSION_KEY);
    else store.setItem(FINANCE_UNLOCK_SESSION_KEY, stamp);
  } catch {}
}

type Listener = () => void;
const listeners = new Set<Listener>();

export function subscribeFinanceLock(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notifyFinanceLockChanged(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {}
  });
}

export function unlockFinance(
  now: number = Date.now(),
  stamp: string | null = null,
  storage?: Pick<Storage, 'setItem' | 'removeItem'> | null
): number {
  const until = financeUnlockUntil(now);
  writeFinanceUnlockUntil(until, storage);
  writeFinanceUnlockSession(stamp, storage);
  notifyFinanceLockChanged();
  return until;
}

/** Re-lock everywhere and drop the session binding. Called on manual
 * lock, logout, session lock (expiry / tenant switch), account switch
 * and every fresh login, so figures never stay open across logins. */
export function lockFinance(storage?: Pick<Storage, 'setItem' | 'removeItem'> | null): void {
  writeFinanceUnlockUntil(null, storage);
  writeFinanceUnlockSession(null, storage);
  notifyFinanceLockChanged();
}

/**
 * Settings fields that carry secrets. A cloud pull or backup restore
 * must never blank them out: the cloud copy may have been stored
 * before the PIN was set (or with the secret stripped), and wiping
 * the local hash made every fresh session ask to "Set PIN" again
 * instead of asking for the existing PIN.
 */
export const SETTINGS_SECRET_KEYS = [
  'financialPin',
  'lanSyncPin',
  'twoFactorAdminSecret',
  'twoFactorAdminBackupCode',
  'waAccessToken',
] as const;

function isBlankSecret(v: unknown): boolean {
  return v === undefined || v === null || String(v).trim() === '' || v === '***REDACTED***';
}

/**
 * Merge an incoming settings object (cloud pull / backup restore)
 * over the current one, preserving local secrets whenever the
 * incoming copy has them missing, blank or redacted. A real new
 * secret in the incoming copy still wins.
 */
export function mergeSettingsSecrets<T extends Record<string, any>>(incoming: T, current: Record<string, any> | null | undefined): T {
  if (!incoming || typeof incoming !== 'object') return incoming;
  const out: Record<string, any> = { ...incoming };
  for (const key of SETTINGS_SECRET_KEYS) {
    if (isBlankSecret(out[key]) && current && !isBlankSecret(current[key])) {
      out[key] = current[key];
    }
  }
  return out as T;
}

export type FinancePinResetError =
  | 'not_admin'
  | 'admin_password_required'
  | 'admin_password_wrong'
  | 'new_invalid'
  | 'confirm_mismatch';

/**
 * Forgotten-PIN recovery decision. Changing the PIN normally requires
 * the current PIN (changeFinancialPin), and backups redact the PIN
 * hash, so without this path a forgotten PIN locked a school out of
 * its finance figures forever. The recovery proof is the Admin
 * account password, verified against the stored admin credential
 * hash with the same verifier admin login uses — a teacher/student
 * session, or an admin session that cannot produce the password,
 * can never reset. Pure: callers persist + audit-log on ok.
 */
export function evaluateFinancePinReset(input: {
  role: string | null | undefined;
  storedAdminPassword: string | null | undefined;
  adminPassword: string;
  newPin: string;
  confirmPin: string;
}): { ok: true } | { ok: false; error: FinancePinResetError } {
  if (input.role !== 'admin') return { ok: false, error: 'not_admin' };
  const next = (input.newPin || '').trim();
  if (!/^\d{4,8}$/.test(next)) return { ok: false, error: 'new_invalid' };
  if ((input.confirmPin || '').trim() !== next) return { ok: false, error: 'confirm_mismatch' };
  const candidate = input.adminPassword || '';
  if (!candidate.trim()) return { ok: false, error: 'admin_password_required' };
  const stored = String(input.storedAdminPassword || '');
  if (!stored || !verifySecret(stored, candidate)) return { ok: false, error: 'admin_password_wrong' };
  return { ok: true };
}

/** Empty-state label for the Class-wise Dues card. While locked the
 * card must say so — claiming "no dues" while figures are hidden
 * contradicts the arrears card next to it. */
export function duesEmptyLabel(locked: boolean, isUrdu: boolean): string {
  if (locked) return isUrdu ? 'اعداد بند ہیں — بقایا دیکھنے کے لیے پن کھولیں' : 'Figures locked — unlock to view dues';
  return isUrdu ? 'اس ماہ کوئی بقایا نہیں — تمام فیس وصول' : 'No dues this month — all fees collected';
}
