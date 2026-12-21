import {
  Student,
  Teacher,
  ClassItem,
  AttendanceRecord,
  StudentProgress,
  StudentFee,
  Transaction,
  Salary,
  Exam,
  Result,
  MadrasaSettings,
  User,
  Role,
  InstituteMode,
  TimetablePeriod,
  StoreProduct,
  StoreSale,
  CampusNotice,
  ChallanConfig,
  SyllabusTopic,
  SchoolNotice,
  HomeworkDiaryEntry,
  ExamDatesheetItem,
  StudentCertificate,
  SmsAlertRecord,
  FamilyGroup,
  ServerStatusInfo,
  TransportRoute,
  TransportEnrollment,
  Campus,
  AcademicPromotionHistory,
  AuditLogEntry,
} from '../types';
import { CLOUD_BACKEND_URL, apiUrl, authHeaders, captureTenantToken, clearTenantToken, getTenantDomain, getTenantSlug, getTenantToken, isCloudSaasMode } from '../utils/apiConfig';
import { getLocalTodayIso, toLocalIsoDate } from '../utils/formatters';
import { evaluateFinancePinReset, financeSessionStamp, lockFinance, mergeSettingsSecrets, type FinancePinResetError } from './financeLock';
import { findAdminCredentialRecord, mergeRecordSecrets, mergeTableRecordSecrets } from './recordSecrets';
import { createSerialQueue } from '../utils/syncQueue';
import { nextSyncStatus, type SyncEvent, type SyncStatus } from '../utils/syncStatus';
import {
  INITIAL_SETTINGS,
  INITIAL_USERS,
  INITIAL_CLASSES,
  INITIAL_TEACHERS,
  INITIAL_STUDENTS,
  INITIAL_PROGRESS,
  INITIAL_FEES,
  INITIAL_TRANSACTIONS,
  INITIAL_ATTENDANCE,
  INITIAL_SALARIES,
  INITIAL_EXAMS,
  INITIAL_RESULTS,
  INITIAL_TIMETABLE_PERIODS,
  INITIAL_STORE_PRODUCTS,
  INITIAL_CAMPUS_NOTICES,
  INITIAL_SCHOOL_NOTICES,
  INITIAL_CHALLAN_CONFIG,
  INITIAL_SYLLABUS_TOPICS,
  INITIAL_HOMEWORK_DIARY,
  INITIAL_DATESHEET_ITEMS,
  INITIAL_CERTIFICATES,
  INITIAL_SMS_ALERTS,
} from './mockData';
import { idb } from './indexedDbService';
import {
  lockKeyFor,
  isLocked,
  lockMinutesRemaining,
  recordFailure,
  clearedLockState,
  validateNewPassword,
  LockState,
} from '../utils/authLockout';
import { hashSecret, verifySecret, needsRehash, isHashedSecret } from '../utils/secretHash';
import { validateStaffPin, evaluateStaffPinAttempt } from '../utils/staffPin';
import { computeFeeDetails, applyPayment, migrateLegacyFeeCredit, reconcileStudentCredit, computeStudentWallet, computeCashExcessDeposits, textMatchesStudent, feeRecordMatchesStudent, computePeriodLateFine, synthesizeBilledPeriods, computePeriodFineTotal, transportFeeForPeriod, allocateComponents, settledBeforeFromRecords, buildTransportEnrollment } from './feeEngine';
import { attendanceDateKey, evaluateQrScan } from './attendanceEngine';
import { validateBackupData } from './backup';
import type { QrScanOutcome } from './attendanceEngine';
import type { PeriodCreditState } from './feeEngine';
import { summarizeAttendance, classesForTeacher } from './attendanceEngine';
import { recomputeResult, rankResults, validateExamInput } from './examEngine';
import { findClash, validatePeriodTimes } from './timetableEngine';
import { validateSalaryInput, findDuplicateSalary } from './salaryEngine';
import { nextEmployeeNo, normalizeUsername, isUsernameTaken, syllabusPct } from './teacherEngine';
import { validateHifzEntry, clampRating, isSameHifzEntry, sortHifzHistory } from './hifzEngine';
import { dispatchWhatsAppAlert, type WhatsAppLogEntry, type WhatsAppSendResult } from './whatsapp';

// All data table keys stored in IndexedDB & synced to Cloud PostgreSQL per domain tenant
const IDB_KEYS = new Set([
  'settings', 'users', 'classes', 'teachers', 'students', 'progress',
  'fees', 'transactions', 'attendance', 'salaries', 'exams', 'results',
  'timetable', 'timetable_periods', 'store_products', 'campus_notices', 'school_notices',
  'challan_config', 'syllabus_topics', 'homework_diary', 'datesheet_items',
  'certificates', 'sms_alerts', 'store_sales', 'family_groups',
  'transport_routes', 'transport_enrollments', 'academic_promotions', 'promotion_history', 'audit_logs',
  'fee_reminder_queue', 'fee_arrears_carryforward', 'campuses',
  'whatsapp_log',
]);

const tenantDomain = getTenantDomain();
const isPrimaryTenant =
  typeof window === 'undefined' ||
  tenantDomain === 'school.mbasofthub.com' ||
  window.location.hostname === 'localhost' ||
  window.location.hostname === '127.0.0.1';
const PREFIX = isPrimaryTenant ? 'madrasa_' : `madrasa_${getTenantSlug()}_`;

function buildTenantDefaults(): Record<string, any> {
  if (isPrimaryTenant) {
    return {
      settings: INITIAL_SETTINGS,
      users: INITIAL_USERS,
      classes: INITIAL_CLASSES,
      teachers: INITIAL_TEACHERS,
      students: INITIAL_STUDENTS,
      progress: INITIAL_PROGRESS,
      fees: INITIAL_FEES,
      transactions: INITIAL_TRANSACTIONS,
      attendance: INITIAL_ATTENDANCE,
      salaries: INITIAL_SALARIES,
      exams: INITIAL_EXAMS,
      results: INITIAL_RESULTS,
      timetable: INITIAL_TIMETABLE_PERIODS,
      timetable_periods: INITIAL_TIMETABLE_PERIODS,
      store_products: INITIAL_STORE_PRODUCTS,
      campus_notices: INITIAL_CAMPUS_NOTICES,
      school_notices: INITIAL_SCHOOL_NOTICES,
      challan_config: INITIAL_CHALLAN_CONFIG,
      syllabus_topics: INITIAL_SYLLABUS_TOPICS,
      homework_diary: INITIAL_HOMEWORK_DIARY,
      datesheet_items: INITIAL_DATESHEET_ITEMS,
      certificates: INITIAL_CERTIFICATES,
      sms_alerts: INITIAL_SMS_ALERTS,
      store_sales: [],
      family_groups: [],
      transport_routes: [],
      transport_enrollments: [],
      academic_promotions: [],
      promotion_history: [],
    };
  }

  // Fresh client domain (e.g. instisedu or trial slug): clean institute profile + 0 mock students/fees/ledger clutter
  const slugLabel = tenantDomain.split('.')[0].toUpperCase();
  const isInstisedu = tenantDomain.startsWith('instisedu');
  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  // Generic seed names only: a school name is never derived from the URL
  // slug. The real name arrives from the server (shopName sync) or from
  // Settings, so an unconfirmed/fake tenant shows no invented branding.
  const instNameEn = isInstisedu ? 'Institute Of Islamic Education' : 'School Portal';
  const instNameUr = isInstisedu ? 'إدارة العلوم الإسلامية' : 'اسکول پورٹل';

  const clientSettings: MadrasaSettings = {
    ...INITIAL_SETTINGS,
    academicYear: '2026/2027',
    studentCardValiditySession: '2026-2027',
    schoolNameEn: instNameEn,
    schoolNameUr: instNameUr,
    madrasaNameEn: instNameEn,
    madrasaNameUr: instNameUr,
    principalNameEn: 'Principal / Administrator',
    principalNameUr: 'پرنسپل / مہتمم',
    founderEn: instNameEn,
    founderUr: instNameUr,
    address: 'Main Campus',
    addressUr: 'مرکزی کیمپس',
    phonePrimary: '',
    phoneSecondary: '',
    registrationNo: '',
    email: '',
    logoUrl: '',
    instituteMode: isInstisedu ? 'hybrid' : 'school',
    enableMadrasaFeatures: isInstisedu,
    enableHifzDiary: isInstisedu,
    twoFactorAdminRequired: false,
    twoFactorAdminSecret: '',
    twoFactorAdminBackupCode: '',
    dmcHeaderNote: instNameEn,
    dmcFooterNote: `Knowledge is Light • ${instNameEn}`,
    studentCardEmergencyText: '',
    studentCardReturnAddress: instNameEn,
    setupCompleted: false,
  };

  // On live cloud tenant domains, require server-verified signup password on first login rather than exposing static defaults
  const clientAdminUser = {
    ...INITIAL_USERS[0],
    username: INITIAL_USERS[0].username,
    password: isLocalHost ? INITIAL_USERS[0].password : '',
    fullName: 'School Administrator',
    phone: '',
    twoFactorEnabled: false,
  };

  return {
    settings: clientSettings,
    users: [clientAdminUser],
    classes: [],
    teachers: [],
    students: [],
    progress: [],
    fees: [],
    transactions: [],
    attendance: [],
    salaries: [],
    exams: [],
    results: [],
    timetable: [],
    timetable_periods: [],
    store_products: [],
    campus_notices: [],
    school_notices: [],
    challan_config: { ...INITIAL_CHALLAN_CONFIG, bankName: `${instNameEn} Fee Account`, accountTitle: instNameEn },
    syllabus_topics: [],
    homework_diary: [],
    datesheet_items: [],
    certificates: [],
    sms_alerts: [],
    store_sales: [],
    family_groups: [],
    transport_routes: [],
    transport_enrollments: [],
    academic_promotions: [],
    promotion_history: [],
    audit_logs: [],
  };
}

class DataService {
  // In-memory cache — instant synchronous reads for all UI calls
  private dataCache: Map<string, any> = new Map();
  private cacheReady = false;
  private tenantDefaultsCache: Record<string, any> | null = null;
  private cloudSyncTimers: Map<string, ReturnType<typeof setTimeout>> = new Map();
  private pushQueue = createSerialQueue();
  private syncStatus: SyncStatus = 'synced';
  private tokenRefreshTimer: ReturnType<typeof setTimeout> | null = null;

  /** Current cloud-sync health for the sidebar/settings indicators. */
  getSyncStatus(): SyncStatus {
    return this.syncStatus;
  }

  /** True when any table has local changes not yet confirmed in the cloud. */
  hasUnsyncedChanges(): boolean {
    return Array.from(IDB_KEYS).some((k) => this.isTableDirty(k));
  }

  private recordSyncEvent(event: SyncEvent): void {
    const next = nextSyncStatus(this.syncStatus, event);
    if (next === this.syncStatus) return;
    this.syncStatus = next;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('madrasa_sync_status', { detail: { status: next } }));
    }
  }

  /**
   * The login-time token refresh can fail transiently (backend
   * rate limit / outage) while the local session still opens.
   * Without a token every cloud push 401s and saves silently stay
   * on-device. Retry the refresh in the background with backoff;
   * the password lives only in this closure, is never persisted,
   * and is dropped after success, exhaustion, or logout.
   */
  scheduleTokenRefresh(username: string, password: string): void {
    if (!isCloudSaasMode() || !password) return;
    if (this.tokenRefreshTimer) clearTimeout(this.tokenRefreshTimer);
    const delays = [5000, 20000, 60000];
    let attempt = 0;
    const tryOnce = async () => {
      this.tokenRefreshTimer = null;
      if (!this.getCurrentUser()) return; // logged out — drop credentials
      try {
        const r = await fetch(`${CLOUD_BACKEND_URL}/api/saas/verify-tenant-login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ domain: getTenantDomain(), username, password }),
        });
        const d = await r.json().catch(() => null);
        if (r.ok && d?.authenticated && captureTenantToken(d)) {
          this.recordSyncEvent('pull_ok');
          await this.retryCloudSyncAfterLogin().catch(() => {});
          return;
        }
      } catch {
        /* transient — fall through to retry */
      }
      attempt++;
      if (attempt < delays.length && this.getCurrentUser()) {
        this.tokenRefreshTimer = setTimeout(() => void tryOnce(), delays[attempt]);
      }
    };
    this.tokenRefreshTimer = setTimeout(() => void tryOnce(), delays[0]);
  }
  private isApplyingCloudPull = false;
  // Per-table sync versions: localVersion bumps on every local write;
  // syncedVersion records the version last confirmed pushed to cloud.
  // A table with localVersion > syncedVersion has unsynced changes and
  // must never be overwritten by a cloud pull (stale-tab protection).
  private tableVersions: Record<string, number> = {};
  private syncedVersions: Record<string, number> = {};

  private loadTableVersions(): void {
    try {
      const raw = localStorage.getItem(`mba_table_versions_${getTenantSlug()}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        this.tableVersions = parsed?.local || {};
        this.syncedVersions = parsed?.synced || {};
      }
    } catch {}
  }

  private saveTableVersions(): void {
    try {
      localStorage.setItem(
        `mba_table_versions_${getTenantSlug()}`,
        JSON.stringify({ local: this.tableVersions, synced: this.syncedVersions })
      );
    } catch {}
  }

  private bumpTableVersion(key: string): void {
    this.tableVersions[key] = (this.tableVersions[key] || 0) + 1;
    this.saveTableVersions();
  }

  private isTableDirty(key: string): boolean {
    return (this.tableVersions[key] || 0) > (this.syncedVersions[key] || 0);
  }
  private tabSyncChannel: BroadcastChannel | null = null;

  private getTenantDefaults(): Record<string, any> {
    if (!this.tenantDefaultsCache) {
      this.tenantDefaultsCache = buildTenantDefaults();
    }
    return this.tenantDefaultsCache;
  }

  constructor() {
    this.initCrossTabSync();
    this.loadAllFromIDB();
  }

  private initCrossTabSync(): void {
    if (typeof window === 'undefined') return;
    const channelName = `mba_school_tab_sync_${getTenantSlug()}`;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.tabSyncChannel = new BroadcastChannel(channelName);
        this.tabSyncChannel.onmessage = (ev) => {
          const msg = ev?.data;
          if (!msg || !msg.key) return;
          this.dataCache.set(msg.key, msg.data);
          window.dispatchEvent(new CustomEvent('madrasa_data_updated', { detail: { key: msg.key, fromTab: true } }));
        };
      } catch {}
    }
    window.addEventListener('storage', (ev) => {
      if (ev.key === `${PREFIX}tab_sync_ping` && ev.newValue) {
        try {
          const parsed = JSON.parse(ev.newValue);
          if (parsed?.key && parsed.data !== undefined) {
            this.dataCache.set(parsed.key, parsed.data);
            window.dispatchEvent(new CustomEvent('madrasa_data_updated', { detail: { key: parsed.key, fromTab: true } }));
          } else {
            void this.reloadCacheFromIdb();
          }
        } catch {
          void this.reloadCacheFromIdb();
        }
      }
    });
  }

  private async reloadCacheFromIdb(): Promise<void> {
    for (const key of Array.from(IDB_KEYS)) {
      try {
        const val = await idb.get<any>(key, undefined);
        if (val !== undefined) this.dataCache.set(key, val);
      } catch {}
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('madrasa_data_updated', { detail: { fromTab: true } }));
    }
  }

  /** Async startup: load all tables from IDB into memory cache, then sync isolated tenant data from Cloud */
  private async loadAllFromIDB(): Promise<void> {
    const defaults = buildTenantDefaults();

    const promises = Array.from(IDB_KEYS).map(async (key) => {
      try {
        const idbVal = await idb.get<any>(key, undefined);
        // A write that landed while hydration was in flight (e.g. a
        // fast first login re-writing the admin credential hash)
        // must never be clobbered by the slower IDB read.
        if (this.dataCache.has(key)) return;
        if (idbVal !== undefined) {
          this.dataCache.set(key, idbVal);
        } else {
          // Migrate from localStorage one-time
          const lsRaw = localStorage.getItem(`${PREFIX}${key}`);
          if (lsRaw) {
            try {
              const parsed = JSON.parse(lsRaw);
              this.dataCache.set(key, parsed);
              idb.set(key, parsed).catch(() => {});
              localStorage.removeItem(`${PREFIX}${key}`);
            } catch {
              this.dataCache.set(key, defaults[key] ?? []);
            }
          } else {
            this.dataCache.set(key, defaults[key] ?? []);
          }
        }
      } catch {
        this.dataCache.set(key, defaults[key] ?? []);
      }
    });

    await Promise.all(promises);
    this.cacheReady = true;
    this.runLegacyCleanupMigration();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('madrasa_db_ready'));
    }

    // Background Cloud SaaS Sync (isolated per hostname/tenant)
    void this.initCloudSync();
  }

  /** One-time idempotent cleanup for legacy placeholder fields (fake DOB/gender/failed-DMC remarks & stale credit) */
  private runLegacyCleanupMigration(): void {
    const settings = this.getSettings();
    if (settings.legacyCleanupDone) return;

    const students = this.getStorage<Student[]>('students', []);
    let studentsChanged = false;
    const cleanedStudents = students.map((s) => {
      const next = { ...s };
      let dirty = false;
      if (next.dob === '2014-01-01') {
        next.dob = '';
        dirty = true;
      }
      if (/^(ahmed|muhammad|ali|tariq|zain|bilal|usman|hamza)\b/i.test(next.fullName || '') && next.gender === 'Female') {
        next.gender = 'Male';
        dirty = true;
      }
      if (dirty) studentsChanged = true;
      return next;
    });

    // Reconcile any legacy fee overpayments into student advanceCredit once
    const fees = this.getStorage<StudentFee[]>('fees', []);
    if (cleanedStudents.length > 0 && fees.length > 0) {
      const groupedPaid = new Map<string, { studentId: number; paid: number; net: number }>();
      for (const f of fees) {
        const key = `${f.studentId}:${f.periodYear}:${f.periodMonth}`;
        const cur = groupedPaid.get(key) || { studentId: f.studentId, paid: 0, net: Number(f.netDue ?? f.monthlyFee ?? 0) };
        cur.paid += Number(f.amountPaid || 0);
        if (f.netDue !== undefined) cur.net = Number(f.netDue);
        groupedPaid.set(key, cur);
      }
      for (const item of groupedPaid.values()) {
        if (item.paid > item.net && item.net > 0) {
          const idx = cleanedStudents.findIndex((s) => s.id === item.studentId);
          if (idx >= 0 && !cleanedStudents[idx].advanceCredit) {
            cleanedStudents[idx].advanceCredit = item.paid - item.net;
            studentsChanged = true;
          }
        }
      }
    }

    if (studentsChanged) {
      this.setStorage('students', cleanedStudents);
    }

    const results = this.getStorage<Result[]>('results', []);
    let resultsChanged = false;
    const cleanedResults = results.map((r) => {
      const pct = Number(r.percentage ?? 0);
      if (pct > 0 && pct < 40 && r.remarks && /promoted|excellent|congratulations|کامیاب|شاندار/i.test(r.remarks)) {
        resultsChanged = true;
        return { ...r, grade: 'F', remarks: 'Failed — Needs Improvement' };
      }
      return r;
    });
    if (resultsChanged) {
      this.setStorage('results', cleanedResults);
    }

    // Local migration marker only — must not mark settings dirty
    // or push (possibly still-default) settings to the cloud.
    this.setStorage('settings', { ...settings, legacyCleanupDone: true }, { localOnly: true });
  }

  private async initCloudSync(): Promise<void> {
    this.loadTableVersions();
    if (!isCloudSaasMode() || typeof navigator === 'undefined' || !navigator.onLine) return;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(apiUrl('/api/school/sync'), {
        signal: controller.signal,
        headers: authHeaders({ Accept: 'application/json' }),
      }).catch(() => null);
      clearTimeout(timer);

      // 401 = no/expired tenant token. Local data stays untouched;
      // sync retries after the next login re-issues a token.
      if (res && res.status === 401) { clearTenantToken(); this.recordSyncEvent('unauthorized'); return; }
      if (!res) { this.recordSyncEvent('network_error'); return; }
      if (!res.ok) return;
      this.recordSyncEvent('pull_ok');
      const payload = await res.json();
      if (!payload || !payload.ok) return;

      const remoteTables = payload.data && typeof payload.data === 'object' ? payload.data : {};
      const remoteKeys = Object.keys(remoteTables);

      if (remoteKeys.length > 0) {
        // Detect untouched accidental Oxford mock-student leakage on brand-new client domains that have no settings saved yet
        const onlyUntouchedMockStudents =
          !isPrimaryTenant &&
          !remoteTables.settings &&
          Array.isArray(remoteTables.students) &&
          remoteTables.students.length === INITIAL_STUDENTS.length &&
          remoteTables.students.every((s: any, i: number) => s?.id === INITIAL_STUDENTS[i]?.id && s?.admissionNo === INITIAL_STUDENTS[i]?.admissionNo);

        if (onlyUntouchedMockStudents) {
          const cleanDefaults = buildTenantDefaults();
          for (const k of IDB_KEYS) {
            this.dataCache.set(k, cleanDefaults[k] ?? []);
            idb.set(k, cleanDefaults[k] ?? []).catch(() => {});
          }
          await fetch(apiUrl('/api/school/update'), {
            method: 'POST',
            headers: authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ tables: cleanDefaults }),
          }).catch(() => null);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('madrasa_db_ready'));
          }
          return;
        }

        const remoteVersions: Record<string, number> =
          payload.versions && typeof payload.versions === 'object' ? payload.versions : {};
        this.isApplyingCloudPull = true;
        let updatedAny = false;
        const dirtyKept: string[] = [];
        for (const k of remoteKeys) {
          if (IDB_KEYS.has(k) && remoteTables[k] !== undefined) {
            // Version guard: never overwrite unsynced local changes with
            // an older (or unversioned) cloud copy — a stale tab/device
            // must not resurrect old money data.
            const remoteV = Number(remoteVersions[k] || 0);
            // Untouched generic defaults must never win over real
            // cloud branding: profiles created before the localOnly
            // normalization fix can carry "dirty" default settings
            // (render-time version bumps) that would otherwise be
            // kept and pushed over the tenant's real settings.
            const localSettings = k === 'settings' ? this.dataCache.get('settings') : null;
            // Seed-like local settings carry no user-entered branding:
            // no logo, no registration number, and only registry-seed
            // name/address (placeholder name, "Main Campus", or a
            // "<City>, Pakistan" signup seed). Such a copy — dirty
            // only from seed writes — must not block real cloud
            // settings on a fresh device.
            const seedAddress = (a: unknown) => {
              const s = String(a || '').trim();
              return !s || s === 'Main Campus' || /, Pakistan$/.test(s);
            };
            const localIsGenericDefaults =
              !!localSettings &&
              !localSettings.logoUrl &&
              !localSettings.registrationNo &&
              (localSettings.schoolNameEn === 'School Portal' ||
                !localSettings.schoolNameEn ||
                seedAddress(localSettings.address));
            const remoteHasRealBranding =
              k === 'settings' &&
              !!remoteTables[k]?.schoolNameEn &&
              remoteTables[k].schoolNameEn !== 'School Portal' &&
              (!!remoteTables[k]?.logoUrl ||
                !!remoteTables[k]?.registrationNo ||
                !seedAddress(remoteTables[k]?.address));
            if (this.isTableDirty(k) && remoteV <= (this.tableVersions[k] || 0) && !(localIsGenericDefaults && remoteHasRealBranding)) {
              dirtyKept.push(k);
              continue;
            }
            // Settings: never let a cloud copy blank local secrets
            // (financial PIN hash, sync PIN, 2FA) — a copy stored
            // before the PIN was set would otherwise wipe it on
            // every login pull.
            // Record tables: the backend strips credential fields
            // (password, …) from every sync payload, so the cloud
            // users/teachers copy never carries a password hash.
            // Applying it wholesale wiped the local admin hash on
            // every login pull — sign-in still worked (cloud login
            // re-writes the hash, then the pull wiped it again),
            // but the Finance PIN reset's admin-password check
            // then rejected the valid password. Preserve local
            // record secrets the cloud copy lacks.
            const appliedValue =
              k === 'settings'
                ? mergeSettingsSecrets(remoteTables[k], this.dataCache.get('settings'))
                : ['users', 'teachers', 'students'].includes(k)
                  ? mergeTableRecordSecrets(remoteTables[k], this.dataCache.get(k))
                  : remoteTables[k];
            this.dataCache.set(k, appliedValue);
            idb.set(k, appliedValue).catch(() => {});
            const v = Math.max(this.tableVersions[k] || 0, remoteV);
            this.tableVersions[k] = v;
            this.syncedVersions[k] = v;
            updatedAny = true;
          }
        }
        this.isApplyingCloudPull = false;
        this.saveTableVersions();
        // Re-push tables we kept locally so the cloud converges to them.
        for (const k of dirtyKept) {
          if (this.dataCache.has(k)) this.queueCloudPush(k, this.dataCache.get(k));
        }

        // Backfill any essential keys missing on cloud (e.g. settings, users, classes)
        const missingOnCloud: Record<string, any> = {};
        for (const k of IDB_KEYS) {
          if (remoteTables[k] === undefined && this.dataCache.has(k)) {
            missingOnCloud[k] = this.dataCache.get(k);
          }
        }
        if (Object.keys(missingOnCloud).length > 0) {
          await fetch(apiUrl('/api/school/update'), {
            method: 'POST',
            headers: authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ tables: missingOnCloud }),
          }).catch(() => null);
        }

        if (updatedAny && typeof window !== 'undefined') {
          this.runLegacyCleanupMigration();
          window.dispatchEvent(new CustomEvent('madrasa_db_ready'));
        }
      } else {
        // First cloud sync for this tenant domain: push initial local dataset to isolated tenant store
        const snapshot: Record<string, any> = {};
        for (const k of IDB_KEYS) {
          if (this.dataCache.has(k)) snapshot[k] = this.dataCache.get(k);
        }
        await fetch(apiUrl('/api/school/update'), {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ tables: snapshot }),
        }).catch(() => null);
      }
    } catch {}
  }

  /**
   * Called after a login stores a fresh tenant token: pull cloud state
   * and re-push any tables that stayed dirty while unauthenticated.
   */
  public async retryCloudSyncAfterLogin(): Promise<void> {
    if (!isCloudSaasMode() || !getTenantToken()) return;
    await this.initCloudSync();
    for (const k of IDB_KEYS) {
      if (this.isTableDirty(k) && this.dataCache.has(k)) {
        this.queueCloudPush(k, this.dataCache.get(k));
      }
    }
  }

  public async forceCloudSync(): Promise<{ ok: boolean; tenant: string }> {
    const domain = getTenantDomain();
    if (!isCloudSaasMode()) return { ok: true, tenant: domain };
    try {
      const snapshot: Record<string, any> = {};
      for (const k of IDB_KEYS) {
        if (this.dataCache.has(k)) snapshot[k] = this.dataCache.get(k);
      }
      const res = await fetch(apiUrl('/api/school/update'), {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ tables: snapshot }),
      });
      return { ok: !!res.ok, tenant: domain };
    } catch {
      return { ok: false, tenant: domain };
    }
  }

  private queueCloudPush(key: string, data: any): void {
    if (this.isApplyingCloudPull || !isCloudSaasMode() || !IDB_KEYS.has(key)) return;
    const prevTimer = this.cloudSyncTimers.get(key);
    if (prevTimer) clearTimeout(prevTimer);
    const t = setTimeout(() => {
      this.cloudSyncTimers.delete(key);
      const versionAtPush = this.tableVersions[key] || 0;
      // Serialize pushes per table: an older payload must never
      // land on the server after a newer one (last-write-wins
      // would resurrect stale settings/data).
      void this.pushQueue.run(key, async () => {
        this.recordSyncEvent('push_started');
        const res = await fetch(apiUrl('/api/school/update'), {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ table: key, data, version: versionAtPush }),
        }).catch(() => null);
        if (!res) {
          this.recordSyncEvent('network_error');
          return;
        }
        if (res.status === 401) {
          // Token missing/expired: drop it; the table stays dirty and
          // re-pushes after the next login stores a fresh token.
          clearTenantToken();
          this.recordSyncEvent('unauthorized');
          return;
        }
        if (res.ok) {
          this.syncedVersions[key] = Math.max(this.syncedVersions[key] || 0, versionAtPush);
          this.saveTableVersions();
          this.recordSyncEvent('push_ok');
        }
      });
    }, 250);
    this.cloudSyncTimers.set(key, t);
  }

  /** Synchronous read — from in-memory cache (IDB-backed) with tenant-safe fallback */
  private getStorage<T>(key: string, fallback: T): T {
    if (IDB_KEYS.has(key)) {
      if (this.dataCache.has(key)) {
        return this.dataCache.get(key) as T;
      }
      if (!isPrimaryTenant) {
        const tenantDefaults = this.getTenantDefaults();
        if (tenantDefaults[key] !== undefined) {
          return tenantDefaults[key] as T;
        }
      }
      return fallback;
    }
    // Fallback for any non-IDB key
    const raw = localStorage.getItem(`${PREFIX}${key}`);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  /**
   * Write: update in-memory cache immediately + persist to IDB,
   * Cross-Tab BroadcastChannel & Tenant Cloud async.
   * `localOnly` writes (render-time normalization in getSettings,
   * one-time local migrations) persist locally WITHOUT bumping the
   * sync version or queueing a cloud push: a fresh browser that
   * merely renders the login screen must never mark untouched
   * default settings "dirty", or the pull guard would keep those
   * defaults and push them over the tenant's real cloud settings.
   */
  private setStorage<T>(key: string, data: T, opts?: { localOnly?: boolean }): void {
    if (IDB_KEYS.has(key)) {
      if (!this.isApplyingCloudPull && !opts?.localOnly) this.bumpTableVersion(key);
      this.dataCache.set(key, data);
      idb.set(key, data).catch(() => {});
      if (!opts?.localOnly) this.queueCloudPush(key, data);
      try {
        this.tabSyncChannel?.postMessage({ key, data });
      } catch {}
      try {
        localStorage.setItem(`${PREFIX}tab_sync_ping`, JSON.stringify({ key, data, ts: Date.now() }));
      } catch {}
    } else {
      localStorage.setItem(`${PREFIX}${key}`, JSON.stringify(data));
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('madrasa_data_updated', { detail: { key } }));
    }
  }

  // Settings (Respect user's saved school/madrasa name & mode — never overwrite!)
  getSettings(): MadrasaSettings {
    const defaults = buildTenantDefaults().settings as MadrasaSettings;
    const s = this.getStorage<MadrasaSettings>('settings', defaults);
    let modified = false;
    if (!s.schoolNameEn) {
      s.schoolNameEn = defaults.schoolNameEn;
      modified = true;
    }
    if (!s.schoolNameUr) {
      s.schoolNameUr = defaults.schoolNameUr;
      modified = true;
    }
    if (!s.principalNameEn) {
      s.principalNameEn = defaults.principalNameEn;
      modified = true;
    }
    if (!s.principalNameUr) {
      s.principalNameUr = defaults.principalNameUr;
      modified = true;
    }
    if (s.enableMadrasaFeatures === undefined) {
      s.enableMadrasaFeatures = defaults.enableMadrasaFeatures;
      modified = true;
    }
    if (!s.instituteMode) {
      s.instituteMode = defaults.instituteMode || 'school';
      modified = true;
    }
    if (s.enableDonations === undefined) {
      s.enableDonations = false;
      modified = true;
    }
    if (!s.dmcTheme) {
      s.dmcTheme = 'gold_luxury';
      modified = true;
    }
    if (s.dmcShowQrCode === undefined) {
      s.dmcShowQrCode = true;
      modified = true;
    }
    if (s.dmcShowPosition === undefined) {
      s.dmcShowPosition = true;
      modified = true;
    }
    if (s.dmcShowAttendance === undefined) {
      s.dmcShowAttendance = true;
      modified = true;
    }
    if (s.dmcShowGradingScale === undefined) {
      s.dmcShowGradingScale = true;
      modified = true;
    }
    if (s.dmcShowSignatures === undefined) {
      s.dmcShowSignatures = true;
      modified = true;
    }
    if (s.dmcShowRemarks === undefined) {
      s.dmcShowRemarks = true;
      modified = true;
    }
    if (!s.sidebarBgMode) {
      s.sidebarBgMode = 'default';
      modified = true;
    }
    if (s.sidebarBgVisibility === undefined) {
      s.sidebarBgVisibility = 100;
      modified = true;
    }
    if (s.waTemplateLang === undefined) {
      s.waTemplateLang = 'en_US';
      modified = true;
    }
    // Per-event WhatsApp templates: pack defaults on first load; a
    // deliberately blanked field stays blank (fallback template).
    if (s.waTemplateFeeReminder === undefined) {
      s.waTemplateFeeReminder = 'fee_reminder';
      modified = true;
    }
    if (s.waTemplateFeeReceived === undefined) {
      s.waTemplateFeeReceived = 'fee_received';
      modified = true;
    }
    if (s.waTemplateStudentAbsent === undefined) {
      s.waTemplateStudentAbsent = 'student_absent';
      modified = true;
    }
    if (s.waAutoFeeReceived === undefined) {
      s.waAutoFeeReceived = false;
      modified = true;
    }
    if (modified) {
      // Normalization only: persist locally, never mark settings
      // dirty or push — see setStorage localOnly note.
      this.setStorage('settings', s, { localOnly: true });
    }
    return s;
  }

  updateSettings(settings: Partial<MadrasaSettings>, opts?: { localOnly?: boolean }): MadrasaSettings {
    const curr = this.getSettings();
    const incoming = { ...settings };
    // Store the financial PIN hashed; a blank value means "keep current".
    if (incoming.financialPin !== undefined) {
      const v = String(incoming.financialPin || '').trim();
      if (!v || v === '***REDACTED***') {
        incoming.financialPin = curr.financialPin;
      } else if (!isHashedSecret(v)) {
        incoming.financialPin = hashSecret(v);
      }
    }
    // WhatsApp token: blank/redacted keeps the saved token (the
    // Settings field never echoes the real value back).
    if (incoming.waAccessToken !== undefined) {
      const v = String(incoming.waAccessToken || '').trim();
      if (!v || v === '***REDACTED***') {
        incoming.waAccessToken = curr.waAccessToken;
      } else {
        incoming.waAccessToken = v;
      }
    }
    const updated = { ...curr, ...incoming };
    // localOnly: registry seed writes (tenant name/city from the
    // SaaS record) must not mark settings dirty — a dirty seed
    // blocks the cloud pull and then pushes seed values over the
    // tenant's real cloud settings.
    this.setStorage('settings', updated, opts?.localOnly ? { localOnly: true } : undefined);

    // Sync admin 2FA with admin user
    if (settings.twoFactorAdminRequired !== undefined || settings.twoFactorAdminSecret || settings.twoFactorAdminBackupCode) {
      const users = this.getUsers();
      const adminIdx = users.findIndex((u) => u.role === 'admin' || u.username === 'admin');
      if (adminIdx >= 0) {
        if (settings.twoFactorAdminRequired !== undefined) {
          users[adminIdx].twoFactorEnabled = settings.twoFactorAdminRequired;
        }
        if (settings.twoFactorAdminSecret) {
          users[adminIdx].twoFactorSecret = settings.twoFactorAdminSecret;
        }
        if (settings.twoFactorAdminBackupCode) {
          users[adminIdx].twoFactorBackupCode = settings.twoFactorAdminBackupCode;
        }
        this.setStorage('users', users);
      }
    }

    return updated;
  }

  // Auth / Users
  getUsers(): User[] {
    const list = this.getStorage<User[]>('users', INITIAL_USERS);
    // Ensure all mock teachers are registered in users
    const teachers = this.getTeachers();
    let hasChanges = false;
    for (const t of teachers) {
      if (t.username && !list.some((u) => u.username.toLowerCase() === t.username!.toLowerCase())) {
        list.push({
          id: list.length > 0 ? Math.max(...list.map((u) => u.id)) + 1 : 1,
          username: t.username,
          password: t.password || '',
          pinHash: t.pinHash,
          role: 'teacher',
          fullName: t.fullName,
          fullNameUrdu: t.fullNameUrdu,
          title: t.designation || 'Teacher',
          phone: t.phone,
          teacherId: t.id,
          twoFactorEnabled: t.twoFactorEnabled ?? false,
          twoFactorSecret: t.twoFactorSecret,
          twoFactorBackupCode: t.twoFactorBackupCode,
        });
        hasChanges = true;
      }
    }
    if (hasChanges) {
      this.setStorage('users', list);
    }
    return list;
  }

  getAdminUser(): User {
    const users = this.getUsers();
    let admin = users.find((u) => u.role === 'admin');
    if (!admin) {
      admin = INITIAL_USERS[0];
    }
    return admin;
  }

  updateAdminCredentials(
    newUsername: string,
    newPassword?: string,
    fullNameUrdu?: string
  ): { success: boolean; message: string; user?: User } {
    const trimmedUsername = newUsername.trim().toLowerCase();
    if (!trimmedUsername) {
      return { success: false, message: 'یوزر نیم درج کرنا لازمی ہے۔' };
    }

    const users = this.getUsers();
    let adminIndex = users.findIndex((u) => u.role === 'admin');
    if (adminIndex === -1) {
      users.unshift({
        ...INITIAL_USERS[0],
        username: trimmedUsername,
        password: newPassword?.trim() || '',
        twoFactorEnabled: false,
      });
      adminIndex = 0;
    }

    // Check if new username is already taken by another non-admin user
    const usernameConflict = users.find(
      (u, idx) => idx !== adminIndex && u.username.toLowerCase() === trimmedUsername
    );
    if (usernameConflict) {
      return { success: false, message: 'This username is already assigned to another user.' };
    }

    if (newPassword !== undefined && newPassword.trim().length > 0) {
      if (newPassword.trim().length < 6) {
        return { success: false, message: 'Password must be at least 6 characters long.' };
      }
      users[adminIndex].password = hashSecret(newPassword.trim());
      users[adminIndex].mustChangePassword = false;
    }

    users[adminIndex].username = trimmedUsername;
    if (fullNameUrdu) {
      users[adminIndex].fullNameUrdu = fullNameUrdu;
    }

    this.setStorage('users', users);

    // Also sync current_user session if admin is currently logged in
    const currentUser = this.getCurrentUser();
    if (currentUser && (currentUser.role === 'admin' || currentUser.id === users[adminIndex].id)) {
      const updatedCurrent: User = {
        ...currentUser,
        username: trimmedUsername,
        password: '',
        ...(fullNameUrdu ? { fullNameUrdu } : {}),
      };
      this.setStorage('current_user', updatedCurrent);
    }

    return {
      success: true,
      message: 'ایڈمن کا یوزر نیم اور پاس ورڈ کامیابی سے تبدیل ہو گیا ہے۔',
      user: users[adminIndex],
    };
  }

  /** Lock the stored session: password re-entry required before use. */
  private lockSession(u: User): null {
    // Session rebuild (expiry / tenant switch): finance figures re-lock
    // with the session — an unlock never survives into the next login.
    lockFinance();
    try {
      localStorage.setItem(
        `${PREFIX}locked_session`,
        JSON.stringify({ username: u.username, role: u.role, fullName: u.fullName, tenantSlug: getTenantSlug(), lockedAt: Date.now() })
      );
      localStorage.removeItem(`${PREFIX}current_user`);
      if (isPrimaryTenant) localStorage.removeItem('madrasa_current_user');
    } catch {}
    return null;
  }

  /** Locked-session info for the login screen (username prefill + notice). */
  getLockedSession(): { username: string; role: string; fullName: string } | null {
    try {
      const raw = localStorage.getItem(`${PREFIX}locked_session`);
      if (!raw) return null;
      const s = JSON.parse(raw);
      if (!s || s.tenantSlug !== getTenantSlug()) return null;
      return { username: String(s.username || ''), role: String(s.role || ''), fullName: String(s.fullName || '') };
    } catch {
      return null;
    }
  }

  getCurrentUser(): User | null {
    const raw = localStorage.getItem(`${PREFIX}current_user`) || (isPrimaryTenant ? localStorage.getItem('madrasa_current_user') : null);
    if (!raw) return null;
    try {
      const u = JSON.parse(raw) as User & { sessionIssuedAt?: number };
      // Tenant-scoped session: a session minted for another tenant slug
      // must never authenticate this tenant's portal. Sessions without a
      // slug (pre-Round-8) are legacy and must re-authenticate.
      if (!u.tenantSlug || u.tenantSlug !== getTenantSlug()) {
        return this.lockSession(u);
      }
      // Session expiry: 12 hours from issue.
      const issuedAt = Number(u.sessionIssuedAt) || 0;
      if (!issuedAt || Date.now() - issuedAt > 12 * 60 * 60 * 1000) {
        return this.lockSession(u);
      }
      // Tenant-switch re-auth: if the last active tenant in this browser
      // profile was a different school, this tenant's stored session
      // must be unlocked with its password before use.
      try {
        const lastTenant = localStorage.getItem('mba_school_last_tenant');
        if (lastTenant && lastTenant !== getTenantSlug()) {
          return this.lockSession(u);
        }
      } catch {}
      // Auto-resolve teacherId if missing
      if (u.role === 'teacher' && !u.teacherId) {
        const teachers = this.getTeachers();
        const found = teachers.find(
          (t) =>
            t.userId === u.id ||
            t.username?.toLowerCase() === u.username.toLowerCase() ||
            t.fullName.toLowerCase() === u.fullName.toLowerCase()
        );
        if (found) {
          u.teacherId = found.id;
          localStorage.setItem(`${PREFIX}current_user`, JSON.stringify(u));
        }
      }
      return u;
    } catch {
      return null;
    }
  }

  authenticate(username: string, password?: string): User | null {
    const trimmedUser = username.trim().toLowerCase();
    const candidate = (password || '').trim();
    if (!trimmedUser || !candidate) return null;

    // Group C: admin/teacher logins had NO lockout (student PINs lock after
    // 5 fails). Mirror the PIN policy: 5 failures -> 15-minute lock, keyed
    // by username. Throws like loginStudent so callers can surface it.
    const lockKey = lockKeyFor(trimmedUser);
    const readLock = (): LockState => {
      try {
        const raw = localStorage.getItem(lockKey);
        const parsed = raw ? JSON.parse(raw) : null;
        return { fails: Number(parsed?.fails) || 0, lockedUntil: Number(parsed?.lockedUntil) || 0 };
      } catch {
        return clearedLockState();
      }
    };
    const writeLock = (s: LockState) => {
      try {
        localStorage.setItem(lockKey, JSON.stringify(s));
      } catch {
        /* storage unavailable: lockout degrades to in-memory only */
      }
    };
    const lockState = readLock();
    if (isLocked(lockState, Date.now())) {
      throw new Error(
        `Too many incorrect password attempts. Try again in ${lockMinutesRemaining(lockState, Date.now())} minute(s).`
      );
    }
    const failAttempt = (): null => {
      const next = recordFailure(lockState, Date.now());
      writeLock(next);
      if (isLocked(next, Date.now())) {
        throw new Error('Too many incorrect password attempts. Account locked for 15 minutes.');
      }
      return null;
    };

    const users = this.getUsers();

    // Check directly in users by exact username
    let found = users.find((u) => u.username.toLowerCase() === trimmedUser);

    // If not found in users, check teachers table by exact username
    if (!found) {
      const teachers = this.getTeachers();
      const matchTeacher = teachers.find((t) => t.username?.toLowerCase() === trimmedUser);
      if (matchTeacher && matchTeacher.password) {
        found = {
          id: users.length > 0 ? Math.max(...users.map((u) => u.id)) + 1 : 10,
          username: matchTeacher.username || trimmedUser,
          password: matchTeacher.password,
          pinHash: matchTeacher.pinHash,
          role: 'teacher',
          fullName: matchTeacher.fullName,
          fullNameUrdu: matchTeacher.fullNameUrdu,
          title: matchTeacher.designation,
          phone: matchTeacher.phone,
          teacherId: matchTeacher.id,
          twoFactorEnabled: matchTeacher.twoFactorEnabled ?? false,
          twoFactorSecret: matchTeacher.twoFactorSecret,
          twoFactorBackupCode: matchTeacher.twoFactorBackupCode,
        };
        users.push(found);
        this.setStorage('users', users);
      }
    }

    // If not found in users or teachers, check students table (Admission No or Roll No)
    if (!found) {
      const students = this.getStudents();
      const matchStudent = students.find(
        (s) => s.admissionNo.toLowerCase() === trimmedUser
      );
      if (matchStudent) {
        const expected = matchStudent.portalPin || matchStudent.password || '';
        if (expected && verifySecret(expected, candidate)) {
          if (needsRehash(expected)) {
            const hashed = hashSecret(candidate);
            this.updateStudent(matchStudent.id, { portalPin: hashed, password: hashed });
          }
          found = {
            id: 1000 + matchStudent.id,
            username: matchStudent.admissionNo,
            password: expected,
            role: 'student',
            fullName: matchStudent.fullName,
            fullNameUrdu: matchStudent.fullNameUrdu,
            title: `Student (${matchStudent.admissionNo})`,
            phone: matchStudent.phone || matchStudent.guardianPhone,
            studentId: matchStudent.id,
          };
        }
      }
    }

    if (!found) return failAttempt();

    // Check password (hashed or legacy plaintext; empty stored secret never matches)
    if (!found.password || !verifySecret(found.password, candidate)) {
      return failAttempt();
    }
    writeLock(clearedLockState());
    // Backward-compat migration: upgrade legacy plaintext to a salted hash.
    if (needsRehash(found.password)) {
      const hashed = hashSecret(candidate);
      found.password = hashed;
      const idx = users.findIndex((u) => u.id === found!.id);
      if (idx >= 0) {
        users[idx].password = hashed;
        this.setStorage('users', users);
      }
      if (found.role === 'teacher' && found.teacherId) {
        const teachers = this.getTeachers();
        const tIdx = teachers.findIndex((t) => t.id === found!.teacherId);
        if (tIdx >= 0 && needsRehash(teachers[tIdx].password)) {
          teachers[tIdx].password = hashed;
          this.setStorage('teachers', teachers);
        }
      }
    }

    // Ensure teacherId is attached for teacher accounts
    if (found.role === 'teacher' && !found.teacherId) {
      const teachers = this.getTeachers();
      const matchTeacher = teachers.find(
        (t) =>
          t.userId === found!.id ||
          t.username?.toLowerCase() === found!.username.toLowerCase() ||
          t.fullName.toLowerCase() === found!.fullName.toLowerCase()
      );
      if (matchTeacher) {
        found.teacherId = matchTeacher.id;
      }
      // Group C: never fall back to teacherId 1 — that handed one teacher
      // another teacher's portal (salary, classes). Unmatched teacher
      // accounts keep teacherId undefined and the portal shows no-access.
    }

    // Never hand the stored secret back to callers/session storage.
    return { ...found, password: '', pinHash: undefined };
  }

  /** Set a user's password (hashed) and clear any forced-change flag. */
  setUserPassword(userId: number, newPassword: string): boolean {
    // Group C: minimum was 4 here while UI/settings require 6, and padded
    // passwords were silently trimmed. Reject instead of altering.
    if (validateNewPassword(newPassword || '', 6)) return false;
    const pw = newPassword;
    const users = this.getUsers();
    const idx = users.findIndex((u) => u.id === userId);
    if (idx < 0) return false;
    users[idx].password = hashSecret(pw);
    users[idx].mustChangePassword = false;
    this.setStorage('users', users);
    if (users[idx].role === 'teacher' && users[idx].teacherId) {
      const teachers = this.getTeachers();
      const tIdx = teachers.findIndex((t) => t.id === users[idx].teacherId);
      if (tIdx >= 0) {
        teachers[tIdx].password = users[idx].password;
        this.setStorage('teachers', teachers);
      }
    }
    return true;
  }

  /**
   * Group C: a 2FA backup code is single-use. After a successful backup-code
   * login, clear it everywhere it is mirrored (user record, teacher record,
   * admin settings mirror) so it can never be replayed.
   */
  consumeTwoFactorBackupCode(username: string): void {
    const uname = String(username || '').trim().toLowerCase();
    if (!uname) return;
    const users = this.getUsers();
    const idx = users.findIndex((u) => u.username.toLowerCase() === uname);
    if (idx >= 0) {
      users[idx].twoFactorBackupCode = '';
      this.setStorage('users', users);
      if (users[idx].role === 'teacher' && users[idx].teacherId) {
        const teachers = this.getTeachers();
        const tIdx = teachers.findIndex((t) => t.id === users[idx].teacherId);
        if (tIdx >= 0) {
          teachers[tIdx].twoFactorBackupCode = '';
          this.setStorage('teachers', teachers);
        }
      }
      if (users[idx].role === 'admin') {
        this.updateSettings({ twoFactorAdminBackupCode: '' });
      }
    }
  }

  /** Force a password change at next login (e.g. bulk-imported teachers). */
  markUserMustChangePassword(username: string): void {
    const uname = String(username || '').trim().toLowerCase();
    if (!uname) return;
    const users = this.getUsers();
    const idx = users.findIndex((u) => u.username.toLowerCase() === uname);
    if (idx >= 0) {
      users[idx].mustChangePassword = true;
      this.setStorage('users', users);
    }
  }

  loginStudent(admissionNoOrRoll: string, pin: string): User | null {
    const trimmed = admissionNoOrRoll.trim().toLowerCase();
    const students = this.getStudents();
    const found = students.find(
      (s) =>
        s.admissionNo.toLowerCase() === trimmed ||
        `std-${s.id}` === trimmed ||
        String(s.id) === trimmed
    );
    if (!found) return null;

    // Rate-limit lockout: max 5 wrong attempts -> 15 min lockout (P1-2)
    const lockKey = `sch_pin_lock_${found.id}`;
    try {
      const raw = localStorage.getItem(lockKey);
      const state = raw ? JSON.parse(raw) : { count: 0, lockedUntil: 0 };
      if (state.lockedUntil && Date.now() < state.lockedUntil) {
        const minsLeft = Math.max(1, Math.ceil((state.lockedUntil - Date.now()) / 60000));
        throw new Error(`Too many incorrect PIN attempts. Try again in ${minsLeft} minute(s) or ask Admin to reset your PIN.`);
      }
      const expectedPin = String(found.portalPin || found.password || '').trim();
      if (!expectedPin || !verifySecret(expectedPin, pin)) {
        const nextCount = (state.count || 0) + 1;
        if (nextCount >= 5) {
          localStorage.setItem(lockKey, JSON.stringify({ count: 0, lockedUntil: Date.now() + 15 * 60 * 1000 }));
          throw new Error('Too many incorrect PIN attempts. Portal locked for 15 minutes.');
        }
        localStorage.setItem(lockKey, JSON.stringify({ count: nextCount, lockedUntil: 0 }));
        return null;
      }
      localStorage.removeItem(lockKey);
    } catch (err: any) {
      if (err?.message && /too many incorrect/i.test(err.message)) throw err;
      const expectedPin = String(found.portalPin || found.password || '').trim();
      if (!expectedPin || !verifySecret(expectedPin, pin)) return null;
    }

    // Backward-compat migration: upgrade a legacy plaintext PIN to a hash.
    const storedPin = String(found.portalPin || found.password || '').trim();
    if (needsRehash(storedPin)) {
      const hashed = hashSecret(pin.trim());
      this.updateStudent(found.id, { portalPin: hashed, password: hashed });
    }
    const user: User = {
      id: 1000 + found.id,
      username: found.admissionNo,
      password: '',
      role: 'student',
      fullName: found.fullName,
      fullNameUrdu: found.fullNameUrdu,
      title: `Student (${found.admissionNo})`,
      phone: found.phone || found.guardianPhone,
      studentId: found.id,
    };
    this.confirmLogin(user);
    return user;
  }

  // ---- Staff PIN quick login (tile + keypad, Awais standard) ----

  /** True once the IndexedDB cache has hydrated (App skeleton gate). */
  isCacheReady(): boolean {
    return this.cacheReady;
  }

  /**
   * Resolves once the IndexedDB cache has hydrated (or after a
   * short timeout so a stuck IDB can never hang the login screen).
   * Credential checks must wait for this: authenticating against
   * the pre-hydration defaults rejects valid passwords.
   */
  whenReady(timeoutMs = 4000): Promise<void> {
    if (this.cacheReady) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => resolve();
      const timer = setTimeout(done, timeoutMs);
      if (typeof window !== 'undefined') {
        window.addEventListener(
          'madrasa_db_ready',
          () => {
            clearTimeout(timer);
            done();
          },
          { once: true }
        );
      } else {
        clearTimeout(timer);
        done();
      }
    });
  }

  /**
   * Staff members who can use PIN login (admin + teachers with a PIN
   * set). Returns public tile data only — never the PIN hash.
   */
  getStaffPinCandidates(): Array<{ username: string; fullName: string; fullNameUrdu?: string; role: Role; teacherId?: number; photoPath?: string }> {
    const users = this.getUsers();
    const teachers = this.getTeachers();
    const out: Array<{ username: string; fullName: string; fullNameUrdu?: string; role: Role; teacherId?: number; photoPath?: string }> = [];
    for (const u of users) {
      if (u.role !== 'admin' && u.role !== 'teacher') continue;
      const teacher = u.teacherId ? teachers.find((t) => t.id === u.teacherId) : teachers.find((t) => t.username?.toLowerCase() === u.username.toLowerCase());
      const hasPin = !!(u.pinHash || teacher?.pinHash);
      if (!hasPin) continue;
      out.push({
        username: u.username,
        fullName: u.fullName,
        fullNameUrdu: u.fullNameUrdu,
        role: u.role,
        teacherId: u.teacherId ?? teacher?.id,
        photoPath: u.photoPath || teacher?.photoPath,
      });
    }
    // Admin first, then teachers by name — stable tile order.
    return out.sort((a, b) => (a.role === b.role ? a.fullName.localeCompare(b.fullName) : a.role === 'admin' ? -1 : 1));
  }

  /** PIN status for every staff account (Settings management list). */
  getStaffPinStatus(): Array<{ username: string; fullName: string; role: Role; teacherId?: number; hasPin: boolean }> {
    const users = this.getUsers();
    const teachers = this.getTeachers();
    return users
      .filter((u) => u.role === 'admin' || u.role === 'teacher')
      .map((u) => {
        const teacher = u.teacherId ? teachers.find((t) => t.id === u.teacherId) : teachers.find((t) => t.username?.toLowerCase() === u.username.toLowerCase());
        return {
          username: u.username,
          fullName: u.fullName,
          role: u.role,
          teacherId: u.teacherId ?? teacher?.id,
          hasPin: !!(u.pinHash || teacher?.pinHash),
        };
      })
      .sort((a, b) => (a.role === b.role ? a.fullName.localeCompare(b.fullName) : a.role === 'admin' ? -1 : 1));
  }

  /**
   * Set/reset a staff member's login PIN. Admin session only; the PIN
   * is stored as a salted hash on the user record and mirrored to the
   * teacher record (same pattern as passwords).
   */
  setStaffPin(targetUsername: string, pin: string): { success: boolean; message: string } {
    const actor = this.getCurrentUser();
    if (!actor || actor.role !== 'admin') {
      return { success: false, message: 'Sirf Admin staff PIN set kar sakta hai.' };
    }
    const pinError = validateStaffPin(pin);
    if (pinError) return { success: false, message: pinError };
    const uname = String(targetUsername || '').trim().toLowerCase();
    const users = this.getUsers();
    const idx = users.findIndex((u) => u.username.toLowerCase() === uname && (u.role === 'admin' || u.role === 'teacher'));
    if (idx < 0) return { success: false, message: 'Staff account nahi mila.' };
    const hashed = hashSecret(pin.trim());
    users[idx].pinHash = hashed;
    this.setStorage('users', users);
    const teacherId = users[idx].teacherId;
    const teachers = this.getTeachers();
    const tIdx = teachers.findIndex((t) => (teacherId ? t.id === teacherId : t.username?.toLowerCase() === uname));
    if (tIdx >= 0) {
      teachers[tIdx].pinHash = hashed;
      this.setStorage('teachers', teachers);
    }
    this.addAuditLog('Staff PIN Set', `Login PIN set for ${users[idx].fullName} (${users[idx].username})`, actor.fullName || 'Admin');
    return { success: true, message: 'PIN set ho gaya.' };
  }

  /** Remove a staff member's login PIN (Admin session only). */
  clearStaffPin(targetUsername: string): { success: boolean; message: string } {
    const actor = this.getCurrentUser();
    if (!actor || actor.role !== 'admin') {
      return { success: false, message: 'Sirf Admin staff PIN hata sakta hai.' };
    }
    const uname = String(targetUsername || '').trim().toLowerCase();
    const users = this.getUsers();
    const idx = users.findIndex((u) => u.username.toLowerCase() === uname && (u.role === 'admin' || u.role === 'teacher'));
    if (idx < 0) return { success: false, message: 'Staff account nahi mila.' };
    users[idx].pinHash = undefined;
    this.setStorage('users', users);
    const teacherId = users[idx].teacherId;
    const teachers = this.getTeachers();
    const tIdx = teachers.findIndex((t) => (teacherId ? t.id === teacherId : t.username?.toLowerCase() === uname));
    if (tIdx >= 0) {
      teachers[tIdx].pinHash = undefined;
      this.setStorage('teachers', teachers);
    }
    this.addAuditLog('Staff PIN Removed', `Login PIN removed for ${users[idx].fullName} (${users[idx].username})`, actor.fullName || 'Admin');
    return { success: true, message: 'PIN hata diya gaya.' };
  }

  /**
   * PIN login for staff tiles. Shares the password lockout counter
   * (5 failures -> 15-minute lock) so guessing either factor locks
   * the account. Throws on lockout like authenticate().
   */
  loginWithPin(username: string, pin: string): User | null {
    const trimmedUser = String(username || '').trim().toLowerCase();
    const candidate = String(pin || '').trim();
    if (!trimmedUser || !candidate) return null;

    const lockKey = lockKeyFor(trimmedUser);
    const readLock = (): LockState => {
      try {
        const raw = localStorage.getItem(lockKey);
        const parsed = raw ? JSON.parse(raw) : null;
        return { fails: Number(parsed?.fails) || 0, lockedUntil: Number(parsed?.lockedUntil) || 0 };
      } catch {
        return clearedLockState();
      }
    };
    const writeLock = (s: LockState) => {
      try {
        localStorage.setItem(lockKey, JSON.stringify(s));
      } catch {
        /* storage unavailable: lockout degrades to in-memory only */
      }
    };

    const users = this.getUsers();
    const found = users.find((u) => u.username.toLowerCase() === trimmedUser && (u.role === 'admin' || u.role === 'teacher'));
    if (!found) return null;

    const teachers = this.getTeachers();
    const teacher = found.teacherId
      ? teachers.find((t) => t.id === found.teacherId)
      : teachers.find((t) => t.username?.toLowerCase() === trimmedUser);
    const storedPinHash = found.pinHash || teacher?.pinHash || '';

    const result = evaluateStaffPinAttempt({ storedPinHash, pin: candidate, lockState: readLock(), now: Date.now() });
    writeLock(result.nextLock);
    if (!result.ok) {
      if (result.error === 'locked') {
        throw new Error(`Too many incorrect PIN attempts. Try again in ${result.minutesRemaining ?? 15} minute(s).`);
      }
      return null;
    }

    // Upgrade a legacy plaintext PIN (should not exist — setStaffPin
    // always hashes — but never leave one behind).
    if (needsRehash(storedPinHash)) {
      const hashed = hashSecret(candidate);
      const idx = users.findIndex((u) => u.id === found.id);
      if (idx >= 0) {
        users[idx].pinHash = hashed;
        this.setStorage('users', users);
      }
      if (teacher) {
        const tIdx = teachers.findIndex((t) => t.id === teacher.id);
        if (tIdx >= 0) {
          teachers[tIdx].pinHash = hashed;
          this.setStorage('teachers', teachers);
        }
      }
    }

    const sessionUser: User = { ...found, password: '', pinHash: undefined };
    if (sessionUser.role === 'teacher' && !sessionUser.teacherId && teacher) {
      sessionUser.teacherId = teacher.id;
    }
    return sessionUser;
  }

  // School Notices
  getSchoolNotices(): SchoolNotice[] {
    return this.getStorage<SchoolNotice[]>('school_notices', INITIAL_SCHOOL_NOTICES);
  }

  saveSchoolNotice(notice: Omit<SchoolNotice, 'id'> & { id?: string }): SchoolNotice {
    const list = this.getSchoolNotices();
    const id = notice.id || `not_${Date.now()}`;
    const full: SchoolNotice = { ...notice, id };
    const idx = list.findIndex((n) => n.id === id);
    if (idx >= 0) {
      list[idx] = full;
    } else {
      list.unshift(full);
    }
    this.setStorage('school_notices', list);
    return full;
  }

  deleteSchoolNotice(id: string): void {
    const list = this.getSchoolNotices().filter((n) => n.id !== id);
    this.setStorage('school_notices', list);
  }

  logout(): void {
    // Finance unlock dies with the login session: the next login must
    // ask for the PIN again instead of inheriting open figures.
    lockFinance();
    localStorage.removeItem(`${PREFIX}current_user`);
    if (isPrimaryTenant) localStorage.removeItem('madrasa_current_user');
    // Tenant sync credential goes with the session; local data stays
    // intact and sync resumes after the next login re-issues a token.
    clearTenantToken();
  }

  /**
   * Switch the active session to another role's account.
   * Requires that account's password — a logged-in session alone is never
   * enough to become another user.
   */
  switchUser(newRole: Role, password: string): User | null {
    const users = this.getUsers();
    const found = users.find((u) => u.role === newRole);
    if (!found || !found.password || !verifySecret(found.password, password)) {
      return null;
    }
    if (needsRehash(found.password)) {
      found.password = hashSecret((password || '').trim());
      this.setStorage('users', users);
    }
    const sessionUser: User = { ...found, password: '', pinHash: undefined, tenantSlug: getTenantSlug(), sessionIssuedAt: Date.now() } as User;
    // Account switch = new login session: finance figures start locked.
    lockFinance();
    this.setStorage('current_user', sessionUser);
    try {
      localStorage.setItem('mba_school_last_tenant', getTenantSlug());
      localStorage.removeItem(`${PREFIX}locked_session`);
    } catch {}
    return sessionUser;
  }

  hasFinancialPin(): boolean {
    return !!String(this.getSettings().financialPin || '').trim();
  }

  /** Stamp of the current login session, for binding finance unlocks
   * to the session that earned them (null when nobody is logged in). */
  getFinanceSessionStamp(): string | null {
    const u = this.getCurrentUser() as (User & { sessionIssuedAt?: number }) | null;
    if (!u) return null;
    return financeSessionStamp({ tenantSlug: u.tenantSlug, username: u.username, sessionIssuedAt: u.sessionIssuedAt });
  }

  setFinancialPin(newPin: string): boolean {
    const pin = (newPin || '').trim();
    if (pin.length < 4) return false;
    this.updateSettings({ financialPin: hashSecret(pin) });
    return true;
  }

  verifyFinancialPin(inputPin: string): boolean {
    const targetPin = String(this.getSettings().financialPin || '').trim();
    if (!targetPin) return false; // no default PIN — finance stays locked until one is set
    return verifySecret(targetPin, inputPin);
  }

  /**
   * Change the Financial PIN. When a PIN already exists the current
   * PIN must verify first — an unlocked admin session alone must not
   * silently replace it. First-time setup (no PIN yet) needs none.
   */
  changeFinancialPin(currentPin: string, newPin: string): { ok: boolean; error?: 'current_required' | 'current_wrong' | 'new_invalid' } {
    const next = (newPin || '').trim();
    if (!/^\d{4,8}$/.test(next)) return { ok: false, error: 'new_invalid' };
    if (this.hasFinancialPin()) {
      if (!(currentPin || '').trim()) return { ok: false, error: 'current_required' };
      if (!this.verifyFinancialPin(currentPin)) return { ok: false, error: 'current_wrong' };
    }
    this.updateSettings({ financialPin: hashSecret(next) });
    return { ok: true };
  }

  /**
   * Forgotten-PIN recovery: the logged-in Admin re-enters the Admin
   * account password (verified against the stored admin credential
   * hash, same verifier as admin login) and sets a new PIN. Wrong
   * password or a non-admin session saves nothing. The reset is
   * audit-logged and finance re-locks, so the new PIN must be used
   * to open figures again.
   */
  resetFinancialPin(
    adminPassword: string,
    newPin: string,
    confirmPin: string
  ): { ok: boolean; error?: FinancePinResetError } {
    const current = this.getCurrentUser();
    const users = this.getUsers();
    // Verify against exactly the credential admin login verifies:
    // the users-table admin record matched by username (login's
    // lookup), tolerant of session/record id drift after a cloud
    // re-seed or restore. The stored value may be a salted hash
    // (s256i) or legacy plaintext — verifySecret handles both,
    // same as authenticate().
    const adminRecord = findAdminCredentialRecord(users, current);
    const verdict = evaluateFinancePinReset({
      role: current?.role,
      storedAdminPassword: adminRecord?.password,
      adminPassword,
      newPin,
      confirmPin,
    });
    if (!verdict.ok) return verdict;
    // Same legacy migration as login: a plaintext stored admin
    // password that just verified is upgraded to a salted hash.
    if (adminRecord && needsRehash(adminRecord.password)) {
      const idx = users.findIndex((u) => u.id === adminRecord.id);
      if (idx >= 0) {
        users[idx].password = hashSecret((adminPassword || '').trim());
        this.setStorage('users', users);
      }
    }
    this.updateSettings({ financialPin: hashSecret((newPin || '').trim()) });
    lockFinance();
    this.addAuditLog(
      'Finance PIN Reset',
      `Financial PIN reset by ${current?.username || 'admin'} after admin-password verification (forgotten-PIN recovery)`,
      current?.username || 'Admin'
    );
    return { ok: true };
  }

  // Students
  getStudents(): Student[] {
    const list = this.getStorage<Student[]>('students', []);
    let updated = false;
    // Normalize photo paths to relative format cleanly without re-injecting deleted/demo students
    for (const s of list) {
      if (s.photoPath && s.photoPath.startsWith('/assets')) {
        s.photoPath = '.' + s.photoPath;
        updated = true;
      }
    }
    if (updated) {
      this.setStorage('students', list);
    }
    return list;
  }

  getNextAdmissionNo(): string {
    const list = this.getStudents();
    const settings = this.getSettings();
    let maxNum = Number(settings.lastAdmissionSeq || 0);
    maxNum = list.reduce((acc, s) => {
      const m = String(s.admissionNo || '').match(/(\d+)$/);
      return m ? Math.max(acc, Number(m[1])) : acc;
    }, Math.max(maxNum, list.length));
    for (const log of this.getAuditLogs()) {
      const m = String(log.details || '').match(/STD-(\d+)/i);
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
    }
    let candidate = maxNum + 1;
    while (list.some((s) => s.admissionNo.toLowerCase() === `std-${String(candidate).padStart(4, '0')}`)) {
      candidate++;
    }
    return `STD-${String(candidate).padStart(4, '0')}`;
  }

  addStudent(student: Omit<Student, 'id'>): Student {
    const list = this.getStudents();
    const adm = String(student.admissionNo || '').trim() || this.getNextAdmissionNo();
    if (list.some((s) => s.admissionNo.trim().toLowerCase() === adm.toLowerCase())) {
      throw new Error(`Duplicate admission number (${adm}). Please use a unique Admission No.`);
    }
    const seqMatch = adm.match(/(\d+)$/);
    if (seqMatch) {
      const seqVal = parseInt(seqMatch[1], 10);
      const settings = this.getSettings();
      if (Number.isFinite(seqVal) && seqVal > Number(settings.lastAdmissionSeq || 0)) {
        this.updateSettings({ lastAdmissionSeq: seqVal });
      }
    }
    const newId = list.length > 0 ? Math.max(...list.map((s) => s.id)) + 1 : 1;
    const randomPin = String(Math.floor(100000 + Math.random() * 900000));
    const plainPin =
      student.portalPin && String(student.portalPin).trim() && String(student.portalPin).trim() !== '1234' && !isHashedSecret(String(student.portalPin).trim())
        ? String(student.portalPin).trim()
        : randomPin;
    const hashedPin = hashSecret(plainPin);
    const newStudent: Student = {
      ...student,
      id: newId,
      admissionNo: adm,
      portalPin: hashedPin,
      password: hashedPin,
    };
    const updated = [newStudent, ...list];
    this.setStorage('students', updated);
    // Return the plain PIN once so the admission card can print it;
    // only the hash is persisted.
    return { ...newStudent, portalPin: plainPin, password: plainPin };
  }

  updateStudent(id: number, student: Partial<Student>): Student {
    const list = this.getStudents();
    const index = list.findIndex((s) => s.id === id);
    if (index === -1) throw new Error('Student not found');
    if (student.admissionNo) {
      const cleanAdm = student.admissionNo.trim();
      if (list.some((s) => s.id !== id && s.admissionNo.trim().toLowerCase() === cleanAdm.toLowerCase())) {
        throw new Error(`Duplicate admission number (${cleanAdm}). Please choose a unique Admission No.`);
      }
    }
    const patch = { ...student };
    if (patch.portalPin !== undefined) {
      const cleanPin = String(patch.portalPin).trim();
      if (cleanPin) {
        const hashed = hashSecret(cleanPin);
        patch.portalPin = hashed;
        patch.password = hashed;
        try { localStorage.removeItem(`sch_pin_lock_${id}`); } catch {}
      } else {
        // Blank PIN in an edit form means "keep the current PIN".
        delete patch.portalPin;
        delete patch.password;
      }
    } else if (patch.password !== undefined) {
      const cleanPw = String(patch.password).trim();
      if (cleanPw) patch.password = hashSecret(cleanPw);
      else delete patch.password;
    }
    list[index] = { ...list[index], ...patch };
    this.setStorage('students', list);
    // Keep cached users table in sync / invalidate old student password on PIN change
    if (patch.portalPin !== undefined || patch.password !== undefined) {
      const users = this.getUsers().filter((u) => !(u.role === 'student' && u.studentId === id));
      this.setStorage('users', users);
    }
    return list[index];
  }

  deleteStudent(id: number): void {
    const allStudents = this.getStudents();
    const target = allStudents.find((s) => s.id === id);
    // Preserve highest issued admission sequence before removing the student so deleted IDs are never re-issued
    const seqMatch = String(target?.admissionNo || '').match(/(\d+)$/);
    if (seqMatch) {
      const deletedSeq = parseInt(seqMatch[1], 10);
      const settings = this.getSettings();
      if (Number.isFinite(deletedSeq) && deletedSeq > Number(settings.lastAdmissionSeq || 0)) {
        this.updateSettings({ lastAdmissionSeq: deletedSeq });
      }
    }
    this.setStorage('students', allStudents.filter((s) => s.id !== id));

    const users = this.getUsers().filter((u) => !(u.role === 'student' && u.studentId === id));
    this.setStorage('users', users);
    this.setStorage('fees', this.getFees().filter((f) => f.studentId !== id));
    this.setStorage('attendance', this.getAttendance().filter((a) => a.studentId !== id));
    this.setStorage('results', this.getResults().filter((r) => r.studentId !== id));
    this.setStorage('progress', this.getProgress().filter((p) => p.studentId !== id));
    this.setStorage('certificates', this.getCertificates().filter((c) => c.studentId !== id));
    this.setStorage('transport_enrollments', this.getTransportEnrollments().filter((t) => t.studentId !== id));

    this.addAuditLog(
      'Delete Student',
      target ? `Deleted ${target.fullName} (${target.admissionNo})` : `Deleted student #${id}`
    );
  }

  getAuditLogs(): AuditLogEntry[] {
    return this.getStorage<AuditLogEntry[]>('audit_logs', []);
  }

  addAuditLog(action: string, details: string, actor = 'Admin'): AuditLogEntry {
    const logs = this.getAuditLogs();
    const entry: AuditLogEntry = {
      id: `AUD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: new Date().toISOString(),
      action,
      details,
      actor,
    };
    this.setStorage('audit_logs', [entry, ...logs].slice(0, 300));
    return entry;
  }

  // Teachers
  getTeachers(): Teacher[] {
    const list = this.getStorage<Teacher[]>('teachers', INITIAL_TEACHERS);
    if (!isPrimaryTenant) return list;
    let updated = false;
    for (const initT of INITIAL_TEACHERS) {
      const existing = list.find((t) => t.id === initT.id);
      if (existing) {
        if (!existing.username && initT.username) {
          existing.username = initT.username;
          updated = true;
        }
        if (!existing.password && initT.password) {
          existing.password = initT.password;
          updated = true;
        }
        if (!existing.assignedClassId && initT.assignedClassId) {
          existing.assignedClassId = initT.assignedClassId;
          updated = true;
        }
      }
    }
    if (updated) {
      this.setStorage('teachers', list);
    }
    return list;
  }

  addTeacher(teacher: Omit<Teacher, 'id'>): Teacher {
    const list = this.getTeachers();
    const users = this.getUsers();
    const newId = list.length > 0 ? Math.max(...list.map((t) => t.id)) + 1 : 1;

    // Sweep B: trimmed non-empty name, finite salary >= 0 (0 is valid),
    // and a unique username — duplicates throw instead of silently
    // creating a teacher whose login can never work.
    const fullName = String(teacher.fullName ?? '').trim() || String(teacher.fullNameUrdu ?? '').trim();
    if (!fullName) throw new Error('Teacher name is required.');
    const fullNameUrdu = String(teacher.fullNameUrdu ?? '').trim() || fullName;
    const salary = Number(teacher.monthlySalary);
    if (!Number.isFinite(salary) || salary < 0) {
      throw new Error('Monthly salary must be a number of 0 or more.');
    }
    let username = normalizeUsername(teacher.username);
    if (username && isUsernameTaken(username, list, users)) {
      throw new Error(`Username "${username}" is already in use. Please choose another.`);
    }
    if (!username) {
      username = `tch${String(newId).padStart(3, '0')}`;
      let suffix = newId;
      while (isUsernameTaken(username, list, users)) {
        suffix += 1;
        username = `tch${String(suffix).padStart(3, '0')}`;
      }
    }

    // Sweep B: employee number = highest numeric suffix + 1 (skipping
    // taken numbers), never length + 1 — deletions cannot collide.
    const providedNo = String(teacher.employeeNo ?? '').trim();
    const employeeNo =
      providedNo && !list.some((t) => String(t.employeeNo ?? '').trim().toLowerCase() === providedNo.toLowerCase())
        ? providedNo
        : nextEmployeeNo(list);

    // No default teacher password: an account without a password cannot sign
    // in until Admin sets one. Provided passwords are stored hashed.
    const plainPassword = String(teacher.password || '').trim();
    const storedPassword = plainPassword ? hashSecret(plainPassword) : '';
    const newTeacher: Teacher = {
      ...teacher,
      id: newId,
      fullName,
      fullNameUrdu,
      monthlySalary: salary,
      username,
      employeeNo,
      password: storedPassword,
    };
    this.setStorage('teachers', [...list, newTeacher]);

    // Create a User login account for this teacher
    const newUser: User = {
      id: users.length > 0 ? Math.max(...users.map((u) => u.id)) + 1 : 1,
      username,
      password: storedPassword,
      role: 'teacher',
      fullName,
      fullNameUrdu,
      title: teacher.designation || 'Teacher',
      phone: teacher.phone,
      teacherId: newId,
      twoFactorEnabled: teacher.twoFactorEnabled || false,
      twoFactorSecret: teacher.twoFactorSecret || '',
      twoFactorBackupCode: teacher.twoFactorBackupCode || '',
    };
    this.setStorage('users', [...users, newUser]);

    // Sync assigned classes cleanly (atomic single source of truth);
    // reassigned classes are stripped from the previous teacher.
    const targetIds = Array.isArray(teacher.assignedClassIds)
      ? teacher.assignedClassIds
      : teacher.assignedClassId
      ? [teacher.assignedClassId]
      : [];
    if (targetIds.length > 0) {
      const clsList = this.getClasses().map((c) =>
        targetIds.includes(c.id)
          ? { ...c, teacherId: newId, teacherName: fullNameUrdu || fullName }
          : c
      );
      this.setStorage('classes', clsList);
      this.stripClassesFromOtherTeachers(targetIds, newId);
    }

    return newTeacher;
  }

  /** Remove classIds from every other teacher's assignedClassId(s). */
  private stripClassesFromOtherTeachers(classIds: number[], keepTeacherId: number): void {
    if (!classIds.length) return;
    const teachers = this.getTeachers();
    let changed = false;
    const updated = teachers.map((t) => {
      if (t.id === keepTeacherId) return t;
      const ids = Array.isArray(t.assignedClassIds) ? t.assignedClassIds.filter((id) => !classIds.includes(id)) : t.assignedClassIds;
      const single = t.assignedClassId && classIds.includes(t.assignedClassId) ? ids?.[0] : t.assignedClassId;
      if (ids !== t.assignedClassIds || single !== t.assignedClassId) {
        changed = true;
        return { ...t, assignedClassIds: ids, assignedClassId: single };
      }
      return t;
    });
    if (changed) this.setStorage('teachers', updated);
  }

  updateTeacher(id: number, teacher: Partial<Teacher>): Teacher {
    const list = this.getTeachers();
    const index = list.findIndex((t) => t.id === id);
    if (index === -1) throw new Error('Teacher not found');
    const existing = list[index];
    const users = this.getUsers();

    // Sweep B validation: name (when edited) must stay non-empty,
    // salary finite >= 0, and an edited username must be non-empty
    // and unique across teachers + login accounts.
    if (teacher.fullName !== undefined || teacher.fullNameUrdu !== undefined) {
      const mergedName =
        String(teacher.fullName ?? existing.fullName ?? '').trim() ||
        String(teacher.fullNameUrdu ?? existing.fullNameUrdu ?? '').trim();
      if (!mergedName) throw new Error('Teacher name is required.');
    }
    if (teacher.monthlySalary !== undefined) {
      const salary = Number(teacher.monthlySalary);
      if (!Number.isFinite(salary) || salary < 0) {
        throw new Error('Monthly salary must be a number of 0 or more.');
      }
    }
    let username = normalizeUsername(teacher.username ?? existing.username);
    if (teacher.username !== undefined) {
      if (!username) throw new Error('Username is required.');
      if (isUsernameTaken(username, list, users, id)) {
        throw new Error(`Username "${username}" is already in use. Please choose another.`);
      }
    }
    if (!username) {
      username = `tch${String(id).padStart(3, '0')}`;
      let suffix = id;
      while (isUsernameTaken(username, list, users, id)) {
        suffix += 1;
        username = `tch${String(suffix).padStart(3, '0')}`;
      }
    }

    const patch: Partial<Teacher> = { ...teacher, username };
    if (patch.fullName !== undefined) patch.fullName = String(patch.fullName).trim() || String(patch.fullNameUrdu ?? existing.fullNameUrdu ?? '').trim();
    if (patch.fullNameUrdu !== undefined) patch.fullNameUrdu = String(patch.fullNameUrdu).trim() || patch.fullName || existing.fullName;
    if (patch.password !== undefined) {
      const pw = String(patch.password || '').trim();
      // Blank = keep current; unchanged stored value = keep; new plain = hash.
      if (!pw || pw === existing.password) delete patch.password;
      else patch.password = hashSecret(pw);
    }
    list[index] = { ...existing, ...patch };
    this.setStorage('teachers', list);

    // Sync the login account matched by teacherId ONLY (never by
    // username, which could hijack another account). Create the
    // login account when this teacher does not have one yet.
    const userIndex = users.findIndex((u) => u.teacherId === id);
    if (userIndex >= 0) {
      users[userIndex].username = username;
      if (list[index].password) users[userIndex].password = list[index].password;
      if (teacher.fullName) users[userIndex].fullName = list[index].fullName;
      if (teacher.fullNameUrdu) users[userIndex].fullNameUrdu = list[index].fullNameUrdu;
      if (teacher.designation) users[userIndex].title = teacher.designation;
      if (teacher.phone) users[userIndex].phone = teacher.phone;
      if (teacher.twoFactorEnabled !== undefined) users[userIndex].twoFactorEnabled = teacher.twoFactorEnabled;
      if (teacher.twoFactorSecret) users[userIndex].twoFactorSecret = teacher.twoFactorSecret;
      if (teacher.twoFactorBackupCode) users[userIndex].twoFactorBackupCode = teacher.twoFactorBackupCode;
      this.setStorage('users', users);
    } else {
      const newUser: User = {
        id: users.length > 0 ? Math.max(...users.map((u) => u.id)) + 1 : 1,
        username,
        password: list[index].password || '',
        role: 'teacher',
        fullName: list[index].fullName,
        fullNameUrdu: list[index].fullNameUrdu,
        title: list[index].designation || 'Teacher',
        phone: list[index].phone,
        teacherId: id,
        twoFactorEnabled: list[index].twoFactorEnabled || false,
        twoFactorSecret: list[index].twoFactorSecret || '',
        twoFactorBackupCode: list[index].twoFactorBackupCode || '',
      };
      this.setStorage('users', [...users, newUser]);
    }

    // Sync assigned classes cleanly when editing (unassign deselected
    // classes too); classes taken over are stripped from the
    // previous teacher's assignedClassIds.
    if (Array.isArray(teacher.assignedClassIds)) {
      const tName = list[index].fullNameUrdu || list[index].fullName;
      const clsList = this.getClasses().map((c) => {
        if (teacher.assignedClassIds!.includes(c.id)) {
          return { ...c, teacherId: id, teacherName: tName };
        }
        if (c.teacherId === id) {
          return { ...c, teacherId: undefined, teacherName: undefined };
        }
        return c;
      });
      this.setStorage('classes', clsList);
      this.stripClassesFromOtherTeachers(teacher.assignedClassIds, id);
    } else if (teacher.assignedClassId) {
      this.assignClassToTeacher(teacher.assignedClassId, id, teacher.fullNameUrdu || teacher.fullName);
    }

    return this.getTeachers().find((t) => t.id === id) || list[index];
  }

  toggleTeacherTwoFactor(teacherId: number, enabled?: boolean): boolean {
    const teachers = this.getTeachers();
    const t = teachers.find((x) => x.id === teacherId);
    if (!t) return false;
    const newState = enabled !== undefined ? enabled : !t.twoFactorEnabled;
    this.updateTeacher(teacherId, { twoFactorEnabled: newState });
    return newState;
  }

  confirmLogin(user: User): void {
    // Session record never carries the stored secret; it is stamped with
    // the tenant slug + issue time so it cannot leak into another
    // tenant's portal and expires after 12 hours. A successful login
    // also marks this tenant as the profile's last active tenant and
    // clears any locked-session marker.
    // A fresh login always starts with finance figures locked, even if
    // the previous session unlocked them moments earlier.
    lockFinance();
    this.setStorage('current_user', { ...user, password: '', pinHash: undefined, tenantSlug: getTenantSlug(), sessionIssuedAt: Date.now() } as User);
    try {
      localStorage.setItem('mba_school_last_tenant', getTenantSlug());
      localStorage.removeItem(`${PREFIX}locked_session`);
    } catch {}
  }

  deleteTeacher(id: number): void {
    const list = this.getTeachers().filter((t) => t.id !== id);
    this.setStorage('teachers', list);

    // Remove User account
    const users = this.getUsers().filter((u) => u.teacherId !== id);
    this.setStorage('users', users);

    // Unlink from classes
    const classes = this.getClasses().map((c) =>
      c.teacherId === id ? { ...c, teacherId: undefined, teacherName: undefined } : c
    );
    this.setStorage('classes', classes);

    // Sweep B: the teacher's timetable periods are removed and
    // syllabus topics are unlinked (topics themselves are kept).
    // Salary history is deliberately kept for audit.
    this.setStorage('timetable', this.getTimetablePeriods().filter((p) => p.teacherId !== id));
    const syllabus = this.getSyllabusTopics().map((t) =>
      t.teacherId === id ? { ...t, teacherId: undefined, teacherName: undefined } : t
    );
    this.setStorage('syllabus_topics', syllabus);
  }

  // Teacher Scoped Queries (Matches original PyQt WHERE classes.teacher_id = ?)
  getTeacherClasses(teacherId: number): ClassItem[] {
    // Sweep B: one scope rule everywhere — classesForTeacher
    // (class.teacherId wins; assignedClassId(s) only fill classes
    // with no teacherId, so a class is never counted twice).
    const teacher = this.getTeachers().find((t) => t.id === teacherId);
    if (!teacher) return [];
    return classesForTeacher(teacher, this.getClasses());
  }

  getTeacherStudents(teacherId: number): Student[] {
    const teacherClassIds = this.getTeacherClasses(teacherId).map((c) => c.id);
    const students = this.getStudents();
    return students.filter((s) => s.classId && teacherClassIds.includes(s.classId));
  }

  assignClassToTeacher(classId: number, teacherId: number, teacherName?: string): void {
    const classes = this.getClasses();
    const targetIdx = classes.findIndex((c) => c.id === classId);
    if (targetIdx < 0) return;
    classes[targetIdx].teacherId = teacherId;
    if (teacherName) classes[targetIdx].teacherName = teacherName;
    this.setStorage('classes', classes);

    // Sweep B: reassignment removes the class from the previous
    // teacher's assignedClassIds and records it on the new teacher.
    this.stripClassesFromOtherTeachers([classId], teacherId);
    const teachers = this.getTeachers();
    const tIdx = teachers.findIndex((t) => t.id === teacherId);
    if (tIdx >= 0) {
      const ids = Array.isArray(teachers[tIdx].assignedClassIds) ? [...teachers[tIdx].assignedClassIds!] : [];
      if (!ids.includes(classId)) ids.push(classId);
      teachers[tIdx] = { ...teachers[tIdx], assignedClassIds: ids, assignedClassId: ids[0] };
      this.setStorage('teachers', teachers);
    }
  }

  // Classes
  getClasses(): ClassItem[] {
    const list = this.getStorage<ClassItem[]>('classes', INITIAL_CLASSES);
    if (!isPrimaryTenant) return list;
    let updated = false;
    for (const initC of INITIAL_CLASSES) {
      const existing = list.find((c) => c.id === initC.id);
      if (existing && !existing.teacherId && initC.teacherId) {
        existing.teacherId = initC.teacherId;
        existing.teacherName = initC.teacherName;
        updated = true;
      }
    }
    if (updated) {
      this.setStorage('classes', list);
    }
    return list;
  }

  addClass(cls: Omit<ClassItem, 'id'>): ClassItem {
    const list = this.getClasses();
    const newId = list.length > 0 ? Math.max(...list.map((c) => c.id)) + 1 : 1;
    const newClass: ClassItem = { ...cls, id: newId };
    this.setStorage('classes', [...list, newClass]);
    return newClass;
  }

  updateClass(id: number, updates: Partial<ClassItem>): ClassItem {
    const list = this.getClasses();
    const idx = list.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error(`Class ${id} not found`);
    list[idx] = { ...list[idx], ...updates };
    this.setStorage('classes', list);
    return list[idx];
  }

  deleteClass(id: number): void {
    const list = this.getClasses().filter((c) => c.id !== id);
    this.setStorage('classes', list);
  }

  // Attendance
  getAttendance(date?: string, classId?: number): AttendanceRecord[] {
    let list = this.getStorage<AttendanceRecord[]>('attendance', INITIAL_ATTENDANCE);
    if (date) {
      // Round-15 D2: same normalized date key as the register/aggregator
      // (ISO datetimes and YYYY/MM/DD from cloud sync still match).
      const key = attendanceDateKey(date);
      list = list.filter((a) => attendanceDateKey(a.date) === key);
    }
    if (classId) {
      list = list.filter((a) => a.classId === classId);
    }
    return list;
  }

  /**
   * QR attendance: scan a student ID card (or type the admission no)
   * to mark Present for the day. Duplicate scans report
   * already-marked and never overwrite the register.
   */
  markAttendanceByQr(rawCode: string, date?: string, markedByName?: string): QrScanOutcome & { studentName?: string } {
    const dateKey = attendanceDateKey(date || getLocalTodayIso());
    const students = this.getStudents();
    const outcome = evaluateQrScan({
      rawCode,
      students,
      existingRecords: this.getAttendance(dateKey),
      dateKey,
    });
    if (outcome.kind !== 'marked') return outcome;
    const student = students.find((st) => st.id === outcome.studentId);
    this.saveAttendance([
      {
        id: 0,
        studentId: outcome.studentId,
        classId: student?.classId || 0,
        date: dateKey,
        status: 'Present',
        markedByName: markedByName || 'QR Scan',
        note: 'QR attendance',
      } as AttendanceRecord,
    ]);
    this.addAuditLog('QR Attendance', `${student?.fullName || outcome.admissionNo} marked Present via QR (${dateKey})`);
    return { ...outcome, studentName: student?.fullName };
  }

  saveAttendance(records: AttendanceRecord[]): void {
    const current = this.getStorage<AttendanceRecord[]>('attendance', INITIAL_ATTENDANCE);
    const updated = [...current];
    for (const r of records) {
      const idx = updated.findIndex((a) => Number(a.studentId) === Number(r.studentId) && attendanceDateKey(a.date) === attendanceDateKey(r.date));
      if (idx >= 0) {
        updated[idx] = r;
      } else {
        updated.push({
          ...r,
          id: updated.length > 0 ? Math.max(...updated.map((x) => x.id)) + 1 : 1,
        });
      }
    }
    this.setStorage('attendance', updated);
  }

  // Attendance breakdown by Qari / Teacher for a given local date
  getTeacherAttendanceSummary(date?: string) {
    const targetDate = date || getLocalTodayIso();
    const teachers = this.getTeachers();
    const classes = this.getClasses();
    const students = this.getStudents();
    const attendance = this.getAttendance(targetDate);

    return teachers.map((t) => {
      // Single source of truth: class.teacherId. assignedClassId(s) only
      // fill classes that have no teacherId; name matching removed so a
      // class can never be counted under two teachers.
      const tClasses = classesForTeacher(t, classes);
      const tClassIds = new Set(tClasses.map((c) => c.id));
      const tStudents = Array.from(
        new Map(students.filter((s) => s.classId && tClassIds.has(s.classId)).map((s) => [s.id, s])).values()
      );
      const tStudentIds = new Set(tStudents.map((s) => s.id));

      const records = attendance.filter((a) => tStudentIds.has(a.studentId));
      // Sweep B: counts + rate come from summarizeAttendance over the
      // classesForTeacher scope above — rate denominator is MARKED
      // students (rateMarked), never total enrolled.
      const summary = summarizeAttendance(records);
      const markedCount = summary.marked;
      // Tri-state: a register is only "marked" when every student has a
      // record; some records = partial; none = not marked yet.
      const markState: 'marked' | 'partial' | 'unmarked' =
        markedCount === 0 ? 'unmarked' : markedCount >= tStudents.length ? 'marked' : 'partial';
      const isMarked = markState === 'marked';

      const presentCount = summary.present;
      const absentCount = summary.absent;
      const lateCount = summary.late;
      const leaveCount = summary.leave;
      const rate = markedCount > 0 ? summary.rateMarked : null;

      return {
        teacher: t,
        classes: tClasses,
        students: tStudents,
        totalStudents: tStudents.length,
        presentCount,
        absentCount,
        lateCount,
        leaveCount,
        rate,
        isMarked,
        markedCount,
        markState,
      };
    });
  }

  // Hifz Daily Progress (Sabaq, Sabqi, Manzil)
  getProgress(studentId?: number): StudentProgress[] {
    const list = this.getStorage<StudentProgress[]>('progress', INITIAL_PROGRESS);
    // Sweep B: history is always newest report date first.
    const sorted = sortHifzHistory(list);
    if (studentId) {
      return sorted.filter((p) => p.studentId === studentId);
    }
    return sorted;
  }

  addProgress(progress: Omit<StudentProgress, 'id'>): StudentProgress {
    // Sweep B: trimmed sabaq required; reportDate required, a real
    // date, and never in the future.
    const validation = validateHifzEntry(progress, getLocalTodayIso());
    if (!validation.ok) throw new Error(validation.errors[0]);
    const entry: Omit<StudentProgress, 'id'> = {
      ...progress,
      sabaq: String(progress.sabaq ?? '').trim(),
      sabqi: String(progress.sabqi ?? '').trim() || undefined,
      manzil: String(progress.manzil ?? '').trim() || undefined,
      rating: clampRating(progress.rating),
    };
    const list = this.getStorage<StudentProgress[]>('progress', INITIAL_PROGRESS);
    // Upsert by student + report date: re-saving the same day edits
    // the existing diary row instead of duplicating it.
    const existingIndex = list.findIndex((p) => isSameHifzEntry(p, entry as StudentProgress));
    if (existingIndex >= 0) {
      const updated = { ...list[existingIndex], ...entry };
      list[existingIndex] = updated;
      this.setStorage('progress', list);
      return updated;
    }
    const newId = list.length > 0 ? Math.max(...list.map((p) => p.id)) + 1 : 1;
    const newProgress: StudentProgress = { ...entry, id: newId };
    this.setStorage('progress', [newProgress, ...list]);
    return newProgress;
  }

  // Fees
  getFees(month?: number, year?: number): StudentFee[] {
    let list = this.getStorage<StudentFee[]>('fees', INITIAL_FEES);
    // One-time legacy migration: numeric credit fields from notes text,
    // then reconcile each student's wallet from the records.
    let migrated = false;
    for (const f of list) {
      if (migrateLegacyFeeCredit(f)) migrated = true;
    }
    if (migrated) {
      this.setStorage('fees', list);
    }
    // Round-8/9 legacy reconciliation: derive each student's advance
    // credit from EVERY source (fee-record deposits incl. notes-parsed,
    // the student-level advanceCredit wallet field, and accounts-ledger
    // 'Advance Fee Credit' entries) and write the missing creditApplied /
    // advanceDeposited onto existing fee records, oldest period first.
    // Idempotent — external deposits are written onto a fee record, so
    // the next run sees them as recorded and produces zero deltas.
    {
      const students = this.getStudents();
      let feesChanged = false;
      let studentsChanged = false;
      const transportEnrollments = (() => { try { return this.getTransportEnrollments() || []; } catch { return []; } })();
      for (const s of students) {
        // Round-14: adopt orphaned records (stale studentId, matching
        // admissionNo/name) so their cash counts toward the wallet.
        const mine = list.filter((f) => feeRecordMatchesStudent(f, s, students));
        if (mine.length === 0) {
          // No fee records to write onto; the stored field already
          // surfaces the wallet in effective-fee computation.
          continue;
        }
        const byPeriod = new Map<string, StudentFee[]>();
        for (const f of mine) {
          const key = `${f.periodYear}:${f.periodMonth}`;
          byPeriod.set(key, [...(byPeriod.get(key) || []), f]);
        }
        const periods = this.buildPeriodCreditStates(s, byPeriod, students, transportEnrollments);
        const ledger = this.getLedgerAdvanceCredit(s, students, list);
        const audit = this.getAuditWalletProof(s, students, list);
        const walletInfo = computeStudentWallet(mine, {
          storedAdvanceCredit: s.advanceCredit,
          ledgerAdvanceTotal: ledger.total,
          auditWalletProof: audit.proof,
          // Round-13: first-principles proof — cash paid beyond billed
          // net is a deposit even when no record/ledger/audit says so.
          computedExcessDeposits: computeCashExcessDeposits(periods),
        });
        const { adjustments, walletBalance } = reconcileStudentCredit(periods, {
          externalDeposit: walletInfo.externalDeposit,
          externalPeriod: ledger.earliestPeriod || audit.earliestPeriod,
        });
        for (const adj of adjustments) {
          if (adj.applyDelta <= 0 && adj.depositDelta <= 0 && adj.creditCorrection <= 0) continue;
          const recs = byPeriod.get(`${adj.periodYear}:${adj.periodMonth}`) || [];
          // Recordless billed month: nothing to write onto — the FIFO
          // allocation is recomputed at read time, so January shows the
          // credit without a phantom record.
          if (recs.length === 0) continue;
          const target = recs.reduce((a, b) => (b.id > a.id ? b : a));
          // Round-16: remove misallocated recorded credit (stamped here
          // by a previous record-only reconcile; FIFO assigns it to an
          // earlier billed month). Reduce newest records first.
          if (adj.creditCorrection > 0) {
            let toRemove = adj.creditCorrection;
            for (const r of [...recs].sort((a, b) => b.id - a.id)) {
              if (toRemove <= 0) break;
              const cur = Math.max(0, Number(r.creditApplied) || 0);
              const cut = Math.min(cur, toRemove);
              r.creditApplied = cur - cut;
              toRemove -= cut;
            }
          }
          if (adj.applyDelta > 0) target.creditApplied = (Number(target.creditApplied) || 0) + adj.applyDelta;
          if (adj.depositDelta > 0) target.advanceDeposited = (Number(target.advanceDeposited) || 0) + adj.depositDelta;
          const period = periods.find((p) => p.periodMonth === adj.periodMonth && p.periodYear === adj.periodYear);
          if (period) {
            target.netDue = Math.max(0, period.net - adj.creditAppliedTarget);
            target.remainingBalance = adj.remaining;
          }
          feesChanged = true;
        }
        const stored = Math.max(0, Number(s.advanceCredit) || 0);
        // The reconciled wallet already includes every external source
        // (it equals total proven deposits minus all applied credit).
        const nextWallet = walletBalance;
        if (nextWallet !== stored) {
          s.advanceCredit = nextWallet;
          studentsChanged = true;
        }
      }
      if (feesChanged) this.setStorage('fees', list);
      if (studentsChanged) this.setStorage('students', students);
    }
    if (month) list = list.filter((f) => f.periodMonth === month);
    if (year) list = list.filter((f) => f.periodYear === year);
    return list;
  }

  /**
   * Build per-period credit states from a student's fee records.
   * Round-13: the period net is the BILLED net from first principles
   * (gross − concession + transport). The old reconstruction took
   * max(computedNet, storedNetDue + creditRecorded); when a legacy
   * record's stored netDue had been stamped with the amount PAID
   * (Bilal: paid 2,750, billed net 2,250), the max inflated the net to
   * 2,750 and the Rs 500 overpayment vanished. Stored netDue is now
   * only a fallback when no gross fee is known for the period.
   */
  buildPeriodCreditStates(
    student: Student,
    byPeriod: Map<string, StudentFee[]>,
    studentsList: Student[],
    transportEnrollments: TransportEnrollment[],
    throughPeriod?: { periodMonth: number; periodYear: number }
  ): PeriodCreditState[] {
    const effPct = this.getEffectiveConcessionPct(student, studentsList);
    const recordStates = [...byPeriod.values()].map((recs) => {
      const latest = recs.reduce((a, b) => (b.id > a.id ? b : a));
      const studentGross = Math.max(0, Number(student.monthlyFee) || 0);
      let gross = Math.max(0, Number(latest.monthlyFee) || 0) || studentGross;
      // Round-14 guard: a record gross wildly above the student's fee
      // (legacy collect flows stamped the amount PAID, or a pre-discount
      // gross, into monthlyFee) inflates the period net and swallows
      // the overpayment. Cap at the student's fee in that case.
      if (studentGross > 0 && gross > studentGross * 1.5) gross = studentGross;
      const recordPct = Math.max(0, Math.min(100, Number(latest.concessionPct) || 0));
      // Round-14: take the LARGER of record pct and effective pct. A
      // record stamped 0 hides a scholarship held on the student, and
      // a student record missing its scholarship pct hides a record
      // stamped 25 — either miss inflates net and erases the excess.
      const pct = Math.max(recordPct, effPct);
      const computedNet = Math.round(gross * (1 - pct / 100)) + transportFeeForPeriod(transportEnrollments, student.id, latest.periodMonth, latest.periodYear);
      const creditRecorded = recs.reduce((sum, f) => sum + (Number(f.creditApplied) || 0), 0);
      const storedNet = (Number(latest.netDue) || 0) > 0 ? Number(latest.netDue) + creditRecorded : 0;
      const net = gross > 0 ? computedNet : storedNet;
      return {
        periodMonth: latest.periodMonth,
        periodYear: latest.periodYear,
        net,
        // Round-15 D6: fine cash is not tuition cash — excluding it keeps
        // the wallet reconcile from minting a phantom deposit.
        paid: recs.reduce((sum, f) => sum + Math.max(0, (Number(f.amountPaid) || 0) - (Number(f.lateFinePaid) || 0)), 0),
        creditRecorded,
        depositedRecorded: recs.reduce((sum, f) => sum + (Number(f.advanceDeposited) || 0), 0),
        hasRecords: true,
      };
    });
    // Round-16/17: synthesize every BILLED month for the FIFO walk —
    // from the admission month (or earliest record) through the next
    // billed month and the period being viewed. Round-16 stopped at
    // the current month and built nothing for recordless students, so
    // January 2027 (viewed next month) had no allocation: Ahmed's
    // Rs 500 stayed "available" (1,500 not 1,000) and Bilal's
    // external-proven Rs 500 never allocated (2,250 not 1,750).
    const studentGross = Math.max(0, Number(student.monthlyFee) || 0);
    const billedNet = Math.round(studentGross * (1 - effPct / 100));
    const adm = String(student.admissionDate || '').match(/^(\d{4})-(\d{2})/);
    return synthesizeBilledPeriods(recordStates, {
      billedNet,
      billedNetForPeriod: (pm, py) => billedNet + transportFeeForPeriod(transportEnrollments, student.id, pm, py),
      admissionPeriod: adm ? { periodYear: Number(adm[1]), periodMonth: Number(adm[2]) } : null,
      throughPeriod: throughPeriod || null,
      lifecycleEnded: student.status === 'Graduated' || student.status === 'LeftMadrasa',
    });
  }

  /**
   * Accounts-ledger advance-credit proof for a student: Σ advance-credit
   * transactions (written alongside Round-5 wallet deposits). Round-11
   * matching: category 'Advance Fee Credit' OR any Income entry whose
   * text mentions advance credit; identity matched by studentId,
   * receipt number (against the student's own fee receipts), or
   * textMatchesStudent over description + partyName (admissionNo /
   * full name / name+father / unambiguous first name). The Round-9
   * description-only substring match missed Bilal's proof.
   */
  getLedgerAdvanceCredit(
    student: Student,
    studentsList?: Student[],
    feesList?: StudentFee[]
  ): { total: number; earliestPeriod?: { periodMonth: number; periodYear: number } } {
    let total = 0;
    let earliest: { periodMonth: number; periodYear: number } | undefined;
    try {
      const allStudents = studentsList || this.getStudents();
      const receipts = new Set(
        (feesList || [])
          .filter((f) => Number(f.studentId) === Number(student.id))
          .map((f) => String(f.receiptNo || '').trim().toLowerCase())
          .filter(Boolean)
      );
      for (const t of this.getTransactions()) {
        const text = `${t.description || ''} ${t.partyName || ''}`;
        // Round-14: also count Income entries that name one of the
        // student's own receipts in their text (legacy flows wrote the
        // held advance as a plain fee income naming the receipt).
        const receiptInText = [...receipts].some((r) => r && text.toLowerCase().includes(r));
        const isAdvance =
          t.category === 'Advance Fee Credit' ||
          (t.type === 'Income' && (/advance/i.test(`${t.category || ''} ${text}`) || receiptInText));
        if (!isAdvance) continue;
        const receiptHit = (!!t.receiptNo && receipts.has(String(t.receiptNo).trim().toLowerCase())) || receiptInText;
        const hit =
          Number((t as any).studentId) === Number(student.id) ||
          receiptHit ||
          textMatchesStudent(text, student, allStudents);
        if (!hit) continue;
        total += Math.max(0, Number(t.amount) || 0);
        const d = new Date(t.date);
        if (!Number.isNaN(d.getTime())) {
          const p = { periodMonth: d.getMonth() + 1, periodYear: d.getFullYear() };
          if (!earliest || p.periodYear < earliest.periodYear || (p.periodYear === earliest.periodYear && p.periodMonth < earliest.periodMonth)) {
            earliest = p;
          }
        }
      }
    } catch {}
    return { total, earliestPeriod: earliest };
  }

  /**
   * Audit-log wallet proof (Round-11 last resort): 'Fee Payment' audit
   * entries record "Wallet N" after each payment. Deposits proven by
   * an entry = wallet-after + credit already applied on fee records
   * paid on/before that entry. The max over matching entries is a
   * deposits proof that survives loss of the payment record, the
   * ledger entry, and the stored wallet field.
   */
  getAuditWalletProof(
    student: Student,
    studentsList?: Student[],
    feesList?: StudentFee[]
  ): { proof: number; earliestPeriod?: { periodMonth: number; periodYear: number } } {
    let proof = 0;
    let earliest: { periodMonth: number; periodYear: number } | undefined;
    try {
      const allStudents = studentsList || this.getStudents();
      const mine = (feesList || []).filter((f) => Number(f.studentId) === Number(student.id));
      for (const log of this.getAuditLogs()) {
        if (log.action !== 'Fee Payment') continue;
        if (!textMatchesStudent(log.details || '', student, allStudents)) continue;
        const m = String(log.details || '').match(/Wallet\s*:?\s*(?:Rs\.?|PKR|₨)?\s*([\d,]+)/i);
        if (!m) continue;
        const walletAfter = Number(m[1].replace(/,/g, '')) || 0;
        if (walletAfter <= 0) continue;
        const ts = new Date(log.timestamp).getTime();
        const appliedByThen = mine
          .filter((f) => {
            const pd = f.paymentDate ? new Date(f.paymentDate).getTime() : NaN;
            if (!Number.isNaN(pd) && !Number.isNaN(ts)) return pd <= ts + 86400000;
            // No payment date: fall back to period comparison.
            if (Number.isNaN(ts)) return true;
            const d = new Date(ts);
            return f.periodYear < d.getFullYear() || (f.periodYear === d.getFullYear() && f.periodMonth <= d.getMonth() + 1);
          })
          .reduce((s, f) => s + (Number(f.creditApplied) || 0), 0);
        const candidate = walletAfter + appliedByThen;
        if (candidate > proof) {
          proof = candidate;
          const d = new Date(log.timestamp);
          if (!Number.isNaN(d.getTime())) {
            earliest = { periodMonth: d.getMonth() + 1, periodYear: d.getFullYear() };
          }
        }
      }
    } catch {}
    return { proof, earliestPeriod: earliest };
  }

  /** Effective concession %: explicit scholarship wins, else 25% sibling. */
  getEffectiveConcessionPct(student: Student, studentsList?: Student[]): number {
    const explicitPct = Number(student.feeConcessionPct) || 0;
    if (explicitPct > 0) return Math.min(100, explicitPct);
    const allStudents = studentsList || this.getStudents();
    const famKey = (student.guardianPhone || student.phone || student.whatsapp || student.fatherName || '').trim().toLowerCase();
    if (!famKey) return 0;
    const siblings = allStudents.filter(
      (s) => s.status !== 'Graduated' && (s.guardianPhone || s.phone || s.whatsapp || s.fatherName || '').trim().toLowerCase() === famKey
    );
    const sibIndex = siblings.findIndex((s) => s.id === student.id);
    return siblings.length > 1 && sibIndex > 0 ? 25 : 0;
  }

  /** Advance wallet across every credit source (fee records + stored field + ledger). */
  getStudentWallet(student: Student, feesList?: StudentFee[], throughPeriod?: { periodMonth: number; periodYear: number }) {
    const allFees = feesList || this.getFees();
    const students = this.getStudents();
    const mine = allFees.filter((f) => feeRecordMatchesStudent(f, student, students));
    const ledger = this.getLedgerAdvanceCredit(student, students, allFees);
    const audit = this.getAuditWalletProof(student, students, allFees);
    const byPeriod = new Map<string, StudentFee[]>();
    for (const f of mine) {
      const key = `${f.periodYear}:${f.periodMonth}`;
      byPeriod.set(key, [...(byPeriod.get(key) || []), f]);
    }
    const transportEnrollments = (() => { try { return this.getTransportEnrollments() || []; } catch { return []; } })();
    const periods = this.buildPeriodCreditStates(student, byPeriod, students, transportEnrollments, throughPeriod);
    const walletInfo = computeStudentWallet(mine, {
      storedAdvanceCredit: student.advanceCredit,
      ledgerAdvanceTotal: ledger.total,
      auditWalletProof: audit.proof,
      computedExcessDeposits: computeCashExcessDeposits(periods),
    });
    // Round-16: FIFO allocation over ALL billed months. walletBalance
    // is the remainder after credit lands on the first unpaid billed
    // month(s) — not merely deposits minus recorded stamps, which let
    // a later month's stamp hide January's credit.
    const { adjustments, allocations, walletBalance } = reconcileStudentCredit(periods, {
      externalDeposit: walletInfo.externalDeposit,
      externalPeriod: ledger.earliestPeriod || audit.earliestPeriod,
    });
    return {
      ...walletInfo,
      walletBalance,
      allocations,
      /** FIFO allocation state for one period (zeros when unknown). */
      allocationForPeriod: (month: number, year: number) => {
        const adj = adjustments.find((a) => a.periodMonth === month && a.periodYear === year);
        if (!adj) {
          // Round-17 belt-and-braces: a viewed period beyond the walk
          // (e.g. past the 60-month cap) still draws the remaining
          // wallet — computeFeeDetails caps it at the uncovered
          // balance. Returning 0 here was the "available but never
          // deducted" regression.
          const idx = (y: number, m: number) => y * 12 + (m - 1);
          const lastIdx = adjustments.length > 0 ? Math.max(...adjustments.map((a) => idx(a.periodYear, a.periodMonth))) : -Infinity;
          if (idx(year, month) > lastIdx && walletBalance > 0) {
            return { appliedTotal: walletBalance, additional: walletBalance, walletAfter: 0, remaining: 0 };
          }
          return { appliedTotal: 0, additional: 0, walletAfter: walletBalance, remaining: 0 };
        }
        return {
          appliedTotal: adj.creditAppliedTarget,
          additional: adj.applyDelta,
          walletAfter: adj.walletAfter,
          remaining: adj.remaining,
        };
      },
    };
  }

  /**
   * Round-16: explainable advance-credit history for a student —
   * one entry per period that received FIFO credit, oldest first.
   * Drives the Family ledger "Advance Credit applied — <month>" lines
   * so a consumed credit is never a silent disappearance.
   */
  getStudentCreditAllocations(student: Student, feesList?: StudentFee[]) {
    return this.getStudentWallet(student, feesList).allocations;
  }

  /** Shared concession + partial payment calculator (used identically across Fees, Family, Teacher & Dashboard) */
  getStudentEffectiveFeeDetails(
    student: Student,
    month?: number,
    year?: number,
    studentsList?: Student[],
    feesList?: StudentFee[]
  ): {
    grossFee: number;
    transportFee: number;
    discountedTuition: number;
    concessionPct: number;
    concessionReason: string;
    isSiblingDiscount: boolean;
    advanceCreditAvailable: number;
    creditApplied: number;
    creditRecorded: number;
    creditAvailableNow: number;
    netBeforeCredit: number;
    netDue: number;
    paidAmount: number;
    remainingBalance: number;
    /** Late fine still due for the period (Round-15 D6). */
    lateFine: number;
    daysOverdue: number;
    /** Fine cash already settled on the period's records. */
    fineSettled: number;
    netDueWithFine: number;
    remainingWithFine: number;
  } {
    const allStudents = studentsList || this.getStudents();
    const allFees = feesList || this.getFees();
    const targetMonth = month || new Date().getMonth() + 1;
    const targetYear = year || new Date().getFullYear();

    const famKey = (student.guardianPhone || student.phone || student.whatsapp || student.fatherName || '').trim().toLowerCase();
    const siblings = famKey
      ? allStudents.filter(
          (s) =>
            s.status !== 'Graduated' &&
            (s.guardianPhone || s.phone || s.whatsapp || s.fatherName || '').trim().toLowerCase() === famKey
        )
      : [student];
    const sibIndex = siblings.findIndex((s) => s.id === student.id);
    const isSiblingDiscount = siblings.length > 1 && sibIndex > 0;

    const explicitPct = Number(student.feeConcessionPct) || 0;
    const concessionPct = explicitPct > 0 ? explicitPct : isSiblingDiscount ? 25 : 0;
    const concessionReason =
      explicitPct > 0
        ? student.feeConcessionReason || 'Scholarship / Concession'
        : isSiblingDiscount
        ? 'Sibling Concession (25%)'
        : '';

    const grossFee = Math.max(0, Number(student.monthlyFee) || 0);
    // Transport bills as its own line (no concession on transport).
    // Period-aware: only active enrollments, only from the start month.
    let transportFee = 0;
    try {
      transportFee = transportFeeForPeriod(this.getTransportEnrollments?.() || [], student.id, targetMonth, targetYear);
    } catch {}
    const periodFees = allFees.filter(
      (f) => feeRecordMatchesStudent(f, student, allStudents) && f.periodMonth === targetMonth && f.periodYear === targetYear
    );
    // Wallet across EVERY credit source (fee-record deposits incl.
    // notes-parsed, student advanceCredit field, ledger Advance Fee
    // Credit entries) — Round-9: a records-only derivation lost the
    // Round-5 wallet credit when the original payment record was gone.
    // Round-16: period-scoped FIFO allocation. The credit available
    // to THIS period is what FIFO assigns it (first unpaid billed
    // month first) — a global wallet let any viewed month claim the
    // credit, and a later month's recorded stamp starved January.
    const walletInfo = this.getStudentWallet(student, allFees, { periodMonth: targetMonth, periodYear: targetYear });
    const alloc = walletInfo.allocationForPeriod(targetMonth, targetYear);
    const walletBalance = alloc.additional;
    // Round-15 D6: fine cash already settled is not tuition cash. Adjust
    // period records before the tuition computation so a paid fine can
    // never resurface as an overpayment deposit.
    const fineSettled = periodFees.reduce((s, f) => s + (Number(f.lateFinePaid) || 0), 0);
    const assessedRecorded = periodFees.reduce(
      (s, f) => Math.max(s, Number(f.lateFineAssessed) || 0),
      fineSettled
    );
    const tuitionFees = periodFees.map((f) => ({
      ...f,
      amountPaid: Math.max(0, (Number(f.amountPaid) || 0) - (Number(f.lateFinePaid) || 0)),
    }));
    const comp = computeFeeDetails({ grossFee, concessionPct, transportFee, walletBalance, periodFees: tuitionFees });
    const challanCfg = this.getChallanConfig();
    const fineCap = Number((challanCfg as any).lateFeeCap ?? (challanCfg as any).lateFeeFineCap) || undefined;
    // Round-17: fine total includes a late SETTLEMENT (paid after the
    // due date) — the old accrual zeroed the fine once tuition was
    // settled, so Fatima's voucher omitted the Rs 100 fine that Fees
    // Details showed. computePeriodFineTotal assesses the fine at
    // the settlement date and freezes assessed amounts.
    const fineInfo = computePeriodFineTotal({
      periodMonth: targetMonth,
      periodYear: targetYear,
      dueDayOfMonth: challanCfg.dueDayOfMonth || 10,
      ratePerDay: challanCfg.lateFeeFinePerDay || 0,
      cap: fineCap,
      asOf: getLocalTodayIso(),
      netBeforeFine: comp.netBeforeCredit - comp.creditApplied,
      payments: tuitionFees.map((f) => ({ date: f.paymentDate || null, amount: Number(f.amountPaid) || 0 })),
      fineSettled,
      assessedRecorded,
    });
    const accrued = { daysOverdue: fineInfo.daysOverdue };
    const lateFine = fineInfo.lateFine;
    const compF = computeFeeDetails({ grossFee, concessionPct, transportFee, walletBalance, periodFees: tuitionFees, lateFine });

    return {
      grossFee: comp.grossFee,
      transportFee: comp.transportFee,
      discountedTuition: comp.discountedTuition,
      concessionPct,
      concessionReason,
      isSiblingDiscount: explicitPct === 0 && isSiblingDiscount,
      // Round-16: wallet still unallocated after FIFO reaches this
      // period (drives the portal "adjusts next month" line honestly).
      advanceCreditAvailable: alloc.walletAfter,
      creditApplied: comp.creditApplied,
      creditRecorded: comp.creditRecorded,
      creditAvailableNow: comp.creditAvailableNow,
      netBeforeCredit: comp.netBeforeCredit,
      netDue: comp.netDue,
      // Total cash received for the period (tuition + settled fine).
      paidAmount: comp.paidAmount + fineSettled,
      remainingBalance: comp.remainingBalance,
      lateFine,
      daysOverdue: accrued.daysOverdue,
      fineSettled,
      netDueWithFine: compF.netDue,
      remainingWithFine: compF.remainingBalance,
    };
  }

  /**
   * Read-time student status: FeeDue is derived from the current month's
   * remaining balance, never trusted from the stored field (which goes
   * stale on month rollover / fee edits / cloud pulls). Lifecycle states
   * (Graduated, LeftMadrasa) always win.
   */
  getEffectiveStudentStatus(student: Student, month?: number, year?: number): Student['status'] {
    if (student.status === 'Graduated' || student.status === 'LeftMadrasa') return student.status;
    const eff = this.getStudentEffectiveFeeDetails(student, month, year);
    if (eff.remainingBalance > 0) return 'FeeDue';
    return student.status === 'FeeDue' ? 'Regular' : student.status;
  }

  getDailyAttendanceSummary(dateStr?: string) {
    const targetDate = dateStr || getLocalTodayIso();
    const activeStudents = this.getStudents().filter((s) => s.status !== 'Graduated' && s.status !== 'LeftMadrasa');
    const raw = this.getAttendance(targetDate);
    // Deduplicate strictly by studentId (latest entry wins)
    const byStudent = new Map<number, AttendanceRecord>();
    for (const r of raw) {
      if (r.studentId) byStudent.set(r.studentId, r);
    }
    const records = Array.from(byStudent.values());
    const { marked, present, absent, late, leave, rateMarked } = summarizeAttendance(records);
    const enrolled = activeStudents.length;
    const rateEnrolled = enrolled > 0 ? Math.round((present / enrolled) * 100) : 0;
    return { date: targetDate, records, present, absent, late, leave, marked, enrolled, rateMarked, rateEnrolled };
  }

  addFee(fee: Omit<StudentFee, 'id'>): StudentFee {
    const list = this.getStorage<StudentFee[]>('fees', INITIAL_FEES);
    const newId = list.length > 0 ? Math.max(...list.map((f) => f.id)) + 1 : 1;
    const students = this.getStudents();
    const student = students.find((s) => s.id === fee.studentId);
    const priorSummary = student
      ? this.getStudentEffectiveFeeDetails(student, fee.periodMonth, fee.periodYear, students, list)
      : null;

    const grossBeforeCredit = priorSummary ? priorSummary.netBeforeCredit : Math.round((fee.monthlyFee || 0) * (1 - (fee.concessionPct || 0) / 100));
    const previouslyPaid = priorSummary ? priorSummary.paidAmount : 0;
    const paidNow = Math.max(0, Number(fee.amountPaid) || 0);
    // Numeric credit engine: wallet credit is consumed exactly once and
    // recorded on this fee record (creditApplied), so recomputation can
    // never resurrect a paid balance (the Round-5/6 Bilal bug).
    const comp = priorSummary
      ? computeFeeDetails({
          grossFee: priorSummary.grossFee,
          concessionPct: priorSummary.concessionPct,
          transportFee: priorSummary.transportFee,
          walletBalance: priorSummary.creditAvailableNow,
          // Round-15 D6: settle against tuition + accrued late fine, with
          // previously settled fine cash excluded from tuition-paid.
          lateFine: priorSummary.lateFine,
          periodFees: list
            .filter(
              (f) => f.studentId === fee.studentId && f.periodMonth === fee.periodMonth && f.periodYear === fee.periodYear
            )
            .map((f) => ({
              ...f,
              amountPaid: Math.max(0, (Number(f.amountPaid) || 0) - (Number(f.lateFinePaid) || 0)),
            })),
        })
      : computeFeeDetails({ grossFee: grossBeforeCredit, concessionPct: 0, transportFee: 0, walletBalance: 0, periodFees: [] });
    const applied = applyPayment(comp, paidNow);
    // Settlement order: tuition → transport → late fine. Credit and
    // cash settle in the same order; earlier settlements replay first.
    const periodRecords = list.filter(
      (f) => f.studentId === fee.studentId && f.periodMonth === fee.periodMonth && f.periodYear === fee.periodYear
    );
    const alloc = allocateComponents({
      discountedTuition: comp.discountedTuition,
      transportFee: comp.transportFee,
      lateFine: priorSummary ? priorSummary.lateFine + priorSummary.fineSettled : comp.lateFine,
      settledBefore: settledBeforeFromRecords(periodRecords, comp.discountedTuition, comp.transportFee),
      appliedNow: applied.tuitionAppliedNow + applied.creditUsed,
    });
    const fineSettledNow = alloc.fineNow;
    const creditUsed = applied.creditUsed;
    const remainingBalance = applied.remainingBalance;
    const nextWalletBalance = (priorSummary ? priorSummary.advanceCreditAvailable : 0) + applied.advanceDepositedNow; // Round-16: walletAfter + new deposit
    const netDue = applied.netDue;
    const tuitionAppliedNow = applied.tuitionAppliedNow;
    const advanceDepositedNow = applied.advanceDepositedNow;

    const newFee: StudentFee = {
      ...fee,
      // Group C: store the clamped/rounded amount actually applied — the
      // raw input (e.g. negative) used to be persisted while math clamped.
      amountPaid: Math.round(paidNow * 100) / 100,
      id: newId,
      concessionPct: priorSummary ? priorSummary.concessionPct : fee.concessionPct,
      concessionReason: priorSummary?.concessionReason || fee.concessionReason,
      netDue,
      previouslyPaid,
      remainingBalance,
      creditApplied: creditUsed,
      advanceDeposited: advanceDepositedNow,
      lateFine: priorSummary ? priorSummary.lateFine : 0,
      lateFinePaid: fineSettledNow,
      lateFineAssessed: priorSummary ? priorSummary.fineSettled + priorSummary.lateFine : 0,
      transportFee: comp.transportFee,
      transportPaid: alloc.transportNow,
      tuitionPaid: alloc.tuitionNow,
      paymentDate: fee.paymentDate || getLocalTodayIso(),
      handoverStatus: fee.handoverStatus || 'deposited_to_admin',
      notes: [
        fee.notes,
        creditUsed > 0 ? `Advance Adjusted: -Rs. ${creditUsed}` : '',
        advanceDepositedNow > 0 ? `Advance Credit Added: +Rs. ${advanceDepositedNow}` : '',
      ].filter(Boolean).join(' · '),
    };
    this.setStorage('fees', [newFee, ...list]);

    if (student && student.status !== 'Graduated') {
      const nextStatus = remainingBalance > 0 ? 'FeeDue' : 'Regular';
      if (student.status !== nextStatus || Number(student.advanceCredit || 0) !== nextWalletBalance) {
        this.updateStudent(student.id, { status: nextStatus, advanceCredit: nextWalletBalance });
      }
    }

    // Ledger split follows the settlement order (tuition → transport →
    // fine). Wallet credit settles first (already in the wallet
    // ledger); only the cash-settled share posts as new income.
    const creditAlloc = allocateComponents({
      discountedTuition: comp.discountedTuition,
      transportFee: comp.transportFee,
      lateFine: priorSummary ? priorSummary.lateFine + priorSummary.fineSettled : comp.lateFine,
      settledBefore: settledBeforeFromRecords(periodRecords, comp.discountedTuition, comp.transportFee),
      appliedNow: applied.creditUsed,
    });
    const cashAlloc = allocateComponents({
      discountedTuition: comp.discountedTuition,
      transportFee: comp.transportFee,
      lateFine: priorSummary ? priorSummary.lateFine + priorSummary.fineSettled : comp.lateFine,
      settledBefore: creditAlloc.settledAfter,
      appliedNow: applied.tuitionAppliedNow,
    });
    const transportAppliedNow = cashAlloc.transportNow;
    const pureTuitionNow = cashAlloc.tuitionNow;
    if (cashAlloc.fineNow > 0) {
      this.addTransaction({
        type: 'Income',
        category: 'Late Fee Fine',
        amount: cashAlloc.fineNow,
        date: newFee.paymentDate || getLocalTodayIso(),
        description: `Late Fine: ${fee.studentName || fee.admissionNo}`,
        partyName: fee.studentName || fee.admissionNo,
        receiptNo: fee.receiptNo,
      });
    }
    if (pureTuitionNow > 0) {
      this.addTransaction({
        type: 'Income',
        category: 'Tuition Fee',
        amount: pureTuitionNow,
        date: newFee.paymentDate || getLocalTodayIso(),
        description: `Student Fee: ${fee.studentName || fee.admissionNo}`,
        partyName: fee.studentName || fee.admissionNo,
        receiptNo: fee.receiptNo,
      });
    }
    if (transportAppliedNow > 0) {
      this.addTransaction({
        type: 'Income',
        category: 'Transport Fee',
        amount: transportAppliedNow,
        date: newFee.paymentDate || getLocalTodayIso(),
        description: `Transport Fee: ${fee.studentName || fee.admissionNo}`,
        partyName: fee.studentName || fee.admissionNo,
        receiptNo: fee.receiptNo,
      });
    }
    if (advanceDepositedNow > 0) {
      this.addTransaction({
        type: 'Income',
        category: 'Advance Fee Credit',
        amount: advanceDepositedNow,
        date: newFee.paymentDate || getLocalTodayIso(),
        description: `Advance Credit Held: ${fee.studentName || fee.admissionNo}`,
        partyName: fee.studentName || fee.admissionNo,
        receiptNo: fee.receiptNo,
      });
    }
    this.addAuditLog('Fee Payment', `${fee.studentName || fee.admissionNo}: Paid ${paidNow}, Credit Used ${creditUsed}, Wallet ${nextWalletBalance}, Remaining ${remainingBalance}`);

    return newFee;
  }

  collectFeeByTeacher(fee: Omit<StudentFee, 'id' | 'handoverStatus'>, teacherId: number, teacherName: string): StudentFee {
    const list = this.getStorage<StudentFee[]>('fees', INITIAL_FEES);
    const newId = list.length > 0 ? Math.max(...list.map((f) => f.id)) + 1 : 1;
    const students = this.getStudents();
    const student = students.find((s) => s.id === fee.studentId);
    const priorSummary = student
      ? this.getStudentEffectiveFeeDetails(student, fee.periodMonth, fee.periodYear, students, list)
      : null;

    const previouslyPaid = priorSummary ? priorSummary.paidAmount : 0;
    const paidNow = Math.max(0, Number(fee.amountPaid) || 0);
    // Same numeric engine as addFee (netBeforeCredit basis). The old code
    // mixed credit-discounted netDue with full prevCredit, double-counting.
    const comp = priorSummary
      ? computeFeeDetails({
          grossFee: priorSummary.grossFee,
          concessionPct: priorSummary.concessionPct,
          transportFee: priorSummary.transportFee,
          walletBalance: priorSummary.creditAvailableNow,
          lateFine: priorSummary.lateFine,
          periodFees: list
            .filter(
              (f) => f.studentId === fee.studentId && f.periodMonth === fee.periodMonth && f.periodYear === fee.periodYear
            )
            .map((f) => ({
              ...f,
              amountPaid: Math.max(0, (Number(f.amountPaid) || 0) - (Number(f.lateFinePaid) || 0)),
            })),
        })
      : computeFeeDetails({
          grossFee: Math.round((fee.monthlyFee || 0) * (1 - (fee.concessionPct || 0) / 100)),
          concessionPct: 0,
          transportFee: 0,
          walletBalance: 0,
          periodFees: [],
        });
    const applied = applyPayment(comp, paidNow);
    const teacherPeriodRecords = list.filter(
      (f) => f.studentId === fee.studentId && f.periodMonth === fee.periodMonth && f.periodYear === fee.periodYear
    );
    const alloc = allocateComponents({
      discountedTuition: comp.discountedTuition,
      transportFee: comp.transportFee,
      lateFine: priorSummary ? priorSummary.lateFine + priorSummary.fineSettled : comp.lateFine,
      settledBefore: settledBeforeFromRecords(teacherPeriodRecords, comp.discountedTuition, comp.transportFee),
      appliedNow: applied.tuitionAppliedNow + applied.creditUsed,
    });
    const fineSettledNow = alloc.fineNow;
    const netDue = applied.netDue;
    const remainingBalance = applied.remainingBalance;
    const excessOverpayment = applied.advanceDepositedNow;

    const newFee: StudentFee = {
      ...fee,
      // Group C: persist the clamped amount, not the raw input.
      amountPaid: Math.round(paidNow * 100) / 100,
      id: newId,
      concessionPct: priorSummary ? priorSummary.concessionPct : fee.concessionPct,
      concessionReason: priorSummary?.concessionReason || fee.concessionReason,
      netDue,
      previouslyPaid,
      remainingBalance,
      creditApplied: applied.creditUsed,
      advanceDeposited: applied.advanceDepositedNow,
      lateFine: priorSummary ? priorSummary.lateFine : 0,
      lateFinePaid: fineSettledNow,
      lateFineAssessed: priorSummary ? priorSummary.fineSettled + priorSummary.lateFine : 0,
      transportFee: comp.transportFee,
      transportPaid: alloc.transportNow,
      tuitionPaid: alloc.tuitionNow,
      collectedByTeacherId: teacherId,
      collectedByTeacherName: teacherName,
      notes: [
        fee.notes,
        applied.creditUsed > 0 ? `Advance Adjusted: -Rs. ${applied.creditUsed}` : '',
        excessOverpayment > 0 ? `Advance Credit Saved: Rs. ${excessOverpayment}` : '',
      ].filter(Boolean).join(' · '),
      handoverStatus: 'pending_with_teacher',
      paymentDate: fee.paymentDate || getLocalTodayIso(),
    };
    this.setStorage('fees', [newFee, ...list]);
    if (student && student.status !== 'Graduated') {
      this.updateStudent(student.id, {
        status: remainingBalance > 0 ? 'FeeDue' : 'Regular',
        advanceCredit: (priorSummary ? priorSummary.advanceCreditAvailable : 0) + applied.advanceDepositedNow,
      });
    }
    return newFee;
  }

  getPendingTeacherFees(teacherId?: number): StudentFee[] {
    const list = this.getFees();
    return list.filter((f) => f.handoverStatus === 'pending_with_teacher' && (!teacherId || f.collectedByTeacherId === teacherId));
  }

  depositTeacherFees(feeIds: number[] | number, adminName = 'Admin'): { count: number; totalAmount: number } {
    const ids = Array.isArray(feeIds) ? feeIds : [feeIds];
    const list = this.getStorage<StudentFee[]>('fees', INITIAL_FEES);
    let totalAmount = 0;
    let count = 0;
    const teacherNames = new Set<string>();
    const today = getLocalTodayIso();

    const updated = list.map((f) => {
      if (ids.includes(f.id) && f.handoverStatus === 'pending_with_teacher') {
        totalAmount += f.amountPaid;
        count++;
        if (f.collectedByTeacherName) teacherNames.add(f.collectedByTeacherName);
        return {
          ...f,
          handoverStatus: 'deposited_to_admin' as const,
          handoverDate: today,
        };
      }
      return f;
    });

    this.setStorage('fees', updated);

    if (totalAmount > 0) {
      const teachersStr = Array.from(teacherNames).join(', ') || 'Class Teacher';
      this.addTransaction({
        type: 'Income',
        category: 'Tuition Fee (Teacher Handover)',
        amount: totalAmount,
        date: today,
        description: `Fee Handover (${count} slips) received from ${teachersStr} - Confirmed by ${adminName}`,
        partyName: teachersStr,
        receiptNo: `HNDVR-${Date.now().toString().slice(-6)}`,
      });
    }

    return { count, totalAmount };
  }

  // Syllabus Topics
  getSyllabusTopics(classId?: number, teacherId?: number): SyllabusTopic[] {
    let list = this.getStorage<SyllabusTopic[]>('syllabus_topics', INITIAL_SYLLABUS_TOPICS);
    if (classId) list = list.filter((t) => t.classId === classId);
    if (teacherId) list = list.filter((t) => t.teacherId === teacherId);
    return list;
  }

  saveSyllabusTopic(topic: SyllabusTopic): SyllabusTopic {
    const list = this.getSyllabusTopics();
    const idx = list.findIndex((t) => t.id === topic.id);
    if (idx >= 0) {
      list[idx] = topic;
    } else {
      list.unshift(topic);
    }
    this.setStorage('syllabus_topics', list);
    return topic;
  }

  deleteSyllabusTopic(id: string): void {
    const list = this.getSyllabusTopics().filter((t) => t.id !== id);
    this.setStorage('syllabus_topics', list);
  }

  // Teacher & Student Analytics
  getTeacherAnalytics(teacherId: number) {
    const teacher = this.getTeachers().find((t) => t.id === teacherId);
    const classes = this.getTeacherClasses(teacherId);
    const students = this.getTeacherStudents(teacherId);
    const syllabus = this.getSyllabusTopics(undefined, teacherId);
    const fees = this.getFees().filter((f) => f.collectedByTeacherId === teacherId);

    // Sweep B: engine syllabus % — completed lectures clamped per
    // topic, overall clamped to 0..100 (never above 100).
    const syllabusProgressPct = syllabusPct(syllabus);

    const pendingFees = fees.filter((f) => f.handoverStatus === 'pending_with_teacher');
    const depositedFees = fees.filter((f) => f.handoverStatus === 'deposited_to_admin');
    const pendingAmount = pendingFees.reduce((sum, f) => sum + f.amountPaid, 0);
    const depositedAmount = depositedFees.reduce((sum, f) => sum + f.amountPaid, 0);

    // Attendance summary for this teacher's students — Sweep B:
    // rateMarked (present / marked) from the shared engine, so
    // unmarked students never drag the rate down.
    const today = getLocalTodayIso();
    const todayAttendance = this.getAttendance(today).filter((a) => students.some((s) => s.id === a.studentId));
    const attendancePct = summarizeAttendance(todayAttendance).rateMarked;

    return {
      teacher,
      classes,
      students,
      studentCount: students.length,
      classCount: classes.length,
      syllabus,
      syllabusProgressPct,
      completedTopics: syllabus.filter((s) => s.status === 'Completed').length,
      totalTopics: syllabus.length,
      pendingFeesCount: pendingFees.length,
      pendingAmount,
      depositedAmount,
      totalCollectedAmount: pendingAmount + depositedAmount,
      attendancePct,
    };
  }

  getAllTeachersAnalytics() {
    const teachers = this.getTeachers();
    return teachers.map((t) => this.getTeacherAnalytics(t.id));
  }

  // Transactions (General Ledger)
  getTransactions(): Transaction[] {
    return this.getStorage<Transaction[]>('transactions', INITIAL_TRANSACTIONS);
  }

  addTransaction(tx: Omit<Transaction, 'id'>): Transaction {
    const list = this.getTransactions();
    const newId = list.length > 0 ? Math.max(...list.map((t) => t.id)) + 1 : 1;
    const newTx: Transaction = { ...tx, id: newId };
    this.setStorage('transactions', [newTx, ...list]);
    return newTx;
  }

  // Salaries
  getSalaries(month?: number, year?: number): Salary[] {
    let list = this.getStorage<Salary[]>('salaries', INITIAL_SALARIES);
    if (month) list = list.filter((s) => s.periodMonth === month);
    if (year) list = list.filter((s) => s.periodYear === year);
    return list;
  }

  addSalary(sal: Omit<Salary, 'id'>): Salary {
    // Sweep B: validate components, block double disbursement for
    // the same teacher + month + year, and always store/ledger the
    // recomputed net (basic + allowances − deductions − advance).
    const validation = validateSalaryInput(sal);
    if (!validation.ok) throw new Error(validation.errors[0]);
    const list = this.getStorage<Salary[]>('salaries', INITIAL_SALARIES);
    const duplicate = findDuplicateSalary(list, sal.teacherId, sal.periodMonth, sal.periodYear);
    if (duplicate) {
      throw new Error(
        `Salary already disbursed for ${sal.teacherName || 'this teacher'} for ${sal.periodMonth}/${sal.periodYear} (Slip ${duplicate.slipNo}).`
      );
    }
    const netAmount = validation.amounts.net;
    const newId = list.length > 0 ? Math.max(...list.map((s) => s.id)) + 1 : 1;
    const newSal: Salary = { ...sal, advanceDeduction: sal.advanceDeduction ?? 0, netAmount, id: newId };
    this.setStorage('salaries', [newSal, ...list]);

    // Automatically record an Expense transaction in General Ledger!
    this.addTransaction({
      type: 'Expense',
      category: 'Salary',
      amount: netAmount,
      date: sal.paymentDate || getLocalTodayIso(),
      description: `Staff Salary: ${sal.teacherName} (${sal.slipNo})`,
      partyName: sal.teacherName,
      receiptNo: sal.slipNo,
    });

    return newSal;
  }

  // Exams & Results
  getExams(): Exam[] {
    return this.getStorage<Exam[]>('exams', INITIAL_EXAMS);
  }

  addExam(exam: Omit<Exam, 'id'>): Exam {
    // Sweep B: every component max finite and > 0, total > 0, and
    // subject names unique (trimmed, case-insensitive). The stored
    // totalMax is recomputed from the components.
    const validation = validateExamInput(exam);
    if (!validation.ok) throw new Error(validation.errors[0]);
    const list = this.getExams();
    const newId = list.length > 0 ? Math.max(...list.map((e) => e.id)) + 1 : 1;
    const newExam: Exam = {
      ...exam,
      id: newId,
      subjects: exam.examMode === 'oral_written' ? exam.subjects : validation.subjects,
      totalMax: validation.totalMax,
    };
    this.setStorage('exams', [newExam, ...list]);
    return newExam;
  }

  getResults(examId?: number): Result[] {
    let list = this.getStorage<Result[]>('results', INITIAL_RESULTS);
    if (examId) {
      list = list.filter((r) => r.examId === examId);
    }
    return list;
  }

  saveResult(result: Omit<Result, 'id'>): Result {
    const list = this.getStorage<Result[]>('results', INITIAL_RESULTS);
    const exam = this.getExams().find((e) => e.id === result.examId);
    // Sweep B: total/percentage/grade are recomputed from the
    // components clamped to the exam's maxes — caller-supplied
    // totals and grades are never trusted.
    const recomputed = recomputeResult(result, exam);
    const enrichedResult: Omit<Result, 'id'> = {
      ...result,
      oralMarks: recomputed.oralMarks,
      writtenMarks: recomputed.writtenMarks,
      subjectMarks: recomputed.subjectMarks,
      totalMarks: recomputed.totalMarks,
      percentage: recomputed.percentage,
      grade: recomputed.grade,
    };

    const existingIndex = list.findIndex(
      (r) => r.examId === result.examId && r.studentId === result.studentId
    );
    let updatedList: Result[];
    let savedItem: Result;
    if (existingIndex >= 0) {
      list[existingIndex] = { ...list[existingIndex], ...enrichedResult };
      updatedList = list;
      savedItem = list[existingIndex];
    } else {
      const newId = list.length > 0 ? Math.max(...list.map((r) => r.id)) + 1 : 1;
      savedItem = { ...enrichedResult, id: newId };
      updatedList = [...list, savedItem];
    }

    // Sweep B: positions are always the computed competition rank
    // (1, 2, 2, 4) — a stale stored position is overwritten.
    const ranked = rankResults(updatedList.filter((r) => r.examId === result.examId));
    const rankMap = new Map<number, number>(ranked.map((r) => [r.studentId, r.computedPosition]));
    updatedList = updatedList.map((r) =>
      r.examId === result.examId ? { ...r, position: rankMap.get(r.studentId) } : r
    );
    const finalSaved = updatedList.find((r) => r.examId === result.examId && r.studentId === result.studentId) || savedItem;

    this.setStorage('results', updatedList);
    this.addAuditLog('Exam Marks', `Saved marks for ${result.studentName || result.admissionNo} (Total ${recomputed.totalMarks})`);
    return finalSaved;
  }

  // Institute Mode
  getInstituteMode(): InstituteMode {
    return this.getSettings().instituteMode || 'hybrid';
  }

  setInstituteMode(mode: InstituteMode): void {
    this.updateSettings({ instituteMode: mode });
  }

  // Timetable Periods with Clash Detection
  getTimetablePeriods(classId?: number, teacherId?: number): TimetablePeriod[] {
    let list = this.getStorage<TimetablePeriod[]>('timetable', INITIAL_TIMETABLE_PERIODS);
    if (classId) list = list.filter(p => p.classId === classId);
    if (teacherId) list = list.filter(p => p.teacherId === teacherId);
    return list;
  }

  checkTimetableClash(period: Omit<TimetablePeriod, 'id'>, excludeId?: string): { hasClash: boolean; reason?: string } {
    // Sweep B: one clash engine — strict time validation plus
    // teacher, class AND room clashes on overlapping slots.
    const all = this.getStorage<TimetablePeriod[]>('timetable', INITIAL_TIMETABLE_PERIODS);
    const clash = findClash(period, all, excludeId);
    return { hasClash: clash.hasClash, reason: clash.reason };
  }

  saveTimetablePeriod(period: TimetablePeriod): void {
    // Sweep B: impossible times (24:00, 8:60, end <= start) can
    // never be stored, whichever caller saves the period.
    const timeCheck = validatePeriodTimes(period.startTime, period.endTime);
    if (!timeCheck.ok) throw new Error(timeCheck.error);
    const list = this.getTimetablePeriods();
    const idx = list.findIndex(p => p.id === period.id);
    if (idx >= 0) {
      list[idx] = period;
    } else {
      list.push(period);
    }
    this.setStorage('timetable', list);
  }

  deleteTimetablePeriod(id: string): void {
    const list = this.getTimetablePeriods().filter(p => p.id !== id);
    this.setStorage('timetable', list);
  }

  // Campus Store & POS
  getStoreProducts(): StoreProduct[] {
    return this.getStorage<StoreProduct[]>('store_products', INITIAL_STORE_PRODUCTS);
  }

  saveStoreProduct(prod: StoreProduct): void {
    const list = this.getStoreProducts();
    const idx = list.findIndex(p => p.id === prod.id);
    if (idx >= 0) {
      list[idx] = prod;
    } else {
      list.unshift(prod);
    }
    this.setStorage('store_products', list);
  }

  deleteStoreProduct(id: string): void {
    const list = this.getStoreProducts().filter(p => p.id !== id);
    this.setStorage('store_products', list);
  }

  getStoreSales(): StoreSale[] {
    return this.getStorage<StoreSale[]>('store_sales', []);
  }

  addStoreSale(sale: Omit<StoreSale, 'id'>): StoreSale {
    const list = this.getStoreSales();
    // Group C: recompute money from the items so a stored sale can never
    // read "discount 1000, subtotal 500, total 0" — discount is clamped
    // into [0, subtotal] and the total is derived, not trusted.
    const subtotal = Math.round(sale.items.reduce((s, i) => s + (Number(i.total) || 0), 0) * 100) / 100;
    const rawDiscount = Number(sale.discount) || 0;
    const discount = Math.round(Math.min(Math.max(rawDiscount, 0), subtotal) * 100) / 100;
    const totalAmount = Math.round((subtotal - discount) * 100) / 100;
    const newSale: StoreSale = {
      ...sale,
      subtotal,
      discount,
      totalAmount,
      id: `sale_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    };
    this.setStorage('store_sales', [newSale, ...list]);

    // Deduct stock
    const products = this.getStoreProducts();
    sale.items.forEach(item => {
      const p = products.find(prod => prod.id === item.productId);
      if (p) {
        p.stockQty = Math.max(0, p.stockQty - item.qty);
        if (item.variant && p.variants) {
          // Group C: sale items carry a "Size Color" label; matching on
          // size alone never fired when a color was present, so variant
          // stock was never decremented. Match the composite label (or
          // barcode, or legacy size-only labels).
          const label = String(item.variant).trim();
          const v = p.variants.find(varItem => {
            const composite = [varItem.size, varItem.color].map(s => String(s || '').trim()).filter(Boolean).join(' ');
            return composite === label || varItem.barcode === label || (!varItem.color && varItem.size === label);
          });
          if (v && v.stock !== undefined) {
            v.stock = Math.max(0, v.stock - item.qty);
          }
        }
      }
    });
    this.setStorage('store_products', products);

    // Group C: a StudentAccount (udhar/credit) sale is a receivable, not
    // received income — booking it as Income overstated cash. Only money
    // actually received (Cash/Bank/EasyPaisa, total > 0) hits the ledger.
    if (newSale.paymentMethod !== 'StudentAccount' && totalAmount > 0) {
      this.addTransaction({
        type: 'Income',
        category: 'Campus Store Sale',
        amount: totalAmount,
        date: newSale.timestamp.split('T')[0],
        description: `Store Receipt #${newSale.receiptNo} (${newSale.items.length} items)`,
        partyName: newSale.studentName || 'Walk-in Customer',
        receiptNo: newSale.receiptNo,
      });
    }

    return newSale;
  }

  // Campus Notices
  getNotices(): CampusNotice[] {
    return this.getStorage<CampusNotice[]>('campus_notices', INITIAL_CAMPUS_NOTICES);
  }

  saveNotice(notice: CampusNotice): void {
    const list = this.getNotices();
    const idx = list.findIndex(n => n.id === notice.id);
    if (idx >= 0) {
      list[idx] = notice;
    } else {
      list.unshift(notice);
    }
    this.setStorage('campus_notices', list);
  }

  deleteNotice(id: string): void {
    const list = this.getNotices().filter(n => n.id !== id);
    this.setStorage('campus_notices', list);
  }

  // Bank Challan Config
  getChallanConfig(): ChallanConfig {
    return this.getStorage<ChallanConfig>('challan_config', INITIAL_CHALLAN_CONFIG);
  }

  updateChallanConfig(cfg: Partial<ChallanConfig>): ChallanConfig {
    const curr = this.getChallanConfig();
    const updated = { ...curr, ...cfg };
    this.setStorage('challan_config', updated);
    return updated;
  }

  saveChallanConfig(cfg: Partial<ChallanConfig>): ChallanConfig {
    return this.updateChallanConfig(cfg);
  }

  // --- Student Diary / Homework Management ---
  getHomeworkDiary(classId?: number, date?: string): HomeworkDiaryEntry[] {
    let list = this.getStorage<HomeworkDiaryEntry[]>('homework_diary', INITIAL_HOMEWORK_DIARY);
    if (classId) list = list.filter(h => h.classId === classId);
    if (date) list = list.filter(h => h.date === date);
    return list;
  }

  saveHomeworkDiary(entry: HomeworkDiaryEntry): void {
    const list = this.getHomeworkDiary();
    const idx = list.findIndex(h => h.id === entry.id);
    if (idx >= 0) {
      list[idx] = entry;
    } else {
      list.unshift(entry);
    }
    this.setStorage('homework_diary', list);
  }

  deleteHomeworkDiary(id: string): void {
    const list = this.getHomeworkDiary().filter(h => h.id !== id);
    this.setStorage('homework_diary', list);
  }

  // --- Exam Date Sheet Generator ---
  getDatesheetItems(examId?: number, classId?: number): ExamDatesheetItem[] {
    let list = this.getStorage<ExamDatesheetItem[]>('datesheet_items', INITIAL_DATESHEET_ITEMS);
    if (examId) list = list.filter(d => d.examId === examId);
    if (classId) list = list.filter(d => d.classId === classId);
    return list;
  }

  saveDatesheetItem(item: ExamDatesheetItem): void {
    const list = this.getDatesheetItems();
    const idx = list.findIndex(d => d.id === item.id);
    if (idx >= 0) {
      list[idx] = item;
    } else {
      list.push(item);
    }
    this.setStorage('datesheet_items', list);
  }

  deleteDatesheetItem(id: string): void {
    const list = this.getDatesheetItems().filter(d => d.id !== id);
    this.setStorage('datesheet_items', list);
  }

  // --- Student Certificate Management (SLC, Character, Merit) ---
  getCertificates(studentId?: number): StudentCertificate[] {
    let list = this.getStorage<StudentCertificate[]>('certificates', INITIAL_CERTIFICATES);
    if (studentId) list = list.filter(c => c.studentId === studentId);
    return list;
  }

  saveCertificate(cert: StudentCertificate): void {
    const list = this.getCertificates();
    const idx = list.findIndex(c => c.id === cert.id);
    if (idx >= 0) {
      list[idx] = cert;
    } else {
      list.unshift(cert);
    }
    this.setStorage('certificates', list);
  }

  deleteCertificate(id: string): void {
    const list = this.getCertificates().filter(c => c.id !== id);
    this.setStorage('certificates', list);
  }

  // --- SMS Alerts & WhatsApp Notifications ---
  getSmsAlerts(): SmsAlertRecord[] {
    return this.getStorage<SmsAlertRecord[]>('sms_alerts', INITIAL_SMS_ALERTS);
  }

  sendSmsAlert(record: Omit<SmsAlertRecord, 'id' | 'sentAt' | 'status'>): SmsAlertRecord {
    const list = this.getSmsAlerts();
    const now = new Date();
    const sentAt = `${toLocalIsoDate(now)} ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    const newRecord: SmsAlertRecord = {
      ...record,
      id: `sms_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sentAt,
      // Group C: no SMS gateway is integrated, so nothing is "Delivered"
      // and no per-message cost is incurred. Records are an outbox queue;
      // actual sending happens via the WhatsApp deep link in the UI.
      status: 'Queued',
      costPkr: 0,
    };
    this.setStorage('sms_alerts', [newRecord, ...list]);
    return newRecord;
  }

  // --- Family Account Management (Grouping Siblings) ---
  getFamilyGroups(): FamilyGroup[] {
    const students = this.getStudents().filter((s) => s.status !== 'Graduated');
    const map = new Map<string, Student[]>();
    students.forEach(s => {
      const key = (s.guardianPhone || s.phone || s.whatsapp || s.fatherName).trim();
      if (!map.has(key)) {
        map.set(key, []);
      }
      map.get(key)!.push(s);
    });

    const groups: FamilyGroup[] = [];
    let idx = 1;
    map.forEach((familyStudents) => {
      const guardianName = familyStudents[0].fatherName || 'Family Head';
      const guardianPhone = familyStudents[0].guardianPhone || familyStudents[0].whatsapp || familyStudents[0].phone || '—';
      const guardianCnic = familyStudents[0].cnicFormB || undefined;
      const totalMonthlyFee = familyStudents.reduce((sum, s) => sum + (Number(s.monthlyFee) || 0), 0);
      // Single fee contract: family net comes from the same engine as
      // Collect/Directory (tuition after concession + transport).
      const netPayableFee = familyStudents.reduce(
        (sum, s) => sum + this.getStudentEffectiveFeeDetails(s, undefined, undefined, students).netBeforeCredit,
        0
      );
      const tuitionNet = familyStudents.reduce(
        (sum, s) => sum + this.getStudentEffectiveFeeDetails(s, undefined, undefined, students).discountedTuition,
        0
      );
      const totalConcessionPct = totalMonthlyFee > 0 ? Math.round(((totalMonthlyFee - tuitionNet) / totalMonthlyFee) * 100) : 0;

      groups.push({
        familyId: `FAM-${String(idx++).padStart(3, '0')}`,
        guardianName,
        guardianPhone,
        guardianCnic,
        students: familyStudents,
        totalMonthlyFee,
        totalConcessionPct,
        netPayableFee,
      });
    });

    return groups;
  }

  // --- Transport Routes & Van Fleet Management Hub ---
  getTransportRoutes(): TransportRoute[] {
    const defaultRoutes: TransportRoute[] = [
      {
        id: 'TR-01',
        routeName: 'Route 1: Airport Road & Cantt',
        routeNameUrdu: 'روٹ 1: ایئرپورٹ روڈ و کینٹ',
        vehicleNo: 'LES-4921 (Toyota Coaster)',
        driverName: 'Ghulam Rasool',
        driverPhone: '0301-8765432',
        monthlyFee: 2500,
        capacity: 32,
        stops: ['Cantt Gate', 'Askari Checkpost', 'Airport Chowk', 'Gulberg Stop'],
        isActive: true,
      },
      {
        id: 'TR-02',
        routeName: 'Route 2: Western Bypass & Samungli',
        routeNameUrdu: 'روٹ 2: بائی پاس و سمنگلی روڈ',
        vehicleNo: 'KBL-8812 (Hiace Van)',
        driverName: 'Muhammad Ismail',
        driverPhone: '0333-7654321',
        monthlyFee: 2000,
        capacity: 16,
        stops: ['Samungli Housing', 'Railway Colony', 'Chiltan Market', 'Campus Gate'],
        isActive: true,
      },
      {
        id: 'TR-03',
        routeName: 'Route 3: Sariab & Brewery Road',
        routeNameUrdu: 'روٹ 3: سریاب و بروری روڈ',
        vehicleNo: 'QTA-1109 (Hiace Van)',
        driverName: 'Abdul Qadir',
        driverPhone: '0315-9988776',
        monthlyFee: 2200,
        capacity: 18,
        stops: ['Custom Chowk', 'Degree College Stop', 'Brewery Road', 'Jinnah Town'],
        isActive: true,
      },
    ];
    return this.getStorage<TransportRoute[]>('transport_routes', defaultRoutes);
  }

  saveTransportRoute(route: TransportRoute): TransportRoute {
    const routes = this.getTransportRoutes();
    const idx = routes.findIndex(r => r.id === route.id);
    if (idx >= 0) {
      routes[idx] = route;
    } else {
      routes.push(route);
    }
    this.setStorage('transport_routes', routes);
    return route;
  }

  deleteTransportRoute(id: string): void {
    const routes = this.getTransportRoutes().filter(r => r.id !== id);
    this.setStorage('transport_routes', routes);
    // Group C: cascade — orphan enrollments kept billing transport fees
    // for a route that no longer exists.
    const enrollments = this.getTransportEnrollments().filter(e => e.routeId !== id);
    this.setStorage('transport_enrollments', enrollments);
  }

  getTransportEnrollments(): TransportEnrollment[] {
    const defaultEnrollments: TransportEnrollment[] = [
      {
        id: 'TE-001',
        studentId: 1,
        routeId: 'TR-01',
        stopName: 'Cantt Gate',
        monthlyFee: 2500,
        startDate: '2026-03-01',
        isActive: true,
      },
      {
        id: 'TE-002',
        studentId: 2,
        routeId: 'TR-02',
        stopName: 'Samungli Housing',
        monthlyFee: 2000,
        startDate: '2026-03-01',
        isActive: true,
      },
    ];
    return this.getStorage<TransportEnrollment[]>('transport_enrollments', defaultEnrollments);
  }

  saveTransportEnrollment(enr: TransportEnrollment): TransportEnrollment {
    const list = this.getTransportEnrollments();
    const idx = list.findIndex(e => e.id === enr.id);
    if (idx >= 0) {
      list[idx] = enr;
    } else {
      list.push(enr);
    }
    this.setStorage('transport_enrollments', list);
    return enr;
  }

  /** Student-Edit transport sync: enrollment stays the single source. */
  syncStudentTransport(
    studentId: number,
    input: { enabled: boolean; routeId?: string; monthlyFee?: number; stopName?: string }
  ): void {
    const list = this.getTransportEnrollments();
    const existing = list.find((e) => Number(e.studentId) === Number(studentId));
    const next = buildTransportEnrollment(existing, studentId, input, getLocalTodayIso(), `TE-${Date.now()}`);
    if (!next) return;
    this.saveTransportEnrollment(next);
  }

  // --- Multi-campus (Lifetime multi-branch) ---
  getCampuses(): Campus[] {
    const settings = this.getSettings();
    const list = this.getStorage<Campus[]>('campuses', []);
    if (!Array.isArray(list) || list.length === 0) {
      return [{ id: 'main', name: settings.schoolNameEn || settings.madrasaNameEn || 'Main Campus', isActive: true }];
    }
    return list.some((c) => c.id === 'main')
      ? list
      : [{ id: 'main', name: settings.schoolNameEn || settings.madrasaNameEn || 'Main Campus', isActive: true }, ...list];
  }

  saveCampus(campus: Campus): Campus {
    const list = this.getCampuses();
    const idx = list.findIndex((c) => c.id === campus.id);
    if (idx >= 0) list[idx] = campus;
    else list.push(campus);
    this.setStorage('campuses', list);
    return campus;
  }

  /** Main campus is undeletable; a campus with assigned records must be emptied first. */
  deleteCampus(id: string): boolean {
    if (id === 'main') return false;
    const assigned =
      this.getStudents().some((st) => (st.campusId || 'main') === id) ||
      this.getTeachers().some((t) => (t.campusId || 'main') === id) ||
      this.getClasses().some((c) => (c.campusId || 'main') === id);
    if (assigned) return false;
    this.setStorage('campuses', this.getCampuses().filter((c) => c.id !== id));
    return true;
  }

  deleteTransportEnrollment(id: string): void {
    const list = this.getTransportEnrollments().filter(e => e.id !== id);
    this.setStorage('transport_enrollments', list);
  }

  // --- End of Year Academic Session Promotion Wizard ---
  promoteStudents(
    promotions: {
      studentId: number;
      toClassId: number;
      status: 'Promoted' | 'Retained' | 'Graduated';
      remarks?: string;
      preserveFees?: boolean;
    }[]
  ): AcademicPromotionHistory[] {
    const historyList = this.getPromotionHistory();
    const students = this.getStudents();
    const classes = this.getClasses();
    const now = new Date().toISOString();
    const academicYear = this.getSettings().academicYear || '2026/2027';

    promotions.forEach(p => {
      const student = students.find(s => s.id === p.studentId);
      if (!student) return;

      const fromClassId = student.classId || 1;
      const historyItem: AcademicPromotionHistory = {
        id: `PROM-${Date.now()}-${p.studentId}`,
        academicYear,
        studentId: p.studentId,
        studentName: student.fullName,
        fromClassId,
        toClassId: p.toClassId,
        status: p.status,
        promotedAt: now,
        remarks: p.remarks || `Session ${academicYear} Annual Exam Result Rollover`,
      };

      historyList.unshift(historyItem);

      // Mutate student profile while preserving existing custom fees & sibling concessions unless explicitly overridden
      if (p.status === 'Graduated') {
        student.status = 'Graduated';
      } else {
        student.classId = p.toClassId;
        const targetClass = classes.find(c => c.id === p.toClassId);
        if (targetClass) {
          student.className = targetClass.name;
          if (p.preserveFees === false && targetClass.feeAmount > 0 && p.status === 'Promoted') {
            student.monthlyFee = targetClass.feeAmount;
          }
        }
      }
    });

    this.setStorage('students', students);
    this.setStorage('promotion_history', historyList);
    this.addAuditLog('Student Promotion', `Processed ${promotions.length} student promotion records (${academicYear})`);
    return historyList;
  }

  getPromotionHistory(): AcademicPromotionHistory[] {
    return this.getStorage<AcademicPromotionHistory[]>('promotion_history', []);
  }

  // --- Advanced Center: reminder queue, arrears carry-forward, bulk ops ---

  getFeeReminderQueue(): import('./advancedAnalytics').FeeReminder[] {
    return this.getStorage<import('./advancedAnalytics').FeeReminder[]>('fee_reminder_queue', []);
  }

  saveFeeReminderQueue(queue: import('./advancedAnalytics').FeeReminder[]): void {
    this.setStorage('fee_reminder_queue', queue);
  }

  // --- WhatsApp Cloud API alerts ---

  getWhatsAppLog(): WhatsAppLogEntry[] {
    return this.getStorage<WhatsAppLogEntry[]>('whatsapp_log', []);
  }

  addWhatsAppLog(entry: WhatsAppLogEntry): void {
    const list = this.getWhatsAppLog();
    // Newest first, capped so the synced table stays small.
    this.setStorage('whatsapp_log', [entry, ...list].slice(0, 500));
  }

  /**
   * Send one WhatsApp message via the Meta Cloud API using the
   * saved Settings config. Every attempt (sent or failed) is
   * recorded in the WhatsApp message log; the caller decides what
   * the result means (e.g. reminder queue marks Sent only on ok).
   */
  async sendWhatsAppAlert(
    recipient: string,
    body: string,
    meta: {
      kind: string;
      event?: import('./whatsapp').WhatsAppEventKind;
      params?: readonly (string | number)[];
    }
  ): Promise<WhatsAppSendResult> {
    const { result, logEntry } = await dispatchWhatsAppAlert({
      settings: this.getSettings(),
      recipient,
      body,
      kind: meta.kind,
      event: meta.event,
      params: meta.params,
    });
    this.addWhatsAppLog(logEntry);
    return result;
  }

  getArrearsCarryForward(): import('../types').FeeArrearsCarryForward[] {
    return this.getStorage<import('../types').FeeArrearsCarryForward[]>('fee_arrears_carryforward', []);
  }

  /**
   * Execute a promotion plan built by advancedAnalytics.buildPromotionPlan:
   * moves classes, applies the planned monthly fee, records history with
   * the exam percentage + arrears snapshot, and writes an arrears
   * carry-forward ledger entry per student with outstanding dues so the
   * new session starts with the old balance visible (fee records
   * themselves are never rewritten — the wallet/credit engine keeps
   * deriving balances from them).
   */
  executePromotionPlan(
    rows: import('./advancedAnalytics').PromotionPlanRow[],
    actor = 'Admin'
  ): AcademicPromotionHistory[] {
    const historyList = this.getPromotionHistory();
    const students = this.getStudents();
    const classes = this.getClasses();
    const carryList = this.getArrearsCarryForward();
    const now = new Date().toISOString();
    const academicYear = this.getSettings().academicYear || '2026/2027';
    let processed = 0;

    rows.forEach((row) => {
      const student = students.find((s) => s.id === row.studentId);
      if (!student) return;
      processed += 1;

      historyList.unshift({
        id: `PROM-${Date.now()}-${row.studentId}`,
        academicYear,
        studentId: row.studentId,
        studentName: student.fullName,
        fromClassId: row.fromClassId,
        toClassId: row.toClassId,
        status: row.decision,
        promotedAt: now,
        promotedBy: actor,
        remarks: row.reason,
        arrearsCarried: row.arrearsCarried,
        examPct: row.examPct,
      });

      if (row.arrearsCarried > 0) {
        carryList.unshift({
          id: `CF-${Date.now()}-${row.studentId}`,
          studentId: row.studentId,
          studentName: student.fullName,
          academicYear,
          fromClassId: row.fromClassId,
          toClassId: row.toClassId,
          amount: row.arrearsCarried,
          recordedAt: now,
        });
      }

      if (row.decision === 'Graduated') {
        student.status = 'Graduated';
      } else {
        student.classId = row.toClassId;
        const targetClass = classes.find((c) => c.id === row.toClassId);
        if (targetClass) student.className = targetClass.name;
        student.monthlyFee = row.newMonthlyFee;
        if (student.status === 'New') student.status = 'Regular';
      }
    });

    this.setStorage('students', students);
    this.setStorage('promotion_history', historyList);
    this.setStorage('fee_arrears_carryforward', carryList);
    this.addAuditLog(
      'Promotion Plan Executed',
      `Processed ${processed} students (${academicYear}); arrears carried Rs ${rows.reduce((s, r) => s + r.arrearsCarried, 0)}`,
      actor
    );
    return historyList;
  }

  /**
   * Apply a bulk concession plan (advancedAnalytics.planBulkConcession).
   * Only feeConcessionPct changes; sibling auto-discount still applies
   * when the explicit pct is 0 (fee engine rule preserved).
   */
  applyBulkConcession(
    rows: import('./advancedAnalytics').BulkConcessionRow[],
    reason: string,
    actor = 'Admin'
  ): number {
    const students = this.getStudents();
    let changed = 0;
    rows.forEach((row) => {
      const student = students.find((s) => s.id === row.studentId);
      if (!student) return;
      if ((student.feeConcessionPct || 0) !== row.newPct) changed += 1;
      student.feeConcessionPct = row.newPct;
      student.feeConcessionReason = row.newPct > 0 ? reason || 'Bulk concession' : undefined;
    });
    this.setStorage('students', students);
    this.addAuditLog(
      'Bulk Concession',
      `Applied concession to ${rows.length} students (${changed} changed) — ${reason || 'Bulk concession'}`,
      actor
    );
    return changed;
  }

  // --- Online Server Hosting & Cloud Sync Monitor ---
  getServerStatus(): ServerStatusInfo {
    // Group C: this used to fabricate "Online / 28ms / SSL enforced".
    // Report only what the client can actually observe: browser online
    // state, whether cloud SaaS mode is active, and the real local
    // database footprint. latencyMs 0 = not measured.
    const domain = getTenantDomain();
    const online = typeof navigator === 'undefined' ? true : navigator.onLine;
    const cloud = isCloudSaasMode();
    let localBytes = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i) || '';
        if (k.startsWith('madrasa')) localBytes += (localStorage.getItem(k) || '').length;
      }
    } catch {
      /* storage unavailable */
    }
    const sizeLabel = localBytes > 0 ? `${(localBytes / 1024).toFixed(1)} KB local data` : 'Local data size unavailable';
    return {
      serverName: cloud ? `MBA Cloud (${domain})` : 'This device (local mode)',
      status: online ? 'Online' : 'Offline',
      latencyMs: 0,
      lastBackupTime: 'Use Settings → Download Backup for a manual backup',
      activeDatabaseSize: cloud ? `${sizeLabel} + cloud sync` : sizeLabel,
      cloudSyncUrl: cloud ? `https://api.mbasofthub.com/api/school/sync?tenant=${domain}` : '',
      pwaOfflineReady: true,
      sslSecure: typeof window !== 'undefined' ? window.location.protocol === 'https:' : false,
    };
  }

  async resetToFreshClient(): Promise<void> {
    const clearedKeys = [
      'students', 'teachers', 'progress', 'fees', 'transactions', 'attendance',
      'salaries', 'exams', 'results', 'timetable', 'timetable_periods', 'store_sales',
      'campus_notices', 'school_notices', 'syllabus_topics', 'homework_diary',
      'datesheet_items', 'certificates', 'sms_alerts', 'family_groups',
      'transport_routes', 'transport_enrollments', 'academic_promotions', 'promotion_history',
    ];
    clearedKeys.forEach((k) => this.setStorage(k, []));
    await this.forceCloudSync();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('madrasa_db_ready'));
    }
  }

  /** Validate a backup payload without applying it (restore feedback). */
  validateBackup(backupData: any): { ok: boolean; error?: string; counts: Record<string, number> } {
    return validateBackupData(backupData, IDB_KEYS);
  }

  restoreFullBackupWithSummary(backupData: any): { ok: boolean; error?: string; counts: Record<string, number> } {
    const validation = this.validateBackup(backupData);
    if (!validation.ok) return validation;
    const applied = this.restoreFullBackup(backupData);
    if (!applied) return { ok: false, error: 'Restore failed while applying the backup.', counts: validation.counts };
    return { ok: true, counts: validation.counts };
  }

  restoreFullBackup(backupData: any): boolean {
    if (!backupData || typeof backupData !== 'object') return false;
    const isRedacted = (v: any) => v === '***REDACTED***';
    // Shared with the cloud-pull path: redacted values merge back
    // to local ones, and blank/missing secret fields (older
    // backups, backend-stripped payloads) keep the local secret
    // instead of wiping a usable credential hash.

    // Group C: a backup with no recognized keys used to "restore"
    // successfully (return true) while changing nothing.
    let appliedKeys = 0;
    for (const key of IDB_KEYS) {
      if (backupData[key] === undefined) continue;
      appliedKeys += 1;
      const incoming = backupData[key];
      if (key === 'settings') {
        const cur = this.getStorage<any>('settings', {});
        // Redacted secrets merge back via mergeRecordSecrets; blank
        // or missing secrets (older backups) must also keep the
        // current PIN instead of wiping it.
        this.setStorage(key, mergeSettingsSecrets(mergeRecordSecrets(incoming, cur), cur));
      } else if (['users', 'teachers', 'students'].includes(key) && Array.isArray(incoming)) {
        const curArr = this.getStorage<any[]>(key, []);
        const merged = mergeTableRecordSecrets(incoming, curArr).map((rec: any) => {
          // Fresh-device restore: a redacted secret with nothing to merge
          // must never become a usable literal password. Replace it with
          // a random hash and force a password reset / PIN re-issue.
          if (rec && typeof rec === 'object') {
            if (isRedacted(rec.password)) {
              rec.password = hashSecret(`reset-${Math.random().toString(36).slice(2)}-${Date.now()}`);
              rec.mustChangePassword = true;
            }
            if (isRedacted(rec.portalPin)) {
              rec.portalPin = hashSecret(String(Math.floor(100000 + Math.random() * 900000)));
            }
            if (isRedacted(rec.pinHash)) {
              // A redacted staff PIN hash with nothing local to merge
              // back simply means PIN login is off until Admin re-sets
              // it — never restore a usable literal.
              rec.pinHash = '';
            }
          }
          return rec;
        });
        this.setStorage(key, merged);
      } else {
        this.setStorage(key, incoming);
      }
    }
    if (appliedKeys === 0) return false;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('madrasa_db_ready'));
    }
    return true;
  }
}

export const dataService = new DataService();
