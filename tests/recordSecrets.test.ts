import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { findAdminCredentialRecord, mergeRecordSecrets, mergeTableRecordSecrets } from '../src/services/recordSecrets';
import { evaluateFinancePinReset } from '../src/services/financeLock';
import { hashSecret, verifySecret, needsRehash } from '../src/utils/secretHash';

/**
 * Live defect (2026-12-20): the Finance PIN reset rejected the
 * VALID admin password 5 times while portal sign-in with the same
 * password succeeded. Root cause: the backend strips credential
 * fields (`password`, …) from every sync payload, and the client
 * cloud pull applied the password-less users table wholesale —
 * wiping the local admin hash that cloud login had just written
 * (sign-in re-writes it each time, so login kept working; the
 * reset check then found no stored hash and rejected).
 */

const ADMIN_PW = 'correct-admin-password';
const adminHash = hashSecret(ADMIN_PW);

// Shape the backend actually returns for users after
// stripCredentials: no `password` key at all.
function cloudAdminRecord(over: Record<string, any> = {}) {
  return {
    id: 1,
    username: 'admin',
    role: 'admin',
    fullName: 'School Administrator',
    title: 'PRINCIPAL',
    twoFactorEnabled: false,
    ...over,
  };
}

describe('cloud pull secret preservation (users/teachers/students)', () => {
  it('backend-stripped admin record keeps the local s256i hash, which then verifies', () => {
    const local = [{ ...cloudAdminRecord(), password: adminHash }];
    const pulled = mergeTableRecordSecrets([cloudAdminRecord()], local);
    expect(pulled[0].password).toBe(adminHash);
    expect(verifySecret(pulled[0].password, ADMIN_PW)).toBe(true);
    expect(verifySecret(pulled[0].password, 'wrong-password')).toBe(false);
  });

  it('blank or redacted incoming secrets keep the local value', () => {
    const local = [{ ...cloudAdminRecord(), password: adminHash }];
    for (const incomingPw of ['', '***REDACTED***', undefined]) {
      const pulled = mergeTableRecordSecrets([{ ...cloudAdminRecord(), password: incomingPw }], local);
      expect(pulled[0].password).toBe(adminHash);
    }
  });

  it('a real new secret in the incoming copy still wins', () => {
    const newHash = hashSecret('rotated-password');
    const local = [{ ...cloudAdminRecord(), password: adminHash }];
    const pulled = mergeTableRecordSecrets([{ ...cloudAdminRecord(), password: newHash }], local);
    expect(pulled[0].password).toBe(newHash);
    expect(verifySecret(pulled[0].password, 'rotated-password')).toBe(true);
  });

  it('legacy plaintext stored password survives the pull and verifies (login migration parity)', () => {
    const local = [{ ...cloudAdminRecord(), password: 'legacy-plain-pw' }];
    const pulled = mergeTableRecordSecrets([cloudAdminRecord()], local);
    expect(pulled[0].password).toBe('legacy-plain-pw');
    expect(verifySecret(pulled[0].password, 'legacy-plain-pw')).toBe(true);
    expect(needsRehash(pulled[0].password)).toBe(true);
  });

  it('matches by username when cloud ids drifted (re-seeded copy)', () => {
    const local = [{ ...cloudAdminRecord(), password: adminHash }];
    const pulled = mergeTableRecordSecrets([cloudAdminRecord({ id: 99 })], local);
    expect(pulled[0].password).toBe(adminHash);
  });

  it('non-secret fields come from the incoming record; new records pass through', () => {
    const local = [{ ...cloudAdminRecord(), password: adminHash, fullName: 'Old Name' }];
    const pulled = mergeTableRecordSecrets(
      [cloudAdminRecord({ fullName: 'New Name' }), { id: 7, username: 'teacher9', role: 'teacher' }],
      local
    );
    expect(pulled[0].fullName).toBe('New Name');
    expect(pulled[0].password).toBe(adminHash);
    expect(pulled[1].password).toBeUndefined();
  });

  it('student portalPin redaction merges back to the local hash', () => {
    const pinHash = hashSecret('4321');
    const local = [{ id: 24, admissionNo: 'STD-0001', portalPin: pinHash }];
    const pulled = mergeTableRecordSecrets([{ id: 24, admissionNo: 'STD-0001', portalPin: '***REDACTED***' }], local);
    expect(pulled[0].portalPin).toBe(pinHash);
  });

  it('mergeRecordSecrets preserves nested redacted values (restore semantics)', () => {
    const merged = mergeRecordSecrets(
      { id: 1, password: '***REDACTED***', meta: { token: '***REDACTED***', keep: 'x' } },
      { id: 1, password: adminHash, meta: { token: 'tok', keep: 'y' } }
    );
    expect(merged.password).toBe(adminHash);
    expect(merged.meta.token).toBe('tok');
    expect(merged.meta.keep).toBe('x');
  });
});

describe('findAdminCredentialRecord (login-parity lookup)', () => {
  const users = [
    { id: 5, username: 'teacher1', role: 'teacher', password: hashSecret('t-pw') },
    { ...cloudAdminRecord(), password: adminHash },
  ];

  it('finds the admin by session id', () => {
    expect(findAdminCredentialRecord(users, { id: 1, username: 'admin', role: 'admin' })?.password).toBe(adminHash);
  });

  it('finds the admin by username when the session id drifted', () => {
    expect(findAdminCredentialRecord(users, { id: 777, username: 'Admin', role: 'admin' })?.password).toBe(adminHash);
  });

  it('falls back to the tenant admin record for an admin session', () => {
    expect(findAdminCredentialRecord(users, { id: 777, username: 'renamed', role: 'admin' })?.password).toBe(adminHash);
  });

  it('never resolves for non-admin sessions', () => {
    expect(findAdminCredentialRecord(users, { id: 5, username: 'teacher1', role: 'teacher' })).toBeNull();
    expect(findAdminCredentialRecord(users, null)).toBeNull();
  });
});

describe('PIN reset end-to-end shapes (live regression)', () => {
  it('s256i stored admin password verifies; wrong password rejects', () => {
    const ok = evaluateFinancePinReset({
      role: 'admin', storedAdminPassword: adminHash, adminPassword: ADMIN_PW, newPin: '9753', confirmPin: '9753',
    });
    expect(ok.ok).toBe(true);
    const bad = evaluateFinancePinReset({
      role: 'admin', storedAdminPassword: adminHash, adminPassword: 'nope-nope', newPin: '9753', confirmPin: '9753',
    });
    expect(bad).toEqual({ ok: false, error: 'admin_password_wrong' });
  });

  it('legacy plaintext stored admin password verifies', () => {
    const ok = evaluateFinancePinReset({
      role: 'admin', storedAdminPassword: 'legacy-plain-pw', adminPassword: 'legacy-plain-pw', newPin: '9753', confirmPin: '9753',
    });
    expect(ok.ok).toBe(true);
  });

  it('the live failure shape: pulled (stripped) record alone rejects, merged record accepts', () => {
    const stripped = cloudAdminRecord();
    const rejected = evaluateFinancePinReset({
      role: 'admin', storedAdminPassword: (stripped as any).password, adminPassword: ADMIN_PW, newPin: '9753', confirmPin: '9753',
    });
    expect(rejected).toEqual({ ok: false, error: 'admin_password_wrong' });

    const local = [{ ...cloudAdminRecord(), password: adminHash }];
    const merged = mergeTableRecordSecrets([stripped], local);
    const record = findAdminCredentialRecord(merged, { id: 1, username: 'admin', role: 'admin' });
    const accepted = evaluateFinancePinReset({
      role: 'admin', storedAdminPassword: record?.password, adminPassword: ADMIN_PW, newPin: '9753', confirmPin: '9753',
    });
    expect(accepted.ok).toBe(true);
  });
});

describe('wiring (source assertions)', () => {
  const ds = readFileSync('src/services/dataService.ts', 'utf8');
  const sv = readFileSync('src/components/settings/SettingsView.tsx', 'utf8');

  it('cloud pull preserves record secrets for users/teachers/students', () => {
    expect(ds).toContain("['users', 'teachers', 'students'].includes(k)");
    expect(ds).toContain('mergeTableRecordSecrets(remoteTables[k], this.dataCache.get(k))');
  });

  it('resetFinancialPin uses the login-parity lookup and upgrades legacy hashes', () => {
    const body = ds.slice(ds.indexOf('resetFinancialPin('), ds.indexOf('// Students', ds.indexOf('resetFinancialPin(')));
    expect(body).toContain('findAdminCredentialRecord(users, current)');
    expect(body).toContain('needsRehash(adminRecord.password)');
    expect(body).toContain("addAuditLog(");
    expect(body).toContain("'Finance PIN Reset'");
  });

  it('restore reuses the shared secret merge', () => {
    expect(ds).toContain('mergeTableRecordSecrets(incoming, curArr)');
  });

  it('Settings shows a read-only Audit Log list (entries, not just a count)', () => {
    expect(sv).toContain('data-testid="audit-log-list"');
    expect(sv).toContain('auditLogEntries');
    expect(sv).toContain('refreshAuditLogEntries()');
  });
});
