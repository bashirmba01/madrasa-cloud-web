export type Language = 'ur' | 'ps' | 'ar' | 'en' | 'ru';

export interface LanguageMeta {
  code: Language;
  label: string;
  native: string;
  dir: 'rtl' | 'ltr';
}

export const LANGUAGES: LanguageMeta[] = [
  { code: 'ur', label: 'Urdu', native: 'اردو', dir: 'rtl' },
  { code: 'ps', label: 'Pashto', native: 'پښتو', dir: 'rtl' },
  { code: 'ar', label: 'Arabic', native: 'العربية', dir: 'rtl' },
  { code: 'en', label: 'English', native: 'English', dir: 'ltr' },
  { code: 'ru', label: 'Roman Urdu', native: 'Roman Urdu', dir: 'ltr' },
];

export const TRANSLATIONS: Record<string, Partial<Record<Language, string>>> = {
  // Navigation & Core Menu
  Dashboard: { ur: 'ڈیش بورڈ', ps: 'ډشبورډ', ar: 'لوحة التحكم', en: 'Dashboard' },
  Students: { ur: 'طلباء و طالبات', ps: 'زده‌کوونکي', ar: 'الطلاب والطالبات', en: 'Students' },
  Teachers: { ur: 'اساتذہ و معلمات', ps: 'استاذان', ar: 'المعلمون والمعلمات', en: 'Teachers' },
  Classes: { ur: 'کلاسز و درجات', ps: 'ټولګي او درجې', ar: 'الصفوف والمراحل', en: 'Classes' },
  Attendance: { ur: 'روزانہ حاضری', ps: 'ورځنۍ حاضري', ar: 'الحضور اليومي', en: 'Attendance' },
  Exams: { ur: 'امتحانات و نتائج', ps: 'ازموینې او پایلې', ar: 'الامتحانات والنتائج', en: 'Exams & Results' },
  Fees: { ur: 'فیس انتظام', ps: 'د فیس مدیریت', ar: 'إدارة الرسوم', en: 'Student Fees' },
  Accounts: { ur: 'آمدنی و اخراجات', ps: 'عاید او مصرف', ar: 'الإيرادات والمصروفات', en: 'Income & Expense' },
  Salaries: { ur: 'اساتذہ تنخواہ', ps: 'د استاذانو تنخواګانې', ar: 'رواتب المعلمين', en: 'Teacher Salary' },
  Reports: { ur: 'رپورٹس سینٹر', ps: 'د راپورونو مرکز', ar: 'مركز التقارير', en: 'Reports Center' },
  Settings: { ur: 'تنظیمات و ترتیبات', ps: 'تنظیمات او امستنې', ar: 'الإعدادات والتهيئة', en: 'Settings' },

  // Sidebar Sections
  SectionMain: { ur: 'بنیادی مینیو', ps: 'اصلي مینو', ar: 'القائمة الرئيسية', en: 'Main Navigation' },
  SectionAcademics: { ur: 'تعلیم و تدریس', ps: 'ښوونه او روزنه', ar: 'التعليم والتدريس', en: 'Academics' },
  SectionFinance: { ur: 'مالیات و نظامت', ps: 'مالي او اداري چارې', ar: 'المالية والإدارة', en: 'Finance & System' },
  SectionTeacher: { ur: 'استاد پورٹل', ps: 'د استاذ مینو', ar: 'بوابة المعلم', en: 'Teacher Menu' },
  SwitchTeacher: { ur: 'استاد پر جائیں', ps: 'استاذ ته اوښتل', ar: 'التبديل إلى المعلم', en: 'Switch to Teacher' },
  SwitchAdmin: { ur: 'ایڈمن پر جائیں', ps: 'اډمن ته اوښتل', ar: 'التبديل إلى المدير', en: 'Switch to Admin' },
  CloudSyncActive: { ur: 'کلاؤڈ ہم آہنگ ہے', ps: 'کلاوډ همغږی دی', ar: 'المزامنة السحابية نشطة', en: 'Cloud Sync Active' },
  ProVersion: { ur: 'ورژن 3.0 کلاؤڈ ساس', ps: 'نسخه ۳.۰ کلاوډ', ar: 'الإصدار 3.0 السحابي', en: 'v3.0 Cloud SaaS' },

  // Daily summary (Roz ka Hisab)
  RozKaHisab: { ur: 'روز کا حساب', ps: 'ورځنی حساب', ar: 'حساب اليوم', en: "Today's Summary" },
  AajWasooli: { ur: 'آج کی وصولی', ps: 'د نن ورځې راټولول', ar: 'تحصيل اليوم', en: "Collected Today" },
  BaqiRaqam: { ur: 'باقی رقم', ps: 'پاتې اندازه', ar: 'المبلغ المتبقي', en: 'Amount Due' },
  HazriSharh: { ur: 'حاضری کی شرح', ps: 'د حاضري کچه', ar: 'نسبة الحضور', en: 'Attendance Rate' },

  // Teacher Workspace
  MyDashboard: { ur: 'میرا ڈیش بورڈ', ps: 'زما ډشبورډ', ar: 'لوحتي', en: 'My Dashboard' },
  MyStudents: { ur: 'میرے طلباء', ps: 'زما زده‌کوونکي', ar: 'طلابي', en: 'My Students' },
  MarkAttendance: { ur: 'حاضری لگائیں', ps: 'حاضري ثبتول', ar: 'تسجيل الحضور', en: 'Mark Attendance' },
  SabaqEntry: { ur: 'سبق و منزل اندراج', ps: 'د سبق او منزل ثبت', ar: 'تسجيل الحفظ والمراجعة', en: 'Hifz Sabaq Entry' },
  MarksEntry: { ur: 'نمبر اندراج', ps: 'د نمرو ثبت', ar: 'إدخال الدرجات', en: 'Marks Entry' },
  ClassResults: { ur: 'کلاس نتائج', ps: 'د ټولګي پایلې', ar: 'نتائج الصف', en: 'Class Results' },

  // General Actions
  Save: { ur: 'محفوظ کریں', ps: 'خوندي کول', ar: 'حفظ', en: 'Save' },
  Cancel: { ur: 'منسوخ کریں', ps: 'لغوه کول', ar: 'إلغاء', en: 'Cancel' },
  Add: { ur: 'نیا شامل کریں', ps: 'نوی زیاتول', ar: 'إضافة جديد', en: 'Add New' },
  Edit: { ur: 'ترمیم', ps: 'سمول', ar: 'تعديل', en: 'Edit' },
  Delete: { ur: 'حذف کریں', ps: 'ړنګول', ar: 'حذف', en: 'Delete' },
  Search: { ur: 'تلاش کریں...', ps: 'لټون وکړئ...', ar: 'بحث...', en: 'Search...' },
  Filter: { ur: 'فلٹر', ps: 'فلټر', ar: 'تصفية', en: 'Filter' },
  Print: { ur: 'پرنٹ کریں', ps: 'چاپ کړئ', ar: 'طباعة', en: 'Print' },
  DownloadPDF: { ur: 'ڈاؤن لوڈ PDF', ps: 'PDF ډاونلوډ', ar: 'تحميل PDF', en: 'Download PDF' },
  SendWhatsApp: { ur: 'WhatsApp بھیجیں', ps: 'واټساپ واستوئ', ar: 'إرسال واتساب', en: 'Send WhatsApp' },
  Refresh: { ur: 'تازہ کریں', ps: 'تازه کول', ar: 'تحديث', en: 'Refresh' },
  Logout: { ur: 'لاگ آؤٹ', ps: 'وتل', ar: 'تسجيل الخروج', en: 'Logout' },
  ThemeToggle: { ur: 'تھیم تبدیل کریں', ps: 'د ښکارنې بدلون', ar: 'تبديل المظهر', en: 'Toggle Theme' },
  Close: { ur: 'بند کریں', ps: 'بندول', ar: 'إغلاق', en: 'Close' },
  Actions: { ur: 'کارروائی', ps: 'کړنې', ar: 'الإجراءات', en: 'Actions' },
  Status: { ur: 'حالت', ps: 'حالت', ar: 'الحالة', en: 'Status' },
  All: { ur: 'تمام', ps: 'ټول', ar: 'الكل', en: 'All' },

  // KPIs
  TotalStudents: { ur: 'کل طلباء و طالبات', ps: 'ټول زده‌کوونکي', ar: 'إجمالي الطلاب', en: 'Total Students' },
  TotalTeachers: { ur: 'اساتذہ کی تعداد', ps: 'د استاذانو شمېر', ar: 'هيئة التدريس', en: 'Teaching Staff' },
  TodayAttendance: { ur: 'آج کی حاضری', ps: 'د نن ورځې حاضري', ar: 'حضور اليوم', en: "Today's Attendance" },
  MonthlyFeeCollected: { ur: 'اس ماہ وصول شدہ فیس', ps: 'د دې میاشتې راټول شوی فیس', ar: 'رسوم الشهر المحصلة', en: 'Monthly Fee Collected' },
  PendingFees: { ur: 'بقایا فیس', ps: 'پاتې فیس', ar: 'الرسوم المتأخرة', en: 'Pending Fees' },
  NetBalance: { ur: 'خالص کیش بیلنس', ps: 'خالص نغدي پاتې', ar: 'الرصيد الصافي', en: 'Net Cash Balance' },

  // Hifz Specific
  Sabaq: { ur: 'سبق (نیا سبق)', ps: 'سبق (نوی درس)', ar: 'السبق (الحفظ الجديد)', en: 'Sabaq (New Lesson)' },
  Sabqi: { ur: 'سبقی (حالیہ دہرائی)', ps: 'سبقي (تازه تکرار)', ar: 'السبقي (المراجعة القريبة)', en: 'Sabqi (Recent Revision)' },
  Manzil: { ur: 'منزل (پچھلے پارے)', ps: 'منزل (تیر سپارې)', ar: 'المنزل (المراجعة الكبرى)', en: 'Manzil (Cumulative Revision)' },
  Behaviour: { ur: 'کردار و اخلاق', ps: 'سلوک او اخلاق', ar: 'السلوك والأخلاق', en: 'Behaviour & Conduct' },
  Rating: { ur: 'کارکردگی ریٹنگ', ps: 'د کارکردګۍ درجه', ar: 'تقييم الأداء', en: 'Performance Rating' },
  Para: { ur: 'پارہ / سپارہ', ps: 'سپاره', ar: 'الجزء', en: 'Juz / Para' },
  Surah: { ur: 'سورت', ps: 'سورت', ar: 'السورة', en: 'Surah' },
  Ayat: { ur: 'آیات', ps: 'ایتونه', ar: 'الآيات', en: 'Ayat' },

  // Attendance Statuses
  Present: { ur: 'حاضر', ps: 'حاضر', ar: 'حاضر', en: 'Present' },
  Absent: { ur: 'غیر حاضر', ps: 'غیرحاضر', ar: 'غائب', en: 'Absent' },
  Late: { ur: 'دیر سے', ps: 'ناوخته', ar: 'متأخر', en: 'Late' },
  Leave: { ur: 'رخصت', ps: 'رخصت', ar: 'إجازة', en: 'Leave' },

  // Concessions
  Yateem: { ur: 'یتیم', ps: 'یتیم', ar: 'يتيم', en: 'Orphan (Yateem)' },
  Mazoor: { ur: 'معذور', ps: 'معذور', ar: 'ذوو الاحتياجات', en: 'Disabled (Mazoor)' },
  Ghareeb: { ur: 'مستحق / غریب', ps: 'غریب / مستحق', ar: 'مستحق / فقير', en: 'Underprivileged (Ghareeb)' },
  None: { ur: 'کوئی رعایت نہیں', ps: 'هیڅ رعایت نشته', ar: 'بدون خصم', en: 'Standard / None' },

  // Roles & Panels
  AdminPanel: { ur: 'منتظمِ اعلیٰ (Admin)', ps: 'مدیر اعلیٰ (Admin)', ar: 'الإدارة العامة', en: 'Admin Portal' },
  TeacherPanel: { ur: 'استاد / معلمہ (Teacher)', ps: 'استاذ / ښوونکی', ar: 'بوابة المعلم', en: 'Teacher Portal' },

  // Printable Vouchers & Documents (Bill, PDF, Receipt, Result, Slip)
  AdmissionCardTitle: { ur: 'داخلہ فارم و اسٹوڈنٹ کارڈ', ps: 'د داخلې فورم او زده‌کوونکي کارت', ar: 'استمارة القبول وبطاقة الطالب', en: 'Admission Form & Student Card' },
  FeeVoucherTitle: { ur: 'فیس وصولی رسید واؤچر', ps: 'د فیس د ترلاسه کولو رسید واؤچر', ar: 'سند قبض الرسوم المدرسية', en: 'Fee Collection Receipt Voucher' },
  SalarySlipTitle: { ur: 'تنخواہ سلپ برائے استاذ / ملازم', ps: 'د استاذ / کارکوونکي د تنخوا سلپ', ar: 'قسيمة راتب المعلم / الموظف', en: 'Staff Salary Pay Slip' },
  ResultCardTitle: { ur: 'امتحانی رزلٹ کارڈ و سند', ps: 'د ازموینې د پایلې کارت او سند', ar: 'بطاقة النتائج والشهادة', en: 'Official Examination Result Card' },
  ReceiptNo: { ur: 'رسید نمبر', ps: 'د رسید شمېره', ar: 'رقم السند', en: 'Receipt No' },
  SlipNo: { ur: 'سلپ نمبر', ps: 'د سلپ شمېره', ar: 'رقم القسيمة', en: 'Slip No' },
  Date: { ur: 'تاریخ', ps: 'نېټه', ar: 'التاريخ', en: 'Date' },
  StudentName: { ur: 'طالب علم / طالبہ کا نام', ps: 'د زده‌کوونکي / زده‌کوونکې نوم', ar: 'اسم الطالب / الطالبة', en: 'Student Name' },
  FatherName: { ur: 'ولدیت (والد کا نام)', ps: 'د پلار نوم', ar: 'اسم ولي الأمر', en: "Father's Name" },
  AdmissionNo: { ur: 'داخلہ نمبر', ps: 'د داخلې شمېره', ar: 'رقم القبول', en: 'Admission No' },
  ClassName: { ur: 'کلاس / درجہ', ps: 'ټولګی / درجه', ar: 'الصف / المرحلة', en: 'Class / Grade' },
  RollNo: { ur: 'رول نمبر', ps: 'د حاضري رول نمبر', ar: 'رقم الجلوس', en: 'Roll No' },
  MonthYear: { ur: 'مہینہ و سال', ps: 'میاشت او کال', ar: 'الشهر والسنة', en: 'Month & Year' },
  PaymentMethod: { ur: 'طریقۂ ادائیگی', ps: 'د تادیې لاره', ar: 'طريقة الدفع', en: 'Payment Method' },
  OriginalFee: { ur: 'ماہانہ فیس', ps: 'میاشتنی فیس', ar: 'الرسوم الشهرية المقررة', en: 'Monthly Fee' },
  ConcessionScholarship: { ur: 'رعایت / وظیفہ', ps: 'رعایت / تخفیف', ar: 'الخصم / المنحة الدراسية', en: 'Discount / Concession' },
  PaidAmount: { ur: 'وصول شدہ رقم', ps: 'تادیه شوې پیسې', ar: 'المبلغ المستلم', en: 'Amount Paid' },
  Notes: { ur: 'خصوصی نوٹ', ps: 'ځانګړی نوټ', ar: 'ملاحظات', en: 'Notes' },
  DOB: { ur: 'تاریخ پیدائش', ps: 'د زېږېدو نېټه', ar: 'تاريخ الميلاد', en: 'Date of Birth' },
  CNICFormB: { ur: 'ب فارم / CNIC', ps: 'ب فارم / تذکره', ar: 'الرقم الوطني / شهادة الميلاد', en: 'B-Form / CNIC' },
  ContactPhone: { ur: 'رابطہ نمبر', ps: 'د اړیکې شمېره', ar: 'رقم التواصل', en: 'Contact Phone' },
  BloodGroup: { ur: 'بلڈ گروپ', ps: 'د وینې ګروپ', ar: 'فصيلة الدم', en: 'Blood Group' },
  Address: { ur: 'رہائشی پتہ', ps: 'د اوسیدو پته', ar: 'العنوان السكني', en: 'Residential Address' },
  AcademicYear: { ur: 'تعلیمی سال', ps: 'تعلیمي کال', ar: 'العام الدراسي', en: 'Academic Year' },
  AdmissionCardForYear: { ur: 'داخلہ کارڈ برائے تعلیمی سال', ps: 'د تعلیمي کال د داخلې کارت', ar: 'بطاقة القبول للعام الدراسي', en: 'Admission Card for Academic Year' },
  EmployeeName: { ur: 'استاد / ملازم کا نام', ps: 'د استاذ / کارکوونکي نوم', ar: 'اسم المعلم / الموظف', en: 'Employee / Teacher Name' },
  EmployeeID: { ur: 'ملازمت نمبر (Emp ID)', ps: 'د دندې نمبر (Emp ID)', ar: 'الرقم الوظيفي', en: 'Employee ID' },
  BasicPay: { ur: 'بنیادی تنخواہ (Basic Pay)', ps: 'اساسي تنخوا', ar: 'الراتب الأساسي', en: 'Basic Pay' },
  Allowances: { ur: 'الاؤنسز / مراعات (Allowances)', ps: 'الاؤنسونه او امتیازات', ar: 'البدلات والمكافآت', en: 'Allowances' },
  Deductions: { ur: 'کٹوتیاں (Deductions)', ps: 'وضع کول / کټوتې', ar: 'الخصومات', en: 'Deductions' },
  NetAmountPaid: { ur: 'خالص ادا شدہ تنخواہ (Net Amount)', ps: 'خالصه ورکړل شوې تنخوا', ar: 'صافي الراتب المستلم', en: 'Net Paid Salary' },
  ExamTitle: { ur: 'امتحان', ps: 'ازموینه', ar: 'الاختبار', en: 'Examination' },
  ExamDepartment: { ur: 'امتحانی شعبہ', ps: 'د ازموینې څانګه', ar: 'القسم / المادة', en: 'Exam Section' },
  TotalMarksHeader: { ur: 'کل نمبرات', ps: 'ټولې نمرې', ar: 'الدرجة العظمى', en: 'Total Marks' },
  ObtainedMarksHeader: { ur: 'حاصل کردہ نمبرات', ps: 'اخیستل شوې نمرې', ar: 'الدرجة المحصلة', en: 'Obtained Marks' },
  OralExam: { ur: 'زبانی امتحان (Oral / Hifz / Tajweed)', ps: 'شفاهي ازموینه (حفظ او تجوید)', ar: 'الاختبار الشفهي (الحفظ والتجويد)', en: 'Oral Exam (Hifz & Tajweed)' },
  WrittenExam: { ur: 'تحریری امتحان (Written)', ps: 'تحریري ازموینه', ar: 'الاختبار التحريري', en: 'Written Exam' },
  CumulativeTotal: { ur: 'مجموعی میزان (Total Marks)', ps: 'ټولګه نمرې (Total Marks)', ar: 'المجموع الإجمالي', en: 'Cumulative Total' },
  GradeResult: { ur: 'درجہ / گریڈ:', ps: 'درجه / ګریډ:', ar: 'التقدير العام:', en: 'Grade / Position:' },
  RemarksResult: { ur: 'کیفیت و ریمارکس:', ps: 'کیفیت او تبصره:', ar: 'الملاحظات والتقييم:', en: 'Remarks / Evaluation:' },
  SignCashier: { ur: 'دستخط کیشیئر / اکاؤنٹنٹ', ps: 'د کیشیر / محاسب لاسلیک', ar: 'توقيع المحاسب', en: 'Cashier / Accountant Signature' },
  SignPrincipal: { ur: 'دستخط و مہر ناظم / مہتمم', ps: 'د ناظم / مهتمم لاسلیک او ټاپه', ar: 'توقيع وختم المدير', en: 'Principal / Director Stamp & Sign' },
  ComputerGeneratedNotice: {
    ur: 'یہ رسید کمپیوٹر سے تیار کردہ ہے اور ادارے کی تصدیق کے بعد قابلِ قبول ہے۔',
    ps: 'دا رسید د کمپیوټر لخوا جوړ شوی او د ادارې تر تایید وروسته د اعتبار وړ دی.',
    ar: 'هذا السند صادر آلياً من النظام ومعتمد بختم الإدارة.',
    en: 'This is a computer-generated document and is valid upon official verification.',
  },
  ContactLabel: { ur: 'رابطہ:', ps: 'اړیکه:', ar: 'للتواصل:', en: 'Contact:' },

  // Payment Methods
  Cash: { ur: 'نقد رقم (Cash)', ps: 'نغدې پیسې (Cash)', ar: 'نقداً', en: 'Cash' },
  BankTransfer: { ur: 'بینک ٹرانسفر', ps: 'بانکي لیږد', ar: 'تحويل بنكي', en: 'Bank Transfer' },
  EasyPaisaJazzCash: { ur: 'ایزی پیسہ / جاز کیش', ps: 'ایزي پیسه / جاز کیش', ar: 'محفظة إلكترونية', en: 'EasyPaisa / JazzCash' },

  // Views & Dashboards
  WelcomeTitle: { ur: 'خوش آمدید! السلام علیکم ورحمۃ اللہ', ps: 'ښه راغلاست! السلام علیکم ورحمة الله', ar: 'أهلاً وسهلاً! السلام عليكم ورحمة الله', en: 'Welcome! Peace & Blessings' },
  AdminSubtitle: { ur: 'ادارے (اسکول و یونیورسٹی) کا تمام تر تعلیمی و مالی ریکارڈ کلاؤڈ پر ریئل ٹائم اپڈیٹ ہو رہا ہے۔', ps: 'د ادارې ټول تعلیمي او مالي ریکارډ په ریښتیني وخت کې په کلاوډ کې ثبت کیږي.', ar: 'يتم تحديث جميع السجلات التعليمية والمالية سحابياً بشكل فوري.', en: 'All educational and financial records are synchronized live in the cloud.' },
  TeacherSubtitle: { ur: 'آپ کے زیرِ نگرانی تفویض کردہ درجات اور طلباء کی روزمرہ تعلیمی کارکردگی۔', ps: 'ستاسو تر څارنې لاندې د سپارل شویو ټولګیو او زده‌کوونکو ورځنی تعلیمي فعالیت.', ar: 'الصفوف والطلاب المكلف بهم ومتابعة الأداء اليومي.', en: 'Your assigned classes, students, and daily academic progress.' },
  NewAdmissionBtn: { ur: '+ نیا داخلہ', ps: '+ نوی داخله', ar: '+ قبول جديد', en: '+ New Admission' },
  TodayAttendanceBtn: { ur: 'آج کی حاضری', ps: 'د نن ورځې حاضري', ar: 'حضور اليوم', en: "Today's Attendance" },
  CollectFeeBtn: { ur: 'فیس وصولی', ps: 'د فیس راټولول', ar: 'تحصيل الرسوم', en: 'Collect Fee' },
  MarkAllPresent: { ur: 'سب کو حاضر لگائیں', ps: 'ټول حاضر کړئ', ar: 'تحضير الجميع', en: 'Mark All Present' },
  SaveAttendance: { ur: 'حاضری محفوظ کریں', ps: 'حاضري خوندي کړئ', ar: 'حفظ الحضور', en: 'Save Attendance' },
  AttendanceSavedSuccess: { ur: 'حاضری کامیابی سے محفوظ ہو گئی!', ps: 'حاضري په بریالیتوب سره خوندي شوه!', ar: 'تم حفظ الحضور بنجاح!', en: 'Attendance saved successfully!' },
  DailyAttendancePortal: { ur: 'روزانہ حاضری پورٹل', ps: 'د ورځنۍ حاضرۍ پورټل', ar: 'بوابة الحضور اليومي', en: 'Daily Attendance Portal' },
  ByQariSummary: { ur: '👥 اساتذہ وار حاضری جائزہ', ps: '👥 د استاذانو له مخې حاضري', ar: '👥 تقرير الحضور حسب المعلم', en: '👥 By Teacher Summary' },
  ClassRegisterSheet: { ur: '📋 کلاس وار تفصیلی رجسٹر', ps: '📋 د ټولګي مفصل راجستر', ar: '📋 سجل الصف التفصيلي', en: '📋 Class Register Sheet' },

  // Attendance Portal Details
  AttendanceAdminDesc: {
    ur: 'تمام اساتذہ اور قراء کرام کی کلاس وار حاضری رپورٹ، حاضر و غیر حاضر طلباء کی تعداد',
    ps: 'د ټولو استاذانو او قاري صاحبانو د ټولګي له مخې د حاضرۍ راپور، حاضر او غیر حاضر زده‌کوونکي',
    ar: 'تقرير حضور الطلاب حسب الصفوف والمعلمين، وإحصاءات الحاضرين والغائبين',
    en: 'Class-wise attendance report for all teachers with present and absent student counts',
  },
  AttendanceTeacherDesc: {
    ur: 'محترم قاری صاحب! اپنے تفویض کردہ درجات کی حاضری لگائیں',
    ps: 'محترم قاري صاحب! خپلو سپارل شویو ټولګیو حاضري وټاکئ',
    ar: 'فضيلة المعلم! يرجى تسجيل حضور الصفوف المسندة إليك',
    en: 'Respected Teacher! Please record attendance for your assigned classes',
  },
  SearchTeacherClass: {
    ur: 'قاری کا نام، کلاس، یا موبائل نمبر درج کریں...',
    ps: 'د قاري نوم، ټولګی، یا ټلیفون شمېره ولیکئ...',
    ar: 'ابحث باسم المعلم، الصف، أو رقم الهاتف...',
    en: 'Search by teacher name, class, or phone...',
  },
  AttendanceDate: {
    ur: 'تاریخ حاضری',
    ps: 'د حاضرۍ نېټه',
    ar: 'تاريخ التحضير',
    en: 'Attendance Date',
  },
  TotalStaffTeachers: {
    ur: 'کل اساتذہ و معلمات',
    ps: 'ټول استاذان او ښوونکي',
    ar: 'إجمالي هيئة التدريس',
    en: 'Total Teaching Staff',
  },
  StaffTeachingBadge: {
    ur: 'عملہ برائے تدریس',
    ps: 'تدریسي عمله',
    ar: 'الكادر التدريسي',
    en: 'Teaching Faculty',
  },
  AttendanceMarked: {
    ur: 'حاضری درج شدہ',
    ps: 'حاضري ثبت شوه',
    ar: 'تم تسجيل الحضور',
    en: 'Attendance Marked',
  },
  AttendancePending: {
    ur: 'حاضری باقی ہے',
    ps: 'حاضري پاتې ده',
    ar: 'بانتظار التسجيل',
    en: 'Attendance Pending',
  },
  TotalPresentStudents: {
    ur: 'کل حاضر طلبہ',
    ps: 'ټول حاضر زده‌کوونکي',
    ar: 'إجمالي الحاضرين',
    en: 'Total Present',
  },
  TotalAbsentStudents: {
    ur: 'کل غیر حاضر طلبہ',
    ps: 'ټول غير حاضر زده‌کوونکي',
    ar: 'إجمالي الغائبين',
    en: 'Total Absent',
  },
  AttendanceRate: {
    ur: 'تناسب حاضری',
    ps: 'د حاضرۍ فیصدي',
    ar: 'نسبة الحضور',
    en: 'Attendance Rate',
  },
  TeacherReportTitle: {
    ur: 'اساتذہ و قراء کرام کی حاضری رپورٹ',
    ps: 'د استاذانو او قاریانو د حاضرۍ راپور',
    ar: 'تقرير حضور المعلمين',
    en: 'Faculty Attendance Overview',
  },
  TeacherReportSubtitle: {
    ur: 'ہر قاری کے زیرِ نگرانی طلباء کے حاضر و غیر حاضر ہونے کی تفصیلی کیفیت',
    ps: 'د هر قاري تر څارنې لاندې د زده‌کوونکو د حاضرۍ تفصيلي حالت',
    ar: 'تفاصيل حضور وغياب الطلاب لكل معلم',
    en: 'Detailed attendance status of students under each teacher',
  },
  NoTeacherFound: {
    ur: 'کوئی استاد یا قاری نہیں ملا۔',
    ps: 'هیڅ استاذ ونه موندل شو.',
    ar: 'لم يتم العثور على أي معلم.',
    en: 'No teacher found.',
  },
  ViewRegister: {
    ur: 'رجسٹر دیکھیں',
    ps: 'راجستر وګورئ',
    ar: 'عرض السجل',
    en: 'View Register',
  },
  BackToSummary: {
    ur: 'واپس اساتذہ خلاصہ',
    ps: 'د استاذانو لنډیز ته بېرته',
    ar: 'العودة لملخص المعلمين',
    en: 'Back to Summary',
  },
  SelectClass: {
    ur: 'کلاس / درجہ منتخب کریں',
    ps: 'ټولګی / درجه وټاکئ',
    ar: 'اختر الصف',
    en: 'Select Class',
  },
  NoStudentsInClass: {
    ur: 'اس کلاس میں فی الحال کوئی طالب علم رجسٹرڈ نہیں ہے۔',
    ps: 'په دې ټولګي کې اوس مهال کوم زده‌کوونکی نه دی ثبت شوی.',
    ar: 'لا يوجد طلاب مسجلون في هذا الصف حالياً.',
    en: 'No students registered in this class currently.',
  },

  // Fees View
  FeesTitle: {
    ur: 'شعبۂ فیس انتظام و رسیدات',
    ps: 'د فیس مدیریت او رسیدونه',
    ar: 'إدارة الرسوم والسندات',
    en: 'Student Fees & Receipts',
  },
  FeesSubtitle: {
    ur: 'ماہانہ فیس کی وصولی، واجبات، کمپیوٹرائزڈ رسیدات اور واٹس ایپ نوٹیفکیشن',
    ps: 'د میاشتني فیس راټولول، پاتې حسابونه، کمپیوټري رسیدونه او واټساپ خبرتیاوې',
    ar: 'تحصيل الرسوم الشهرية، السندات الآلية وإشعارات واتساب',
    en: 'Monthly fee collection, dues, computerized receipts, and WhatsApp alerts',
  },
  TotalCollectedThisMonth: {
    ur: 'منتخب ماہ کی کل وصولی',
    ps: 'د دې میاشتې ټول راټول شوي فیس',
    ar: 'إجمالي المحصل لهذا الشهر',
    en: 'Total Collected This Month',
  },
  ReceiptsCount: {
    ur: 'وصول شدہ رسیدات کی تعداد',
    ps: 'د راټولو شوو رسیدونو شمېر',
    ar: 'عدد السندات الصادرة',
    en: 'Total Receipts Count',
  },
  CollectFeeModalTitle: {
    ur: 'فیس وصولی فارم (نئی رسید)',
    ps: 'د فیس د ترلاسه کولو فورمه (نوی رسید)',
    ar: 'نموذج سند قبض رسوم جديد',
    en: 'Fee Collection Form (New Receipt)',
  },

  // Students View
  StudentsTitle: {
    ur: 'شعبۂ طلباء و طالبات',
    ps: 'د زده‌کوونکو او زده‌کوونکو څانګه',
    ar: 'شؤون الطلاب والطالبات',
    en: 'Students Management',
  },
  StudentsSubtitle: {
    ur: 'تمام زیرِ تعلیم طالبات کے کوائف، رابطہ، تصاویر اور داخلہ فارم',
    ps: 'د ټولو زده‌کوونکو معلومات، اړیکې، عکسونه او د داخلې فورمې',
    ar: 'سجلات الطلاب، بيانات التواصل، الصور واستمارات القبول',
    en: 'Student profiles, contact numbers, photos, and admission records',
  },
  PhotoAndStudent: {
    ur: 'تصویر و طالب علم',
    ps: 'عکس او زده‌کوونکی',
    ar: 'الصورة والطالب',
    en: 'Photo & Student',
  },
  StudentStatusRegular: {
    ur: 'باقاعدہ',
    ps: 'منظم / باقاعده',
    ar: 'منتظم',
    en: 'Regular',
  },
  StudentStatusNew: {
    ur: 'نیا داخلہ',
    ps: 'نوی داخله',
    ar: 'مستجد',
    en: 'New',
  },
  StudentStatusFeeDue: {
    ur: 'فیس واجب الادا',
    ps: 'د فیس پاتې',
    ar: 'مستحق الرسوم',
    en: 'Fee Due',
  },
  StudentStatusGraduated: {
    ur: 'فارغ التحصیل',
    ps: 'فارغ شوی',
    ar: 'متخرج',
    en: 'Graduated',
  },

  // Salaries View
  SalariesTitle: {
    ur: 'شعبۂ اساتذہ تنخواہ و ڈسبرسمنٹ',
    ps: 'د استاذانو تنخواګانې او اجرا',
    ar: 'رواتب المعلمين والموظفين',
    en: 'Teacher Salaries & Payroll',
  },
  SalariesSubtitle: {
    ur: 'ماہانہ تنخواہوں کی تیاری، کٹوتیاں، الاؤنسز، کمپیوٹرائزڈ سیلری سلپ اور ریکارڈ',
    ps: 'د میاشتنیو تنخواګانو چمتو کول، کټوتې، الاؤنسونه او د تنخواګانو سلپونه',
    ar: 'إعداد الرواتب الشهرية، البدلات، الخصومات وإصدار قسائم الرواتب',
    en: 'Monthly payroll, deductions, allowances, computerized slips, and records',
  },
  DisburseSalaryBtn: {
    ur: 'تنخواہ جاری کریں',
    ps: 'تنخوا اجرا کړئ',
    ar: 'صرف راتب',
    en: 'Disburse Salary',
  },

  // Exams View
  ExamsTitle: {
    ur: 'شعبۂ امتحانات و نتائج',
    ps: 'د ازموینو او پایلو څانګه',
    ar: 'الامتحانات والنتائج الرسمية',
    en: 'Exams & Results Department',
  },
  ExamsSubtitle: {
    ur: 'زبانی و تحریری امتحانات، گریڈنگ اور اسٹوڈنٹ رزلٹ کارڈز',
    ps: 'شفاهي او تحریري ازموینې، نمرو وېش او د پایلو کارټونه',
    ar: 'الامتحانات الشفهية والتحريرية وإصدار بطاقات النتائج',
    en: 'Oral and written examinations, grading, and student result cards',
  },
  EnterMarksBtn: {
    ur: 'نمبرات درج کریں',
    ps: 'نمرې ثبت کړئ',
    ar: 'رصد الدرجات',
    en: 'Enter Marks',
  },
  NewExamBtn: {
    ur: 'نیا امتحان',
    ps: 'نوې ازموینه',
    ar: 'اختبار جديد',
    en: 'New Exam',
  },

  // Student Portal
  StudentPortal: { ur: 'طالب علم پورٹل', ps: 'د زده کوونکي پورټل', ar: 'بوابة الطالب', en: 'Student Portal' },
  StudentLoginTitle: { ur: 'طالب علم لاگ ان', ps: 'د زده کوونکي ننوتل', ar: 'دخول الطالب', en: 'Student Login' },
  NoticeBoard: { ur: 'اسکول نوٹس بورڈ', ps: 'د خبرتیاوو تخته', ar: 'لوحة الإعلانات', en: 'School Notice Board' },
  UpcomingExams: { ur: 'آئندہ امتحانات و ڈیٹ شیٹ', ps: 'راتلونکې ازموینې', ar: 'الامتحانات القادمة', en: 'Upcoming Exams & Datesheet' },
  MyAttendanceReport: { ur: 'میری حاضری رپورٹ', ps: 'زما د حاضرۍ راپور', ar: 'تقرير حضوري', en: 'My Attendance Report' },
  MyDMCResult: { ur: 'میرا رزلٹ کارڈ (DMC)', ps: 'زما د پایلې کارټ', ar: 'شهادة الدرجات', en: 'Official DMC / Result Card' },
  FeeStatus: { ur: 'فیس اسٹیٹس و چالان', ps: 'د فیس حالت او چالان', ar: 'حالة الرسوم والسندات', en: 'Fee Status & Challan' },
  ClassTimetable: { ur: 'کلاس ٹائم ٹیبل', ps: 'د ټولګي وخت وېش', ar: 'جدول الحصص', en: 'Class Timetable' },

  // DMC Fields
  DmcTitle: { ur: 'تفصیلی تعلیمی رزلٹ کارڈ (DMC)', ps: 'د تفصیلي نمرو سند', ar: 'شهادة الدرجات التفصيلية', en: 'Detailed Marks Certificate (DMC)' },
  DmcTheme: { ur: 'ڈی ایم سی تھیم', ps: 'د ډي ایم سي ډیزاین', ar: 'نمط الشهادة', en: 'DMC Theme' },
  DmcPosition: { ur: 'کلاس پوزیشن', ps: 'د ټولګي مقام', ar: 'الترتيب في الصف', en: 'Class Position / Rank' },
  TheoryMarks: { ur: 'تحریری نمبرات', ps: 'تحریري نمرې', ar: 'الدرجة التحريرية', en: 'Theory / Written' },
  PracticalMarks: { ur: 'عملی / زبانی نمبرات', ps: 'عملي / شفاهي نمرې', ar: 'الدرجة الشفهية / العملية', en: 'Practical / Oral' },
  Percentage: { ur: 'فیصد', ps: 'سلنه', ar: 'النسبة المئوية', en: 'Percentage' },
  ResultStatus: { ur: 'نتیجہ', ps: 'پایله', ar: 'حالة النتيجة', en: 'Result Status' },
  Passed: { ur: 'کامیاب (PASSED)', ps: 'کامیاب', ar: 'ناجح', en: 'PASSED' },
  Promoted: { ur: 'اگلی جماعت میں ترقی دی گئی', ps: 'بل ټولګي ته ترفیع', ar: 'ناجح ومنقول', en: 'Promoted to Next Grade' },
  ClassTeacherSign: { ur: 'دستخط کلاس ٹیچر', ps: 'د ټولګي ښوونکي لاسلیک', ar: 'توقيع مربي الصف', en: 'Class Teacher Signature' },
  ControllerSign: { ur: 'دستخط ناظم امتحانات', ps: 'د ازموینو مسوول لاسلیک', ar: 'توقيع مدير الامتحانات', en: 'Controller of Examinations' },
  OfficialStamp: { ur: 'مہر و تصدیق ادارہ', ps: 'د ادارې رسمي ټاپه', ar: 'الختم الرسمي', en: 'Official Stamp & Seal' },

  // Settings & Toggles
  EnableDonations: { ur: 'چندہ و عطیات کا انتظام فعال کریں', ps: 'د بسپنو او مرستو مدیریت', ar: 'تفعيل التبرعات والصدقات', en: 'Enable Chanda & Donations Management' },
  UploadLogo: { ur: 'اسکول کا لوگو تبدیل کریں', ps: 'د ښوونځي لوګو بدل کړئ', ar: 'تحميل شعار المدرسة', en: 'Upload School Logo' },
  UploadLoginBanner: { ur: 'لاگ ان اسکرین کا کیمپس بینر لگائیں', ps: 'د ننوتلو انځور بدل کړئ', ar: 'تحميل صورة واجهة الدخول', en: 'Upload Login Campus Banner' },
};

// Roman Urdu (Latin script) — first-class option for munshi-style users.
// Keys not listed here fall back to English, never to a raw key.
export const ROMAN_URDU: Record<string, string> = {
  Dashboard: 'Dashboard',
  Students: 'Talba o Talibat',
  Teachers: 'Asatza o Muallimat',
  Classes: 'Classes o Darajat',
  Attendance: 'Rozana Hazri',
  Exams: 'Imtihanat o Nataij',
  Fees: 'Fees ka Nizam',
  Accounts: 'Aamdani o Akhrajaat',
  Salaries: 'Asatza ki Tankhwah',
  Reports: 'Reports Center',
  Settings: 'Settings',
  SectionMain: 'Bunyadi Menu',
  SectionAcademics: 'Taleem o Tadrees',
  SectionFinance: 'Maliyaat o Nizam',
  SectionTeacher: 'Ustad Portal',
  SwitchTeacher: 'Ustad par Jayen',
  SwitchAdmin: 'Admin par Jayen',
  CloudSyncActive: 'Cloud Sync Active Hai',
  ProVersion: 'Version 3.0 Cloud SaaS',
  MyDashboard: 'Mera Dashboard',
  MyStudents: 'Mere Talba',
  MarkAttendance: 'Hazri Lagayen',
  SabaqEntry: 'Sabaq o Manzil Entry',
  MarksEntry: 'Number Entry',
  ClassResults: 'Class Nataij',
  Save: 'Save Karen',
  Cancel: 'Cancel Karen',
  Add: 'Naya Shamil Karen',
  Edit: 'Tabdeeli',
  Delete: 'Delete Karen',
  Search: 'Talash Karen...',
  Filter: 'Filter',
  Print: 'Print Karen',
  DownloadPDF: 'PDF Download',
  SendWhatsApp: 'WhatsApp Bhejen',
  Refresh: 'Refresh Karen',
  Logout: 'Logout',
  ThemeToggle: 'Theme Badlen',
  Close: 'Band Karen',
  Actions: 'Actions',
  Status: 'Status',
  All: 'Sab',
  TotalStudents: 'Kul Talba',
  TotalTeachers: 'Kul Asatza',
  TodayAttendance: 'Aaj ki Hazri',
  MonthlyFeeCollected: 'Is Mahine ki Wasooli',
  PendingFees: 'Baqi Fees',
  NetBalance: 'Net Balance',
  Present: 'Hazir',
  Absent: 'Ghair Hazir',
  Late: 'Late',
  Leave: 'Chutti',
  AdminPanel: 'Admin Panel',
  TeacherPanel: 'Teacher Panel',
  RozKaHisab: 'Roz ka Hisab',
  AajWasooli: 'Aaj ki Wasooli',
  BaqiRaqam: 'Baqi Raqam',
  HazriSharh: 'Hazri ki Sharh',
  WelcomeBack: 'Khush Aamdeed',
  SystemLogin: 'System Login',
  SignIn: 'Portal me Login Karen',
  ForgotPassword: 'ID ya Password Bhool Gaye?',
  RecoveryLink: 'School band hai? Recovery yahan se karen',
  CapsLockOn: 'Caps Lock ON hai — password ghalat ho sakta hai',
  UsePinPad: 'PIN Pad Use Karen',
  UseKeyboard: 'Keyboard Use Karen',
};

export function t(key: string, lang: Language = 'ur'): string {
  if (lang === 'ru') {
    return ROMAN_URDU[key] ?? TRANSLATIONS[key]?.en ?? key;
  }
  if (TRANSLATIONS[key] && TRANSLATIONS[key][lang]) {
    return TRANSLATIONS[key][lang] as string;
  }
  return TRANSLATIONS[key]?.en ?? key;
}
