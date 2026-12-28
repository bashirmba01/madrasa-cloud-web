/**
 * License / recovery key resolution helpers (2026-12-28 defect fix).
 *
 * A client typed the CORRECT license key on the WRONG shop domain and
 * got "key ghalat hai" — the key was fine, the domain was not. The
 * backend now resolves a license key to its own shop
 * (POST /api/saas/resolve-key) and auto-detects the shop on
 * activate-key / verify-recovery / verify-tenant-login when the
 * domain is omitted or wrong. These pure helpers classify the typed
 * key, call resolve-key, surface the server's Roman Urdu message and
 * build the tenant-switch URL so the UI can confirm
 * "Shop mil gayi: X — aage barhein?" before acting.
 */

export type KeyKind = 'license' | 'recovery' | 'email' | 'other';

/** MBA-SAAS-… = license key (domain optional, auto-detect).
 *  MBA-REC-…  = one-time recovery key (domain lazmi / required). */
export function classifyKey(input: string): KeyKind {
  const v = String(input || '').trim().toUpperCase();
  if (!v) return 'other';
  if (v.startsWith('MBA-SAAS-')) return 'license';
  if (v.startsWith('MBA-REC-')) return 'recovery';
  if (v.includes('@')) return 'email';
  return 'other';
}

export function normalizeDomain(input: string | null | undefined): string {
  return String(input || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .split(':')[0];
}

export function isSameDomain(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = normalizeDomain(a);
  const nb = normalizeDomain(b);
  return !!na && !!nb && na === nb;
}

/** Server ka Roman Urdu message pehle; angrezi generic "Failed" kabhi nahi. */
export function serverMessage(data: any, fallbackRomanUrdu: string): string {
  const m = data && typeof data.message === 'string' ? data.message.trim() : '';
  return m || fallbackRomanUrdu;
}

export function needsDomain(data: any): boolean {
  return !!(data && data.needsDomain === true);
}

export interface ResolvedShop {
  found: boolean;
  /** true when resolve-key could not be reached (network / 5xx) — the
   *  caller may still try activate/verify, the server auto-detects. */
  unreachable: boolean;
  domain?: string;
  shopName?: string;
  status?: string;
  expiresAt?: string;
  message: string;
}

type FetchLike = (url: string, init: any) => Promise<{ status: number; ok: boolean; json: () => Promise<any> }>;

/**
 * POST /api/saas/resolve-key {key, productCode}. The backend only
 * reveals the shop when the key was actually issued to one; an
 * unknown key returns a generic Roman Urdu message (no info leak),
 * which is passed through untouched.
 */
export async function resolveLicenseKey(
  fetchFn: FetchLike,
  url: string,
  key: string,
  productCode: string
): Promise<ResolvedShop> {
  try {
    const r = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: key.trim().toUpperCase(), productCode }),
    });
    const data = await r.json().catch(() => null);
    if (r.status >= 500) {
      return { found: false, unreachable: true, message: serverMessage(data, 'Server se rabta nahi ho saka — dobara koshish karein.') };
    }
    if (r.ok && data?.found && data?.domain) {
      return {
        found: true,
        unreachable: false,
        domain: normalizeDomain(data.domain),
        shopName: typeof data.shopName === 'string' && data.shopName.trim() ? data.shopName.trim() : normalizeDomain(data.domain),
        status: data.status,
        expiresAt: data.expiresAt,
        message: serverMessage(data, ''),
      };
    }
    return {
      found: false,
      unreachable: false,
      message: serverMessage(data, 'Ye license key kisi shop ko issue nahi hui — key dobara check karein.'),
    };
  } catch {
    return { found: false, unreachable: true, message: 'Server se rabta nahi ho saka — internet check kar ke dobara koshish karein.' };
  }
}

/** Confirm box ka text: "Shop mil gayi: X (domain) — aage barhein?" */
export function shopFoundConfirmText(shop: { shopName?: string; domain?: string }, currentDomain: string): string {
  const name = shop.shopName || shop.domain || '';
  const domain = normalizeDomain(shop.domain);
  if (domain && !isSameDomain(domain, currentDomain)) {
    return `Shop mil gayi: ${name} (${domain}) — ye key is shop ki hai, is page wali shop ki nahi. Aage barhein?`;
  }
  return `Shop mil gayi: ${name} (${domain}) — aage barhein?`;
}

/** URL for switching this tab to another tenant shop (?tenant= wins
 *  over hostname in getTenantDomain, so no DNS change is needed). */
export function tenantSwitchUrl(href: string, domain: string): string {
  const d = normalizeDomain(domain);
  try {
    const u = new URL(href);
    u.searchParams.set('tenant', d);
    return u.toString();
  } catch {
    const sep = href.includes('?') ? '&' : '?';
    return `${href}${sep}tenant=${encodeURIComponent(d)}`;
  }
}

/**
 * Switch this tab to the resolved shop and reload. An optional flash
 * message + username prefill survive the reload via sessionStorage
 * (passwords/keys are NEVER stashed).
 */
export function switchToTenantDomain(
  domain: string,
  opts: { tenantStorageKey: string; flash?: string; username?: string }
): void {
  const d = normalizeDomain(domain);
  if (!d || typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(opts.tenantStorageKey, d);
    if (opts.flash) sessionStorage.setItem('mba_tenant_flash', opts.flash);
    if (opts.username) sessionStorage.setItem('mba_tenant_prefill_user', opts.username);
  } catch {}
  window.location.assign(tenantSwitchUrl(window.location.href, d));
}

/** Read-and-clear the flash/prefill left by switchToTenantDomain. */
export function consumeTenantFlash(): { flash: string; username: string } {
  try {
    const flash = sessionStorage.getItem('mba_tenant_flash') || '';
    const username = sessionStorage.getItem('mba_tenant_prefill_user') || '';
    sessionStorage.removeItem('mba_tenant_flash');
    sessionStorage.removeItem('mba_tenant_prefill_user');
    return { flash, username };
  } catch {
    return { flash: '', username: '' };
  }
}
