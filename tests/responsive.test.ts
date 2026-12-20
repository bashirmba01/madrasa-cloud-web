import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Responsive checklist (390x844 mobile target).
 *
 * These are source-level guards: they fail if a future edit removes
 * the mobile drawer, unwraps a wide table, drops a modal's height
 * cap, or reintroduces a fixed multi-column grid that squeezes on
 * phones. They complement (not replace) visual QA on a real device.
 */

const SRC = join(process.cwd(), 'src');
const read = (rel: string) => readFileSync(join(SRC, rel), 'utf8');

function tsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...tsxFiles(full));
    else if (name.endsWith('.tsx')) out.push(full);
  }
  return out;
}

const ALL_TSX = tsxFiles(SRC).map((f) => ({ file: f.replace(SRC + '/', ''), text: readFileSync(f, 'utf8') }));

describe('mobile layout shell', () => {
  it('desktop sidebar is hidden below md (drawer takes over)', () => {
    const sidebar = read('components/layout/Sidebar.tsx');
    expect(sidebar).toContain('hidden md:flex');
  });

  it('mobile drawer exists with backdrop, capped width and close-on-navigate', () => {
    const app = read('App.tsx');
    expect(app).toContain('md:hidden fixed inset-0');
    expect(app).toContain('w-[85vw] max-w-72');
    expect(app).toContain('setMobileMenuOpen(false)');
    // Escape + scroll lock
    expect(app).toContain("e.key === 'Escape'");
    expect(app).toContain("document.body.style.overflow = 'hidden'");
    // drawer carries theme + logout (topbar hides logout on phones)
    expect(app).toContain('handleLogout()');
  });

  it('main content wrapper clips page-level horizontal overflow', () => {
    const app = read('App.tsx');
    expect(app).toContain('overflow-x-clip');
    const css = read('index.css');
    expect(css).toContain('overflow-x: clip');
  });

  it('topbar: hamburger only on mobile, search collapses to a toggle row, logout hidden on phones', () => {
    const topbar = read('components/layout/Topbar.tsx');
    expect(topbar).toContain('md:hidden p-2 min-h-[40px]');
    expect(topbar).toContain('mobileSearchOpen');
    expect(topbar).toContain('order-3 w-full');
    expect(topbar).toContain('hidden sm:flex p-2 min-h-[40px]');
    // Mobile QA 2026-12-20: header stays one row on phones (title
    // truncates); wrapping returns from sm up.
    expect(topbar).toContain('flex flex-nowrap sm:flex-wrap items-center justify-between');
  });

  it('bottom mobile nav respects the safe-area inset and 48px targets', () => {
    const nav = read('components/layout/MobileNav.tsx');
    expect(nav).toContain('env(safe-area-inset-bottom)');
    expect(nav).toContain('min-h-[48px]');
    expect(nav).toContain('aria-current');
  });
});

describe('tables scroll internally, never the page', () => {
  it('every <table> is either in an overflow-x-auto wrapper, an overflow-auto box, or carries a min-width', () => {
    const offenders: string[] = [];
    for (const { file, text } of ALL_TSX) {
      const lines = text.split('\n');
      lines.forEach((line, i) => {
        if (!line.includes('<table')) return;
        const window = lines.slice(Math.max(0, i - 3), i + 1).join('\n');
        const wrapped = /overflow-x-auto|overflow-auto/.test(window);
        const hasMinW = /min-w-\[\d+px\]/.test(line);
        // 2-column receipt/challan tables fit a 390px card as-is.
        const narrowPrintTable = /text-\[11px\]/.test(line) && /border-t border-b/.test(line);
        if (!wrapped && !hasMinW && !narrowPrintTable) {
          offenders.push(`${file}:${i + 1} ${line.trim().slice(0, 80)}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });

  it('main directory tables carry a min-width and the sticky-first-col utility', () => {
    const expected: [string, string][] = [
      ['components/students/StudentsView.tsx', 'min-w-[720px]'],
      ['components/fees/FeesView.tsx', 'min-w-[720px]'],
      ['components/teachers/TeachersView.tsx', 'min-w-[680px]'],
      ['components/salaries/SalariesView.tsx', 'min-w-[640px]'],
      ['components/accounts/AccountsView.tsx', 'min-w-[640px]'],
      ['components/exams/ExamsView.tsx', 'min-w-[720px]'],
      ['components/transport/TransportManagementView.tsx', 'min-w-[640px]'],
    ];
    for (const [file, cls] of expected) {
      expect(read(file), file).toContain(cls);
    }
    expect(read('components/students/StudentsView.tsx')).toContain('sticky-first-col');
    expect(read('index.css')).toContain('.sticky-first-col td:first-child');
  });

  it('print tables drop their min-width when printing (A4 fidelity)', () => {
    expect(read('components/timetable/TimetableScheduleView.tsx')).toContain('print:min-w-0');
    expect(read('components/print/PrintModal.tsx')).toContain('print:min-w-0');
    expect(read('components/print/DmcCertificateModal.tsx')).toContain('print:min-w-0');
  });
});

describe('modals fit a 390x844 viewport', () => {
  it('every fixed-inset modal panel caps its height and scrolls internally', () => {
    const offenders: string[] = [];
    for (const { file, text } of ALL_TSX) {
      if (!text.includes('fixed inset-0')) continue;
      // Panel = first max-w-* block after the overlay opens.
      const overlayIdx = text.indexOf('fixed inset-0');
      const after = text.slice(overlayIdx, overlayIdx + 4000);
      const panel = after.match(/className="[^"]*max-w-(?:sm|md|lg|xl|2xl|3xl|4xl|5xl|7xl)[^"]*"/);
      if (!panel) continue;
      const capped = /max-h-\[9[0-9](?:vh|dvh)\]/.test(panel[0]) || /max-h-\[9[0-9](?:vh|dvh)\]/.test(after.slice(0, 800));
      const scrolls = /overflow-y-auto|overflow-auto|flex flex-col/.test(after.slice(0, 1200));
      if (!capped || !scrolls) offenders.push(`${file}: ${panel[0].slice(0, 90)}`);
    }
    expect(offenders).toEqual([]);
  });

  it('modal footer button rows wrap instead of overflowing', () => {
    const offenders: string[] = [];
    for (const { file, text } of ALL_TSX) {
      for (const m of text.matchAll(/className="[^"]*flex justify-end[^"]*"/g)) {
        offenders.push(`${file}: ${m[0].slice(0, 80)}`);
      }
      for (const m of text.matchAll(/className="[^"]*flex items-center justify-end[^"]*"/g)) {
        offenders.push(`${file}: ${m[0].slice(0, 80)}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('grids, forms, charts and touch targets', () => {
  it('no bare grid-cols-4/5/6 squeezes content on phones (responsive prefix required)', () => {
    const offenders: string[] = [];
    for (const { file, text } of ALL_TSX) {
      for (const m of text.matchAll(/className="([^"]*)"/g)) {
        const cls = m[1];
        if (/\bgrid-cols-[456]\b/.test(cls) && !/\b(?:sm|md|lg|xl|2xl):grid-cols-/.test(cls) && !/print:/.test(cls)) {
          offenders.push(`${file}: ${cls.slice(0, 80)}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('salary + certificate form grids stack on mobile', () => {
    // Sweep B added a 4th salary field (advance recovery): the guard
    // is the mobile stacking (grid-cols-1 base), not the column count.
    expect(read('components/salaries/SalariesView.tsx')).toMatch(/grid-cols-1 sm:grid-cols-\d/);
    expect(read('components/certificates/CertificatesAndDatesheetsView.tsx')).toContain('grid-cols-1 sm:grid-cols-3');
  });

  it('global CSS enforces 40px touch targets and 16px form text on phones', () => {
    const css = read('index.css');
    expect(css).toContain('@media (max-width: 767.98px)');
    expect(css).toContain('min-height: 40px');
    expect(css).toContain('font-size: 16px');
    expect(css).toContain('max-width: 100%');
  });

  it('trend chart labels have side padding and legible size; mini-bars shrink', () => {
    const charts = read('components/common/Charts.tsx');
    expect(charts).toContain('const padL = 30');
    expect(charts).toContain('fontSize="11"');
    expect(charts).toContain('w-20 sm:w-28');
    expect(charts).toContain('overflow-hidden');
  });

  it('AI assistant popup fits short phone screens', () => {
    const ai = read('components/ai/SchoolAIAssistantWidget.tsx');
    expect(ai).toContain('h-[70dvh] sm:h-[640px]');
    expect(ai).toContain('w-[94vw]');
  });

  it('attendance KPI chips wrap instead of clipping', () => {
    expect(read('components/attendance/AttendanceView.tsx')).toContain('flex flex-wrap items-center gap-2');
  });

  it('no fixed pixel width above 360px is applied without a responsive variant', () => {
    const offenders: string[] = [];
    for (const { file, text } of ALL_TSX) {
      for (const m of text.matchAll(/(?<![:\w-])w-\[(\d{3,4})px\]/g)) {
        const px = Number(m[1]);
        if (px > 360) offenders.push(`${file}: w-[${px}px]`);
      }
    }
    // ID-card previews (420px) scroll inside an overflow-x-auto canvas.
    const filtered = offenders.filter((o) => !o.startsWith('components/settings/SettingsView.tsx'));
    expect(filtered).toEqual([]);
    expect(read('components/settings/SettingsView.tsx')).toContain('shrink-0 mx-auto');
  });
});
