import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const read = (p: string) => readFileSync(join(process.cwd(), 'src', p), 'utf8');

// 2026-12-26: start-trial / password-reset discarded the one-time
// recoveryKey and entered the app, stranding the admin. The key must
// be shown on a checkbox-gated screen before unlock/login, and
// Settings must offer hash-only rotation via re-entry.
describe('recovery key gate', () => {
  it('gate blocks proceed until save checkbox ticked', () => {
    const gate = read('components/auth/RecoveryKeyGate.tsx');
    expect(gate).toContain('data-testid="recovery-key-saved"');
    expect(gate).toContain('disabled={!saved}');
    expect(gate).toContain('Maine key save kar li hai');
    expect(gate).toContain('Ye key dobara nahi dikhegi');
    expect(gate).toContain('Nayi Recovery Key Banayein');
  });

  it('start-trial returns key and defers unlock sync', () => {
    const svc = read('services/saasSubscriptionService.ts');
    expect(svc).toContain('recoveryKey: data.recoveryKey || undefined');
    expect(svc).toContain('this.recoveryGatePending = true');
    expect(svc).toContain('if (this.recoveryGatePending) return { online: true, updated: false }');
    expect(svc).toContain('/api/saas/rotate-recovery-key');
    const lock = read('components/auth/SaasSubscriptionLockScreen.tsx');
    expect(lock).toContain('setPendingRecoveryKey(res.recoveryKey)');
    expect(lock).toContain('clearRecoveryGate()');
  });

  it('reset captures rotated key before returning to login', () => {
    const login = read('components/auth/LoginView.tsx');
    expect(login).toContain('updatePasswordWithRecovery');
    expect(login).toContain('cloudRes.recoveryKey');
    expect(login).toContain('pendingRecoveryKey');
  });

  it('settings card is admin-only and rotates via service', () => {
    const settings = read('components/settings/SettingsView.tsx');
    expect(settings).toContain('RecoveryKeySettingsCard');
    expect(settings).toContain("isAdmin={currentUser?.role === 'admin'}");
    expect(settings).toContain('rotateRecoveryKey(u, p)');
  });
});
