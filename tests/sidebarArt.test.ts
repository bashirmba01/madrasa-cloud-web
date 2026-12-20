import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Awais sidebar artwork wiring.
 *
 * Source-level guards: the books/graduation art asset ships with the
 * bundle, the glass-overlay CSS keeps nav text readable, and the
 * desktop sidebar, mobile drawer and login hero all use it. The
 * sidebar panel carries the `dark` class so its text stays light
 * on the dark art in both app themes.
 */

const ROOT = process.cwd();
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');

describe('sidebar art asset', () => {
  it('ships the artwork in src/assets', () => {
    const asset = join(ROOT, 'src/assets/sidebar-art.webp');
    expect(existsSync(asset)).toBe(true);
    expect(statSync(asset).size).toBeGreaterThan(10_000);
  });
});

describe('sidebar art CSS', () => {
  const css = read('src/index.css');

  it('layers a dark overlay over the artwork', () => {
    expect(css).toContain('.awais-sidebar-art');
    expect(css).toContain("url('./assets/sidebar-art.webp')");
    expect(css).toContain('rgba(4, 12, 10, 0.88)');
    expect(css).toContain('rgba(4, 12, 10, 0.55)');
  });

  it('adds the glass sheen and gold edge glow', () => {
    expect(css).toContain('.awais-sidebar-art::before');
    expect(css).toContain('backdrop-filter: blur(3px)');
    expect(css).toContain('rgba(212, 175, 55, 0.35)');
  });

  it('mirrors the artwork for RTL layouts', () => {
    expect(css).toContain("[dir='rtl'] .awais-sidebar-art");
  });

  it('defines the login hero artwork', () => {
    expect(css).toContain('.awais-login-art');
  });
});

describe('sidebar art usage', () => {
  it('desktop sidebar uses the art panel with forced dark text', () => {
    const sidebar = read('src/components/layout/Sidebar.tsx');
    expect(sidebar).toContain('dark awais-sidebar-art');
  });

  it('mobile drawer uses the art panel', () => {
    const app = read('src/App.tsx');
    expect(app).toContain('dark awais-sidebar-art relative w-[85vw]');
  });

  it('login hero shows the artwork backdrop', () => {
    const login = read('src/components/auth/LoginView.tsx');
    expect(login).toContain('awais-login-art absolute inset-0');
  });
});
