/**
 * Staff PIN quick-login helpers.
 *
 * The other MBA SoftHub apps (Pharmigo / Shopigo / Restaurant) let staff
 * sign in by tapping their tile and entering a numeric PIN. School ERP
 * only had username+password for staff, so this module carries the pure
 * PIN policy shared by the login screen, Settings and dataService:
 *
 * - A staff PIN is 4-8 digits, never all the same digit and never a
 *   straight ascending/descending run (1234, 4321, 012345 …).
 * - Only a salted hash (utils/secretHash, s256i) is ever stored.
 * - PIN attempts share the password lockout counter (utils/authLockout):
 *   5 failures lock the account for 15 minutes, whichever factor was
 *   being guessed.
 */

import { verifySecret } from './secretHash';
import { isLocked, lockMinutesRemaining, recordFailure, clearedLockState, LockState } from './authLockout';

export const STAFF_PIN_MIN = 4;
export const STAFF_PIN_MAX = 8;

function isSequentialRun(pin: string): boolean {
  if (pin.length < 3) return false;
  let asc = true;
  let desc = true;
  for (let i = 1; i < pin.length; i++) {
    const diff = pin.charCodeAt(i) - pin.charCodeAt(i - 1);
    if (diff !== 1) asc = false;
    if (diff !== -1) desc = false;
  }
  return asc || desc;
}

/** Returns an error message, or null when the PIN is acceptable. */
export function validateStaffPin(pin: string): string | null {
  const raw = String(pin ?? '');
  if (!/^\d+$/.test(raw)) return 'PIN sirf numbers (0-9) par mushtamil ho.';
  if (raw.length < STAFF_PIN_MIN || raw.length > STAFF_PIN_MAX) {
    return `PIN ${STAFF_PIN_MIN} se ${STAFF_PIN_MAX} digits ka ho.`;
  }
  if (/^(\d)\1+$/.test(raw)) return 'PIN ek hi digit dohrata hua na ho (masalan 1111).';
  if (isSequentialRun(raw)) return 'PIN seedha sequence na ho (masalan 1234 ya 4321).';
  return null;
}

export type StaffPinAttemptResult =
  | { ok: true; nextLock: LockState }
  | { ok: false; error: 'no_pin' | 'wrong' | 'locked'; nextLock: LockState; minutesRemaining?: number };

/**
 * Evaluate one PIN login attempt against the stored hash and the
 * account's lockout state. Pure: the caller persists nextLock.
 */
export function evaluateStaffPinAttempt(args: {
  storedPinHash?: string | null;
  pin: string;
  lockState: LockState;
  now: number;
}): StaffPinAttemptResult {
  const { storedPinHash, pin, lockState, now } = args;
  if (isLocked(lockState, now)) {
    return { ok: false, error: 'locked', nextLock: lockState, minutesRemaining: lockMinutesRemaining(lockState, now) };
  }
  const stored = String(storedPinHash || '').trim();
  if (!stored) {
    return { ok: false, error: 'no_pin', nextLock: lockState };
  }
  if (!verifySecret(stored, String(pin || '').trim())) {
    const nextLock = recordFailure(lockState, now);
    if (isLocked(nextLock, now)) {
      return { ok: false, error: 'locked', nextLock, minutesRemaining: lockMinutesRemaining(nextLock, now) };
    }
    return { ok: false, error: 'wrong', nextLock };
  }
  return { ok: true, nextLock: clearedLockState() };
}
