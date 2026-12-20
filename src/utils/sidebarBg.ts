/**
 * Sidebar background resolution (Awais glass sidebar customization).
 *
 * Pure helpers, free of React/DOM imports, so they can be unit-tested
 * in a plain Node environment (tests/sidebarBg.test.ts). The CSS in
 * src/index.css (.awais-sidebar-art) consumes the CSS variables this
 * module produces:
 *
 *   --sb-art-image    background image for the art layer
 *                     (absent = bundled default books/graduation art)
 *   --sb-art-opacity  art layer opacity 0–1 (visibility setting)
 *
 * Modes:
 *   default  bundled books/graduation artwork
 *   custom   school-uploaded image (data URL, downscaled ≤1024px wide)
 *   logo     school logo, large and subtle at the sidebar bottom
 *   brand    school name as a large subtle watermark text
 *   none     plain glass (no artwork)
 *
 * Fallbacks (never an empty/broken sidebar): custom with no image,
 * logo with no logo uploaded, and brand with no school name all fall
 * back to the default artwork and report `fellBack: true` so Settings
 * can show a hint.
 */

export type SidebarBgMode = 'default' | 'custom' | 'logo' | 'brand' | 'none';

export interface SidebarBgSettingsLike {
  sidebarBgMode?: SidebarBgMode | string;
  sidebarBgImageUrl?: string;
  sidebarBgVisibility?: number;
  logoUrl?: string;
  schoolNameEn?: string;
  madrasaNameEn?: string;
}

export interface ResolvedSidebarBg {
  /** Mode actually rendered after fallbacks. */
  effectiveMode: SidebarBgMode;
  /** Mode the user picked (before fallback). */
  requestedMode: SidebarBgMode;
  /** True when the requested mode could not render and default art is shown. */
  fellBack: boolean;
  /** Art image URL, or null to use the bundled default artwork. */
  artImage: string | null;
  /** Watermark text for brand mode, else null. */
  watermark: string | null;
  /** Clamped visibility 0–100. */
  visibility: number;
  /** CSS variables for the sidebar element. */
  cssVars: Record<string, string>;
}

export const SIDEBAR_BG_MODES: SidebarBgMode[] = ['default', 'custom', 'logo', 'brand', 'none'];

/** Clamp a visibility value to an integer 0–100 (default 100). */
export function clampSidebarBgVisibility(value: number | undefined | null): number {
  if (value === undefined || value === null || Number.isNaN(Number(value))) return 100;
  return Math.min(100, Math.max(0, Math.round(Number(value))));
}

/** Normalize an unknown stored mode value to a valid mode. */
export function normalizeSidebarBgMode(value: string | undefined | null): SidebarBgMode {
  return (SIDEBAR_BG_MODES as string[]).includes(value || '')
    ? (value as SidebarBgMode)
    : 'default';
}

/**
 * Resolve the effective sidebar background from settings.
 * `displayName` lets the caller pass the language-appropriate school
 * name for the brand watermark; when omitted the English name is used.
 */
export function resolveSidebarBg(
  settings: SidebarBgSettingsLike | undefined | null,
  displayName?: string
): ResolvedSidebarBg {
  const s = settings || {};
  const requestedMode = normalizeSidebarBgMode(s.sidebarBgMode);
  const visibility = clampSidebarBgVisibility(s.sidebarBgVisibility);

  let effectiveMode: SidebarBgMode = requestedMode;
  let artImage: string | null = null;
  let watermark: string | null = null;
  let fellBack = false;

  if (requestedMode === 'custom') {
    const img = (s.sidebarBgImageUrl || '').trim();
    if (img) {
      artImage = img;
    } else {
      effectiveMode = 'default';
      fellBack = true;
    }
  } else if (requestedMode === 'logo') {
    const logo = (s.logoUrl || '').trim();
    if (logo) {
      artImage = logo;
    } else {
      effectiveMode = 'default';
      fellBack = true;
    }
  } else if (requestedMode === 'brand') {
    const name = (displayName || s.schoolNameEn || s.madrasaNameEn || '').trim();
    if (name) {
      watermark = name;
    } else {
      effectiveMode = 'default';
      fellBack = true;
    }
  }

  const opacity = effectiveMode === 'none' ? 0 : visibility / 100;
  const cssVars: Record<string, string> = {
    '--sb-art-opacity': String(opacity),
  };
  if (artImage) {
    // Escape quotes/backslashes so a data URL can never break out of url("…").
    cssVars['--sb-art-image'] = `url("${artImage.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}")`;
  } else if (effectiveMode === 'brand' || effectiveMode === 'none') {
    // Brand/none modes must NOT fall back to the bundled artwork: the
    // watermark (or plain glass) is the background. Without this the
    // CSS var(--sb-art-image, url(default)) fallback paints the
    // default art and brand mode looks identical to Default Art.
    cssVars['--sb-art-image'] = 'none';
  }

  return { effectiveMode, requestedMode, fellBack, artImage, watermark, visibility, cssVars };
}

/** Watermark text opacity for a given visibility (subtle by design). */
export function sidebarWatermarkOpacity(visibility: number): number {
  return (clampSidebarBgVisibility(visibility) / 100) * 0.16;
}
