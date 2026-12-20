import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  resolveSidebarBg,
  clampSidebarBgVisibility,
  normalizeSidebarBgMode,
  sidebarWatermarkOpacity,
} from '../src/utils/sidebarBg';
import { mergeSettingsSecrets } from '../src/services/financeLock';

/**
 * Customizable sidebar background (Settings → Sidebar Background).
 *
 * Modes: default art | custom image | logo | brand name | none, with
 * a 0–100% visibility slider. Missing assets fall back to the
 * default artwork (never an empty sidebar). The resolver feeds CSS
 * variables consumed by .awais-sidebar-art in src/index.css; the
 * dark overlay above the art keeps nav text AA-readable.
 */

const ROOT = process.cwd();
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');

describe('sidebar background mode resolution', () => {
  it('defaults to the bundled artwork', () => {
    const r = resolveSidebarBg({});
    expect(r.effectiveMode).toBe('default');
    expect(r.artImage).toBeNull();
    expect(r.watermark).toBeNull();
    expect(r.fellBack).toBe(false);
    expect(r.cssVars['--sb-art-opacity']).toBe('1');
    expect(r.cssVars['--sb-art-image']).toBeUndefined();
  });

  it('custom mode uses the uploaded image', () => {
    const r = resolveSidebarBg({
      sidebarBgMode: 'custom',
      sidebarBgImageUrl: 'data:image/png;base64,AAA',
      sidebarBgVisibility: 60,
    });
    expect(r.effectiveMode).toBe('custom');
    expect(r.artImage).toBe('data:image/png;base64,AAA');
    expect(r.cssVars['--sb-art-image']).toBe('url("data:image/png;base64,AAA")');
    expect(r.cssVars['--sb-art-opacity']).toBe('0.6');
    expect(r.fellBack).toBe(false);
  });

  it('custom mode without an image falls back to default art', () => {
    const r = resolveSidebarBg({ sidebarBgMode: 'custom', sidebarBgImageUrl: '' });
    expect(r.effectiveMode).toBe('default');
    expect(r.requestedMode).toBe('custom');
    expect(r.fellBack).toBe(true);
    expect(r.artImage).toBeNull();
  });

  it('logo mode uses the school logo', () => {
    const r = resolveSidebarBg({ sidebarBgMode: 'logo', logoUrl: 'data:image/png;base64,LOGO' });
    expect(r.effectiveMode).toBe('logo');
    expect(r.artImage).toBe('data:image/png;base64,LOGO');
    expect(r.fellBack).toBe(false);
  });

  it('logo mode without a logo falls back to default art', () => {
    const r = resolveSidebarBg({ sidebarBgMode: 'logo', logoUrl: '' });
    expect(r.effectiveMode).toBe('default');
    expect(r.fellBack).toBe(true);
  });

  it('brand mode renders the school name as watermark', () => {
    const r = resolveSidebarBg({ sidebarBgMode: 'brand', schoolNameEn: 'MBA School' });
    expect(r.effectiveMode).toBe('brand');
    expect(r.watermark).toBe('MBA School');
    expect(r.artImage).toBeNull();
    // Brand mode must suppress the bundled artwork: without an explicit
    // 'none', the CSS var(--sb-art-image, url(default)) fallback paints
    // Default Art and brand mode looks identical to Default Art.
    expect(r.cssVars['--sb-art-image']).toBe('none');
  });

  it('none mode suppresses the bundled artwork image too', () => {
    const r = resolveSidebarBg({ sidebarBgMode: 'none' });
    expect(r.cssVars['--sb-art-image']).toBe('none');
  });

  it('default/custom/logo modes do not suppress the art image', () => {
    expect(resolveSidebarBg({ sidebarBgMode: 'default' }).cssVars['--sb-art-image']).toBeUndefined();
    expect(
      resolveSidebarBg({ sidebarBgMode: 'custom', sidebarBgImageUrl: 'data:image/png;base64,AAA' }).cssVars['--sb-art-image']
    ).toContain('data:image/png');
    expect(
      resolveSidebarBg({ sidebarBgMode: 'logo', logoUrl: 'data:image/png;base64,BBB' }).cssVars['--sb-art-image']
    ).toContain('data:image/png');
  });

  it('brand mode prefers the caller display name and falls back when empty', () => {
    expect(resolveSidebarBg({ sidebarBgMode: 'brand' }, 'Urdu Name').watermark).toBe('Urdu Name');
    const r = resolveSidebarBg({ sidebarBgMode: 'brand', schoolNameEn: '  ' });
    expect(r.effectiveMode).toBe('default');
    expect(r.fellBack).toBe(true);
  });

  it('none mode hides the artwork entirely', () => {
    const r = resolveSidebarBg({ sidebarBgMode: 'none', sidebarBgVisibility: 80 });
    expect(r.effectiveMode).toBe('none');
    expect(r.cssVars['--sb-art-opacity']).toBe('0');
    expect(r.watermark).toBeNull();
  });

  it('unknown stored modes normalize to default', () => {
    expect(normalizeSidebarBgMode('bogus')).toBe('default');
    expect(normalizeSidebarBgMode(undefined)).toBe('default');
    expect(resolveSidebarBg({ sidebarBgMode: 'bogus' }).effectiveMode).toBe('default');
  });

  it('escapes quotes in image URLs so the CSS var cannot break out', () => {
    const r = resolveSidebarBg({ sidebarBgMode: 'custom', sidebarBgImageUrl: 'x");}evil{' });
    expect(r.cssVars['--sb-art-image']).toBe('url("x\\");}evil{")');
  });
});

describe('sidebar background visibility', () => {
  it('clamps to 0–100 with default 100', () => {
    expect(clampSidebarBgVisibility(undefined)).toBe(100);
    expect(clampSidebarBgVisibility(null)).toBe(100);
    expect(clampSidebarBgVisibility(-20)).toBe(0);
    expect(clampSidebarBgVisibility(250)).toBe(100);
    expect(clampSidebarBgVisibility(42.6)).toBe(43);
  });

  it('visibility 0 hides the art but keeps the mode', () => {
    const r = resolveSidebarBg({ sidebarBgMode: 'default', sidebarBgVisibility: 0 });
    expect(r.effectiveMode).toBe('default');
    expect(r.cssVars['--sb-art-opacity']).toBe('0');
  });

  it('watermark opacity scales with visibility and stays subtle', () => {
    expect(sidebarWatermarkOpacity(100)).toBeCloseTo(0.16);
    expect(sidebarWatermarkOpacity(50)).toBeCloseTo(0.08);
    expect(sidebarWatermarkOpacity(0)).toBe(0);
  });
});

describe('sidebar background persistence', () => {
  it('survives a storage round-trip (settings JSON)', () => {
    const settings = {
      sidebarBgMode: 'custom' as const,
      sidebarBgImageUrl: 'data:image/webp;base64,ZZZ',
      sidebarBgVisibility: 35,
      logoUrl: 'data:image/png;base64,LOGO',
    };
    const restored = JSON.parse(JSON.stringify(settings));
    const r = resolveSidebarBg(restored);
    expect(r.effectiveMode).toBe('custom');
    expect(r.artImage).toBe('data:image/webp;base64,ZZZ');
    expect(r.visibility).toBe(35);
  });

  it('cloud-pull settings merge keeps incoming sidebar background keys', () => {
    const incoming = {
      sidebarBgMode: 'brand',
      sidebarBgImageUrl: 'data:image/png;base64,NEW',
      sidebarBgVisibility: 70,
      financialPin: '',
    };
    const current = { sidebarBgMode: 'default', financialPin: 's256i$abc' };
    const merged = mergeSettingsSecrets(incoming, current);
    expect(merged.sidebarBgMode).toBe('brand');
    expect(merged.sidebarBgImageUrl).toBe('data:image/png;base64,NEW');
    expect(merged.sidebarBgVisibility).toBe(70);
    // Secret preservation still applies alongside the new keys.
    expect(merged.financialPin).toBe('s256i$abc');
  });

  it('settings defaults fill mode + visibility', () => {
    const ds = read('src/services/dataService.ts');
    expect(ds).toContain("s.sidebarBgMode = 'default'");
    expect(ds).toContain('s.sidebarBgVisibility = 100');
  });

  it('types declare the sidebar background settings', () => {
    const types = read('src/types/index.ts');
    expect(types).toContain("sidebarBgMode?: 'default' | 'custom' | 'logo' | 'brand' | 'none'");
    expect(types).toContain('sidebarBgImageUrl?: string');
    expect(types).toContain('sidebarBgVisibility?: number');
  });
});

describe('sidebar background wiring', () => {
  it('CSS consumes the art variables and keeps the AA overlay', () => {
    const css = read('src/index.css');
    expect(css).toContain('var(--sb-art-image');
    expect(css).toContain('var(--sb-art-opacity');
    expect(css).toContain("url('./assets/sidebar-art.webp')");
    expect(css).toContain('rgba(4, 12, 10, 0.88)');
    expect(css).toContain("[data-sb-bg='logo']");
    expect(css).toContain('.sidebar-bg-watermark');
    expect(css).toContain('.awais-sidebar-art::after');
  });

  it('desktop sidebar applies the resolved background + watermark', () => {
    const sidebar = read('src/components/layout/Sidebar.tsx');
    expect(sidebar).toContain('resolveSidebarBg(settings, displayName)');
    expect(sidebar).toContain('data-sb-bg={sidebarBg.effectiveMode}');
    expect(sidebar).toContain('sidebar-bg-watermark');
    // Watermark renders from the resolved settings (not form state):
    expect(sidebar).toContain('{sidebarBg.watermark && !collapsed && (');
    expect(sidebar).toContain('{sidebarBg.watermark}');
  });

  it('watermark paints above the glass overlay (regression: buried watermark)', () => {
    const css = read('src/index.css');
    const wm = css.match(/\.sidebar-bg-watermark\s*\{[^}]*z-index:\s*(\d+)/);
    const overlay = css.match(/\.awais-sidebar-art::after\s*\{[^}]*z-index:\s*(\d+)/);
    expect(wm).not.toBeNull();
    expect(overlay).not.toBeNull();
    // ::after paints after children at equal z-index, so the watermark
    // must sit strictly above it or the dark gradient + backdrop blur
    // bury the 0.16-opacity text (live defect: preview showed the
    // watermark, the real sidebar appeared to show only Default Art).
    expect(Number(wm![1])).toBeGreaterThan(Number(overlay![1]));
  });

  it('watermark anchors to the nav zone above the footer (regression: hidden behind footer card)', () => {
    const sidebar = read('src/components/layout/Sidebar.tsx');
    const app = read('src/App.tsx');
    const css = read('src/index.css');
    // Watermark must render INSIDE the nav zone (flex-1 area above the
    // Campus Cloud card + footer), not as an aside-level child anchored
    // to the sidebar bottom where the footer card covered it.
    const zoneIdx = sidebar.indexOf('sidebar-nav-zone');
    const wmIdx = sidebar.indexOf('sidebar-bg-watermark');
    expect(zoneIdx).toBeGreaterThan(-1);
    expect(wmIdx).toBeGreaterThan(zoneIdx);
    expect(sidebar).toContain('sidebar-watermark-spacer');
    // Mobile drawer mirrors the same structure.
    expect(app).toContain('sidebar-nav-zone');
    expect(app).toContain('sidebar-watermark-spacer');
    // CSS keeps the small bottom offset (now relative to the nav zone)
    // and caps height so it can never spill under the footer.
    expect(css).toMatch(/\.sidebar-bg-watermark\s*\{[^}]*bottom:\s*12px/);
    expect(css).toMatch(/\.sidebar-bg-watermark\s*\{[^}]*max-height:\s*calc\(100% - 24px\)/);
  });

  it('mobile drawer follows the same setting', () => {
    const app = read('src/App.tsx');
    expect(app).toContain('mobileSidebarBg');
    expect(app).toContain('data-sb-bg={mobileSidebarBg.effectiveMode}');
    expect(app).toContain('sidebar-bg-watermark');
  });

  it('Settings offers modes, validated upload, slider and live preview', () => {
    const view = read('src/components/settings/SettingsView.tsx');
    expect(view).toContain('Sidebar Background (Glass Menu Artwork)');
    expect(view).toContain('handleSidebarBgImageUpload');
    expect(view).toContain('10 * 1024 * 1024');
    expect(view).toContain("['image/png', 'image/jpeg', 'image/webp']");
    expect(view).toContain('sidebarBgVisibility');
    expect(view).toContain('previewBg');
    expect(view).toContain('No school logo uploaded yet');
  });
});
