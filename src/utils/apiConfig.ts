export const CLOUD_BACKEND_URL = 'https://api.mbasofthub.com';

export function getTenantDomain(): string {
  if (typeof window === 'undefined') return 'school.mbasofthub.com';
  try {
    const params = new URLSearchParams(window.location.search);
    const paramTenant = params.get('tenant');
    if (paramTenant && paramTenant.trim()) {
      const clean = paramTenant.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
      try { sessionStorage.setItem('mba_school_tenant', clean); } catch {}
      return clean;
    }
    try {
      const stored = sessionStorage.getItem('mba_school_tenant');
      if (stored && stored.trim()) return stored.trim();
    } catch {}
    const host = (window.location.hostname || '').toLowerCase().trim();
    if (!host || host === 'localhost' || host === '127.0.0.1') {
      return 'school.mbasofthub.com';
    }
    return host;
  } catch {
    return 'school.mbasofthub.com';
  }
}

export function getTenantSlug(): string {
  return getTenantDomain().replace(/[^a-z0-9]/gi, '_');
}

export function isElectronApp(): boolean {
  if (typeof window === 'undefined') return false;
  return !!(
    (window as any).electronAPI ||
    (window.navigator?.userAgent && window.navigator.userAgent.toLowerCase().includes('electron'))
  );
}

export function getApiBaseUrl(): string {
  if (typeof window === 'undefined') return CLOUD_BACKEND_URL;
  if (isElectronApp()) return '';
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('tenant') || sessionStorage.getItem('mba_school_tenant')) return CLOUD_BACKEND_URL;
  } catch {}
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    return '';
  }
  return CLOUD_BACKEND_URL;
}

export function isCloudSaasMode(): boolean {
  if (typeof window === 'undefined') return false;
  if (isElectronApp()) return false;
  return getApiBaseUrl() !== '';
}

export function apiUrl(path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  const full = base ? `${base}${clean}` : clean;
  if (base) {
    const sep = full.includes('?') ? '&' : '?';
    return `${full}${sep}tenant=${encodeURIComponent(getTenantDomain())}`;
  }
  return full;
}

// ---- Tenant session token (backend sync credential) ----
// The SaaS backend requires a tenant credential on /api/school/* sync
// endpoints. It issues a tenant-session JWT as `tenantToken` (alias
// `token`) on verify-tenant-login / start-trial / activate-key. We keep
// it tenant-scoped in localStorage (it is a session token, never a
// password) so cloud sync survives reloads; logout clears it.

function tenantTokenKey(): string {
  return `mba_school_token_${getTenantSlug()}`;
}

export function getTenantToken(): string {
  if (typeof window === 'undefined') return '';
  try {
    return localStorage.getItem(tenantTokenKey()) || '';
  } catch {
    return '';
  }
}

export function setTenantToken(token: string): void {
  if (typeof window === 'undefined' || !token) return;
  try {
    localStorage.setItem(tenantTokenKey(), token);
  } catch {}
}

export function clearTenantToken(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(tenantTokenKey());
  } catch {}
}

/** Store the tenant token from a backend response, if it carries one. */
export function captureTenantToken(data: unknown): boolean {
  if (!data || typeof data !== 'object') return false;
  const d = data as Record<string, unknown>;
  const token = [d.tenantToken, d.token, d.sessionToken, d.jwt]
    .find((v): v is string => typeof v === 'string' && v.length > 10);
  if (!token) return false;
  setTenantToken(token);
  return true;
}

/** Headers for backend calls; attaches Authorization when a token exists. */
export function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  const token = getTenantToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export type TenantExistence = 'exists' | 'not-found' | 'unknown';

/**
 * Ask the SaaS backend whether this tenant actually exists.
 * Only an explicit server answer counts: exists:false / not_found / 404
 * mean not-found; network failures stay 'unknown' (never guess).
 */
export async function checkTenantExists(): Promise<TenantExistence> {
  if (!isCloudSaasMode()) return 'exists';
  try {
    const res = await fetch(apiUrl('/api/saas/status'), {
      method: 'GET',
      headers: authHeaders({ Accept: 'application/json' }),
    });
    if (res.status === 404) return 'not-found';
    const data = await res.json().catch(() => null);
    if (!data || typeof data !== 'object') return 'unknown';
    const d = data as Record<string, unknown>;
    if (d.exists === false) return 'not-found';
    const err = String(d.error || d.code || '').toLowerCase();
    if (err.includes('not_found') || err.includes('not found') || err.includes('tenant_not_found')) return 'not-found';
    if (res.ok && (d.exists === true || d.shopName || d.clientName || d.tenantSlug || d.status || d.domain)) return 'exists';
    return 'unknown';
  } catch {
    return 'unknown';
  }
}
