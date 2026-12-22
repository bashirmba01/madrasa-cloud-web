import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BellRing,
  CalendarClock,
  Check,
  GraduationCap,
  Layers,
  MessageSquareText,
  Send,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { ClassItem, Student } from '../../types';
import { dataService } from '../../services/dataService';
import { InlineAdd } from '../common/InlineAdd';
import {
  buildDefaulterReport,
  buildExamAnalytics,
  buildPromotionPlan,
  buildReminderQueue,
  detectTimetableClashes,
  getCurrentPeriod,
  planBulkConcession,
  previewBulkMessages,
  refreshReminderQueue,
  suggestTimetableFixes,
  teacherWorkloads,
  updateReminderStatus,
  applyReminderSendResult,
  BULK_MESSAGE_TEMPLATES,
  DEFAULT_REMINDER_TEMPLATE,
  FeeReminder,
  PromotionPlan,
} from '../../services/advancedAnalytics';
import { formatCurrency } from '../../utils/formatters';
import { isWhatsAppEnabled, buildFeeReminderParams, parseWaPeriod } from '../../services/whatsapp';
import { feeDueDateIso } from '../../services/feeEngine';
import { useLanguage } from '../../context/LanguageContext';

interface AdvancedCenterViewProps {
  students: Student[];
  classes: ClassItem[];
}

type AdvTab = 'defaulters' | 'exams' | 'promotion' | 'timetable' | 'bulk';

const riskColor = (band: string) =>
  band === 'Critical'
    ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'
    : band === 'High'
    ? 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300'
    : band === 'Medium'
    ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
    : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300';

const barColor = (pct: number) =>
  pct >= 75 ? 'bg-emerald-500' : pct >= 50 ? 'bg-amber-500' : 'bg-red-500';

export const AdvancedCenterView: React.FC<AdvancedCenterViewProps> = ({ students, classes }) => {
  const { language } = useLanguage();
  const isEn = language === 'en';
  const [tab, setTab] = useState<AdvTab>('defaulters');
  const [refreshTick, setRefreshTick] = useState(0);
  const [notice, setNotice] = useState('');

  const settings = dataService.getSettings();
  const schoolName = settings.schoolNameEn || settings.madrasaNameEn || 'School';
  const asOf = getCurrentPeriod();

  const bump = (msg: string) => {
    setNotice(msg);
    setRefreshTick((v) => v + 1);
    window.dispatchEvent(new CustomEvent('madrasa_data_updated', { detail: { key: 'advanced' } }));
  };

  const getDetails = (s: Student, m: number, y: number) =>
    dataService.getStudentEffectiveFeeDetails(s, m, y);

  // ---- Defaulter report + reminder queue ----
  const report = useMemo(
    () => buildDefaulterReport({ students, classes, getDetails, asOf, monthsBack: 6 }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [students, classes, refreshTick]
  );
  const [queue, setQueue] = useState<FeeReminder[]>(() =>
    refreshReminderQueue(dataService.getFeeReminderQueue())
  );
  const [template, setTemplate] = useState(DEFAULT_REMINDER_TEMPLATE);

  const persistQueue = (q: FeeReminder[], msg: string) => {
    setQueue(q);
    dataService.saveFeeReminderQueue(q);
    bump(msg);
  };

  // WhatsApp Cloud API: when configured in Settings, "Send" really
  // sends; the reminder is marked Sent only on Meta's ok. Failures
  // stay queued with the error shown on the row.
  const waEnabled = isWhatsAppEnabled(dataService.getSettings());
  const [sendingId, setSendingId] = useState<string | null>(null);
  const sendReminderWhatsApp = async (q: FeeReminder) => {
    setSendingId(q.id);
    try {
      // fee_reminder template params (pack order): parent, school,
      // student, month, amount, due date. Month/due date come from
      // the oldest unpaid period; the queue message stays the body
      // for the log preview and the free-form text fallback.
      const student = students.find((s) => s.id === q.studentId);
      const row = report.rows.find((r) => r.studentId === q.studentId);
      const oldest = row?.periods[0]?.period || parseWaPeriod(q.forPeriod) || asOf;
      const params = buildFeeReminderParams({
        parentName: student?.fatherName,
        schoolName,
        studentName: q.studentName,
        month: oldest.month,
        year: oldest.year,
        amountDue: q.amountDue,
        dueDateIso: feeDueDateIso(oldest.month, oldest.year, dataService.getChallanConfig().dueDayOfMonth || 10),
      });
      const result = await dataService.sendWhatsAppAlert(q.guardianPhone, q.message, { kind: 'fee_reminder', params });
      persistQueue(
        applyReminderSendResult(queue, q.id, result),
        result.ok
          ? (isEn ? `WhatsApp reminder sent to ${q.studentName}.` : `${q.studentName} ko WhatsApp reminder bhej diya gaya.`)
          : (isEn ? `WhatsApp send failed: ${result.error || 'unknown error'}` : `WhatsApp send nahi hua: ${result.error || 'unknown error'}`)
      );
    } finally {
      setSendingId(null);
    }
  };

  const generateReminders = () => {
    const { queue: next, added, skipped } = buildReminderQueue({
      report,
      existing: queue,
      schoolName,
      template,
    });
    persistQueue(
      next,
      isEn
        ? `${added} reminders queued (${skipped} skipped — already queued or below threshold).`
        : `${added} reminders queue me shamil (${skipped} skip).`
    );
  };

  // ---- Exam analytics ----
  const exams = useMemo(() => dataService.getExams(), [refreshTick]);
  const [examId, setExamId] = useState<number | undefined>(undefined);
  const selectedExam = exams.find((e) => e.id === examId) || exams[exams.length - 1];
  const analytics = useMemo(() => {
    if (!selectedExam) return null;
    const idx = exams.findIndex((e) => e.id === selectedExam.id);
    const prev = idx > 0 ? exams[idx - 1] : undefined;
    return buildExamAnalytics({
      exam: selectedExam,
      results: dataService.getResults(),
      students,
      classes,
      previousExam: prev,
      previousResults: prev ? dataService.getResults(prev.id) : undefined,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedExam?.id, students, classes, refreshTick]);

  // ---- Promotion wizard ----
  const [promoClassId, setPromoClassId] = useState<number | undefined>(undefined);
  const [passThreshold, setPassThreshold] = useState(40);
  const [adoptFee, setAdoptFee] = useState(true);
  const [overrides, setOverrides] = useState<Record<number, 'Promoted' | 'Retained' | 'Graduated'>>({});
  const [plan, setPlan] = useState<PromotionPlan | null>(null);

  const buildPlan = () => {
    const p = buildPromotionPlan({
      students,
      classes,
      results: dataService.getResults(),
      exams: dataService.getExams(),
      getDetails,
      asOf,
      passThresholdPct: passThreshold,
      adoptTargetFee: adoptFee,
      overrides,
      sourceClassId: promoClassId,
    });
    setPlan(p);
  };

  const executePlan = () => {
    if (!plan || plan.rows.length === 0) return;
    if (!window.confirm(isEn ? `Execute promotion for ${plan.rows.length} students?` : `${plan.rows.length} students ki promotion execute karein?`)) return;
    dataService.executePromotionPlan(plan.rows);
    setPlan(null);
    setOverrides({});
    bump(isEn ? 'Promotion executed. Arrears carried into the new session.' : 'Promotion mukammal. Baqaya naye session me carry ho gaya.');
  };

  // ---- Timetable assistant ----
  const periods = useMemo(() => dataService.getTimetablePeriods(), [refreshTick]);
  const fixes = useMemo(() => suggestTimetableFixes(periods), [periods]);
  const workloads = useMemo(() => teacherWorkloads(periods), [periods]);

  const applyFix = (movePeriodId: string, s: { dayOfWeek: any; periodNumber: number; startTime: string; endTime: string; roomNo: string }) => {
    const moving = periods.find((p) => p.id === movePeriodId);
    if (!moving) return;
    dataService.saveTimetablePeriod({
      ...moving,
      dayOfWeek: s.dayOfWeek,
      periodNumber: s.periodNumber,
      startTime: s.startTime,
      endTime: s.endTime,
      roomNo: s.roomNo,
    });
    bump(isEn ? 'Timetable updated — clash resolved.' : 'Timetable update ho gaya — clash khatam.');
  };

  // ---- Bulk operations ----
  const [bulkClassId, setBulkClassId] = useState<number | undefined>(undefined);
  const [bulkPct, setBulkPct] = useState(10);
  const [bulkReason, setBulkReason] = useState('Bulk concession');
  const concessionPlan = useMemo(
    () => planBulkConcession({ students, classes, newPct: bulkPct, classId: bulkClassId }),
    [students, classes, bulkPct, bulkClassId, refreshTick]
  );
  const [msgTemplateId, setMsgTemplateId] = useState(BULK_MESSAGE_TEMPLATES[0].id);
  const [customTemplate, setCustomTemplate] = useState('');
  const activeTemplate =
    customTemplate.trim() ||
    BULK_MESSAGE_TEMPLATES.find((t) => t.id === msgTemplateId)?.body ||
    DEFAULT_REMINDER_TEMPLATE;
  const amountsByStudent = useMemo(
    () => new Map(report.rows.map((r) => [r.studentId, r.totalArrears])),
    [report]
  );
  const messagePreview = useMemo(
    () =>
      previewBulkMessages({
        students,
        classes,
        template: activeTemplate,
        schoolName,
        classId: bulkClassId,
        amountsByStudent,
      }),
    [students, classes, activeTemplate, schoolName, bulkClassId, amountsByStudent]
  );

  const queueBulkMessages = () => {
    const nowIso = new Date().toISOString();
    const forPeriod = `${asOf.year}-${String(asOf.month).padStart(2, '0')}`;
    const additions: FeeReminder[] = messagePreview
      .filter((m) => m.phone)
      .map((m, i) => ({
        id: `bulk-${m.studentId}-${Date.now().toString(36)}${i}`,
        studentId: m.studentId,
        studentName: m.studentName,
        admissionNo: students.find((s) => s.id === m.studentId)?.admissionNo || '',
        className: m.className,
        guardianPhone: m.phone,
        channel: 'WhatsApp',
        message: m.message,
        amountDue: amountsByStudent.get(m.studentId) || 0,
        oldestPeriodLabel: '',
        priority: 'Medium',
        status: 'pending',
        createdAt: nowIso,
        forPeriod,
      }));
    persistQueue(
      [...additions, ...queue],
      isEn ? `${additions.length} messages queued for manual sending.` : `${additions.length} messages queue me shamil.`
    );
  };

  const tabs: { id: AdvTab; label: string; icon: React.ReactNode }[] = [
    { id: 'defaulters', label: isEn ? 'Defaulters & Reminders' : 'بقایا و ریمائنڈرز', icon: <BellRing className="h-4 w-4" /> },
    { id: 'exams', label: isEn ? 'Exam Analytics' : 'امتحانی تجزیہ', icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'promotion', label: isEn ? 'Promotion Wizard' : 'پروموشن وزرڈ', icon: <GraduationCap className="h-4 w-4" /> },
    { id: 'timetable', label: isEn ? 'Timetable Assistant' : 'ٹائم ٹیبل اسسٹنٹ', icon: <CalendarClock className="h-4 w-4" /> },
    { id: 'bulk', label: isEn ? 'Bulk Operations' : 'بلک آپریشنز', icon: <Layers className="h-4 w-4" /> },
  ];

  const pendingQueue = queue.filter((q) => q.status === 'pending' || q.status === 'snoozed');

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="p-2.5 rounded-2xl bg-emerald-600 text-white">
          <Sparkles className="h-5 w-5" />
        </div>
        <div>
          <h2 className="font-black text-lg text-stone-900 dark:text-stone-100">
            {isEn ? 'Advanced Center' : 'ایڈوانسڈ سینٹر'}
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {isEn
              ? 'Defaulter intelligence, exam analytics, smart promotion, timetable fixes and bulk tools — all from live data.'
              : 'بقایا تجزیہ، امتحانی رپورٹ، اسمارٹ پروموشن اور بلک ٹولز — سب اصل ڈیٹا سے۔'}
          </p>
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="cursor-pointer"><X className="h-4 w-4" /></button>
        </div>
      )}

      <div className="tab-scroll gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
              tab === t.id
                ? 'bg-emerald-600 text-white shadow-md'
                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-800'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'defaulters' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: isEn ? 'Defaulters' : 'بقایا طلباء', value: String(report.totals.defaulters) },
              { label: isEn ? 'Total Arrears' : 'کل بقایا', value: formatCurrency(report.totals.arrears) },
              { label: isEn ? 'Late Fine Due' : 'لیٹ فائن', value: formatCurrency(report.totals.lateFine) },
              { label: isEn ? 'Collection Rate (6 mo)' : 'وصولی شرح', value: `${report.totals.collectionRatePct}%` },
            ].map((k) => (
              <div key={k.label} className="bg-white dark:bg-stone-900 rounded-2xl p-4 border border-stone-200 dark:border-stone-800">
                <div className="text-[11px] font-bold text-stone-500 dark:text-stone-400">{k.label}</div>
                <div className="text-xl font-black text-stone-900 dark:text-stone-100 mt-1">{k.value}</div>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-stone-900 rounded-2xl p-4 border border-stone-200 dark:border-stone-800">
            <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-emerald-600" />
              {isEn ? 'Collection Trend' : 'وصولی کا رجحان'}
            </h3>
            <div className="mt-3 space-y-2">
              {report.trend.map((t) => (
                <div key={t.label} className="flex items-center gap-3 text-xs">
                  <span className="w-20 font-bold text-stone-600 dark:text-stone-300">{t.label}</span>
                  <div className="flex-1 h-3 rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                    <div className={`h-full ${barColor(t.ratePct)}`} style={{ width: `${Math.min(100, t.ratePct)}%` }} />
                  </div>
                  <span className="w-40 text-end font-mono text-stone-600 dark:text-stone-300">
                    {formatCurrency(t.collected)} / {formatCurrency(t.billed)} ({t.ratePct}%)
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
              {(
                [
                  ['current', isEn ? 'Current month' : 'موجودہ ماہ'],
                  ['oneMonth', isEn ? '1 month old' : '1 ماہ پرانا'],
                  ['twoMonths', isEn ? '2 months old' : '2 ماہ پرانا'],
                  ['threePlus', isEn ? '3+ months old' : '3+ ماہ پرانا'],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="rounded-xl bg-stone-50 dark:bg-stone-800 p-3">
                  <div className="font-bold text-stone-600 dark:text-stone-300">{label}</div>
                  <div className="font-black text-stone-900 dark:text-stone-100">
                    {report.totals.buckets[key].students} · {formatCurrency(report.totals.buckets[key].amount)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-stone-900 rounded-2xl p-4 border border-stone-200 dark:border-stone-800 overflow-x-auto">
            <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100 mb-3">
              {isEn ? 'Top Defaulters (risk-ranked)' : 'اہم بقایا طلباء'}
            </h3>
            {report.rows.length === 0 ? (
              <p className="text-xs text-stone-500">{isEn ? 'No defaulters — all fees are clear.' : 'کوئی بقایا نہیں — تمام فیس کلیئر ہے۔'}</p>
            ) : (
              <table className="w-full min-w-[720px] text-xs">
                <thead>
                  <tr className="text-start text-stone-500 dark:text-stone-400 border-b border-stone-200 dark:border-stone-800">
                    <th className="p-2 text-start">{isEn ? 'Student' : 'طالب علم'}</th>
                    <th className="p-2 text-start">{isEn ? 'Class' : 'کلاس'}</th>
                    <th className="p-2 text-start">{isEn ? 'Months' : 'ماہ'}</th>
                    <th className="p-2 text-end">{isEn ? 'Arrears' : 'بقایا'}</th>
                    <th className="p-2 text-end">{isEn ? 'Late Fine' : 'فائن'}</th>
                    <th className="p-2 text-center">{isEn ? 'Risk' : 'رسک'}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.rows.slice(0, 30).map((r) => (
                    <tr key={r.studentId} className="border-b border-stone-100 dark:border-stone-800">
                      <td className="p-2 font-bold text-stone-800 dark:text-stone-200">
                        {r.studentName} <span className="font-mono font-normal text-stone-400">{r.admissionNo}</span>
                        <div className="font-normal text-stone-400">{r.periods.map((p) => p.label).join(', ')}</div>
                      </td>
                      <td className="p-2">{r.className}</td>
                      <td className="p-2">{r.monthsOverdue}</td>
                      <td className="p-2 text-end font-mono font-bold">{formatCurrency(r.totalArrears)}</td>
                      <td className="p-2 text-end font-mono">{formatCurrency(r.totalLateFine)}</td>
                      <td className="p-2 text-center">
                        <span className={`px-2 py-0.5 rounded-full font-bold ${riskColor(r.riskBand)}`}>{r.riskBand} {r.riskScore}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="bg-white dark:bg-stone-900 rounded-2xl p-4 border border-stone-200 dark:border-stone-800 space-y-3">
            <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <Send className="h-4 w-4 text-emerald-600" />
              {waEnabled
                ? (isEn ? 'Reminder Queue (WhatsApp sending ON)' : 'Reminder Queue (WhatsApp send ON hai)')
                : (isEn ? 'Reminder Queue (in-app — office sends manually)' : 'ریمائنڈر قطار')}
            </h3>
            {!waEnabled && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 font-bold">
                {isEn
                  ? 'WhatsApp sending is off — turn it on in Settings → WhatsApp Alerts to send for real. "Mark Sent" only records that the office sent it manually.'
                  : 'WhatsApp sending off hai — asal send ke liye Settings → WhatsApp Alerts se on karein. "Mark Sent" sirf ye nishan lagata hai ke office ne khud bheja.'}
              </p>
            )}
            <textarea
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
              rows={2}
              className="w-full rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 p-3 text-xs text-stone-800 dark:text-stone-200"
            />
            <button
              type="button"
              onClick={generateReminders}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              {isEn ? 'Generate Reminders from Defaulters' : 'بقایا سے ریمائنڈرز بنائیں'}
            </button>
            {pendingQueue.length === 0 ? (
              <p className="text-xs text-stone-500">{isEn ? 'Queue is empty.' : 'قطار خالی ہے۔'}</p>
            ) : (
              <div className="space-y-2">
                {pendingQueue.slice(0, 25).map((q) => (
                  <div key={q.id} className="rounded-xl border border-stone-200 dark:border-stone-800 p-3 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-stone-800 dark:text-stone-200">{q.studentName}</span>
                      <span className="text-stone-400">{q.className} · {q.guardianPhone || '—'}</span>
                      <span className={`px-2 py-0.5 rounded-full font-bold ${riskColor(q.priority)}`}>{q.priority}</span>
                      <span className="font-mono font-bold">{formatCurrency(q.amountDue)}</span>
                      {q.status === 'snoozed' && <span className="text-amber-600 font-bold">Snoozed</span>}
                    </div>
                    <p className="text-stone-600 dark:text-stone-300">{q.message}</p>
                    {q.lastError && (
                      <p className="text-rose-600 dark:text-rose-400 font-bold break-all">{isEn ? 'Last send failed: ' : 'Aakhri send nahi hua: '}{q.lastError}</p>
                    )}
                    <div className="flex gap-2">
                      {waEnabled ? (
                        <button type="button" disabled={sendingId === q.id} onClick={() => sendReminderWhatsApp(q)} className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer flex items-center gap-1 disabled:opacity-50"><Send className="h-3 w-3" />{sendingId === q.id ? (isEn ? 'Sending…' : 'Bhej raha hai…') : (isEn ? 'Send via WhatsApp' : 'WhatsApp se Bhejein')}</button>
                      ) : (
                        <button type="button" onClick={() => persistQueue(updateReminderStatus(queue, q.id, 'sent'), isEn ? 'Marked as sent.' : 'بھیجا ہوا نشان زد۔')} className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer flex items-center gap-1"><Check className="h-3 w-3" />{isEn ? 'Mark Sent' : 'بھیج دیا'}</button>
                      )}
                      <button type="button" onClick={() => persistQueue(updateReminderStatus(queue, q.id, 'snoozed', { snoozeDays: 3 }), isEn ? 'Snoozed for 3 days.' : '3 دن کے لیے مؤخر۔')} className="px-3 py-1 rounded-lg bg-stone-100 dark:bg-stone-800 font-bold cursor-pointer">{isEn ? 'Snooze 3d' : 'مؤخر'}</button>
                      <button type="button" onClick={() => persistQueue(updateReminderStatus(queue, q.id, 'dismissed'), isEn ? 'Dismissed.' : 'خارج کر دیا۔')} className="px-3 py-1 rounded-lg bg-stone-100 dark:bg-stone-800 font-bold cursor-pointer">{isEn ? 'Dismiss' : 'خارج'}</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'exams' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={selectedExam?.id ?? ''}
              onChange={(e) => setExamId(Number(e.target.value))}
              className="rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs font-bold text-stone-800 dark:text-stone-200"
            >
              {exams.map((e) => (
                <option key={e.id} value={e.id}>{e.name} ({e.examType})</option>
              ))}
            </select>
            <InlineAdd kind="exam" label="+ Add Exam" onCreated={(ex) => { setRefreshTick((t) => t + 1); setExamId(ex.id); }} />
            {analytics && (
              <div className="text-xs font-bold text-stone-600 dark:text-stone-300">
                {isEn ? 'Average' : 'اوسط'} {analytics.overall.avgPct}% · {isEn ? 'Pass' : 'پاس'} {analytics.overall.passPct}% · {analytics.overall.students} {isEn ? 'students' : 'طلباء'}
                {analytics.improvement && (
                  <span className="ms-2 text-emerald-600">
                    {analytics.improvement.avgDeltaPct >= 0 ? '▲' : '▼'} {Math.abs(analytics.improvement.avgDeltaPct)}% vs {analytics.improvement.previousExamName} ({analytics.improvement.improvedStudents}↑ / {analytics.improvement.declinedStudents}↓)
                  </span>
                )}
              </div>
            )}
          </div>

          {!analytics || analytics.overall.students === 0 ? (
            <p className="text-xs text-stone-500">{isEn ? 'No results recorded for this exam yet.' : 'اس امتحان کے نتائج ابھی درج نہیں۔'}</p>
          ) : (
            <>
              <div className="bg-white dark:bg-stone-900 rounded-2xl p-4 border border-stone-200 dark:border-stone-800">
                <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100 mb-3">{isEn ? 'Subject Performance (weakest first)' : 'مضمون وار کارکردگی'}</h3>
                <div className="space-y-2">
                  {analytics.subjectStats.map((s) => (
                    <div key={s.subject} className="flex items-center gap-3 text-xs">
                      <span className="w-32 font-bold text-stone-700 dark:text-stone-300 truncate">
                        {s.subject} {s.isWeak && <AlertTriangle className="inline h-3.5 w-3.5 text-red-500" />}
                      </span>
                      <div className="flex-1 h-3 rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                        <div className={`h-full ${barColor(s.avgPct)}`} style={{ width: `${Math.min(100, s.avgPct)}%` }} />
                      </div>
                      <span className="w-44 text-end font-mono text-stone-600 dark:text-stone-300">
                        avg {s.avgPct}% · pass {s.passPct}% · {s.lowestPct}–{s.highestPct}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-4">
                <div className="bg-white dark:bg-stone-900 rounded-2xl p-4 border border-stone-200 dark:border-stone-800 overflow-x-auto">
                  <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100 mb-3">{isEn ? 'Class Comparison' : 'کلاس موازنہ'}</h3>
                  <table className="w-full min-w-[420px] text-xs">
                    <thead>
                      <tr className="text-stone-500 border-b border-stone-200 dark:border-stone-800">
                        <th className="p-2 text-start">{isEn ? 'Class' : 'کلاس'}</th>
                        <th className="p-2 text-center">{isEn ? 'Avg' : 'اوسط'}</th>
                        <th className="p-2 text-center">{isEn ? 'Pass' : 'پاس'}</th>
                        <th className="p-2 text-start">{isEn ? 'Topper' : 'ٹاپر'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.classComparison.map((c) => (
                        <tr key={c.className} className="border-b border-stone-100 dark:border-stone-800">
                          <td className="p-2 font-bold">{c.className} <span className="text-stone-400 font-normal">({c.students})</span></td>
                          <td className="p-2 text-center font-mono font-bold">{c.avgPct}%</td>
                          <td className="p-2 text-center font-mono">{c.passPct}%</td>
                          <td className="p-2">{c.topperName} ({c.topperPct}%)</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {Object.entries(analytics.gradeDistribution).sort().map(([g, n]) => (
                      <span key={g} className="px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-[11px] font-bold">{g}: {n}</span>
                    ))}
                  </div>
                </div>

                <div className="bg-white dark:bg-stone-900 rounded-2xl p-4 border border-stone-200 dark:border-stone-800">
                  <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100 mb-3">{isEn ? 'Students Needing Support' : 'مدد کے محتاج طلباء'}</h3>
                  {analytics.weakAreas.length === 0 ? (
                    <p className="text-xs text-stone-500">{isEn ? 'No weak areas detected.' : 'کوئی کمزور مضمون نہیں ملا۔'}</p>
                  ) : (
                    <div className="space-y-2 max-h-80 overflow-y-auto">
                      {analytics.weakAreas.slice(0, 20).map((w) => (
                        <div key={w.studentId} className="rounded-xl bg-stone-50 dark:bg-stone-800 p-3 text-xs">
                          <div className="font-bold text-stone-800 dark:text-stone-200">
                            {w.studentName} <span className="text-stone-400 font-normal">{w.className} · {w.overallPct}%</span>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {w.weakSubjects.map((s) => (
                              <span key={s.subject} className="px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-300 font-bold">
                                {s.subject} {s.pct}% (avg {s.classAvgPct}%)
                              </span>
                            ))}
                            {w.strongSubjects.map((s) => (
                              <span key={s.subject} className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 font-bold">
                                {s.subject} {s.pct}%
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'promotion' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-stone-900 rounded-2xl p-4 border border-stone-200 dark:border-stone-800 space-y-3">
            <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100">{isEn ? 'Smart Promotion Wizard' : 'اسمارٹ پروموشن وزرڈ'}</h3>
            <div className="flex flex-wrap gap-3 items-end">
              <label className="text-xs font-bold text-stone-600 dark:text-stone-300">
                {isEn ? 'Source Class' : 'ماخذ کلاس'}
                <select value={promoClassId ?? ''} onChange={(e) => setPromoClassId(e.target.value ? Number(e.target.value) : undefined)} className="mt-1 block rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs">
                  <option value="">{isEn ? 'All Classes' : 'تمام کلاسز'}</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <InlineAdd kind="class" label="+ Add Class" onCreated={(c) => setPromoClassId(c.id)} />
              <label className="text-xs font-bold text-stone-600 dark:text-stone-300">
                {isEn ? 'Pass Threshold %' : 'پاس حد %'}
                <input type="number" min={0} max={100} value={passThreshold} onChange={(e) => setPassThreshold(Number(e.target.value))} className="mt-1 block w-24 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs" />
              </label>
              <label className="text-xs font-bold text-stone-600 dark:text-stone-300 flex items-center gap-2 pb-2">
                <input type="checkbox" checked={adoptFee} onChange={(e) => setAdoptFee(e.target.checked)} />
                {isEn ? 'Adopt target class fee' : 'نئی کلاس کی فیس لگائیں'}
              </label>
              <button type="button" onClick={buildPlan} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">
                {isEn ? 'Build Promotion Plan' : 'پلان بنائیں'}
              </button>
            </div>
            <p className="text-[11px] text-stone-500">
              {isEn
                ? 'Decisions come from each student\'s latest final-exam result. Outstanding arrears are snapshotted and carried into the new session.'
                : 'فیصلہ ہر طالب علم کے آخری فائنل امتحان کے نتیجے سے ہوتا ہے۔ بقایا نئے سیشن میں منتقل ہوتا ہے۔'}
            </p>
          </div>

          {plan && (
            <div className="bg-white dark:bg-stone-900 rounded-2xl p-4 border border-stone-200 dark:border-stone-800 space-y-3">
              <div className="flex flex-wrap gap-2 text-xs font-bold">
                <span className="px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300">{isEn ? 'Promoted' : 'پروموشن'}: {plan.summary.promoted}</span>
                <span className="px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300">{isEn ? 'Retained' : 'روکے گئے'}: {plan.summary.retained}</span>
                <span className="px-3 py-1 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-800 dark:text-indigo-300">{isEn ? 'Graduated' : 'فارغ'}: {plan.summary.graduated}</span>
                <span className="px-3 py-1 rounded-full bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-300">{isEn ? 'Arrears carried' : 'منتقل بقایا'}: {formatCurrency(plan.summary.totalArrearsCarried)}</span>
              </div>
              {plan.summary.capacityWarnings.map((w) => (
                <div key={w} className="text-xs font-bold text-red-700 dark:text-red-300 flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5" />{w}</div>
              ))}
              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="w-full min-w-[760px] text-xs">
                  <thead>
                    <tr className="text-stone-500 border-b border-stone-200 dark:border-stone-800">
                      <th className="p-2 text-start">{isEn ? 'Student' : 'طالب علم'}</th>
                      <th className="p-2 text-start">{isEn ? 'From → To' : 'سے ← تک'}</th>
                      <th className="p-2 text-center">{isEn ? 'Exam %' : 'امتحان %'}</th>
                      <th className="p-2 text-end">{isEn ? 'Arrears' : 'بقایا'}</th>
                      <th className="p-2 text-end">{isEn ? 'New Fee' : 'نئی فیس'}</th>
                      <th className="p-2 text-center">{isEn ? 'Decision' : 'فیصلہ'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.rows.map((r) => (
                      <tr key={r.studentId} className="border-b border-stone-100 dark:border-stone-800">
                        <td className="p-2 font-bold">{r.studentName}<div className="font-normal text-stone-400">{r.reason}</div></td>
                        <td className="p-2">{r.fromClassName} → {r.toClassName}</td>
                        <td className="p-2 text-center font-mono">{r.examPct !== undefined ? `${r.examPct}%` : '—'}</td>
                        <td className="p-2 text-end font-mono">{formatCurrency(r.arrearsCarried)}</td>
                        <td className="p-2 text-end font-mono">{formatCurrency(r.newMonthlyFee)}</td>
                        <td className="p-2 text-center">
                          <select
                            value={overrides[r.studentId] || r.decision}
                            onChange={(e) => {
                              const v = e.target.value as 'Promoted' | 'Retained' | 'Graduated';
                              setOverrides((prev) => ({ ...prev, [r.studentId]: v }));
                            }}
                            className="rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-2 py-1 text-[11px] font-bold"
                          >
                            <option value="Promoted">Promoted</option>
                            <option value="Retained">Retained</option>
                            <option value="Graduated">Graduated</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={buildPlan} className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-xs font-bold cursor-pointer">{isEn ? 'Rebuild with Overrides' : 'تبدیلیوں کے ساتھ دوبارہ'}</button>
                <button type="button" onClick={executePlan} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">{isEn ? 'Execute Promotion' : 'پروموشن مکمل کریں'}</button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'timetable' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-stone-900 rounded-2xl p-4 border border-stone-200 dark:border-stone-800">
            <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100 mb-2">
              {isEn ? `Clashes Found: ${detectTimetableClashes(periods).length}` : `تصادم: ${detectTimetableClashes(periods).length}`}
            </h3>
            {fixes.length === 0 ? (
              <p className="text-xs text-emerald-700 dark:text-emerald-300 font-bold">{isEn ? 'Timetable is clash-free.' : 'ٹائم ٹیبل میں کوئی تصادم نہیں۔'}</p>
            ) : (
              <div className="space-y-3">
                {fixes.map((f, i) => (
                  <div key={i} className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50/50 dark:bg-red-900/10 p-3 text-xs space-y-2">
                    <div className="font-bold text-red-800 dark:text-red-300 flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5" />{f.clash.description}
                    </div>
                    <div className="text-stone-600 dark:text-stone-300">
                      {isEn ? 'Suggested move:' : 'تجویز:'} <b>{f.moveLabel}</b>
                    </div>
                    {f.suggestions.length === 0 ? (
                      <div className="text-stone-500">{isEn ? 'No free slot found — add a room/period or swap manually.' : 'کوئی خالی جگہ نہیں ملی۔'}</div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {f.suggestions.map((s, si) => (
                          <button
                            key={si}
                            type="button"
                            onClick={() => applyFix(f.movePeriodId, s)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                          >
                            {s.dayOfWeek} P{s.periodNumber} · {s.roomNo} ({s.score})
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-stone-900 rounded-2xl p-4 border border-stone-200 dark:border-stone-800">
            <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100 mb-3 flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-600" />
              {isEn ? 'Teacher Workload (periods / week)' : 'اساتذہ کا بوجھ'}
            </h3>
            <div className="space-y-2">
              {workloads.map((w) => (
                <div key={w.teacherId} className="flex items-center gap-3 text-xs">
                  <span className="w-36 font-bold text-stone-700 dark:text-stone-300 truncate">{w.teacherName}</span>
                  <div className="flex-1 h-3 rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                    <div className="h-full bg-indigo-500" style={{ width: `${Math.min(100, (w.periodsPerWeek / Math.max(1, workloads[0]?.periodsPerWeek || 1)) * 100)}%` }} />
                  </div>
                  <span className="w-44 text-end font-mono text-stone-600 dark:text-stone-300">
                    {w.periodsPerWeek} · {w.classesTaught} {isEn ? 'classes' : 'کلاسز'} · {w.busiestDay}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'bulk' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-stone-900 rounded-2xl p-4 border border-stone-200 dark:border-stone-800 space-y-3">
            <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100">{isEn ? 'Bulk Fee Concession' : 'بلک فیس رعایت'}</h3>
            <div className="flex flex-wrap gap-3 items-end">
              <label className="text-xs font-bold text-stone-600 dark:text-stone-300">
                {isEn ? 'Class' : 'کلاس'}
                <select value={bulkClassId ?? ''} onChange={(e) => setBulkClassId(e.target.value ? Number(e.target.value) : undefined)} className="mt-1 block rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs">
                  <option value="">{isEn ? 'All Classes' : 'تمام کلاسز'}</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <InlineAdd kind="class" label="+ Add Class" onCreated={(c) => setBulkClassId(c.id)} />
              <label className="text-xs font-bold text-stone-600 dark:text-stone-300">
                {isEn ? 'Concession %' : 'رعایت %'}
                <input type="number" min={0} max={100} value={bulkPct} onChange={(e) => setBulkPct(Number(e.target.value))} className="mt-1 block w-24 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs" />
              </label>
              <label className="text-xs font-bold text-stone-600 dark:text-stone-300">
                {isEn ? 'Reason' : 'وجہ'}
                <input value={bulkReason} onChange={(e) => setBulkReason(e.target.value)} className="mt-1 block w-44 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs" />
              </label>
            </div>
            <div className="text-xs font-bold text-stone-700 dark:text-stone-300">
              {isEn ? 'Affected' : 'متاثر'}: {concessionPlan.affected} · {isEn ? 'Monthly impact' : 'ماہانہ اثر'}:{' '}
              <span className={concessionPlan.totalMonthlyDelta < 0 ? 'text-red-600' : 'text-emerald-600'}>
                {formatCurrency(Math.abs(concessionPlan.totalMonthlyDelta))}{concessionPlan.totalMonthlyDelta < 0 ? ' ↓' : ' ↑'}
              </span>
            </div>
            <div className="overflow-x-auto max-h-64 overflow-y-auto">
              <table className="w-full min-w-[620px] text-xs">
                <thead>
                  <tr className="text-stone-500 border-b border-stone-200 dark:border-stone-800">
                    <th className="p-2 text-start">{isEn ? 'Student' : 'طالب علم'}</th>
                    <th className="p-2 text-end">{isEn ? 'Fee' : 'فیس'}</th>
                    <th className="p-2 text-center">%</th>
                    <th className="p-2 text-end">{isEn ? 'Old Net' : 'پرانا'}</th>
                    <th className="p-2 text-end">{isEn ? 'New Net' : 'نیا'}</th>
                    <th className="p-2 text-end">Δ</th>
                  </tr>
                </thead>
                <tbody>
                  {concessionPlan.rows.slice(0, 40).map((r) => (
                    <tr key={r.studentId} className="border-b border-stone-100 dark:border-stone-800">
                      <td className="p-2 font-bold">{r.studentName} <span className="text-stone-400 font-normal">{r.className}</span></td>
                      <td className="p-2 text-end font-mono">{formatCurrency(r.monthlyFee)}</td>
                      <td className="p-2 text-center font-mono">{r.currentPct}% → {r.newPct}%</td>
                      <td className="p-2 text-end font-mono">{formatCurrency(r.currentNet)}</td>
                      <td className="p-2 text-end font-mono font-bold">{formatCurrency(r.newNet)}</td>
                      <td className="p-2 text-end font-mono">{formatCurrency(Math.abs(r.monthlyDelta))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button
              type="button"
              onClick={() => {
                if (!window.confirm(isEn ? `Apply ${bulkPct}% concession to ${concessionPlan.affected} students?` : `${concessionPlan.affected} طلباء پر ${bulkPct}% رعایت لگائیں؟`)) return;
                const changed = dataService.applyBulkConcession(concessionPlan.rows, bulkReason);
                bump(isEn ? `Concession applied (${changed} students changed).` : `رعایت لگ گئی (${changed} تبدیلیاں)۔`);
              }}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              {isEn ? 'Apply Concession' : 'رعایت لگائیں'}
            </button>
          </div>

          <div className="bg-white dark:bg-stone-900 rounded-2xl p-4 border border-stone-200 dark:border-stone-800 space-y-3">
            <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <MessageSquareText className="h-4 w-4 text-emerald-600" />
              {isEn ? 'Bulk Message Preview (in-app queue)' : 'بلک پیغام پیش نظارہ'}
            </h3>
            <div className="flex flex-wrap gap-3">
              <select value={msgTemplateId} onChange={(e) => setMsgTemplateId(e.target.value)} className="rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs font-bold">
                {BULK_MESSAGE_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
              <input
                value={customTemplate}
                onChange={(e) => setCustomTemplate(e.target.value)}
                placeholder={isEn ? 'Or type a custom template… {studentName} {amount}' : 'یا اپنا پیغام لکھیں…'}
                className="flex-1 min-w-[220px] rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
              />
            </div>
            <div className="text-xs font-bold text-stone-600 dark:text-stone-300">
              {messagePreview.length} {isEn ? 'recipients' : 'وصول کنندگان'} · {messagePreview.reduce((s, m) => s + m.segments, 0)} SMS {isEn ? 'segments' : 'حصے'} · {messagePreview.filter((m) => !m.phone).length} {isEn ? 'without phone' : 'بغیر فون'}
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {messagePreview.slice(0, 15).map((m) => (
                <div key={m.studentId} className="rounded-xl bg-stone-50 dark:bg-stone-800 p-3 text-xs">
                  <div className="font-bold text-stone-800 dark:text-stone-200">{m.studentName} <span className="text-stone-400 font-normal">{m.className} · {m.phone || '—'} · {m.segments} seg</span></div>
                  <p className="text-stone-600 dark:text-stone-300 mt-1">{m.message}</p>
                </div>
              ))}
            </div>
            <button type="button" onClick={queueBulkMessages} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">
              {isEn ? 'Queue Messages for Manual Sending' : 'پیغامات قطار میں ڈالیں'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
