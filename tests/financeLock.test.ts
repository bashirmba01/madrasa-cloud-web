import { describe, it, expect } from 'vitest';
import {
  financeGateState,
  financeUnlockUntil,
  isFinanceUnlocked,
  maskMoney,
  readFinanceUnlockUntil,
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
