import { MadrasaSettings } from '../types';

export type LoginHeroPresetId = 'emerald' | 'royal_blue' | 'indigo' | 'amber_gold' | 'crimson' | 'custom';

export interface LoginThemePreset {
  id: Exclude<LoginHeroPresetId, 'custom'>;
  labelEn: string;
  labelUr: string;
  primaryHex: string;
  secondaryHex: string;
  titleColorHex: string;
  glowHex: string;
}

export const LOGIN_THEME_PRESETS: Record<Exclude<LoginHeroPresetId, 'custom'>, LoginThemePreset> = {
  emerald: {
    id: 'emerald',
    labelEn: 'Emerald Teal (Classic)',
    labelUr: 'زمردی سبز (کلاسک)',
    primaryHex: '#0A6B63',
    secondaryHex: '#042522',
    titleColorHex: '#9CFFE3',
    glowHex: '#39FFC8',
  },
  royal_blue: {
    id: 'royal_blue',
    labelEn: 'Royal Sapphire Blue',
    labelUr: 'شاہی نیلا (رائل بلو)',
    primaryHex: '#1D4ED8',
    secondaryHex: '#091938',
    titleColorHex: '#BAE6FD',
    glowHex: '#38BDF8',
  },
  indigo: {
    id: 'indigo',
    labelEn: 'Midnight Indigo',
    labelUr: 'گہرا انڈیگو',
    primaryHex: '#4338CA',
    secondaryHex: '#13103A',
    titleColorHex: '#E0E7FF',
    glowHex: '#818CF8',
  },
  amber_gold: {
    id: 'amber_gold',
    labelEn: 'Royal Gold & Amber',
    labelUr: 'سنہری گولڈ و امبر',
    primaryHex: '#B45309',
    secondaryHex: '#231608',
    titleColorHex: '#FDE68A',
    glowHex: '#FBBF24',
  },
  crimson: {
    id: 'crimson',
    labelEn: 'Ruby Maroon & Crimson',
    labelUr: 'یاقوتی سرخ و مہرون',
    primaryHex: '#BE123C',
    secondaryHex: '#2A0712',
    titleColorHex: '#FFE4E6',
    glowHex: '#FB7185',
  },
};

function darkenHex(hex: string, factor = 0.28): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#042522';
  const r = Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * factor));
  const g = Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * factor));
  const b = Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * factor));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function resolveLoginTheme(settings?: Partial<MadrasaSettings> | null, isEn = true) {
  const presetKey = settings?.loginHeroPreset && settings.loginHeroPreset !== 'custom' && LOGIN_THEME_PRESETS[settings.loginHeroPreset]
    ? settings.loginHeroPreset
    : 'emerald';
  const preset = LOGIN_THEME_PRESETS[presetKey];

  const customHex = settings?.loginThemeColor && /^#[0-9A-Fa-f]{6}$/.test(settings.loginThemeColor)
    ? settings.loginThemeColor
    : '';

  const accentHex = settings?.loginHeroPreset === 'custom' && customHex ? customHex : (customHex || preset.primaryHex);
  const darkBaseHex = settings?.loginHeroPreset === 'custom' && customHex ? darkenHex(customHex, 0.24) : preset.secondaryHex;
  const titleHex = settings?.loginHeroPreset === 'custom' && customHex ? '#FFFFFF' : preset.titleColorHex;
  const glowHex = settings?.loginHeroPreset === 'custom' && customHex ? customHex : preset.glowHex;

  const fallbackNameEn = settings?.schoolNameEn || settings?.madrasaNameEn || 'School & University ERP';
  const fallbackNameUr = settings?.schoolNameUr || settings?.madrasaNameUr || 'اسکول و یونیورسٹی کلاؤڈ پورٹل';

  const heroTitle = isEn
    ? (settings?.loginTitleEn?.trim() || fallbackNameEn)
    : (settings?.loginTitleUr?.trim() || fallbackNameUr);

  const heroSubtitle = isEn
    ? (settings?.loginSubtitleEn?.trim() || 'Academic ERP & Multi-Role Educational Cloud Portal')
    : (settings?.loginSubtitleUr?.trim() || 'تعلیمی و تدریسی اکیڈمک کلاؤڈ پورٹل');

  return {
    accentHex,
    darkBaseHex,
    titleHex,
    glowHex,
    heroTitle,
    heroSubtitle,
    heroGradientStyle: {
      background: `linear-gradient(165deg, ${darkBaseHex} 0%, ${accentHex} 58%, ${darkBaseHex} 100%)`,
    } as React.CSSProperties,
    buttonStyle: {
      backgroundColor: accentHex,
    } as React.CSSProperties,
  };
}
