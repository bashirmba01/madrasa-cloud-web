import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  classifyKey,
  isSameDomain,
  needsDomain,
  normalizeDomain,
  resolveLicenseKey,
  serverMessage,
  shopFoundConfirmText,
  tenantSwitchUrl,
} from '../src/utils/keyResolve';
import { classifyVerifyOutcome, verifyTenantLoginWithRetry } from '../src/utils/cloudLogin';

describe('key classification (license = domain optional, recovery = domain lazmi)', () => {
  it('classifies MBA-SAAS / MBA-REC / email / other', () => {
    expect(classifyKey('MBA-SAAS-SCH-XXXX')).toBe('license');
    expect(classifyKey(' mba-rec-xxxx ')).toBe('recovery');
    expect(classifyKey('admin@example.com')).toBe('email');
    expect(classifyKey('kuch-bhi')).toBe('other');
    expect(classifyKey('')).toBe('other');
  });

  it('normalizes and compares domains', () => {
    expect(normalizeDomain('https://Dukan.MbaSoftHub.com/login')).toBe('dukan.mbasofthub.com');
    expect(isSameDomain('dukan.mbasofthub.com', 'https://DUKAN.mbasofthub.com/')).toBe(true);
    expect(isSameDomain('dukan.mbasofthub.com', 'doosri.mbasofthub.com')).toBe(false);
    expect(isSameDomain('', 'dukan.mbasofthub.com')).toBe(false);
  });
});

describe('resolve-key flow', () => {
  it('found: shop name + domain for the confirm box', async () => {
    const fetchFn = async (_url: string, init: any) => {
      const body = JSON.parse(init.body);
      expect(body.productCode).toBe('SCH');
      expect(body.key).toBe('MBA-SAAS-SCH-TEST');
      expect(body.domain).toBeUndefined();
      return {
        status: 200,
        ok: true,
        json: async () => ({ ok: true, found: true, domain: 'sahi-dukan.mbasofthub.com', shopName: 'Sahi Dukan', status: 'active' }),
      };
    };
    const shop = await resolveLicenseKey(fetchFn as any, 'https://api.example/api/saas/resolve-key', 'mba-saas-sch-test', 'SCH');
    expect(shop.found).toBe(true);
    expect(shop.domain).toBe('sahi-dukan.mbasofthub.com');
    expect(shopFoundConfirmText(shop, 'ghalat-dukan.mbasofthub.com')).toContain('Shop mil gayi: Sahi Dukan');
    expect(shopFoundConfirmText(shop, 'ghalat-dukan.mbasofthub.com')).toContain('Aage barhein?');
  });

  it('not found: server Roman Urdu message passes through, no shop leaked', async () => {
    const fetchFn = async () => ({
      status: 404,
      ok: false,
      json: async () => ({ ok: false, found: false, message: 'Ye key kisi shop ko issue nahi hui — dobara check karein.' }),
    });
    const shop = await resolveLicenseKey(fetchFn as any, 'https://x/resolve-key', 'MBA-SAAS-SCH-XXXX', 'SCH');
    expect(shop.found).toBe(false);
    expect(shop.unreachable).toBe(false);
    expect(shop.domain).toBeUndefined();
    expect(shop.message).toContain('issue nahi hui');
  });

  it('network failure is unreachable (caller may still try activate, server auto-detects)', async () => {
    const fetchFn = async () => { throw new Error('down'); };
    const shop = await resolveLicenseKey(fetchFn as any, 'https://x/resolve-key', 'MBA-SAAS-SCH-XXXX', 'SCH');
    expect(shop.found).toBe(false);
    expect(shop.unreachable).toBe(true);
    expect(shop.message).toContain('rabta nahi ho saka');
  });
});

describe('server message + needsDomain', () => {
  it('server Roman Urdu message wins over fallback; no English generic', () => {
    expect(serverMessage({ message: 'Domain lazmi hai.' }, 'fallback')).toBe('Domain lazmi hai.');
    expect(serverMessage({}, 'Key verify nahi ho saki.')).toBe('Key verify nahi ho saki.');
    expect(serverMessage(null, 'Key verify nahi ho saki.')).not.toMatch(/failed/i);
  });

  it('needsDomain detection', () => {
    expect(needsDomain({ needsDomain: true })).toBe(true);
    expect(needsDomain({ needsDomain: false })).toBe(false);
    expect(needsDomain(null)).toBe(false);
  });

  it('tenant switch URL sets ?tenant= and keeps other params', () => {
    const u = tenantSwitchUrl('https://ghalat.mbasofthub.com/?x=1', 'Sahi-Dukan.mbasofthub.com');
    expect(u).toContain('tenant=sahi-dukan.mbasofthub.com');
    expect(u).toContain('x=1');
  });
});

describe('login domain-optional outcomes', () => {
  it('needsDomain is its own outcome, never "invalid password"', () => {
    expect(classifyVerifyOutcome(200, { needsDomain: true, message: 'domain likhein' })).toBe('needs_domain');
    expect(classifyVerifyOutcome(400, { needsDomain: true })).toBe('needs_domain');
    expect(classifyVerifyOutcome(200, { authenticated: true, domain: 'a.mbasofthub.com' })).toBe('authenticated');
  });

  it('needs_domain is definitive — no retry', async () => {
    let calls = 0;
    const fetchFn = async () => {
      calls++;
      return { status: 200, ok: true, json: async () => ({ needsDomain: true, message: 'domain likhein' }) };
    };
    const r = await verifyTenantLoginWithRetry(fetchFn as any, 'https://x/verify', { username: 'admin', password: 'p', productCode: 'SCH' }, async () => {});
    expect(r.outcome).toBe('needs_domain');
    expect(calls).toBe(1);
  });
});

describe('source contract: no wrong-domain dead ends', () => {
  const svc = readFileSync(new URL('../src/services/saasSubscriptionService.ts', import.meta.url), 'utf8');
  const login = readFileSync(new URL('../src/components/auth/LoginView.tsx', import.meta.url), 'utf8');
  const lock = readFileSync(new URL('../src/components/auth/SaasSubscriptionLockScreen.tsx', import.meta.url), 'utf8');

  it('activate/verify omit domain for license keys (server auto-detect)', () => {
    expect(svc).toContain('/api/saas/resolve-key');
    expect(svc).toContain("...(domain ? { domain } : {})");
    expect(svc).not.toContain('Verification failed. Please check');
    expect(svc).not.toContain('License key could not be verified');
  });

  it('login asks domain only on needsDomain and switches to resolved shop', () => {
    expect(login).toContain("verify.outcome === 'needs_domain'");
    expect(login).toContain('showLoginDomain');
    expect(login).toContain('switchToTenantDomain(verify.data.domain');
    expect(login).toContain("productCode: 'SCH'");
  });

  it('recovery: license confirm box + recovery domain lazmi hint', () => {
    expect(login).toContain('shopFoundConfirmText(pendingResolve.shop');
    expect(login).toContain('Recovery Key ke liye apni shop ka domain lazmi likhein');
    expect(lock).toContain('Shop mil gayi');
    expect(lock).toContain('Domain likhne ki zaroorat nahi');
  });
});
