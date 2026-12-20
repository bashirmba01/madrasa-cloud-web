import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  mergeSettingsSecrets,
  duesEmptyLabel,
  financeGateState,
  SETTINGS_SECRET_KEYS,
} from '../src/services/financeLock';
import {
  RESTORE_FEEDBACK_KEY,
  RESTORE_RELOAD_DELAY_MS,
  markRestoreFeedbackShown,
  parseRestoreFeedbackRecord,
  restoreFeedbackLifecycle,
  serializeRestoreFeedback,
  parseRestoreFeedback,
  backupSummaryText,
} from '../src/services/backup';
import { gradeForPercentage, recomputeResult, GRADE_BANDS } from '../src/services/examEngine';
import { gradeFromPercentage, computeDmcTotals } from '../src/components/certificates/certificateLogic';
import { gradeForPct } from '../src/services/advancedAnalytics';

describe('retest2-1: finance PIN persistence', () => {
  it('cloud copy without a PIN never wipes the local PIN hash', () => {
    const local = { schoolNameEn: 'MBA', financialPin: 's256i$abc', lanSyncPin: 's256i$def' };
    // Cloud copy stored before the PIN was set (blank) or stripped (missing/redacted)
    for (const cloudPin of ['', undefined, '***REDACTED***', null]) {
      const merged = mergeSettingsSecrets({ schoolNameEn: 'MBA Cloud', financialPin: cloudPin }, local);
      expect(merged.financialPin).toBe('s256i$abc');
      expect(merged.schoolNameEn).toBe('MBA Cloud'); // non-secret fields still come from cloud
    }
    const missing = mergeSettingsSecrets({ schoolNameEn: 'MBA Cloud' }, local);
    expect(missing.financialPin).toBe('s256i$abc');
    expect(missing.lanSyncPin).toBe('s256i$def');
  });

  it('a real new PIN in the incoming copy wins; fresh device keeps setup flow', () => {
    const merged = mergeSettingsSecrets({ financialPin: 's256i$new' }, { financialPin: 's256i$old' });
    expect(merged.financialPin).toBe('s256i$new');
    // No local PIN + blank cloud PIN -> still no PIN -> gate shows setup, not a fake unlock
    const fresh = mergeSettingsSecrets({ financialPin: '' }, {});
    expect(fresh.financialPin).toBe('');
    expect(financeGateState({ hasPin: !!fresh.financialPin, unlockedUntil: null, now: Date.now() })).toBe('setup');
    expect(SETTINGS_SECRET_KEYS).toContain('financialPin');
  });

  it('dataService merges secrets on cloud pull and backup restore; PIN change requires current PIN', () => {
    const ds = readFileSync('src/services/dataService.ts', 'utf8');
    expect(ds).toContain("mergeSettingsSecrets(remoteTables[k], this.dataCache.get('settings'))");
    expect(ds).toContain('mergeSettingsSecrets(mergeRecordSecrets(incoming, cur), cur)');
    expect(ds).toContain('changeFinancialPin');
    expect(ds).toContain("'current_wrong'");
    const settings = readFileSync('src/components/settings/SettingsView.tsx', 'utf8');
    expect(settings).toContain('changeFinancialPin(currentFinancialPin, pinRaw)');
    expect(settings).toContain('Current PIN (required to change)');
  });

  it('locked Class-wise Dues says locked, never "no dues"', () => {
    expect(duesEmptyLabel(true, false)).toBe('Figures locked — unlock to view dues');
    expect(duesEmptyLabel(false, false)).toContain('No dues this month');
    const dash = readFileSync('src/components/dashboard/DashboardView.tsx', 'utf8');
    expect(dash).toContain('duesEmptyLabel(!isAmountsVisible, isUrdu)');
    // Locked bars are uniform placeholders, not zeros that trigger the empty state
    expect(dash).toContain('value: isAmountsVisible ? value : 1');
  });
});

describe('retest2-2: backup restore banner survives reload', () => {
  it('feedback round-trips through storage and expires', () => {
    const now = 1_700_000_000_000;
    const msg = backupSummaryText({ students: 23, teachers: 4, fees: 10, attendance: 5, transactions: 3 });
    const raw = serializeRestoreFeedback({ ok: true, message: msg }, now);
    expect(parseRestoreFeedback(raw, now + 1000)).toEqual({ ok: true, message: msg });
    expect(parseRestoreFeedback(raw, now + 10 * 60 * 1000)).toBeNull(); // stale
    expect(parseRestoreFeedback('not json', now)).toBeNull();
    expect(parseRestoreFeedback(null, now)).toBeNull();
    expect(RESTORE_RELOAD_DELAY_MS).toBeGreaterThanOrEqual(3000);
  });

  it('Settings parks feedback before reload and re-shows it on mount', () => {
    const settings = readFileSync('src/components/settings/SettingsView.tsx', 'utf8');
    expect(settings).toContain('sessionStorage.setItem(RESTORE_FEEDBACK_KEY, serializeRestoreFeedback(');
    expect(settings).toContain('parseRestoreFeedbackRecord(sessionStorage.getItem(RESTORE_FEEDBACK_KEY), now)');
    expect(settings).toContain('restoreFeedbackLifecycle(parked, RESTORE_PAGE_LOAD_ID, now)');
    expect(settings).toContain('markRestoreFeedbackShown(parked, now, RESTORE_PAGE_LOAD_ID)');
    expect(settings).toContain('data-testid="restore-feedback"');
    expect(settings).toContain('window.setTimeout(() => window.location.reload(), RESTORE_RELOAD_DELAY_MS)');
    expect(RESTORE_FEEDBACK_KEY).toBe('mba_restore_feedback');
  });

  it('park -> pre-reload remount -> reload -> show -> clear lifecycle', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    };
    const msg = backupSummaryText({ students: 23, teachers: 4, fees: 6, attendance: 5, transactions: 3 });
    const t0 = 1_700_000_000_000;
    const loadA = 'load-before-reload';
    const loadB = 'load-after-reload';
    const loadC = 'load-later';

    // Mount handler mirrored from SettingsView: returns what to show.
    const mount = (loadId: string, now: number) => {
      const parked = parseRestoreFeedbackRecord(storage.getItem(RESTORE_FEEDBACK_KEY), now);
      const { show, action } = restoreFeedbackLifecycle(parked, loadId, now);
      if (action === 'clear') storage.removeItem(RESTORE_FEEDBACK_KEY);
      else if (action === 'mark-shown' && parked) storage.setItem(RESTORE_FEEDBACK_KEY, markRestoreFeedbackShown(parked, now, loadId));
      return show;
    };

    // Restore succeeds in load A: banner shown + parked for the reload.
    storage.setItem(RESTORE_FEEDBACK_KEY, serializeRestoreFeedback({ ok: true, message: msg }, t0, loadA));

    // Pre-reload remount (restore's data refresh remounts Settings):
    // banner shows but the park must SURVIVE for the reload.
    expect(mount(loadA, t0 + 500)?.message).toBe(msg);
    expect(storage.getItem(RESTORE_FEEDBACK_KEY)).not.toBeNull();

    // Reload -> load B: banner shows again and is marked shown.
    expect(mount(loadB, t0 + 5000)?.message).toBe(msg);
    const shown = parseRestoreFeedbackRecord(storage.getItem(RESTORE_FEEDBACK_KEY), t0 + 5000);
    expect(shown?.shownLoadId).toBe(loadB);

    // Remount within load B still shows it (not yet cleared).
    expect(mount(loadB, t0 + 6000)?.message).toBe(msg);

    // A later page load clears it instead of resurrecting the banner.
    expect(mount(loadC, t0 + 7000)).toBeNull();
    expect(storage.getItem(RESTORE_FEEDBACK_KEY)).toBeNull();

    // Stale parks never show.
    storage.setItem(RESTORE_FEEDBACK_KEY, serializeRestoreFeedback({ ok: true, message: msg }, t0, loadA));
    expect(mount(loadB, t0 + 10 * 60 * 1000)).toBeNull();
    expect(storage.getItem(RESTORE_FEEDBACK_KEY)).toBeNull();
  });
});

describe('retest2-3: Advanced Center reachable for admin', () => {
  it('desktop sidebar, hash routing and Ctrl+K all carry the advanced tab', () => {
    const sidebar = readFileSync('src/components/layout/Sidebar.tsx', 'utf8');
    expect(sidebar).toContain("{ id: 'advanced', label: pick('Advanced Center'");
    // Teacher sections must not gain it
    const teacherPart = sidebar.slice(sidebar.indexOf('teacherSections'));
    expect(teacherPart).not.toContain("id: 'advanced'");
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).toContain("'enterprise_services', 'teacher_portal', 'student_portal', 'advanced'");
    expect(app).toContain("'advanced'].includes(currentTab)"); // teacher-forbidden stays
    const topbar = readFileSync('src/components/layout/Topbar.tsx', 'utf8');
    expect(topbar).toContain("{ tab: 'advanced', en: 'Advanced Center'");
  });
});

describe('retest2-4: one grade scale everywhere (62% = C)', () => {
  it('boundaries: 62->C, 65->B, 50->C, 49->F, 85->A+, 75->A', () => {
    expect(GRADE_BANDS.map((b) => b.min)).toEqual([85, 75, 65, 50]);
    for (const fn of [gradeForPercentage, gradeFromPercentage, gradeForPct]) {
      expect(fn(62)).toBe('C');
      expect(fn(65)).toBe('B');
      expect(fn(64.9)).toBe('C');
      expect(fn(50)).toBe('C');
      expect(fn(49)).toBe('F');
      expect(fn(49.9)).toBe('F');
      expect(fn(85)).toBe('A+');
      expect(fn(84.9)).toBe('A');
      expect(fn(75)).toBe('A');
      expect(fn(74.9)).toBe('B');
      expect(fn(100)).toBe('A+');
      expect(fn(0)).toBe('F');
    }
  });

  it('recomputed result and DMC totals grade 62/100 as C', () => {
    const rec = recomputeResult({ oralMarks: 40, writtenMarks: 22 }, { oralMax: 40, writtenMax: 60 });
    expect(rec.percentage).toBe(62);
    expect(rec.grade).toBe('C');
    const dmc = computeDmcTotals([{ subject: 'QA Final', totalMarks: 100, obtainedMarks: 62 }]);
    expect(dmc.percentageDisplay).toBe('62.0');
    expect(dmc.grade).toBe('C');
    expect(dmc.passed).toBe(true);
  });

  it('no surface keeps its own grade bands', () => {
    const portal = readFileSync('src/components/portals/StudentParentPortalView.tsx', 'utf8');
    expect(portal).toContain('return gradeForPercentage(pct);');
    expect(portal).not.toContain("return 'D'");
    const analytics = readFileSync('src/services/advancedAnalytics.ts', 'utf8');
    expect(analytics).toContain('return gradeForPercentage(pct);');
    expect(analytics).not.toContain('pct >= 60');
    const cert = readFileSync('src/components/certificates/certificateLogic.ts', 'utf8');
    expect(cert).toContain('return gradeForPercentage(pct);');
  });
});
