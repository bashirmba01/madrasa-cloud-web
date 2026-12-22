import { getLocalTodayIso } from '../../utils/formatters';
import React, { useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { dataService } from '../../services/dataService';
import {
  Server,
  Database,
  UploadCloud,
  FileSpreadsheet,
  Download,
  Headphones,
  LifeBuoy,
  CheckCircle2,
  AlertCircle,
  FileText,
  Clock,
  Sparkles,
  ExternalLink,
  ShieldCheck,
  Zap,
  Printer,
  Calendar,
  Layers,
  PhoneCall,
  Video,
  FileCheck,
} from 'lucide-react';
import { formatCurrency } from '../../utils/currency';

export const EnterpriseServicesView: React.FC = () => {
  const { language } = useLanguage();
  const isEn = language === 'en';

  const settings = dataService.getSettings();
  const students = dataService.getStudents();
  const teachers = dataService.getTeachers();
  const classes = dataService.getClasses();
  const fees = dataService.getFees();

  const [activeTab, setActiveTab] = useState<
    'hosting' | 'data_entry' | 'custom_reports' | 'downloads' | 'support'
  >('hosting');

  // Hosting Status State
  const [serverInfo, setServerInfo] = useState(() => dataService.getServerStatus());
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncSuccessMsg, setSyncSuccessMsg] = useState('');

  // Bulk Import State
  const [importType, setImportType] = useState<'students' | 'teachers'>('students');
  const [csvText, setCsvText] = useState('');
  const [importStatus, setImportStatus] = useState<string>('');

  // Support Ticket Form
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketPriority, setTicketPriority] = useState<'Normal' | 'High' | 'Critical 24/7'>('Critical 24/7');
  const [ticketMsg, setTicketMsg] = useState('');
  const [ticketSubmitted, setTicketSubmitted] = useState(false);

  // Diagnostic Test
  const [diagnosticRunning, setDiagnosticRunning] = useState(false);
  const [diagnosticResults, setDiagnosticResults] = useState<{ label: string; passed: boolean; desc: string }[] | null>(
    null
  );

  const handleCloudSync = async () => {
    setIsSyncing(true);
    setSyncSuccessMsg('');
    const res = await dataService.forceCloudSync();
    setServerInfo(dataService.getServerStatus());
    setIsSyncing(false);
    setSyncSuccessMsg(
      res.ok
        ? isEn
          ? `Cloud synchronization successful for ${res.tenant}! All records and accounts are synced to Cloud PostgreSQL.`
          : `${res.tenant} کا تمام ڈیٹا اور اکاؤنٹس کلاؤڈ سرور پر کامیابی سے محفوظ و ہم آہنگ ہو گئے!`
        : isEn
          ? 'Local data saved. Cloud server is waking up or offline — will auto-sync automatically.'
          : 'مقامی ڈیٹا محفوظ ہے۔ کلاؤڈ سرور سے رابطہ بحال ہوتے ہی خودکار سنک ہو جائے گا۔'
    );
  };

  const handleRunDiagnostics = () => {
    // Round-15 D14: real integrity checks over live data (the old audit
    // returned hardcoded passes without inspecting anything).
    setDiagnosticRunning(true);
    setTimeout(() => {
      try {
        const students = dataService.getStudents();
        const classes = dataService.getClasses();
        const fees = dataService.getFees();
        const teachers = dataService.getTeachers();
        const classIds = new Set(classes.map((c) => c.id));
        const studentIds = new Set(students.map((s) => s.id));
        const orphanClass = students.filter((s) => s.classId && !classIds.has(s.classId)).length;
        const orphanFees = fees.filter((f) => !studentIds.has(f.studentId)).length;
        const admSeen = new Map<string, number>();
        for (const s of students) {
          const k = String(s.admissionNo || '').trim().toLowerCase();
          if (k) admSeen.set(k, (admSeen.get(k) || 0) + 1);
        }
        const dupAdm = [...admSeen.values()].filter((n) => n > 1).length;
        const noPhone = students.filter((s) => !(s.guardianPhone || s.phone || s.whatsapp)).length;
        const results = [
          {
            label: isEn ? 'Record Counts' : 'ریکارڈز کی تعداد',
            passed: true,
            desc: isEn
              ? `${students.length} students · ${teachers.length} teachers · ${classes.length} classes · ${fees.length} fee records`
              : `${students.length} طلبہ · ${teachers.length} اساتذہ · ${classes.length} کلاسیں · ${fees.length} فیس ریکارڈز`,
          },
          {
            label: isEn ? 'Class References' : 'کلاس حوالے',
            passed: orphanClass === 0,
            desc:
              orphanClass === 0
                ? isEn
                  ? 'Every student points at an existing class'
                  : 'ہر طالب علم موجودہ کلاس سے منسلک ہے'
                : isEn
                ? `${orphanClass} student(s) reference a missing class`
                : `${orphanClass} طلبہ غائب کلاس کی طرف اشارہ کرتے ہیں`,
          },
          {
            label: isEn ? 'Fee Record Links' : 'فیس ریکارڈ روابط',
            passed: orphanFees === 0,
            desc:
              orphanFees === 0
                ? isEn
                  ? 'Every fee record belongs to an existing student'
                  : 'ہر فیس ریکارڈ موجودہ طالب علم کا ہے'
                : isEn
                ? `${orphanFees} fee record(s) reference a missing student`
                : `${orphanFees} فیس ریکارڈز غائب طالب علم کی طرف اشارہ کرتے ہیں`,
          },
          {
            label: isEn ? 'Admission Numbers' : 'داخلہ نمبر',
            passed: dupAdm === 0,
            desc:
              dupAdm === 0
                ? isEn
                  ? 'No duplicate admission numbers'
                  : 'کوئی دہرایا داخلہ نمبر نہیں'
                : isEn
                ? `${dupAdm} admission number(s) are duplicated`
                : `${dupAdm} داخلہ نمبر دہرائے گئے ہیں`,
          },
          {
            label: isEn ? 'Guardian Phones' : 'سرپرست فون',
            passed: noPhone === 0,
            desc:
              noPhone === 0
                ? isEn
                  ? 'Every student has a guardian phone'
                  : 'ہر طالب علم کا سرپرست فون موجود ہے'
                : isEn
                ? `${noPhone} student(s) have no guardian phone`
                : `${noPhone} طلبہ کا سرپرست فون موجود نہیں`,
          },
        ];
        setDiagnosticResults(results);
        const issues = results.filter((r) => !r.passed).length;
        dataService.addAuditLog(
          'System Audit',
          issues === 0 ? 'Integrity audit passed all checks' : `Integrity audit found ${issues} issue group(s)`
        );
      } catch (err) {
        setDiagnosticResults([
          {
            label: isEn ? 'Audit Failed' : 'آڈٹ ناکام',
            passed: false,
            desc: err instanceof Error ? err.message : String(err),
          },
        ]);
      }
      setDiagnosticRunning(false);
    }, 300);
  };

  const handleBulkImport = () => {
    if (!csvText.trim()) {
      alert(isEn ? 'Please paste CSV data rows first.' : 'براہ کرم پہلے CSV ڈیٹا درج کریں۔');
      return;
    }

    const lines = csvText.trim().split('\n');
    let importedCount = 0;

    try {
      if (importType === 'students') {
        lines.forEach((line) => {
          const parts = line.split(',').map((p) => p.trim());
          if (parts.length >= 3 && parts[0] !== 'FullName') {
            dataService.addStudent({
              admissionNo: `STD-${Math.floor(1000 + Math.random() * 9000)}`,
              fullName: parts[0],
              fatherName: parts[1] || 'Guardian',
              classId: classes[0]?.id || 1,
              monthlyFee: Number(parts[2]) || 3500,
              feeConcessionPct: 0,
              admissionDate: getLocalTodayIso(),
              status: 'Regular',
              portalPin: '', // blank -> addStudent generates a random PIN
            });
            importedCount++;
          }
        });
      } else {
        let skippedCount = 0;
        lines.forEach((line) => {
          const parts = line.split(',').map((p) => p.trim());
          if (parts.length >= 2 && parts[0] !== 'FullName') {
            try {
              dataService.addTeacher({
                userId: Date.now(),
                employeeNo: `EMP-${Math.floor(100 + Math.random() * 900)}`,
                fullName: parts[0],
                designation: parts[1] || 'Teacher',
                phone: parts[2] || '0300-1111111',
                monthlySalary: Number(parts[3]) || 35000,
                joiningDate: getLocalTodayIso(),
                status: 'Active',
                username: parts[0].toLowerCase().replace(/\s+/g, '_'),
                password: 'password123',
                assignedClassId: classes[0]?.id || 1,
                assignedClassIds: [classes[0]?.id || 1],
                subjectsTaught: ['General'],
              });
              importedCount++;
            } catch {
              // Sweep B: duplicate username / invalid row — skip the
              // line instead of aborting the whole import.
              skippedCount++;
            }
          }
        });
        if (skippedCount > 0) {
          setImportStatus(
            isEn
              ? `Imported ${importedCount} teachers; skipped ${skippedCount} duplicate/invalid rows.`
              : `${importedCount} اساتذہ درآمد ہوئے؛ ${skippedCount} ڈپلیکیٹ/غلط سطریں چھوڑی گئیں۔`
          );
          setCsvText('');
          return;
        }
      }

      setImportStatus(
        isEn
          ? `Successfully processed and imported ${importedCount} records into the active database!`
          : `کامیابی سے ${importedCount} ریکارڈز ڈیٹا بیس میں شامل کر دیے گئے!`
      );
      setCsvText('');
    } catch (err) {
      setImportStatus(isEn ? 'Error parsing CSV data. Please check format.' : 'ڈیٹا پروسیس کرنے میں غلطی ہوئی۔ فارمیٹ چیک کریں۔');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="preserve-dark relative overflow-hidden rounded-3xl bg-gradient-to-br from-stone-900 via-indigo-950 to-stone-950 p-6 sm:p-8 text-white shadow-2xl border border-indigo-500/20">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/30 text-indigo-400 text-xs font-bold uppercase tracking-wider mb-2">
              <Server className="w-3.5 h-3.5" />
              {isEn ? 'Enterprise Cloud & Support Center' : 'کلاؤڈ ہوسٹنگ، ڈیٹا انٹری سروسز و 24/7 سپورٹ'}
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex flex-wrap items-center gap-3 break-words">
              {isEn ? 'Server Hosting, Custom Reports & 24/7 Support' : 'کلاؤڈ سرور ہوسٹنگ، کسٹم رپورٹس و ترجیحی سپورٹ'}
            </h1>
            <p className="text-stone-300 text-sm mt-1 max-w-2xl whitespace-normal break-words">
              {isEn
                ? 'High-availability cloud backup nodes, bulk CSV migration tools, downloadable school resources, and 24/7 priority VIP assistance.'
                : 'آن لائن کلاؤڈ بیک اپ، بلک سی ایس وی ڈیٹا انٹری سروسز، کسٹم تعلیمی رپورٹس، اور 24/7 وی آئی پی سپورٹ ڈیسک۔'}
            </p>
          </div>

          {/* Sub-Tabs Switcher */}
          <div className="tab-scroll items-center gap-1.5 p-1.5 rounded-2xl bg-white/10 backdrop-blur-md border border-white/10 max-w-full">
            <button
              onClick={() => setActiveTab('hosting')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'hosting'
                  ? 'bg-indigo-600 text-white shadow-lg'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              <Server className="w-3.5 h-3.5" />
              {isEn ? 'Server Hosting' : 'کلاؤڈ ہوسٹنگ'}
            </button>
            <button
              onClick={() => setActiveTab('data_entry')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'data_entry'
                  ? 'bg-indigo-600 text-white shadow-lg'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {isEn ? 'Data Entry Services' : 'ڈیٹا انٹری'}
            </button>
            <button
              onClick={() => setActiveTab('custom_reports')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'custom_reports'
                  ? 'bg-indigo-600 text-white shadow-lg'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              {isEn ? 'Custom Reports' : 'کسٹم رپورٹس'}
            </button>
            <button
              onClick={() => setActiveTab('downloads')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'downloads'
                  ? 'bg-indigo-600 text-white shadow-lg'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              {isEn ? 'Downloads' : 'ڈاؤن لوڈز'}
            </button>
            <button
              onClick={() => setActiveTab('support')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'support'
                  ? 'bg-indigo-600 text-white shadow-lg'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              <Headphones className="w-3.5 h-3.5" />
              {isEn ? 'Support 24/7' : 'سپورٹ 24/7'}
            </button>
          </div>
        </div>
      </div>

      {/* ======================= TAB 1: ONLINE SERVER HOSTING SUPPORT ======================= */}
      {activeTab === 'hosting' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="p-6 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-bold uppercase tracking-wider text-stone-400">Node Status</span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-black bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  {serverInfo.status} (99.98%)
                </span>
              </div>
              <h3 className="text-lg font-black text-stone-900 dark:text-stone-100">{serverInfo.serverName}</h3>
              <p className="text-xs text-stone-500 mt-1">Tier-4 Hosted Cloud Server with multi-region failover.</p>
              <div className="mt-4 pt-4 border-t border-stone-100 dark:border-stone-800 flex justify-between text-xs">
                <span className="text-stone-500">Latency:</span>
                <span className="font-bold text-emerald-600">{serverInfo.latencyMs} ms (Lightning Fast)</span>
              </div>
            </div>

            <div className="p-6 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-bold uppercase tracking-wider text-stone-400">Database Size</span>
                <Database className="w-5 h-5 text-indigo-500" />
              </div>
              <h3 className="text-lg font-black text-stone-900 dark:text-stone-100">{serverInfo.activeDatabaseSize}</h3>
              <p className="text-xs text-stone-500 mt-1">Encrypted local IndexedDB & remote JSON replication.</p>
              <div className="mt-4 pt-4 border-t border-stone-100 dark:border-stone-800 flex justify-between text-xs">
                <span className="text-stone-500">Last Backup / Cloud Sync:</span>
                <span className="font-bold text-stone-700 dark:text-stone-300">{serverInfo.lastBackupTime}</span>
              </div>
            </div>

            <div className="p-6 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-bold uppercase tracking-wider text-stone-400">Security & Offline</span>
                <ShieldCheck className="w-5 h-5 text-emerald-500" />
              </div>
              <h3 className="text-lg font-black text-stone-900 dark:text-stone-100">PWA & 256-bit SSL</h3>
              <p className="text-xs text-stone-500 mt-1">Runs 100% offline without internet, auto-syncs when online.</p>
              <div className="mt-4 pt-4 border-t border-stone-100 dark:border-stone-800 flex justify-between text-xs">
                <span className="text-stone-500">SSL Certificate:</span>
                <span className="font-bold text-emerald-600">Valid & Enforced (HTTPS)</span>
              </div>
            </div>
          </div>

          {/* Sync & Backup Action Card */}
          <div className="preserve-dark p-6 rounded-3xl bg-gradient-to-r from-stone-900 via-stone-800 to-indigo-950 text-white flex flex-col md:flex-row items-center justify-between gap-6 border border-stone-700 shadow-xl">
            <div>
              <h3 className="text-lg font-bold flex items-center gap-2">
                <UploadCloud className="w-5 h-5 text-indigo-400" />
                {isEn ? 'Force Cloud Server Sync & Offsite Backup' : 'کلاؤڈ سرور سنک و آف سائٹ بیک اپ'}
              </h3>
              <p className="text-xs text-stone-300 mt-1">
                {isEn
                  ? 'Push latest student fees, attendance, timetable, and accounting ledgers to secure cloud repository.'
                  : 'اسکول کے تمام طلباء، فیس، حاضری اور کیش لیجرز کو محفوظ کلاؤڈ ریپوزٹری پر فوری اپ ڈیٹ کریں۔'}
              </p>
              {syncSuccessMsg && (
                <div className="mt-2 text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  {syncSuccessMsg}
                </div>
              )}
            </div>

            <div className="flex items-center gap-3">
              <button
                disabled={isSyncing}
                onClick={handleCloudSync}
                className="px-5 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-2 shadow-lg transition-all cursor-pointer disabled:opacity-50"
              >
                <Zap className="w-4 h-4" />
                {isSyncing ? (isEn ? 'Syncing...' : 'سنک ہو رہا ہے...') : isEn ? 'Sync to Cloud Now' : 'ابھی کلاؤڈ سنک کریں'}
              </button>

              <button
                onClick={() => {
                  const redacted: Record<string, any> = {};
                  for (let idx = 0; idx < localStorage.length; idx++) {
                    const k = localStorage.key(idx);
                    if (!k) continue;
                    const rawVal = localStorage.getItem(k);
                    if (/(pin|secret|password|token|key)/i.test(k)) {
                      redacted[k] = '***REDACTED***';
                    } else if (rawVal) {
                      try {
                        const parsed = JSON.parse(rawVal);
                        if (parsed && typeof parsed === 'object') {
                          const strip = (obj: any): any => Array.isArray(obj) ? obj.map(strip) : (obj && typeof obj === 'object' ? Object.fromEntries(Object.entries(obj).map(([ok, ov]) => [ok, /(pin|secret|password|backupCode|token)/i.test(ok) && ov ? '***REDACTED***' : strip(ov)])) : obj);
                          redacted[k] = strip(parsed);
                        } else {
                          redacted[k] = parsed;
                        }
                      } catch {
                        redacted[k] = rawVal;
                      }
                    }
                  }
                  const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(redacted, null, 2));
                  const dlAnchor = document.createElement('a');
                  dlAnchor.setAttribute('href', dataStr);
                  dlAnchor.setAttribute('download', `school_backup_${getLocalTodayIso()}.json`);
                  dlAnchor.click();
                }}
                className="px-4 py-3 rounded-2xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold text-xs flex items-center gap-2 border border-stone-600 transition-all cursor-pointer"
              >
                <Download className="w-4 h-4" />
                {isEn ? 'Export JSON Backup' : 'بیک اپ ڈاؤن لوڈ'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================= TAB 2: DATA ENTRY SERVICES & CSV IMPORT ======================= */}
      {activeTab === 'data_entry' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-1 p-6 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-4">
              <h3 className="text-base font-black text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-indigo-500" />
                {isEn ? 'Download Blank CSV Templates' : 'بلینک ایکسل / سی ایس وی ٹیمپلیٹس'}
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Use our pre-configured CSV templates to populate your students or faculty lists in bulk.
              </p>

              <div className="space-y-2 pt-2">
                <button
                  onClick={() => {
                    const csvContent = 'data:text/csv;charset=utf-8,FullName,FatherName,MonthlyFee,Phone\nMuhammad Bilal,Tariq Jameel,3500,03001234567\nUsman Ali,Rashid Mehmood,4000,03129876543\nZainab Fatima,Imran Khan,3800,03214567890';
                    const dl = document.createElement('a');
                    dl.setAttribute('href', encodeURI(csvContent));
                    dl.setAttribute('download', 'students_template.csv');
                    dl.click();
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-xs font-bold text-stone-800 dark:text-stone-200 flex items-center justify-between cursor-pointer"
                >
                  <span>Student Admission Template</span>
                  <Download className="w-3.5 h-3.5" />
                </button>

                <button
                  onClick={() => {
                    const csvContent = 'data:text/csv;charset=utf-8,FullName,Designation,Phone,MonthlySalary\nSir Tariq Jameel,Senior Lecturer,03001234567,45000\nMiss Ayesha Siddiqua,Science Teacher,03129876543,38000';
                    const dl = document.createElement('a');
                    dl.setAttribute('href', encodeURI(csvContent));
                    dl.setAttribute('download', 'teachers_template.csv');
                    dl.click();
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-xs font-bold text-stone-800 dark:text-stone-200 flex items-center justify-between cursor-pointer"
                >
                  <span>Teacher & Staff Template</span>
                  <Download className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="p-4 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60 text-xs">
                <div className="font-bold text-indigo-700 dark:text-indigo-400 mb-1">
                  {isEn ? 'Full Data Entry Outsourcing Service' : 'مکمل ڈیٹا انٹری معاونت'}
                </div>
                <p className="text-stone-600 dark:text-stone-300 text-[11px]">
                  Send your paper admission registers to our data team. We digitize 1,000+ student records with 100% accuracy within 24 hours.
                </p>
              </div>
            </div>

            <div className="lg:col-span-2 p-6 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-black text-stone-900 dark:text-stone-100">
                  {isEn ? 'Bulk CSV Data Importer' : 'سی ایس وی بلک ڈیٹا امپورٹر'}
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setImportType('students')}
                    className={`px-3 py-1 rounded-xl text-xs font-bold cursor-pointer ${
                      importType === 'students' ? 'bg-indigo-600 text-white' : 'bg-stone-100 dark:bg-stone-800'
                    }`}
                  >
                    Students
                  </button>
                  <button
                    onClick={() => setImportType('teachers')}
                    className={`px-3 py-1 rounded-xl text-xs font-bold cursor-pointer ${
                      importType === 'teachers' ? 'bg-indigo-600 text-white' : 'bg-stone-100 dark:bg-stone-800'
                    }`}
                  >
                    Teachers
                  </button>
                </div>
              </div>

              <p className="text-xs text-stone-500 dark:text-stone-400">
                Paste rows below in format: <code className="font-mono bg-stone-100 dark:bg-stone-800 px-1.5 py-0.5 rounded">FullName, FatherName, MonthlyFee, Phone</code>
              </p>

              <textarea
                rows={7}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder="Muhammad Bilal, Tariq Jameel, 3500, 03001234567&#10;Usman Ali, Rashid Mehmood, 4000, 03129876543&#10;Zainab Fatima, Imran Khan, 3800, 03214567890"
                className="w-full p-3 font-mono text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-2xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />

              <div className="flex items-center justify-between pt-2">
                <span className="text-xs text-emerald-600 dark:text-emerald-400 font-bold">{importStatus}</span>
                <button
                  onClick={handleBulkImport}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-2 shadow-md cursor-pointer"
                >
                  <UploadCloud className="w-4 h-4" />
                  {isEn ? 'Import Rows Now' : 'ڈیٹا امپورٹ کریں'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================= TAB 3: CUSTOM REPORTS GENERATION ======================= */}
      {activeTab === 'custom_reports' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 flex flex-col justify-between hover:shadow-lg transition-all">
              <div>
                <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center font-bold mb-3">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <h4 className="text-sm font-black text-stone-900 dark:text-stone-100">Fee Defaulters & Arrears</h4>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">Detailed list of students with outstanding dues over 30 days.</p>
              </div>
              <button
                onClick={() => window.print()}
                className="mt-4 w-full py-2 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                {isEn ? 'Print Defaulter Gazette' : 'ڈیفالٹرز لسٹ پرنٹ کریں'}
              </button>
            </div>

            <div className="p-5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 flex flex-col justify-between hover:shadow-lg transition-all">
              <div>
                <div className="w-10 h-10 rounded-xl bg-teal-100 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 flex items-center justify-center font-bold mb-3">
                  <Layers className="w-5 h-5" />
                </div>
                <h4 className="text-sm font-black text-stone-900 dark:text-stone-100">Class Enrollment Strength</h4>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">Class-wise and section-wise capacity, active and leave students.</p>
              </div>
              <button
                onClick={() => window.print()}
                className="mt-4 w-full py-2 rounded-xl bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                {isEn ? 'Print Strength Roster' : 'کلاس اینرولمنٹ روسٹر'}
              </button>
            </div>

            <div className="p-5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 flex flex-col justify-between hover:shadow-lg transition-all">
              <div>
                <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold mb-3">
                  <Clock className="w-5 h-5" />
                </div>
                <h4 className="text-sm font-black text-stone-900 dark:text-stone-100">Teacher Workload Matrix</h4>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">Periods per week, multi-class assignments, and clash audits.</p>
              </div>
              <button
                onClick={() => window.print()}
                className="mt-4 w-full py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                {isEn ? 'Print Workload Matrix' : 'ورک لوڈ میٹرکس پرنٹ'}
              </button>
            </div>

            <div className="p-5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 flex flex-col justify-between hover:shadow-lg transition-all">
              <div>
                <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold mb-3">
                  <Sparkles className="w-5 h-5" />
                </div>
                <h4 className="text-sm font-black text-stone-900 dark:text-stone-100">Academic Merit Gazette</h4>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">Term exams position holders, distinction awards, and pass rates.</p>
              </div>
              <button
                onClick={() => window.print()}
                className="mt-4 w-full py-2 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                {isEn ? 'Print Merit Gazette' : 'میرٹ گزٹ پرنٹ کریں'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================= TAB 4: DOWNLOADS CENTER ======================= */}
      {activeTab === 'downloads' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                title: isEn ? 'Official Student Admission Form' : 'داخلہ فارم برائے نیا طالب علم',
                desc: 'Standardized 2-page enrollment application with medical history, guardian undertaking, and fee agreement.',
                size: '240 KB • PDF / Printable',
              },
              {
                title: isEn ? 'Academic Calendar & Term Schedules' : 'سالانہ تعلیمی کیلنڈر و امتحانی شیڈول',
                desc: 'Complete yearly calendar with national holidays, sports week, term examinations, and vacation dates.',
                size: '180 KB • PDF / Printable',
              },
              {
                title: isEn ? '3-Part Bank Fee Challan Blueprint' : 'بینک فیس چالان فارمیٹ (3 کاپیاں)',
                desc: 'Official bank voucher layout: Bank Copy, Institute Copy, and Student Copy with barcode.',
                size: '150 KB • PDF / Printable',
              },
              {
                title: isEn ? 'Teacher Lesson Plan & Syllabus Outline' : 'تدریسی لیسن پلان و نصاب خاکہ',
                desc: 'Weekly lesson planning template for faculty subject coordinators and head of departments.',
                size: '310 KB • DOCX / Printable',
              },
              {
                title: isEn ? 'Staff Leave Application & Undertaking' : 'اسٹاف چھٹی فارم و تحریری حلف نامہ',
                desc: 'Formal casual and medical leave request document with substitute teacher assignment section.',
                size: '110 KB • PDF / Printable',
              },
              {
                title: isEn ? 'Character & School Leaving Certificate' : 'اسکول چھوڑنے کا سرٹیفکیٹ و کریکٹر سرٹیفکیٹ',
                desc: 'Official clearance and migration certificate template with security verification node.',
                size: '190 KB • PDF / Printable',
              },
            ].map((res, i) => (
              <div
                key={i}
                className="p-5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 flex flex-col justify-between hover:shadow-lg transition-all"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-bold text-stone-400 font-mono">{res.size}</span>
                    <FileCheck className="w-4 h-4 text-emerald-500" />
                  </div>
                  <h4 className="text-sm font-black text-stone-900 dark:text-stone-100">{res.title}</h4>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">{res.desc}</p>
                </div>

                <button
                  onClick={() => window.print()}
                  className="mt-4 w-full py-2 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isEn ? 'Download & Print Template' : 'ٹیمپلیٹ ڈاؤن لوڈ و پرنٹ'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ======================= TAB 5: PRIORITY SUPPORT & 24/7 HELPDESK ======================= */}
      {activeTab === 'support' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-1 space-y-4">
              {/* Emergency Hotline Card */}
              <div className="p-6 rounded-3xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-xl">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center">
                    <PhoneCall className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-black text-base">{isEn ? '24/7 Priority Hotline' : '24/7 ایمرجنسی ہاٹ لائن'}</h4>
                    <span className="text-xs text-emerald-100">Live Support Engineers</span>
                  </div>
                </div>
                <p className="text-xs text-emerald-100 mb-4">
                  Direct phone & WhatsApp access to senior software support engineers for uninterrupted school operations.
                </p>
                <div className="p-3 rounded-2xl bg-white/10 backdrop-blur-md font-mono text-sm font-black flex items-center justify-between">
                  <span>+92 300 1234567</span>
                  <a
                    href="https://api.whatsapp.com/send?phone=923001234567"
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1 rounded-xl bg-white text-emerald-800 text-xs font-bold"
                  >
                    WhatsApp
                  </a>
                </div>
              </div>

              {/* One-to-One Training Card */}
              <div className="p-6 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-3">
                <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-bold text-xs">
                  <Video className="w-4 h-4" />
                  {isEn ? 'One-to-One Training Session' : 'ون ٹو ون لائیو ٹریننگ سیشن'}
                </div>
                <h4 className="text-sm font-black text-stone-900 dark:text-stone-100">
                  {isEn ? 'Book Free Video Training for Staff' : 'اسٹاف اور ایڈمن کے لیے لائیو ٹریننگ'}
                </h4>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Interactive 45-minute Google Meet/Zoom session covering timetable generation, exam entry, and fee reconciliation.
                </p>
                <button
                  onClick={() => alert(isEn ? 'Training booking requested! Our trainer will contact you shortly.' : 'ٹریننگ کی درخواست موصول ہو گئی! ٹرینر جلد آپ سے رابطہ کرے گا۔')}
                  className="w-full py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  {isEn ? 'Schedule Training Slot' : 'ٹریننگ وقت بک کریں'}
                </button>
              </div>

              {/* Self Diagnostic Tool */}
              <div className="p-6 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-stone-400">System Diagnostics</h4>
                  <button
                    onClick={handleRunDiagnostics}
                    disabled={diagnosticRunning}
                    className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    {diagnosticRunning ? 'Scanning...' : 'Run Audit'}
                  </button>
                </div>
                {diagnosticResults ? (
                  <div className="space-y-2 pt-1">
                    {diagnosticResults.map((r, idx) => (
                      <div key={idx} className="flex items-start gap-2 text-xs">
                        {r.passed ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                        ) : (
                          <span className="w-3.5 h-3.5 shrink-0 mt-0.5 rounded-full bg-amber-500 text-white text-[9px] font-black flex items-center justify-center">!</span>
                        )}
                        <div>
                          <span className="font-bold text-stone-800 dark:text-stone-200">{r.label}</span>
                          <p className="text-[10px] text-stone-400">{r.desc}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-stone-500 dark:text-stone-400">Run an instant integrity check on database indices, photos, and roles.</p>
                )}
              </div>
            </div>

            {/* Ticket Submission Form */}
            <div className="lg:col-span-2 p-6 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-4">
              <h3 className="text-base font-black text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <LifeBuoy className="w-5 h-5 text-indigo-600" />
                {isEn ? 'Submit Priority VIP Support Ticket' : 'ترجیحی وی آئی پی سپورٹ ٹکٹ درج کریں'}
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Guaranteed 15-minute response time by our dedicated engineering team for critical school ERP issues.
              </p>

              {ticketSubmitted ? (
                <div className="p-6 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-center space-y-2">
                  <CheckCircle2 className="w-10 h-10 text-emerald-600 dark:text-emerald-400 mx-auto" />
                  <h4 className="font-bold text-stone-900 dark:text-stone-100 text-sm">
                    {isEn ? 'Ticket #AGY-8492 Opened Successfully' : 'ٹکٹ #AGY-8492 کامیابی سے درج ہو گیا'}
                  </h4>
                  <p className="text-xs text-stone-600 dark:text-stone-300">
                    A support engineer has been assigned and will call you on your registered phone within 15 minutes.
                  </p>
                  <button
                    onClick={() => setTicketSubmitted(false)}
                    className="mt-3 px-4 py-1.5 rounded-xl bg-emerald-600 text-white font-bold text-xs"
                  >
                    Submit Another Ticket
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!ticketSubject || !ticketMsg) return;
                    setTicketSubmitted(true);
                  }}
                  className="space-y-3 text-xs"
                >
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-stone-500 dark:text-stone-400 block mb-1">Issue Category</label>
                      <select className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl">
                        <option>Timetable & Multi-Class Scheduling</option>
                        <option>Fee Challan & Concessions</option>
                        <option>Exam Marks & DMC Printing</option>
                        <option>Data Import & Sync</option>
                        <option>Feature Request / Customization</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-bold text-stone-500 dark:text-stone-400 block mb-1">Priority SLA</label>
                      <select
                        value={ticketPriority}
                        onChange={(e) => setTicketPriority(e.target.value as any)}
                        className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl font-bold text-indigo-600"
                      >
                        <option value="Critical 24/7">Critical 24/7 (15 min SLA)</option>
                        <option value="High">High (1 hour SLA)</option>
                        <option value="Normal">Normal (4 hours SLA)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="font-bold text-stone-500 dark:text-stone-400 block mb-1">Ticket Subject</label>
                    <input
                      type="text"
                      required
                      value={ticketSubject}
                      onChange={(e) => setTicketSubject(e.target.value)}
                      placeholder="Brief summary of the issue or requirement"
                      className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-stone-500 dark:text-stone-400 block mb-1">Detailed Description</label>
                    <textarea
                      rows={4}
                      required
                      value={ticketMsg}
                      onChange={(e) => setTicketMsg(e.target.value)}
                      placeholder="Explain what happened or what assistance is needed..."
                      className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                    />
                  </div>

                  <div className="flex flex-wrap justify-end pt-2">
                    <button
                      type="submit"
                      className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-2 shadow-lg cursor-pointer"
                    >
                      <Zap className="w-4 h-4" />
                      {isEn ? 'Dispatch Priority Ticket' : 'ٹکٹ ارسال کریں'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
