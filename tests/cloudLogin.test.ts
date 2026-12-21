import { describe, it, expect } from 'vitest';
import { classifyVerifyOutcome, verifyErrorMessage, verifyTenantLoginWithRetry } from '../src/utils/cloudLogin';
import { createSerialQueue } from '../src/utils/syncQueue';
import { readFileSync } from 'node:fs';

describe('cloud login verify classification', () => {
  it('authenticated only on 2xx with authenticated flag', () => {
    expect(classifyVerifyOutcome(200, { authenticated: true })).toBe('authenticated');
    expect(classifyVerifyOutcome(200, { authenticated: false })).toBe('rejected');
    expect(classifyVerifyOutcome(401, {})).toBe('rejected');
  });

  it('429 is rate_limited, 5xx and network failure are unreachable — never "invalid password"', () => {
    expect(classifyVerifyOutcome(429, {})).toBe('rate_limited');
    expect(classifyVerifyOutcome(500, {})).toBe('unreachable');
    expect(classifyVerifyOutcome(503, null)).toBe('unreachable');
    expect(classifyVerifyOutcome(null, null)).toBe('unreachable');
  });

  it('error messages distinguish unchecked passwords from wrong passwords', () => {
    expect(verifyErrorMessage('rate_limited', true)).toMatch(/not checked/i);
    expect(verifyErrorMessage('unreachable', true)).toMatch(/not checked/i);
    expect(verifyErrorMessage('rejected', true)).toMatch(/Invalid username/i);
  });

  it('retries once on transient failure, never on definitive rejection', async () => {
    let calls = 0;
    const flaky = async () => {
      calls++;
      return calls === 1
        ? { status: 429, ok: false, json: async () => ({}) }
        : { status: 200, ok: true, json: async () => ({ authenticated: true }) };
    };
    const r = await verifyTenantLoginWithRetry(flaky as any, 'https://x/verify', { domain: 'd', username: 'admin', password: 'p' }, async () => {});
    expect(r.outcome).toBe('authenticated');
    expect(calls).toBe(2);

    let calls2 = 0;
    const rejecting = async () => {
      calls2++;
      return { status: 200, ok: true, json: async () => ({ authenticated: false }) };
    };
    const r2 = await verifyTenantLoginWithRetry(rejecting as any, 'https://x/verify', { domain: 'd', username: 'admin', password: 'p' }, async () => {});
    expect(r2.outcome).toBe('rejected');
    expect(calls2).toBe(1);

    const down = async () => {
      throw new Error('network down');
    };
    const r3 = await verifyTenantLoginWithRetry(down as any, 'https://x/verify', { domain: 'd', username: 'admin', password: 'p' }, async () => {});
    expect(r3.outcome).toBe('unreachable');
  });
});

describe('sync push serialization', () => {
  it('runs same-key tasks in order even when the first is slow', async () => {
    const q = createSerialQueue();
    const order: string[] = [];
    const slow = q.run('settings', async () => {
      await new Promise((r) => setTimeout(r, 30));
      order.push('old');
    });
    const fast = q.run('settings', async () => {
      order.push('new');
    });
    await Promise.all([slow, fast]);
    expect(order).toEqual(['old', 'new']);
  });

  it('a failed task does not block later tasks for the key', async () => {
    const q = createSerialQueue();
    await q.run('settings', async () => {
      throw new Error('boom');
    }).catch(() => {});
    const v = await q.run('settings', async () => 42);
    expect(v).toBe(42);
  });
});

describe('settings sync guards (source contract)', () => {
  const ds = readFileSync(new URL('../src/services/dataService.ts', import.meta.url), 'utf8');
  const login = readFileSync(new URL('../src/components/auth/LoginView.tsx', import.meta.url), 'utf8');

  it('getSettings normalization persists localOnly (no version bump, no cloud push)', () => {
    expect(ds).toMatch(/this\.setStorage\('settings', s, \{ localOnly: true \}\)/);
    expect(ds).toMatch(/legacyCleanupDone: true \}, \{ localOnly: true \}/);
  });

  it('IDB hydration never clobbers a write that landed during load', () => {
    expect(ds).toMatch(/if \(this\.dataCache\.has\(key\)\) return;/);
  });

  it('generic default settings cannot win over real cloud branding on pull', () => {
    expect(ds).toMatch(/localIsGenericDefaults/);
    expect(ds).toMatch(/remoteHasRealBranding/);
  });

  it('login waits for cache hydration and surfaces lockout instead of throwing', () => {
    expect(login).toMatch(/await dataService\.whenReady\(\)/);
    expect(login).toMatch(/verifyTenantLoginWithRetry/);
    expect(login).toMatch(/verifyErrorMessage\(verify\.outcome, isEn\)/);
  });
});
