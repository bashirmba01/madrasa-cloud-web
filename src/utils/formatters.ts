import { dataService } from '../services/dataService';
import { formatCurrency as intlFormatCurrency } from './currency';
import { MadrasaSettings } from '../types';

export function formatCurrency(
  amount: number | string | null | undefined,
  customSettings?: Partial<MadrasaSettings> | null
): string {
  const currentSettings = customSettings || dataService.getSettings();
  return intlFormatCurrency(amount, currentSettings);
}

export function formatNumber(num: number): string {
  return new Intl.NumberFormat('en-PK').format(num);
}

/** Format any Date as a local (Asia/Karachi) YYYY-MM-DD calendar date. */
export function toLocalIsoDate(d: Date, timeZone = 'Asia/Karachi'): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  } catch {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
}

export function getLocalTodayIso(timeZone = 'Asia/Karachi'): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}

export function getLocalNowIsoStamp(): string {
  return getLocalTodayIso('Asia/Karachi');
}

export function isValidPhone(phone?: string | null): boolean {
  if (!phone) return false;
  const trimmed = String(phone).trim();
  if (!trimmed || /[a-zA-Z]/.test(trimmed)) return false;
  const digits = trimmed.replace(/[^0-9]/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

export function generateReceiptNo(prefix: 'FEE' | 'RCT' | 'SLP'): string {
  const d = new Date();
  const yy = String(d.getFullYear()).slice(2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${prefix}-${yy}${mm}${dd}${hh}${min}${ss}`;
}

export function getTodayHijriDate(): { hijri: string; gregorian: string } {
  const today = new Date();
  const gregorian = today.toLocaleDateString('en-GB', {
    timeZone: 'Asia/Karachi',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  // Calculate approximate Hijri date using Intl without doubling AH -> AHH
  try {
    const hijriFormatter = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      timeZone: 'Asia/Karachi',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const rawHijri = hijriFormatter.format(today).trim();
    const hijri = /AH$/i.test(rawHijri) ? rawHijri : `${rawHijri} AH`;
    return { hijri, gregorian };
  } catch {
    return { hijri: '1447 AH — رمضان المبارك', gregorian };
  }
}

export function createWhatsAppLink(phone: string, text: string, defaultCountryCode?: string): string {
  if (!isValidPhone(phone)) return '';
  let clean = phone.replace(/[^0-9]/g, '');
  const settings = dataService.getSettings();
  const rawPrefix = (defaultCountryCode || (settings as any).countryPhoneCode || '92').replace(/[^0-9]/g, '');

  if (phone.trim().startsWith('+')) {
    return `https://wa.me/${clean}?text=${encodeURIComponent(text)}`;
  }
  if (clean.startsWith('00')) {
    clean = clean.slice(2);
    return `https://wa.me/${clean}?text=${encodeURIComponent(text)}`;
  }
  if (clean.startsWith('0')) {
    clean = rawPrefix + clean.slice(1);
  } else if (clean.length <= 10 && !clean.startsWith(rawPrefix)) {
    clean = rawPrefix + clean;
  }
  return `https://wa.me/${clean}?text=${encodeURIComponent(text)}`;
}
