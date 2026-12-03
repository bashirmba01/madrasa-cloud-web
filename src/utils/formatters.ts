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
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  // Calculate approximate Hijri date using Intl
  try {
    const hijriFormatter = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const hijri = hijriFormatter.format(today);
    return { hijri: `${hijri}H`, gregorian };
  } catch {
    return { hijri: '1447H — رمضان المبارك', gregorian };
  }
}

export function createWhatsAppLink(phone: string, text: string, defaultCountryCode?: string): string {
  let clean = phone.replace(/[^0-9]/g, '');
  const settings = dataService.getSettings();
  const rawPrefix = (defaultCountryCode || (settings as any).countryPhoneCode || '92').replace(/[^0-9]/g, '');

  if (phone.trim().startsWith('+')) {
    // Already explicitly prefixed with international + code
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
