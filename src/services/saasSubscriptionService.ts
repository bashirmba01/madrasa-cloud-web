import { apiUrl, authHeaders, captureTenantToken, checkTenantExists, getApiBaseUrl, getTenantDomain, getTenantSlug, isCloudSaasMode, CLOUD_BACKEND_URL } from '../utils/apiConfig';
import { classifyKey, isSameDomain, needsDomain as responseNeedsDomain, normalizeDomain, resolveLicenseKey, serverMessage, type ResolvedShop } from '../utils/keyResolve';

/** SaaS auth endpoints bina ?tenant= query ke: body ka domain (ya us ki
 *  ghair-mojoodgi par server auto-detect) hi faisla kare, page ka
 *  ghalat domain key ko ghalat na sabit kare (2026-12-28 defect). */
function saasAuthUrl(path: string): string {
  const base = getApiBaseUrl() || CLOUD_BACKEND_URL;
  return `${base}${path}`;
}

export interface SchoolSaasCache {
  domain: string;
  clientName: string;
  productCode: string;
  status: string;
  effectiveStatus: string;
  isLocked: boolean;
  isRevoked: boolean;
  isTrial: boolean;
  expiresAt: string;
  daysRemaining: number;
  graceDaysRemaining: number;
  licenseKey: string;
  planTier: string;
  lastSyncedAt: number;
}

export interface SchoolSubscriptionHealth {
  isCloudSaas: boolean;
  domain: string;
  clientName: string;
  status: 'active' | 'expiring_soon' | 'grace_period' | 'suspended';
  isLocked: boolean;
  isRevoked: boolean;
  isTrial: boolean;
  daysRemaining: number;
  graceDaysRemaining: number;
  expiryDate: string;
  messageUrdu: string;
  messageEnglish: string;
  /** Server-confirmed tenant existence: false = not found; null = not checked yet. */
  tenantExists: boolean | null;
}

function getCacheKey(): string {
  return `mba_school_saas_cache_${getTenantSlug()}`;
}

export function computeDomainHash8(domain: string): string {
  const d = String(domain || '').trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
  let h1 = 0xdeadbeef ^ d.length;
  let h2 = 0x41c6ce57 ^ d.length;
  for (let i = 0; i < d.length; i++) {
    const ch = d.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h1 ^ h2) >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

class SchoolSaasSubscriptionService {
  private readTenantExistsFlag(): boolean | null {
    try {
      const raw = localStorage.getItem(`mba_school_tenant_exists_${getTenantSlug()}`);
      if (raw === '1') return true;
      if (raw === '0') return false;
      return null;
    } catch {
      return null;
    }
  }

  /** Confirm with the server whether the current tenant slug exists. */
  public async refreshTenantExistence(): Promise<boolean | null> {
    if (!isCloudSaasMode()) return true;
    const result = await checkTenantExists();
    if (result === 'unknown') return null;
    const exists = result === 'exists';
    try {
      localStorage.setItem(`mba_school_tenant_exists_${getTenantSlug()}`, exists ? '1' : '0');
    } catch {}
    this.notify();
    return exists;
  }

  private notify() {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('school_subscription_changed'));
    }
  }

  public getSaasCache(): SchoolSaasCache | null {
    try {
      if (typeof window === 'undefined') return null;
      const raw = localStorage.getItem(getCacheKey());
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.domain === getTenantDomain()) return parsed;
      return null;
    } catch {
      return null;
    }
  }

  private saveSaasCache(cache: SchoolSaasCache) {
    try {
      localStorage.setItem(getCacheKey(), JSON.stringify(cache));
    } catch {}
  }

  public getHealth(): SchoolSubscriptionHealth {
    const domain = getTenantDomain();
    const isCloud = isCloudSaasMode();
    if (!isCloud) {
      return {
        isCloudSaas: false,
        domain,
        clientName: 'Local / Desktop Campus',
        status: 'active',
        isLocked: false,
        isRevoked: false,
        isTrial: false,
        daysRemaining: 365,
        graceDaysRemaining: 7,
        expiryDate: 'Local Active',
        messageUrdu: 'لوکل ڈیسک ٹاپ ورژن فعال ہے۔',
        messageEnglish: 'Local desktop portal active.',
        tenantExists: true,
      };
    }

    // A server-confirmed non-existent tenant is never "locked" — it does
    // not exist. This check wins over any stale cache.
    if (this.readTenantExistsFlag() === false) {
      return {
        isCloudSaas: true,
        domain,
        clientName: 'School Portal',
        status: 'suspended',
        isLocked: false,
        isRevoked: false,
        isTrial: false,
        daysRemaining: 0,
        graceDaysRemaining: 0,
        expiryDate: 'Not Found',
        messageUrdu: 'یہ اسکول پورٹل موجود نہیں۔',
        messageEnglish: 'This school portal does not exist.',
        tenantExists: false,
      };
    }

    const saas = this.getSaasCache();
    if (!saas) {
      // Allow graceful brief startup while connecting, or show pending setup once server responds
      return {
        isCloudSaas: true,
        domain,
        clientName: 'School Portal',
        status: 'active',
        isLocked: false,
        isRevoked: false,
        isTrial: false,
        daysRemaining: 7,
        graceDaysRemaining: 7,
        expiryDate: 'Syncing...',
        messageUrdu: 'کلاؤڈ لائسنس سرور سے رابطہ ہو رہا ہے...',
        messageEnglish: `Connecting to MBA Cloud Licensing for ${domain}...`,
        tenantExists: this.readTenantExistsFlag(),
      };
    }

    if (saas.isRevoked || saas.status === 'revoked') {
      return {
        isCloudSaas: true,
        domain,
        clientName: saas.clientName || domain,
        status: 'suspended',
        isLocked: true,
        isRevoked: true,
        isTrial: false,
        daysRemaining: 0,
        graceDaysRemaining: 0,
        expiryDate: 'REVOKED (منسوخ)',
        messageUrdu: 'اس ویب پورٹل ڈومین کا لائسنس MBA Software Hub کی طرف سے منسوخ کر دیا گیا ہے۔ بحالی کے لیے رابطہ کریں۔',
        messageEnglish: `This Cloud SaaS portal (${domain}) has been revoked by MBA Software Hub.`,
        tenantExists: true,
      };
    }

    if (saas.status === 'unactivated' || saas.isLocked) {
      return {
        isCloudSaas: true,
        domain,
        clientName: saas.clientName || domain,
        status: 'suspended',
        isLocked: true,
        isRevoked: false,
        isTrial: saas.isTrial,
        daysRemaining: saas.daysRemaining || 0,
        graceDaysRemaining: saas.graceDaysRemaining || 0,
        expiryDate: saas.expiresAt || 'Unactivated',
        messageUrdu: 'اس اسکول و یونیورسٹی پورٹل کو فعال کرنے کے لیے Cloud SaaS Key درج کریں یا 1 ماہ (30 دن) کا مفت ٹرائل شروع کریں۔',
        messageEnglish: `Cloud SaaS Portal (${domain}) requires activation or license key.`,
        tenantExists: true,
      };
    }

    const evalStatus: SchoolSubscriptionHealth['status'] =
      saas.effectiveStatus === 'expiring_soon' ? 'expiring_soon' :
      saas.effectiveStatus === 'grace_period' ? 'grace_period' : 'active';

    return {
      isCloudSaas: true,
      domain,
      clientName: saas.clientName || domain,
      status: evalStatus,
      isLocked: false,
      isRevoked: false,
      isTrial: saas.isTrial,
      daysRemaining: saas.daysRemaining,
      graceDaysRemaining: saas.graceDaysRemaining,
      expiryDate: saas.expiresAt === 'lifetime' ? 'Lifetime (تاحیات)' : saas.expiresAt,
      messageUrdu: saas.isTrial
        ? `مفت ویب ٹرائل فعال ہے (${saas.daysRemaining} دن باقی ہیں) — ${domain}`
        : `کلاؤڈ SaaS پورٹل فعال ہے (${saas.daysRemaining} دن باقی) — ${domain}`,
      messageEnglish: `Cloud SaaS active for ${domain} (${saas.daysRemaining} days left).`,
        tenantExists: true,
    };
  }

  public async syncSaasDomainStatus(): Promise<{ online: boolean; updated?: boolean }> {
    // Recovery-key gate open: background/interval sync must not unlock
    // (and unmount the key screen) before the user saves the key.
    if (this.recoveryGatePending) return { online: true, updated: false };
    if (!isCloudSaasMode() || typeof navigator === 'undefined' || !navigator.onLine) {
      return { online: false };
    }
    const domain = getTenantDomain();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(`${apiUrl('/api/saas/status')}&domain=${encodeURIComponent(domain)}&product=SCH`, {
        signal: controller.signal,
        headers: authHeaders({ Accept: 'application/json' }),
      }).catch(() => null);
      clearTimeout(timer);

      if (!res || !res.ok) return { online: false };
      const data = await res.json();
      captureTenantToken(data);
      if (!data || !data.ok) return { online: true };

      // Server-confirmed non-existent tenant: never cache a subscription
      // state for it — the App renders "School Not Found", not the lock
      // screen (which claims preserved data + trial activation).
      if (data.exists === false || data.status === 'not_found') {
        try {
          localStorage.setItem(`mba_school_tenant_exists_${getTenantSlug()}`, '0');
          localStorage.removeItem(getCacheKey());
        } catch {}
        this.notify();
        return { online: true, updated: true };
      }
      try {
        localStorage.setItem(`mba_school_tenant_exists_${getTenantSlug()}`, '1');
      } catch {}

      const prev = this.getSaasCache();
      // Preserve active paid license only when backend transiently returns unactivated
      if (prev && !prev.isRevoked && prev.status === 'active' && prev.licenseKey && !prev.isLocked && data.status === 'unactivated') {
        return { online: true, updated: false };
      }

      const nextCache: SchoolSaasCache = {
        domain,
        clientName: data.clientName || domain.split('.')[0].toUpperCase() + ' Institute',
        productCode: data.productCode || 'SCH',
        status: data.status || 'unactivated',
        effectiveStatus: data.effectiveStatus || 'suspended',
        isLocked: !!data.isLocked,
        isRevoked: data.status === 'revoked',
        isTrial: !!data.isTrial,
        expiresAt: data.expiresAt || 'Unactivated',
        daysRemaining: Number(data.daysRemaining ?? 0),
        graceDaysRemaining: Number(data.graceDaysRemaining ?? 0),
        licenseKey: data.licenseKey || '',
        planTier: data.planTier || 'partner_enterprise',
        lastSyncedAt: Date.now(),
      };

      this.saveSaasCache(nextCache);
      const changed =
        !prev ||
        prev.isLocked !== nextCache.isLocked ||
        prev.status !== nextCache.status ||
        prev.expiresAt !== nextCache.expiresAt ||
        prev.daysRemaining !== nextCache.daysRemaining ||
        prev.clientName !== nextCache.clientName ||
        prev.isTrial !== nextCache.isTrial;
      if (changed) this.notify();
      return { online: true, updated: changed };
    } catch {
      return { online: false };
    }
  }

  public async startTrial(clientName?: string): Promise<{ success: boolean; message: string; recoveryKey?: string }> {
    const domain = getTenantDomain();
    try {
      const res = await fetch(apiUrl('/api/saas/start-trial'), {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          domain,
          productCode: 'SCH',
          clientName: clientName || domain.split('.')[0].toUpperCase() + ' Institute',
        }),
      });
      const data = await res.json();
      captureTenantToken(data);
      if (!res.ok || !data.ok) {
        return { success: false, message: data.message || 'Trial cannot be started for this domain.' };
      }
      // Recovery-key gate: when the server mints a one-time key, do NOT
      // sync/unlock yet — the caller must show the gated key screen first
      // and sync on proceed, else this screen unmounts before it is read.
      if (data.recoveryKey) this.recoveryGatePending = true;
      else await this.syncSaasDomainStatus();
      return { success: true, message: data.message || '1-Month (30-Day) Free Web Trial activated!', recoveryKey: data.recoveryKey || undefined };
    } catch {
      return { success: false, message: 'Server unreachable. Please try again in a few seconds.' };
    }
  }

  /** License key kis shop ki hai? Confirm UI ("Shop mil gayi: X")
   *  ke liye — key ghalat domain par bhi sahi shop dikha deta hai. */
  public async resolveLicenseKey(keyInput: string): Promise<ResolvedShop> {
    return resolveLicenseKey(fetch as any, saasAuthUrl('/api/saas/resolve-key'), keyInput, 'SCH');
  }

  public async activateKey(
    keyInput: string,
    clientName?: string,
    resolvedDomain?: string
  ): Promise<{ success: boolean; message: string; domain?: string; shopName?: string; autoDetected?: boolean }> {
    const currentDomain = getTenantDomain();
    const cleanKey = keyInput.trim().toUpperCase();
    // Domain optional hai: resolved domain ho to wahi bhejo, warna
    // domain bhejo hi mat — server key wali shop auto-detect karega.
    // Page ka (shayad ghalat) domain bhejne se sahi key bhi reject hoti thi.
    const domain = normalizeDomain(resolvedDomain) || undefined;
    const resolvedName = clientName || (domain || currentDomain).split('.')[0].toUpperCase() + ' Institute';

    try {
      const res = await fetch(saasAuthUrl('/api/saas/activate-key'), {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ ...(domain ? { domain } : {}), key: cleanKey, productCode: 'SCH', clientName: resolvedName }),
      });
      const data = await res.json().catch(() => ({}));
      captureTenantToken(data);
      if (res.ok && data.ok) {
        const activatedDomain = normalizeDomain(data.domain) || domain || currentDomain;
        // Doosri shop activate hui hai to is page ka status sync mat
        // karo — caller user ko sahi shop par le jayega.
        if (isSameDomain(activatedDomain, currentDomain)) {
          await this.syncSaasDomainStatus();
        }
        return {
          success: true,
          message: serverMessage(data, `License activate ho gaya — ${activatedDomain}`),
          domain: activatedDomain,
          shopName: data.shopName,
          autoDetected: !!data.autoDetected,
        };
      }
      // Server-only license verification; server ka Roman Urdu message dikhao.
      return { success: false, message: serverMessage(data, 'License key verify nahi ho saki — key dobara check kar ke koshish karein.') };
    } catch {
      return { success: false, message: 'License server se rabta nahi ho saka — internet check kar ke dobara koshish karein.' };
    }
  }

  public async verifyRecoveryKey(
    keyInput: string,
    domainOverride?: string
  ): Promise<{ verified: boolean; message: string; recoveryToken?: string; domain?: string; shopName?: string; autoDetected?: boolean; needsDomain?: boolean }> {
    const rawKey = keyInput.trim();
    const cleanKey = rawKey.toUpperCase();
    if (!cleanKey) return { verified: false, message: 'Pehle apni Recovery Key ya License Key likhein.' };
    const kind = classifyKey(cleanKey);
    // License key (MBA-SAAS-): domain optional — na ho to server shop
    // auto-detect karta hai. Recovery key (MBA-REC-): domain lazmi hai.
    const domain = normalizeDomain(domainOverride) || (kind === 'recovery' ? getTenantDomain() : undefined);
    if (kind === 'recovery' && !domain) {
      return { verified: false, needsDomain: true, message: 'Recovery Key ke liye apni shop ka domain lazmi likhein (masalan: aapkidukan.mbasofthub.com).' };
    }

    try {
      const res = await fetch(saasAuthUrl('/api/saas/verify-recovery'), {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          ...(domain ? { domain } : {}),
          recoveryKey: rawKey,
          licenseKey: cleanKey,
          key: cleanKey,
          productCode: 'SCH',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.verified) {
        return {
          verified: true,
          recoveryToken: data.recoveryToken,
          domain: normalizeDomain(data.domain) || domain,
          shopName: data.shopName,
          autoDetected: !!data.autoDetected,
          message: serverMessage(data, 'Tasdeeq ho gayi! Ab neeche naya Admin password set karein.'),
        };
      }
      return {
        verified: false,
        needsDomain: responseNeedsDomain(data),
        message: serverMessage(data, 'Key verify nahi ho saki — key aur shop ka domain dobara check karein, ya Email OTP istemal karein.'),
      };
    } catch {
      return { verified: false, message: 'Server se rabta nahi ho saka — internet check kar ke dobara koshish karein.' };
    }
  }

  public async requestRecoveryOtp(emailInput: string): Promise<{ sent: boolean; message: string }> {
    const domain = getTenantDomain();
    const email = emailInput.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      return { sent: false, message: 'Enter your registered admin email or Recovery / Cloud License Key.' };
    }
    try {
      const res = await fetch(apiUrl('/api/saas/request-recovery-otp'), {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ domain, email, productCode: 'SCH' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok) {
        return { sent: true, message: data.message || 'If this email is registered to this portal, a 6-digit OTP has been sent.' };
      }
      return { sent: false, message: data?.message || 'Email OTP delivery is unavailable. Please use your Recovery Key or Cloud License Key.' };
    } catch {
      return { sent: false, message: 'Email OTP delivery is unavailable. Please use your Recovery Key or Cloud License Key.' };
    }
  }

  public async verifyRecoveryOtp(emailInput: string, otpInput: string): Promise<{ verified: boolean; message: string; recoveryToken?: string }> {
    const domain = getTenantDomain();
    try {
      const res = await fetch(apiUrl('/api/saas/verify-recovery-otp'), {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ domain, email: emailInput.trim().toLowerCase(), otp: otpInput.trim(), productCode: 'SCH' }),
      });
      const data = await res.json().catch(() => ({}));
      return {
        verified: Boolean(res.ok && data?.verified),
        recoveryToken: data?.recoveryToken,
        message: data?.message || (res.ok && data?.verified ? 'Verification succeeded. Set your new Admin password below.' : 'Invalid or expired OTP code.'),
      };
    } catch {
      return { verified: false, message: 'Unable to verify OTP offline.' };
    }
  }

  /**
   * Password reset via recovery: the backend ROTATES the recovery key
   * and returns the new one once — callers must show it on the gated
   * screen before completing login (discarding it strands the admin).
   */
  public async updatePasswordWithRecovery(params: {
    username: string;
    newPassword: string;
    recoveryToken?: string;
    /** Resolved shop domain (license key auto-detect) — page ka domain
     *  ghalat ho sakta hai, password sahi shop par hi badalna hai. */
    domain?: string;
  }): Promise<{ ok: boolean; message?: string; recoveryKey?: string }> {
    try {
      const res = await fetch(saasAuthUrl('/api/saas/update-tenant-password'), {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          domain: normalizeDomain(params.domain) || getTenantDomain(),
          username: params.username,
          newPassword: params.newPassword,
          ...(params.recoveryToken ? { recoveryToken: params.recoveryToken } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      return { ok: !!res.ok && !!data?.ok, message: data?.message, recoveryKey: data?.recoveryKey || undefined };
    } catch {
      return { ok: false, message: 'Server se rabta nahi ho saka — internet check kar ke dobara koshish karein.' };
    }
  }

  /**
   * Self-service recovery-key rotation (Settings, admin only). Server
   * stores only the hash, so the existing key can never be re-shown;
   * username+password re-entry mints a NEW key, old one dies.
   */
  private recoveryGatePending = false;

  /** Called by the gated key screen's proceed button before sync/unlock. */
  public clearRecoveryGate(): void {
    this.recoveryGatePending = false;
  }

  public async rotateRecoveryKey(username: string, password: string): Promise<{ success: boolean; message: string; recoveryKey?: string }> {
    try {
      const res = await fetch(apiUrl('/api/saas/rotate-recovery-key'), {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ domain: getTenantDomain(), username: username.trim().toLowerCase(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.recoveryKey) {
        return { success: false, message: data?.message || data?.error || 'Recovery Key nahi ban saki — username/password check karein' };
      }
      return { success: true, message: data.message || 'Nayi Recovery Key ban gayi hai', recoveryKey: data.recoveryKey };
    } catch {
      return { success: false, message: 'Server se rabta nahi ho saka — dobara koshish karein' };
    }
  }
}

export const saasSubscriptionService = new SchoolSaasSubscriptionService();
