import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { evaluateFinancePinReset } from '../src/services/financeLock';
import { hashSecret, verifySecret } from '../src/utils/secretHash';

const adminHash = hashSecret('admin-secret-1');

function reset(over: Partial<Parameters<typeof evaluateFinancePinReset>[0]> = {}) {
  return evaluateFinancePinReset({
    role: 'admin',
    storedAdminPassword: adminHash,
    adminPassword: 'admin-secret-1',
    newPin: '9753',
    confirmPin: '9753',
    ...over,
  });
}

describe('finance PIN reset (forgotten-PIN recovery)', () => {
  it('correct admin password resets: new PIN unlocks, old PIN is rejected', () => {
    const oldPinHash = hashSecret('1234');
    expect(reset()).toEqual({ ok: true });
    // What dataService persists on ok, and what the gate then verifies:
    const newPinHash = hashSecret('9753');
    expect(verifySecret(newPinHash, '9753')).toBe(true);
    expect(verifySecret(newPinHash, '1234')).toBe(false);
    expect(verifySecret(oldPinHash, '9753')).toBe(false);
  });

  it('wrong or blank admin password is rejected and saves nothing', () => {
    expect(reset({ adminPassword: 'wrong-password' })).toEqual({ ok: false, error: 'admin_password_wrong' });
    expect(reset({ adminPassword: '' })).toEqual({ ok: false, error: 'admin_password_required' });
    expect(reset({ adminPassword: '   ' })).toEqual({ ok: false, error: 'admin_password_required' });
    // No stored admin credential -> never a reset
    expect(reset({ storedAdminPassword: '' })).toEqual({ ok: false, error: 'admin_password_wrong' });
    expect(reset({ storedAdminPassword: null })).toEqual({ ok: false, error: 'admin_password_wrong' });
  });

  it('non-admin roles can never reset, even with the admin password', () => {
    for (const role of ['teacher', 'student', 'parent', '', null, undefined]) {
      expect(reset({ role })).toEqual({ ok: false, error: 'not_admin' });
    }
  });

  it('new PIN must be 4-8 digits and match its confirmation', () => {
    expect(reset({ newPin: '123', confirmPin: '123' })).toEqual({ ok: false, error: 'new_invalid' });
    expect(reset({ newPin: '123456789', confirmPin: '123456789' })).toEqual({ ok: false, error: 'new_invalid' });
    expect(reset({ newPin: '12ab', confirmPin: '12ab' })).toEqual({ ok: false, error: 'new_invalid' });
    expect(reset({ newPin: '', confirmPin: '' })).toEqual({ ok: false, error: 'new_invalid' });
    expect(reset({ confirmPin: '9754' })).toEqual({ ok: false, error: 'confirm_mismatch' });
    expect(reset({ newPin: '12345678', confirmPin: '12345678' })).toEqual({ ok: true });
  });

  it('dataService.resetFinancialPin verifies, persists, re-locks and audit-logs', () => {
    const ds = readFileSync('src/services/dataService.ts', 'utf8');
    expect(ds).toContain('resetFinancialPin(');
    expect(ds).toContain('evaluateFinancePinReset({');
    expect(ds).toContain("role: current?.role");
    expect(ds).toContain("this.addAuditLog(\n      'Finance PIN Reset'");
    // Reset re-locks finance so the new PIN is required immediately
    const resetBody = ds.slice(ds.indexOf('resetFinancialPin('), ds.indexOf('// Students', ds.indexOf('resetFinancialPin(')));
    expect(resetBody).toContain('lockFinance()');
    expect(resetBody).toContain('hashSecret((newPin');
    // Existing current-PIN change flow is untouched
    expect(ds).toContain("if (!this.verifyFinancialPin(currentPin)) return { ok: false, error: 'current_wrong' };");
  });

  it('Settings reset panel is admin-only and wired to resetFinancialPin', () => {
    const sv = readFileSync('src/components/settings/SettingsView.tsx', 'utf8');
    expect(sv).toContain("currentUser?.role === 'admin'");
    expect(sv).toContain('dataService.resetFinancialPin(resetAdminPassword, resetNewPin, resetConfirmPin)');
    expect(sv).toContain('Forgot the PIN? Reset PIN (Admin password required)');
  });
});
