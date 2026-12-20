import { describe, it, expect } from 'vitest';
import {
  clampPct,
  normalizeSlipHeaderMode,
  normalizeSlipHeaderAlign,
  slipHeaderLayout,
  slipImageHeightPx,
  slipNameFontPx,
  slipAlignClass,
} from '../src/utils/slipHeader';

describe('slipHeaderLayout', () => {
  it('defaults to logo+name with logo shown when a logo exists', () => {
    const l = slipHeaderLayout({ logoUrl: 'data:image/png;base64,x' });
    expect(l.mode).toBe('logo_name');
    expect(l.showLogo).toBe(true);
    expect(l.showName).toBe(true);
    expect(l.showCustomImage).toBe(false);
    expect(l.align).toBe('center');
    expect(l.nameBold).toBe(true);
  });

  it('logo_name without a logo falls back to name only', () => {
    const l = slipHeaderLayout({});
    expect(l.showLogo).toBe(false);
    expect(l.showName).toBe(true);
  });

  it('logo mode hides the name when a logo exists', () => {
    const l = slipHeaderLayout({ slipHeaderMode: 'logo', logoUrl: 'data:x' });
    expect(l.showLogo).toBe(true);
    expect(l.showName).toBe(false);
  });

  it('logo mode without a logo falls back to name (never an empty header)', () => {
    const l = slipHeaderLayout({ slipHeaderMode: 'logo' });
    expect(l.showLogo).toBe(false);
    expect(l.showName).toBe(true);
  });

  it('name mode hides the logo even when one exists', () => {
    const l = slipHeaderLayout({ slipHeaderMode: 'name', logoUrl: 'data:x' });
    expect(l.showLogo).toBe(false);
    expect(l.showName).toBe(true);
  });

  it('custom_image shows only the custom image', () => {
    const l = slipHeaderLayout({
      slipHeaderMode: 'custom_image',
      slipHeaderImageUrl: 'data:img',
      logoUrl: 'data:x',
    });
    expect(l.showCustomImage).toBe(true);
    expect(l.showLogo).toBe(false);
    expect(l.showName).toBe(false);
    expect(l.customImageSrc).toBe('data:img');
  });

  it('custom_image without an image falls back to logo+name', () => {
    const l = slipHeaderLayout({ slipHeaderMode: 'custom_image', logoUrl: 'data:x' });
    expect(l.showCustomImage).toBe(false);
    expect(l.showLogo).toBe(true);
    expect(l.showName).toBe(true);
  });

  it('whitespace-only image urls count as missing', () => {
    const l = slipHeaderLayout({ slipHeaderMode: 'custom_image', slipHeaderImageUrl: '  ' });
    expect(l.showCustomImage).toBe(false);
    expect(l.showName).toBe(true);
  });

  it('clamps scales into their ranges', () => {
    const l = slipHeaderLayout({
      logoScale: 999,
      slipHeaderImageScale: 10,
      slipHeaderNameScale: 500,
    });
    expect(l.logoScalePct).toBe(200);
    expect(l.imageScalePct).toBe(50);
    expect(l.nameScalePct).toBe(300);
  });

  it('name scale floor is 100 (name can only grow)', () => {
    expect(slipHeaderLayout({ slipHeaderNameScale: 40 }).nameScalePct).toBe(100);
  });

  it('bold defaults on and can be turned off', () => {
    expect(slipHeaderLayout({}).nameBold).toBe(true);
    expect(slipHeaderLayout({ slipHeaderNameBold: false }).nameBold).toBe(false);
  });
});

describe('slip header scaling math', () => {
  it('name font scales 100-300%', () => {
    expect(slipNameFontPx(14, 100)).toBe(14);
    expect(slipNameFontPx(14, 200)).toBe(28);
    expect(slipNameFontPx(20, 300)).toBe(60);
  });

  it('image height scales with logo/image pct', () => {
    expect(slipImageHeightPx(36, 100)).toBe(36);
    expect(slipImageHeightPx(36, 150)).toBe(54);
    expect(slipImageHeightPx(56, 300)).toBe(168);
  });
});

describe('slip header normalization', () => {
  it('unknown mode falls back to logo_name', () => {
    expect(normalizeSlipHeaderMode('banner')).toBe('logo_name');
    expect(normalizeSlipHeaderMode(undefined)).toBe('logo_name');
    expect(normalizeSlipHeaderMode('custom_image')).toBe('custom_image');
  });

  it('unknown align falls back to center', () => {
    expect(normalizeSlipHeaderAlign('left')).toBe('left');
    expect(normalizeSlipHeaderAlign('right')).toBe('right');
    expect(normalizeSlipHeaderAlign('justify')).toBe('center');
  });

  it('clampPct handles junk input', () => {
    expect(clampPct('abc', 50, 200, 100)).toBe(100);
    expect(clampPct(undefined, 50, 200, 100)).toBe(100);
    expect(clampPct(150.6, 50, 200, 100)).toBe(151);
  });

  it('align classes map correctly', () => {
    expect(slipAlignClass('left')).toContain('text-left');
    expect(slipAlignClass('right')).toContain('text-right');
    expect(slipAlignClass('center')).toContain('text-center');
  });
});
