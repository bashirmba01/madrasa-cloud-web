import React, { useState } from 'react';
import {
  Users,
  GraduationCap,
  CheckSquare,
  BadgeDollarSign,
  Wallet,
  UserPlus,
  BookOpenCheck,
  ArrowUpRight,
  ArrowDownLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Lock,
  X,
  ShieldCheck,
  CheckCircle2,
  Clock,
  QrCode,
  Wifi,
  Copy,
  Check,
  HandCoins,
  Building2,
  TrendingUp,
  Sparkles,
  AlertCircle,
  Package,
  Receipt,
  Banknote,
  BookOpen,
  Layers,
  PieChart,
  Activity,
  Award,
} from 'lucide-react';
import { StatCard } from '../common/StatCard';
import { buildTenantLanUrl } from '../settings/settingsValidation';
import { getTenantDomain } from '../../utils/apiConfig';
import { TrendLine, MiniBars, SkeletonCard, SkeletonTable, BarSparkline } from '../common/Charts';
import { useFinanceLock } from '../common/FinancePinGate';
import { duesEmptyLabel } from '../../services/financeLock';
import { unlockFinance, lockFinance } from '../../services/financeLock';
import { Badge } from '../common/Badge';
import { useLanguage } from '../../context/LanguageContext';
import {
  Student,
  Teacher,
  Transaction,
  StudentProgress,
  Role,
  ClassItem,
  User,
  AttendanceRecord,
  StudentFee,
} from '../../types';
import { formatCurrency, getLocalTodayIso } from '../../utils/formatters';
import { toAssetUrl } from '../../utils/assets';
import { dataService } from '../../services/dataService';
import { recomputeResult, gradeForPercentage } from '../../services/examEngine';
import { netForSalary } from '../../services/salaryEngine';
import { saasSubscriptionService } from '../../services/saasSubscriptionService';
import { generateQrDataUrl } from '../../utils/totp';
import {
  computeAttendanceSummary,
  summarizeAttendance,
  classesForTeacher,
  teacherForClass,
  attendanceDateKey,
} from '../../services/attendanceEngine';
import { getEffectiveStudentStatus } from '../../utils/studentStatus';

interface DashboardViewProps {
  role: Role;
  students: Student[];
  teachers: Teacher[];
  transactions: Transaction[];
  progress: StudentProgress[];
  attendanceRate: number;
  monthlyFeeCollected: number;
  netBalance: number;
  onNavigate: (tab: string) => void;
  onNewAdmission: () => void;
  onRecordFee: () => void;
  classes?: ClassItem[];
  currentUser?: User;
  attendanceRecords?: AttendanceRecord[];
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  role,
  students,
  teachers,
  transactions,
  progress,
  monthlyFeeCollected,
  netBalance,
  onNavigate,
  onNewAdmission,
  onRecordFee,
  classes = [],
  currentUser,
  attendanceRecords = [],
}) => {
  const { t, language } = useLanguage();
  const isUrdu = language === 'ur';
  const isEn = language === 'en' || language === 'ru';
  const settings = dataService.getSettings();

  // Financial Privacy State: Locked by default
  const financeLock = useFinanceLock();
  const isAmountsVisible = !financeLock.locked;
  const setIsAmountsVisible = (v: boolean) => { if (v) unlockFinance(Date.now(), dataService.getFinanceSessionStamp()); else lockFinance(); };
  const [isPinModalOpen, setIsPinModalOpen] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState<string>('');
  const [pinError, setPinError] = useState<string>('');

  // Pending Teacher Fees Handover State
  const [pendingFees, setPendingFees] = useState<StudentFee[]>(() => dataService.getPendingTeacherFees());
  const [depositSuccessMsg, setDepositSuccessMsg] = useState('');

  // Portal / LAN access URL (uses clean origin in HTTPS production; lazy QR generation on modal open)
  // Round-16: tenant-scoped like Settings (D14) — the bare origin sent
  // phones to the generic portal instead of this school's.
  const lanBaseUrl = typeof window !== 'undefined'
    ? (window.location.port
        ? `${window.location.protocol}//${window.location.hostname}:${window.location.port}`
        : window.location.origin)
    : 'https://school.mbasofthub.com';
  const lanTenant = typeof window !== 'undefined'
    ? (new URLSearchParams(window.location.search).get('tenant') || getTenantDomain())
    : '';
  const lanUrl = buildTenantLanUrl(lanBaseUrl, lanTenant);
  const [copiedLan, setCopiedLan] = useState(false);
  const [showLanModal, setShowLanModal] = useState(false);
  const [lanQrUrl, setLanQrUrl] = useState('');

  React.useEffect(() => {
    if (!showLanModal || lanQrUrl) return;
    async function loadQr() {
      const qr = await generateQrDataUrl(lanUrl);
      setLanQrUrl(qr);
    }
    loadQr();
  }, [showLanModal, lanQrUrl, lanUrl]);

  const recentStudents = students.slice(0, 4);
  const donationCategories = ['Donation', 'Chanda', 'Zakat', 'Charity', 'چندہ', 'عطیات', 'زکوٰۃ', 'Sadaqah'];
  const visibleTransactions = settings.enableDonations
    ? transactions
    : transactions.filter((tx) => !donationCategories.some((cat) => tx.category?.toLowerCase().includes(cat.toLowerCase())));
  const recentTransactions = visibleTransactions.slice(0, 4);
  const recentProgress = progress.slice(0, 3);

  // Round 15 (D2): ONE attendance aggregation for every widget on this
  // screen (7-Day Trend, Treasury, Performance Radar, Summary cards),
  // computed from the same attendanceRecords prop the register reads
  // and keyed by the canonical Karachi local date AttendanceView saves
  // under. Previously trend/radar re-read dataService storage with
  // browser-local day keys, so they could say "No attendance marked"
  // while the register showed marks. Records are scoped to the visible
  // students so a teacher's dashboard agrees with their register.
  const todayKey = getLocalTodayIso();
  const attendanceSummary = React.useMemo(() => {
    const visibleIds = new Set(students.map((s) => s.id));
    const scoped = attendanceRecords.filter((r) => visibleIds.has(Number(r.studentId)));
    return computeAttendanceSummary(scoped, { today: todayKey, days: 7 });
  }, [attendanceRecords, students, todayKey]);
  // Single-source rate: present / marked (D22), from the aggregator —
  // the attendanceRate prop is no longer read anywhere on this screen.
  const attendanceRate = attendanceSummary.today.rateMarked;
  const todayIsWeekend = attendanceSummary.isTodayWeekend;
  const weekendAttendanceNote = isUrdu ? 'ہفتہ وار تعطیل — آج اسکول بند ہے' : 'Weekend — school is closed today';

  // Round 15 (D5): live class incharge from class.teacherId, never the
  // stale denormalized teacherName seed text.
  const inchargeNameFor = (cls: ClassItem): string => {
    const t = teacherForClass(cls, teachers);
    if (!t) return isEn ? 'Not Assigned' : 'مقرر نہیں';
    return isEn ? t.fullName : t.fullNameUrdu || t.fullName;
  };

  const todayTeacherSummaries = React.useMemo(() => {
    const todayRecords = attendanceRecords.filter((r) => attendanceDateKey(r.date) === todayKey);
    return teachers.map((teacher) => {
      const tClasses = classesForTeacher(teacher, classes);
      const tClassIds = new Set(tClasses.map((c) => c.id));
      const tStudents = students.filter((s) => s.classId && tClassIds.has(s.classId));
      const tStudentIds = new Set(tStudents.map((s) => s.id));
      const sum = summarizeAttendance(todayRecords.filter((r) => tStudentIds.has(Number(r.studentId))));
      const markState: 'marked' | 'partial' | 'unmarked' =
        sum.marked === 0 ? 'unmarked' : sum.marked >= tStudents.length ? 'marked' : 'partial';
      return {
        teacher,
        classes: tClasses,
        students: tStudents,
        totalStudents: tStudents.length,
        presentCount: sum.present,
        absentCount: sum.absent,
        lateCount: sum.late,
        leaveCount: sum.leave,
        rate: sum.marked > 0 ? sum.rateMarked : null,
        isMarked: markState === 'marked',
        markedCount: sum.marked,
        markState,
      };
    });
  }, [attendanceRecords, teachers, classes, students, todayKey]);

  const handleToggleAmounts = () => {
    if (isAmountsVisible) {
      setIsAmountsVisible(false);
    } else {
      setPinInput('');
      setPinError('');
      setIsPinModalOpen(true);
    }
  };

  const [pinConfirmInput, setPinConfirmInput] = useState<string>('');
  const needsPinSetup = !dataService.hasFinancialPin();

  const handleVerifyPin = (e: React.FormEvent) => {
    e.preventDefault();
    if (needsPinSetup) {
      if (pinInput.trim().length < 4) {
        setPinError(isEn ? 'PIN must be at least 4 digits.' : 'پن کم از کم 4 ہندسوں کا ہو۔');
        return;
      }
      if (pinInput.trim() !== pinConfirmInput.trim()) {
        setPinError(isEn ? 'PINs do not match. Please re-enter.' : 'پن مماثل نہیں۔ دوبارہ درج کریں۔');
        return;
      }
      if (!dataService.setFinancialPin(pinInput)) {
        setPinError(isEn ? 'Could not save PIN. Please try again.' : 'پن محفوظ نہیں ہو سکا۔');
        return;
      }
      setIsAmountsVisible(true);
      setIsPinModalOpen(false);
      setPinError('');
      setPinConfirmInput('');
      return;
    }
    const isValid = dataService.verifyFinancialPin(pinInput);
    if (isValid) {
      setIsAmountsVisible(true);
      setIsPinModalOpen(false);
      setPinError('');
    } else {
      setPinError(isEn ? 'Invalid financial PIN code! Please enter correct code.' : 'غلط مالیاتی پن کوڈ! براہ کرم درست کوڈ درج کریں۔');
    }
  };

  // Deposit Single Teacher Fee
  const handleDepositSingleFee = (feeId: number) => {
    const res = dataService.depositTeacherFees(feeId, currentUser?.fullName || 'Admin');
    setPendingFees(dataService.getPendingTeacherFees());
    setDepositSuccessMsg(
      isEn
        ? `Cash fee (${formatCurrency(res.totalAmount)}) received and credited to School Fund ledger!`
        : `کیش فیس (${formatCurrency(res.totalAmount)}) موصول کر کے اسکول فنڈ لیجر میں جمع کر دی گئی!`
    );
    setTimeout(() => setDepositSuccessMsg(''), 4000);
  };

  // Deposit All Teacher Fees
  const handleDepositAllFees = () => {
    const ids = pendingFees.map((f) => f.id);
    const res = dataService.depositTeacherFees(ids, currentUser?.fullName || 'Admin');
    setPendingFees(dataService.getPendingTeacherFees());
    setDepositSuccessMsg(
      isEn
        ? `All teacher cash fees (${formatCurrency(res.totalAmount)}) received and credited to School Fund!`
        : `تمام اساتذہ کا کیش (${formatCurrency(res.totalAmount)}) موصول کر کے اسکول فنڈ میں جمع کر دیا گیا!`
    );
    setTimeout(() => setDepositSuccessMsg(''), 4000);
  };

  const totalPendingAmount = pendingFees.reduce((sum, f) => sum + f.amountPaid, 0);

  // Master School Financial Metrics (100% Real-Time Ledger & Enrolled Faculty)
  const allFees = React.useMemo(() => dataService.getFees(), [students, monthlyFeeCollected, transactions]);
  const allSalaries = React.useMemo(() => dataService.getSalaries(), [teachers, transactions]);
  const storeProducts = React.useMemo(() => dataService.getStoreProducts(), [transactions]);

  // 1. Fee Arrears / Receivables (باقی فیسیں) — unified partial balance + sibling/orphan discount engine
  const arrearsBreakdown = React.useMemo(() => {
    const details = students.map((s) => dataService.getStudentEffectiveFeeDetails(s));
    const debtors = details.filter((d) => d.remainingBalance > 0);
    const total = Math.round(debtors.reduce((sum, d) => sum + d.remainingBalance, 0));
    return { count: debtors.length, total };
  }, [students, monthlyFeeCollected, transactions]);
  const debtorStudents = React.useMemo(() => students.filter(s => {
    const d = dataService.getStudentEffectiveFeeDetails(s);
    return d.remainingBalance > 0;
  }), [students, monthlyFeeCollected, transactions]);
  const totalFeeArrears = arrearsBreakdown.total;

  // Dynamic admissions count this month
  const currentMonthPrefix = getLocalTodayIso().slice(0, 7);
  const enrolledStudents = React.useMemo(
    () => students.filter((s) => s.status !== 'Graduated' && s.status !== 'LeftMadrasa'),
    [students]
  );
  const newAdmissionsThisMonth = React.useMemo(
    () => enrolledStudents.filter((s) => (s.admissionDate || '').startsWith(currentMonthPrefix)).length,
    [enrolledStudents, currentMonthPrefix]
  );
  const saasHealth = saasSubscriptionService.getHealth();

  // 2. Staff Salaries Due / Monthly Payroll (اساتذہ تنخواہیں و واجبات)
  const totalSalariesPayable = React.useMemo(() => {
    // Sweep B: payroll total recomputed from salary components.
    const unpaid = allSalaries.reduce((sum, s) => sum + netForSalary(s), 0);
    if (unpaid > 0) return unpaid;
    return teachers.reduce((sum, t) => sum + Number(t.monthlySalary || 0), 0);
  }, [allSalaries, teachers]);

  // 3. Store, Uniform & Book Asset Value
  const totalStoreValuation = React.useMemo(() => {
    return storeProducts.reduce((sum, p) => sum + (Number(p.stockQty || 0) * Number(p.salePrice || 0)), 0);
  }, [storeProducts]);

  // 4. Operating Expenses
  const totalOperatingExpenses = React.useMemo(() => {
    return transactions
      .filter(t => t.type === 'Expense')
      .reduce((acc, t) => acc + (Number(t.amount || 0)), 0);
  }, [transactions]);

  // 5. Net School Surplus / Deficit (no clamp to 0 — P1-7)
  const netSurplus = React.useMemo(() => {
    return monthlyFeeCollected - totalOperatingExpenses;
  }, [monthlyFeeCollected, totalOperatingExpenses]);

  // 6. Interactive 7-Day Fee & Expense Chart (Computed from real Fee & Transaction dates)
  const [hoveredPointIndex, setHoveredPointIndex] = useState<number | null>(null);
  const [chartVisual, setChartVisual] = useState<'capsules' | 'spline'>('capsules');
  const chartDays = React.useMemo(() => {
    const result: Array<{ day: string; fees: number; expenses: number; net: number; peak?: string }> = [];
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date();
      d.setDate(d.getDate() - offset);
      const dayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const label = offset === 0 ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short' });
      const dayFees = allFees
        .filter(f => f.paymentDate?.startsWith(dayKey))
        .reduce((sum, f) => sum + (Number(f.amountPaid) || 0), 0);
      const dayExp = transactions
        .filter(t => t.type === 'Expense' && t.date?.startsWith(dayKey))
        .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
      result.push({
        day: label,
        fees: dayFees,
        expenses: dayExp,
        net: dayFees - dayExp,
        peak: dayFees > 0 && offset === 0 ? 'Live Today ⚡' : undefined,
      });
    }
    return result;
  }, [allFees, transactions]);

  // 6b. Attendance 7-day trend + class-wise dues (real records only).
  // Trend points come from the single aggregator above — same records,
  // same date keys as the register (D2).
  const attendanceTrend = React.useMemo(() => {
    return attendanceSummary.trend.map((p) => ({
      label:
        p.date === todayKey
          ? isEn
            ? 'Today'
            : 'آج'
          : new Date(`${p.date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
      value: p.value,
    }));
  }, [attendanceSummary, todayKey, isEn]);

  const classDues = React.useMemo(() => {
    const byClass = new Map<number, number>();
    for (const s of students) {
      if (s.status === 'Graduated' || s.status === 'LeftMadrasa') continue;
      const due = dataService.getStudentEffectiveFeeDetails(s).remainingBalance;
      if (due > 0 && s.classId) byClass.set(s.classId, (byClass.get(s.classId) || 0) + due);
    }
    return [...byClass.entries()]
      .map(([classId, value]) => ({
        label: classes.find((c) => c.id === classId)?.name || `Class ${classId}`,
        // While locked every bar is a uniform placeholder: value 0
        // made MiniBars fall into its empty state and claim
        // "No dues this month" next to a locked arrears card.
        value: isAmountsVisible ? value : 1,
        display: isAmountsVisible ? formatCurrency(value) : 'Rs ••••',
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [students, classes, allFees, isAmountsVisible]);

  // Brief skeleton on first mount while local data settles (never blocks data)
  const [dashLoading, setDashLoading] = useState(true);
  React.useEffect(() => {
    const t = setTimeout(() => setDashLoading(false), 450);
    return () => clearTimeout(t);
  }, []);

  const chartW = 740;
  const chartH = 190;
  const padL = 45;
  const padR = 25;
  const padT = 20;
  const padB = 30;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const maxChartVal = Math.max(1000, ...chartDays.map(d => Math.max(d.fees, d.expenses))) * 1.15;
  const chartHasData = chartDays.some((d) => d.fees > 0 || d.expenses > 0);
  // Real 7-day series for Master overview sparklines.
  const feesSpark = chartDays.map((d) => d.fees);
  const expensesSpark = chartDays.map((d) => d.expenses);
  const netSpark = chartDays.map((d) => d.net);
  const cashSpark = chartDays.reduce<number[]>((acc, d) => [...acc, (acc[acc.length - 1] || 0) + d.net], []);

  const chartPoints = chartDays.map((d, i) => {
    const x = padL + (i / (chartDays.length - 1)) * plotW;
    const y = padT + plotH - (d.fees / maxChartVal) * plotH;
    return { x, y, ...d };
  });

  const chartPathD = chartPoints.reduce((acc, pt, i, arr) => {
    if (i === 0) return `M ${pt.x},${pt.y}`;
    const prev = arr[i - 1];
    const cx = (prev.x + pt.x) / 2;
    return `${acc} C ${cx},${prev.y} ${cx},${pt.y} ${pt.x},${pt.y}`;
  }, '');

  const chartAreaD = `${chartPathD} L ${chartPoints[chartPoints.length - 1].x},${padT + plotH} L ${chartPoints[0].x},${padT + plotH} Z`;

  // 7. Right-Side Performance Radar Analytics State & Calculations (100% live)
  const [radarTab, setRadarTab] = useState<'attendance' | 'fees' | 'exams'>('attendance');

  // Today Attendance stats — from the single aggregator (D2), so the
  // Radar can never disagree with the Trend, Treasury or register.
  const todayAttSummary = attendanceSummary.today;
  const radarPresentCount = todayAttSummary.present;
  const radarAbsentCount = todayAttSummary.absent;
  const radarLateCount = todayAttSummary.late;
  const radarLeaveCount = todayAttSummary.leave;
  const radarMarkedCount = todayAttSummary.marked;
  const radarTotalAtt = Math.max(1, radarMarkedCount);

  const radarPresentPct = radarMarkedCount > 0 ? Math.round((radarPresentCount / radarTotalAtt) * 100) : 0;
  const radarAbsentPct = radarMarkedCount > 0 ? Math.round((radarAbsentCount / radarTotalAtt) * 100) : 0;
  const radarLatePct = radarMarkedCount > 0 ? Math.round((radarLateCount / radarTotalAtt) * 100) : 0;
  const radarLeavePct = radarMarkedCount > 0 ? Math.max(0, 100 - radarPresentPct - radarAbsentPct - radarLatePct) : 0;

  // Monthly Fees stats calculation
  const activeStudents = React.useMemo(() => students.filter((s) => s.status !== 'Graduated'), [students]);
  const radarExpectedGrossFee = React.useMemo(() => {
    return activeStudents.reduce((sum, s) => sum + (s.monthlyFee || 0), 0);
  }, [activeStudents]);

  const radarConcessionsTotal = React.useMemo(() => {
    return activeStudents.reduce((sum, s) => sum + ((s.monthlyFee || 0) * (s.feeConcessionPct || 0)) / 100, 0);
  }, [activeStudents]);

  const radarNetExpectedFee = Math.max(1, radarExpectedGrossFee - radarConcessionsTotal);
  const radarFeeCollected = monthlyFeeCollected;
  const radarFeeDue = Math.max(0, (radarExpectedGrossFee - radarConcessionsTotal) - radarFeeCollected);
  const radarFeeCollectedPct = radarExpectedGrossFee > 0 ? Math.min(100, Math.round((radarFeeCollected / radarNetExpectedFee) * 100)) : 0;
  const radarFeeDuePct = radarExpectedGrossFee > 0 ? Math.max(0, 100 - radarFeeCollectedPct) : 0;

  // Exam Results stats calculation
  const examStats = React.useMemo(() => {
    const allResults = dataService.getResults();
    const allExams = dataService.getExams();
    if (allResults.length > 0) {
      let aPlus = 0;
      let aGrade = 0;
      let bGrade = 0;
      let failCount = 0;
      allResults.forEach((r) => {
        // Sweep B: buckets follow the one grade scale (85/75/65/50)
        // on the recomputed percentage.
        const exam = allExams.find((e) => e.id === r.examId);
        const grade = gradeForPercentage(recomputeResult(r, exam).percentage);
        if (grade === 'A+') aPlus++;
        else if (grade === 'A') aGrade++;
        else if (grade === 'B' || grade === 'C') bGrade++;
        else failCount++;
      });
      const total = Math.max(1, allResults.length);
      return {
        total: allResults.length,
        examsCount: allExams.length,
        aPlus,
        aGrade,
        bGrade,
        failCount,
        passRate: Math.round(((total - failCount) / total) * 100),
        aPlusPct: Math.round((aPlus / total) * 100),
        aGradePct: Math.round((aGrade / total) * 100),
        bGradePct: Math.round((bGrade / total) * 100),
        failPct: Math.max(0, 100 - Math.round(((total - failCount) / total) * 100)),
      };
    }
    return {
      total: 0,
      examsCount: allExams.length,
      aPlus: 0,
      aGrade: 0,
      bGrade: 0,
      failCount: 0,
      passRate: 0,
      aPlusPct: 0,
      aGradePct: 0,
      bGradePct: 0,
      failPct: 0,
    };
  }, [students]);

  if (dashLoading) {
    return (
      <div className="space-y-6 pb-20 lg:pb-8 font-sans" aria-busy="true" aria-label={isEn ? 'Loading dashboard' : 'ڈیش بورڈ لوڈ ہو رہا ہے'}>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-5">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <SkeletonTable rows={4} />
          <SkeletonTable rows={4} />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20 lg:pb-8 font-sans">
      {/* Top Welcome & Quick Actions Bar */}
      <div className="preserve-dark flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-emerald-800 to-teal-800 rounded-3xl p-6 text-white shadow-lg relative overflow-hidden">
        <div className="relative z-10 space-y-1">
          <span className="text-emerald-200 text-xs font-semibold uppercase tracking-wider">
            {role === 'admin' ? t('AdminPanel') : t('TeacherPanel')}
          </span>
          <h2 className="text-2xl lg:text-3xl font-bold tracking-tight">
            {isEn
              ? (settings.schoolNameEn || settings.madrasaNameEn || 'School Cloud Portal')
              : (settings.schoolNameUr || settings.madrasaNameUr || t('WelcomeTitle'))}
          </h2>
          {saasHealth.isCloudSaas && (
            <div className="inline-flex items-center gap-2 text-[11px] font-mono bg-black/20 border border-white/15 px-2.5 py-0.5 rounded-full text-emerald-100">
              <span>{saasHealth.isTrial ? 'TRIAL' : 'ACTIVE'}</span>
              <span>•</span>
              <span>{saasHealth.expiryDate && saasHealth.expiryDate !== 'Unactivated' ? `Valid till ${saasHealth.expiryDate} (${saasHealth.daysRemaining}d)` : 'Cloud Tenant'}</span>
            </div>
          )}
          <p className="text-emerald-100/90 text-sm max-w-xl">
            {role === 'admin' ? t('AdminSubtitle') : t('TeacherSubtitle')}
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap gap-2.5">
          {role === 'admin' ? (
            <>
              <button
                onClick={onNewAdmission}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-emerald-900 hover:bg-emerald-50 font-bold text-xs transition-all shadow-md active:scale-95 cursor-pointer"
              >
                <UserPlus className="h-4 w-4" />
                {t('NewAdmissionBtn')}
              </button>
              <button
                onClick={() => onNavigate('teachers')}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700/80 hover:bg-emerald-600/90 text-white font-semibold text-xs transition-all border border-emerald-500/40 cursor-pointer"
              >
                <GraduationCap className="h-4 w-4" />
                {isEn ? 'Teachers Hub' : 'اساتذہ ہب'}
              </button>
              <button
                onClick={onRecordFee}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700/80 hover:bg-emerald-600/90 text-white font-semibold text-xs transition-all border border-emerald-500/40 cursor-pointer"
              >
                <BadgeDollarSign className="h-4 w-4" />
                {t('CollectFeeBtn')}
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => onNavigate('attendance')}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-emerald-900 hover:bg-emerald-50 font-bold text-xs transition-all shadow-md active:scale-95 cursor-pointer"
              >
                <CheckSquare className="h-4 w-4" />
                {t('MarkAttendance')}
              </button>
            </>
          )}
        </div>
      </div>

      {/* First-Login Quick Setup Checklist for fresh custom tenant portals */}
      {role === 'admin' && !settings.setupCompleted && (classes.length === 0 || teachers.length === 0 || students.length === 0) && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-50 to-emerald-50 dark:from-amber-950/30 dark:to-emerald-950/30 border border-amber-300/70 dark:border-amber-700/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-xs">
          <div className="space-y-1">
            <h4 className="font-black text-stone-900 dark:text-stone-100">
              {isEn ? '🚀 Quick School Setup Checklist (New Portal)' : '🚀 نیا اسکول سیٹ اپ گائیڈ'}
            </h4>
            <p className="text-stone-600 dark:text-stone-300">
              {isEn
                ? `Complete your initial setup: ${classes.length === 0 ? '① Add Classes → ' : '✓ Classes Ready • '}${teachers.length === 0 ? '② Add Teachers → ' : '✓ Teachers Ready • '}${students.length === 0 ? '③ Enroll First Student' : '✓ Students Ready'}`
                : 'سیٹ اپ مکمل کریں: پہلے کلاسز بنائیں، پھر اساتذہ اور طلباء داخل کریں۔'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button type="button" onClick={() => onNavigate('classes')} className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer">
              1. Classes ({classes.length})
            </button>
            <button type="button" onClick={() => onNavigate('teachers')} className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white font-bold cursor-pointer">
              2. Teachers ({teachers.length})
            </button>
            <button type="button" onClick={onNewAdmission} className="px-3 py-1.5 rounded-xl bg-amber-500 text-stone-950 font-bold cursor-pointer">
              3. Admit Student ({students.length})
            </button>
            <button
              type="button"
              onClick={() => dataService.updateSettings({ setupCompleted: true })}
              className="px-3 py-1.5 rounded-xl bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-200 font-bold cursor-pointer"
            >
              ✓ Done
            </button>
          </div>
        </div>
      )}

      {/* Local Wi-Fi LAN Access & Mobile Banner */}
      <div className="p-3 sm:p-4 rounded-2xl bg-gradient-to-r from-blue-900/40 via-teal-900/30 to-stone-900/50 border border-blue-500/30 dark:border-cyan-500/30 backdrop-blur-md flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-blue-500/20 text-blue-400 border border-blue-500/30 shrink-0">
            <Wifi className="h-5 w-5 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-stone-900 dark:text-white">
                {isUrdu ? 'لوکل وائی فائی موبائل رسائی فعال ہے' : 'Local Wi-Fi LAN Sync Active'}
              </span>
              <span className="px-2 py-0.2 rounded-full text-[9px] font-mono font-bold bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                100% Offline
              </span>
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
              {isUrdu
                ? 'موبائل یا ٹیبلٹ پر کھولنے کے لیے وائی فائی سے کنیکٹ کر کے براؤزر میں درج کریں: '
                : 'To access from mobile or tablet on the same Wi-Fi, open in browser: '}
              <strong className="font-mono text-cyan-600 dark:text-cyan-300">{lanUrl}</strong> •{' '}
              <span className="text-stone-500 dark:text-stone-400">{isUrdu ? 'پِن: سیٹنگز میں دیکھیں' : 'PIN: Managed in Settings'}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(lanUrl);
              setCopiedLan(true);
              setTimeout(() => setCopiedLan(false), 2000);
            }}
            className="px-3 py-1.5 rounded-xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 font-bold text-xs hover:bg-stone-100 dark:hover:bg-stone-700 transition-all cursor-pointer flex items-center gap-1.5 shadow-2xs"
          >
            {copiedLan ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedLan ? (isUrdu ? 'کاپی ہو گیا' : 'Copied!') : (isUrdu ? 'لنک کاپی کریں' : 'Copy Link')}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowLanModal(true)}
            className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-bold text-xs shadow-md transition-all cursor-pointer flex items-center gap-1.5"
          >
            <QrCode className="h-3.5 w-3.5" />
            <span>{isUrdu ? 'کیو آر کوڈ دیکھیں' : 'View QR Code'}</span>
          </button>
        </div>
      </div>

      {/* ADMIN EXCLUSIVE: TEACHER FEE HANDOVER VERIFICATION WIDGET */}
      {role === 'admin' && pendingFees.length > 0 && (
        <div className="p-5 rounded-3xl bg-gradient-to-br from-amber-500/10 via-amber-500/5 to-transparent border-2 border-amber-400/50 dark:border-amber-500/40 shadow-xl space-y-4 animate-in fade-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-amber-200 dark:border-amber-800/60">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-amber-500 text-white shadow-md shadow-amber-500/30">
                <HandCoins className="h-6 w-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-black text-stone-900 dark:text-amber-100 text-base">
                    {isUrdu ? 'اساتذہ کی فیس وصولی و کیش حوالگی (Teacher Fee Handover)' : 'Teacher Fee Handover & Verification'}
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-white font-mono">
                    {pendingFees.length} {isEn ? 'Slips Pending' : 'سلپس باقی'}
                  </span>
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                  {isUrdu
                    ? 'اساتذہ نے طلباء سے نقد فیس وصول کی ہے۔ کیش وصول کر کے توثیق کریں تاکہ رقم اسکول فنڈ میں درج ہو جائے۔'
                    : 'Class teachers have collected classroom cash fees. Confirm receipt to credit the school fund ledger.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <div className="px-3.5 py-1.5 rounded-xl bg-amber-100 dark:bg-amber-950/80 border border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-200 font-mono font-black text-sm">
                {isAmountsVisible ? formatCurrency(totalPendingAmount) : 'Rs ••••'}
              </div>
              <button
                type="button"
                onClick={handleDepositAllFees}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer flex items-center gap-1.5"
              >
                <Check className="h-3.5 w-3.5" />
                <span>{isUrdu ? 'تمام کیش تصدیق کریں (Verify All)' : 'Verify All Cash'}</span>
              </button>
            </div>
          </div>

          {depositSuccessMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2 animate-in fade-in">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>{depositSuccessMsg}</span>
            </div>
          )}

          {/* Pending Fees Items Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {pendingFees.map((fee) => (
              <div
                key={fee.id}
                className="p-3.5 rounded-2xl bg-white dark:bg-stone-900 border border-amber-200 dark:border-amber-800/80 shadow-xs flex flex-col justify-between space-y-2.5 text-xs"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-200 font-mono">
                      {fee.collectedByTeacherName || (isEn ? 'Class Teacher' : 'کلاس ٹیچر')}
                    </span>
                    <h4 className="font-bold text-stone-900 dark:text-stone-100 text-sm mt-1">
                      {fee.studentName}
                    </h4>
                    <p className="text-[10px] text-stone-400 font-mono">Roll: {fee.admissionNo} • Slip: {fee.receiptNo}</p>
                  </div>
                  <span className="font-mono font-black text-sm text-stone-900 dark:text-stone-100">
                    {isAmountsVisible ? formatCurrency(fee.amountPaid) : 'Rs ••••'}
                  </span>
                </div>

                <div className="pt-2 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between">
                  <span className="text-[10px] text-stone-400 font-mono">{fee.paymentDate}</span>
                  <button
                    type="button"
                    onClick={() => handleDepositSingleFee(fee.id)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-xs transition-all active:scale-95 cursor-pointer flex items-center gap-1"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>{isUrdu ? 'کیش وصول کیا (Confirm)' : 'Confirm Receipt'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ─── ADMIN MASTER FINANCIAL & KHATA SCORECARD (مکمل اسکول و یونیورسٹی کھاتہ) ─── */}
      {role === 'admin' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"><PieChart className="h-5 w-5" /></span>
              <div>
                <h3 className="text-sm font-black text-stone-900 dark:text-white flex items-center gap-2">
                  <span>{isUrdu ? 'مکمل مالیاتی کھاتہ و فنانشل سمری (Master Financial Khata)' : 'Master School Financial & Khata Overview'}</span>
                  <span className="pill-nowrap px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-mono text-[10px] font-bold border border-emerald-500/30">
                    Live Ledger
                  </span>
                </h3>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  {isUrdu ? 'طلباء کی باقی فیسیں، اساتذہ کی تنخواہیں، اسٹور یونیفارم و کتب مالیت، اخراجات اور کیش بیلنس' : 'Student fee arrears, staff salaries payable, uniform & book assets, operating expenses and cash'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={handleToggleAmounts}
                className="px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-200 text-xs font-bold transition flex items-center gap-1.5 border border-stone-200 dark:border-stone-700 cursor-pointer shadow-2xs"
              >
                {isAmountsVisible ? <EyeOff className="h-4 w-4 text-emerald-600" /> : <Eye className="h-4 w-4 text-stone-500" />}
                <span>{isAmountsVisible ? (isUrdu ? 'رقم چھپائیں' : 'Hide Figures') : (isUrdu ? 'پن کوڈ سے رقم کھولیں' : 'Unlock Figures')}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-3.5">
            {/* 1. Receivables: Student Fee Arrears (باقی فیسیں) */}
            <div
              onClick={() => onNavigate('fees')}
              className="p-4 rounded-2xl bg-gradient-to-br from-emerald-500/10 via-transparent to-transparent border border-emerald-500/30 hover:border-emerald-500 transition-all shadow-xs hover:shadow-lg group block space-y-2 cursor-pointer relative overflow-hidden bg-white dark:bg-stone-900"
            >
              <div className="absolute -end-3 -bottom-3 w-16 h-16 bg-emerald-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform" />
              <div className="flex items-center justify-between relative z-10">
                <span className="text-xs font-bold text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                  <span className="text-base">📥</span>
                  <span>{isUrdu ? 'پیسے لینے ہیں' : 'Fee Arrears'}</span>
                </span>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                  {isUrdu ? 'باقی فیسیں' : 'Receivable'}
                </span>
              </div>
              <div className="text-2xl font-black font-mono text-emerald-700 dark:text-emerald-400 group-hover:scale-[1.02] transition-transform relative z-10">
                {isAmountsVisible ? formatCurrency(totalFeeArrears) : (<span className="inline-flex items-center gap-1.5 text-sm font-bold"><Lock className="h-4 w-4" />{isUrdu ? 'مقفل' : 'Locked'}</span>)}
              </div>
              <div className="relative z-10 flex items-end justify-between gap-2">
                <BarSparkline values={feesSpark} barClass="bg-emerald-500" locked={!isAmountsVisible} />
                <span className="text-[10px] text-stone-500 dark:text-stone-400">{isUrdu ? '7 دن کی وصولی' : '7-day collection'}</span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400 pt-1 border-t border-stone-200 dark:border-stone-800 relative z-10">
                <span>{debtorStudents.length} {isUrdu ? 'طلباء کے ذمہ واجبات' : 'Students with dues'}</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400 group-hover:underline">{isUrdu ? 'فیس وصولی ←' : 'Collect →'}</span>
              </div>
            </div>

            {/* 2. Payables: Staff Salaries & Printing Vendors (اساتذہ تنخواہیں و واجبات) */}
            <div
              onClick={() => onNavigate('salaries')}
              className="p-4 rounded-2xl bg-gradient-to-br from-rose-500/10 via-transparent to-transparent border border-rose-500/30 hover:border-rose-500 transition-all shadow-xs hover:shadow-lg group block space-y-2 cursor-pointer relative overflow-hidden bg-white dark:bg-stone-900"
            >
              <div className="absolute -end-3 -bottom-3 w-16 h-16 bg-rose-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform" />
              <div className="flex items-center justify-between relative z-10">
                <span className="text-xs font-bold text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                  <span className="text-base">📤</span>
                  <span>{isUrdu ? 'پیسے دینے ہیں' : 'Salaries Due'}</span>
                </span>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30">
                  {isUrdu ? 'تنخواہیں و واجبات' : 'Payable'}
                </span>
              </div>
              <div className="text-2xl font-black font-mono text-rose-700 dark:text-rose-400 group-hover:scale-[1.02] transition-transform relative z-10">
                {isAmountsVisible ? formatCurrency(totalSalariesPayable) : (<span className="inline-flex items-center gap-1.5 text-sm font-bold"><Lock className="h-4 w-4" />{isUrdu ? 'مقفل' : 'Locked'}</span>)}
              </div>
              <div className="relative z-10 flex items-end justify-between gap-2">
                <BarSparkline values={[]} barClass="bg-rose-500" locked={!isAmountsVisible} />
                <span className="text-[10px] text-stone-500 dark:text-stone-400">{isUrdu ? 'تنخواہ رجحان' : 'Payroll trend'}</span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400 pt-1 border-t border-stone-200 dark:border-stone-800 relative z-10">
                <span>{teachers.length} {isUrdu ? 'اساتذہ و ملازمین' : 'Faculty members'}</span>
                <span className="font-bold text-rose-600 dark:text-rose-400 group-hover:underline">{isUrdu ? 'تنخواہ ادا کریں ←' : 'Payroll →'}</span>
              </div>
            </div>

            {/* 3. School Store, Uniform & Book Asset Valuation */}
            <div
              onClick={() => onNavigate('store')}
              className="p-4 rounded-2xl bg-gradient-to-br from-blue-500/10 via-transparent to-transparent border border-blue-500/30 hover:border-blue-500 transition-all shadow-xs hover:shadow-lg group block space-y-2 cursor-pointer relative overflow-hidden bg-white dark:bg-stone-900"
            >
              <div className="absolute -end-3 -bottom-3 w-16 h-16 bg-blue-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform" />
              <div className="flex items-center justify-between relative z-10">
                <span className="text-xs font-bold text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                  <Package className="h-4 w-4 text-sky-500" />
                  <span>{isUrdu ? 'اسکول اسٹور مالیت' : 'Store Assets'}</span>
                </span>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-400 border border-blue-500/30">
                  {storeProducts.length} {isUrdu ? 'آئٹمز' : 'Items'}
                </span>
              </div>
              <div className="text-2xl font-black font-mono text-blue-700 dark:text-blue-400 group-hover:scale-[1.02] transition-transform relative z-10">
                {isAmountsVisible ? formatCurrency(totalStoreValuation) : (<span className="inline-flex items-center gap-1.5 text-sm font-bold"><Lock className="h-4 w-4" />{isUrdu ? 'مقفل' : 'Locked'}</span>)}
              </div>
              <div className="relative z-10 flex items-end justify-between gap-2">
                <BarSparkline values={[]} barClass="bg-blue-500" locked={!isAmountsVisible} />
                <span className="text-[10px] text-stone-500 dark:text-stone-400">{isUrdu ? 'اسٹاک رجحان' : 'Stock trend'}</span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400 pt-1 border-t border-stone-200 dark:border-stone-800 relative z-10">
                <span>{isUrdu ? 'کتب، یونیفارم و اسٹیشنری' : 'Uniform, books & stock'}</span>
                <span className="font-bold text-blue-600 dark:text-blue-400 group-hover:underline">{isUrdu ? 'اسٹور دیکھیں ←' : 'Store →'}</span>
              </div>
            </div>

            {/* 4. Net School Surplus / Deficit (خالص بچت یا خسارہ) */}
            <div
              onClick={() => onNavigate('accounts')}
              className="p-4 rounded-2xl bg-gradient-to-br from-cyan-500/10 via-transparent to-transparent border border-cyan-500/30 hover:border-cyan-500 transition-all shadow-xs hover:shadow-lg group block space-y-2 cursor-pointer relative overflow-hidden bg-white dark:bg-stone-900"
            >
              <div className="absolute -end-3 -bottom-3 w-16 h-16 bg-cyan-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform" />
              <div className="flex items-center justify-between relative z-10">
                <span className="text-xs font-bold text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                  <TrendingUp className="h-4 w-4 text-rose-500" />
                  <span>{netSurplus < 0 ? (isUrdu ? 'خالص خسارہ (Deficit)' : 'Net Deficit') : (isUrdu ? 'خالص بچت (Surplus)' : 'Net Surplus')}</span>
                </span>
                <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${netSurplus < 0 ? 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30' : 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 border-cyan-500/30'}`}>
                  {netSurplus < 0 ? (isUrdu ? 'خسارہ' : 'Deficit') : (isUrdu ? 'خالص منافع' : '+Surplus')}
                </span>
              </div>
              <div className={`text-2xl font-black font-mono group-hover:scale-[1.02] transition-transform relative z-10 ${netSurplus < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-cyan-700 dark:text-cyan-400'}`}>
                {isAmountsVisible ? formatCurrency(netSurplus) : (<span className="inline-flex items-center gap-1.5 text-sm font-bold"><Lock className="h-4 w-4" />{isUrdu ? 'مقفل' : 'Locked'}</span>)}
              </div>
              <div className="relative z-10 flex items-end justify-between gap-2">
                <BarSparkline values={netSpark} barClass="bg-cyan-500" signed locked={!isAmountsVisible} />
                <span className="text-[10px] text-stone-500 dark:text-stone-400">{isUrdu ? '7 دن کا خالص' : '7-day net'}</span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400 pt-1 border-t border-stone-200 dark:border-stone-800 relative z-10">
                <span>{isUrdu ? 'فیس وصولی منہا اخراجات' : 'Collection minus costs'}</span>
                <span className="font-bold text-cyan-600 dark:text-cyan-400 group-hover:underline">{isUrdu ? 'کھاتہ دیکھیں ←' : 'Ledger →'}</span>
              </div>
            </div>

            {/* 5. Monthly Operating Expenses (اسکول ماہانہ اخراجات) */}
            <div
              onClick={() => onNavigate('accounts')}
              className="p-4 rounded-2xl bg-gradient-to-br from-amber-500/10 via-transparent to-transparent border border-amber-500/30 hover:border-amber-500 transition-all shadow-xs hover:shadow-lg group block space-y-2 cursor-pointer relative overflow-hidden bg-white dark:bg-stone-900"
            >
              <div className="absolute -end-3 -bottom-3 w-16 h-16 bg-amber-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform" />
              <div className="flex items-center justify-between relative z-10">
                <span className="text-xs font-bold text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                  <Receipt className="h-4 w-4 text-amber-500" />
                  <span>{isUrdu ? 'اسکول اخراجات' : 'Expenses'}</span>
                </span>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30">
                  {transactions.filter(t => t.type === 'Expense').length} {isUrdu ? 'اندراج' : 'Entries'}
                </span>
              </div>
              <div className="text-2xl font-black font-mono text-amber-700 dark:text-amber-400 group-hover:scale-[1.02] transition-transform relative z-10">
                {isAmountsVisible ? formatCurrency(totalOperatingExpenses) : (<span className="inline-flex items-center gap-1.5 text-sm font-bold"><Lock className="h-4 w-4" />{isUrdu ? 'مقفل' : 'Locked'}</span>)}
              </div>
              <div className="relative z-10 flex items-end justify-between gap-2">
                <BarSparkline values={expensesSpark} barClass="bg-amber-500" locked={!isAmountsVisible} />
                <span className="text-[10px] text-stone-500 dark:text-stone-400">{isUrdu ? '7 دن کے اخراجات' : '7-day expenses'}</span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400 pt-1 border-t border-stone-200 dark:border-stone-800 relative z-10">
                <span>{isUrdu ? 'کرایہ، بجلی، پرنٹنگ و مرمت' : 'Rent, bills & maintenance'}</span>
                <span className="font-bold text-amber-600 dark:text-amber-400 group-hover:underline">{isUrdu ? 'خرچہ درج کریں ←' : 'Add Exp →'}</span>
              </div>
            </div>

            {/* 6. School Cash & Bank Fund (بینک بیلنس و کیش فنڈ) */}
            <div
              onClick={() => onNavigate('accounts')}
              className="p-4 rounded-2xl bg-gradient-to-br from-teal-500/10 via-transparent to-transparent border border-teal-500/30 hover:border-teal-500 transition-all shadow-xs hover:shadow-lg group block space-y-2 cursor-pointer relative overflow-hidden bg-white dark:bg-stone-900"
            >
              <div className="absolute -end-3 -bottom-3 w-16 h-16 bg-teal-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform" />
              <div className="flex items-center justify-between relative z-10">
                <span className="text-xs font-bold text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                  <Building2 className="h-4 w-4 text-teal-500" />
                  <span>{isUrdu ? 'بینک بیلنس و کیش' : 'Cash & Bank'}</span>
                </span>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-700 dark:text-teal-400 border border-teal-500/30">
                  {isUrdu ? 'اسکول فنڈ' : 'Liquid'}
                </span>
              </div>
              <div className="text-2xl font-black font-mono text-teal-700 dark:text-teal-400 group-hover:scale-[1.02] transition-transform relative z-10">
                {isAmountsVisible ? formatCurrency(netBalance) : (<span className="inline-flex items-center gap-1.5 text-sm font-bold"><Lock className="h-4 w-4" />{isUrdu ? 'مقفل' : 'Locked'}</span>)}
              </div>
              <div className="relative z-10 flex items-end justify-between gap-2">
                <BarSparkline values={cashSpark} barClass="bg-teal-500" signed locked={!isAmountsVisible} />
                <span className="text-[10px] text-stone-500 dark:text-stone-400">{isUrdu ? '7 دن کا کیش رجحان' : '7-day cash trend'}</span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400 pt-1 border-t border-stone-200 dark:border-stone-800 relative z-10">
                <span>{isUrdu ? 'بینک اکاؤنٹس و پیٹی کیش' : 'Bank accounts & petty cash'}</span>
                <span className="font-bold text-teal-600 dark:text-teal-400 group-hover:underline">{isUrdu ? 'کھاتہ کھولیں ←' : 'Open Fund →'}</span>
              </div>
            </div>
          </div>

          {/* ─── 7-DAY ATTENDANCE TREND + CLASS-WISE DUES (real records) ─── */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="p-5 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-sm space-y-3">
              <div className="flex items-center justify-between border-b border-stone-100 dark:border-stone-800 pb-3">
                <h3 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-2">
                  <span className="p-1 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400"><Activity className="h-4 w-4" /></span>
                  {isUrdu ? '7 روزہ حاضری رجحان' : '7-Day Attendance Trend'}
                </h3>
                <button type="button" onClick={() => onNavigate('attendance')} className="text-[11px] font-bold text-emerald-600 dark:text-[#39FFC8] hover:underline cursor-pointer">
                  {isUrdu ? 'حاضری کھولیں ←' : 'Open Attendance →'}
                </button>
              </div>
              <div className="text-stone-700 dark:text-stone-200">
                <TrendLine
                  points={attendanceTrend}
                  stroke="#f5c542"
                  formatValue={(v) => `${v}%`}
                  emptyLabel={
                    todayIsWeekend
                      ? isUrdu
                        ? 'ہفتہ وار تعطیل — پچھلے 7 دن میں حاضری درج نہیں ہوئی'
                        : 'Weekend — no attendance marked in the last 7 days'
                      : isUrdu
                        ? 'پچھلے 7 دن میں حاضری درج نہیں ہوئی'
                        : 'No attendance marked in the last 7 days'
                  }
                />
              </div>
            </div>

            <div className="p-5 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-sm space-y-3">
              <div className="flex items-center justify-between border-b border-stone-100 dark:border-stone-800 pb-3">
                <h3 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-2">
                  <span className="p-1 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400"><Receipt className="h-4 w-4" /></span>
                  {isUrdu ? 'کلاس وار بقایا جات' : 'Class-wise Dues'}
                </h3>
                <button type="button" onClick={() => onNavigate('fees')} className="text-[11px] font-bold text-emerald-600 dark:text-[#39FFC8] hover:underline cursor-pointer">
                  {isUrdu ? 'فیس کھولیں ←' : 'Open Fees →'}
                </button>
              </div>
              <MiniBars
                rows={classDues}
                emptyLabel={duesEmptyLabel(!isAmountsVisible, isUrdu)}
              />
            </div>
          </div>

          {/* ─── DUAL-PANE ANALYTICS: 7-DAY TRAJECTORY (LEFT) + PERFORMANCE RADAR (RIGHT) ─── */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: 7-Day Fee Collection & Expense Trajectory (8 Cols) */}
            <div className="lg:col-span-7 xl:col-span-8 p-5 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-sm flex flex-col justify-start space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-100 dark:border-stone-800 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-2">
                    <span className="p-1 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"><TrendingUp className="h-4 w-4" /></span>
                    <span>{isUrdu ? '7 روزہ فیس وصولی و مالیاتی ٹرینڈ گراف (Fee Collections & Expenses)' : '7-Day Fee Collection & Expense Trajectory'}</span>
                  </h3>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                    {isUrdu ? 'روزانہ فیسوں کی آمدن بمقابلہ روزمرہ اسکول اخراجات کا تصویری موازنہ' : 'Visual daily fee inflows compared against campus running expenses'}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                  <div className="inline-flex p-0.5 rounded-xl bg-stone-100 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700/80">
                    <button
                      type="button"
                      onClick={() => setChartVisual('capsules')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
                        chartVisual === 'capsules'
                          ? 'bg-emerald-600 dark:bg-lime-400 text-white dark:text-stone-950 shadow-xs'
                          : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                      }`}
                    >
                      Capsules
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartVisual('spline')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
                        chartVisual === 'spline'
                          ? 'bg-emerald-600 dark:bg-lime-400 text-white dark:text-stone-950 shadow-xs'
                          : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                      }`}
                    >
                      Spline
                    </button>
                  </div>

                  <div className="flex items-center gap-3 text-xs font-mono">
                    <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-bold">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-xs shadow-emerald-500" />
                      <span>{isUrdu ? 'فیس وصولی' : 'Fee Inflow'}</span>
                    </span>
                    <span className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-bold">
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shadow-xs shadow-amber-500" />
                      <span>{isUrdu ? 'اخراجات' : 'Expenses'}</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* SVG Interactive Area Chart Canvas */}
              <div className="relative w-full overflow-hidden select-none">
                <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-52 sm:h-56 overflow-visible">
                  <defs>
                    <linearGradient id="schoolFeeGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10B981" stopOpacity="0.45" />
                      <stop offset="60%" stopColor="#10B981" stopOpacity="0.12" />
                      <stop offset="100%" stopColor="#10B981" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>

                  {/* Horizontal Guidelines */}
                  {[Math.round(maxChartVal * 0.25), Math.round(maxChartVal * 0.5), Math.round(maxChartVal * 0.75), Math.round(maxChartVal * 0.95)].map((val, idx) => {
                    const y = padT + plotH - (val / maxChartVal) * plotH;
                    return (
                      <g key={`${val}-${idx}`}>
                        <line x1={padL} y1={y} x2={chartW - padR} y2={y} stroke="currentColor" className="text-stone-200 dark:text-stone-800" strokeDasharray="4 4" />
                        <text x={padL - 8} y={y + 3} fill="currentColor" className="text-stone-500 dark:text-stone-400" fontSize="10" fontFamily="monospace" textAnchor="end">
                          {!chartHasData ? '0' : val >= 1000 ? `${Math.round(val / 1000)}k` : val}
                        </text>
                      </g>
                    );
                  })}

                  {chartVisual === 'spline' ? (
                    <>
                      {/* Shaded Area Fill */}
                      <path d={chartAreaD} fill="url(#schoolFeeGrad)" />

                      {/* Glowing Outline Curve */}
                      <path d={chartPathD} fill="none" stroke="#10B981" strokeWidth="3" strokeLinecap="round" />
                    </>
                  ) : (
                    <g>
                      <defs>
                        <linearGradient id="schoolCapGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#bdf246" />
                          <stop offset="100%" stopColor="#10b981" />
                        </linearGradient>
                      </defs>
                      {chartPoints.map((pt, idx) => {
                        const capW = Math.max(16, Math.min(30, (plotW / Math.max(1, chartPoints.length)) * 0.44));
                        const rx = pt.x - capW / 2;
                        const feeH = pt.fees > 0 ? Math.max(capW, (pt.fees / maxChartVal) * plotH) : 10;
                        const expH = pt.expenses > 0 ? Math.max(10, (pt.expenses / maxChartVal) * plotH) : 0;
                        return (
                          <g
                            key={`sc-cap-${idx}`}
                            className="cursor-pointer"
                            onMouseEnter={() => setHoveredPointIndex(idx)}
                            onMouseLeave={() => setHoveredPointIndex(null)}
                          >
                            <rect
                              x={rx}
                              y={padT}
                              width={capW}
                              height={plotH}
                              rx={capW / 2}
                              fill="currentColor"
                              className="text-stone-200/80 dark:text-stone-800/75"
                            />
                            <rect
                              x={rx}
                              y={padT + plotH - feeH}
                              width={capW}
                              height={feeH}
                              rx={capW / 2}
                              fill="url(#schoolCapGrad)"
                              className="bento-capsule-bar"
                            />
                            {expH > 0 && (
                              <rect
                                x={rx + 3}
                                y={padT + plotH - expH}
                                width={Math.max(8, capW - 6)}
                                height={expH}
                                rx={Math.max(4, (capW - 6) / 2)}
                                fill="var(--chart-expense)"
                                fillOpacity={0.85}
                                className="bento-capsule-bar"
                              />
                            )}
                          </g>
                        );
                      })}
                    </g>
                  )}

                  {/* Interactive Points */}
                  {chartPoints.map((pt, idx) => {
                    const isHovered = hoveredPointIndex === idx;
                    const isPeak = !!pt.peak;
                    return (
                      <g
                        key={idx}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredPointIndex(idx)}
                        onMouseLeave={() => setHoveredPointIndex(null)}
                      >
                        {isHovered && (
                          <line x1={pt.x} y1={padT} x2={pt.x} y2={padT + plotH} stroke="#10B981" strokeWidth="1.5" strokeDasharray="3 3" opacity="0.8" />
                        )}

                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isHovered ? 6 : isPeak ? 4.5 : 3.5}
                          fill={isHovered ? '#FFFFFF' : isPeak ? '#10B981' : '#047857'}
                          stroke="#10B981"
                          strokeWidth={isHovered ? 3 : 2}
                        />

                        <text
                          x={pt.x}
                          y={chartH - 8}
                          fill={isHovered ? '#10B981' : 'currentColor'} className={isHovered ? '' : 'text-stone-500 dark:text-stone-400'}
                          fontSize={isHovered ? '11' : '9.5'}
                          fontWeight={isHovered ? 'bold' : 'normal'}
                          fontFamily="monospace"
                          textAnchor="middle"
                        >
                          {pt.day}
                        </text>
                      </g>
                    );
                  })}
                </svg>

                {/* Zero state: no collections or expenses in the last 7 days */}
                {!chartHasData && (
                  <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
                    <p className="px-4 py-2 rounded-xl bg-white/85 dark:bg-stone-900/85 border border-dashed border-stone-300 dark:border-stone-700 text-[11px] font-bold text-stone-500 dark:text-stone-400 text-center">
                      {isUrdu ? 'پچھلے 7 دنوں میں کوئی فیس وصولی یا خرچ درج نہیں' : 'No fee collections or expenses in the last 7 days'}
                    </p>
                  </div>
                )}

                {/* Hover Tooltip Overlay */}
                {hoveredPointIndex !== null && chartPoints[hoveredPointIndex] && (
                  <div
                    className="preserve-dark absolute z-20 pointer-events-none p-2.5 rounded-xl bg-stone-900/95 text-white border border-emerald-500/60 shadow-2xl backdrop-blur-md text-xs font-mono -translate-x-1/2 -translate-y-full"
                    style={{
                      left: `${(chartPoints[hoveredPointIndex].x / chartW) * 100}%`,
                      top: `${(chartPoints[hoveredPointIndex].y / chartH) * 100}%`,
                    }}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-emerald-400">
                      <span>📅 {chartPoints[hoveredPointIndex].day}</span>
                      {chartPoints[hoveredPointIndex].peak && (
                        <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-[10px] text-emerald-300">
                          {chartPoints[hoveredPointIndex].peak}
                        </span>
                      )}
                    </div>
                    <div className="text-white mt-1">
                      {isUrdu ? 'فیس وصولی:' : 'Fee Inflow:'} <span className="font-bold text-emerald-400">{isAmountsVisible ? formatCurrency(chartPoints[hoveredPointIndex].fees) : 'Rs ••••'}</span>
                    </div>
                    <div className="text-amber-400 text-[10px]">
                      {isUrdu ? 'اخراجات:' : 'Expenses:'} <span className="font-bold">{isAmountsVisible ? formatCurrency(chartPoints[hoveredPointIndex].expenses) : 'Rs ••••'}</span>
                    </div>
                    <div className="text-stone-400 text-[10px] pt-1 border-t border-stone-700 mt-1">
                      {chartPoints[hoveredPointIndex].net < 0 ? (isUrdu ? 'خسارہ:' : 'Net Deficit:') : (isUrdu ? 'بچت:' : 'Net Surplus:')} <span className={`font-bold ${chartPoints[hoveredPointIndex].net < 0 ? 'text-rose-400' : 'text-cyan-400'}`}>{isAmountsVisible ? formatCurrency(chartPoints[hoveredPointIndex].net) : 'Rs ••••'}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right: Radiant Campus Treasury Hero Wallet + Performance Radar */}
            <div className="lg:col-span-5 xl:col-span-4 space-y-4 flex flex-col">
              {/* Signature Tokari Campus Wallet Hero */}
              <div className="tokari-wallet-card rounded-3xl p-5 border border-lime-400/35 space-y-3.5 relative overflow-hidden">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-wider opacity-85">
                      {isUrdu ? 'کیمپس فیس والٹ' : 'Campus Treasury'}
                    </p>
                    <p className="text-[11px] opacity-75">
                      {isUrdu ? 'ماہانہ فیس وصولی و بچت میٹر' : 'Fee Collection & Attendance Pulse'}
                    </p>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-black/20 border border-white/15">
                    {radarMarkedCount > 0
                      ? `${attendanceRate}% Att`
                      : todayIsWeekend
                        ? isUrdu
                          ? 'تعطیل'
                          : 'Weekend'
                        : isUrdu
                          ? 'حاضری باقی'
                          : 'Not marked'}
                  </span>
                </div>

                <div>
                  <div className="text-2xl sm:text-3xl font-black tracking-tight tabular-nums font-mono">
                    {isAmountsVisible ? formatCurrency(monthlyFeeCollected || 0) : '••••••'}
                  </div>
                  <p className="text-[11px] opacity-85 mt-0.5 font-mono">
                    {students.length} {isUrdu ? 'طلباء' : 'Students'} · {teachers.length} {isUrdu ? 'اساتذہ' : 'Staff'}
                  </p>
                </div>

                {/* 7-Day Attendance Bars (real marked-day rates; unmarked = hollow) */}
                {attendanceTrend.some((p) => p.value !== null) ? (
                  <div>
                    <div className="flex items-end gap-1.5 h-9">
                      {attendanceTrend.map((p, i) => (
                        <div key={i} className="flex-1 flex flex-col items-center gap-1">
                          <div
                            className={`w-full rounded-sm transition-all duration-300 ${p.value === null ? 'border border-current opacity-30' : 'bg-current opacity-90'}`}
                            style={{ height: p.value === null ? 6 : Math.max(5, Math.round((p.value / 100) * 28)) }}
                            title={p.value === null ? `${p.label}: ${isUrdu ? 'حاضری درج نہیں' : 'Not marked'}` : `${p.label}: ${p.value}%`}
                          />
                          <span className="text-[8px] font-mono opacity-70 leading-none">{p.label.slice(0, 2)}</span>
                        </div>
                      ))}
                    </div>
                    <p className="text-[10px] opacity-75 mt-1">{isUrdu ? 'پچھلے 7 دن کی حاضری' : 'Attendance, last 7 days'}</p>
                  </div>
                ) : (
                  <p className="text-[11px] font-semibold opacity-80 py-1.5">
                    {todayIsWeekend
                      ? weekendAttendanceNote
                      : isUrdu
                        ? 'پچھلے 7 دنوں میں حاضری درج نہیں ہوئی'
                        : 'No attendance marked in the last 7 days'}
                  </p>
                )}

                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={onNewAdmission}
                    className="preserve-dark w-8 h-8 rounded-full bg-stone-950 text-white hover:scale-105 transition grid place-items-center text-xs font-black cursor-pointer"
                    title={isUrdu ? 'نیا داخلہ' : 'New Admission'}
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={onRecordFee}
                    className="preserve-dark w-8 h-8 rounded-full bg-stone-950/85 text-white hover:scale-105 transition grid place-items-center text-xs font-black cursor-pointer"
                    title={isUrdu ? 'فیس جمع کریں' : 'Collect Fee'}
                  >
                    $
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('reports')}
                    className="preserve-dark w-8 h-8 rounded-full bg-stone-950/85 text-white hover:scale-105 transition grid place-items-center text-xs font-black cursor-pointer"
                    title={isUrdu ? 'مالی رپورٹس' : 'Reports'}
                  >
                    ↗
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleAmounts}
                    className="ms-auto px-2.5 py-1 rounded-full bg-black/20 hover:bg-black/30 text-[10px] font-bold cursor-pointer"
                  >
                    {isAmountsVisible ? (isUrdu ? 'چھپائیں' : 'Hide') : (isUrdu ? 'رقم دیکھیں' : 'Unlock')}
                  </button>
                </div>
              </div>

              <div className="p-5 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-sm flex flex-col justify-between space-y-3.5 flex-1">
              {/* Radar Header & Interactive Pill Switcher */}
              <div>
                <div className="flex items-center justify-between pb-2.5 border-b border-stone-100 dark:border-stone-800">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_#10b981] animate-ping" />
                    <h3 className="text-xs sm:text-sm font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                      <PieChart className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>{isUrdu ? 'کارکردگی و اینالیٹکس رڈار' : 'Performance Radar'}</span>
                    </h3>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                    Live Health
                  </span>
                </div>

                {/* 3-Pill Switcher */}
                <div className="grid grid-cols-3 gap-1 bg-stone-100 dark:bg-stone-800/80 p-1 rounded-2xl mt-2.5">
                  <button
                    type="button"
                    onClick={() => setRadarTab('attendance')}
                    className={`py-1.5 px-2 rounded-xl text-[11px] font-bold transition-all text-center cursor-pointer ${
                      radarTab === 'attendance'
                        ? 'tab-underline-active bg-white dark:bg-stone-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
                        : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                    }`}
                  >
                    {isUrdu ? 'حاضری' : 'Attendance'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRadarTab('fees')}
                    className={`py-1.5 px-2 rounded-xl text-[11px] font-bold transition-all text-center cursor-pointer ${
                      radarTab === 'fees'
                        ? 'tab-underline-active bg-white dark:bg-stone-900 text-amber-600 dark:text-amber-400 shadow-xs'
                        : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                    }`}
                  >
                    {isUrdu ? 'فیس ریکوری' : 'Fee Inflow'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRadarTab('exams')}
                    className={`py-1.5 px-2 rounded-xl text-[11px] font-bold transition-all text-center cursor-pointer ${
                      radarTab === 'exams'
                        ? 'tab-underline-active bg-white dark:bg-stone-900 text-purple-600 dark:text-purple-400 shadow-xs'
                        : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                    }`}
                  >
                    {isUrdu ? 'امتحانات' : 'Exams'}
                  </button>
                </div>
              </div>

              {/* Central Donut SVG Canvas */}
              <div className="flex items-center justify-center my-1 relative">
                <svg width="150" height="150" viewBox="0 0 160 160" className="rotate-[-90deg]">
                  {/* Track */}
                  <circle
                    cx="80"
                    cy="80"
                    r="60"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="14"
                    className="text-stone-200 dark:text-stone-800"
                  />

                  {radarTab === 'attendance' && (
                    <>
                      {/* Present (Emerald) */}
                      <circle
                        cx="80"
                        cy="80"
                        r="60"
                        fill="none"
                        stroke="#10b981"
                        strokeWidth="14"
                        strokeDasharray={`${(radarPresentPct * 377) / 100} 377`}
                        strokeDashoffset="0"
                        strokeLinecap="round"
                        className="transition-all duration-700"
                      />
                      {/* Absent (Rose) */}
                      <circle
                        cx="80"
                        cy="80"
                        r="60"
                        fill="none"
                        stroke="#f43f5e"
                        strokeWidth="14"
                        strokeDasharray={`${(radarAbsentPct * 377) / 100} 377`}
                        strokeDashoffset={`-${(radarPresentPct * 377) / 100}`}
                        className="transition-all duration-700"
                      />
                      {/* Late (Amber) */}
                      <circle
                        cx="80"
                        cy="80"
                        r="60"
                        fill="none"
                        stroke="#f59e0b"
                        strokeWidth="14"
                        strokeDasharray={`${(radarLatePct * 377) / 100} 377`}
                        strokeDashoffset={`-${((radarPresentPct + radarAbsentPct) * 377) / 100}`}
                        className="transition-all duration-700"
                      />
                      {/* Leave (Cyan) */}
                      <circle
                        cx="80"
                        cy="80"
                        r="60"
                        fill="none"
                        stroke="#06b6d4"
                        strokeWidth="14"
                        strokeDasharray={`${(radarLeavePct * 377) / 100} 377`}
                        strokeDashoffset={`-${((radarPresentPct + radarAbsentPct + radarLatePct) * 377) / 100}`}
                        className="transition-all duration-700"
                      />
                    </>
                  )}

                  {radarTab === 'fees' && (
                    <>
                      {/* Collected (Emerald) */}
                      <circle
                        cx="80"
                        cy="80"
                        r="60"
                        fill="none"
                        stroke="#10b981"
                        strokeWidth="14"
                        strokeDasharray={`${(radarFeeCollectedPct * 377) / 100} 377`}
                        strokeDashoffset="0"
                        strokeLinecap="round"
                        className="transition-all duration-700"
                      />
                      {/* Due (Amber) */}
                      <circle
                        cx="80"
                        cy="80"
                        r="60"
                        fill="none"
                        stroke="#f59e0b"
                        strokeWidth="14"
                        strokeDasharray={`${(radarFeeDuePct * 377) / 100} 377`}
                        strokeDashoffset={`-${(radarFeeCollectedPct * 377) / 100}`}
                        className="transition-all duration-700"
                      />
                    </>
                  )}

                  {radarTab === 'exams' && (
                    <>
                      {/* A+ (Purple) */}
                      <circle
                        cx="80"
                        cy="80"
                        r="60"
                        fill="none"
                        stroke="#8b5cf6"
                        strokeWidth="14"
                        strokeDasharray={`${(examStats.aPlusPct * 377) / 100} 377`}
                        strokeDashoffset="0"
                        strokeLinecap="round"
                        className="transition-all duration-700"
                      />
                      {/* A (Blue) */}
                      <circle
                        cx="80"
                        cy="80"
                        r="60"
                        fill="none"
                        stroke="#3b82f6"
                        strokeWidth="14"
                        strokeDasharray={`${(examStats.aGradePct * 377) / 100} 377`}
                        strokeDashoffset={`-${(examStats.aPlusPct * 377) / 100}`}
                        className="transition-all duration-700"
                      />
                      {/* B/C (Teal) */}
                      <circle
                        cx="80"
                        cy="80"
                        r="60"
                        fill="none"
                        stroke="#14b8a6"
                        strokeWidth="14"
                        strokeDasharray={`${(examStats.bGradePct * 377) / 100} 377`}
                        strokeDashoffset={`-${((examStats.aPlusPct + examStats.aGradePct) * 377) / 100}`}
                        className="transition-all duration-700"
                      />
                      {/* Needs help (Rose) */}
                      <circle
                        cx="80"
                        cy="80"
                        r="60"
                        fill="none"
                        stroke="#f43f5e"
                        strokeWidth="14"
                        strokeDasharray={`${(examStats.failPct * 377) / 100} 377`}
                        strokeDashoffset={`-${((examStats.aPlusPct + examStats.aGradePct + examStats.bGradePct) * 377) / 100}`}
                        className="transition-all duration-700"
                      />
                    </>
                  )}
                </svg>

                {/* Donut Center Label */}
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                  {radarTab === 'attendance' && (
                    radarMarkedCount === 0 ? (
                      <>
                        <span className="text-sm font-black text-stone-500 dark:text-stone-400 px-2">
                          {todayIsWeekend ? weekendAttendanceNote : isUrdu ? 'آج حاضری نہیں لگی' : 'Not marked yet'}
                        </span>
                        <span className="text-[10px] font-bold text-stone-400 mt-0.5">
                          {todayIsWeekend
                            ? isUrdu
                              ? 'آج کلاسز نہیں ہیں'
                              : 'No classes today'
                            : isUrdu
                              ? 'حاضری درج کریں'
                              : 'Mark attendance to see the rate'}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="text-2xl font-black font-mono text-stone-900 dark:text-white">
                          {radarPresentPct}%
                        </span>
                        <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                          {isUrdu ? 'حاضری کی شرح' : 'Attendance'}
                        </span>
                      </>
                    )
                  )}

                  {radarTab === 'fees' && (
                    <>
                      <span className="text-2xl font-black font-mono text-stone-900 dark:text-white">
                        {radarFeeCollectedPct}%
                      </span>
                      <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                        {isUrdu ? 'وصولی تناسب' : 'Collected'}
                      </span>
                    </>
                  )}

                  {radarTab === 'exams' && (
                    <>
                      <span className="text-2xl font-black font-mono text-stone-900 dark:text-white">
                        {examStats.passRate}%
                      </span>
                      <span className="text-[10px] font-bold text-purple-600 dark:text-purple-400 mt-0.5">
                        {isUrdu ? 'کامیابی کی شرح' : 'Pass Rate'}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Dynamic Legend Chips based on Tab */}
              {radarTab === 'attendance' && (
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                    <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      <span>{isUrdu ? 'حاضر طلبہ' : 'Present'}</span>
                    </div>
                    <div className="text-sm font-black text-emerald-900 dark:text-emerald-200 font-mono mt-0.5">
                      {radarPresentCount}{radarMarkedCount > 0 && <span className="text-[10px] font-normal text-emerald-600"> ({radarPresentPct}%)</span>}
                    </div>
                  </div>

                  <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800">
                    <div className="flex items-center gap-1.5 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                      <span className="w-2 h-2 rounded-full bg-rose-500" />
                      <span>{isUrdu ? 'غیر حاضر' : 'Absent'}</span>
                    </div>
                    <div className="text-sm font-black text-rose-900 dark:text-rose-200 font-mono mt-0.5">
                      {radarAbsentCount}{radarMarkedCount > 0 && <span className="text-[10px] font-normal text-rose-600"> ({radarAbsentPct}%)</span>}
                    </div>
                  </div>

                  <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800">
                    <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                      <span className="w-2 h-2 rounded-full bg-amber-500" />
                      <span>{isUrdu ? 'تاخیر سے' : 'Late'}</span>
                    </div>
                    <div className="text-sm font-black text-amber-900 dark:text-amber-200 font-mono mt-0.5">
                      {radarLateCount}{radarMarkedCount > 0 && <span className="text-[10px] font-normal text-amber-600"> ({radarLatePct}%)</span>}
                    </div>
                  </div>

                  <div className="p-2 rounded-xl bg-cyan-50 dark:bg-cyan-950/40 border border-cyan-200 dark:border-cyan-800">
                    <div className="flex items-center gap-1.5 text-cyan-700 dark:text-cyan-300 text-[10px] font-bold">
                      <span className="w-2 h-2 rounded-full bg-cyan-500" />
                      <span>{isUrdu ? 'رخصت' : 'Leave'}</span>
                    </div>
                    <div className="text-sm font-black text-cyan-900 dark:text-cyan-200 font-mono mt-0.5">
                      {radarLeaveCount}{radarMarkedCount > 0 && <span className="text-[10px] font-normal text-cyan-600"> ({radarLeavePct}%)</span>}
                    </div>
                  </div>
                </div>
              )}

              {radarTab === 'fees' && (
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                    <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      <span>{isUrdu ? 'وصول شدہ فیس' : 'Collected'}</span>
                    </div>
                    <div className="text-xs font-black text-emerald-900 dark:text-emerald-200 font-mono mt-0.5 truncate">
                      {isAmountsVisible ? formatCurrency(radarFeeCollected) : (<span className="inline-flex items-center gap-1.5 text-sm font-bold"><Lock className="h-4 w-4" />{isUrdu ? 'مقفل' : 'Locked'}</span>)}
                    </div>
                  </div>

                  <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800">
                    <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                      <span className="w-2 h-2 rounded-full bg-amber-500" />
                      <span>{isUrdu ? 'باقی واجبات' : 'Pending Due'}</span>
                    </div>
                    <div className="text-xs font-black text-amber-900 dark:text-amber-200 font-mono mt-0.5 truncate">
                      {isAmountsVisible ? formatCurrency(radarFeeDue) : (<span className="inline-flex items-center gap-1.5 text-sm font-bold"><Lock className="h-4 w-4" />{isUrdu ? 'مقفل' : 'Locked'}</span>)}
                    </div>
                  </div>

                  <div className="p-2 rounded-xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800">
                    <div className="flex items-center gap-1.5 text-purple-700 dark:text-purple-300 text-[10px] font-bold">
                      <span className="w-2 h-2 rounded-full bg-purple-500" />
                      <span>{isUrdu ? 'فیس رعایت' : 'Concessions'}</span>
                    </div>
                    <div className="text-xs font-black text-purple-900 dark:text-purple-200 font-mono mt-0.5 truncate">
                      {isAmountsVisible ? formatCurrency(radarConcessionsTotal) : (<span className="inline-flex items-center gap-1.5 text-sm font-bold"><Lock className="h-4 w-4" />{isUrdu ? 'مقفل' : 'Locked'}</span>)}
                    </div>
                  </div>

                  <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800">
                    <div className="flex items-center gap-1.5 text-blue-700 dark:text-blue-300 text-[10px] font-bold">
                      <span className="w-2 h-2 rounded-full bg-blue-500" />
                      <span>{isUrdu ? 'خالص ہدف' : 'Net Target'}</span>
                    </div>
                    <div className="text-xs font-black text-blue-900 dark:text-blue-200 font-mono mt-0.5 truncate">
                      {isAmountsVisible ? formatCurrency(radarNetExpectedFee) : (<span className="inline-flex items-center gap-1.5 text-sm font-bold"><Lock className="h-4 w-4" />{isUrdu ? 'مقفل' : 'Locked'}</span>)}
                    </div>
                  </div>
                </div>
              )}

              {radarTab === 'exams' && (
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2 rounded-xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800">
                    <div className="flex items-center gap-1.5 text-purple-700 dark:text-purple-300 text-[10px] font-bold">
                      <span className="w-2 h-2 rounded-full bg-purple-500" />
                      <span>{isUrdu ? 'ممتاز (Grade A+)' : 'Distinction A+'}</span>
                    </div>
                    <div className="text-sm font-black text-purple-900 dark:text-purple-200 font-mono mt-0.5">
                      {examStats.aPlus} <span className="text-[10px] font-normal text-purple-600">({examStats.aPlusPct}%)</span>
                    </div>
                  </div>

                  <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800">
                    <div className="flex items-center gap-1.5 text-blue-700 dark:text-blue-300 text-[10px] font-bold">
                      <span className="w-2 h-2 rounded-full bg-blue-500" />
                      <span>{isUrdu ? 'جید جدا (Grade A)' : 'Grade A'}</span>
                    </div>
                    <div className="text-sm font-black text-blue-900 dark:text-blue-200 font-mono mt-0.5">
                      {examStats.aGrade} <span className="text-[10px] font-normal text-blue-600">({examStats.aGradePct}%)</span>
                    </div>
                  </div>

                  <div className="p-2 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800">
                    <div className="flex items-center gap-1.5 text-teal-700 dark:text-teal-300 text-[10px] font-bold">
                      <span className="w-2 h-2 rounded-full bg-teal-500" />
                      <span>{isUrdu ? 'جید (Grade B)' : 'Grade B'}</span>
                    </div>
                    <div className="text-sm font-black text-teal-900 dark:text-teal-200 font-mono mt-0.5">
                      {examStats.bGrade}
                    </div>
                  </div>

                  <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                    <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      <span>{isUrdu ? 'مجموعی رزلٹ' : 'Pass Rate'}</span>
                    </div>
                    <div className="text-sm font-black text-emerald-900 dark:text-emerald-200 font-mono mt-0.5">
                      {examStats.passRate}%
                    </div>
                  </div>
                </div>
              )}

              {/* Bottom Quick Jump Action Button */}
              <button
                type="button"
                onClick={() => onNavigate(radarTab === 'attendance' ? 'attendance' : radarTab === 'fees' ? 'fees' : 'exams')}
                className="w-full py-2.5 px-3 rounded-2xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-2xs group"
              >
                <span>
                  {radarTab === 'attendance'
                    ? (isUrdu ? 'مکمل حاضری رجسٹر کھولیں' : 'Open Attendance Register')
                    : radarTab === 'fees'
                    ? (isUrdu ? 'فیس چالان و پورٹل کھولیں' : 'Open Fee Collection Portal')
                    : (isUrdu ? 'امتحانی نتائج و DMC کھولیں' : 'Open Exam Results & DMC')}
                </span>
                <ChevronRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400 group-hover:translate-x-1 rtl:group-hover:-translate-x-1 transition-transform" />
              </button>
            </div>
            </div>
          </div>
        </div>
      )}

      {/* Roz ka Hisab — Awais-style daily summary strip (admin) */}
      {role === 'admin' && (() => {
        const todayIso = getLocalTodayIso();
        const todayCollected = allFees
          .filter((f) => (f.paymentDate || '').slice(0, 10) === todayIso)
          .reduce((s, f) => s + (f.amountPaid || 0), 0);
        const dueStudents = students.filter((st) => {
          const eff = dataService.getStudentEffectiveFeeDetails(st);
          return eff.remainingBalance > 0;
        }).length;
        const money = (n: number) => (isAmountsVisible ? formatCurrency(n) : '••••••');
        return (
          <div className="rounded-3xl border border-emerald-500/25 dark:border-[#39FFC8]/20 bg-gradient-to-r from-emerald-50 via-white to-amber-50/70 dark:from-[#071916] dark:via-[#0a1f1a] dark:to-[#141a10] p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
              <h3 className="text-sm font-black text-stone-900 dark:text-[#9CFFE3] flex items-center gap-2">
                <Wallet className="h-4 w-4 text-emerald-600 dark:text-[#39FFC8]" />
                {t('RozKaHisab')}
              </h3>
              <span className="text-[11px] font-bold text-stone-500 dark:text-emerald-300/80 tabular-nums">{todayIso}</span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <button type="button" onClick={() => onNavigate('fees')} className="text-start rounded-2xl bg-white/80 dark:bg-white/5 border border-stone-200/80 dark:border-white/10 px-3.5 py-3 cursor-pointer hover:border-emerald-400/60 transition-colors focus-visible:ring-2 focus-visible:ring-emerald-400">
                <span className="block text-[11px] font-bold uppercase tracking-wide text-stone-500 dark:text-emerald-300/80">{t('AajWasooli')}</span>
                <span className="kpi-value block text-lg font-black text-emerald-700 dark:text-[#39FFC8]">{money(todayCollected)}</span>
              </button>
              <button type="button" onClick={() => onNavigate('fees')} className="text-start rounded-2xl bg-white/80 dark:bg-white/5 border border-stone-200/80 dark:border-white/10 px-3.5 py-3 cursor-pointer hover:border-emerald-400/60 transition-colors focus-visible:ring-2 focus-visible:ring-emerald-400">
                <span className="block text-[11px] font-bold uppercase tracking-wide text-stone-500 dark:text-emerald-300/80">{t('MonthlyFeeCollected')}</span>
                <span className="kpi-value block text-lg font-black text-stone-900 dark:text-stone-100">{money(monthlyFeeCollected)}</span>
              </button>
              <button type="button" onClick={() => onNavigate('attendance')} className="text-start rounded-2xl bg-white/80 dark:bg-white/5 border border-stone-200/80 dark:border-white/10 px-3.5 py-3 cursor-pointer hover:border-emerald-400/60 transition-colors focus-visible:ring-2 focus-visible:ring-emerald-400">
                <span className="block text-[11px] font-bold uppercase tracking-wide text-stone-500 dark:text-emerald-300/80">{t('HazriSharh')}</span>
                <span className="kpi-value block text-lg font-black text-amber-700 dark:text-amber-300">{radarMarkedCount > 0 ? `${attendanceRate}%` : todayIsWeekend ? (isUrdu ? 'تعطیل' : 'Weekend') : '—'}</span>
              </button>
              <button type="button" onClick={() => onNavigate('fees')} className="text-start rounded-2xl bg-white/80 dark:bg-white/5 border border-stone-200/80 dark:border-white/10 px-3.5 py-3 cursor-pointer hover:border-rose-400/60 transition-colors focus-visible:ring-2 focus-visible:ring-rose-400">
                <span className="block text-[11px] font-bold uppercase tracking-wide text-stone-500 dark:text-emerald-300/80">{t('PendingFees')}</span>
                <span className="kpi-value block text-lg font-black text-rose-700 dark:text-rose-300">{dueStudents} {t('Students')}</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* Primary Academic Status KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-5">
        <StatCard
          title={role === 'admin' ? t('TotalStudents') : (isEn ? 'My Students' : 'میرے طلبہ')}
          value={role === 'admin' ? enrolledStudents.length : students.length}
          subtitle={role === 'admin' ? (isEn ? 'Enrolled Students' : 'زیرِ تعلیم طلباء') : (isEn ? 'Your assigned class students' : 'آپ کی کلاسز کے کل طلبہ')}
          icon={Users}
          trend={role === 'admin' ? (isEn ? `+${newAdmissionsThisMonth} this month` : `+${newAdmissionsThisMonth} اس ماہ`) : `${students.length} ${isEn ? 'Students' : 'طلبہ'}`}
          accent="emerald"
          onClick={() => onNavigate('students')}
        />

        {role === 'admin' ? (
          <StatCard
            title={t('TotalTeachers')}
            value={teachers.length}
            subtitle={isEn ? 'Teaching & Faculty Staff' : 'اساتذہ و معلمات کا عملہ'}
            icon={GraduationCap}
            trend={isEn ? 'Active Faculty' : 'فعال اساتذہ'}
            accent="blue"
            onClick={() => onNavigate('teachers')}
          />
        ) : (
          <StatCard
            title={isEn ? 'Weekly Timetable' : 'ہفتہ وار پیریڈز (Timetable)'}
            value={classes.length}
            subtitle={isEn ? 'Total Teaching Classes' : 'مجموعی تدریسی کلاسز'}
            icon={GraduationCap}
            trend={isEn ? 'Scheduled' : 'شیڈول شدہ'}
            accent="blue"
            onClick={() => onNavigate('portal')}
          />
        )}

        <StatCard
          spark={attendanceTrend.filter((p) => p.value !== null).map((p) => p.value as number)}
          title={t('TodayAttendance')}
          value={radarMarkedCount > 0 ? `${attendanceRate}%` : '—'}
          subtitle={
            radarMarkedCount > 0
              ? isEn
                ? 'Overall Attendance Rate'
                : 'حاضری کی شرح'
              : todayIsWeekend
                ? weekendAttendanceNote
                : isEn
                  ? 'Not marked yet today'
                  : 'آج حاضری درج نہیں'
          }
          icon={CheckSquare}
          trend={
            radarMarkedCount === 0
              ? todayIsWeekend
                ? isEn
                  ? 'Weekend'
                  : 'تعطیل'
                : isEn
                  ? 'Mark attendance'
                  : 'حاضری درج کریں'
              : attendanceRate >= 80
                ? isEn
                  ? 'Excellent'
                  : 'شاندار'
                : isEn
                  ? 'Needs Attention'
                  : 'توجہ طلب'
          }
          accent="amber"
          onClick={() => onNavigate('attendance')}
        />

        {/* Financial KPI: Only Visible to Admin, with Privacy Eye & PIN Code Protection */}
        {role === 'admin' ? (
          <div className="relative group">
            <StatCard
              spark={chartDays.map((d) => d.fees)}
              title={t('MonthlyFeeCollected')}
              value={isAmountsVisible ? formatCurrency(monthlyFeeCollected) : (isUrdu ? 'مقفل' : 'Locked')}
              subtitle={isEn ? 'Current month collection (Click to view)' : 'ماہِ رواں کی وصولی (کلک کر کے کھولیں)'}
              icon={BadgeDollarSign}
              accent="emerald"
              onClick={handleToggleAmounts}
            />
            <button
              onClick={handleToggleAmounts}
              title={isAmountsVisible ? (isEn ? 'Hide Amount' : 'رقم چھپائیں') : (isEn ? 'Enter PIN to unlock' : 'خفیہ کوڈ درج کر کے رقم دیکھیں')}
              className="absolute bottom-4 end-4 p-1.5 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200 border border-stone-200 dark:border-stone-700 shadow-sm transition-colors z-10 cursor-pointer"
            >
              {isAmountsVisible ? (
                <EyeOff className="h-4 w-4 text-emerald-600" />
              ) : (
                <Eye className="h-4 w-4 text-stone-500" />
              )}
            </button>
          </div>
        ) : (() => {
          const tTopics = dataService.getSyllabusTopics(undefined, currentUser?.teacherId);
          const totalLec = tTopics.reduce((s, tp) => s + Number(tp.totalLectures || 0), 0);
          const doneLec = tTopics.reduce((s, tp) => s + Number(tp.completedLectures || 0), 0);
          const pct = totalLec > 0
            ? Math.round((doneLec / totalLec) * 100)
            : (tTopics.length > 0 ? Math.round((tTopics.filter(tp => tp.status === 'Completed').length / tTopics.length) * 100) : 0);
          return (
            <StatCard
              title={isEn ? 'Syllabus Coverage' : 'نصاب و لیکچرز'}
              value={`${pct}%`}
              subtitle={tTopics.length > 0 ? (isEn ? 'Curriculum Completion Rate' : 'سلیبس کوریج شرح') : (isEn ? 'No syllabus topics yet' : 'ابھی نصاب شامل نہیں')}
              icon={TrendingUp}
              accent="emerald"
              onClick={() => onNavigate('portal')}
            />
          );
        })()}
      </div>

      {/* Admin Feature: Teacher Daily Attendance Breakdown (Today) */}
      {role === 'admin' && (
        <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200/80 dark:border-stone-800 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                <CheckSquare className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                  {isUrdu ? 'اساتذہ کی کلاس وار حاضری رپورٹ' : "Today's Attendance by Teacher"}
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {isUrdu
                    ? `مجموعی طلباء: ${students.length} • آج درج: ${todayAttSummary.marked} (حاضر: ${todayAttSummary.present} • غیر حاضر: ${todayAttSummary.absent})${todayIsWeekend && todayAttSummary.marked === 0 ? ` • ${weekendAttendanceNote}` : ''}`
                    : `Total Enrolled: ${students.length} unique students • Marked Today: ${todayAttSummary.marked} (${todayAttSummary.present} Present / ${todayAttSummary.absent} Absent)${todayIsWeekend && todayAttSummary.marked === 0 ? ` • ${weekendAttendanceNote}` : ''}`}
                </p>
              </div>
            </div>

            <button
              onClick={() => onNavigate('attendance')}
              className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              {isUrdu ? 'مکمل حاضری پورٹل کھولیں' : 'Open Attendance Hub'}
              <ChevronRight className="h-4 w-4 rtl:rotate-180" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {todayTeacherSummaries.map((item) => {
              const teacher = item.teacher;
              return (
                <div
                  key={teacher.id}
                  onClick={() => onNavigate('attendance')}
                  className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/70 dark:border-stone-700/60 hover:border-emerald-500/60 hover:shadow-xs transition-all cursor-pointer space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-10 w-10 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 font-bold flex items-center justify-center text-sm shrink-0 border border-emerald-300 dark:border-emerald-800">
                        {teacher.fullName.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-stone-900 dark:text-stone-100 truncate">
                          {isEn ? teacher.fullName : (teacher.fullNameUrdu || teacher.fullName)}
                        </p>
                        <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                          {isEn ? 'Class:' : 'کلاس:'} {item.classes.map((c) => isEn ? c.name : (c.nameUrdu || c.name)).join(', ') || (isEn ? 'No class' : 'کوئی کلاس نہیں')}
                        </p>
                      </div>
                    </div>

                    {item.markState === 'marked' ? (
                      <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-bold border border-emerald-300 dark:border-emerald-800">
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                        {isEn ? 'Marked' : 'درج شدہ'}
                      </span>
                    ) : item.markState === 'partial' ? (
                      <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 font-bold border border-sky-300 dark:border-sky-800">
                        <Clock className="h-3 w-3 text-sky-600" />
                        {isEn ? `Partial (${item.markedCount}/${item.totalStudents})` : `جزوی (${item.markedCount}/${item.totalStudents})`}
                      </span>
                    ) : (
                      <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold border border-amber-300 dark:border-amber-800 ${todayIsWeekend ? '' : 'animate-pulse'}`}>
                        <Clock className="h-3 w-3 text-amber-600" />
                        {todayIsWeekend ? (isEn ? 'Weekend' : 'تعطیل') : isEn ? 'Not marked yet' : 'ابھی درج نہیں'}
                      </span>
                    )}
                  </div>

                  {/* Present vs Absent Counter */}
                  <div className="grid grid-cols-3 gap-2 text-center pt-2 border-t border-stone-200/60 dark:border-stone-700/60">
                    <div className="p-2 rounded-xl bg-white dark:bg-stone-900 border border-stone-100 dark:border-stone-800">
                      <span className="text-[10px] text-stone-400 block font-semibold">{isEn ? 'Total' : 'کل طلبہ'}</span>
                      <span className="text-sm font-black text-stone-800 dark:text-stone-100">
                        {item.totalStudents}
                      </span>
                    </div>

                    <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                      <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 block">
                        {isEn ? 'Present (P)' : 'حاضر (P)'}
                      </span>
                      <span className="text-sm font-black text-emerald-800 dark:text-emerald-200">
                        {item.markedCount > 0 ? item.presentCount : '—'}
                      </span>
                    </div>

                    <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800">
                      <span className="text-[10px] font-bold text-rose-700 dark:text-rose-300 block">
                        {isEn ? 'Absent (A)' : 'غیر حاضر (A)'}
                      </span>
                      <span className="text-sm font-black text-rose-800 dark:text-rose-200">
                        {item.markedCount > 0 ? item.absentCount : '—'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Middle Section: Recent Admissions + Ledger */}
      <div className={`grid grid-cols-1 ${role === 'admin' ? 'lg:grid-cols-3' : 'lg:grid-cols-2'} gap-6`}>
        {/* Recent Students List */}
        <div className={`${role === 'admin' ? 'lg:col-span-2' : 'lg:col-span-1'} bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 p-5 shadow-xs`}>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                {isEn ? 'Recent Admissions' : 'حالیہ داخلے (Recent Admissions)'}
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {isEn ? 'Student enrollment records and academic status' : 'طلباء کی فہرست و تعلیمی کیفیت'}
              </p>
            </div>
            <button
              onClick={() => onNavigate('students')}
              className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              {isEn ? 'View All' : 'تمام دیکھیں'}
              <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" />
            </button>
          </div>

          <div className="space-y-3">
            {recentStudents.map((student) => {
              // D5: same effective status the Directory shows (FeeDue is
              // derived from the remaining balance, not the stored field).
              const effStatus = getEffectiveStudentStatus(
                student,
                dataService.getStudentEffectiveFeeDetails(student).remainingBalance
              );
              return (
              <div
                key={student.id}
                className="flex items-center justify-between p-3 rounded-xl bg-stone-50 dark:bg-stone-800/50 hover:bg-stone-100/80 dark:hover:bg-stone-800 transition-colors border border-stone-100 dark:border-stone-700/50"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-10 w-10 rounded-full overflow-hidden bg-stone-200 dark:bg-stone-700 shrink-0 border border-stone-300 dark:border-stone-600">
                    <img loading="lazy" decoding="async"
                      src={toAssetUrl(student.photoPath)}
                      alt={student.fullName}
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = './assets/app.ico';
                      }}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                      {isEn ? student.fullName : (student.fullNameUrdu || student.fullName)}
                    </p>
                    <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                      {isEn ? 'Father:' : 'ولدیت:'} {student.fatherName} • Roll: {student.admissionNo}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Badge
                    tone={
                      effStatus === 'Regular'
                        ? 'green'
                        : effStatus === 'FeeDue'
                        ? 'orange'
                        : 'blue'
                    }
                  >
                    {effStatus === 'FeeDue' ? (isUrdu ? 'فیس باقی' : 'Fee Due') : effStatus}
                  </Badge>
                  {role === 'admin' && (
                    <span className="text-xs font-semibold text-stone-700 dark:text-stone-300 font-mono">
                      {isAmountsVisible ? formatCurrency(student.monthlyFee) : '••••'}
                    </span>
                  )}
                </div>
              </div>
              );
            })}
          </div>
        </div>

        {/* Financial Balance Summary (Admin) or My Classes (Teacher) */}
        {role === 'admin' ? (
          <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 p-5 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                    {isEn ? 'General Cash Ledger' : 'مالیاتی خلاصہ (General Ledger)'}
                  </h3>
                  <button
                    onClick={handleToggleAmounts}
                    className="p-1 rounded-md text-stone-400 hover:text-emerald-600 transition-colors cursor-pointer"
                    title={isAmountsVisible ? (isEn ? 'Hide Amount' : 'رقم چھپائیں') : (isEn ? 'Enter PIN to unlock' : 'خفیہ کوڈ سے رقم کھولیں')}
                  >
                    {isAmountsVisible ? <EyeOff className="h-4 w-4 text-emerald-600" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <button
                  onClick={() => onNavigate('accounts')}
                  className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  {isEn ? 'Open Ledger' : 'کھاتہ کھولیں'}
                </button>
              </div>

              {/* Big Net Cash Pill */}
              <div
                onClick={handleToggleAmounts}
                className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/80 mb-4 cursor-pointer hover:border-emerald-400 transition-all"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                    {isEn ? 'Net Available Cash' : 'خالص کیش بیلنس (Net Available Cash)'}
                  </span>
                  {!isAmountsVisible && <Lock className="h-3.5 w-3.5 text-emerald-600" />}
                </div>
                <p className="text-2xl font-black text-emerald-900 dark:text-emerald-200 mt-1 font-mono">
                  {isAmountsVisible ? formatCurrency(netBalance) : (<span className="inline-flex items-center gap-1.5 text-sm font-bold"><Lock className="h-4 w-4" />{isUrdu ? 'مقفل' : 'Locked'}</span>)}
                </p>
              </div>

              {/* Recent Transactions List */}
              <div className="space-y-2.5">
                {recentTransactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between text-xs py-1.5 border-b border-stone-100 dark:border-stone-800 last:border-none"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className={`p-1.5 rounded-lg shrink-0 ${
                          tx.type === 'Income'
                            ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {tx.type === 'Income' ? (
                          <ArrowDownLeft className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        )}
                      </div>
                      <div className="truncate">
                        <p className="font-semibold text-stone-800 dark:text-stone-200 truncate">
                          {tx.category}
                        </p>
                        <p className="text-[10px] text-stone-400 truncate">{tx.partyName}</p>
                      </div>
                    </div>

                    <span
                      className={`font-bold font-mono shrink-0 ${
                        tx.type === 'Income'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {isAmountsVisible
                        ? (isAmountsVisible ? `${tx.type === 'Income' ? '+' : '-'}${formatCurrency(tx.amount)}` : 'Rs ••••')
                        : '••••••'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <button
              onClick={() => onNavigate('accounts')}
              className="w-full mt-4 py-2 px-3 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-xs font-bold text-stone-700 dark:text-stone-300 transition-colors text-center cursor-pointer"
            >
              {isEn ? 'Record New Income or Expense' : 'نئی آمدنی یا خرچ درج کریں'}
            </button>
          </div>
        ) : (
          <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 p-5 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <GraduationCap className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                  <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                    {isEn ? 'My Assigned Classes' : 'میرے تفویض کردہ درجات (My Classes)'}
                  </h3>
                </div>
                <button
                  onClick={() => onNavigate('attendance')}
                  className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  {isEn ? 'Mark Attendance' : 'حاضری لگائیں'}
                </button>
              </div>

              <div className="space-y-3">
                {classes.map((cls) => {
                  const enrolledCount = students.filter((s) => s.classId === cls.id).length;
                  return (
                    <div
                      key={cls.id}
                      className="p-3.5 rounded-xl bg-stone-50 dark:bg-stone-800/50 border border-stone-100 dark:border-stone-700/50 flex items-center justify-between"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-stone-900 dark:text-stone-100">
                            {isEn ? cls.name : (cls.nameUrdu || cls.name)}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-semibold">
                            {cls.department || (isEn ? 'General' : 'عام')}
                          </span>
                        </div>
                        <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                          {isEn ? 'Timing:' : 'اوقات:'} {cls.schedule || '08:00 – 01:30'} • {isEn ? 'Capacity:' : 'گنجائش:'} {cls.capacity || 35}
                        </p>
                      </div>

                      <div className="text-end">
                        <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 block font-mono">
                          {enrolledCount} {isEn ? 'Students' : 'طلباء'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Class Academic Distribution & Capacity Overview */}
      <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
              {isUrdu ? 'اسکول کلاسز اور طلباء تقسیم' : 'Class Enrollment & Capacity Overview'}
            </h3>
          </div>
          <span className="text-xs text-stone-400 font-mono">{classes.length} Classes Active</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {classes.map((cls) => {
            const count = students.filter((s) => s.classId === cls.id).length;
            const pct = Math.min(100, Math.round((count / (cls.capacity || 35)) * 100));

            return (
              <div
                key={cls.id}
                className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-2 text-xs"
              >
                <div className="flex justify-between items-start">
                  <span className="font-bold text-stone-900 dark:text-stone-100">{cls.name}</span>
                  <span className="text-[10px] font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    {count}/{cls.capacity}
                  </span>
                </div>
                <div className="w-full bg-stone-200 dark:bg-stone-700 h-1.5 rounded-full overflow-hidden">
                  <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${pct}%` }} />
                </div>
                <p className="text-[10px] text-stone-400 truncate">
                  {isEn ? 'Incharge:' : 'انچارج:'} {inchargeNameFor(cls)}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Secret Financial PIN Verification Modal */}
      {isPinModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-sm max-h-[92dvh] overflow-y-auto border border-stone-200 dark:border-stone-800 p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100">
                  {needsPinSetup
                    ? (isEn ? 'Set Financial PIN' : 'مالیاتی پن مقرر کریں (Set Financial PIN)')
                    : (isEn ? 'Enter Financial PIN' : 'مالیاتی کوڈ درج کریں (Financial PIN)')}
                </h3>
              </div>
              <button
                onClick={() => setIsPinModalOpen(false)}
                className="p-1 rounded-lg text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-stone-500 dark:text-stone-400">
              {needsPinSetup
                ? (isEn
                  ? 'No financial PIN is set yet. Create one now — it will be required to view revenues, cash balances and collections.'
                  : 'ابھی کوئی مالیاتی پن مقرر نہیں۔ ابھی بنائیں — مالیاتی رقوم دیکھنے کے لیے یہی پن درکار ہوگا۔')
                : (isEn
                  ? 'Enter the Administrator financial PIN to view revenues, cash balances and collections.'
                  : 'مالیاتی رقوم، کیش بیلنس اور فیس کلیکشن دیکھنے کے لیے ایڈمن کا خفیہ کوڈ درج کریں۔')}
            </p>

            {pinError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 text-xs font-semibold text-center border border-rose-200 dark:border-rose-800">
                {pinError}
              </div>
            )}

            <form onSubmit={handleVerifyPin} className="space-y-4">
              <div>
                <input
                  type="password"
                  autoFocus
                  required
                  placeholder={needsPinSetup ? (isEn ? 'New PIN (min 4 digits)' : 'نیا پن (کم از کم 4 ہندسے)') : (isEn ? 'Secret PIN' : 'خفیہ پن کوڈ')}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  className="w-full text-center tracking-widest text-lg font-mono font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-3 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              {needsPinSetup && (
                <div>
                  <input
                    type="password"
                    required
                    placeholder={isEn ? 'Confirm PIN' : 'پن دوبارہ درج کریں'}
                    value={pinConfirmInput}
                    onChange={(e) => setPinConfirmInput(e.target.value)}
                    className="w-full text-center tracking-widest text-lg font-mono font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-3 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              )}

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer"
              >
                {needsPinSetup ? (isEn ? 'Set PIN & Unlock' : 'پن مقرر کریں اور کھولیں') : (isEn ? 'Unlock Financials' : 'کوڈ تصدیق کریں (Unlock)')}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* LAN Wi-Fi QR Code Modal */}
      {showLanModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-sm max-h-[92dvh] overflow-y-auto border border-stone-200 dark:border-stone-800 text-center p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-600">
                  <QrCode className="h-5 w-5" />
                </div>
                <h4 className="font-bold text-sm text-stone-900 dark:text-stone-100">
                  {isEn ? 'Mobile Access QR Code' : 'موبائل کیو آر کوڈ'}
                </h4>
              </div>
              <button
                onClick={() => setShowLanModal(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col items-center justify-center p-4 bg-stone-50 dark:bg-stone-800 rounded-2xl border border-stone-200 dark:border-stone-700">
              {lanQrUrl ? (
                <img loading="lazy" decoding="async" src={lanQrUrl} alt="LAN QR Code" className="w-48 h-48 rounded-xl shadow-xs" />
              ) : (
                <div className="w-48 h-48 flex items-center justify-center text-xs text-stone-400">Loading...</div>
              )}
              <span className="text-[11px] text-stone-500 dark:text-stone-400 mt-2 font-medium">
                {isEn ? 'Scan with phone camera connected to same Wi-Fi' : 'موبائل کیمرے سے اسکین کریں'}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-stone-100 dark:bg-stone-800 text-xs font-mono font-bold text-cyan-700 dark:text-cyan-300">
              {lanUrl}
            </div>

            <button
              type="button"
              onClick={() => setShowLanModal(false)}
              className="w-full py-2.5 rounded-xl bg-[#0A6B63] hover:bg-[#085750] text-white font-bold text-xs cursor-pointer"
            >
              {isEn ? 'Close' : 'ٹھیک ہے، بند کریں'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
