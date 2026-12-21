import React, { useState, useEffect, Suspense, lazy } from 'react';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { dataService } from './services/dataService';
import { classesForTeacher } from './services/attendanceEngine';
import { getLocalTodayIso } from './utils/formatters';
import { resolveSidebarBg, sidebarWatermarkOpacity } from './utils/sidebarBg';
import { Sidebar } from './components/layout/Sidebar';
import { Topbar } from './components/layout/Topbar';
import { MobileNav } from './components/layout/MobileNav';
import { DashboardView } from './components/dashboard/DashboardView';
import { ViewSkeleton } from './components/common/Skeleton';
import { FinancePinGate } from './components/common/FinancePinGate';
import { filterByCampus, ALL_CAMPUSES } from './services/campus';
import { LoginView } from './components/auth/LoginView';
import type { PrintDocumentType } from './components/print/PrintModal';

// Code-split: every non-landing screen loads on first visit so the
// initial bundle stays lean (Settings/Certificates/AI are the heaviest).
const StudentsView = lazy(() => import('./components/students/StudentsView').then((m) => ({ default: m.StudentsView })));
const AttendanceView = lazy(() => import('./components/attendance/AttendanceView').then((m) => ({ default: m.AttendanceView })));
const HifzProgressView = lazy(() => import('./components/hifz/HifzProgressView').then((m) => ({ default: m.HifzProgressView })));
const FeesView = lazy(() => import('./components/fees/FeesView').then((m) => ({ default: m.FeesView })));
const AccountsView = lazy(() => import('./components/accounts/AccountsView').then((m) => ({ default: m.AccountsView })));
const TeachersView = lazy(() => import('./components/teachers/TeachersView').then((m) => ({ default: m.TeachersView })));
const SalariesView = lazy(() => import('./components/salaries/SalariesView').then((m) => ({ default: m.SalariesView })));
const ClassesView = lazy(() => import('./components/classes/ClassesView').then((m) => ({ default: m.ClassesView })));
const ExamsView = lazy(() => import('./components/exams/ExamsView').then((m) => ({ default: m.ExamsView })));
const ReportsView = lazy(() => import('./components/reports/ReportsView').then((m) => ({ default: m.ReportsView })));
const SettingsView = lazy(() => import('./components/settings/SettingsView').then((m) => ({ default: m.SettingsView })));
const StorePosView = lazy(() => import('./components/store/StorePosView').then((m) => ({ default: m.StorePosView })));
const TimetableScheduleView = lazy(() => import('./components/timetable/TimetableScheduleView').then((m) => ({ default: m.TimetableScheduleView })));
const TeacherPortalView = lazy(() => import('./components/portals/TeacherPortalView').then((m) => ({ default: m.TeacherPortalView })));
const StudentParentPortalView = lazy(() => import('./components/portals/StudentParentPortalView').then((m) => ({ default: m.StudentParentPortalView })));
const CertificatesAndDatesheetsView = lazy(() => import('./components/certificates/CertificatesAndDatesheetsView').then((m) => ({ default: m.CertificatesAndDatesheetsView })));
const FamilyAccountsView = lazy(() => import('./components/family/FamilyAccountsView').then((m) => ({ default: m.FamilyAccountsView })));
const CommunicationsCenterView = lazy(() => import('./components/communications/CommunicationsCenterView').then((m) => ({ default: m.CommunicationsCenterView })));
const EnterpriseServicesView = lazy(() => import('./components/services/EnterpriseServicesView').then((m) => ({ default: m.EnterpriseServicesView })));
const TransportManagementView = lazy(() => import('./components/transport/TransportManagementView').then((m) => ({ default: m.TransportManagementView })));
const AdvancedCenterView = lazy(() => import('./components/advanced/AdvancedCenterView').then((m) => ({ default: m.AdvancedCenterView })));
const SwitchAccountModal = lazy(() => import('./components/auth/SwitchAccountModal').then((m) => ({ default: m.SwitchAccountModal })));
const PrintModal = lazy(() => import('./components/print/PrintModal').then((m) => ({ default: m.PrintModal })));
const SchoolAIAssistantWidget = lazy(() => import('./components/ai/SchoolAIAssistantWidget'));
import { saasSubscriptionService, SchoolSubscriptionHealth } from './services/saasSubscriptionService';
import { SaasSubscriptionLockScreen } from './components/auth/SaasSubscriptionLockScreen';
import { isCloudSaasMode } from './utils/apiConfig';
import { Student, Teacher, ClassItem, AttendanceRecord, StudentProgress, StudentFee, Transaction, Salary, MadrasaSettings, User, Role } from './types';
import { X, Lock, Sun, Moon, LogOut } from 'lucide-react';

const AppContent: React.FC = () => {
  const { t, language } = useLanguage();
  const { isDark, toggleTheme } = useTheme();
  const isEn = language === 'en';

  // Master State
  const [settings, setSettings] = useState<MadrasaSettings>(() => dataService.getSettings());
  const [currentUser, setCurrentUser] = useState<User | null>(() => dataService.getCurrentUser());

  // D17: Hash routing — tab state syncs to location.hash (#/fees, #/students, …)
  // so reload restores the tab and browser back/forward works. The query string
  // (?tenant=…) is untouched by hash changes.
  const VALID_TABS = [
    'dashboard', 'students', 'teachers', 'classes', 'attendance', 'hifz', 'fees',
    'accounts', 'salaries', 'exams', 'reports', 'settings', 'store', 'timetable',
    'certificates', 'family_accounts', 'transport', 'communications',
    'enterprise_services', 'teacher_portal', 'student_portal', 'advanced',
  ];
  const tabFromHash = (): string | null => {
    if (typeof window === 'undefined') return null;
    const raw = window.location.hash.replace(/^#\/?/, '').split(/[/?]/)[0];
    return VALID_TABS.includes(raw) ? raw : null;
  };
  const [currentTab, setCurrentTab] = useState<string>(() => tabFromHash() ?? 'dashboard');
  // User-driven navigation: push a history entry so back/forward revisits tabs.
  const navigateTab = (tab: string) => {
    setCurrentTab(tab);
    if (typeof window !== 'undefined' && tabFromHash() !== tab) {
      window.location.hash = `#/${tab}`;
    }
  };
  // Back/forward + manual hash edits restore the tab.
  useEffect(() => {
    const onHashChange = () => {
      const tab = tabFromHash();
      if (tab) setCurrentTab(tab);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  const [directoryFocus, setDirectoryFocus] = useState<{ kind: 'student' | 'teacher'; id: number; query: string; nonce: number } | null>(null);
  const handleNavigate = (tab: string, focus?: { kind: 'student' | 'teacher'; id: number; query: string }) => {
    navigateTab(tab);
    if (focus) setDirectoryFocus({ ...focus, nonce: Date.now() });
  };
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  // Multi-campus selection. Declared with the other top-level state:
  // this hook used to sit BELOW the auth-gate early returns, so the
  // hook count changed when currentUser flipped null<->user and React
  // crashed to a blank screen on every login/logout until a reload.
  const [selectedCampusId, setSelectedCampusId] = useState<string>(() => {
    try { return localStorage.getItem('mba_selected_campus') || ALL_CAMPUSES; } catch { return ALL_CAMPUSES; }
  });
  const handleSelectCampus = (id: string) => {
    setSelectedCampusId(id);
    try { localStorage.setItem('mba_selected_campus', id); } catch {}
  };

  // IndexedDB hydration gate: entity state starts from cache defaults
  // and fills in when madrasa_db_ready fires. Show the shell skeleton
  // until then instead of a half-empty (or blank) first paint.
  const [dbReady, setDbReady] = useState<boolean>(() => dataService.isCacheReady());
  useEffect(() => {
    if (dbReady) return;
    const onReady = () => setDbReady(true);
    window.addEventListener('madrasa_db_ready', onReady);
    const fallback = window.setTimeout(() => setDbReady(true), 2000);
    return () => {
      window.removeEventListener('madrasa_db_ready', onReady);
      window.clearTimeout(fallback);
    };
  }, [dbReady]);

  // Warm the most-used lazy chunks during idle time after sign-in so
  // the first tab switch feels instant without bloating first paint.
  useEffect(() => {
    if (!currentUser) return;
    const warm = () => {
      void import('./components/students/StudentsView');
      void import('./components/fees/FeesView');
      void import('./components/attendance/AttendanceView');
    };
    const ric = (window as any).requestIdleCallback as ((cb: () => void) => number) | undefined;
    const handle = ric ? ric(warm) : window.setTimeout(warm, 1200);
    return () => {
      if (ric && (window as any).cancelIdleCallback) (window as any).cancelIdleCallback(handle);
      else window.clearTimeout(handle);
    };
  }, [currentUser]);

  // Mobile drawer: Escape closes it and the page behind it cannot scroll.
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [mobileMenuOpen]);
  const [saasHealth, setSaasHealth] = useState<SchoolSubscriptionHealth>(() => saasSubscriptionService.getHealth());

  // Switch Role Security Modal State
  const [switchModalOpen, setSwitchModalOpen] = useState<boolean>(false);
  const [switchTargetRole, setSwitchTargetRole] = useState<Role>('admin');

  // Entities
  const [students, setStudents] = useState<Student[]>(() => dataService.getStudents());
  const [teachers, setTeachers] = useState<Teacher[]>(() => dataService.getTeachers());
  const [classes, setClasses] = useState<ClassItem[]>(() => dataService.getClasses());
  const [attendance, setAttendance] = useState<AttendanceRecord[]>(() => dataService.getAttendance());
  const [progress, setProgress] = useState<StudentProgress[]>(() => dataService.getProgress());
  const [fees, setFees] = useState<StudentFee[]>(() => dataService.getFees());
  const [transactions, setTransactions] = useState<Transaction[]>(() => dataService.getTransactions());
  const [salaries, setSalaries] = useState<Salary[]>(() => dataService.getSalaries());

  // Print Modal State
  const [printModalOpen, setPrintModalOpen] = useState<boolean>(false);
  const [printType, setPrintType] = useState<PrintDocumentType>('fee');
  const [printData, setPrintData] = useState<any>(null);

  const refreshSaasHealth = () => setSaasHealth(saasSubscriptionService.getHealth());

  useEffect(() => {
    const schoolName = settings.schoolNameEn || settings.madrasaNameEn || 'School & University ERP';
    document.title = `${schoolName} — School & University Management ERP`;
  }, [settings.schoolNameEn, settings.madrasaNameEn]);

  // Reload React state automatically when IndexedDB or Cloud Tenant Sync completes
  useEffect(() => {
    const syncUiFromDb = () => {
      setSettings(dataService.getSettings());
      setCurrentUser(dataService.getCurrentUser());
      setStudents(dataService.getStudents());
      setTeachers(dataService.getTeachers());
      setClasses(dataService.getClasses());
      setAttendance(dataService.getAttendance());
      setProgress(dataService.getProgress());
      setFees(dataService.getFees());
      setTransactions(dataService.getTransactions());
      setSalaries(dataService.getSalaries());
    };
    window.addEventListener('madrasa_db_ready', syncUiFromDb);
    window.addEventListener('madrasa_data_updated', syncUiFromDb);
    return () => {
      window.removeEventListener('madrasa_db_ready', syncUiFromDb);
      window.removeEventListener('madrasa_data_updated', syncUiFromDb);
    };
  }, []);

  // Multi-Tenant Cloud SaaS Subscription Sync & Revocation Watchdog
  useEffect(() => {
    if (!isCloudSaasMode()) return;
    const syncBranding = () => {
      const h = saasSubscriptionService.getHealth();
      setSaasHealth(h);
      if (h.isCloudSaas && h.clientName) {
        const cur = dataService.getSettings();
        const isGeneric =
          !cur.schoolNameEn ||
          cur.schoolNameEn === 'School Portal' ||
          cur.schoolNameEn === 'Oxford Grammar Public School' ||
          cur.schoolNameEn.endsWith(' Educational Institute');
        if (isGeneric && !h.clientName.endsWith(' Institute')) {
          const updated = dataService.updateSettings({
            schoolNameEn: h.clientName,
            schoolNameUr: h.clientName,
            madrasaNameEn: h.clientName,
            madrasaNameUr: h.clientName,
            dmcHeaderNote: h.clientName,
          }, { localOnly: true });
          setSettings(updated);
        }
      }
    };
    void saasSubscriptionService.refreshTenantExistence().then(() => setSaasHealth(saasSubscriptionService.getHealth()));
    void saasSubscriptionService.syncSaasDomainStatus().then(syncBranding);
    window.addEventListener('school_subscription_changed', syncBranding);
    const timer = setInterval(() => {
      void saasSubscriptionService.syncSaasDomainStatus();
    }, 30000);
    return () => {
      window.removeEventListener('school_subscription_changed', syncBranding);
      clearInterval(timer);
    };
  }, []);

  const handleRoleSwitch = (targetRole: Role) => {
    setSwitchTargetRole(targetRole);
    setSwitchModalOpen(true);
  };

  const handleRoleSwitchSuccess = (authenticatedUser: User) => {
    setCurrentUser(authenticatedUser);
    navigateTab('dashboard');
    setSwitchModalOpen(false);
  };

  const handleLogout = () => {
    dataService.logout();
    setCurrentUser(null);
    navigateTab('dashboard');
  };

  // Student Handlers
  const handleAddStudent = (newS: Omit<Student, 'id'>) => {
    const added = dataService.addStudent(newS);
    setStudents(dataService.getStudents());
    handlePrintAdmission(added);
  };

  const handleUpdateStudent = (id: number, updated: Partial<Student>) => {
    dataService.updateStudent(id, updated);
    setStudents(dataService.getStudents());
  };

  // CSV import path: explicit create/update without opening the admission
  // card (the import summary closes first, then the card can print).
  const handleImportStudent = (payload: Omit<Student, 'id'>, existingId?: number): Student => {
    const saved = existingId
      ? dataService.updateStudent(existingId, payload)
      : dataService.addStudent(payload);
    setStudents(dataService.getStudents());
    return saved;
  };

  const handleDeleteStudent = (id: number) => {
    dataService.deleteStudent(id);
    setStudents(dataService.getStudents());
  };

  // Attendance Handlers
  const handleSaveAttendance = (records: AttendanceRecord[]) => {
    dataService.saveAttendance(records);
    setAttendance(dataService.getAttendance());
  };

  // Hifz Progress Handlers
  const handleAddProgress = (record: Omit<StudentProgress, 'id'>) => {
    dataService.addProgress(record);
    setProgress(dataService.getProgress());
  };

  // Fee Handlers
  const handleAddFee = (fee: Omit<StudentFee, 'id'>) => {
    const saved = dataService.addFee(fee);
    setFees(dataService.getFees());
    setTransactions(dataService.getTransactions());
    handlePrintReceipt(saved);
  };

  // Transactions Handlers
  const handleAddTransaction = (tx: Omit<Transaction, 'id'>) => {
    dataService.addTransaction(tx);
    setTransactions(dataService.getTransactions());
  };

  // Teacher Handlers
  const handleAddTeacher = (tRecord: Omit<Teacher, 'id'>) => {
    dataService.addTeacher(tRecord);
    setTeachers(dataService.getTeachers());
    setClasses(dataService.getClasses());
  };

  const handleUpdateTeacher = (id: number, tRecord: Partial<Teacher>) => {
    dataService.updateTeacher(id, tRecord);
    setTeachers(dataService.getTeachers());
    setClasses(dataService.getClasses());
  };

  const handleDeleteTeacher = (id: number) => {
    dataService.deleteTeacher(id);
    setTeachers(dataService.getTeachers());
    setClasses(dataService.getClasses());
  };

  // Salary Handlers
  const handleAddSalary = (sal: Omit<Salary, 'id'>) => {
    const saved = dataService.addSalary(sal);
    setSalaries(dataService.getSalaries());
    setTransactions(dataService.getTransactions());
    handlePrintSalary(saved);
  };

  // Class Handlers
  const handleAddClass = (cls: Omit<ClassItem, 'id'>) => {
    dataService.addClass(cls);
    setClasses(dataService.getClasses());
    setTeachers(dataService.getTeachers());
  };

  const handleUpdateClass = (id: number, updates: Partial<ClassItem>) => {
    dataService.updateClass(id, updates);
    setClasses(dataService.getClasses());
  };

  const handleDeleteClass = (id: number) => {
    dataService.deleteClass(id);
    setClasses(dataService.getClasses());
  };

  // Settings Handlers
  const handleUpdateSettings = (newSettings: Partial<MadrasaSettings>) => {
    const updated = dataService.updateSettings(newSettings);
    setSettings(updated);
  };

  // Print Handlers
  const handlePrintAdmission = (student: Student) => {
    setPrintType('admission');
    setPrintData(student);
    setPrintModalOpen(true);
  };

  const handlePrintReceipt = (fee: StudentFee) => {
    // Round-16 print parity: enrich the voucher with the period's
    // CURRENT fine/credit state (same numbers as Fees Details) — the
    // raw record's stored netDue excludes the late fine, so the
    // printed voucher disagreed with the screen (1,500 vs 1,600).
    let enriched: StudentFee = fee;
    try {
      const student = dataService.getStudents().find((s) => s.id === fee.studentId);
      if (student) {
        const eff = dataService.getStudentEffectiveFeeDetails(student, fee.periodMonth, fee.periodYear);
        enriched = {
          ...fee,
          lateFine: eff.fineSettled + eff.lateFine,
          creditApplied: eff.creditApplied,
          previouslyPaid: Math.max(0, eff.paidAmount - (Number(fee.amountPaid) || 0)),
          remainingBalance: eff.remainingWithFine,
        };
      }
    } catch {}
    setPrintType('fee');
    setPrintData(enriched);
    setPrintModalOpen(true);
  };

  const handlePrintSalary = (salary: Salary) => {
    setPrintType('salary');
    setPrintData(salary);
    setPrintModalOpen(true);
  };

  const handlePrintResult = (resultData: any) => {
    setPrintType('result');
    setPrintData(resultData);
    setPrintModalOpen(true);
  };

  // Full Backup Export Handler (redact sensitive credentials/secrets)
  const handleExportBackup = () => {
    const safeSettings = {
      ...settings,
      financialPin: settings.financialPin ? '***REDACTED***' : '',
      lanSyncPin: settings.lanSyncPin ? '***REDACTED***' : '',
      twoFactorAdminSecret: settings.twoFactorAdminSecret ? '***REDACTED***' : '',
      twoFactorAdminBackupCode: settings.twoFactorAdminBackupCode ? '***REDACTED***' : '',
      waAccessToken: settings.waAccessToken ? '***REDACTED***' : '',
    };
    const safeTeachers = teachers.map((tc) => ({
      ...tc,
      password: tc.password ? '***REDACTED***' : undefined,
      pinHash: tc.pinHash ? '***REDACTED***' : undefined,
      twoFactorSecret: tc.twoFactorSecret ? '***REDACTED***' : undefined,
      twoFactorBackupCode: tc.twoFactorBackupCode ? '***REDACTED***' : undefined,
    }));
    const safeStudents = students.map((st) => ({
      ...st,
      password: st.password ? '***REDACTED***' : undefined,
      portalPin: st.portalPin ? '***REDACTED***' : undefined,
    }));
    const fullBackup = {
      version: '2.0-cloud',
      exportedAt: new Date().toISOString(),
      settings: safeSettings,
      students: safeStudents,
      teachers: safeTeachers,
      classes,
      attendance,
      progress,
      fees,
      transactions,
      salaries,
    };
    const blob = new Blob([JSON.stringify(fullBackup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `madrasa_backup_${getLocalTodayIso()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Aggregate Metrics for Dashboard
  const currentMonth = new Date().getMonth() + 1;
  const currentYear = new Date().getFullYear();
  const monthlyFeeCollected = fees
    .filter((f) => f.periodMonth === currentMonth && f.periodYear === currentYear)
    .reduce((sum, f) => sum + f.amountPaid, 0);

  const totalIncome = transactions
    .filter((t) => t.type === 'Income')
    .reduce((sum, t) => sum + t.amount, 0);

  const totalExpense = transactions
    .filter((t) => t.type === 'Expense')
    .reduce((sum, t) => sum + t.amount, 0);

  const netBalance = totalIncome - totalExpense;

  // D17: keep the URL honest — if role gating overrides the requested tab (or
  // the page loaded without a hash), correct the hash in place (replace, so
  // back/forward history is not polluted with forbidden tabs). Declared before
  // the early-return gates below to keep hook order stable.
  useEffect(() => {
    if (typeof window === 'undefined' || !currentUser) return;
    const gated =
      currentUser.role === 'student'
        ? (['student_portal', 'timetable'].includes(currentTab) ? currentTab : 'student_portal')
        : currentUser.role === 'teacher'
        ? (['store', 'student_portal', 'fees', 'accounts', 'salaries', 'reports', 'settings', 'teachers', 'classes'].includes(currentTab) ? 'teacher_portal' : currentTab)
        : currentUser.role === 'admin'
        ? (['teacher_portal', 'student_portal'].includes(currentTab) ? 'dashboard' : currentTab)
        : currentTab;
    if (tabFromHash() !== gated) {
      window.history.replaceState(null, '', `#/${gated}`);
    }
  }, [currentTab, currentUser]);

  // Fake-Tenant Gate: a slug the server does not know gets a generic
  // not-found page — never a branded login for an invented school.
  if (isCloudSaasMode() && saasHealth.tenantExists === false) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-100 dark:bg-stone-950 p-6">
        <div className="max-w-md w-full text-center bg-white dark:bg-stone-900 rounded-3xl shadow-xl border border-stone-200 dark:border-stone-800 p-8 space-y-4">
          <div className="mx-auto h-16 w-16 rounded-full bg-rose-50 dark:bg-rose-950/40 flex items-center justify-center text-3xl">🏫</div>
          <h1 className="text-xl font-black text-stone-900 dark:text-white">School Not Found</h1>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            This school portal address does not exist. Please check the link your school gave you.
          </p>
          <p className="text-sm text-stone-500 dark:text-stone-400" dir="rtl">
            یہ اسکول پورٹل موجود نہیں۔ براہ کرم اپنے اسکول کا دیا ہوا لنک چیک کریں۔
          </p>
          <a
            href="https://mbasofthub.com/school/"
            className="inline-block px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm"
          >
            Go to MBA School ERP
          </a>
        </div>
      </div>
    );
  }

  // SaaS Portal Lock Gate (Domain-Isolated Web Licensing)
  if (isCloudSaasMode() && saasHealth.isLocked) {
    return (
      <SaasSubscriptionLockScreen
        health={saasHealth}
        instituteName={settings.schoolNameEn || settings.madrasaNameEn || saasHealth.clientName}
        onRefresh={refreshSaasHealth}
      />
    );
  }

  // Auth Gate: Require login if not authenticated
  if (!currentUser) {
    return (
      <LoginView
        settings={settings}
        onLoginSuccess={(user) => {
          setCurrentUser(user);
          if (user.role === 'student') {
            navigateTab('student_portal');
          } else if (user.role === 'teacher') {
            navigateTab('teacher_portal');
          } else {
            navigateTab('dashboard');
          }
        }}
      />
    );
  }

  // Signed in but the local database is still hydrating: render the
  // shell skeleton rather than a blank/half-empty dashboard.
  if (!dbReady) {
    return (
      <div className="min-h-screen bg-stone-100 dark:bg-stone-950 p-4 sm:p-6" aria-busy="true" aria-label="Loading">
        <ViewSkeleton />
      </div>
    );
  }

  // Role Security: Strictly isolate permissions across Admin, Teacher, and Student
  const isStudent = currentUser.role === 'student';
  const isTeacher = currentUser.role === 'teacher';
  const isAdmin = currentUser.role === 'admin';

  // - Teachers: Cannot access admin financial/settings tabs, store POS, or student portal
  const isTeacherForbiddenTab = ['store', 'student_portal', 'fees', 'accounts', 'salaries', 'reports', 'settings', 'teachers', 'classes', 'advanced'].includes(currentTab);
  // - Admins: Manage the institution directly; portals are strictly for students and teachers who log in themselves
  const isAdminForbiddenTab = ['teacher_portal', 'student_portal'].includes(currentTab);
  // - Students: Strictly restricted to their portal desk and timetable
  const isStudentAllowedTab = ['student_portal', 'timetable'].includes(currentTab);

  const activeTab = isStudent
    ? (isStudentAllowedTab ? currentTab : 'student_portal')
    : isTeacher
    ? (isTeacherForbiddenTab ? 'teacher_portal' : currentTab)
    : isAdmin
    ? (isAdminForbiddenTab ? 'dashboard' : currentTab)
    : currentTab;

  // Multi-campus filter (single-campus schools: everything is 'main', no-op)
  const campuses = dataService.getCampuses();
  const campusClasses = filterByCampus(classes, selectedCampusId);
  const campusStudentsAll = filterByCampus(students, selectedCampusId);
  const campusTeachers = filterByCampus(teachers, selectedCampusId);

  // Teacher-scoped data isolation (Supports multi-class workload across timetable periods)
  const currentTeacherId = isTeacher ? currentUser.teacherId : undefined;
  const currentTeacherPeriods = isTeacher && currentTeacherId
    ? dataService.getTimetablePeriods(undefined, currentTeacherId)
    : [];
  const teacherPeriodClassIds = Array.from(new Set(currentTeacherPeriods.map(p => p.classId)));

  // Scoped Classes: teachers see their classesForTeacher incharge
  // classes plus classes where they teach periods (Sweep B: one
  // scope rule for classes, students and attendance).
  const currentTeacherRecord = isTeacher && currentTeacherId
    ? teachers.find((t) => t.id === currentTeacherId)
    : undefined;
  const scopedClasses = isTeacher && currentTeacherId
    ? campusClasses.filter((c) =>
        (currentTeacherRecord ? classesForTeacher(currentTeacherRecord, campusClasses).some((tc) => tc.id === c.id) : false) ||
        teacherPeriodClassIds.includes(c.id)
      )
    : campusClasses;
  const scopedClassIds = scopedClasses.map((c) => c.id);

  // Scoped Students: teachers only see students enrolled in their assigned classes
  const scopedStudents = isTeacher
    ? campusStudentsAll.filter((s) => s.classId && scopedClassIds.includes(s.classId))
    : campusStudentsAll;
  const scopedStudentIds = scopedStudents.map((s) => s.id);

  // Scoped Attendance
  const scopedAttendance = isTeacher
    ? attendance.filter((a) => scopedStudentIds.includes(a.studentId) || scopedClassIds.includes(a.classId))
    : selectedCampusId !== ALL_CAMPUSES
    ? attendance.filter((a) => scopedStudentIds.includes(a.studentId))
    : attendance;

  // Scoped Sabaq Progress
  const scopedProgress = isTeacher
    ? progress.filter((p) => scopedStudentIds.includes(p.studentId) || p.teacherId === currentTeacherId)
    : progress;

  // Attendance rate for current context (Institutional for admin, classroom for teacher — deduplicated by studentId)
  const todayStr = getLocalTodayIso();
  const contextAttendance = isTeacher ? scopedAttendance : attendance;
  const todayDedupMap = new Map<number, AttendanceRecord>();
  contextAttendance.forEach((a) => {
    if (a.date === todayStr) todayDedupMap.set(a.studentId, a);
  });
  const todayContextAtt = Array.from(todayDedupMap.values());
  const presentCount = todayContextAtt.filter((a) => a.status === 'Present').length;
  const attendanceRate = todayContextAtt.length > 0 ? Math.round((presentCount / todayContextAtt.length) * 100) : 0;

  const getPageTitle = () => {
    switch (activeTab) {
      case 'dashboard':
        return currentUser.role === 'admin' ? t('Dashboard') : t('MyDashboard');
      case 'students':
        return currentUser.role === 'admin' ? t('Students') : t('MyStudents');
      case 'teachers':
        return isEn ? 'Teachers & Academic Faculty' : t('Teachers');
      case 'classes':
        return t('Classes');
      case 'attendance':
        return t('Attendance');
      case 'hifz':
        return isEn ? 'Sabaq Diary' : 'سبق ڈائری';
      case 'timetable':
        return isEn ? 'Class Timetable & Schedule' : 'ٹائم ٹیبل و شیڈول';
      case 'store':
        return isEn ? 'Campus Store & Canteen POS' : 'کیمپس اسٹور و کینٹین';
      case 'teacher_portal':
        return isEn ? 'Teacher Academic Portal' : 'پورٹل برائے اساتذہ';
      case 'student_portal':
        return isEn ? 'Student & Parent Academic Portal' : 'پورٹل برائے طلباء و والدین';
      case 'fees':
        return t('Fees');
      case 'accounts':
        return t('Accounts');
      case 'salaries':
        return t('Salaries');
      case 'exams':
        return t('Exams');
      case 'certificates':
        return isEn ? 'Certificates & Exam Date Sheets' : 'سرٹیفکیٹس و امتحانی ڈیٹ شیٹ';
      case 'family_accounts':
        return isEn ? 'Family Accounts & Sibling Billing' : 'فیملی کھاتہ جات و برادرانہ رعایت';
      case 'transport':
        return isEn ? 'School Transport & Fleet Hub' : 'اسکول ٹرانسپورٹ و وین سروس';
      case 'communications':
        return isEn ? 'Notice Board, SMS Alerts & Student Diary' : 'ڈائری، ایس ایم ایس الرٹس و نوٹس بورڈ';
      case 'enterprise_services':
        return isEn ? 'Cloud Server Hosting & 24/7 Support' : 'کلاؤڈ سرور ہوسٹنگ و 24/7 سپورٹ';
      case 'reports':
        return t('Reports');
      case 'advanced':
        return isEn ? 'Advanced Center' : 'ایڈوانسڈ سینٹر';
      case 'settings':
        return t('Settings');
      default:
        return isEn
          ? (settings.schoolNameEn || settings.madrasaNameEn || 'School & University Cloud ERP')
          : (settings.schoolNameUr || settings.madrasaNameUr || 'اسکول و یونیورسٹی کلاؤڈ پورٹل');
    }
  };

  const showMadrasa = settings.enableMadrasaFeatures === true || settings.instituteMode === 'madrasa' || settings.instituteMode === 'hybrid';

  const mobileNavItems = isStudent
    ? [
        { id: 'student_portal', label: isEn ? 'My Academic Portal' : 'میرا تعلیمی پورٹل' },
        { id: 'timetable', label: isEn ? 'Class Timetable' : 'کلاس ٹائم ٹیبل' },
      ]
    : currentUser.role === 'admin'
    ? [
        { id: 'dashboard', label: t('Dashboard') },
        { id: 'teachers', label: isEn ? 'Teachers Hub' : 'اساتذہ و فیکلٹی' },
        { id: 'students', label: t('Students') },
        { id: 'classes', label: t('Classes') },
        { id: 'family_accounts', label: isEn ? 'Family Accounts' : 'فیملی کھاتہ جات' },
        { id: 'transport', label: isEn ? 'Transport & Fleet' : 'ٹرانسپورٹ وین' },
        { id: 'timetable', label: isEn ? 'Timetable' : 'ٹائم ٹیبل' },
        { id: 'exams', label: t('Exams') },
        { id: 'certificates', label: isEn ? 'Certificates & Datesheet' : 'سرٹیفکیٹس و ڈیٹ شیٹ' },
        { id: 'communications', label: isEn ? 'Diary & SMS' : 'ڈائری و الرٹس' },
        { id: 'store', label: isEn ? 'Campus Store' : 'کیمپس اسٹور' },
        { id: 'fees', label: t('Fees') },
        { id: 'accounts', label: t('Accounts') },
        { id: 'salaries', label: t('Salaries') },
        { id: 'reports', label: t('Reports') },
        { id: 'advanced', label: isEn ? 'Advanced Center' : 'ایڈوانسڈ سینٹر' },
        { id: 'enterprise_services', label: isEn ? 'Cloud & Support' : 'کلاؤڈ و سپورٹ' },
        { id: 'settings', label: t('Settings') },
      ]
    : [
        { id: 'dashboard', label: t('MyDashboard') },
        { id: 'teacher_portal', label: isEn ? 'Teacher Portal' : 'ٹیچر پورٹل' },
        { id: 'students', label: t('MyStudents') },
        { id: 'attendance', label: t('MarkAttendance') },
        ...(showMadrasa ? [{ id: 'hifz', label: isEn ? 'Sabaq Diary' : 'سبق ڈائری' }] : []),
        { id: 'timetable', label: isEn ? 'Timetable' : 'ٹائم ٹیبل' },
        { id: 'exams', label: t('MarksEntry') },
      ];

  // Customizable sidebar background for the mobile drawer (same
  // setting the desktop Sidebar reads).
  const mobileSidebarBg = resolveSidebarBg(settings, settings.schoolNameEn || settings.madrasaNameEn);

  return (
    <div className="flex min-h-screen bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 transition-colors">
      {/* Desktop Sticky Sidebar */}
      <Sidebar
        currentTab={activeTab}
        onTabChange={(tab) => {
          navigateTab(tab);
          setMobileMenuOpen(false);
        }}
        role={currentUser.role}
        onRoleSwitch={handleRoleSwitch}
        onLogout={handleLogout}
        madrasaNameUr={settings.schoolNameUr || settings.madrasaNameUr}
        madrasaNameEn={settings.schoolNameEn || settings.madrasaNameEn}
        instituteMode={settings.instituteMode}
      />

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            data-sb-bg={mobileSidebarBg.effectiveMode}
            style={mobileSidebarBg.cssVars as React.CSSProperties}
            className="dark awais-sidebar-art relative w-[85vw] max-w-72 h-full p-4 flex flex-col shadow-2xl overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative z-10 flex items-center justify-between pb-4 border-b border-stone-100 dark:border-stone-800">
              <span className="font-bold text-sm text-stone-900 dark:text-stone-100">
                {isEn ? 'Campus Navigation Menu' : 'اسکول و یونیورسٹی مینیو'}
              </span>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer" aria-label={isEn ? "Close menu" : "مینیو بند کریں"}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Nav zone: watermark anchors here (above the drawer
                footer), mirroring the desktop sidebar fix. */}
            <div className="sidebar-nav-zone relative z-10 flex-1 min-h-0">
              {mobileSidebarBg.watermark && (
                <div
                  aria-hidden="true"
                  className="sidebar-bg-watermark"
                  style={{ opacity: sidebarWatermarkOpacity(mobileSidebarBg.visibility) }}
                >
                  {mobileSidebarBg.watermark}
                </div>
              )}
              <div className="absolute inset-0 overflow-y-auto py-3 space-y-1 z-10">
              {mobileNavItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    navigateTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full text-start px-3.5 py-3 min-h-[44px] rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                    activeTab === item.id
                      ? 'bg-emerald-600 text-white shadow-md'
                      : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
                  }`}
                >
                  {item.label}
                </button>
              ))}
              {mobileSidebarBg.watermark && (
                <div aria-hidden="true" className="sidebar-watermark-spacer h-48 shrink-0" />
              )}
              </div>
            </div>

            {/* Mobile drawer footer: theme + logout (topbar hides logout on phones) */}
            <div className="relative z-10 pt-3 border-t border-stone-100 dark:border-stone-800 mt-auto space-y-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="flex-1 py-2.5 px-3 min-h-[44px] rounded-xl bg-stone-100 dark:bg-stone-800 text-xs font-bold text-stone-700 dark:text-stone-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-indigo-500" />}
                  {isEn ? (isDark ? 'Light Mode' : 'Dark Mode') : (isDark ? 'لائٹ موڈ' : 'ڈارک موڈ')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleLogout();
                  }}
                  className="flex-1 py-2.5 px-3 min-h-[44px] rounded-xl bg-rose-50 dark:bg-rose-950/40 text-xs font-bold text-rose-600 dark:text-rose-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  {isEn ? 'Logout' : 'لاگ آؤٹ'}
                </button>
              </div>
            </div>

            {/* Mobile Switch Role Button (Password Protected) */}
            {currentUser.role !== 'student' && (
              <div className="relative z-10 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleRoleSwitch(currentUser.role === 'admin' ? 'teacher' : 'admin');
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-stone-100 dark:bg-stone-800 text-xs font-bold text-stone-700 dark:text-stone-300 hover:text-emerald-600 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Lock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  {currentUser.role === 'admin' ? (isEn ? 'Switch to Teacher 🔒' : 'استاد پورٹل سوئچ کریں 🔒') : (isEn ? 'Switch to Admin 🔒' : 'ایڈمن پورٹل سوئچ کریں 🔒')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-x-clip">
        <Topbar
          title={getPageTitle()}
          currentUser={currentUser}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onLogout={handleLogout}
          currentTab={activeTab}
          onNavigate={handleNavigate}
          logoUrl={settings.logoUrl}
          schoolName={settings.schoolNameEn || settings.madrasaNameEn}
          settings={settings}
          campuses={campuses}
          selectedCampusId={selectedCampusId}
          onSelectCampus={handleSelectCampus}
        />

        <main className="flex-1 p-3 sm:p-5 lg:p-6 pb-48 w-full max-w-[1920px] mx-auto min-h-0">
          <Suspense fallback={<ViewSkeleton />}>
          <div key={activeTab} className="view-enter">
          {activeTab === 'dashboard' && (
            <DashboardView
              role={currentUser.role}
              students={scopedStudents}
              teachers={campusTeachers}
              transactions={transactions}
              progress={scopedProgress}
              attendanceRate={attendanceRate}
              monthlyFeeCollected={monthlyFeeCollected}
              netBalance={netBalance}
              onNavigate={navigateTab}
              onNewAdmission={() => {
                navigateTab('students');
                setTimeout(() => window.dispatchEvent(new CustomEvent('school_open_new_admission')), 60);
              }}
              onRecordFee={() => navigateTab('fees')}
              classes={scopedClasses}
              currentUser={currentUser}
              attendanceRecords={attendance}
            />
          )}

          {activeTab === 'students' && (
            <StudentsView
              students={scopedStudents}
              classes={scopedClasses}
              onAddStudent={handleAddStudent}
              onImportStudent={handleImportStudent}
              onUpdateStudent={handleUpdateStudent}
              onDeleteStudent={handleDeleteStudent}
              onPrintAdmission={handlePrintAdmission}
              role={currentUser.role}
              focusRequest={directoryFocus?.kind === 'student' ? directoryFocus : null}
              onFocusConsumed={() => setDirectoryFocus(null)}
            />
          )}

          {activeTab === 'teachers' && (
            <TeachersView
              teachers={campusTeachers}
              classes={classes}
              onAddTeacher={handleAddTeacher}
              onUpdateTeacher={handleUpdateTeacher}
              onDeleteTeacher={handleDeleteTeacher}
              focusRequest={directoryFocus?.kind === 'teacher' ? directoryFocus : null}
              onFocusConsumed={() => setDirectoryFocus(null)}
            />
          )}

          {activeTab === 'classes' && (
            <ClassesView
              classes={classes}
              teachers={campusTeachers}
              onAddClass={handleAddClass}
              onUpdateClass={handleUpdateClass}
              onDeleteClass={handleDeleteClass}
            />
          )}

          {activeTab === 'attendance' && (
            <AttendanceView
              students={scopedStudents}
              classes={scopedClasses}
              attendanceRecords={attendance}
              onSaveAttendance={handleSaveAttendance}
              role={currentUser.role}
              teachers={campusTeachers}
              allStudents={students}
              allClasses={classes}
              currentUserName={currentUser.fullNameUrdu || currentUser.fullName}
              currentUser={currentUser}
            />
          )}

          {activeTab === 'hifz' && (
            <HifzProgressView
              students={scopedStudents}
              progressRecords={scopedProgress}
              onAddProgress={handleAddProgress}
              currentUser={currentUser}
            />
          )}

          {activeTab === 'fees' && (
            <FeesView
              students={students}
              fees={fees}
              onAddFee={handleAddFee}
              onPrintReceipt={handlePrintReceipt}
            />
          )}

          {activeTab === 'accounts' && (
            <FinancePinGate title="Accounts & Ledger">
              <AccountsView
                transactions={transactions}
                onAddTransaction={handleAddTransaction}
              />
            </FinancePinGate>
          )}

          {activeTab === 'salaries' && (
            <FinancePinGate title="Salaries">
              <SalariesView
                teachers={campusTeachers}
                salaries={salaries}
                onAddSalary={handleAddSalary}
                onPrintSlip={handlePrintSalary}
              />
            </FinancePinGate>
          )}

          {activeTab === 'exams' && (
            <ExamsView
              students={scopedStudents}
              classes={scopedClasses}
              onPrintResult={handlePrintResult}
              role={currentUser.role}
            />
          )}

          {activeTab === 'reports' && (
            <FinancePinGate title="Reports">
              <ReportsView
                students={students}
                classes={classes}
                fees={fees}
                transactions={transactions}
                onNavigate={navigateTab}
              />
            </FinancePinGate>
          )}

          {activeTab === 'advanced' && currentUser.role === 'admin' && (
            <AdvancedCenterView students={students} classes={classes} />
          )}

          {activeTab === 'settings' && currentUser.role === 'admin' && (
            <SettingsView
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              onExportBackup={handleExportBackup}
              currentUser={currentUser}
              onUpdateCurrentUser={(updatedUser) => setCurrentUser(updatedUser)}
            />
          )}

          {activeTab === 'store' && (
            <StorePosView />
          )}

          {activeTab === 'timetable' && (
            <TimetableScheduleView />
          )}

          {activeTab === 'certificates' && (
            <CertificatesAndDatesheetsView />
          )}

          {activeTab === 'family_accounts' && (
            <FinancePinGate title="Family Accounts">
              <FamilyAccountsView />
            </FinancePinGate>
          )}

          {activeTab === 'transport' && (
            <TransportManagementView />
          )}

          {activeTab === 'communications' && (
            <CommunicationsCenterView />
          )}

          {activeTab === 'enterprise_services' && (
            <EnterpriseServicesView />
          )}

          {activeTab === 'teacher_portal' && (
            <TeacherPortalView />
          )}

          {activeTab === 'student_portal' && (
            <StudentParentPortalView />
          )}
          </div>
          </Suspense>
        </main>

        {/* Mobile Floating Bottom Bar */}
        <MobileNav
          currentTab={activeTab}
          onTabChange={navigateTab}
          role={currentUser.role}
        />
      </div>

      {/* Universal Print Modal (lazy: print engine loads on first print) */}
      {printModalOpen && (
        <Suspense fallback={null}>
          <PrintModal
            isOpen={printModalOpen}
            onClose={() => setPrintModalOpen(false)}
            type={printType}
            data={printData}
            settings={settings}
          />
        </Suspense>
      )}

      {/* Security Switch Account Verification Modal */}
      {switchModalOpen && (
        <Suspense fallback={null}>
          <SwitchAccountModal
            isOpen={switchModalOpen}
            onClose={() => setSwitchModalOpen(false)}
            targetRole={switchTargetRole}
            onSuccess={handleRoleSwitchSuccess}
          />
        </Suspense>
      )}

      {/* Universal Floating AI Assistant Widget with Corner Popup */}
      <Suspense fallback={null}>
        <SchoolAIAssistantWidget
          currentUser={currentUser}
          settings={settings}
          onNavigateTab={(tab) => navigateTab(tab)}
        />
      </Suspense>
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <AppContent />
      </LanguageProvider>
    </ThemeProvider>
  );
};

export default App;
