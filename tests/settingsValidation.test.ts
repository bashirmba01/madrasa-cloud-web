import { describe, it, expect } from 'vitest';
import {
  validateAdminCredentials,
  validateBannerUrl,
  validateFinancialPin,
  validateLanPin,
  buildTenantLanUrl,
  ADMIN_PASSWORD_MIN_LENGTH,
} from '../src/components/settings/settingsValidation';

describe('validateAdminCredentials (Round-15 D1)', () => {
  const base = {
    username: 'admin',
    newPassword: '',
    confirmPassword: '',
    currentUsername: 'admin',
  };

  it('rejects an empty username', () => {
    expect(validateAdminCredentials({ ...base, username: '' })).toEqual({
      ok: false,
      error: 'username_required',
    });
    expect(validateAdminCredentials({ ...base, username: '   ' })).toEqual({
      ok: false,
      error: 'username_required',
    });
  });

  it('rejects a username with spaces or under 3 chars', () => {
    expect(validateAdminCredentials({ ...base, username: 'ab' })).toEqual({
      ok: false,
      error: 'username_invalid',
    });
    expect(validateAdminCredentials({ ...base, username: 'my admin' })).toEqual({
      ok: false,
      error: 'username_invalid',
    });
  });

  it('rejects a no-change save (same username, empty password)', () => {
    expect(validateAdminCredentials(base)).toEqual({ ok: false, error: 'no_changes' });
    // Case/whitespace-only difference is still no change.
    expect(validateAdminCredentials({ ...base, username: ' Admin ' })).toEqual({
      ok: false,
      error: 'no_changes',
    });
  });

  it('rejects a password shorter than the minimum length', () => {
    const short = 'x'.repeat(ADMIN_PASSWORD_MIN_LENGTH - 1);
    expect(
      validateAdminCredentials({ ...base, newPassword: short, confirmPassword: short })
    ).toEqual({ ok: false, error: 'password_too_short' });
  });

  it('requires confirmation and rejects a mismatch', () => {
    expect(
      validateAdminCredentials({ ...base, newPassword: 'secret1', confirmPassword: '' })
    ).toEqual({ ok: false, error: 'confirm_required' });
    expect(
      validateAdminCredentials({ ...base, newPassword: 'secret1', confirmPassword: 'secret2' })
    ).toEqual({ ok: false, error: 'password_mismatch' });
  });

  it('accepts a username-only change', () => {
    expect(validateAdminCredentials({ ...base, username: 'principal' })).toEqual({
      ok: true,
      username: 'principal',
      passwordChanged: false,
    });
  });

  it('accepts a valid password change', () => {
    expect(
      validateAdminCredentials({ ...base, newPassword: 'secret1', confirmPassword: 'secret1' })
    ).toEqual({ ok: true, username: 'admin', passwordChanged: true });
  });
});

describe('validateBannerUrl (Round-15 D13)', () => {
  it('accepts empty (default artwork) and uploaded data images', () => {
    expect(validateBannerUrl('')).toEqual({ ok: true });
    expect(validateBannerUrl('   ')).toEqual({ ok: true });
    expect(validateBannerUrl(undefined)).toEqual({ ok: true });
    expect(validateBannerUrl('data:image/png;base64,iVBORw0KGgo=')).toEqual({ ok: true });
  });

  it('accepts https URLs with or without an image extension', () => {
    expect(validateBannerUrl('https://example.com/campus.jpg')).toEqual({ ok: true });
    expect(validateBannerUrl('https://cdn.example.com/images/12345')).toEqual({ ok: true });
  });

  it('rejects non-https URLs', () => {
    expect(validateBannerUrl('http://example.com/campus.jpg')).toEqual({
      ok: false,
      error: 'banner_not_https',
    });
    expect(validateBannerUrl('javascript:alert(1)')).toEqual({
      ok: false,
      error: 'banner_not_https',
    });
    expect(validateBannerUrl('data:text/html;base64,PHNjcmlwdD4=')).toEqual({
      ok: false,
      error: 'banner_not_https',
    });
  });

  it('rejects unparseable values', () => {
    expect(validateBannerUrl('not a url')).toEqual({ ok: false, error: 'banner_invalid_url' });
    expect(validateBannerUrl('example.com/campus.jpg')).toEqual({
      ok: false,
      error: 'banner_invalid_url',
    });
  });
});

describe('PIN validation', () => {
  it('financial PIN: empty keeps current, otherwise 4-8 digits', () => {
    expect(validateFinancialPin('')).toEqual({ ok: true });
    expect(validateFinancialPin('1234')).toEqual({ ok: true });
    expect(validateFinancialPin('12345678')).toEqual({ ok: true });
    expect(validateFinancialPin('123')).toEqual({ ok: false });
    expect(validateFinancialPin('123456789')).toEqual({ ok: false });
    expect(validateFinancialPin('12ab')).toEqual({ ok: false });
  });

  it('LAN PIN: 4-8 digits, empty invalid when setting', () => {
    expect(validateLanPin('7860')).toEqual({ ok: true });
    expect(validateLanPin('')).toEqual({ ok: false });
    expect(validateLanPin('12')).toEqual({ ok: false });
    expect(validateLanPin('abcd')).toEqual({ ok: false });
  });
});

describe('buildTenantLanUrl (Round-15 D14)', () => {
  it('appends the tenant parameter', () => {
    expect(buildTenantLanUrl('http://192.168.1.5:5173', 'myschool')).toBe(
      'http://192.168.1.5:5173/?tenant=myschool'
    );
  });

  it('replaces an existing tenant parameter', () => {
    expect(buildTenantLanUrl('https://school.example.com/?tenant=old', 'newone')).toBe(
      'https://school.example.com/?tenant=newone'
    );
  });

  it('keeps other query parameters and encodes the tenant', () => {
    const url = buildTenantLanUrl('https://school.example.com/?lang=ur', 'my school');
    expect(url).toContain('lang=ur');
    expect(url).toContain('tenant=my+school');
  });

  it('returns the base unchanged when no tenant is known', () => {
    expect(buildTenantLanUrl('http://192.168.1.5:5173', '')).toBe('http://192.168.1.5:5173');
    expect(buildTenantLanUrl('http://192.168.1.5:5173', null)).toBe('http://192.168.1.5:5173');
  });
});
