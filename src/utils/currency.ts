import { MadrasaSettings } from '../types';

export interface CurrencyDefinition {
  code: string;
  symbol: string;
  nativeSymbol: string;
  name: string;
  nameUrdu: string;
  country: string;
  countryFlag: string;
  defaultPosition: 'prefix' | 'suffix';
  defaultDecimals: number;
}

export const SUPPORTED_CURRENCIES: CurrencyDefinition[] = [
  {
    code: 'PKR',
    symbol: 'Rs',
    nativeSymbol: '₨',
    name: 'Pakistani Rupee',
    nameUrdu: 'پاکستانی روپیہ',
    country: 'Pakistan',
    countryFlag: '🇵🇰',
    defaultPosition: 'prefix',
    defaultDecimals: 0,
  },
  {
    code: 'USD',
    symbol: '$',
    nativeSymbol: '$',
    name: 'US Dollar',
    nameUrdu: 'امریکی ڈالر',
    country: 'United States',
    countryFlag: '🇺🇸',
    defaultPosition: 'prefix',
    defaultDecimals: 2,
  },
  {
    code: 'AED',
    symbol: 'AED',
    nativeSymbol: 'د.إ',
    name: 'UAE Dirham',
    nameUrdu: 'اماراتی درہم',
    country: 'United Arab Emirates',
    countryFlag: '🇦🇪',
    defaultPosition: 'suffix',
    defaultDecimals: 2,
  },
  {
    code: 'SAR',
    symbol: 'SAR',
    nativeSymbol: 'ر.س',
    name: 'Saudi Riyal',
    nameUrdu: 'سعودی ریال',
    country: 'Saudi Arabia',
    countryFlag: '🇸🇦',
    defaultPosition: 'suffix',
    defaultDecimals: 2,
  },
  {
    code: 'QAR',
    symbol: 'QAR',
    nativeSymbol: 'ر.ق',
    name: 'Qatari Riyal',
    nameUrdu: 'قطری ریال',
    country: 'Qatar',
    countryFlag: '🇶🇦',
    defaultPosition: 'suffix',
    defaultDecimals: 2,
  },
  {
    code: 'OMR',
    symbol: 'OMR',
    nativeSymbol: 'ر.ع',
    name: 'Omani Rial',
    nameUrdu: 'عمانی ریال',
    country: 'Oman',
    countryFlag: '🇴🇲',
    defaultPosition: 'suffix',
    defaultDecimals: 2,
  },
  {
    code: 'KWD',
    symbol: 'KWD',
    nativeSymbol: 'د.ك',
    name: 'Kuwaiti Dinar',
    nameUrdu: 'کویتی دینار',
    country: 'Kuwait',
    countryFlag: '🇰🇼',
    defaultPosition: 'suffix',
    defaultDecimals: 2,
  },
  {
    code: 'BHD',
    symbol: 'BHD',
    nativeSymbol: 'د.ب',
    name: 'Bahraini Dinar',
    nameUrdu: 'بحرینی دینار',
    country: 'Bahrain',
    countryFlag: '🇧🇭',
    defaultPosition: 'suffix',
    defaultDecimals: 2,
  },
  {
    code: 'EUR',
    symbol: '€',
    nativeSymbol: '€',
    name: 'Euro',
    nameUrdu: 'یورو',
    country: 'European Union',
    countryFlag: '🇪🇺',
    defaultPosition: 'prefix',
    defaultDecimals: 2,
  },
  {
    code: 'GBP',
    symbol: '£',
    nativeSymbol: '£',
    name: 'British Pound',
    nameUrdu: 'برطانوی پاؤنڈ',
    country: 'United Kingdom',
    countryFlag: '🇬🇧',
    defaultPosition: 'prefix',
    defaultDecimals: 2,
  },
  {
    code: 'CAD',
    symbol: 'CA$',
    nativeSymbol: '$',
    name: 'Canadian Dollar',
    nameUrdu: 'کینیڈین ڈالر',
    country: 'Canada',
    countryFlag: '🇨🇦',
    defaultPosition: 'prefix',
    defaultDecimals: 2,
  },
  {
    code: 'AUD',
    symbol: 'A$',
    nativeSymbol: '$',
    name: 'Australian Dollar',
    nameUrdu: 'آسٹریلین ڈالر',
    country: 'Australia',
    countryFlag: '🇦🇺',
    defaultPosition: 'prefix',
    defaultDecimals: 2,
  },
  {
    code: 'TRY',
    symbol: '₺',
    nativeSymbol: '₺',
    name: 'Turkish Lira',
    nameUrdu: 'ترکش لیرا',
    country: 'Turkey',
    countryFlag: '🇹🇷',
    defaultPosition: 'prefix',
    defaultDecimals: 2,
  },
  {
    code: 'INR',
    symbol: '₹',
    nativeSymbol: '₹',
    name: 'Indian Rupee',
    nameUrdu: 'بھارتی روپیہ',
    country: 'India',
    countryFlag: '🇮🇳',
    defaultPosition: 'prefix',
    defaultDecimals: 0,
  },
  {
    code: 'AFN',
    symbol: 'AFN',
    nativeSymbol: '؋',
    name: 'Afghan Afghani',
    nameUrdu: 'افغان افغانی',
    country: 'Afghanistan',
    countryFlag: '🇦🇫',
    defaultPosition: 'suffix',
    defaultDecimals: 0,
  },
  {
    code: 'BDT',
    symbol: 'BDT',
    nativeSymbol: '৳',
    name: 'Bangladeshi Taka',
    nameUrdu: 'بنگلہ دیشی ٹکا',
    country: 'Bangladesh',
    countryFlag: '🇧🇩',
    defaultPosition: 'prefix',
    defaultDecimals: 0,
  },
  {
    code: 'MYR',
    symbol: 'RM',
    nativeSymbol: 'RM',
    name: 'Malaysian Ringgit',
    nameUrdu: 'ملائیشین رنگٹ',
    country: 'Malaysia',
    countryFlag: '🇲🇾',
    defaultPosition: 'prefix',
    defaultDecimals: 2,
  },
];

export interface CountryPreset {
  id: string;
  name: string;
  nameUrdu: string;
  flag: string;
  currencyCode: string;
  currencySymbol: string;
  position: 'prefix' | 'suffix';
  decimals: number;
  taxName: string;
  taxRate: number;
  taxIdLabel: string;
  dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'MM/DD/YYYY';
}

export const COUNTRY_PRESETS: CountryPreset[] = [
  {
    id: 'PK',
    name: 'Pakistan Standard',
    nameUrdu: 'پاکستانی معیار',
    flag: '🇵🇰',
    currencyCode: 'PKR',
    currencySymbol: 'Rs',
    position: 'prefix',
    decimals: 0,
    taxName: 'FBR Tax',
    taxRate: 0,
    taxIdLabel: 'NTN / STRN',
    dateFormat: 'DD/MM/YYYY',
  },
  {
    id: 'AE',
    name: 'UAE & GCC Standard',
    nameUrdu: 'متحدہ عرب امارات و خلیجی معیار',
    flag: '🇦🇪',
    currencyCode: 'AED',
    currencySymbol: 'AED',
    position: 'suffix',
    decimals: 2,
    taxName: 'VAT',
    taxRate: 5,
    taxIdLabel: 'TRN Number',
    dateFormat: 'DD/MM/YYYY',
  },
  {
    id: 'SA',
    name: 'Saudi Arabia (KSA) Standard',
    nameUrdu: 'سعودی عرب معیار',
    flag: '🇸🇦',
    currencyCode: 'SAR',
    currencySymbol: 'SAR',
    position: 'suffix',
    decimals: 2,
    taxName: 'ZATCA VAT',
    taxRate: 15,
    taxIdLabel: 'Tax Identification No.',
    dateFormat: 'DD/MM/YYYY',
  },
  {
    id: 'US',
    name: 'United States & Global Standard',
    nameUrdu: 'امریکی و گلوبل معیار',
    flag: '🇺🇸',
    currencyCode: 'USD',
    currencySymbol: '$',
    position: 'prefix',
    decimals: 2,
    taxName: 'Sales Tax',
    taxRate: 0,
    taxIdLabel: 'EIN / Tax ID',
    dateFormat: 'MM/DD/YYYY',
  },
  {
    id: 'GB',
    name: 'United Kingdom Standard',
    nameUrdu: 'برطانوی معیار',
    flag: '🇬🇧',
    currencyCode: 'GBP',
    currencySymbol: '£',
    position: 'prefix',
    decimals: 2,
    taxName: 'HMRC VAT',
    taxRate: 20,
    taxIdLabel: 'VAT Registration No.',
    dateFormat: 'DD/MM/YYYY',
  },
];

/**
 * Normalize a stored currency symbol to the single display standard
 * (Round-15 D19): "Rs." / "Rs" / "PKR" all render as "Rs" so money
 * always reads "Rs 8,300" — never "Rs. 8,300" dot artifacts.
 */
export function normalizeCurrencySymbol(symbol?: string | null): string {
  const s = String(symbol || '').trim();
  if (!s || s === 'Rs.' || s === 'PKR' || s === '₨') return 'Rs';
  return s;
}

/**
 * Formats any monetary amount according to the international currency configuration.
 *
 * Examples:
 * - formatCurrency(8300, { currencySymbol: 'Rs.', currencyPosition: 'prefix', currencyDecimalPlaces: 0 }) -> "Rs 8,300"
 * - formatCurrency(-500, { currencySymbol: 'Rs' }) -> "-Rs 500"
 * - formatCurrency(1500, { currencySymbol: '$', currencyPosition: 'prefix', currencyDecimalPlaces: 2 }) -> "$ 1,500.00"
 * - formatCurrency(1500, { currencySymbol: 'AED', currencyPosition: 'suffix', currencyDecimalPlaces: 2 }) -> "1,500.00 AED"
 */
export function formatCurrency(
  amount: number | string | null | undefined,
  settings?: Partial<MadrasaSettings> | null
): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : Number(amount || 0);
  const safeNum = isNaN(num) ? 0 : num;

  const symbol = normalizeCurrencySymbol(settings?.currencySymbol || settings?.currency);
  const position = settings?.currencyPosition || 'prefix';
  const decimals = settings?.currencyDecimalPlaces ?? 0;

  const sign = safeNum < 0 ? '-' : '';
  const formattedNumber = Math.abs(safeNum).toLocaleString('en-PK', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  if (position === 'suffix') {
    return `${sign}${formattedNumber} ${symbol}`;
  }
  return `${sign}${symbol} ${formattedNumber}`;
}

/**
 * Extracts active currency symbol safely
 */
export function getCurrencySymbol(settings?: Partial<MadrasaSettings> | null): string {
  return normalizeCurrencySymbol(settings?.currencySymbol || settings?.currency);
}

/**
 * Extracts active currency code safely
 */
export function getCurrencyCode(settings?: Partial<MadrasaSettings> | null): string {
  return settings?.currencyCode || 'PKR';
}
