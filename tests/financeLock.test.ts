import { describe, it, expect } from 'vitest';
import {
  financeGateState,
  financeSessionStamp,
  financeUnlockUntil,
  isFinanceUnlocked,
  lockFinance,
  maskMoney,
  readFinanceUnlockSession,
  readFinanceUnlockUntil,
  unlockFinance,
  writeFinanceUnlockUntil,
  FINANCE_UNLOCK_WINDOW_MS,
} from '../src/services/financeLock';
import { readFileSync } from 'node:fs';

describe('finance PIN gate', () => {
  it('no PIN set -> setup; PIN set + no unlock -> locked; unlock window -> unlocked; expiry -> locked', () => {
    const now = 1_700_000_000_000;
    expect(financeGateState({ hasPin: false, unlockedUntil: null, now })).toBe('setup');
    expect(financeGateState({ hasPin: true, unlockedUntil: null, now })).toBe('locked');
    const until = financeUnlockUntil(now);
    expect(until - now).toBe(FINANCE_UNLOCK_WINDOW_MS);
    expect(financeGateState({ hasPin: true, unlockedUntil: until, now: now + 1000 })).toBe('unlocked');
    expect(financeGateState({ hasPin: true, unlockedUntil: until, now: until + 1 })).toBe('locked');
    expect(isFinanceUnlocked(until, until)).toBe(false);
  });

  it('unlock persists through storage round-trip and clears on lock', () => {
    const store = new Map<string, string>();
    const fake = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    };
    writeFinanceUnlockUntil(123456, fake);
    expect(readFinanceUnlockUntil(fake)).toBe(123456);
    writeFinanceUnlockUntil(null, fake);
    expect(readFinanceUnlockUntil(fake)).toBeNull();
  });

  it('unlock -> logout -> login -> locked (unlock is bound to its login session)', () => {
    const store = new Map<string, string>();
    const fake = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    };
    const now = 1_700_000_000_000;
    const sessionA = financeSessionStamp({ tenantSlug: 'jinn-qa', username: 'admin', sessionIssuedAt: now });
    const sessionB = financeSessionStamp({ tenantSlug: 'jinn-qa', username: 'admin', sessionIssuedAt: now + 60_000 });
    expect(sessionA).not.toBe(sessionB);
    expect(financeSessionStamp(null)).toBeNull();
    expect(financeSessionStamp({ username: 'admin' })).toBeNull();

    const gate = (sessionStamp: string | null, at: number) =>
      financeGateState({
        hasPin: true,
        unlockedUntil: readFinanceUnlockUntil(fake),
        unlockStamp: readFinanceUnlockSession(fake),
        sessionStamp,
        now: at,
      });

    // Login session A unlocks: figures open for A only.
    unlockFinance(now, sessionA, fake);
    expect(gate(sessionA, now + 1000)).toBe('unlocked');
    // Even before any explicit lock, a different login session (fresh
    // login / account switch / tenant switch) must not inherit it.
    expect(gate(sessionB, now + 1000)).toBe('locked');
    expect(gate(null, now + 1000)).toBe('locked');

    // Logout clears the unlock outright.
    lockFinance(fake);
    expect(readFinanceUnlockUntil(fake)).toBeNull();
    expect(readFinanceUnlockSession(fake)).toBeNull();
    expect(gate(sessionA, now + 2000)).toBe('locked');

    // Fresh login (session B) starts locked; unlocking B opens B only,
    // and the 15-minute window still expires within the session.
    expect(gate(sessionB, now + 3000)).toBe('locked');
    unlockFinance(now + 3000, sessionB, fake);
    expect(gate(sessionB, now + 4000)).toBe('unlocked');
    expect(gate(sessionA, now + 4000)).toBe('locked');
    expect(gate(sessionB, now + 3000 + FINANCE_UNLOCK_WINDOW_MS + 1)).toBe('locked');
  });

  it('logout, session lock, account switch and fresh login all re-lock finance figures', () => {
    const ds = readFileSync('src/services/dataService.ts', 'utf8');
    const bodyOf = (marker: string) => {
      const i = ds.indexOf(marker);
      expect(i).toBeGreaterThan(-1);
      return ds.slice(i, i + 900);
    };
    expect(bodyOf('logout(): void {')).toContain('lockFinance()');
    expect(bodyOf('private lockSession(u: User): null {')).toContain('lockFinance()');
    expect(bodyOf('switchUser(newRole: Role, password: string): User | null {')).toContain('lockFinance()');
    expect(bodyOf('confirmLogin(user: User): void {')).toContain('lockFinance()');
    expect(ds).toContain('getFinanceSessionStamp()');
    // Gate + Dashboard bind unlocks to the current login session.
    const gate = readFileSync('src/components/common/FinancePinGate.tsx', 'utf8');
    expect(gate).toContain('sessionStamp: dataService.getFinanceSessionStamp()');
    expect(gate).toContain('unlockFinance(Date.now(), dataService.getFinanceSessionStamp())');
    const dash = readFileSync('src/components/dashboard/DashboardView.tsx', 'utf8');
    expect(dash).toContain('unlockFinance(Date.now(), dataService.getFinanceSessionStamp())');
  });

  it('masks money while locked', () => {
    expect(maskMoney(true, 'Rs 14,750')).toBe('Rs ••••');
    expect(maskMoney(false, 'Rs 14,750')).toBe('Rs 14,750');
  });

  it('App gates Accounts, Salaries, Reports and Family Accounts behind the PIN', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    for (const title of ['Accounts & Ledger', 'Salaries', 'Reports', 'Family Accounts']) {
      expect(app).toContain(`<FinancePinGate title="${title}">`);
    }
    const dash = readFileSync('src/components/dashboard/DashboardView.tsx', 'utf8');
    // Class-wise dues amounts masked while locked
    expect(dash).toContain("display: isAmountsVisible ? formatCurrency(value) : 'Rs ••••'");
    // Dashboard lock is the shared finance lock, not a local toggle
    expect(dash).toContain('useFinanceLock');
  });
});
