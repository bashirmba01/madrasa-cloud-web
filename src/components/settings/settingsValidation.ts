/**
 * Round-15 pure validation helpers for the Settings screen.
 *
 * Kept free of React/DOM/dataService imports so they can be unit-tested
 * in a plain Node environment (tests/settingsValidation.test.ts).
 * Components map the returned error codes to localized messages.
 */

export const ADMIN_PASSWORD_MIN_LENGTH = 6;
export const ADMIN_USERNAME_MIN_LENGTH = 3;

export type AdminCredentialErrorCode =
  | 'username_required'
  | 'username_invalid'
  | 'password_too_short'
  | 'password_mismatch'
  | 'confirm_required'
  | 'no_changes';

export interface AdminCredentialInput {
  username: string;
  newPassword: string;
  confirmPassword: string;
  /** Username currently stored for the admin account. */
  currentUsername: string;
}

export type AdminCredentialResult =
  | { ok: true; username: string; passwordChanged: boolean }
  | { ok: false; error: AdminCredentialErrorCode };

/**
 * Validate the Admin Login form (Round-15 D1).
 *
 * Rules:
 * - Username is required (after trim), at least 3 chars, no whitespace.
 * - A new password, when provided, must be at least 6 chars and match the
 *   confirmation field exactly.
 * - Saving with the same username and no new password is a no-change
 *   submission and must NOT report success.
 */
export function validateAdminCredentials(input: AdminCredentialInput): AdminCredentialResult {
  const username = (input.username || '').trim();
  const currentUsername = (input.currentUsername || '').trim().toLowerCase();
  const newPassword = input.newPassword || '';
  const confirmPassword = input.confirmPassword || '';

  if (!username) {
    return { ok: false, error: 'username_required' };
  }
  if (username.length < ADMIN_USERNAME_MIN_LENGTH || /\s/.test(username)) {
    return { ok: false, error: 'username_invalid' };
  }

  const passwordProvided = newPassword.trim().length > 0;
  if (passwordProvided) {
    if (newPassword.trim().length < ADMIN_PASSWORD_MIN_LENGTH) {
      return { ok: false, error: 'password_too_short' };
    }
    if (!confirmPassword) {
      return { ok: false, error: 'confirm_required' };
    }
    if (newPassword !== confirmPassword) {
      return { ok: false, error: 'password_mismatch' };
    }
  } else if (confirmPassword) {
    // Confirmation typed but no new password — treat as a mismatch.
    return { ok: false, error: 'password_mismatch' };
  }

  const usernameChanged = username.toLowerCase() !== currentUsername;
  if (!usernameChanged && !passwordProvided) {
    return { ok: false, error: 'no_changes' };
  }

  return { ok: true, username, passwordChanged: passwordProvided };
}

export type BannerUrlErrorCode = 'banner_invalid_url' | 'banner_not_https';

export type BannerUrlResult = { ok: true } | { ok: false; error: BannerUrlErrorCode };

/**
 * Validate the login banner URL (Round-15 D13).
 *
 * - Empty value is valid (means "use the default artwork").
 * - `data:image/...` URLs are valid (produced by the file-upload path).
 * - Any other value must parse as a URL with the `https:` protocol.
 *   Plain `http:`, `javascript:` and unparseable strings are rejected.
 *   Image file extensions are not required because many CDNs serve
 *   images from extension-less URLs.
 */
export function validateBannerUrl(value: string | undefined | null): BannerUrlResult {
  const v = (value || '').trim();
  if (!v) return { ok: true };
  if (/^data:image\//i.test(v)) return { ok: true };

  let parsed: URL;
  try {
    parsed = new URL(v);
  } catch {
    return { ok: false, error: 'banner_invalid_url' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'banner_not_https' };
  }
  if (!parsed.hostname) {
    return { ok: false, error: 'banner_invalid_url' };
  }
  return { ok: true };
}

/** Financial PIN: digits only, 4–8 long. Empty means "keep current". */
export function validateFinancialPin(value: string | undefined | null): { ok: boolean } {
  const v = (value || '').trim();
  if (!v) return { ok: true };
  return { ok: /^\d{4,8}$/.test(v) };
}

/** LAN sync PIN: digits only, 4–8 long. Empty is invalid when setting. */
export function validateLanPin(value: string | undefined | null): { ok: boolean } {
  const v = (value || '').trim();
  return { ok: /^\d{4,8}$/.test(v) };
}

/**
 * Build the LAN/mobile access URL with the tenant parameter attached
 * (Round-15 D14). Any existing `tenant` param on the base URL is
 * replaced so the copied link always opens the right school portal.
 */
export function buildTenantLanUrl(baseUrl: string, tenant: string | undefined | null): string {
  const base = (baseUrl || '').trim();
  const slug = (tenant || '').trim();
  if (!base) return base;
  if (!slug) return base;

  try {
    const url = new URL(base);
    url.searchParams.set('tenant', slug);
    return url.toString();
  } catch {
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}tenant=${encodeURIComponent(slug)}`;
  }
}
