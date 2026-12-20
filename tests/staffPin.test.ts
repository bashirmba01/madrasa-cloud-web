import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { validateStaffPin, evaluateStaffPinAttempt } from '../src/utils/staffPin';
import { hashSecret, verifySecret, isHashedSecret } from '../src/utils/secretHash';
import { clearedLockState, recordFailure, AUTH_LOCK_MS } from '../src/utils/authLockout';
import { mergeTableRecordSecrets, SECRET_RECORD_KEYS } from '../src/services/recordSecrets';

describe('staff PIN validation', () => {
  it('accepts 4-8 digit non-trivial PINs', () => {
    expect(validateStaffPin('9753')).toBeNull();
    expect(validateStaffPin('482916')).toBeNull();
    expect(validateStaffPin('97531864')).toBeNull();
    expect(validateStaffPin('1029')).toBeNull();
  });

  it('rejects short, long, non-numeric, repeated and sequential PINs', () => {
    expect(validateStaffPin('123')).not.toBeNull();
    expect(validateStaffPin('123456789')).not.toBeNull();
    expect(validateStaffPin('12ab')).not.toBeNull();
    expect(validateStaffPin('')).not.toBeNull();
    expect(validateStaffPin('1111')).not.toBeNull();
    expect(validateStaffPin('000000')).not.toBeNull();
    expect(validateStaffPin('1234')).not.toBeNull();
    expect(validateStaffPin('4321')).not.toBeNull();
    expect(validateStaffPin('012345')).not.toBeNull();
    expect(validateStaffPin('98765')).not.toBeNull();
  });
});

describe('staff PIN login attempts', () => {
  const pinHash = hashSecret('9753');
  const now = 1_700_000_000_000;

  it('correct PIN verifies against the salted hash and clears the lock', () => {
    const dirty = recordFailure(recordFailure(clearedLockState(), now), now);
    const res = evaluateStaffPinAttempt({ storedPinHash: pinHash, pin: '9753', lockState: dirty, now });
    expect(res.ok).toBe(true);
    expect(res.nextLock).toEqual(clearedLockState());
    // The stored value is a hash, never the PIN itself.
    expect(isHashedSecret(pinHash)).toBe(true);
    expect(pinHash).not.toContain('9753');
    expect(verifySecret(pinHash, '9753')).toBe(true);
  });

  it('wrong PIN is rejected and counts toward the lockout', () => {
    const res = evaluateStaffPinAttempt({ storedPinHash: pinHash, pin: '9754', lockState: clearedLockState(), now });
    expect(res).toMatchObject({ ok: false, error: 'wrong' });
    expect(res.nextLock.fails).toBe(1);
  });

  it('5th wrong PIN locks for 15 minutes; even the right PIN is refused while locked', () => {
    let lock = clearedLockState();
    let res = evaluateStaffPinAttempt({ storedPinHash: pinHash, pin: '0001', lockState: lock, now });
    for (let i = 0; i < 4; i++) {
      lock = res.nextLock;
      res = evaluateStaffPinAttempt({ storedPinHash: pinHash, pin: '0001', lockState: lock, now });
    }
    expect(res).toMatchObject({ ok: false, error: 'locked' });
    expect(res.nextLock.lockedUntil).toBe(now + AUTH_LOCK_MS);
    const during = evaluateStaffPinAttempt({ storedPinHash: pinHash, pin: '9753', lockState: res.nextLock, now: now + 60_000 });
    expect(during).toMatchObject({ ok: false, error: 'locked', minutesRemaining: 14 });
    const after = evaluateStaffPinAttempt({ storedPinHash: pinHash, pin: '9753', lockState: res.nextLock, now: now + AUTH_LOCK_MS + 1 });
    expect(after.ok).toBe(true);
  });

  it('no PIN set means PIN login is unavailable (not a failure count)', () => {
    const res = evaluateStaffPinAttempt({ storedPinHash: '', pin: '9753', lockState: clearedLockState(), now });
    expect(res).toMatchObject({ ok: false, error: 'no_pin' });
    expect(res.nextLock.fails).toBe(0);
  });
});

describe('staff PIN secrecy (sync / backup)', () => {
  it('pinHash is a protected record secret across cloud pulls and restores', () => {
    expect(SECRET_RECORD_KEYS).toContain('pinHash');
    const pinHash = hashSecret('9753');
    const local = [{ id: 1, username: 'admin', pinHash }];
    // Cloud copy arrives without the hash (backend strips credentials):
    const pulled = mergeTableRecordSecrets([{ id: 1, username: 'admin' }], local);
    expect(pulled[0].pinHash).toBe(pinHash);
    // Redacted backup copy merges back to the local hash:
    const restored = mergeTableRecordSecrets([{ id: 1, username: 'admin', pinHash: '***REDACTED***' }], local);
    expect(restored[0].pinHash).toBe(pinHash);
    // A real new hash from the incoming copy still wins:
    const rotated = hashSecret('8642');
    const updated = mergeTableRecordSecrets([{ id: 1, username: 'admin', pinHash: rotated }], local);
    expect(updated[0].pinHash).toBe(rotated);
  });

  it('backup export redacts pinHash and restore clears an unmergeable redacted pinHash', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).toContain("pinHash: tc.pinHash ? '***REDACTED***' : undefined");
    const ds = readFileSync('src/services/dataService.ts', 'utf8');
    expect(ds).toContain('if (isRedacted(rec.pinHash))');
    expect(ds).toContain("rec.pinHash = ''");
  });

  it('session records never carry the PIN hash', () => {
    const ds = readFileSync('src/services/dataService.ts', 'utf8');
    expect(ds).toContain("{ ...user, password: '', pinHash: undefined, tenantSlug: getTenantSlug()");
    expect(ds).toContain("return { ...found, password: '', pinHash: undefined };");
  });
});

describe('staff PIN wiring', () => {
  it('dataService: admin-only set/clear, hashed storage, audit log, shared lockout', () => {
    const ds = readFileSync('src/services/dataService.ts', 'utf8');
    expect(ds).toContain('setStaffPin(targetUsername: string, pin: string)');
    expect(ds).toContain("if (!actor || actor.role !== 'admin')");
    expect(ds).toContain('users[idx].pinHash = hashed;');
    expect(ds).toContain('teachers[tIdx].pinHash = hashed;');
    expect(ds).toContain("this.addAuditLog('Staff PIN Set'");
    expect(ds).toContain("this.addAuditLog('Staff PIN Removed'");
    expect(ds).toContain('loginWithPin(username: string, pin: string)');
    expect(ds).toContain('evaluateStaffPinAttempt({ storedPinHash, pin: candidate, lockState: readLock(), now: Date.now() })');
    // Candidates expose tile data only, never the hash:
    expect(ds).toContain('getStaffPinCandidates()');
  });

  it('login screen: PIN tab with tiles, keypad, dots and Roman Urdu labels', () => {
    const lv = readFileSync('src/components/auth/LoginView.tsx', 'utf8');
    expect(lv).toContain("'PIN Se Login Karen'");
    expect(lv).toContain('dataService.loginWithPin(selectedPinUser.username, pinEntry)');
    expect(lv).toContain('dataService.getStaffPinCandidates()');
    expect(lv).toContain('aria-label="PIN keypad"');
    expect(lv).toContain('completeStaffLogin(user)');
    // Password login path is unchanged:
    expect(lv).toContain('dataService.authenticate(username.trim(), password.trim())');
  });

  it('settings: Staff PIN Login card with set/reset/remove (admin-gated screen)', () => {
    const sv = readFileSync('src/components/settings/SettingsView.tsx', 'utf8');
    expect(sv).toContain('Staff PIN Login');
    expect(sv).toContain('dataService.setStaffPin(username, pin)');
    expect(sv).toContain('dataService.clearStaffPin(username)');
    expect(sv).toContain('dataService.getStaffPinStatus()');
  });
});

describe('blank transition fix (hooks order)', () => {
  it('App declares every hook before the auth-gate early returns', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    const gateIdx = app.indexOf('// Auth Gate: Require login if not authenticated');
    expect(gateIdx).toBeGreaterThan(0);
    const afterGate = app.slice(gateIdx);
    // No hook calls may appear after the early returns: a hook below
    // them changes the hook count when currentUser flips and React
    // crashes to a blank screen until reload.
    expect(afterGate).not.toMatch(/use(State|Effect|Memo|Callback|Ref|Context)\s*\(/);
    // The campus selection state lives with the top-level state:
    expect(app.indexOf('const [selectedCampusId, setSelectedCampusId]')).toBeLessThan(gateIdx);
  });

  it('App renders a skeleton while the local database hydrates', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).toContain('dataService.isCacheReady()');
    expect(app).toContain("window.addEventListener('madrasa_db_ready', onReady)");
    expect(app).toContain('if (!dbReady)');
    expect(app).toContain('<ViewSkeleton />');
  });
});
