/**
 * Slip (challan / receipt / ID card) header options.
 *
 * Bashir's order: the top of every printed slip gets a configurable header —
 * Logo, School Name, Logo + Name, or a Custom Image — with the name and the
 * image scalable so the branding can be made big on thermal/A4 prints.
 *
 * Pure helpers (no React) so the layout decisions are unit-testable.
 */

export type SlipHeaderMode = 'logo' | 'name' | 'logo_name' | 'custom_image';
export type SlipHeaderAlign = 'left' | 'center' | 'right';

export interface SlipHeaderSettingsLike {
  logoUrl?: string;
  logoScale?: number;
  slipHeaderMode?: SlipHeaderMode;
  slipHeaderImageUrl?: string;
  slipHeaderImageScale?: number;
  slipHeaderNameScale?: number;
  slipHeaderNameBold?: boolean;
  slipHeaderAlign?: SlipHeaderAlign;
}

export interface SlipHeaderLayout {
  mode: SlipHeaderMode;
  showLogo: boolean;
  showName: boolean;
  showCustomImage: boolean;
  /** Effective image src for the logo slot ('' when none). */
  logoSrc: string;
  /** Effective image src for the custom-image slot ('' when none). */
  customImageSrc: string;
  logoScalePct: number;
  imageScalePct: number;
  nameScalePct: number;
  nameBold: boolean;
  align: SlipHeaderAlign;
}

export const SLIP_HEADER_MODES: SlipHeaderMode[] = ['logo', 'name', 'logo_name', 'custom_image'];

export function clampPct(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function normalizeSlipHeaderMode(value: unknown): SlipHeaderMode {
  return SLIP_HEADER_MODES.includes(value as SlipHeaderMode) ? (value as SlipHeaderMode) : 'logo_name';
}

export function normalizeSlipHeaderAlign(value: unknown): SlipHeaderAlign {
  return value === 'left' || value === 'right' ? value : 'center';
}

/**
 * Resolve what a slip header should render for the given settings.
 * Fallbacks keep a slip from ever printing an empty header:
 *  - custom_image without an image -> logo+name
 *  - logo without a logo -> name
 *  - logo_name without a logo -> name
 */
export function slipHeaderLayout(settings: SlipHeaderSettingsLike | null | undefined): SlipHeaderLayout {
  const s = settings || {};
  const mode = normalizeSlipHeaderMode(s.slipHeaderMode);
  const logoSrc = typeof s.logoUrl === 'string' ? s.logoUrl.trim() : '';
  const customImageSrc = typeof s.slipHeaderImageUrl === 'string' ? s.slipHeaderImageUrl.trim() : '';

  let showLogo = false;
  let showName = false;
  let showCustomImage = false;

  if (mode === 'custom_image' && customImageSrc) {
    showCustomImage = true;
  } else if (mode === 'logo' && logoSrc) {
    showLogo = true;
  } else if (mode === 'name') {
    showName = true;
  } else {
    // logo_name, plus fallbacks for logo/custom_image with no image.
    showName = true;
    showLogo = Boolean(logoSrc);
  }

  return {
    mode,
    showLogo,
    showName,
    showCustomImage,
    logoSrc,
    customImageSrc,
    logoScalePct: clampPct(s.logoScale, 50, 200, 100),
    imageScalePct: clampPct(s.slipHeaderImageScale, 50, 300, 100),
    nameScalePct: clampPct(s.slipHeaderNameScale, 100, 300, 100),
    nameBold: s.slipHeaderNameBold !== false,
    align: normalizeSlipHeaderAlign(s.slipHeaderAlign),
  };
}

/** Scaled pixel height for a header image given its base height. */
export function slipImageHeightPx(basePx: number, scalePct: number): number {
  return Math.max(8, Math.round(basePx * (scalePct / 100)));
}

/** Scaled font size (px) for the school name given its base size. */
export function slipNameFontPx(basePx: number, scalePct: number): number {
  return Math.max(8, Math.round(basePx * (scalePct / 100)));
}

export function slipAlignClass(align: SlipHeaderAlign): string {
  return align === 'left' ? 'text-left items-start' : align === 'right' ? 'text-right items-end' : 'text-center items-center';
}

export function slipAlignItemsClass(align: SlipHeaderAlign): string {
  return align === 'left' ? 'justify-start' : align === 'right' ? 'justify-end' : 'justify-center';
}
