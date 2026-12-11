export const CLOUD_BACKEND_URL = 'https://api.mbasofthub.com';

export function getTenantDomain(): string {
  if (typeof window === 'undefined') return 'school.mbasofthub.com';
  try {
    const params = new URLSearchParams(window.location.search);
    const paramShop = params.get('shop');
    if (paramShop && paramShop.trim()) {
      try { sessionStorage.setItem('mba_school_shop', paramShop.trim()); } catch {}
    }
    const metaPairs: [string, string][] = [
      ['owner', 'mba_school_owner'],
      ['phone', 'mba_school_phone'],
      ['city', 'mba_school_city'],
      ['email', 'mba_school_email'],
      ['exp', 'mba_school_exp'],
      ['trial', 'mba_school_trial'],
      ['user', 'mba_school_admin_user'],
      ['pass', 'mba_school_admin_pass'],
    ];
    metaPairs.forEach(([qpKey, ssKey]) => {
      const val = params.get(qpKey);
      if (val && val.trim()) {
        try { sessionStorage.setItem(ssKey, val.trim()); } catch {}
      }
    });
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
