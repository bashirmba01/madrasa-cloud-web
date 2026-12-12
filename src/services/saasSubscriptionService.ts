import { apiUrl, getTenantDomain, getTenantSlug, isCloudSaasMode } from '../utils/apiConfig';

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
}

const SAAS_SALT = 'MBA_SEC_2026_SAAS_CLOUD_9874';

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

export function computeSaasSignature(productCode: string, expHex: string, limitsHex: string, domainHash8: string): string {
  const raw = `${productCode.toUpperCase()}|${expHex.toUpperCase()}|${limitsHex.toUpperCase()}|${domainHash8.toUpperCase()}|${SAAS_SALT}`;
  let h1 = 0xdeadbeef ^ raw.length;
  let h2 = 0x41c6ce57 ^ raw.length;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const combined = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return (combined % 0xffffff).toString(16).toUpperCase().padStart(6, '0');
}

function verifySaasKeyLocally(keyInput: string, domain: string): { valid: boolean; expiresAt?: string; daysRemaining?: number; message: string } {
  const cleanKey = String(keyInput || '').trim().toUpperCase();
  const parts = cleanKey.split('-');
  if (parts.length !== 7 || parts[0] !== 'MBA' || parts[1] !== 'SAAS') {
    return { valid: false, message: 'Invalid SaaS Key Format. Expected MBA-SAAS-SCH-... or MBA-SAAS-ALL-...' };
  }
  const [, , productCode, expHex, limitsHex, keyDomainHash, keySig] = parts;
  if (!['SCH', 'MAD', 'SCHOOL', 'ALL'].includes(productCode)) {
    return { valid: false, message: `Product Mismatch: Key is for ${productCode}, not School & University Portal (SCH).` };
  }
  const expectedHash = computeDomainHash8(domain);
  if (keyDomainHash !== expectedHash && keyDomainHash !== 'ANYCLOUD') {
    return { valid: false, message: `Domain Mismatch: Key is for another portal (${keyDomainHash}), not "${domain}" (${expectedHash}).` };
  }
  if (keySig !== computeSaasSignature(productCode, expHex, limitsHex, keyDomainHash)) {
    return { valid: false, message: 'Invalid SaaS License Signature.' };
  }
  if (expHex === 'FFFF') {
    return { valid: true, expiresAt: 'lifetime', daysRemaining: 36500, message: `Lifetime SaaS Portal activated for ${domain}!` };
  }
  const expEpoch = parseInt(expHex, 16);
  const expDate = new Date(expEpoch * 86400 * 1000);
  const daysRemaining = Math.ceil((expDate.getTime() - Date.now()) / (86400 * 1000));
  if (daysRemaining < 0) {
    return { valid: false, message: `License Key expired on ${expDate.toISOString().split('T')[0]}.` };
  }
  return {
    valid: true,
    expiresAt: expDate.toISOString().split('T')[0],
    daysRemaining,
    message: `Cloud SaaS Portal "${domain}" activated until ${expDate.toISOString().split('T')[0]}!`,
  };
}

class SchoolSaasSubscriptionService {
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
      };
    }

    const saas = this.getSaasCache();
    if (!saas) {
      // Allow graceful brief startup while connecting, or show pending setup once server responds
      return {
        isCloudSaas: true,
        domain,
        clientName: domain.split('.')[0].toUpperCase() + ' Institute',
        status: 'active',
        isLocked: false,
        isRevoked: false,
        isTrial: false,
        daysRemaining: 7,
        graceDaysRemaining: 7,
        expiryDate: 'Syncing...',
        messageUrdu: 'کلاؤڈ لائسنس سرور سے رابطہ ہو رہا ہے...',
        messageEnglish: `Connecting to MBA Cloud Licensing for ${domain}...`,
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
    };
  }

  public async syncSaasDomainStatus(): Promise<{ online: boolean; updated?: boolean }> {
    if (!isCloudSaasMode() || typeof navigator === 'undefined' || !navigator.onLine) {
      return { online: false };
    }
    const domain = getTenantDomain();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(`${apiUrl('/api/saas/status')}&domain=${encodeURIComponent(domain)}&product=SCH`, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      }).catch(() => null);
      clearTimeout(timer);

      if (!res || !res.ok) return { online: false };
      const data = await res.json();
      if (!data || !data.ok) return { online: true };

      const prev = this.getSaasCache();
      // Preserve local SCH key override ONLY while central backend status hasn't been explicitly revoked & still reports unactivated
      const hasLocalVerifiedKey = prev && !prev.isRevoked && prev.licenseKey && !prev.isLocked && data.status === 'unactivated';
      if (hasLocalVerifiedKey && prev) {
        const localCheck = verifySaasKeyLocally(prev.licenseKey, domain);
        if (localCheck.valid) {
          return { online: true, updated: false };
        }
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

  public async startTrial(clientName?: string): Promise<{ success: boolean; message: string }> {
    const domain = getTenantDomain();
    try {
      const res = await fetch(apiUrl('/api/saas/start-trial'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain,
          productCode: 'SCH',
          clientName: clientName || domain.split('.')[0].toUpperCase() + ' Institute',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        return { success: false, message: data.message || 'Trial cannot be started for this domain.' };
      }
      await this.syncSaasDomainStatus();
      return { success: true, message: data.message || '1-Month (30-Day) Free Web Trial activated!' };
    } catch {
      return { success: false, message: 'Server unreachable. Please try again in a few seconds.' };
    }
  }

  public async activateKey(keyInput: string, clientName?: string): Promise<{ success: boolean; message: string }> {
    const domain = getTenantDomain();
    const cleanKey = keyInput.trim().toUpperCase();
    const resolvedName = clientName || domain.split('.')[0].toUpperCase() + ' Institute';

    try {
      const res = await fetch(apiUrl('/api/saas/activate-key'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain, key: cleanKey, productCode: 'SCH', clientName: resolvedName }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        await this.syncSaasDomainStatus();
        return { success: true, message: data.message || `Activated ${domain} across all devices!` };
      }
      // If server returned revoked, strictly reject
      if (res.status === 403 || /revoked/i.test(data?.message || '')) {
        return { success: false, message: data?.message || 'Domain is revoked.' };
      }
      // If server hasn't pulled SCH backend support yet, allow verified MBA-SAAS-SCH local fallback
      const localCheck = verifySaasKeyLocally(cleanKey, domain);
      if (localCheck.valid) {
        this.saveSaasCache({
          domain,
          clientName: resolvedName,
          productCode: 'SCH',
          status: 'active',
          effectiveStatus: 'active',
          isLocked: false,
          isRevoked: false,
          isTrial: false,
          expiresAt: localCheck.expiresAt || 'Active',
          daysRemaining: localCheck.daysRemaining ?? 365,
          graceDaysRemaining: 7,
          licenseKey: cleanKey,
          planTier: 'partner_enterprise',
          lastSyncedAt: Date.now(),
        });
        this.notify();
        return { success: true, message: localCheck.message };
      }
      return { success: false, message: data?.message || localCheck.message };
    } catch {
      const localCheck = verifySaasKeyLocally(cleanKey, domain);
      if (localCheck.valid) {
        this.saveSaasCache({
          domain,
          clientName: resolvedName,
          productCode: 'SCH',
          status: 'active',
          effectiveStatus: 'active',
          isLocked: false,
          isRevoked: false,
          isTrial: false,
          expiresAt: localCheck.expiresAt || 'Active',
          daysRemaining: localCheck.daysRemaining ?? 365,
          graceDaysRemaining: 7,
          licenseKey: cleanKey,
          planTier: 'partner_enterprise',
          lastSyncedAt: Date.now(),
        });
        this.notify();
        return { success: true, message: localCheck.message };
      }
      return { success: false, message: localCheck.message };
    }
  }

  public async verifyRecoveryKey(keyInput: string): Promise<{ verified: boolean; message: string; recoveryToken?: string }> {
    const domain = getTenantDomain();
    const rawKey = keyInput.trim();
    const cleanKey = rawKey.toUpperCase();
    const genericErr = 'Verification failed. Please check your Cloud License Key or Recovery Key, or request an Email OTP.';
    if (!cleanKey) return { verified: false, message: genericErr };

    try {
      const res = await fetch(apiUrl('/api/saas/verify-recovery'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain, recoveryKey: rawKey, licenseKey: cleanKey, productCode: 'SCH' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.verified) {
        return { verified: true, recoveryToken: data.recoveryToken, message: 'Portal ownership verified! Set your new Admin password below.' };
      }
      const localCheck = verifySaasKeyLocally(cleanKey, domain);
      if (localCheck.valid) {
        return { verified: true, message: 'License key verified offline! Set your new Admin password below.' };
      }
      return { verified: false, message: genericErr };
    } catch {
      const localCheck = verifySaasKeyLocally(cleanKey, domain);
      return { verified: localCheck.valid, message: localCheck.valid ? 'License key verified! Set a new password below.' : genericErr };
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
        headers: { 'Content-Type': 'application/json' },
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
        headers: { 'Content-Type': 'application/json' },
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
}

export const saasSubscriptionService = new SchoolSaasSubscriptionService();
