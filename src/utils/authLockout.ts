/**
 * Login lockout helpers (Group C sweep).
 *
 * Student PIN login already locked after 5 failures for 15 minutes, but
 * admin/teacher authenticate() had NO lockout — unlimited password guesses
 * against the admin account. These pure helpers mirror the PIN pattern so
 * the policy is testable without localStorage.
 */

export const AUTH_MAX_ATTEMPTS = 5;
export const AUTH_LOCK_MS = 15 * 60 * 1000;

export interface LockState {
  fails: number;
  lockedUntil: number; // epoch ms, 0 = not locked
}

export function lockKeyFor(username: string): string {
  return `sch_auth_lock_${String(username || '').trim().toLowerCase()}`;
}

export function isLocked(state: LockState | null | undefined, now: number): boolean {
  return !!state && state.lockedUntil > now;
}

export function lockMinutesRemaining(state: LockState | null | undefined, now: number): number {
  if (!state || state.lockedUntil <= now) return 0;
  return Math.ceil((state.lockedUntil - now) / 60000);
}

/** Record a failed attempt; the 5th failure starts the lock window. */
export function recordFailure(state: LockState | null | undefined, now: number): LockState {
  const fails = (state?.fails || 0) + 1;
  return {
    fails,
    lockedUntil: fails >= AUTH_MAX_ATTEMPTS ? now + AUTH_LOCK_MS : state?.lockedUntil || 0,
  };
}

export function clearedLockState(): LockState {
  return { fails: 0, lockedUntil: 0 };
}

/** Passwords must not carry leading/trailing spaces (they were silently trimmed). */
export function validateNewPassword(password: string, minLength: number): string | null {
  const raw = String(password ?? '');
  if (raw !== raw.trim()) return 'Password cannot start or end with a space.';
  if (raw.length < minLength) return `Password must be at least ${minLength} characters.`;
  return null;
}
