import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nextSort } from '../src/components/common/SortableTh';

/**
 * Premium UI/UX guards (Master 3/3): code-splitting stays in place,
 * shared empty/skeleton/sort primitives stay wired, contrast floors
 * hold, and print rules keep headers repeating. Source-level checks
 * complement visual QA.
 */

const SRC = join(process.cwd(), 'src');
const read = (rel: string) => readFileSync(join(SRC, rel), 'utf8');

describe('code-splitting', () => {
  it('App lazy-loads heavy screens and keeps dashboard/login eager', () => {
    const app = read('App.tsx');
    expect(app).toContain("lazy(() => import('./components/settings/SettingsView')");
    expect(app).toContain("lazy(() => import('./components/certificates/CertificatesAndDatesheetsView')");
    expect(app).toContain("lazy(() => import('./components/ai/SchoolAIAssistantWidget'))");
    expect(app).toContain("import { DashboardView } from './components/dashboard/DashboardView'");
    expect(app).toContain('<Suspense fallback={<ViewSkeleton />}>');
  });

  it('print modal chunk only loads when a print is requested', () => {
    const app = read('App.tsx');
    expect(app).toContain('{printModalOpen && (');
    expect(app).toContain("lazy(() => import('./components/print/PrintModal')");
  });

  it('vite splits vendor chunks', () => {
    const vite = readFileSync(join(process.cwd(), 'vite.config.ts'), 'utf8');
    expect(vite).toContain('manualChunks');
    expect(vite).toContain("'vendor-supabase'");
    expect(vite).toContain("'vendor-qr'");
  });
});

describe('shared UI primitives', () => {
  it('EmptyState offers an action and an accessible status role', () => {
    const es = read('components/common/EmptyState.tsx');
    expect(es).toContain('role="status"');
    expect(es).toContain('actionLabel');
    expect(es).toContain('onSecondary');
  });

  it('ViewSkeleton mirrors header + KPI + table shape', () => {
    const sk = read('components/common/Skeleton.tsx');
    expect(sk).toContain('ViewSkeleton');
    expect(sk).toContain('SkeletonTableRows');
    expect(sk).toContain('aria-label="Loading"');
  });

  it('nextSort flips same column and resets new column to asc', () => {
    expect(nextSort({ key: 'name', dir: 'asc' }, 'name')).toEqual({ key: 'name', dir: 'desc' });
    expect(nextSort({ key: 'name', dir: 'desc' }, 'name')).toEqual({ key: 'name', dir: 'asc' });
    expect(nextSort({ key: 'name', dir: 'desc' }, 'fee')).toEqual({ key: 'fee', dir: 'asc' });
  });

  it('SortableTh exposes aria-sort', () => {
    const th = read('components/common/SortableTh.tsx');
    expect(th).toContain('aria-sort');
    expect(th).toContain('ascending');
  });
});

describe('screen wiring', () => {
  it('Students table is sortable, sticky-headed and memoized', () => {
    const s = read('components/students/StudentsView.tsx');
    expect(s).toContain('table-sticky-head');
    expect(s).toContain('SortableTh');
    expect(s).toContain('useMemo');
    expect(s).toContain('<EmptyState');
    expect(s).toContain('fieldErrors');
    expect(s).toContain('loading="lazy"');
  });

  it('Fees, Classes, Attendance, Hifz and Store use EmptyState', () => {
    expect(read('components/fees/FeesView.tsx')).toContain('<EmptyState');
    expect(read('components/classes/ClassesView.tsx')).toContain('<EmptyState');
    expect(read('components/attendance/AttendanceView.tsx')).toContain('<EmptyState');
    expect(read('components/hifz/HifzProgressView.tsx')).toContain('<EmptyState');
    expect(read('components/store/StorePosView.tsx')).toContain('<EmptyState');
    expect(read('components/teachers/TeachersView.tsx')).toContain('<EmptyState');
  });

  it('charts and stat cards are memoized', () => {
    expect(read('components/common/Charts.tsx')).toContain('React.memo(TrendLineInner)');
    expect(read('components/common/StatCard.tsx')).toContain('React.memo(StatCardInner)');
  });

  it('login form has autofocus, password-manager autocomplete and alert role', () => {
    const login = read('components/auth/LoginView.tsx');
    expect(login).toContain('autoComplete="username"');
    expect(login).toContain('autoComplete="current-password"');
    expect(login).toContain('role="alert"');
  });
});

describe('contrast + motion + print floors', () => {
  const css = read('index.css');

  it('placeholder text meets AA on white', () => {
    expect(css).toContain('color: #64748b !important;');
    expect(css).not.toContain('color: #94a3b8 !important;');
  });

  it('dark muted text floor lifts stone-500', () => {
    expect(css).toContain('.dark .text-stone-500');
  });

  it('new animations respect reduced motion', () => {
    expect(css).toContain('@keyframes modalEnter');
    const reduced = css.slice(css.lastIndexOf('prefers-reduced-motion'));
    expect(reduced).toContain('.modal-enter');
    expect(reduced).toContain('.btn-press:active');
  });

  it('print repeats table headers and keeps rows intact', () => {
    expect(css).toContain('display: table-header-group');
    expect(css).toContain('page-break-inside: avoid');
    expect(read('components/certificates/DocumentPrintEngine.tsx')).toContain('print-avoid-break');
  });
});
