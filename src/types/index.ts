export type InstituteMode = 'school' | 'madrasa' | 'hybrid';

export type Role = 'admin' | 'principal' | 'teacher' | 'student' | 'parent' | 'accountant';

export interface User {
  id: number;
  username: string;
  password?: string;
  /** Salted hash (s256i) of the staff quick-login PIN; never plaintext. */
  pinHash?: string;
  role: Role;
  fullName: string;
  fullNameUrdu?: string;
  title?: string;
  photoPath?: string;
  phone?: string;
  teacherId?: number;
  studentId?: number;
  /** Tenant slug stamped on the session record at login (session scoping). */
  tenantSlug?: string;
  /** Session issue time (ms epoch); sessions expire 12h after issue. */
  sessionIssuedAt?: number;
  twoFactorEnabled?: boolean;
  twoFactorSecret?: string;
  twoFactorBackupCode?: string;
  /** Seeded/default accounts must set a new password at first login. */
  mustChangePassword?: boolean;
}

export type StudentStatus = 'Regular' | 'New' | 'FeeDue' | 'Graduated' | 'LeftMadrasa';
export type ConcessionReason = 'Yateem' | 'Mazoor/Disabled' | 'Ghareeb' | 'Other';

export interface Student {
  id: number;
  admissionNo: string;
  fullName: string;
  fullNameUrdu?: string;
  fatherName: string;
  fatherNameUrdu?: string;
  dob?: string;
  gender?: 'Male' | 'Female';
  cnicFormB?: string;
  photoPath?: string;
  classId?: number;
  admissionDate: string;
  address?: string;
  phone?: string;
  guardianPhone?: string;
  whatsapp?: string;
  guardianFingerprintPath?: string;
  bloodGroup?: string;
  prevMadrasa?: string;
  monthlyFee: number;
  feeConcessionPct: number;
  feeConcessionReason?: string;
  status: StudentStatus;
  notes?: string;
  portalPin?: string;
  campusId?: string;
  password?: string;
  className?: string;
  rollNumber?: string;
  advanceCredit?: number;
  familyGroupId?: string;
}

export interface Teacher {
  id: number;
  userId: number;
  employeeNo: string;
  fullName: string;
  fullNameUrdu?: string;
  cnic?: string;
  designation?: string;
  subjectSpecialty?: string;
  qualification?: string;
  joiningDate: string;
  monthlySalary: number;
  contractType?: 'Permanent' | 'Contract' | 'Visiting';
  bankAccount?: string;
  phone?: string;
  address?: string;
  emergencyContact?: string;
  status: 'Active' | 'OnLeave' | 'Resigned';
  username?: string;
  password?: string;
  /** Salted hash (s256i) of the staff quick-login PIN; never plaintext. */
  pinHash?: string;
  assignedClassId?: number;
  assignedClassIds?: number[];
  bloodGroup?: string;
  photoPath?: string;
  campusId?: string;
  subjectsTaught?: string[];
  twoFactorEnabled?: boolean;
  twoFactorSecret?: string;
  twoFactorBackupCode?: string;
}

export interface ClassItem {
  id: number;
  name: string;
  nameUrdu?: string;
  department?: string;
  teacherId?: number;
  teacherName?: string;
  feeAmount: number;
  capacity: number;
  schedule?: string;
  isActive: boolean;
  section?: string;
  campusId?: string;
}

export interface Campus {
  id: string;
  name: string;
  nameUrdu?: string;
  address?: string;
  phone?: string;
  isActive: boolean;
}

export type AttendanceStatus = 'Present' | 'Absent' | 'Late' | 'Leave';

export interface AttendanceRecord {
  id: number;
  studentId: number;
  classId: number;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  lateMinutes?: number;
  note?: string;
  markedBy?: number;
  markedByName?: string;
}

export interface StudentProgress {
  id: number;
  studentId: number;
  teacherId?: number;
  teacherName?: string;
  reportDate: string;
  rating: number; // 1..5
  behaviour: 'Excellent' | 'Good' | 'Average' | 'Needs Work';
  sabaq?: string;
  sabqi?: string;
  manzil?: string;
  progressText: string;
}

export interface StudentFee {
  id: number;
  studentId: number;
  studentName?: string;
  admissionNo?: string;
  periodYear: number;
  periodMonth: number;
  monthlyFee: number;
  concessionPct: number;
  concessionReason?: string;
  netDue?: number;
  previouslyPaid?: number;
  remainingBalance?: number;
  /** Advance wallet credit consumed by this payment (numeric source of truth). */
  creditApplied?: number;
  /** Overpayment from this payment deposited into the advance wallet. */
  advanceDeposited?: number;
  /** Late fine (Rs) that was due for the period when this payment was made (Round-15 D6). */
  lateFine?: number;
  /** Portion of amountPaid allocated to settling the late fine (excluded from tuition-paid math). */
  lateFinePaid?: number;
  /** Transport fee billed for the period when this payment was made. */
  transportFee?: number;
  /** Portion of this payment (cash + credit) settling transport (tuition→transport→fine order). */
  transportPaid?: number;
  /** Portion of this payment (cash + credit) settling tuition. */
  tuitionPaid?: number;
  /** Total late fine assessed for the period up to this payment (freeze point). */
  lateFineAssessed?: number;
  amountPaid: number;
  dueDate?: string;
  paymentDate?: string;
  paymentMethod?: 'Cash' | 'Bank Transfer' | 'Online';
  receiptNo: string;
  notes?: string;
  collectedByTeacherId?: number;
  collectedByTeacherName?: string;
  handoverStatus?: 'pending_with_teacher' | 'deposited_to_admin';
  handoverDate?: string;
}

export interface Transaction {
  id: number;
  type: 'Income' | 'Expense';
  category: string;
  amount: number;
  date: string; // YYYY-MM-DD
  description?: string;
  partyName?: string;
  receiptNo?: string;
  recordedBy?: number;
}

export interface Salary {
  id: number;
  teacherId: number;
  teacherName?: string;
  employeeNo?: string;
  periodYear: number;
  periodMonth: number;
  basic: number;
  allowances: number;
  deductions: number;
  /** Advance salary recovered this month (deducted from net). */
  advanceDeduction?: number;
  netAmount: number;
  isPaid: boolean;
  paymentDate?: string;
  paymentMethod?: string;
  slipNo: string;
  notes?: string;
}

export interface SubjectDefinition {
  name: string;
  nameUrdu?: string;
  maxMarks: number;
}

export interface SubjectMark {
  subject: string;
  obtained: number;
  maxMarks: number;
}

export interface Exam {
  id: number;
  name: string;
  nameUrdu?: string;
  classId?: number;
  className?: string;
  examType: 'Monthly' | 'MidTerm' | 'Final' | 'Surprise';
  examMode?: 'oral_written' | 'subject_based';
  subjects?: SubjectDefinition[];
  oralMax: number;
  writtenMax: number;
  totalMax: number;
  examDate?: string;
  status: 'Scheduled' | 'Ongoing' | 'Completed' | 'Cancelled';
}

export interface Result {
  id: number;
  examId: number;
  studentId: number;
  studentName?: string;
  admissionNo?: string;
  oralMarks: number;
  writtenMarks: number;
  totalMarks: number;
  percentage?: number;
  position?: number;
  subjectMarks?: SubjectMark[];
  grade: string;
  remarks?: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: string;
  details: string;
  actor?: string;
}

export interface MadrasaSettings {
  schoolNameEn?: string;
  schoolNameUr?: string;
  madrasaNameEn: string;
  madrasaNameUr: string;
  principalNameEn?: string;
  dmcPrincipalSignatureName?: string;
  dmcExamInChargeSignatureName?: string;
  principalNameUr?: string;
  founderEn: string;
  founderUr: string;
  address: string;
  addressUr: string;
  uiLanguage: 'ur' | 'ps' | 'ar' | 'en';
  phonePrimary: string;
  phoneSecondary: string;
  academicYear: string;
  currency: string;
  darkMode: boolean;
  financialPin: string;
  instituteMode: InstituteMode;
  enableMadrasaFeatures?: boolean;
  registrationNo?: string;
  email?: string;
  logoUrl?: string;
  /** Logo display scale % (50–200, default 100) for challan/ID/portal. */
  logoScale?: number;
  /** Slip (challan/receipt/ID) header mode: logo | name | logo_name | custom_image. */
  slipHeaderMode?: 'logo' | 'name' | 'logo_name' | 'custom_image';
  /** Custom slip-header image (data URL, downscaled to max 1024px). */
  slipHeaderImageUrl?: string;
  /** Custom header image scale % (50–300, default 100). */
  slipHeaderImageScale?: number;
  /** School-name font scale % on slips (100–300, default 100). */
  slipHeaderNameScale?: number;
  /** School name bold on slips (default true). */
  slipHeaderNameBold?: boolean;
  /** Slip header alignment (default center). */
  slipHeaderAlign?: 'left' | 'center' | 'right';
  /** Sidebar background mode: default art | custom image | logo | brand name | none. */
  sidebarBgMode?: 'default' | 'custom' | 'logo' | 'brand' | 'none';
  /** User-added income/expense categories (inline "+ Add New Category"). */
  customAccountCategories?: string[];
  /** User-added store product categories (inline "+ Add Category"). */
  customStoreCategories?: string[];
  /** Custom sidebar background image (data URL, downscaled to max 1024px wide). */
  sidebarBgImageUrl?: string;
  /** Sidebar background visibility % (0–100, default 100). */
  sidebarBgVisibility?: number;
  enablePosStore?: boolean;
  enableTimetable?: boolean;
  enableHifzDiary?: boolean;
  enableBankChallan?: boolean;
  enableThermalSlip?: boolean;
  lanSyncEnabled?: boolean;
  lanSyncPin?: string;
  twoFactorAdminRequired?: boolean;
  twoFactorAdminSecret?: string;
  twoFactorAdminBackupCode?: string;
  enableDonations?: boolean;
  loginBannerUrl?: string;
  loginTitleEn?: string;
  loginTitleUr?: string;
  loginSubtitleEn?: string;
  loginSubtitleUr?: string;
  loginThemeColor?: string;
  loginHeroPreset?: 'emerald' | 'royal_blue' | 'indigo' | 'amber_gold' | 'crimson' | 'custom';
  loginShowFooterContact?: boolean;
  dmcTheme?: 'gold_luxury' | 'academic_navy' | 'classic_emerald' | 'modern_minimal';
  dmcShowQrCode?: boolean;
  dmcShowPosition?: boolean;
  dmcShowAttendance?: boolean;
  dmcShowGradingScale?: boolean;
  dmcShowSignatures?: boolean;
  dmcShowRemarks?: boolean;
  dmcHeaderNote?: string;
  dmcFooterNote?: string;
  currencyCode?: string;
  currencySymbol?: string;
  currencyPosition?: 'prefix' | 'suffix';
  currencyDecimalPlaces?: number;
  countryPreset?: string;
  taxEnabled?: boolean;
  taxName?: string;
  taxRate?: number;
  taxRegistrationNo?: string;
  dateFormat?: 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'MM/DD/YYYY';
  // Student ID Card Configuration & Designer
  studentCardTheme?: 'navy_gold' | 'emerald_classic' | 'crimson_luxury' | 'royal_purple' | 'slate_modern';
  studentCardOrientation?: 'vertical' | 'horizontal';
  studentCardShowPhoto?: boolean;
  studentCardShowBarcode?: boolean;
  studentCardShowBloodGroup?: boolean;
  studentCardShowEmergencyPhone?: boolean;
  studentCardShowSignature?: boolean;
  studentCardValiditySession?: string;
  studentCardEmergencyText?: string;
  studentCardReturnAddress?: string;
  // Teacher / Faculty ID Card Configuration & Designer
  teacherCardTheme?: 'navy_executive' | 'emerald_pro' | 'ruby_burgundy' | 'indigo_tech' | 'cyber_amber';
  teacherCardOrientation?: 'vertical' | 'horizontal';
  teacherCardShowPhoto?: boolean;
  teacherCardShowChip?: boolean;
  teacherCardShowQr?: boolean;
  teacherCardShowBloodGroup?: boolean;
  teacherCardShowJoiningDate?: boolean;
  teacherCardShowSignature?: boolean;
  teacherCardTitleUrdu?: string;
  teacherCardTermsText?: string;
  schoolAddress?: string;
  phone?: string;
  // AI Assistant & Speech Synthesis Configuration
  enableAiAssistant?: boolean;
  enableAiTopbarButton?: boolean;
  aiVoiceLanguage?: 'auto' | 'ur' | 'en';
  aiVoiceGender?: 'female' | 'male' | 'natural';
  aiSpeechRate?: number;
  aiAutoSpeak?: boolean;
  aiRoleAccessAdmin?: boolean;
  aiRoleAccessTeacher?: boolean;
  aiRoleAccessStudent?: boolean;
  setupCompleted?: boolean;
  lastAdmissionSeq?: number;
  legacyCleanupDone?: boolean;
  // WhatsApp Cloud API alerts (Meta). The token is a secret: masked in
  // Settings, redacted in backup exports, preserved across cloud pulls.
  waEnabled?: boolean;
  waPhoneNumberId?: string;
  waAccessToken?: string;
  waTemplateName?: string;
  waTemplateLang?: string;
  // Per-event WhatsApp template names (pack defaults fee_reminder /
  // fee_received / student_absent). Blank falls back to waTemplateName.
  waTemplateFeeReminder?: string;
  waTemplateFeeReceived?: string;
  waTemplateStudentAbsent?: string;
  // Auto-send fee_received when a fee collect is saved (default OFF).
  waAutoFeeReceived?: boolean;
}

export interface SchoolNotice {
  id: string;
  title: string;
  titleEn?: string;
  titleUrdu?: string;
  content: string;
  contentEn?: string;
  contentUrdu?: string;
  date: string;
  priority: 'high' | 'normal' | 'low' | 'urgent' | 'medium';
  category: 'exam' | 'holiday' | 'event' | 'general' | 'urgent';
  targetAudience?: string;
  author?: string;
}

export interface SyllabusTopic {
  id: string;
  classId: number;
  className?: string;
  subject: string;
  teacherId?: number;
  teacherName?: string;
  title: string;
  chapterNo?: string;
  totalLectures?: number;
  completedLectures?: number;
  status: 'Pending' | 'In Progress' | 'Completed';
  targetCompletionDate?: string;
  notes?: string;
}

export interface TimetablePeriod {
  id: string;
  classId: number;
  className?: string;
  subjectName: string;
  teacherId: number;
  teacherName: string;
  dayOfWeek: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';
  periodNumber: number; // 1 to 8
  startTime: string; // e.g. "08:00 AM"
  endTime: string;   // e.g. "08:45 AM"
  roomNo: string;    // e.g. "Room 101", "Hifz Hall A"
}

export interface StoreProduct {
  id: string;
  name: string;
  nameUrdu?: string;
  category: string;
  barcode: string;
  salePrice: number;
  costPrice: number;
  stockQty: number;
  variants?: { size?: string; color?: string; barcode?: string; price?: number; stock?: number }[];
  bundleItems?: { name: string; qty: number }[];
  image?: string;
}

export interface StoreCartItem {
  product: StoreProduct;
  qty: number;
  selectedVariant?: { size?: string; color?: string; price?: number };
}

export interface StoreSale {
  id: string;
  receiptNo: string;
  items: {
    productId: string;
    productName: string;
    category: string;
    qty: number;
    unitPrice: number;
    total: number;
    variant?: string;
  }[];
  subtotal: number;
  discount: number;
  totalAmount: number;
  paymentMethod: 'Cash' | 'StudentAccount' | 'BankTransfer' | 'EasyPaisa';
  studentId?: number;
  studentName?: string;
  timestamp: string;
  cashierName: string;
}

export interface CampusNotice {
  id: string;
  title: string;
  content: string;
  date: string;
  targetAudience: 'All' | 'Teachers' | 'Students' | 'Parents';
  priority: 'Normal' | 'Urgent';
}

export interface ChallanConfig {
  bankName: string;
  accountTitle: string;
  accountNumber: string;
  branchCode: string;
  instructionsUrdu: string;
  instructionsEnglish: string;
  dueDayOfMonth: number;
  lateFeeFinePerDay: number;
  showSiblingDiscount: boolean;
}

export interface HomeworkDiaryEntry {
  id: string;
  classId: number;
  className?: string;
  subject?: string;
  subjectName?: string;
  teacherId?: number;
  teacherName?: string;
  date?: string;
  dateAssigned?: string;
  chapterTopic?: string;
  homeworkText: string;
  homeworkTextUrdu?: string;
  submissionDate?: string;
  status?: 'Assigned' | 'Submitted' | 'Checked';
}

export interface ExamDatesheetItem {
  id: string;
  examId: number;
  classId: number;
  className?: string;
  subject?: string;
  subjectName?: string;
  syllabusCoverage?: string;
  examDate: string;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  roomNo: string;
  invigilatorName?: string;
}

export interface StudentCertificate {
  id: string;
  certificateNo: string;
  type: string;
  studentId?: number;
  studentName: string;
  studentNameUrdu?: string;
  fatherName: string;
  fatherNameUrdu?: string;
  admissionNo: string;
  className: string;
  issueDate: string;
  conduct?: string;
  remarks: string;
  remarksUrdu?: string;
  qrCodeText?: string;
  // Extended custom design & content attributes:
  docLanguage?: 'auto' | 'ur' | 'en' | 'bilingual';
  themeColor?: 'gold' | 'emerald' | 'navy' | 'burgundy' | 'slate';
  borderStyle?: 'luxury' | 'royal' | 'academic' | 'modern';
  fontFamily?: 'nastaliq' | 'ruqaa' | 'diwani' | 'naskh' | 'kufi' | 'imperial' | 'modern';
  paperOrientation?: 'portrait' | 'landscape' | 'widescreen' | 'compact';
  watermarkOpacity?: number;
  instituteName?: string;
  instituteNameUrdu?: string;
  instituteAddress?: string;
  institutePhone?: string;
  logoUrl?: string;
  showLogo?: boolean;
  showWatermark?: boolean;
  showSeal?: boolean;
  signatory1?: string;
  signatory2?: string;
  signatory3?: string;
  // Specific for Gate Pass:
  departureTime?: string;
  leaveReason?: string;
  leaveReasonUrdu?: string;
  authorizedPerson?: string;
  guardianPhone?: string;
  gateExitStatus?: string;
  // Specific for Experience Certificate:
  designation?: string;
  department?: string;
  periodFrom?: string;
  periodTo?: string;
  // Specific for DMC / Results:
  examTitle?: string;
  marksData?: { subject: string; subjectUrdu?: string; totalMarks: number; obtainedMarks: number; grade?: string; remarks?: string }[];
  totalMarks?: number;
  obtainedMarks?: number;
  percentage?: number;
  grade?: string;
  position?: string;
  // Specific for Student ID:
  bloodGroup?: string;
  emergencyContact?: string;
  dob?: string;
  validUntil?: string;
  photoUrl?: string;
  // Specific for SLC dues clearance (Group C): computed from fee records
  // at issue time; undefined on legacy certificates (print stays neutral).
  duesCleared?: boolean;
  duesAmount?: number;
}


export interface SmsAlertRecord {
  id: string;
  recipientName: string;
  recipientPhone?: string;
  phone?: string;
  recipientType?: string;
  type: string;
  message?: string;
  messageEn?: string;
  messageUrdu?: string;
  sentAt: string;
  status: 'Sent' | 'Delivered' | 'Failed' | 'Queued';
  costPkr?: number;
}

export interface FamilyGroup {
  familyId: string;
  guardianName: string;
  guardianPhone: string;
  guardianCnic?: string;
  students: Student[];
  totalMonthlyFee: number;
  totalConcessionPct: number;
  netPayableFee: number;
}

export interface ServerStatusInfo {
  serverName: string;
  status: 'Online' | 'Offline' | 'Syncing';
  latencyMs: number;
  lastBackupTime: string;
  activeDatabaseSize: string;
  cloudSyncUrl: string;
  pwaOfflineReady: boolean;
  sslSecure: boolean;
}

export interface TransportRoute {
  id: string;
  routeName: string;
  routeNameUrdu?: string;
  vehicleNo: string;
  driverName: string;
  driverPhone: string;
  monthlyFee: number;
  capacity: number;
  stops: string[];
  isActive: boolean;
}

export interface TransportEnrollment {
  id: string;
  studentId: number;
  routeId: string;
  stopName: string;
  monthlyFee: number;
  startDate: string;
  isActive: boolean;
}

export interface AcademicPromotionHistory {
  id: string;
  academicYear: string;
  studentId: number;
  studentName?: string;
  fromClassId: number;
  toClassId: number;
  status: 'Promoted' | 'Retained' | 'Graduated';
  promotedAt: string;
  promotedBy?: string;
  remarks?: string;
  /** Outstanding arrears (Rs) carried into the new session at promotion time. */
  arrearsCarried?: number;
  /** Latest exam percentage that drove the promotion decision. */
  examPct?: number;
}

/** Arrears snapshot recorded when a student is promoted/retained/graduated. */
export interface FeeArrearsCarryForward {
  id: string;
  studentId: number;
  studentName?: string;
  academicYear: string;
  fromClassId: number;
  toClassId: number;
  amount: number;
  recordedAt: string;
  /** Set when the carried arrears are fully settled in the new session. */
  settledAt?: string;
}


