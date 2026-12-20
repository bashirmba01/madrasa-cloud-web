/**
 * Finance PIN lock — single unlock state for every finance surface
 * (Dashboard figures, Accounts & Ledger, Salaries, Reports, Family
 * Accounts). Unlocking once (correct PIN) opens all finance screens
 * for the session window; locking or expiry re-locks everywhere.
 * Pure helpers are unit-tested; storage glue stays thin.
 */

export const FINANCE_UNLOCK_KEY = 'mba_finance_unlocked_until';
export const FINANCE_UNLOCK_WINDOW_MS = 15 * 60 * 1000;

export function financeUnlockUntil(now: number, windowMs: number = FINANCE_UNLOCK_WINDOW_MS): number {
  return now + Math.max(0, windowMs);
}

export function isFinanceUnlocked(unlockedUntil: number | null | undefined, now: number): boolean {
  return typeof unlockedUntil === 'number' && Number.isFinite(unlockedUntil) && unlockedUntil > now;
}

/** Finance data may render only when no PIN is set up yet handled by
 * the gate's setup flow, or the session is unlocked. */
export function financeGateState(input: {
  hasPin: boolean;
  unlockedUntil: number | null | undefined;
  now: number;
}): 'setup' | 'locked' | 'unlocked' {
  if (!input.hasPin) return 'setup';
  return isFinanceUnlocked(input.unlockedUntil, input.now) ? 'unlocked' : 'locked';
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

export function unlockFinance(now: number = Date.now()): number {
  const until = financeUnlockUntil(now);
  writeFinanceUnlockUntil(until);
  notifyFinanceLockChanged();
  return until;
}

export function lockFinance(): void {
  writeFinanceUnlockUntil(null);
  notifyFinanceLockChanged();
}
