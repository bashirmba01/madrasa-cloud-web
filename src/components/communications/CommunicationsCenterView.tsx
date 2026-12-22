import React, { useState, useMemo, useEffect } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { dataService } from '../../services/dataService';
import { InlineAdd } from '../common/InlineAdd';
import { SchoolNotice, SmsAlertRecord, HomeworkDiaryEntry } from '../../types';
import { createWhatsAppLink, getLocalTodayIso, toLocalIsoDate } from '../../utils/formatters';
import {
  normalizePkPhone,
  resolveBroadcastRecipients,
  validateNotice,
  validateDiaryEntry,
  validateSmsForm,
} from './commsLogic';
import {
  Bell,
  MessageSquare,
  BookOpen,
  Plus,
  Trash2,
  Send,
  Sparkles,
  Calendar,
  Clock,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Search,
  Filter,
  ExternalLink,
  Users,
  Smartphone,
  Share2,
} from 'lucide-react';

export const CommunicationsCenterView: React.FC = () => {
  const { language } = useLanguage();
  const isEn = language === 'en';
  const settings = dataService.getSettings();
  const classes = dataService.getClasses();
  const students = dataService.getStudents();
  const teachers = dataService.getTeachers();

  const [activeTab, setActiveTab] = useState<'notice_board' | 'sms_alerts' | 'student_diary'>('notice_board');

  // ================= 1. NOTICE BOARD =================
  const [notices, setNotices] = useState<SchoolNotice[]>(() => dataService.getSchoolNotices());
  const [noticeSearch, setNoticeSearch] = useState('');
  const [noticeCategory, setNoticeCategory] = useState<string>('all');
  const [isNewNoticeModal, setIsNewNoticeModal] = useState(false);
  const [noticeForm, setNoticeForm] = useState({
    titleUrdu: '',
    titleEn: '',
    contentUrdu: '',
    contentEn: '',
    category: 'general' as SchoolNotice['category'],
    priority: 'medium' as SchoolNotice['priority'],
    targetAudience: 'all' as SchoolNotice['targetAudience'],
    date: getLocalTodayIso(),
  });

  const filteredNotices = useMemo(() => {
    return notices.filter((n) => {
      if (noticeCategory !== 'all' && n.category !== noticeCategory) return false;
      const q = noticeSearch.toLowerCase().trim();
      if (!q) return true;
      const title = (n.title || n.titleEn || '').toLowerCase();
      const titleUrdu = (n.titleUrdu || '').toLowerCase();
      const content = (n.content || n.contentEn || '').toLowerCase();
      const contentUrdu = (n.contentUrdu || '').toLowerCase();
      return (
        title.includes(q) ||
        titleUrdu.includes(q) ||
        content.includes(q) ||
        contentUrdu.includes(q)
      );
    });
  }, [notices, noticeCategory, noticeSearch]);

  const [noticeErrors, setNoticeErrors] = useState<string[]>([]);
  const [smsErrors, setSmsErrors] = useState<string[]>([]);
  const [smsNotice, setSmsNotice] = useState<string | null>(null);
  const [diaryErrors, setDiaryErrors] = useState<string[]>([]);

  const handleCreateNotice = (e: React.FormEvent) => {
    e.preventDefault();
    // Group C: trim-based validation with visible errors (whitespace
    // titles and blank content used to publish), and Urdu fields are no
    // longer silently filled with the English text.
    const errors = validateNotice({
      titleEn: noticeForm.titleEn,
      titleUrdu: noticeForm.titleUrdu,
      content: noticeForm.contentEn,
      contentUrdu: noticeForm.contentUrdu,
      targetAudience: noticeForm.targetAudience,
      date: noticeForm.date,
    });
    if (errors.length > 0) {
      setNoticeErrors(errors);
      return;
    }
    setNoticeErrors([]);
    const titleVal = noticeForm.titleEn.trim() || noticeForm.titleUrdu.trim();
    const contentVal = noticeForm.contentEn.trim() || noticeForm.contentUrdu.trim();
    const created = dataService.saveSchoolNotice({
      title: titleVal,
      titleEn: noticeForm.titleEn.trim() || titleVal,
      titleUrdu: noticeForm.titleUrdu.trim(),
      content: contentVal,
      contentEn: noticeForm.contentEn.trim() || contentVal,
      contentUrdu: noticeForm.contentUrdu.trim(),
      category: noticeForm.category,
      priority: noticeForm.priority,
      targetAudience: noticeForm.targetAudience,
      date: noticeForm.date,
      author: dataService.getCurrentUser()?.fullName || 'School Office',
    });
    if (noticeCategory !== 'all' && noticeCategory !== created.category) {
      setNoticeCategory('all');
    }
    if (noticeSearch) setNoticeSearch('');
    setNotices([...dataService.getSchoolNotices()]);
    setIsNewNoticeModal(false);
    setNoticeForm({
      titleUrdu: '',
      titleEn: '',
      contentUrdu: '',
      contentEn: '',
      category: 'general',
      priority: 'medium',
      targetAudience: 'all',
      date: getLocalTodayIso(),
    });
  };

  const handleDeleteNotice = (id: string) => {
    if (confirm(isEn ? 'Delete this school circular?' : 'کیا آپ یہ نوٹس حذف کرنا چاہتے ہیں؟')) {
      dataService.deleteSchoolNotice(id);
      setNotices(dataService.getSchoolNotices());
    }
  };

  // ================= 2. SMS ALERTS & WHATSAPP =================
  const [smsAlerts, setSmsAlerts] = useState<SmsAlertRecord[]>(() => dataService.getSmsAlerts());
  const [smsSearch, setSmsSearch] = useState('');
  const [smsType, setSmsType] = useState<string>('all');
  const [isSendSmsModal, setIsSendSmsModal] = useState(false);
  const [smsForm, setSmsForm] = useState({
    type: 'Fee Reminder' as SmsAlertRecord['type'],
    recipientType: 'Parent' as SmsAlertRecord['recipientType'],
    recipientName: '',
    phone: '',
    messageEn: '',
    messageUrdu: '',
  });

  const filteredSms = useMemo(() => {
    return smsAlerts.filter((s) => {
      if (smsType !== 'all' && s.type !== smsType) return false;
      const q = smsSearch.toLowerCase().trim();
      if (!q) return true;
      const phoneVal = s.phone || s.recipientPhone || '';
      const msg = s.message || s.messageEn || s.messageUrdu || '';
      return (
        s.recipientName.toLowerCase().includes(q) ||
        phoneVal.includes(q) ||
        msg.toLowerCase().includes(q)
      );
    });
  }, [smsAlerts, smsType, smsSearch]);

  const handleSendSms = (e: React.FormEvent) => {
    e.preventDefault();
    const message = smsForm.messageEn.trim() || smsForm.messageUrdu.trim();
    const errors = validateSmsForm({
      recipientType: smsForm.recipientType || 'Parent',
      phone: smsForm.phone,
      message,
    });
    if (errors.length > 0) {
      setSmsErrors(errors);
      return;
    }
    setSmsErrors([]);

    // Group C: no SMS gateway is connected, so records are an honest
    // outbox (status Queued, cost 0). "Broadcast All" used to send only
    // to the single typed phone; it now queues one record per unique
    // guardian phone of active students.
    if (String(smsForm.recipientType).toLowerCase() === 'all') {
      const { recipients, skipped } = resolveBroadcastRecipients(students);
      if (recipients.length === 0) {
        setSmsErrors([isEn
          ? 'No active students have a valid guardian phone number — nothing was queued.'
          : 'کسی فعال طالب علم کا درست سرپرست فون نمبر موجود نہیں — کچھ محفوظ نہیں ہوا۔']);
        return;
      }
      for (const r of recipients) {
        dataService.sendSmsAlert({
          type: smsForm.type,
          recipientType: smsForm.recipientType,
          recipientName: `Guardian of ${r.studentName}`,
          phone: r.guardianPhone,
          messageEn: smsForm.messageEn.trim() || message,
          messageUrdu: smsForm.messageUrdu.trim() || message,
        });
      }
      setSmsAlerts(dataService.getSmsAlerts());
      setIsSendSmsModal(false);
      setSmsNotice(isEn
        ? `Queued for ${recipients.length} guardian(s)${skipped.length > 0 ? `; ${skipped.length} student(s) skipped (no valid guardian phone)` : ''}. No SMS gateway is connected — use the WhatsApp button on each row to actually send.`
        : `${recipients.length} سرپرستوں کے لیے قطار میں محفوظ ہو گیا${skipped.length > 0 ? `؛ ${skipped.length} طلباء چھوڑے گئے (درست فون نمبر نہیں)` : ''}۔ ایس ایم ایس گیٹ وے منسلک نہیں — بھیجنے کے لیے ہر قطار کا واٹس ایپ بٹن استعمال کریں۔`);
      return;
    }

    const normalized = normalizePkPhone(smsForm.phone)!;
    dataService.sendSmsAlert({
      type: smsForm.type,
      recipientType: smsForm.recipientType,
      recipientName: smsForm.recipientName.trim() || 'Guardian',
      phone: normalized,
      messageEn: smsForm.messageEn.trim() || message,
      messageUrdu: smsForm.messageUrdu.trim() || message,
    });
    setSmsAlerts(dataService.getSmsAlerts());
    setIsSendSmsModal(false);

    // WhatsApp is the actual sending channel (deep link, user presses send).
    const waUrl = createWhatsAppLink(normalized, message);
    if (confirm(isEn ? 'Saved to outbox as Queued (no SMS gateway connected). Open WhatsApp to send this message now?' : 'پیغام آؤٹ باکس میں محفوظ ہو گیا (ایس ایم ایس گیٹ وے منسلک نہیں)۔ کیا آپ ابھی واٹس ایپ سے بھیجنا چاہتے ہیں؟')) {
      window.open(waUrl, '_blank');
    }
  };

  // ================= 3. STUDENT DIARY / HOMEWORK =================
  const [diaryList, setDiaryList] = useState<HomeworkDiaryEntry[]>(() => dataService.getHomeworkDiary());
  useEffect(() => {
    const refreshAll = () => {
      setNotices([...dataService.getSchoolNotices()]);
      setSmsAlerts([...dataService.getSmsAlerts()]);
      setDiaryList([...dataService.getHomeworkDiary()]);
    };
    window.addEventListener('madrasa_db_ready', refreshAll);
    window.addEventListener('madrasa_data_updated', refreshAll);
    return () => {
      window.removeEventListener('madrasa_db_ready', refreshAll);
      window.removeEventListener('madrasa_data_updated', refreshAll);
    };
  }, []);
  const [diaryClassFilter, setDiaryClassFilter] = useState<string>('all');
  const [isAddDiaryModal, setIsAddDiaryModal] = useState(false);
  // Group C: the diary form used to be prefilled with sample homework —
  // one click published fake homework as real. Start empty.
  const [diaryForm, setDiaryForm] = useState({
    classId: classes[0]?.id || 0,
    className: classes[0]?.name || '',
    subjectName: '',
    teacherId: teachers[0]?.id || 0,
    teacherName: teachers[0]?.fullName || '',
    dateAssigned: getLocalTodayIso(),
    submissionDate: toLocalIsoDate(new Date(Date.now() + 86400000)),
    chapterTopic: '',
    homeworkText: '',
    homeworkTextUrdu: '',
  });

  const filteredDiary = useMemo(() => {
    return diaryList.filter((d) => {
      if (diaryClassFilter !== 'all' && String(d.classId) !== diaryClassFilter) return false;
      return true;
    });
  }, [diaryList, diaryClassFilter]);

  const handleSaveDiary = (e: React.FormEvent) => {
    e.preventDefault();
    const errors = validateDiaryEntry(
      {
        classId: Number(diaryForm.classId),
        subject: diaryForm.subjectName,
        topic: diaryForm.chapterTopic,
        homeworkTask: diaryForm.homeworkText,
        dateAssigned: diaryForm.dateAssigned,
        submissionDate: diaryForm.submissionDate,
        teacherId: Number(diaryForm.teacherId) || undefined,
      },
      {
        classExists: (id) => classes.some((c) => c.id === id),
        teacherExists: (id) => teachers.some((t) => t.id === id),
      }
    );
    if (classes.length === 0) errors.push(isEn ? 'No classes exist yet — create a class first.' : 'ابھی کوئی کلاس موجود نہیں۔');
    if (teachers.length === 0) errors.push(isEn ? 'No teachers exist yet — add a teacher first.' : 'ابھی کوئی استاد موجود نہیں۔');
    if (errors.length > 0) {
      setDiaryErrors(errors);
      return;
    }
    setDiaryErrors([]);
    const selClass = classes.find((c) => c.id === Number(diaryForm.classId))!;
    const selTeacher = teachers.find((t) => t.id === Number(diaryForm.teacherId));
    dataService.saveHomeworkDiary({
      id: `hw_${Date.now()}`,
      classId: selClass.id,
      className: selClass.section ? `${selClass.name} - ${selClass.section}` : selClass.name,
      subjectName: diaryForm.subjectName.trim(),
      teacherName: selTeacher?.fullName || diaryForm.teacherName.trim(),
      dateAssigned: diaryForm.dateAssigned,
      submissionDate: diaryForm.submissionDate,
      chapterTopic: diaryForm.chapterTopic.trim(),
      homeworkText: diaryForm.homeworkText.trim(),
      homeworkTextUrdu: diaryForm.homeworkTextUrdu.trim(),
    });
    setDiaryList(dataService.getHomeworkDiary());
    setIsAddDiaryModal(false);
  };

  const handleDeleteDiary = (id: string) => {
    if (confirm(isEn ? 'Delete this homework entry?' : 'کیا آپ یہ ڈائری اینٹری حذف کرنا چاہتے ہیں؟')) {
      dataService.deleteHomeworkDiary(id);
      setDiaryList(dataService.getHomeworkDiary());
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="preserve-dark relative overflow-hidden rounded-3xl bg-gradient-to-br from-stone-900 via-teal-950 to-stone-950 p-6 sm:p-8 text-white shadow-2xl border border-teal-500/20">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-500/10 border border-teal-500/30 text-teal-400 text-xs font-bold uppercase tracking-wider mb-2">
              <MessageSquare className="w-3.5 h-3.5" />
              {isEn ? 'Campus Communication Hub' : 'کیمپس مواصلاتی مرکز و رابطہ'}
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-3">
              {isEn ? 'Notice Board, SMS Alerts & Student Diary' : 'نوٹس بورڈ، ایس ایم ایس الرٹس و اسٹوڈنٹ ڈائری'}
            </h1>
            <p className="text-stone-300 text-sm mt-1 max-w-2xl">
              {isEn
                ? 'Centralized broadcast notices, automated parent SMS/WhatsApp notifications, and daily homework diary for all classes.'
                : 'تمام کلاسز کے لیے مرکزی نوٹس بورڈ، والدین کو فوری ایس ایم ایس و واٹس ایپ الرٹس اور روزانہ کا تدریسی ہوم ورک لاگ۔'}
            </p>
          </div>

          {/* Sub-Tab Navigation Switcher */}
          <div className="tab-scroll items-center gap-1.5 p-1.5 rounded-2xl bg-white/10 backdrop-blur-md border border-white/10 max-w-full">
            <button
              onClick={() => setActiveTab('notice_board')}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'notice_board'
                  ? 'bg-teal-500 text-stone-950 shadow-lg font-black'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              <Bell className="w-4 h-4" />
              {isEn ? 'Notice Board' : 'نوٹس بورڈ'}
            </button>
            <button
              onClick={() => setActiveTab('sms_alerts')}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'sms_alerts'
                  ? 'bg-teal-500 text-stone-950 shadow-lg font-black'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              <Smartphone className="w-4 h-4" />
              {isEn ? 'SMS & WhatsApp' : 'ایس ایم ایس و الرٹس'}
            </button>
            <button
              onClick={() => setActiveTab('student_diary')}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'student_diary'
                  ? 'bg-teal-500 text-stone-950 shadow-lg font-black'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              {isEn ? 'Student Diary / HW' : 'اسٹوڈنٹ ڈائری'}
            </button>
          </div>
        </div>
      </div>

      {/* ======================= TAB 1: NOTICE BOARD ======================= */}
      {activeTab === 'notice_board' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white dark:bg-stone-900 p-4 rounded-2xl border border-stone-200 dark:border-stone-800">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={isEn ? 'Search circulars...' : 'نوٹس تلاش کریں...'}
                value={noticeSearch}
                onChange={(e) => setNoticeSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl text-xs font-semibold focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <select
                value={noticeCategory}
                onChange={(e) => setNoticeCategory(e.target.value)}
                className="px-3 py-1.5 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl text-xs font-semibold"
              >
                <option value="all">{isEn ? 'All Categories' : 'تمام کیٹیگریز'}</option>
                <option value="general">{isEn ? 'General' : 'عمومی'}</option>
                <option value="exam">{isEn ? 'Exams' : 'امتحانات'}</option>
                <option value="event">{isEn ? 'Events & Sports' : 'تقاریب و کھیل'}</option>
                <option value="urgent">{isEn ? 'Urgent Circulars' : 'ضروری اعلانات'}</option>
              </select>

              <button
                onClick={() => setIsNewNoticeModal(true)}
                className="pill-nowrap px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md cursor-pointer ml-auto sm:ml-0"
              >
                <Plus className="w-3.5 h-3.5" />
                {isEn ? 'Publish Circular' : 'نیا نوٹس جاری کریں'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredNotices.map((n) => {
              const isUrgent = n.priority === 'urgent' || n.priority === 'high';
              return (
                <div
                  key={n.id}
                  className={`rounded-2xl p-5 border flex flex-col justify-between bg-white dark:bg-stone-900 transition-all hover:shadow-lg ${
                    isUrgent
                      ? 'border-rose-500/40 bg-rose-50/20 dark:bg-rose-950/10'
                      : 'border-stone-200 dark:border-stone-800'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                          n.priority === 'urgent'
                            ? 'bg-rose-600 text-white'
                            : n.priority === 'high'
                            ? 'bg-amber-500 text-white'
                            : 'bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-400'
                        }`}
                      >
                        {n.priority} • {n.category}
                      </span>
                      <span className="text-[11px] text-stone-400 font-mono">{n.date}</span>
                    </div>

                    <h3 className="text-base font-black text-stone-900 dark:text-stone-100">
                      {isEn ? n.titleEn : n.titleUrdu}
                    </h3>
                    {isEn && n.titleUrdu && (
                      <p className="text-xs text-stone-400 mt-0.5 font-urdu text-right" dir="rtl">
                        {n.titleUrdu}
                      </p>
                    )}

                    <p className="text-xs text-stone-600 dark:text-stone-300 mt-2.5 leading-relaxed">
                      {isEn ? n.contentEn : n.contentUrdu}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-4 mt-4 border-t border-stone-100 dark:border-stone-800 text-[11px] text-stone-400">
                    <span className="flex items-center gap-1 font-semibold">
                      <Users className="w-3 h-3 text-stone-400" />
                      Target: {n.targetAudience}
                    </span>
                    <button
                      onClick={() => handleDeleteNotice(n.id)}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-stone-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
            {filteredNotices.length === 0 && (
              <div className="col-span-full py-12 text-center rounded-2xl border border-dashed border-stone-200 dark:border-stone-800 text-stone-400 text-xs">
                {isEn ? 'No school notices published yet. Click "+ Publish Notice" to create one.' : 'ابھی کوئی کیمپس نوٹس شائع نہیں ہوا۔'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ======================= TAB 2: SMS ALERTS & WHATSAPP ======================= */}
      {activeTab === 'sms_alerts' && (
        <div className="space-y-4">
          {smsNotice && (
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-bold flex items-start justify-between gap-3">
              <span>{smsNotice}</span>
              <button onClick={() => setSmsNotice(null)} className="shrink-0 cursor-pointer">✕</button>
            </div>
          )}
          <div className="p-3 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 text-[11px] font-semibold">
            {isEn
              ? 'How sending works: alerts are saved to the outbox as "Queued". No SMS gateway is connected, so use the WhatsApp button on a row to actually deliver the message.'
              : 'طریقہ کار: الرٹس "قطار میں" محفوظ ہوتے ہیں۔ ایس ایم ایس گیٹ وے منسلک نہیں، اس لیے پیغام بھیجنے کے لیے قطار کا واٹس ایپ بٹن استعمال کریں۔'}
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white dark:bg-stone-900 p-4 rounded-2xl border border-stone-200 dark:border-stone-800">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={isEn ? 'Search SMS history...' : 'ایس ایم ایس لاگ تلاش کریں...'}
                value={smsSearch}
                onChange={(e) => setSmsSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl text-xs font-semibold focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <select
                value={smsType}
                onChange={(e) => setSmsType(e.target.value)}
                className="px-3 py-1.5 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl text-xs font-semibold"
              >
                <option value="all">{isEn ? 'All Alert Types' : 'تمام الرٹس'}</option>
                <option value="Fee Reminder">Fee Reminder</option>
                <option value="Absence Alert">Absence Alert</option>
                <option value="Exam Result">Exam Result</option>
                <option value="General Announcement">General Announcement</option>
              </select>

              <button
                onClick={() => setIsSendSmsModal(true)}
                className="pill-nowrap px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md cursor-pointer ml-auto sm:ml-0"
              >
                <Send className="w-3.5 h-3.5" />
                {isEn ? 'Dispatch SMS / WhatsApp' : 'نیا الرٹ بھیجیں'}
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-xs text-left sticky-first-col">
                <thead className="bg-stone-50 dark:bg-stone-800/60 border-b border-stone-200 dark:border-stone-800 font-bold text-stone-500 uppercase">
                  <tr>
                    <th className="py-3 px-4">{isEn ? 'Recipient' : 'وصول کنندہ'}</th>
                    <th className="py-3 px-4">{isEn ? 'Phone / WhatsApp' : 'فون نمبر'}</th>
                    <th className="py-3 px-4">{isEn ? 'Alert Category' : 'نوعیت'}</th>
                    <th className="py-3 px-4">{isEn ? 'Message Body' : 'پیغام'}</th>
                    <th className="py-3 px-4">{isEn ? 'Sent At' : 'تاریخ و وقت'}</th>
                    <th className="py-3 px-4">{isEn ? 'Status' : 'اسٹیٹس'}</th>
                    <th className="py-3 px-4 text-right">{isEn ? 'Action' : 'ایکشن'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {filteredSms.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-12 px-4 text-center text-stone-400 text-xs">
                        <span className="block text-2xl mb-2">📭</span>
                        {smsAlerts.length === 0
                          ? (isEn ? 'No SMS or WhatsApp alerts sent yet. Click "Dispatch SMS / WhatsApp" to send your first alert to parents.' : 'ابھی کوئی ایس ایم ایس یا واٹس ایپ الرٹ نہیں بھیجا گیا۔ پہلا الرٹ بھیجنے کے لیے "نیا الرٹ بھیجیں" پر کلک کریں۔')
                          : (isEn ? 'No messages match your search or filter. Try clearing the search.' : 'آپ کی تلاش یا فلٹر سے کوئی پیغام نہیں ملا۔ تلاش صاف کر کے دوبارہ دیکھیں۔')}
                      </td>
                    </tr>
                  )}
                  {filteredSms.map((item) => {
                    const phoneStr = item.phone || item.recipientPhone || '';
                    const cleanPhone = phoneStr.replace(/[^0-9]/g, '');
                    const waText = encodeURIComponent(item.messageEn || item.messageUrdu || item.message || '');
                    const waLink = `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${waText}`;

                    return (
                      <tr key={item.id} className="hover:bg-stone-50/50 dark:hover:bg-stone-800/30">
                        <td className="py-3 px-4 font-bold text-stone-900 dark:text-stone-100">
                          {item.recipientName}
                          <span className="block text-[10px] text-stone-400 font-normal">{item.recipientType}</span>
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold text-stone-700 dark:text-stone-300">
                          {phoneStr}
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-teal-100 dark:bg-teal-950/80 text-teal-700 dark:text-teal-400">
                            {item.type}
                          </span>
                        </td>
                        <td className="py-3 px-4 max-w-xs truncate text-stone-600 dark:text-stone-300" title={item.messageEn}>
                          {item.messageEn}
                        </td>
                        <td className="py-3 px-4 text-stone-400 text-[11px] whitespace-nowrap">{item.sentAt}</td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                            item.status === 'Delivered' || item.status === 'Sent'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : item.status === 'Failed'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}>
                            {item.status === 'Queued' ? <Clock className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                            {item.status === 'Queued' ? (isEn ? 'Queued (not sent)' : 'قطار میں (نہیں بھیجا)') : item.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <a
                            href={waLink}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] inline-flex items-center gap-1 shadow-sm"
                          >
                            <Share2 className="w-2.5 h-2.5" />
                            WhatsApp
                          </a>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ======================= TAB 3: STUDENT DIARY / HOMEWORK ======================= */}
      {activeTab === 'student_diary' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white dark:bg-stone-900 p-4 rounded-2xl border border-stone-200 dark:border-stone-800">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <span className="text-xs font-bold text-stone-500">{isEn ? 'Class Filter' : 'کلاس منتخب کریں'}:</span>
              <select
                value={diaryClassFilter}
                onChange={(e) => setDiaryClassFilter(e.target.value)}
                className="px-3 py-1.5 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl text-xs font-semibold"
              >
                <option value="all">{isEn ? 'All Classes' : 'تمام کلاسز'}</option>
                {classes.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name} - {c.section}
                  </option>
                ))}
              </select>
            </div>

            <button
              onClick={() => setIsAddDiaryModal(true)}
              className="pill-nowrap px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md cursor-pointer ml-auto sm:ml-0"
            >
              <Plus className="w-3.5 h-3.5" />
              {isEn ? 'Assign Class Homework' : 'نیا ہوم ورک درج کریں'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredDiary.map((hw) => (
              <div
                key={hw.id}
                className="rounded-2xl p-5 border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 flex flex-col justify-between hover:shadow-lg transition-all"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300">
                      {hw.className}
                    </span>
                    <span className="text-[11px] text-teal-600 dark:text-teal-400 font-bold">
                      {hw.subjectName}
                    </span>
                  </div>

                  <h3 className="text-sm font-black text-stone-900 dark:text-stone-100 mt-1">
                    {hw.chapterTopic}
                  </h3>

                  <p className="text-xs text-stone-600 dark:text-stone-300 mt-2 bg-stone-50 dark:bg-stone-800/50 p-3 rounded-xl border border-stone-100 dark:border-stone-800">
                    {hw.homeworkText}
                  </p>
                  {hw.homeworkTextUrdu && (
                    <p className="text-xs text-stone-500 mt-1.5 font-urdu text-right" dir="rtl">
                      {hw.homeworkTextUrdu}
                    </p>
                  )}
                </div>

                <div className="pt-4 mt-4 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between text-[11px] text-stone-400">
                  <div>
                    <div className="font-semibold text-stone-600 dark:text-stone-300">Teacher: {hw.teacherName}</div>
                    <div className="text-[10px] text-rose-500 font-bold">Due: {hw.submissionDate}</div>
                  </div>
                  <button
                    onClick={() => handleDeleteDiary(hw.id)}
                    className="p-1 text-stone-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
            {filteredDiary.length === 0 && (
              <div className="col-span-full py-12 text-center rounded-2xl border border-dashed border-stone-200 dark:border-stone-800 text-stone-400 text-xs">
                {isEn ? 'No homework diary entries yet for this class. Click "Assign Class Homework" above.' : 'اس کلاس کے لیے ابھی کوئی ہوم ورک ڈائری موجود نہیں۔'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 1: NEW CIRCULAR NOTICE */}
      {isNewNoticeModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl border border-stone-200 dark:border-stone-800">
            <h2 className="shrink-0 text-base font-black text-stone-900 dark:text-stone-100 px-6 pt-6 pb-3">
              {isEn ? 'Publish School Notice / Circular' : 'نیا کیمپس نوٹس شائع کریں'}
            </h2>
            <form onSubmit={handleCreateNotice} className="flex flex-col flex-1 min-h-0 text-xs">
              <div className="flex-1 overflow-y-auto min-h-0 px-6 pb-4 space-y-3">
              {noticeErrors.length > 0 && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-bold space-y-1">
                  {noticeErrors.map((err, i) => <p key={i}>• {err}</p>)}
                </div>
              )}
              <div>
                <label className="font-bold text-stone-500 block mb-1">Title (English)</label>
                <input
                  type="text"
                  value={noticeForm.titleEn}
                  onChange={(e) => setNoticeForm({ ...noticeForm, titleEn: e.target.value })}
                  placeholder="e.g. Winter Vacation Announcement"
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                />
              </div>
              <div>
                <label className="font-bold text-stone-500 block mb-1">Title (Urdu)</label>
                <input
                  type="text"
                  value={noticeForm.titleUrdu}
                  onChange={(e) => setNoticeForm({ ...noticeForm, titleUrdu: e.target.value })}
                  placeholder="مثال: موسم سرما کی تعطیلات کا اعلان"
                  dir="rtl"
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-stone-500 block mb-1">Category</label>
                  <select
                    value={noticeForm.category}
                    onChange={(e) => setNoticeForm({ ...noticeForm, category: e.target.value as any })}
                    className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                  >
                    <option value="general">General</option>
                    <option value="exam">Exams</option>
                    <option value="event">Events</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-stone-500 block mb-1">Priority</label>
                  <select
                    value={noticeForm.priority}
                    onChange={(e) => setNoticeForm({ ...noticeForm, priority: e.target.value as any })}
                    className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-stone-500 block mb-1">{isEn ? 'Target Audience' : 'ہدفی سامعین'}</label>
                  <select
                    value={noticeForm.targetAudience}
                    onChange={(e) => setNoticeForm({ ...noticeForm, targetAudience: e.target.value as any })}
                    className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                  >
                    <option value="all">{isEn ? 'Everyone' : 'سب'}</option>
                    <option value="students">{isEn ? 'Students' : 'طلباء'}</option>
                    <option value="parents">{isEn ? 'Parents' : 'والدین'}</option>
                    <option value="teachers">{isEn ? 'Teachers' : 'اساتذہ'}</option>
                    <option value="staff">{isEn ? 'Staff' : 'عملہ'}</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-stone-500 block mb-1">{isEn ? 'Notice Date' : 'تاریخ'}</label>
                  <input
                    type="date"
                    value={noticeForm.date}
                    onChange={(e) => setNoticeForm({ ...noticeForm, date: e.target.value })}
                    className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="font-bold text-stone-500 block mb-1">Notice Description (English)</label>
                <textarea
                  rows={3}
                  value={noticeForm.contentEn}
                  onChange={(e) => setNoticeForm({ ...noticeForm, contentEn: e.target.value })}
                  placeholder="Details of the circular..."
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                />
              </div>
              <div>
                <label className="font-bold text-stone-500 block mb-1">Notice Description (Urdu)</label>
                <textarea
                  rows={3}
                  value={noticeForm.contentUrdu}
                  onChange={(e) => setNoticeForm({ ...noticeForm, contentUrdu: e.target.value })}
                  placeholder="نوٹس کی اردو تفصیل..."
                  dir="rtl"
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                />
              </div>
              </div>
              <div className="shrink-0 flex flex-wrap justify-end gap-2 px-6 py-4 border-t border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
                <button
                  type="button"
                  onClick={() => setIsNewNoticeModal(false)}
                  className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold cursor-pointer"
                >
                  Publish Notice
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: SEND SMS / WHATSAPP */}
      {isSendSmsModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl border border-stone-200 dark:border-stone-800">
            <h2 className="shrink-0 text-base font-black text-stone-900 dark:text-stone-100 px-6 pt-6 pb-3">
              {isEn ? 'Dispatch SMS & WhatsApp Alert' : 'ایس ایم ایس و واٹس ایپ الرٹ بھیجیں'}
            </h2>
            <form onSubmit={handleSendSms} className="flex flex-col flex-1 min-h-0 text-xs">
              <div className="flex-1 overflow-y-auto min-h-0 px-6 pb-4 space-y-3">
              {smsErrors.length > 0 && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-bold space-y-1">
                  {smsErrors.map((err, i) => <p key={i}>• {err}</p>)}
                </div>
              )}
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 font-semibold">
                {isEn
                  ? 'Alerts are saved to the outbox as Queued. No SMS gateway is connected — delivery happens when you send via WhatsApp.'
                  : 'الرٹس آؤٹ باکس میں قطار میں محفوظ ہوتے ہیں۔ ایس ایم ایس گیٹ وے منسلک نہیں — ترسیل واٹس ایپ سے ہوتی ہے۔'}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-stone-500 block mb-1">Alert Type</label>
                  <select
                    value={smsForm.type}
                    onChange={(e) => setSmsForm({ ...smsForm, type: e.target.value as any })}
                    className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                  >
                    <option value="Fee Reminder">Fee Reminder</option>
                    <option value="Absence Alert">Absence Alert</option>
                    <option value="Exam Result">Exam Result</option>
                    <option value="General Announcement">General Announcement</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-stone-500 block mb-1">Recipient Type</label>
                  <select
                    value={smsForm.recipientType}
                    onChange={(e) => setSmsForm({ ...smsForm, recipientType: e.target.value as any })}
                    className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                  >
                    <option value="Parent">Parent</option>
                    <option value="Student">Student</option>
                    <option value="Teacher">Teacher</option>
                    <option value="All">Broadcast All</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-stone-500 block mb-1">Recipient Name</label>
                <input
                  type="text"
                  value={smsForm.recipientName}
                  onChange={(e) => setSmsForm({ ...smsForm, recipientName: e.target.value })}
                  placeholder="e.g. Mr. Tariq Jameel (Father of Bilal)"
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                />
              </div>

              {String(smsForm.recipientType).toLowerCase() !== 'all' ? (
                <div>
                  <label className="font-bold text-stone-500 block mb-1">Phone / WhatsApp Number</label>
                  <input
                    type="text"
                    value={smsForm.phone}
                    onChange={(e) => setSmsForm({ ...smsForm, phone: e.target.value })}
                    placeholder="03001234567"
                    className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl font-mono"
                  />
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-300 font-semibold">
                  {(() => {
                    const { recipients, skipped } = resolveBroadcastRecipients(students);
                    return isEn
                      ? `Broadcast will queue one alert for each of ${recipients.length} unique guardian phone(s)${skipped.length > 0 ? ` (${skipped.length} student(s) have no valid guardian phone and will be skipped)` : ''}.`
                      : `براڈکاسٹ ${recipients.length} منفرد سرپرست نمبروں کے لیے قطار میں جائے گا${skipped.length > 0 ? ` (${skipped.length} طلباء کے پاس درست نمبر نہیں)` : ''}۔`;
                  })()}
                </div>
              )}

              <div>
                <label className="font-bold text-stone-500 block mb-1">Message Text (English)</label>
                <textarea
                  rows={3}
                  value={smsForm.messageEn}
                  onChange={(e) => setSmsForm({ ...smsForm, messageEn: e.target.value })}
                  placeholder="Dear Parent, your child was absent today from school. Please contact office."
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                />
              </div>

              <div>
                <label className="font-bold text-stone-500 block mb-1">Message Text (Urdu)</label>
                <textarea
                  rows={2}
                  value={smsForm.messageUrdu}
                  onChange={(e) => setSmsForm({ ...smsForm, messageUrdu: e.target.value })}
                  placeholder="محترم والدین، آپ کا بچہ آج اسکول سے غیر حاضر تھا۔ برائے مہربانی دفتر سے رابطہ کریں۔"
                  dir="rtl"
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                />
              </div>

              </div>
              <div className="shrink-0 flex flex-wrap justify-end gap-2 px-6 py-4 border-t border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
                <button
                  type="button"
                  onClick={() => setIsSendSmsModal(false)}
                  className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold cursor-pointer"
                >
                  {String(smsForm.recipientType).toLowerCase() === 'all'
                    ? (isEn ? 'Queue Broadcast' : 'براڈکاسٹ قطار میں ڈالیں')
                    : (isEn ? 'Queue Alert' : 'الرٹ قطار میں ڈالیں')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: ASSIGN HOMEWORK DIARY */}
      {isAddDiaryModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl border border-stone-200 dark:border-stone-800">
            <h2 className="shrink-0 text-base font-black text-stone-900 dark:text-stone-100 px-6 pt-6 pb-3">
              {isEn ? 'Assign Class Homework / Diary Entry' : 'روزانہ ہوم ورک ڈائری کا اندراج'}
            </h2>
            <form onSubmit={handleSaveDiary} className="flex flex-col flex-1 min-h-0 text-xs">
              <div className="flex-1 overflow-y-auto min-h-0 px-6 pb-4 space-y-3">
              {diaryErrors.length > 0 && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-bold space-y-1">
                  {diaryErrors.map((err, i) => <p key={i}>• {err}</p>)}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-stone-500 block">Select Class</label>
                    <InlineAdd kind="class" label="+ Add Class" onCreated={(c) => setDiaryForm({ ...diaryForm, classId: c.id, className: c.name })} />
                  </div>
                  <select
                    value={diaryForm.classId}
                    onChange={(e) => setDiaryForm({ ...diaryForm, classId: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.section ? `${c.name} - ${c.section}` : c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-stone-500 block mb-1">Subject</label>
                  <input
                    type="text"
                    required
                    value={diaryForm.subjectName}
                    onChange={(e) => setDiaryForm({ ...diaryForm, subjectName: e.target.value })}
                    placeholder="e.g. Mathematics"
                    className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                  >
                  </input>
                </div>
              </div>

              <div>
                <label className="font-bold text-stone-500 block mb-1">Chapter / Unit Topic</label>
                <input
                  type="text"
                  required
                  value={diaryForm.chapterTopic}
                  onChange={(e) => setDiaryForm({ ...diaryForm, chapterTopic: e.target.value })}
                  placeholder="e.g. Unit 4: Linear Equations"
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-stone-500 block">Teacher</label>
                    <InlineAdd kind="teacher" label="+ Add Teacher" onCreated={(t) => setDiaryForm({ ...diaryForm, teacherId: t.id, teacherName: t.fullName })} />
                  </div>
                  <select
                    value={diaryForm.teacherId}
                    onChange={(e) => {
                      const t = teachers.find((x) => x.id === Number(e.target.value));
                      setDiaryForm({ ...diaryForm, teacherId: Number(e.target.value), teacherName: t?.fullName || '' });
                    }}
                    className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                  >
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>{t.fullName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-stone-500 block mb-1">Assigned Date</label>
                  <input
                    type="date"
                    required
                    value={diaryForm.dateAssigned}
                    onChange={(e) => setDiaryForm({ ...diaryForm, dateAssigned: e.target.value })}
                    className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="font-bold text-stone-500 block mb-1">Submission Date</label>
                <input
                  type="date"
                  required
                  value={diaryForm.submissionDate}
                  onChange={(e) => setDiaryForm({ ...diaryForm, submissionDate: e.target.value })}
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                />
              </div>

              <div>
                <label className="font-bold text-stone-500 block mb-1">Homework Instructions (English)</label>
                <textarea
                  rows={2}
                  required
                  value={diaryForm.homeworkText}
                  onChange={(e) => setDiaryForm({ ...diaryForm, homeworkText: e.target.value })}
                  placeholder="Detailed task to be done at home..."
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                />
              </div>

              <div>
                <label className="font-bold text-stone-500 block mb-1">Homework Instructions (Urdu)</label>
                <textarea
                  rows={2}
                  value={diaryForm.homeworkTextUrdu}
                  onChange={(e) => setDiaryForm({ ...diaryForm, homeworkTextUrdu: e.target.value })}
                  placeholder="گھر کے کام کی اردو میں ہدایات..."
                  dir="rtl"
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border rounded-xl"
                />
              </div>

              </div>
              <div className="shrink-0 flex flex-wrap justify-end gap-2 px-6 py-4 border-t border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
                <button
                  type="button"
                  onClick={() => setIsAddDiaryModal(false)}
                  className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold cursor-pointer"
                >
                  Save Homework
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
