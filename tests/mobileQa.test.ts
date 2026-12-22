import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Virtual-mobile QA round (2026-12-20, 390x844) regression guards.
 *
 * Root defect: the `.view-enter` tab animation ended on
 * `transform: translateY(0)` with fill `both`, so the computed
 * transform stayed an identity matrix. A transformed ancestor is
 * the containing block for `position: fixed` descendants, so every
 * inline modal (Fees Collect, Store size picker, ...) positioned
 * itself against the tall scrolling view div instead of the
 * viewport: cards appeared mid-page with their footers hidden
 * under the mobile bottom nav. The animation is opacity-only now.
 *
 * Also guarded: sticky actions column CSS, 40px row-action tap
 * targets, single-line mobile topbar title, no-wrap store prices.
 */

const ROOT = process.cwd();
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');

describe('view-enter animation must not trap fixed modals', () => {
  const css = read('src/index.css');

  it('viewEnter keyframes animate opacity only (no transform)', () => {
    const m = css.match(/@keyframes viewEnter \{([\s\S]*?)\n\}/);
    expect(m).not.toBeNull();
    expect(m![1]).not.toContain('transform');
    expect(m![1]).toContain('opacity');
  });

  it('fadeIn keyframes stay opacity-only too', () => {
    const m = css.match(/@keyframes fadeIn \{([\s\S]*?)\n\}/);
    expect(m).not.toBeNull();
    expect(m![1]).not.toContain('transform');
  });

  it('view-enter has no animation fill (fill keeps a stacking context that traps modal z-index)', () => {
    const m = css.match(/\.view-enter \{([\s\S]*?)\n\}/);
    expect(m).not.toBeNull();
    expect(m![1]).not.toContain('both');
    expect(m![1]).not.toContain('forwards');
  });
});

describe('sticky actions column', () => {
  const css = read('src/index.css');

  it('defines .sticky-last-col with inline-end stickiness', () => {
    expect(css).toContain('.sticky-last-col th:last-child');
    expect(css).toContain('.sticky-last-col td:last-child');
    expect(css).toContain('inset-inline-end: 0');
  });

  it('students and fees tables use it', () => {
    expect(read('src/components/students/StudentsView.tsx')).toContain('sticky-last-col');
    const fees = read('src/components/fees/FeesView.tsx');
    expect(fees.match(/sticky-last-col/g)?.length).toBeGreaterThanOrEqual(3);
  });
});

describe('40px tap targets', () => {
  it('student row actions are 40px one-row buttons (UI sweep 2026-12-22: no 2x2 stack)', () => {
    const src = read('src/components/students/StudentsView.tsx');
    expect(src).toContain('flex flex-nowrap items-center justify-end gap-1.5');
    expect(src).toContain('min-h-[40px] min-w-[40px]');
  });

  it('fee pending actions are at least 40px tall', () => {
    const src = read('src/components/fees/FeesView.tsx');
    expect(src.match(/min-h-\[40px\]/g)?.length).toBeGreaterThanOrEqual(3);
  });

  it('timetable edit/delete buttons are 40px', () => {
    const src = read('src/components/timetable/TimetableScheduleView.tsx');
    expect(src).toContain('min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-emerald-600');
  });

  it('login password eye toggle has a 40px hit area', () => {
    const src = read('src/components/auth/LoginView.tsx');
    expect(src).toContain('min-h-[40px] min-w-[40px] flex items-center justify-center text-stone-400');
  });
});

describe('mobile topbar + store price', () => {
  it('topbar title truncates to one line on mobile', () => {
    const src = read('src/components/layout/Topbar.tsx');
    expect(src).toContain('truncate sm:whitespace-normal');
    expect(src).toContain('flex flex-nowrap sm:flex-wrap');
  });

  it('store price never wraps mid-amount', () => {
    const src = read('src/components/store/StorePosView.tsx');
    expect(src).toContain('font-mono whitespace-nowrap');
  });
});
