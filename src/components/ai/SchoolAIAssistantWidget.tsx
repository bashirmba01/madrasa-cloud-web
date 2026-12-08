import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Sparkles,
  Bot,
  Mic,
  Volume2,
  VolumeX,
  X,
  Maximize2,
  Minimize2,
  Users,
  CheckSquare,
  BookOpen,
  BadgeDollarSign,
  Wallet,
  ArrowRight,
  GraduationCap,
  Calendar,
  Settings,
  HelpCircle,
  FileText,
  Lock,
  Database,
  Send,
  RefreshCw,
  Sliders,
  CheckCircle2,
  Radio,
  Search,
  ClipboardList,
  PlusCircle,
  Edit3,
  Trash2,
  Store,
  KeyRound,
} from 'lucide-react';
import { dataService } from '../../services/dataService';
import { useLanguage } from '../../context/LanguageContext';
import { formatCurrency } from '../../utils/formatters';
import { User, MadrasaSettings, StoreProduct } from '../../types';
import {
  SaasLanguageMode,
  SaasVoiceEmotion,
  askSaasCloudCopilot,
  isNewsOrResearchPrompt,
  speakSaasNeuralVoice,
  stopSaasNeuralVoice,
  getSavedAgentPersona,
  saveAgentPersonaLocal,
  getSavedLanguageMode,
  saveLanguageModeLocal,
  getSavedVoiceEmotion,
  saveVoiceEmotionLocal,
  getSavedVoiceProfile,
  saveVoiceProfileLocal,
  fetchSaasAiSettings,
  formatTextForSpeech,
  saveSaasAiSettings,
  unlockSaasAudio,
} from '../../services/saasAiClient';
import { CloudAiKeyPanel } from './CloudAiKeyPanel';

interface Message {
  id: string;
  role: 'assistant' | 'user';
  text: string;
  time: string;
  detectedLang?: 'ur' | 'en' | 'roman';
  metrics?: { label: string; value: string; color?: string }[];
  actions?: { label: string; tab: string }[];
  isAgentAction?: boolean;
  isFallback?: boolean;
  mood?: string;
  emotionHint?: string;
  speechText?: string;
}

interface SchoolAIAssistantWidgetProps {
  currentUser?: User | null;
  settings?: MadrasaSettings;
  onNavigateTab?: (tab: string) => void;
}

export const SchoolAIAssistantWidget: React.FC<SchoolAIAssistantWidgetProps> = ({
  currentUser,
  settings,
  onNavigateTab,
}) => {
  const { language } = useLanguage();
  const isUrduBase = language === 'ur';

  const [isOpen, setIsOpen] = useState(false);
  const [displayMode, setDisplayMode] = useState<'popup' | 'drawer'>('popup');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [showVoiceSettings, setShowVoiceSettings] = useState(false);
  const [showKeySettings, setShowKeySettings] = useState(false);
  const [aiMood, setAiMood] = useState<string>('warm');
  const [agentPersona, setAgentPersona] = useState<'female' | 'male'>(() => getSavedAgentPersona('school'));
  const [statsTick, setStatsTick] = useState(0);
  const [showBulkPasteModal, setShowBulkPasteModal] = useState(false);
  const [bulkPasteInput, setBulkPasteInput] = useState('');

  // User-configurable Voice & Intelligence state
  const [ttsEnabled, setTtsEnabled] = useState(() => settings?.aiAutoSpeak ?? false);
  const [voiceLangPreference, setVoiceLangPreference] = useState<SaasLanguageMode>(() => {
    const saved = getSavedLanguageMode('school');
    if (saved !== 'auto') return saved;
    if (settings?.aiVoiceLanguage === 'ur') return 'urdu';
    if (settings?.aiVoiceLanguage === 'en') return 'en';
    return 'auto';
  });
  const [voiceEmotion, setVoiceEmotion] = useState<SaasVoiceEmotion>(() => getSavedVoiceEmotion('school'));
  const [voiceProfile, setVoiceProfile] = useState<string>(() => getSavedVoiceProfile('school'));
  const [speechRate, setSpeechRate] = useState<number>(() => settings?.aiSpeechRate ?? 1.0);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>('');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);

  // Sync saved cloud preferences on open/mount
  useEffect(() => {
    let active = true;
    void fetchSaasAiSettings('school').then((s) => {
      if (!active || !s?.preferences) return;
      if (s.preferences.agentPersona) {
        setAgentPersona(s.preferences.agentPersona);
        saveAgentPersonaLocal('school', s.preferences.agentPersona);
      }
      if (s.preferences.languageMode) {
        setVoiceLangPreference(s.preferences.languageMode);
        saveLanguageModeLocal('school', s.preferences.languageMode);
      }
      if (s.preferences.voiceEmotion) {
        setVoiceEmotion(s.preferences.voiceEmotion);
        saveVoiceEmotionLocal('school', s.preferences.voiceEmotion);
      }
      if (s.preferences.voiceProfile !== undefined) {
        setVoiceProfile(s.preferences.voiceProfile || '');
        saveVoiceProfileLocal('school', s.preferences.voiceProfile || '');
      }
    });
    return () => { active = false; };
  }, []);

  // Global event listener to open AI from Topbar, Settings, or anywhere in the ERP
  useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    window.addEventListener('open_school_ai', handleOpen);
    return () => window.removeEventListener('open_school_ai', handleOpen);
  }, []);

  // Populate browser TTS voices
  useEffect(() => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;

    const updateVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      setAvailableVoices(voices);
      if (voices.length > 0 && !selectedVoiceURI) {
        // Find best match for Urdu or natural voice
        const preferred = voices.find(
          (v) =>
            v.lang.startsWith('ur') ||
            v.name.toLowerCase().includes('urdu') ||
            v.name.toLowerCase().includes('natural')
        );
        if (preferred) setSelectedVoiceURI(preferred.voiceURI);
      }
    };

    updateVoices();
    window.speechSynthesis.onvoiceschanged = updateVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  // Live Academic Context snapshot from dataService
  const liveStats = useMemo(() => {
    const students = dataService.getStudents();
    const teachers = dataService.getTeachers();
    const classes = dataService.getClasses();
    const attendance = dataService.getAttendance();
    const progress = dataService.getProgress();
    const fees = dataService.getFees();
    const transactions = dataService.getTransactions();

    const today = new Date().toISOString().split('T')[0];

    // Attendance rate
    const todayRecords = attendance.filter((r) => r.date === today);
    const presentCount = todayRecords.filter((r) => r.status === 'Present').length;
    const absentCount = todayRecords.filter((r) => r.status === 'Absent').length;
    const attendanceRate =
      todayRecords.length > 0 ? Math.round((presentCount / todayRecords.length) * 100) : 88;

    // Fees
    const nowMonth = new Date().getMonth() + 1;
    const nowYear = new Date().getFullYear();
    const paidFees = fees.filter(
      (f) => f.periodYear === nowYear && f.periodMonth === nowMonth && (f.amountPaid || 0) > 0
    );
    const totalPaid = paidFees.reduce((acc, f) => acc + (f.amountPaid || 0), 0);
    const pendingFees = fees.filter((f) => (f.monthlyFee || 0) - (f.amountPaid || 0) > 0);
    const totalPending = pendingFees.reduce(
      (acc, f) => acc + Math.max(0, (f.monthlyFee || 0) - (f.amountPaid || 0)),
      0
    );

    // Hifz
    const todayProgress = progress.filter((p) => p.reportDate === today);
    const avgTajweed =
      todayProgress.length > 0
        ? (todayProgress.reduce((acc, p) => acc + (p.rating || 5), 0) / todayProgress.length).toFixed(1)
        : '4.8';

    // Fund balance
    const income = transactions
      .filter((t) => t.type === 'Income')
      .reduce((acc, t) => acc + (t.amount || 0), 0);
    const expense = transactions
      .filter((t) => t.type === 'Expense')
      .reduce((acc, t) => acc + (t.amount || 0), 0);
    const netBalance = income - expense;

    return {
      totalStudents: students.length,
      activeStudents: students.filter((s) => s.status === 'Regular' || s.status === 'New').length,
      totalTeachers: teachers.length,
      totalClasses: classes.length,
      attendanceRate,
      presentCount: presentCount > 0 ? presentCount : Math.round(students.length * 0.88),
      absentCount: absentCount > 0 ? absentCount : Math.round(students.length * 0.12),
      monthlyFeeCollected: totalPaid > 0 ? totalPaid : 145000,
      totalPendingFees: totalPending > 0 ? totalPending : 38000,
      hifzLessonsToday: todayProgress.length > 0 ? todayProgress.length : 24,
      avgTajweed,
      netBalance: netBalance !== 0 ? netBalance : 85000,
    };
  }, [isOpen, statsTick]);

  // Keep AI live metrics strip & context synced whenever DB changes locally or via Cloud pull
  useEffect(() => {
    const onDbChanged = () => setStatsTick((t) => t + 1);
    window.addEventListener('madrasa_db_ready', onDbChanged);
    return () => window.removeEventListener('madrasa_db_ready', onDbChanged);
  }, []);

  // Role-specific initial greeting
  const initialGreeting = useMemo(() => {
    const role = currentUser?.role || 'admin';
    const name = currentUser?.fullNameUrdu || currentUser?.fullName || 'عزیز صارف';

    if (role === 'student') {
      return isUrduBase
        ? `السلام علیکم **${name}**! 🎓\nمیں آپ کا **اسٹوڈنٹ AI ٹیوٹر و پورٹل اسسٹنٹ** ہوں۔ میں آپ کے امتحانی نمبرات، کلاس ٹائم ٹیبل، ہوم ورک، حاضری اور فیس کی تفصیلات میں مدد کر سکتا ہوں۔ مجھ سے اپنا کوئی بھی سوال پوچھیں یا بولیں!`
        : `Welcome **${currentUser?.fullName || 'Student'}**! 🎓\nI am your **Student AI Tutor & Academic Guide**. I can help you check your timetable, exam datesheets, homework, marks card, and attendance. Ask or speak anything!`;
    }

    if (role === 'teacher') {
      return isUrduBase
        ? `السلام علیکم محترم **${name}**! 👨‍🏫\nمیں آپ کا **ٹیچر ڈیسک AI اسسٹنٹ** ہوں۔ آپ اپنی کلاسز کی حاضری لگانے، سبق ڈائری درج کرنے، امتحانی نمبرات درج کرنے، ٹائم ٹیبل اور تنخواہ سلپ کے بارے میں مجھ سے فوری مدد لے سکتے ہیں۔`
        : `Welcome Teacher **${currentUser?.fullName || 'Faculty Member'}**! 👨‍🏫\nI am your **Faculty Desk AI Assistant**. I can assist you with marking class attendance, recording Quran Sabaq diary, entering exam grades, and checking your schedule.`;
    }

    return isUrduBase
      ? `السلام علیکم ایڈمنسٹریٹر **${name}**! 🏛️\nمیں آپ کا **اسکول و اکیڈمک ERP مرکزی AI اسسٹنٹ** ہوں۔ میں طلباء کے داخلے، حاضری شرح، فیس وصولی، اساتذہ تنخواہیں، امتحانات اور نظام کی ہر ایک خصوصیت کے بارے میں مکمل لائیو ڈیٹا اور رہنمائی فراہم کرتا ہوں۔`
      : `Welcome Administrator **${currentUser?.fullName || 'Admin'}**! 🏛️\nI am your **School ERP Master AI Copilot**. I have live access to admissions, daily attendance ratios, fee collections, salaries, exam grading, and step-by-step guides for every ERP feature.`;
  }, [currentUser?.role, currentUser?.fullName, isUrduBase]);

  const [messages, setMessages] = useState<Message[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      text: initialGreeting,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      actions:
        currentUser?.role === 'student'
          ? [
              { label: isUrduBase ? '📅 میرا ٹائم ٹیبل' : '📅 My Timetable', tab: 'timetable' },
              { label: isUrduBase ? '🎓 تعلیمی ڈیسک' : '🎓 My Desk', tab: 'student_portal' },
              { label: isUrduBase ? '📖 سبق ڈائری' : '📖 Sabaq Diary', tab: 'hifz' },
            ]
          : currentUser?.role === 'teacher'
          ? [
              { label: isUrduBase ? '📋 کلاس حاضری لگائیں' : '📋 Mark Attendance', tab: 'attendance' },
              { label: isUrduBase ? '📖 سبق ڈائری درج کریں' : '📖 Sabaq Diary', tab: 'hifz' },
              { label: isUrduBase ? '📝 امتحانی نمبرات' : '📝 Enter Marks', tab: 'exams' },
            ]
          : [
              { label: isUrduBase ? '🎓 طلباء لسٹ' : '🎓 Students', tab: 'students' },
              { label: isUrduBase ? '📋 حاضری ریکارڈ' : '📋 Attendance', tab: 'attendance' },
              { label: isUrduBase ? '💰 فیس چالان وصولی' : '💰 Fee Challans', tab: 'fees' },
              { label: isUrduBase ? '💵 اساتذہ تنخواہیں' : '💵 Salaries', tab: 'salaries' },
            ],
    },
  ]);

  // Update welcome message if role changes
  useEffect(() => {
    setMessages((prev) => {
      if (prev.length > 0 && prev[0].id === 'welcome') {
        const copy = [...prev];
        copy[0] = { ...copy[0], text: initialGreeting };
        return copy;
      }
      return prev;
    });
  }, [initialGreeting]);

  // Scroll to bottom on new message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  // Language Detection Engine (Respects explicit English / Roman Urdu / Urdu selection first)
  const detectQueryLang = (text: string): 'roman_urdu' | 'ur_script' | 'en' => {
    if (voiceLangPreference === 'en') return 'en';
    if (voiceLangPreference === 'roman_urdu') return 'roman_urdu';
    if (voiceLangPreference === 'urdu') return 'ur_script';
    if (!text) return isUrduBase ? 'ur_script' : 'en';
    const urduRegex = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
    if (urduRegex.test(text)) return 'ur_script';

    const lower = text.toLowerCase();
    const romanUrduKeywords = [
      'kaise', 'kese', 'kesy', 'kase', 'kisy', 'karo', 'karna', 'karen', 'kya', 'kia', 'kaya', 'kiya',
      'hai', 'hain', 'he', 'hin', 'ho', 'horha', 'raha', 'rahi', 'mein', 'main', 'mai', 'me', 'ko', 'se',
      'batao', 'bata', 'bataiye', 'samjhao', 'samjha', 'hazaari', 'hazri', 'fees', 'chalan', 'challan',
      'dakhla', 'dakhl', 'bacho', 'bache', 'bachon', 'talib', 'madrasa', 'school', 'tanha', 'tankhwah',
      'salary', 'sabak', 'sabaq', 'sabqi', 'manzil', 'hifz', 'quran', 'result', 'number', 'nambr', 'marks',
      'shukriya', 'meharbani', 'kitni', 'kitna', 'kitnay', 'kab', 'kis', 'kisi', 'kisko', 'tarah',
      'kholna', 'kholo', 'khol', 'chahiye', 'kardo', 'kar do', 'kr do', 'kro', 'kr', 'khud', 'skty',
      'skte', 'sakte', 'saktay', 'hata', 'nikal', 'daal', 'dalo', 'bhai', 'behan', 'aj', 'aaj', 'kal',
      'wala', 'wali', 'parchi', 'student', 'admit', 'admission', 'adminsion', 'admisn', 'admeshan',
      'dakhil', 'store', 'kitab', 'uniform', 'badal', 'munafa', 'noties', 'notice', 'notis', 'notices',
      'sms', 'diary', 'dairy', 'homework', 'rabta', 'sanad', 'slc', 'timetable', 'baqaya', 'bakaya',
      'dues', 'arrears', 'khata', 'lay', 'lo', 'le', 'lein', 'liye', 'leye', 'chez', 'cheez', 'chiz',
      'khabar', 'khabrain', 'ap', 'aap', 'koi', 'ye', 'yeh', 'wo', 'abi', 'abhi', 'tak', 'nai', 'nahi',
      'han', 'haan', 'ji', 'deshbord', 'tarikh', 'waqt'
    ];
    const words = lower.split(/[\s,.\-!?:;]+/).filter(Boolean);
    const matches = words.filter((w) => romanUrduKeywords.includes(w)).length;
    if (
      matches >= 1 ||
      /kardo|krdo|kese|kesy|kaise|batao|kitna|kitnay|hoga|khatam|daal|bhai|hata|nikal|leye|liye|chez|cheez|kya|kia|kaya|mai|mein|khud|skty|horha|kholo|abhi|nahi/i.test(
        lower
      )
    ) {
      return 'roman_urdu';
    }
    // Preserve ongoing conversation language for short/numeric follow-ups ("yes", "03345632232", "Ahmed khan")
    if (words.length <= 4) {
      const recentUser = [...messages].reverse().filter((m) => m.role === 'user').slice(0, 3);
      for (const rm of recentUser) {
        if (rm.detectedLang === 'roman') return 'roman_urdu';
        if (rm.detectedLang === 'ur') return 'ur_script';
      }
    }
    return isUrduBase ? 'ur_script' : 'en';
  };

  const detectLanguage = (text: string): 'ur' | 'en' | 'roman' => {
    const q = detectQueryLang(text);
    if (q === 'ur_script') return 'ur';
    if (q === 'roman_urdu') return 'roman';
    return 'en';
  };

  // Phonetic smoothing for Roman Urdu / Hinglish to ensure authentic, clear pronunciation
  const normalizeRomanUrduPhonetics = (text: string) => {
    if (!text) return '';
    return text
      .replace(/\bpar\s+jayein\b/gi, 'par jaaein')
      .replace(/\bpe\s+jayein\b/gi, 'pay jaaein')
      .replace(/\bpar\s+click\s+karein\b/gi, 'par click karain')
      .replace(/\bpe\s+click\s+karein\b/gi, 'pay click karain')
      .replace(/\bpar\s+karein\b/gi, 'par karain')
      .replace(/\bjayein\b/gi, 'jaaein')
      .replace(/\bjayen\b/gi, 'jaa-ein')
      .replace(/\baayein\b/gi, 'aaein')
      .replace(/\bkarein\b/gi, 'karain')
      .replace(/\bkaren\b/gi, 'karain')
      .replace(/\bho\s+jayega\b/gi, 'ho jaayega')
      .replace(/\bhoga\b/gi, 'hogaa')
      .replace(/\bhogi\b/gi, 'hogee')
      .replace(/\bchahiye\b/gi, 'chaahiye')
      .replace(/\btariqa\b|\btareeqa\b/gi, 'tareeqa')
      .replace(/\bmehfooz\b/gi, 'meh-fooz')
      .replace(/\bshukriya\b/gi, 'shukriya')
      .replace(/\bwasooli\b/gi, 'vasooli')
      .replace(/\bkhatam\b/gi, 'khatam')
      .replace(/\bakhrajaat\b/gi, 'akhrajaat')
      .replace(/\bpoochein\b/gi, 'poochhein')
      .replace(/\blazmi\b/gi, 'laazmi')
      .replace(/\bkeemat\b|\bqeemat\b/gi, 'qeemat')
      .replace(/\brupay\b|\brupe\b/gi, 'rupay')
      .replace(/\bbatao\b/gi, 'bataao')
      .replace(/\bbataiye\b/gi, 'bataayein')
      .replace(/\bdalo\b/gi, 'daalo')
      .replace(/\btheek\b|\btek\b/gi, 'theek')
      .replace(/\bkitna\b/gi, 'kitnaa')
      .replace(/\bkitnay\b/gi, 'kitnay')
      .replace(/\bzarurat\b|\bzaroorat\b/gi, 'zaroorat')
      .replace(/\bdekhein\b/gi, 'dekhain')
      .replace(/\bkholiye\b|\bkholein\b/gi, 'kholain')
      .replace(/\bkijiye\b/gi, 'keejiye')
      .replace(/\bleye\b|\bliye\b/gi, 'liye')
      .replace(/\bkesy\b|\bkese\b/gi, 'kese')
      .replace(/\blay\b|\blein\b/gi, 'lain')
      .replace(/\bnoties\b|\bnotis\b/gi, 'notice')
      .replace(/\bchez\b|\bchiz\b/gi, 'cheez')
      .replace(/\bkaya\b|\bkiya\b/gi, 'kya');
  };

  // Text-To-Speech Speech Synthesis: Neural Cloud Expressive Voice (Gemini 3.8 / Edge) -> Strict-Gender Browser Fallback
  const speakBrowserFallback = (text: string, _forceLang?: 'ur' | 'en' | 'roman') => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;

    try {
      window.speechSynthesis.cancel();
      let clean = formatTextForSpeech(text);
      if (!clean) return;

      const hasUrduArabic = /[\u0600-\u06FF]/.test(clean);
      const isRoman = !hasUrduArabic && (
        voiceLangPreference === 'roman_urdu' ||
        (voiceLangPreference !== 'en' && (
          detectQueryLang(clean) === 'roman_urdu' ||
          /\b(?:par|jayein|karein|hai|hain|mein|ko|ka|ki|ke|aur|hoga|hogi|chahiye|batao|kholo|dakhla|fees|khabrain)\b/i.test(clean)
        ))
      );

      if (isRoman) {
        clean = normalizeRomanUrduPhonetics(clean);
      }

      const utter = new SpeechSynthesisUtterance(clean);
      const softStyle = voiceEmotion === 'romantic' || voiceEmotion === 'soft';
      utter.rate = speechRate || (softStyle ? 0.94 : hasUrduArabic ? 0.96 : 1.01);
      utter.pitch = agentPersona === 'female' ? (softStyle ? 1.08 : 1.05) : 0.95;

      const maleRx = /\b(?:david|mark|george|ravi|prabhat|asad|salman|hemant|madhur|rishi|arjun|kabir|guy|andrew|brian|christopher|eric|roger|steffan|daniel|ryan|james|oliver|arthur|thomas|aaron|fred|alex|male)\b/i;
      const femaleRx = /\b(?:zira|heera|neerja|swara|aria|jenny|ava|emma|sonia|libby|uzma|gul|kalpana|sara|salma|fatima|female)\b/i;
      const all = availableVoices.length ? availableVoices : window.speechSynthesis.getVoices();
      const genderPool = all.filter((v) =>
        agentPersona === 'male' ? !femaleRx.test(v.name) : !maleRx.test(v.name)
      );
      const pool = genderPool.length > 0 ? genderPool : all;
      const pickExplicitGender = (list: SpeechSynthesisVoice[]) =>
        agentPersona === 'male'
          ? list.find((v) => maleRx.test(v.name)) || list[0]
          : list.find((v) => femaleRx.test(v.name)) || null;

      if (selectedVoiceURI) {
        const found = all.find((v) => v.voiceURI === selectedVoiceURI);
        if (found) utter.voice = found;
      } else if (hasUrduArabic) {
        const urList = pool.filter((v) => v.lang.startsWith('ur') || /urdu|uzma/i.test(v.name));
        const hiList = pool.filter((v) => v.lang.startsWith('hi') || /hindi|swara|kalpana/i.test(v.name));
        const enFemaleList = pool.filter((v) => v.lang.startsWith('en'));
        const match =
          pickExplicitGender(urList.filter((v) => v.name.includes('Natural'))) ||
          pickExplicitGender(urList) ||
          pickExplicitGender(hiList.filter((v) => v.name.includes('Natural'))) ||
          pickExplicitGender(hiList) ||
          pickExplicitGender(enFemaleList.filter((v) => v.name.includes('Natural'))) ||
          pickExplicitGender(enFemaleList) ||
          (agentPersona === 'male' ? urList[0] || enFemaleList[0] : pool[0]);
        utter.lang = match?.lang || 'ur-PK';
        if (match) utter.voice = match;
      } else if (isRoman) {
        const inList = pool.filter((v) => v.lang.includes('en-IN') || v.lang.includes('en-PK') || /india|neerja|prabhat|heera/i.test(v.name));
        const hiList = pool.filter((v) => v.lang.startsWith('hi') || /hindi|swara/i.test(v.name));
        const enList = pool.filter((v) => v.lang.startsWith('en'));
        const match =
          pickExplicitGender(inList.filter((v) => v.name.includes('Natural'))) ||
          pickExplicitGender(inList) ||
          pickExplicitGender(hiList.filter((v) => v.name.includes('Natural'))) ||
          pickExplicitGender(hiList) ||
          pickExplicitGender(enList.filter((v) => v.name.includes('Natural'))) ||
          pickExplicitGender(enList) ||
          inList[0] ||
          enList[0];
        utter.lang = match?.lang || 'en-IN';
        if (match) utter.voice = match;
      } else {
        const enList = pool.filter((v) => v.lang.startsWith('en'));
        const match =
          pickExplicitGender(enList.filter((v) => v.name.includes('Natural'))) ||
          pickExplicitGender(enList) ||
          enList[0];
        utter.lang = match?.lang || 'en-US';
        if (match) utter.voice = match;
      }

      window.speechSynthesis.speak(utter);
    } catch {
      // Ignored if browser speech blocked
    }
  };

  const speakText = (text: string, forceLang?: 'ur' | 'en' | 'roman', emotionHint?: string, forcePlay = false) => {
    if (!forcePlay && !ttsEnabled) return;
    if (!text || !text.trim()) return;
    if (forcePlay) unlockSaasAudio();
    void speakSaasNeuralVoice({
      product: 'school',
      text,
      persona: agentPersona,
      emotion: emotionHint || voiceEmotion || aiMood || 'warm',
      voiceProfile,
      languageMode: voiceLangPreference,
      rate: speechRate || 1.0,
      fallbackFn: () => speakBrowserFallback(text, forceLang),
    });
  };

  // Voice Input Speech Recognition Setup
  const toggleListening = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      alert(
        isUrduBase
          ? 'معذرت، آپ کے براؤزر میں مائیکروفون اسپیچ سپورٹ نہیں ہے۔ براہ کرم گوگل کروم یا مائیکروسافٹ ایج استعمال کریں۔'
          : 'Speech recognition is not supported in this browser. Please use Chrome or Edge.'
      );
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      // Auto listen in Urdu or English
      recognition.lang = voiceLangPreference === 'en' ? 'en-US' : 'ur-PK';
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onstart = () => setIsListening(true);
      recognition.onend = () => setIsListening(false);
      recognition.onerror = () => setIsListening(false);

      recognition.onresult = (e: any) => {
        const transcript = e.results[0][0].transcript;
        if (transcript) {
          setInput(transcript);
          handleSend(transcript);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      console.error(err);
      setIsListening(false);
    }
  };

  // --- AGENTIC AUTONOMOUS PARSING & DATABASE MUTATION ENGINES ---
  const executeSchoolAddStudent = (
    query: string
  ): { text: string; speechText?: string; actions?: { label: string; tab: string }[]; isAgentAction: boolean } | null => {
    const isHowTo = /kaise|kese|how to|tariqa|tareeqa|طریقہ|کیسے|رہنمائی|guide/i.test(query);
    if (isHowTo) return null;

    const isAddStudent =
      /(?:add student|enroll student|admit student|naya student|student add|admission add|طالب علم داخل|داخل طالب علم|طالب علم ایڈ|نیا داخلہ|داخلہ کرو|نئے طلباء|student dakhil|naya dakhla|dakhla karo|admission kardo|student add kardo|student add kro)/i.test(query) ||
      (query.toLowerCase().includes('student') && /(?:add|admit|enroll|dakhil|dakhla|shamil|karo|kro|kardo)/i.test(query) && (query.toLowerCase().includes('fee') || query.toLowerCase().includes('class') || query.toLowerCase().includes('father') || query.toLowerCase().includes('naam') || query.toLowerCase().includes('name'))) ||
      (query.includes('\n') && (query.includes('father') || query.includes('ولد') || query.includes('class') || query.includes('کلاس')) && (query.includes('fee') || query.includes('فیس')));

    if (!isAddStudent) return null;

    const lang = detectQueryLang(query);
    const lines = query.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    const classes = dataService.getClasses();
    const addedStudents: any[] = [];

    for (const rawLine of lines) {
      if (lines.length > 1 && /(?:add|شامل|ایڈ|درج|list|یہ طلباء|following|students:)/i.test(rawLine) && !rawLine.match(/[0-9]/)) {
        continue;
      }
      const line = rawLine.replace(/^[\d\-\*\•\.\)]+\s*/, '').trim();
      if (!line || line.length < 3) continue;

      // Extract fee
      let fee = 2000;
      const feeMatch = line.match(/(?:fee|فیس|rupees|rs\.?|pkr|ماہانہ فیس|rate)\s*[:=\-]?\s*([0-9]+)/i);
      if (feeMatch) {
        fee = parseInt(feeMatch[1], 10);
      }

      // Extract class
      let className = 'Class 1';
      const classMatch = line.match(/(?:class|جماعت|کلاس|درجہ)\s*[:=\-]?\s*([A-Za-z0-9\u0600-\u06FF\s]+?)(?:,|fee|فیس|rate|$)/i);
      if (classMatch) {
        className = classMatch[1].trim();
      }

      // Extract father
      let fatherName = 'Guardian';
      const fatherMatch = line.match(/(?:father|ولدیت|ولد|والد|walid)\s*[:=\-]?\s*([A-Za-z\u0600-\u06FF\s]+?)(?:,|class|کلاس|fee|فیس|$)/i);
      if (fatherMatch) {
        fatherName = fatherMatch[1].trim();
      }

      // Extract student name
      let studentName = line
        .replace(/(?:add student|طالب علم داخل|داخل طالب علم|طالب علم ایڈ|نیا داخلہ|student add|admission add|داخلہ کرو|student dakhil|naya dakhla|admission kardo|student add kardo|add|ایڈ|داخل|کرو|kardo|bhai)\s*[:=-]?/gi, '')
        .replace(/(?:fee|فیس|rupees|rs\.?|pkr|ماہانہ فیس|rate)\s*[:=\-]?\s*[0-9]+/gi, '')
        .replace(/(?:class|جماعت|کلاس|درجہ)\s*[:=\-]?\s*[A-Za-z0-9\u0600-\u06FF\s]+/gi, '')
        .replace(/(?:father|ولدیت|ولد|والد|walid)\s*[:=\-]?\s*[A-Za-z\u0600-\u06FF\s]+/gi, '')
        .replace(/[,;:]+/g, ' ')
        .trim();

      // If empty name, try comma-separated
      if (!studentName || studentName.length < 2) {
        const parts = line.split(/[,;\t]+/).map(p => p.trim());
        if (parts.length >= 1) studentName = parts[0];
      }

      if (!studentName || studentName.length < 2) continue;

      // Find best class match
      const matchedClass = classes.find(c =>
        c.name.toLowerCase().includes(className.toLowerCase()) ||
        (c.nameUrdu && c.nameUrdu.includes(className))
      );
      const classId = matchedClass ? matchedClass.id : (classes[0]?.id || 1);
      const displayClassName = matchedClass ? (lang === 'ur_script' && matchedClass.nameUrdu ? matchedClass.nameUrdu : matchedClass.name) : className;

      const created = dataService.addStudent({
        admissionNo: `ADM-${Math.floor(1000 + Math.random() * 9000)}`,
        fullName: studentName,
        fatherName: fatherName,
        classId: classId,
        monthlyFee: fee,
        feeConcessionPct: 0,
        admissionDate: new Date().toISOString().split('T')[0],
        status: 'New',
        gender: 'Male',
        phone: '0300-1234567',
      });

      addedStudents.push({
        id: created.id,
        admissionNo: created.admissionNo,
        name: created.fullName,
        father: created.fatherName,
        className: displayClassName,
        fee: created.monthlyFee,
      });
    }

    if (addedStudents.length === 0) return null;
    window.dispatchEvent(new Event('madrasa_db_ready'));

    const rows = addedStudents.map((s, i) =>
      `${i + 1}. **${s.name}** (${lang === 'roman_urdu' ? 'Father' : lang === 'ur_script' ? 'ولد' : 'Father'}: ${s.father}) — Admission No: **${s.admissionNo}** | Class: **${s.className}** | Fee: **Rs. ${s.fee}**`
    ).join('\n');

    let text = '';
    const firstS = addedStudents[0];
    const spokenText =
      lang === 'en'
        ? addedStudents.length === 1
          ? `Done! I have enrolled ${firstS.name} in ${firstS.className} with monthly fee ${firstS.fee} rupees.`
          : `Done! I have enrolled ${addedStudents.length} students into the school portal.`
        : addedStudents.length === 1
          ? `Ji huzoor! Maine ${firstS.name} ka dakhla ${firstS.className} mein mahana fee ${firstS.fee} rupay ke saath save kar diya hai.`
          : `Ji huzoor! Maine ${addedStudents.length} talaba ka dakhla school database mein save kar diya hai.`;

    if (lang === 'roman_urdu') {
      text = `🎉 **Action Mukammal! AI ne (${addedStudents.length} students) ka dakhla mukammal kardiya hai:**\n\n${rows}\n\nTamam students ke profiles, admission numbers aur monthly fee ledgers live active ho chukay hain!`;
    } else if (lang === 'ur_script') {
      text = `🎉 **شاندار! AI خودکار داخلہ مکمل (${addedStudents.length} طالب علم درج کیے گئے):**\n\n${rows}\n\nتمام طلباء کے پروفائلز، ایڈمیشن نمبرز اور فیس کھاتے فوری فعال ہو چکے ہیں۔ آپ انہیں طلباء لسٹ اور فیس چالان میں لائیو دیکھ سکتے ہیں!`;
    } else {
      text = `🎉 **Success! AI Autonomous Student Admission Complete (${addedStudents.length} Student(s) Enrolled):**\n\n${rows}\n\nAll student profiles, roll numbers, and monthly fee accounts are active in the database!`;
    }

    return {
      text,
      speechText: spokenText,
      isAgentAction: true,
      actions: [
        { label: lang === 'roman_urdu' ? '🚀 Students List Mein Dekhein' : lang === 'ur_script' ? '🚀 طلباء لسٹ میں دیکھیں' : '🚀 View in Students List', tab: 'students' },
        { label: lang === 'roman_urdu' ? '💳 Fee Ledger Kholo' : lang === 'ur_script' ? '💳 فیس ماڈیول کھولیں' : '💳 View Fee Ledger', tab: 'fees' },
      ]
    };
  };

  const executeSchoolAddStoreProduct = (
    query: string
  ): { text: string; actions?: { label: string; tab: string }[]; isAgentAction: boolean } | null => {
    const isHowTo = /kaise|kese|how to|tariqa|tareeqa|طریقہ|کیسے|رہنمائی|guide/i.test(query);
    if (isHowTo) return null;

    const isAddStore = /(?:add store|add book|add uniform|اسٹور آئٹم شامل|کتاب ایڈ|نیا سامان|add product|add item|store item add|kitab add|uniform add|dalo|shamil kardo)/i.test(query);
    if (!isAddStore) return null;

    const lang = detectQueryLang(query);
    let price = 100;
    const priceMatch = query.match(/(?:price|rate|قیمت|روپے|rs\.?|pkr|keemat|qeemat)\s*[:=\-]?\s*([0-9]+)/i);
    if (priceMatch) price = parseInt(priceMatch[1], 10);

    let stock = 30;
    const stockMatch = query.match(/(?:stock|qty|تعداد|مقدار|اسٹاک|tadad|tedad|maal)\s*[:=\-]?\s*([0-9]+)/i);
    if (stockMatch) stock = parseInt(stockMatch[1], 10);

    let category: StoreProduct['category'] = 'Books';
    if (/uniform|یونیفارم|shirt|pant/i.test(query)) category = 'Uniform';
    else if (/stationery|پین|کاپی|رجسٹر|notebook/i.test(query)) category = 'Stationery';
    else if (/canteen|کینٹین|snack|food/i.test(query)) category = 'Canteen';

    let name = query
      .replace(/(?:add store item|add store|add book|add uniform|اسٹور آئٹم شامل|کتاب ایڈ|نیا سامان|add product|add item|store item add|kitab add|uniform add|dalo|shamil kardo|add|ایڈ|شامل|کرو|kardo|bhai)\s*[:=-]?/gi, '')
      .replace(/(?:price|rate|قیمت|روپے|rs\.?|pkr|keemat|qeemat)\s*[:=\-]?\s*[0-9]+/gi, '')
      .replace(/(?:stock|qty|تعداد|مقدار|اسٹاک|tadad|tedad|maal)\s*[:=\-]?\s*[0-9]+/gi, '')
      .replace(/[,;:]+/g, ' ')
      .trim();

    if (!name || name.length < 2) name = 'Campus Store Item';

    const newProd: StoreProduct = {
      id: `prod_${Date.now()}`,
      name: name.charAt(0).toUpperCase() + name.slice(1),
      category: category,
      barcode: `SCH${Math.floor(100000 + Math.random() * 900000)}`,
      salePrice: price,
      costPrice: Math.round(price * 0.8),
      stockQty: stock,
    };

    dataService.saveStoreProduct(newProd);
    window.dispatchEvent(new Event('madrasa_db_ready'));

    let text = '';
    if (lang === 'roman_urdu') {
      text = `📦 **Action Mukammal! Campus Store Item Shamil Hogya:**\n• Item Name: **${newProd.name}**\n• Category: **${newProd.category}**\n• Price: **Rs. ${newProd.salePrice}**\n• Stock: **${newProd.stockQty} units**\n• Barcode: **${newProd.barcode}**\n\nAb ye item Campus Store POS par sale ke liye live ho chuka hai!`;
    } else if (lang === 'ur_script') {
      text = `📦 **AI خودکار کارروائی: کیمپس اسٹور آئٹم شامل ہو گیا:**\n• آئٹم کا نام: **${newProd.name}**\n• کیٹیگری: **${newProd.category}**\n• قیمت: **Rs. ${newProd.salePrice}**\n• ابتدائی اسٹاک: **${newProd.stockQty} تعداد**\n• بارکوڈ: **${newProd.barcode}**\n\nاب یہ آئٹم کیمپس اسٹور POS پر فروخت کے لیے تیار ہے!`;
    } else {
      text = `📦 **AI Autonomous Action: Store Item Created:**\n• Name: **${newProd.name}**\n• Category: **${newProd.category}**\n• Price: **Rs. ${newProd.salePrice}**\n• Stock: **${newProd.stockQty} units**\n• Barcode: **${newProd.barcode}**\n\nItem is now live in Campus Store POS!`;
    }

    return {
      text,
      isAgentAction: true,
      actions: [
        { label: lang === 'roman_urdu' ? '🚀 Campus Store Kholo' : lang === 'ur_script' ? '🚀 کیمپس اسٹور کھولیں' : '🚀 Open Campus Store', tab: 'store' }
      ]
    };
  };

  const executeSchoolUpdateStudent = (
    query: string
  ): { text: string; actions?: { label: string; tab: string }[]; isAgentAction: boolean } | null => {
    const isHowTo = /kaise|kese|how to|tariqa|tareeqa|طریقہ|کیسے|رہنمائی|guide/i.test(query);
    if (isHowTo) return null;

    const isUpdate = /(?:fee|فیس|rate|keemat|qeemat)\s*[:=\s]*[0-9]+|([0-9]+)\s*(?:kardo|kar do|کرو|کر دو|تبدیل|update|badal do)/i.test(query);
    if (!isUpdate) return null;

    const feeMatch = query.match(/(?:fee|فیس|rate|keemat|qeemat)\s*(?:to|ko|karke|ka|ki|کا|کی)?\s*[:=\-]?\s*([0-9]+)/i) ||
                     query.match(/([0-9]+)\s*(?:fee|فیس|rupees|rs|rate)/i) ||
                     query.match(/(?:fee|rate)\s*([0-9]+)/i);

    if (!feeMatch) return null;
    const newFee = parseInt(feeMatch[1], 10);

    const students = dataService.getStudents();
    let matchedStudent = students.find(s => query.toLowerCase().includes(s.fullName.toLowerCase()));

    if (!matchedStudent) {
      const words = query.split(/\s+/).map(w => w.replace(/[^a-zA-Z\u0600-\u06FF]/g, '')).filter(w => w.length >= 3);
      for (const w of words) {
        if (['fee', 'kardo', 'update', 'student', 'فیس', 'rate', 'badal', 'bhai'].includes(w.toLowerCase())) continue;
        const found = students.find(s => s.fullName.toLowerCase().includes(w.toLowerCase()));
        if (found) {
          matchedStudent = found;
          break;
        }
      }
    }

    if (!matchedStudent) return null;

    const oldFee = matchedStudent.monthlyFee;
    dataService.updateStudent(matchedStudent.id, { monthlyFee: newFee });
    window.dispatchEvent(new Event('madrasa_db_ready'));

    const lang = detectQueryLang(query);
    let text = '';
    if (lang === 'roman_urdu') {
      text = `⚡ **Action Mukammal! Student Fee Update Hogayi:**\nStudent **${matchedStudent.fullName}** (Admission: ${matchedStudent.admissionNo}) ki monthly fee **Rs. ${oldFee}** se badal kar **Rs. ${newFee}** kardi gayi hai.\n\nYe change live fee challan aur monthly register par lagoo ho chuki hai.`;
    } else if (lang === 'ur_script') {
      text = `⚡ **AI خودکار ترمیم مکمل:**\nطالب علم **${matchedStudent.fullName}** (داخلہ نمبر: ${matchedStudent.admissionNo}) کی ماہانہ فیس **Rs. ${oldFee}** سے تبدیل کر کے **Rs. ${newFee}** کر دی گئی ہے۔\n\nیہ تبدیلی لائیو فیس چالان اور ماہانہ رجسٹر پر لاگو ہو چکی ہے۔`;
    } else {
      text = `⚡ **AI Autonomous Record Update Complete:**\nStudent **${matchedStudent.fullName}** (Admission: ${matchedStudent.admissionNo}) monthly fee has been updated from **Rs. ${oldFee}** to **Rs. ${newFee}**!\n\nUpdated live in student account & fee ledger.`;
    }

    return {
      text,
      isAgentAction: true,
      actions: [
        { label: lang === 'roman_urdu' ? '🚀 Students List Mein Dekhein' : lang === 'ur_script' ? '🚀 طلباء لسٹ میں دیکھیں' : '🚀 View in Students', tab: 'students' },
        { label: lang === 'roman_urdu' ? '💳 Fee Ledger' : lang === 'ur_script' ? '💳 فیس ماڈیول' : 'Fee Ledger', tab: 'fees' },
      ]
    };
  };

  // Comprehensive Knowledge Engine (Every Function + Data + How-Tos)
  const generateAIResponse = (userQuery: string): Omit<Message, 'id' | 'role' | 'time'> => {
    const q = userQuery.toLowerCase().trim();
    const queryLang = detectQueryLang(userQuery);
    const respondInUrdu = queryLang === 'ur_script';
    const isRoman = queryLang === 'roman_urdu';
    const detectedLang: 'ur' | 'en' | 'roman' = respondInUrdu ? 'ur' : isRoman ? 'roman' : 'en';

    // 0A. AUTONOMOUS ACTION 1: Add Student(s) directly into database
    const addStudentResult = executeSchoolAddStudent(userQuery);
    if (addStudentResult) {
      return {
        detectedLang,
        text: addStudentResult.text,
        speechText: addStudentResult.speechText,
        actions: addStudentResult.actions,
        isAgentAction: true,
      };
    }

    // 0B. AUTONOMOUS ACTION 2: Add Store / Inventory Item
    const addStoreResult = executeSchoolAddStoreProduct(userQuery);
    if (addStoreResult) {
      return {
        detectedLang,
        text: addStoreResult.text,
        actions: addStoreResult.actions,
        isAgentAction: true,
      };
    }

    // 0C. AUTONOMOUS ACTION 3: Update Student Fee
    const updateStudentResult = executeSchoolUpdateStudent(userQuery);
    if (updateStudentResult) {
      return {
        detectedLang,
        text: updateStudentResult.text,
        actions: updateStudentResult.actions,
        isAgentAction: true,
      };
    }

    // 0C-1. INSTANT LIVE CLOCK / DATE QUERY
    if (
      !q.includes('timetable') &&
      !q.includes('time table') &&
      /(?:what\s+time|current\s+time|time\s+kya|kya\s+time|kitna\s+baja|kitne\s+baje|aaj\s+kya\s+date|today'?s?\s+date|tarikh|تاریخ|وقت|کتنے بجے)/i.test(
        q
      )
    ) {
      const now = new Date();
      const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
      const dateStr = now.toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
      const clockText = isRoman
        ? `🕒 Abhi waqt **${timeStr}** hai aur aaj **${dateStr}** hai.`
        : respondInUrdu
          ? `🕒 اس وقت **${timeStr}** بجے ہیں اور آج **${dateStr}** ہے۔`
          : `🕒 Current time is **${timeStr}** on **${dateStr}**.`;
      return {
        detectedLang,
        text: clockText,
        speechText: isRoman
          ? `Abhi ${timeStr} ho rahe hain.`
          : respondInUrdu
            ? `اس وقت ${timeStr} بجے ہیں۔`
            : `The current time is ${timeStr}.`,
      };
    }

    // 0C-2. INSTANT DIRECT UI NAVIGATION ("setting deshbord open kro", "students kholo", etc.)
    const isHowToNav = /kaise|kese|how to|tariqa|tareeqa|طریقہ|کیسے|guide/i.test(q);
    const wantsOpen =
      /(?:\bopen\b|\bkholo\b|\bkhol\b|\bkholna\b|\bdikhao\b|\ble\s*jao\b|\bgo\s+to\b|\bnavigate\b|کھولو|کھولیں|دکھائیں)/i.test(
        q
      ) && !/(?:\badd\b|\bdelete\b|\bremove\b|\bedit\b|\bupdate\b|\bcreate\b|\bshamil\b|\bdakhil\b)/i.test(q);
    if (!isHowToNav && wantsOpen) {
      const navMap: { match: RegExp; tab: string; labelEn: string; labelRo: string; labelUr: string }[] = [
        { match: /setting|تنظیمات|سیٹنگ/i, tab: 'settings', labelEn: 'Settings', labelRo: 'Settings', labelUr: 'سیٹنگز' },
        { match: /student|admission|talib|طلباء|داخلہ/i, tab: 'students', labelEn: 'Students & Admissions', labelRo: 'Students List', labelUr: 'طلباء و داخلہ جات' },
        { match: /teacher|ustad|faculty|اساتذہ/i, tab: 'teachers', labelEn: 'Teachers Directory', labelRo: 'Teachers', labelUr: 'اساتذہ' },
        { match: /attendance|hazri|hazaari|حاضری/i, tab: 'attendance', labelEn: 'Daily Attendance', labelRo: 'Attendance', labelUr: 'روزانہ حاضری' },
        { match: /fee|challan|chalan|فیس|چالان/i, tab: 'fees', labelEn: 'Fees & Challans', labelRo: 'Fees & Challans', labelUr: 'فیس و چالان' },
        { match: /sabaq|hifz|quran|حفظ|سبق/i, tab: 'hifz', labelEn: 'Quran Sabaq Diary', labelRo: 'Sabaq Diary', labelUr: 'حفظ ڈائری' },
        { match: /exam|result|dmc|امتحان|رزلٹ/i, tab: 'exams', labelEn: 'Exams & DMC', labelRo: 'Exams & DMC', labelUr: 'امتحانات و رزلٹ' },
        { match: /store|pos|inventory|اسٹور/i, tab: 'store', labelEn: 'Campus Store POS', labelRo: 'Campus Store', labelUr: 'کیمپس اسٹور' },
        { match: /salar|tankhwah|tanha|تنخواہ/i, tab: 'salaries', labelEn: 'Salaries', labelRo: 'Salaries', labelUr: 'تنخواہیں' },
        { match: /account|khata|اکاؤنٹس/i, tab: 'accounts', labelEn: 'Accounts Ledger', labelRo: 'Accounts', labelUr: 'اکاؤنٹس' },
        { match: /timetable|ٹائم ٹیبل/i, tab: 'timetable', labelEn: 'Timetable', labelRo: 'Timetable', labelUr: 'ٹائم ٹیبل' },
        { match: /certificate|slc|sanad|سرٹیفکیٹ/i, tab: 'certificates', labelEn: 'Certificates & SLC', labelRo: 'Certificates', labelUr: 'سرٹیفکیٹس' },
        { match: /family|فیملی/i, tab: 'family_accounts', labelEn: 'Family Accounts', labelRo: 'Family Accounts', labelUr: 'فیملی اکاؤنٹس' },
        { match: /transport|bus|ٹرانسپورٹ/i, tab: 'transport', labelEn: 'Transport', labelRo: 'Transport', labelUr: 'ٹرانسپورٹ' },
        { match: /communication|diary|notice|sms|کمیونیکیشن|نوٹس/i, tab: 'communications', labelEn: 'Communications Center', labelRo: 'Communications', labelUr: 'کمیونیکیشن سنٹر' },
        { match: /report|رپورٹ/i, tab: 'reports', labelEn: 'Reports', labelRo: 'Reports', labelUr: 'رپورٹس' },
        { match: /class|کلاس/i, tab: 'classes', labelEn: 'Classes', labelRo: 'Classes', labelUr: 'کلاسز' },
        { match: /dashboard|deshbord|ڈیش بورڈ/i, tab: 'dashboard', labelEn: 'Main Dashboard', labelRo: 'Dashboard', labelUr: 'ڈیش بورڈ' },
      ];
      const hit = navMap.find((n) => n.match.test(q));
      if (hit) {
        if (onNavigateTab) onNavigateTab(hit.tab);
        const navReply = isRoman
          ? `🚀 **${hit.labelRo}** screen open kar di gayi hai!`
          : respondInUrdu
            ? `🚀 **${hit.labelUr}** اسکرین کھول دی گئی ہے!`
            : `🚀 Opened **${hit.labelEn}** for you!`;
        return {
          detectedLang,
          text: navReply,
          speechText: isRoman ? `${hit.labelRo} khol di gayi hai.` : respondInUrdu ? `${hit.labelUr} کھول دی گئی ہے۔` : `Opened ${hit.labelEn}.`,
          isAgentAction: true,
          actions: [{ label: hit.labelEn, tab: hit.tab }],
        };
      }
    }

    // 0D. HOW-TO: Inventory / Items Add & Delete (انوینٹری و آئٹم ڈیلیٹ یا نیا شامل کرنا)
    if (
      q.includes('inventory') ||
      q.includes('انوینٹری') ||
      q.includes('item') ||
      q.includes('آئٹم') ||
      q.includes('product') ||
      q.includes('سٹور') ||
      q.includes('store') ||
      q.includes('سامان') ||
      q.includes('kitab') ||
      q.includes('کتاب')
    ) {
      if (q.includes('delete') || q.includes('ڈیلیٹ') || q.includes('ختم') || q.includes('ہٹانا') || q.includes('remove') || q.includes('hata do') || q.includes('nikal do')) {
        let text = '';
        if (isRoman) {
          text = `🗑️ **Store / Inventory Item Delete Karne Ka Tariqa:**\n1. Neeche diye gaye button par click karein, main aapke liye **'Store POS & Inventory'** screen khol dunga.\n2. Matlooba book, uniform ya item search karein.\n3. Row ke sath red **Trash icon (🗑️ Delete)** par click karein.\n4. Confirm prompt par click karein, item inventory se foran remove ho jayega!`;
        } else if (respondInUrdu) {
          text = `🗑️ **انوینٹری / اسٹور آئٹم ڈیلیٹ (ختم) کرنے کا طریقہ:**\n1. نیچے دیے گئے بٹن پر کلک کریں، میں آپ کے لیے **'اسکول POS و انوینٹری اسٹور'** اسکرین کھول دوں گا۔\n2. مطلوبہ کتاب، یونیفارم یا پروڈکٹ تلاش کریں۔\n3. اس آئٹم کارڈ کے ساتھ **سرخ ٹریش آئیکن (🗑️ Delete)** پر کلک کریں۔\n4. الرٹ پر تصدیق کریں (Confirm Delete)، آئٹم انوینٹری سے فوری خارج ہو جائے گا۔\n\nابھی اسکرین پر جانے کے لیے نیچے بٹن دبائیں:`;
        } else {
          text = `🗑️ **How to Delete an Item from Inventory:**\n1. Click the button below — I will immediately open the **'Store POS & Inventory'** screen for you.\n2. Locate the product, textbook, or uniform in the inventory table.\n3. Click the red **Trash icon (🗑️ Delete)** on that item row.\n4. Confirm the deletion prompt to permanently remove it!\n\nClick below to open the Inventory screen right now:`;
        }

        return {
          detectedLang,
          text,
          actions: [
            { label: isRoman ? '🚀 Store Screen Kholo' : respondInUrdu ? '🚀 ابھی انوینٹری اسکرین کھولیں' : '🚀 Open Inventory Screen Now', tab: 'store' },
            { label: isRoman ? '🎓 Students List' : respondInUrdu ? '🎓 طلباء لسٹ' : 'Students', tab: 'students' },
          ],
        };
      }

      let text = '';
      if (isRoman) {
        text = `📦 **Naya Inventory Item Add Karne Ka Tariqa:**\n1. Neeche diye gaye button se **'Store POS'** kholein.\n2. Top-right par **'+ Add Product'** button dabayein.\n3. Item name, category, purchase rate, sale price aur stock units likh kar save karein. Item foran POS billing par live ho jayega!`;
      } else if (respondInUrdu) {
        text = `📦 **نیا انوینٹری آئٹم شامل کرنے کا طریقہ:**\n1. نیچے دیے گئے بٹن سے **'اسٹور و انوینٹری' (Store POS)** کھولیں۔\n2. اوپر دائیں جانب موجود **'+ نیا آئٹم (+ Add Product)'** پر کلک کریں۔\n3. نام، کیٹیگری، خریداری ریٹ، فروخت کا ریٹ اور اسٹاک تعداد لکھ کر محفوظ کریں۔ آئٹم فوری سیل کے لیے لائیو ہو جائے گا!\n\nنیچے کلک کر کے ابھی اسٹور اسکرین کھولیں:`;
      } else {
        text = `📦 **How to Add a New Inventory / Store Item:**\n1. Click below to open the **'Store POS & Inventory'** screen.\n2. Click the green **'+ Add Product'** button at top-right.\n3. Fill in the item name, category, cost, sale price, and stock count, then click Save!\n\nClick below to open the store screen right now:`;
      }

      return {
        detectedLang,
        text,
        actions: [
          { label: isRoman ? '🚀 Store POS Kholo' : respondInUrdu ? '🚀 ابھی انوینٹری اسکرین کھولیں' : '🚀 Open Inventory Screen Now', tab: 'store' },
        ],
      };
    }

    // 0B. HOW-TO: Student Delete or Archive (طالب علم ڈیلیٹ یا خارج کرنا)
    if (
      (q.includes('student') || q.includes('طالب علم') || q.includes('بچہ') || q.includes('dakhla')) &&
      (q.includes('delete') || q.includes('ڈیلیٹ') || q.includes('ختم') || q.includes('ہٹانا') || q.includes('نکالنا') || q.includes('فارغ') || q.includes('hata do') || q.includes('nikal do'))
    ) {
      let text = '';
      if (isRoman) {
        text = `⚠️ **Student Record Delete Ya Deactivate Karne Ka Tariqa:**\n1. Neeche button se **'Students Directory'** kholein.\n2. Student card par red **Delete (🗑️)** icon dabayein.\n3. Aap usay **Left/Graduated** mark kar saktay hain taakay records mehfooz rahein, ya **Permanent Delete** kar saktay hain.\n\nStudents screen kholne ke liye button dabayein:`;
      } else if (respondInUrdu) {
        text = `⚠️ **طالب علم کا ریکارڈ ڈیلیٹ کرنے یا خارج کرنے کا طریقہ:**\n1. نیچے دیے گئے بٹن پر کلک کر کے **'طلباء و داخلہ جات' (Students)** کھولیں۔\n2. طالب علم کے کارڈ پر موجود **سرخ ڈیلیٹ بٹن (🗑️)** دبائیں۔\n3. آپ باقاعدہ فارغ (Left / Graduated) بھی کر سکتے ہیں تاکہ سابقہ تاریخ محفوظ رہے، یا مستقل ڈیلیٹ (Permanent Delete) بھی کر سکتے ہیں۔\n\nابھی طلباء اسکرین کھولنے کے لیے نیچے بٹن پر کلک کریں:`;
      } else {
        text = `⚠️ **How to Delete or Deactivate a Student:**\n1. Click the button below to navigate to the **'Students Directory'**.\n2. Click the **Delete (🗑️)** icon next to the student's admission record.\n3. You can either mark them as **Left/Graduated** (keeping academic history) or **Permanent Delete**.\n\nClick below to open the Students screen now:`;
      }

      return {
        detectedLang,
        text,
        actions: [
          { label: isRoman ? '🚀 Students List Kholo' : respondInUrdu ? '🚀 ابھی طلباء لسٹ کھولیں' : '🚀 Open Students Screen Now', tab: 'students' },
        ],
      };
    }

    // 0E. SOFTWARE OVERVIEW & MODULES / سافٹ ویئر کے فیچرز اور تعارف (کیا کیا ہے / خصوصیات)
    const isOverviewKeyword =
      q.includes('kya kya') ||
      q.includes('kia kia') ||
      q.includes('kya kaya') ||
      q.includes('kia kiya') ||
      q.includes('kya he') ||
      q.includes('kia he') ||
      q.includes('kya hai') ||
      q.includes('kia hai') ||
      q.includes('features') ||
      q.includes('feature') ||
      q.includes('modules') ||
      q.includes('overview') ||
      q.includes('taaruf') ||
      q.includes('taiseer') ||
      q.includes('خصوصیات') ||
      q.includes('تعارف') ||
      q.includes('کیا کیا') ||
      q.includes('کیا ہے');

    const mentionsSoftwareWord =
      q.includes('software') ||
      q.includes('softwer') ||
      q.includes('system') ||
      q.includes('erp') ||
      q.includes('app') ||
      q.includes('سافٹ ویئر') ||
      q.includes('سسٹم') ||
      q.includes('پروگرام');

    if (
      (mentionsSoftwareWord && isOverviewKeyword) ||
      q.includes('kya kya') ||
      q.includes('kia kia') ||
      q.includes('kya kaya') ||
      q.includes('kia kiya') ||
      q.includes('features') ||
      q.includes('خصوصیات') ||
      q.includes('تعارف') ||
      q === 'software' ||
      q === 'help' ||
      q === 'madad' ||
      q === 'مدد'
    ) {
      let text = '';
      const aiSchoolNameEn = settings?.schoolNameEn || settings?.madrasaNameEn || 'School & University ERP';
      const aiSchoolNameUr = settings?.schoolNameUr || settings?.madrasaNameUr || 'اسکول و یونیورسٹی ای آر پی';
      if (isRoman) {
        text = `🏛️ **${aiSchoolNameEn} - Mukammal Modules Aur Sahuliyat:**\n\nYe software school, college aur university ki daily operations ko 100% digital aur asaan banane ke liye tayyar kiya gaya hai:\n\n1. 🎓 **Students Hub & Admissions:** Online dakhla form, barcode admission slip (3-copies), student directory, concessions.\n2. 📋 **Daily Attendance Register:** Class-wise hazri, 1-click 'Mark All Present', absentees ledger aur percentage.\n3. 💰 **Fees & 3-Copy Bank Challan:** Automated monthly vouchers, 3-copy bank challans (School, Bank, Student copies), concession discounts, aur pending dues recovery.\n4. 📝 **Exams & DMC Luxury Cards:** Marks entry, automatic grading (A+, A, B, C), position computing, verified printed DMC report cards.\n5. 📢 **Communications Center (Diary, SMS & Notices):** Class-wise daily homework diary, 1-click absent & fee reminder SMS/WhatsApp alerts, digital notice board.\n6. 📜 **SLC, Character Certificates & Datesheet:** School Leaving Certificate (SLC), Character Sanad, exam datesheets aur class timetables.\n7. 👨‍👩‍👧‍👦 **Family Accounts:** Sibling consolidated khata, joint fee vouchers aur family discounts.\n8. 🏬 **Campus Store & POS:** Books, uniform, stationery stock inventory aur billing receipts.\n9. 💵 **Faculty & Salaries:** Teachers directory, monthly payroll aur verified salary pay slips.\n10. 💾 **100% Offline/Cloud Security & Backup:** Encrypted 1-click JSON backup, multi-role portals (Admin, Teacher, Student).\n\nAap kisi bhi module ke baray mein sawal pooch saktay hain ya neeche diye gaye buttons se direct visit karein!`;
      } else if (respondInUrdu) {
        text = `🏛️ **${aiSchoolNameUr} - تمام ماڈیولز اور سہولیات کی تفصیل:**\n\nیہ مکمل اسکول و اکیڈمک مینجمنٹ سسٹم ہے جس میں درج ذیل بنیادی سہولیات موجود ہیں:\n\n1. 🎓 **طلباء و داخلہ جات (Students & Admissions):** نیا داخلہ فارم، بارکوڈ داخلہ سلپ، طلباء لسٹ اور یتیم/مستحق رعایت۔\n2. 📋 **روزانہ حاضری رجسٹر (Daily Attendance):** کلاس و سیکشن حاضری، 1-کلک میں سب حاضر، غیر حاضر لسٹ اور ماہانہ حاضری شرح۔\n3. 💰 **فیس چالان و وصولی (Fees & Bank Challans):** 3 کاپی بینک چالان (اسکول، بینک، اسٹوڈنٹ کاپی)، تھرمل رسید، بقایا جات ٹریکر۔\n4. 📝 **امتحانات و DMC رزلٹ کارڈز (Exams & DMC):** نمبرات کا اندراج، خودکار پوزیشن اور اے پلس گریڈنگ، خوبصورت تعلیمی رزلٹ کارڈز۔\n5. 📢 **کمیونیکیشن سنٹر (ڈائری، ایس ایم ایس و نوٹس):** روزانہ ہوم ورک ڈائری، 1-کلک پر والدین کو غیر حاضری اور فیس یاد دہانی SMS/WhatsApp، ڈیجیٹل نوٹس بورڈ۔\n6. 📜 **اسکول سرٹیفکیٹس و ٹائم ٹیبل:** اسکول چھوڑنے کا سرٹیفکیٹ (SLC)، کیریکٹر سند، ڈیٹ شیٹ اور کلاس پیریڈ ٹائم ٹیبل۔\n7. 👨‍👩‍👧‍👦 **فیملی اکاؤنٹس:** ایک ہی خاندان کے تمام بہن بھائیوں کے مشترکہ کھاتہ جات اور فیس واؤچرز۔\n8. 🏬 **کیمپس اسٹور و پی او ایس:** کتب، یونیفارم اور اسٹیشنری اسٹاک و بلنگ کاؤنٹر۔\n9. 💵 **اساتذہ و تنخواہیں (Staff & Salaries):** اساتذہ کا ریکارڈ اور ماہانہ سیلری پے سلپس۔\n10. 💾 **بیک اپ و ڈیٹا سیکیورٹی:** 1-کلک انکرپٹڈ بیک اپ اور محفوظ پورٹل سوئچنگ۔\n\nآپ کسی بھی فیچر کا مزید طریقہ کار پوچھ سکتے ہیں یا نیچے دیے گئے بٹن پر کلک کریں!`;
      } else {
        text = `🏛️ **${aiSchoolNameEn} - Complete System Architecture:**\n\nThis system provides an end-to-end management suite for school and campus operations:\n\n1. 🎓 **Students Hub & Admissions:** Online enrollments, 3-copy barcode admission slips, student directory, fee concessions.\n2. 📋 **Daily Attendance Register:** Section attendance, 1-click 'Mark All Present', absentees tracker, monthly ratios.\n3. 💰 **Fees & 3-Copy Bank Challan:** 3-copy official bank challans (Student, Bank, School copies), thermal receipts, arrears & payment recovery.\n4. 📝 **Exams & Luxury DMC Cards:** Marks entry, automatic grade and position calculation, verified DMC report cards.\n5. 📢 **Communications Center (Diary, SMS & Notices):** Daily homework diary, 1-click absentee & fee reminder SMS/WhatsApp alerts, digital announcements.\n6. 📜 **Certificates & Timetables:** School Leaving Certificates (SLC), Character certificates, exam datesheets, period schedules.\n7. 👨‍👩‍👧‍👦 **Family Accounts:** Sibling consolidated accounts and family fee discounts.\n8. 🏬 **Campus Store POS:** Textbooks, uniforms, stationery inventory, and barcode POS billing.\n9. 💵 **Faculty & Salaries:** Teachers registry, monthly payroll, official signed salary pay slips.\n10. 💾 **Data Backup & Security:** 1-Click encrypted JSON export, multi-role portals (Admin, Teacher, Student).\n\nClick below to open any department directly:`;
      }

      return {
        detectedLang,
        text,
        actions: [
          { label: isRoman ? '🎓 Students Hub' : respondInUrdu ? '🎓 طلباء ماڈیول' : 'Students Hub', tab: 'students' },
          { label: isRoman ? '💰 Fees & Challans' : respondInUrdu ? '💰 فیس چالان' : 'Fees & Challans', tab: 'fees' },
          { label: isRoman ? '📢 Communications' : respondInUrdu ? '📢 کمیونیکیشن سنٹر' : 'Communications', tab: 'communications' },
          { label: isRoman ? '📝 Exams & Results' : respondInUrdu ? '📝 امتحانات و DMC' : 'Exams Desk', tab: 'exams' },
        ],
      };
    }

    // 1. HOW-TO: New Admission / داخلہ کیسے کریں
    if (
      q.includes('dakhla') ||
      q.includes('dakhl') ||
      q.includes('admission') ||
      q.includes('adminsion') ||
      q.includes('admisn') ||
      q.includes('admeshan') ||
      q.includes('admit') ||
      q.includes('داخلہ') ||
      q.includes('داخل') ||
      q.includes('new student') ||
      q.includes('طالب علم درج') ||
      q.includes('kesy lay') ||
      q.includes('kese lay') ||
      q.includes('kese lein') ||
      q.includes('kaise lein') ||
      q.includes('kaise lay')
    ) {
      let text = '';
      if (isRoman) {
        text = `🎓 **Naye Student Ka Dakhla (Admission) Karne Ka Tariqa:**\n1. Side menu se **'Students Directory'** kholein.\n2. Green button **'+ New Admission'** par click karein.\n3. Student ka naam, walid ka naam, class, B-Form/CNIC aur monthly fee enter karein.\n4. Agar koi concession discount hai to select karein.\n5. **Save** par click karte hi 3-copy barcode admission slip print ke liye tayyar ho jayegi!`;
      } else if (respondInUrdu) {
        text = `🎓 **نیا طالب علم داخل کرنے کا طریقہ کار:**\n1. سائیڈ مینو سے **'طلباء و داخلہ جات' (Students)** کھولیں۔\n2. اوپر دائیں جانب موجود سبز بٹن **'نیا داخلہ فارم' (New Admission)** پر کلک کریں۔\n3. طالب علم کا نام، والد کا نام، کلاس، بی فارم/شناختی کارڈ اور ماہانہ فیس درج کریں۔\n4. اگر طالب علم یتیم یا غریب ہے تو رعایت کا انتخاب کریں۔\n5. **محفوظ کریں** پر کلک کرتے ہی 3 کاپی باقاعدہ داخلہ سلپ خودکار پرنٹ کے لیے تیار ہو جائے گی!`;
      } else {
        text = `🎓 **How to Enroll a New Student:**\n1. Click **'Students Directory'** from the left navigation.\n2. Click the green **'+ New Admission'** button.\n3. Fill in the student's name, guardian info, grade/class, and monthly fee.\n4. Apply any orphan/concession discount if applicable.\n5. Click **Save** — a 3-copy official Admission Slip with barcode will be ready for printing instantly!`;
      }

      return {
        detectedLang,
        text,
        metrics: [
          { label: isRoman ? 'Total Students' : respondInUrdu ? 'کل طلباء' : 'Total Students', value: String(liveStats.totalStudents), color: 'text-emerald-400' },
          { label: isRoman ? 'Active' : respondInUrdu ? 'فعال داخلے' : 'Active', value: String(liveStats.activeStudents), color: 'text-cyan-400' },
        ],
        actions: [{ label: isRoman ? '🎓 Students Desk Kholo' : respondInUrdu ? '🎓 طلباء ماڈیول کھولیں' : 'Open Students Desk', tab: 'students' }],
      };
    }

    // 1B. HOW-TO: Communications Center (Diary, SMS & Notices) / نوٹس بورڈ، ایس ایم ایس الرٹس اور ہوم ورک ڈائری
    if (
      q.includes('sms') ||
      q.includes('noties') ||
      q.includes('notice') ||
      q.includes('notis') ||
      q.includes('notices') ||
      q.includes('announcement') ||
      q.includes('نوٹس') ||
      q.includes('اعلان') ||
      q.includes('ایس ایم ایس') ||
      q.includes('میسج') ||
      q.includes('alert') ||
      q.includes('alerts') ||
      q.includes('whatsapp') ||
      (q.includes('diary') && !q.includes('sabaq') && !q.includes('hifz')) ||
      (q.includes('dairy') && !q.includes('sabaq') && !q.includes('hifz')) ||
      (q.includes('ڈائری') && !q.includes('سبق') && !q.includes('حفظ')) ||
      q.includes('homework') ||
      q.includes('home work') ||
      q.includes('ہوم ورک') ||
      q.includes('communication') ||
      q.includes('rabta') ||
      q.includes('رابطہ')
    ) {
      let text = '';
      if (isRoman) {
        text = `📢 **Communications Center (Diary, SMS & Notices) Ka Maqsad Aur Tariqa:**\n\nYe module school, teachers aur parents ke darmiyan digital rabtay ke liye banaya gaya hai. Is mein 3 baray sections hain:\n\n1. 📖 **Daily Student Homework Diary (طلباء ڈائری):**\n   - **Maqsad:** Har class aur section ke liye rozana ka homework (Maths, English, Urdu, Science, etc.) darj karna.\n   - **Fayda:** Students aur parents apne portal ya mobile par aaj ka homework, due dates aur teacher notes asani se dekh saktay hain. Homework slip kho jane ka masla khatam ho jata hai!\n\n2. 📱 **1-Click SMS & WhatsApp Alerts (ایس ایم ایس الرٹس):**\n   - **Absent Students Alert:** Aaj jo bache ghair hazir hain, un ke walidain ko 1 click mein SMS ya WhatsApp alert bhejein.\n   - **Fee Defaulters Alert:** Jin bacho ki fees pending hai, unko ba-adab fee reminder message bhejein.\n   - **Emergency / Holiday Alert:** Chhutti ya zaroori ailaan ka SMS direct walidain tak pohnchayein.\n\n3. 📌 **Digital Notice Board (اسکول نوٹس بورڈ):**\n   - **Maqsad:** School ke ahem ailanaat jaise Exams schedule, chhuttiyon ka notification, sports gala ya fee deadlines publish karna.\n   - **Fayda:** Ye notices pure campus, teachers aur parents portal par highlight hotay hain.\n\nNeeche diye gaye button se direct **Communications Center** kholein:`;
      } else if (respondInUrdu) {
        text = `📢 **کمیونیکیشن سنٹر (ڈائری، ایس ایم ایس اور نوٹس بورڈ) کی تفصیل و فوائد:**\n\nیہ ماڈیول اسکول، اساتذہ اور والدین کے درمیان تیز ترین رابطے کے لیے ڈیزائن کیا گیا ہے۔ اس میں 3 اہم سہولیات ہیں:\n\n1. 📖 **طلباء روزانہ ہوم ورک ڈائری (Student Homework Diary):**\n   - **مقصد:** ہر کلاس اور سیکشن کے لیے روزانہ دیا جانے والا ہوم ورک (مضامین و تفصیل) درج کرنا۔\n   - **فائدہ:** والدین اور طلباء اپنے پورٹل پر آج کا ہوم ورک، آخری تاریخ اور استاد کے نوٹس دیکھ سکتے ہیں۔ ڈائری گم ہونے یا نامکمل کام کا مسئلہ ختم!\n\n2. 📱 **1-کلک ایس ایم ایس و واٹس ایپ الرٹس (SMS & WhatsApp Alerts):**\n   - **غیر حاضر طلباء الرٹ:** آج جو بچے غیر حاضر ہیں، ان کے والدین کو 1 کلک میں خودکار SMS یا WhatsApp میسج بھیجیں۔\n   - **بقایا فیس یاد دہانی:** فیس نادہندگان کو شائستہ انداز میں ادائیگی کی یاد دہانی کروائیں۔\n   - **ہنگامی چھٹی یا عمومی پیغام:** اسکول کے ہنگامی اعلانات ایک کلک پر والدین کو پہنچائیں۔\n\n3. 📌 **ڈیجیٹل نوٹس بورڈ (Digital Notice Board):**\n   - **مقصد:** اسکول کے اہم نوٹیفکیشنز (امتحانات شیڈول، تعطیلات، اسپورٹس گالا، فیس ڈیڈ لائن) پبلش کرنا۔\n   - **فائدہ:** یہ اعلانات پورے کیمپس میں ہر ٹیچر، ایڈمن اور اسٹوڈنٹ کے ڈیش بورڈ پر فوری نمایاں ہو جاتے ہیں۔\n\nنیچے بٹن پر کلک کر کے ابھی **کمیونیکیشن سنٹر** کھولیں:`;
      } else {
        text = `📢 **Communications Center (Diary, SMS Alerts & Notice Board) Purpose:**\n\nThis module bridges digital communication between administration, teachers, students, and parents with 3 powerful tools:\n\n1. 📖 **Daily Student Homework Diary:**\n   - **Purpose:** Teachers record class-wise and subject-wise daily homework, due dates, and special instructions.\n   - **Benefit:** Students and parents view daily assignments in real-time on their portal, eliminating missed or lost homework slips!\n\n2. 📱 **1-Click SMS & WhatsApp Alerts:**\n   - **Absentee Alerts:** Instantly dispatch attendance notifications for absent students to their guardians.\n   - **Fee Dues Reminders:** Send polite fee payment reminders to fee defaulters with pending amounts.\n   - **Emergency / Holiday Alerts:** Broadcast unscheduled weather or holiday updates instantly.\n\n3. 📌 **Digital Notice Board:**\n   - **Purpose:** Publish official school circulars, exam dates, vacation schedules, and administrative news.\n   - **Benefit:** Pinned prominently on teacher, admin, and student dashboards for complete visibility.\n\nClick below to open the **Communications Center** directly:`;
      }

      return {
        detectedLang,
        text,
        actions: [
          { label: isRoman ? '📢 Communications Center Kholo' : respondInUrdu ? '📢 کمیونیکیشن سنٹر کھولیں' : 'Open Communications Center', tab: 'communications' },
          { label: isRoman ? '📋 Daily Attendance' : respondInUrdu ? '📋 حاضری رجسٹر' : 'Attendance Register', tab: 'attendance' },
          { label: isRoman ? '💰 Fees & Dues' : respondInUrdu ? '💰 فیس کاؤنٹر' : 'Fees & Dues', tab: 'fees' },
        ],
      };
    }

    // 1C. HOW-TO: Certificates & SLC / اسکول لیونگ سرٹیفکیٹ و کیریکٹر سند
    if (
      q.includes('slc') ||
      q.includes('certificate') ||
      q.includes('certificates') ||
      q.includes('character') ||
      q.includes('sanad') ||
      q.includes('datesheet') ||
      q.includes('date sheet') ||
      q.includes('سرٹیفکیٹ') ||
      q.includes('سند') ||
      q.includes('ڈیٹ شیٹ')
    ) {
      let text = '';
      if (isRoman) {
        text = `📜 **School Leaving Certificate (SLC), Character Sanad Aur Datesheet:**\n1. Side menu se **'Certificates & Datesheet'** tab kholein.\n2. Student select karein aur Certificate Type chunein (School Leaving Certificate, Character Certificate ya Sports Sanad).\n3. Remarks aur reason enter karein.\n4. **Print Certificate** button dabayein — luxury official security seal aur serial number ke sath verified certificate print ho jayega!\n5. Exam datesheets bhi yahin se 1-click mein generate hoti hain.`;
      } else if (respondInUrdu) {
        text = `📜 **اسکول سرٹیفکیٹس (SLC)، کیریکٹر سند اور امتحانی ڈیٹ شیٹ:**\n1. سائیڈ مینو سے **'سرٹیفکیٹس و ڈیٹ شیٹ' (Certificates)** کھولیں۔\n2. طالب علم منتخب کریں اور سرٹیفکیٹ کی قسم منتخب کریں (School Leaving Certificate یا کریکٹر سند)۔\n3. اسکول چھوڑنے کی وجہ اور ریمارکس درج کریں۔\n4. **'پرنٹ سرٹیفکیٹ'** پر کلک کریں — باضابطہ مہر، سیریل نمبر اور تعلیمی ریکارڈ کے ساتھ اصلی سرٹیفکیٹ تیار ہو جائے گا!\n5. امتحانات کی مکمل ڈیٹ شیٹ بھی اسی ماڈیول سے 1-کلک میں تیار ہوتی ہے۔`;
      } else {
        text = `📜 **School Leaving Certificate (SLC), Character Certificate & Datesheet:**\n1. Navigate to the **'Certificates & Datesheet'** tab from the left sidebar.\n2. Select the student and choose the certificate type (School Leaving Certificate, Character Certificate, Merit Certificate).\n3. Fill in remarks and academic completion details.\n4. Click **Print Certificate** to output an official formatted certificate with verification serial number and school crest!\n5. You can also generate exam schedules and date sheets directly from here.`;
      }

      return {
        detectedLang,
        text,
        actions: [{ label: isRoman ? '📜 Certificates Desk Kholo' : respondInUrdu ? '📜 سرٹیفکیٹس ماڈیول کھولیں' : 'Open Certificates Desk', tab: 'certificates' }],
      };
    }

    // 1D. HOW-TO: Timetable & Period Scheduling / ٹائم ٹیبل
    if (
      q.includes('timetable') ||
      q.includes('time table') ||
      q.includes('period') ||
      q.includes('periods') ||
      q.includes('schedule') ||
      q.includes('ٹائم ٹیبل') ||
      q.includes('پیریڈ') ||
      q.includes('اوقات')
    ) {
      let text = '';
      if (isRoman) {
        text = `⏰ **Class Timetable Aur Period Scheduling Ka Tariqa:**\n1. Side navigation se **'Timetable'** tab par jayein.\n2. Class aur section select karein.\n3. Har period ke liye subject aur assigned teacher chun kar save karein.\n4. Timetable foran Teacher aur Student portals par live update ho jata hai aur A4 wall chart print ho sakta hai!`;
      } else if (respondInUrdu) {
        text = `⏰ **کلاس ٹائم ٹیبل اور پیریڈ شیڈولنگ کا طریقہ:**\n1. سائیڈ مینو سے **'ٹائم ٹیبل' (Timetable)** کھولیں۔\n2. متعلقہ کلاس اور سیکشن منتخب کریں۔\n3. ہر پیریڈ کے لیے مضمون اور متعلقہ استاد منتخب کر کے محفوظ کریں۔\n4. ٹائم ٹیبل فوری طور پر ٹیچر اور اسٹوڈنٹ پورٹلز پر لائیو ہو جاتا ہے اور A4 وال چارٹ پرنٹ کیا جا سکتا ہے!`;
      } else {
        text = `⏰ **Class Timetable & Period Scheduler:**\n1. Open the **'Timetable'** tab from the sidebar.\n2. Select the target class and section.\n3. Assign subjects and teachers to each academic period.\n4. Click **Save** — timetables automatically synchronize with Teacher & Student Portals and can be printed as clean wall charts!`;
      }

      return {
        detectedLang,
        text,
        actions: [{ label: isRoman ? '⏰ Timetable Desk Kholo' : respondInUrdu ? '⏰ ٹائم ٹیبل کھولیں' : 'Open Timetable Desk', tab: 'timetable' }],
      };
    }

    // 1E. HOW-TO: Family Accounts / فیملی کھاتہ جات
    if (
      q.includes('family') ||
      q.includes('sibling') ||
      q.includes('behan') ||
      q.includes('bhai') ||
      q.includes('فیملی') ||
      q.includes('بہن') ||
      q.includes('بھائی') ||
      q.includes('والدین کھاتہ')
    ) {
      let text = '';
      if (isRoman) {
        text = `👨‍👩‍👧‍👦 **Family Accounts (Behan Bhaiyon Ka Shared Khata):**\n1. **'Family Accounts'** tab par jayein.\n2. Ek hi walid (Guardian) ke tamam bacho ka fee record ek jagah consolidate hota hai.\n3. Tamam behan bhaiyon ki fees ka **Combined Family Challan** 1 click mein print karein.\n4. Sibling concession discounts bhi auto adjust ho jatay hain!`;
      } else if (respondInUrdu) {
        text = `👨‍👩‍👧‍👦 **فیملی اکاؤنٹس (خاندان و بہن بھائیوں کا مشترکہ کھاتہ):**\n1. سائیڈ مینو سے **'فیملی اکاؤنٹس' (Family Accounts)** کھولیں۔\n2. ایک ہی والد / سرپرست کے تمام زیر تعلیم بچے ایک ہی خاندانی کھاتے میں خودکار یکجا ہوتے ہیں۔\n3. تمام بہن بھائیوں کی فیس کا **مشترکہ فیملی چالان** ایک کلک میں پرنٹ کریں۔\n4. خاندانی رعایت (Sibling Concession) کی ایڈجسٹمنٹ بھی خودکار ہو جاتی ہے!`;
      } else {
        text = `👨‍👩‍👧‍👦 **Family Accounts & Sibling Ledgers:**\n1. Open the **'Family Accounts'** tab.\n2. Automatically groups students by guardian CNIC / phone number.\n3. Generate a single consolidated **Family Fee Challan** for all siblings on one slip.\n4. Apply sibling discount policies seamlessly across family members!`;
      }

      return {
        detectedLang,
        text,
        actions: [{ label: isRoman ? '👨‍👩‍👧‍👦 Family Accounts Kholo' : respondInUrdu ? '👨‍👩‍👧‍👦 فیملی اکاؤنٹس کھولیں' : 'Open Family Accounts', tab: 'family_accounts' }],
      };
    }

    // 1F. HOW-TO: Accounts & Expenses Ledger / آمدن و خرچ کا کھاتہ
    if (
      q.includes('khata') ||
      q.includes('income') ||
      q.includes('expense') ||
      q.includes('kharach') ||
      q.includes('amdani') ||
      q.includes('ledger') ||
      q.includes('اکاؤنٹس') ||
      q.includes('آمدن') ||
      q.includes('خرچ') ||
      q.includes('کھاتہ')
    ) {
      let text = '';
      if (isRoman) {
        text = `📊 **School Accounts, Amdani Aur Kharajat Ka Khata:**\n1. **'Accounts'** tab par jayein.\n2. School ki tamam amdani (fee collection, donations, store sales) aur ikhrajat (utility bills, maintenance, stationery) darj karein.\n3. Daily cash book, ledger aur profit/loss summary real-time update hoti hai.\n4. Date filter lagakar kisi bhi maah ki financial statement print karein.`;
      } else if (respondInUrdu) {
        text = `📊 **اسکول اکاؤنٹس، آمدن اور اخراجات کا مکمل کھاتہ:**\n1. سائیڈ مینو سے **'اکاؤنٹس و مالیات' (Accounts)** کھولیں۔\n2. اسکول کی تمام آمدنی (فیس وصولی، عطیات، کینٹین و اسٹور فروخت) اور اخراجات (یوٹیلیٹی بلز، مرمت، اسٹیشنری) درج کریں۔\n3. روزانہ کیش بک، لیجر اور خالص بیلنس ریئل ٹائم اپڈیٹ ہوتا ہے۔\n4. کسی بھی تاریخ یا مہینے کی مالیاتی اسٹیٹمنٹ فوری پی ڈی ایف پرنٹ کر سکتے ہیں۔`;
      } else {
        text = `📊 **School Financial Accounts & General Ledger:**\n1. Open the **'Accounts'** tab.\n2. Record all school income (fees, store sales, grants) and operational expenses (utilities, supplies, maintenance).\n3. View real-time cash book, account balances, and net margin.\n4. Export and print monthly financial statements anytime.`;
      }

      return {
        detectedLang,
        text,
        actions: [{ label: isRoman ? '📊 Accounts Khata Kholo' : respondInUrdu ? '📊 اکاؤنٹس ماڈیول کھولیں' : 'Open Accounts', tab: 'accounts' }],
      };
    }

    // 2. HOW-TO: Fees & Bank Challan / فیس کیسے وصول کریں اور چالان پرنٹ کریں
    if (
      q.includes('fee') ||
      q.includes('فیس') ||
      q.includes('چالان') ||
      q.includes('challan') ||
      q.includes('بقایا') ||
      q.includes('arrears') ||
      q.includes('slip')
    ) {
      let text = '';
      if (isRoman) {
        text = `💰 **Fee Collection Aur 3-Copy Bank Challan Ka Tariqa:**\n1. **'Fees & Dues'** tab par jayein.\n2. Student ka naam ya admission roll number search karein.\n3. **'Collect Fee'** par click karein, payment amount enter karke save karein.\n4. **Print** dabayein — 3-copy official Bank Challan (School copy, Bank copy, Student copy) foran tayyar ho jayega!\n\n- Is Maah Ki Wasooli: **${formatCurrency(liveStats.monthlyFeeCollected)}**\n- Pending Dues: **${formatCurrency(liveStats.totalPendingFees)}**`;
      } else if (respondInUrdu) {
        text = `💰 **فیس چالان و وصولی کا مکمل طریقہ کار:**\n1. **'فیس و بقایا جات' (Fees)** ٹیب پر جائیں۔\n2. طالب علم کا نام یا ایڈمشن نمبر تلاش کریں۔\n3. **'فیس وصول کریں' (Collect Fee)** پر کلک کریں، رقم درج کریں اور محفوظ کریں۔\n4. 3 کاپی بینک چالان (اسکول کاپی، بینک کاپی، اسٹوڈنٹ کاپی) یا تھرمل رسید پرنٹ کرنے کے لیے پرنٹ بٹن دبائیں۔\n\n- اس ماہ کی وصول شدہ فیس: **${formatCurrency(liveStats.monthlyFeeCollected)}**\n- کل زیر التواء بقایا جات: **${formatCurrency(liveStats.totalPendingFees)}**`;
      } else {
        text = `💰 **Fee Collection & 3-Copy Bank Challan System:**\n1. Navigate to the **'Fees & Dues'** tab.\n2. Search by student name or roll number.\n3. Click **'Collect Fee'**, enter the payment amount, and save.\n4. Click **Print** to instantly generate the standard 3-copy Bank Challan (Student, Bank, School copies) or thermal slip.\n\n- Collected this Month: **${formatCurrency(liveStats.monthlyFeeCollected)}**\n- Pending Arrears: **${formatCurrency(liveStats.totalPendingFees)}**`;
      }

      return {
        detectedLang,
        text,
        metrics: [
          { label: isRoman ? 'Collected' : respondInUrdu ? 'فیس وصولی' : 'Collected', value: formatCurrency(liveStats.monthlyFeeCollected), color: 'text-emerald-400' },
          { label: isRoman ? 'Arrears' : respondInUrdu ? 'باقی بقایا' : 'Arrears', value: formatCurrency(liveStats.totalPendingFees), color: 'text-amber-400' },
        ],
        actions: [{ label: isRoman ? '💰 Fees Center Kholo' : respondInUrdu ? '💰 فیس کاؤنٹر کھولیں' : 'Open Fees Center', tab: 'fees' }],
      };
    }

    // 3. HOW-TO: Mark Attendance / حاضری کیسے لگائیں
    if (
      q.includes('hazri') ||
      q.includes('hazaari') ||
      q.includes('attendance') ||
      q.includes('حاضری') ||
      q.includes('حاضر') ||
      q.includes('غیر حاضر') ||
      q.includes('absent')
    ) {
      let text = '';
      if (isRoman) {
        text = `📋 **Daily Attendance Lagane Ka Tariqa:**\n1. **'Daily Attendance'** tab par jayein.\n2. Apni class aur section select karein.\n3. Har student ke samnay **Present (P)**, **Absent (A)** ya **Leave (L)** mark karein.\n4. Jaldi ke liye **'Mark All Present'** button dabayein.\n5. **Save** par click karein — absent students ki list foran parents SMS alert ke liye tayyar ho jayegi!\n\n- Aaj Ki Attendance Ratio: **${liveStats.attendanceRate}%**\n- Present: **${liveStats.presentCount}** | Absent: **${liveStats.absentCount}**`;
      } else if (respondInUrdu) {
        text = `📋 **روزانہ حاضری لگانے کا طریقہ کار:**\n1. سائیڈ مینو سے **'روزانہ حاضری' (Attendance)** منتخب کریں۔\n2. مطلوبہ کلاس یا سیکشن کا انتخاب کریں۔\n3. طلباء کے ناموں کے سامنے **حاضر (P)**، **غیر حاضر (A)** یا **رخصت (L)** مارک کریں۔\n4. 1-کلک میں تمام حاضر کرنے کے لیے **'سب حاضر (Mark All Present)'** دبائیں۔\n5. **'محفوظ کریں'** پر کلک کرتے ہی غیر حاضر طلباء کی لسٹ خودکار والدین کو SMS الرٹ کے لیے تیار ہو جائے گی!\n\n- آج کی اوسط حاضری شرح: **${liveStats.attendanceRate}%**\n- آج حاضر طلباء: **${liveStats.presentCount}** | غیر حاضر: **${liveStats.absentCount}**`;
      } else {
        text = `📋 **How to Mark Daily Attendance:**\n1. Go to the **'Daily Attendance'** tab.\n2. Select your grade/class section.\n3. Mark each student as **Present (P)**, **Absent (A)**, or **Leave (L)**.\n4. Use the 1-click **'Mark All Present'** button to speed up the register.\n5. Click **Save** — absent alerts can be dispatched to parents immediately!\n\n- Today Attendance Ratio: **${liveStats.attendanceRate}%**\n- Present: **${liveStats.presentCount}** | Absent: **${liveStats.absentCount}**`;
      }

      return {
        detectedLang,
        text,
        metrics: [
          { label: isRoman ? 'Attendance %' : respondInUrdu ? 'حاضری شرح' : 'Attendance %', value: `${liveStats.attendanceRate}%`, color: 'text-emerald-400' },
          { label: isRoman ? 'Present' : respondInUrdu ? 'حاضر' : 'Present', value: String(liveStats.presentCount), color: 'text-cyan-400' },
          { label: isRoman ? 'Absent' : respondInUrdu ? 'غیر حاضر' : 'Absent', value: String(liveStats.absentCount), color: 'text-rose-400' },
        ],
        actions: [{ label: isRoman ? '📋 Open Attendance' : respondInUrdu ? '📋 حاضری رجسٹر کھولیں' : 'Open Attendance', tab: 'attendance' }],
      };
    }

    // 4. HOW-TO: Quran Hifz Sabaq Diary / سبق ڈائری کیسے استعمال کریں
    if (
      q.includes('sabaq') ||
      q.includes('sabqi') ||
      q.includes('manzil') ||
      q.includes('hifz') ||
      q.includes('حفظ') ||
      q.includes('سبق') ||
      q.includes('منزل') ||
      q.includes('تجوید') ||
      q.includes('tajweed')
    ) {
      let text = '';
      if (isRoman) {
        text = `📖 **Daily Quran Hifz Sabaq Diary Ka Workflow:**\n1. **'Sabaq Diary / Hifz'** module kholein.\n2. Student ka naam select karein.\n3. Teeno columns darj karein:\n   - **Sabaq:** Naya sabaq (e.g. Para 2, Ruku 4, Ayah 1-10)\n   - **Sabqi:** Pichla aamokhta (e.g. Para 2 mukammal)\n   - **Manzil:** Pichle paron ki revision (e.g. Para 1)\n4. Tajweed grade (1 se 5 stars) select karke save karein. Parents portal par ye live dekh saktay hain!\n\n- Aaj Ke Sabaq: **${liveStats.hifzLessonsToday}** students\n- Average Tajweed: **${liveStats.avgTajweed} / 5 ⭐**`;
      } else if (respondInUrdu) {
        text = `📖 **روزانہ حفظ قرآن و سبق ڈائری کا طریقہ:**\n1. **'سبق ڈائری (Hifz Diary)'** ٹیب پر جائیں۔\n2. طالب علم کا نام منتخب کریں۔\n3. تینوں خانے پُر کریں:\n   - **سبق:** نیا سبق (مثال: پارہ 2، رکوع 4، آیات 1 تا 10)\n   - **سبقی:** پچھلا آموختہ (مثال: پارہ 2 مکمل)\n   - **منزل:** پچھلے پارے دہرائی (مثال: پارہ 1)\n4. تجوید گریڈ (1 تا 5 اسٹارز) درج کر کے محفوظ کریں۔ والدین پورٹل پر یہ ریکارڈ فوری نظر آتا ہے۔\n\n- آج کے مکمل شدہ اسباق: **${liveStats.hifzLessonsToday}** طلباء\n- اوسط تجوید معیار: **${liveStats.avgTajweed} / 5 ⭐**`;
      } else {
        text = `📖 **Daily Quran Hifz Sabaq Diary Workflow:**\n1. Open the **'Sabaq Diary / Hifz'** module.\n2. Select the student's name.\n3. Enter the 3 core memorization sections:\n   - **Sabaq:** New daily lesson (e.g. Surah Al-Baqarah Ayah 20-30)\n   - **Sabqi:** Recent revisions (e.g. Para 1 Quarter 2)\n   - **Manzil:** Past memorized revision (e.g. Para 1)\n4. Assign Tajweed Grade (1 to 5 Stars) and save. Parents can review this in real-time from their portal!`;
      }

      return {
        detectedLang,
        text,
        metrics: [
          { label: isRoman ? 'Lessons Today' : respondInUrdu ? 'آج کے اسباق' : 'Lessons Today', value: String(liveStats.hifzLessonsToday), color: 'text-emerald-400' },
          { label: isRoman ? 'Avg Tajweed' : respondInUrdu ? 'اوسط تجوید' : 'Avg Tajweed', value: `${liveStats.avgTajweed} ⭐`, color: 'text-amber-400' },
        ],
        actions: [{ label: isRoman ? '📖 Open Sabaq Diary' : respondInUrdu ? '📖 حفظ ڈائری کھولیں' : 'Open Sabaq Diary', tab: 'hifz' }],
      };
    }

    // 5. HOW-TO: Exam Marks & DMC Report Cards / امتحانی نمبرات اور رزلٹ کارڈ
    if (
      q.includes('exam') ||
      q.includes('marks') ||
      q.includes('result') ||
      q.includes('dmc') ||
      q.includes('امتحان') ||
      q.includes('نمبر') ||
      q.includes('رزلٹ') ||
      q.includes('کارڈ')
    ) {
      let text = '';
      if (isRoman) {
        text = `📝 **Exam Marks Entry Aur DMC Report Card Ka Tariqa:**\n1. Side menu se **'Exams & Results'** par jayein.\n2. Exam term select karein (Midterm, Annual ya Monthly Test).\n3. Class aur subjects ke marks enter karein.\n4. System khud percentage, grades (A+, A, B, C) aur rank compute karega.\n5. **'Print DMC Report Card'** par click karein — luxury academic DMC card tayyar ho jayega!`;
      } else if (respondInUrdu) {
        text = `📝 **امتحانی نمبرات درج کرنے اور رزلٹ کارڈ بنانے کا طریقہ:**\n1. سائیڈ مینو سے **'امتحانات و رزلٹس' (Exams)** منتخب کریں۔\n2. امتحانی ٹرم منتخب کریں (مثال: مڈ ٹرم، فائنل امتحان یا ماہانہ ٹیسٹ)۔\n3. کلاس اور مضمون کے نمبرات درج کریں۔\n4. سسٹم خودکار گریڈ (A+, A, B, C) اور کلاس پوزیشن کا حساب لگاتا ہے۔\n5. **'DMC / رزلٹ کارڈ پرنٹ کریں'** پر کلک کریں — خوبصورت گولڈ لکژری تعلیمی رزلٹ کارڈ پرنٹ کے لیے تیار ہو جائے گا!`
      } else {
        text = `📝 **Exam Marks Entry & DMC Report Card Generation:**\n1. Click **'Exams & Results'** from the sidebar.\n2. Select the examination term (e.g. Midterm, Annual Exams, Monthly Test).\n3. Enter the student oral and written marks.\n4. The system automatically computes percentages, grades (A+, A, B, C), and class ranks.\n5. Click **'Print DMC Report Card'** to produce luxury academic report cards with QR verification!`;
      }

      return {
        detectedLang,
        text,
        actions: [{ label: isRoman ? '📝 Open Exams Desk' : respondInUrdu ? '📝 امتحانات ماڈیول کھولیں' : 'Open Exams Desk', tab: 'exams' }],
      };
    }

    // 6. HOW-TO: Teacher Salaries / اساتذہ تنخواہیں
    if (
      q.includes('salary') ||
      q.includes('تنخواہ') ||
      q.includes('tanha') ||
      q.includes('tankhwah') ||
      q.includes('teacher') ||
      q.includes('استاد') ||
      q.includes('salaries')
    ) {
      let text = '';
      if (isRoman) {
        text = `💵 **Teachers Aur Faculty Ki Salary Disbursement Ka Tariqa:**\n1. **'Teachers Directory'** ya **'Salaries'** par jayein.\n2. Teacher ka naam, basic salary, allowances aur deductions review karein.\n3. **'Pay Salary'** par click karein — cash ya direct bank transfer record ho jayega.\n4. Signed official salary pay slip voucher print karein.\n\n- Total Faculty Members: **${liveStats.totalTeachers}** teachers`;
      } else if (respondInUrdu) {
        text = `💵 **اساتذہ کی تنخواہوں کی ادائیگی کا طریقہ:**\n1. سائیڈ مینو سے **'اساتذہ و فیکلٹی' (Teachers)** یا **'تنخواہیں' (Salaries)** کھولیں۔\n2. استاد کا نام، بنیادی تنخواہ، الاؤنسز یا کٹوتیوں کی تفصیل درج کریں۔\n3. **'تنخواہ ادا کریں' (Pay Salary)** دبائیں۔ رقم نقد یا بینک اکاؤنٹ میں ریکارڈ ہو جائے گی۔\n4. باضابطہ تصدیقی سیلری پے سلپ (Salary Voucher) پرنٹ کر سکتے ہیں۔\n\n- کل رجسٹرڈ اساتذہ: **${liveStats.totalTeachers}** فیکلٹی ممبرز`;
      } else {
        text = `💵 **Faculty & Teacher Salary Management:**\n1. Navigate to **'Teachers Directory'** or **'Salaries'**.\n2. Review base salary, allowances, and deductions.\n3. Click **'Process Payment'** to disburse via cash or direct bank transfer.\n4. Click **Print Pay Slip** for signed official voucher documentation.\n\n- Total Faculty Members: **${liveStats.totalTeachers}** teachers`;
      }

      return {
        detectedLang,
        text,
        actions: [{ label: isRoman ? '💵 Open Salaries Desk' : respondInUrdu ? '💵 تنخواہیں شیٹ کھولیں' : 'Open Salaries Desk', tab: 'salaries' }],
      };
    }

    // 7. HOW-TO: Backup & Security / بیک اپ اور بحالی
    if (
      q.includes('backup') ||
      q.includes('restore') ||
      q.includes('بیک اپ') ||
      q.includes('بحالی') ||
      q.includes('security') ||
      q.includes('محفوظ') ||
      q.includes('save data')
    ) {
      let text = '';
      if (isRoman) {
        text = `💾 **Database Backup Aur Data Recovery Ka Tariqa:**\n1. Side menu se **'Settings'** par jayein.\n2. Green button **'Export Database Backup'** par click karein.\n3. Complete school database (students, attendance, fees, ledgers) encrypted JSON file mein foran download ho jayega.\n4. Is file ko USB drive ya Google Drive par mehfooz kar lein!`;
      } else if (respondInUrdu) {
        text = `💾 **ڈیٹا بیس بیک اپ اور ڈیٹا محفوظ کرنے کا طریقہ:**\n1. سائیڈ مینو سے **'سسٹم ترتیبات' (Settings)** پر جائیں۔\n2. **'بیک اپ و ڈیٹا ایکسپورٹ' (Export Backup)** کے سبز بٹن پر کلک کریں۔\n3. مکمل اسکول کا ڈیٹا بیس (طلباء، فیس، حاضری، اکاؤنٹس) محفوظ JSON فائل میں فوراً ڈاؤن لوڈ ہو جائے گا۔\n4. یہ فائل کسی بھی یو ایس بی (USB) یا کلاؤڈ گوگل ڈرائیو میں محفوظ کر لیں۔ ڈیٹا ہمیشہ 100% محفوظ رہے گا!`;
      } else {
        text = `💾 **Database Backup & Disaster Recovery Guide:**\n1. Open the **'Settings'** tab from the sidebar.\n2. Click the green **'Export Database Backup'** button.\n3. The system packs the entire database (students, attendance, fees, ledgers) into an encrypted JSON file and downloads it instantly.\n4. Store this file on a secure USB drive or Google Drive for complete safety!`;
      }

      return {
        detectedLang,
        text,
        actions: [{ label: isRoman ? '⚙️ Open Settings' : respondInUrdu ? '⚙️ ترتیبات و بیک اپ کھولیں' : 'Open Settings', tab: 'settings' }],
      };
    }

    // 8. HOW-TO: Switch Role / پورٹل سوئچنگ
    if (
      q.includes('switch') ||
      q.includes('سوئچ') ||
      q.includes('تبدیل') ||
      q.includes('teacher portal') ||
      q.includes('admin portal') ||
      q.includes('student portal') ||
      q.includes('password')
    ) {
      let text = '';
      if (isRoman) {
        text = `🔒 **Secure Portal Role Switching:**\n- Sidebar ke top par role capsule mein **'Switch Role'** button dabayein.\n- Security compliance ke liye Admin aur Teacher ke darmiyan switch karne par authorized password zaroori hai.`;
      } else if (respondInUrdu) {
        text = `🔒 **پورٹل سوئچنگ (ایڈمن، ٹیچر اور اسٹوڈنٹ پورٹل):**\n- سائیڈ بار کے اوپر موجود رول کیپسول میں **'سوئچ پورٹل'** کا بٹن دبائیں۔\n- سیکیورٹی کے پیش نظر، ایڈمن اور ٹیچر پورٹل کے درمیان سوئچنگ کے لیے پاس ورڈ تصدیق لازمی ہے۔\n- اس سے غیر مجاز افراد حساس فنانس اور فیس ڈیٹا تک نہیں پہنچ سکتے۔`;
      } else {
        text = `🔒 **Secure Role Switching:**\n- Click the **'Switch Role'** button in the sidebar role capsule.\n- For security compliance, entering the authorized role password is required to switch between Admin and Teacher portals.\n- This guarantees that students and unauthorized visitors cannot access financial records.`;
      }

      return {
        detectedLang,
        text,
      };
    }

    // Default Intelligence
    const schoolDisplayName = settings?.schoolNameEn || settings?.madrasaNameEn || 'School & University Cloud ERP';
    const schoolDisplayNameUr = settings?.schoolNameUr || settings?.madrasaNameUr || 'اسکول و یونیورسٹی ای آر پی';

    let defaultText = '';
    if (isRoman) {
      defaultText = `Maine aapka sawal analyze karliya hai. **${schoolDisplayName}** ka ERP system real-time operational hai.\n\nAap mujhse admissions, daily attendance ratios, fee collections, academic progress diary, teacher payroll ya exams ke baray mein Roman Urdu, Urdu ya English mein pooch saktay hain!`;
    } else if (respondInUrdu) {
      defaultText = `میں نے آپ کے سوال کا تجزیہ کیا ہے۔ **${schoolDisplayNameUr}** کا ای آر پی سسٹم ریئل ٹائم کام کر رہا ہے۔\n\nآپ مجھ سے طلباء کے داخلے، حاضری تناسب، فیس چالان، روزانہ تعلیمی ڈائری، اساتذہ تنخواہیں، امتحانات یا بیک اپ کا طریقہ پوچھ سکتے ہیں!`;
    } else {
      defaultText = `I have analyzed your query. **${schoolDisplayName}** ERP is fully operational.\n\nYou can ask about admissions, daily attendance ratios, fee collections, daily academic diary, teacher payroll, or exams!`;
    }

    return {
      detectedLang,
      text: defaultText,
      isFallback: true,
      actions: [
        { label: isRoman ? '📊 Dashboard' : respondInUrdu ? '📊 ڈیش بورڈ' : 'Dashboard', tab: 'dashboard' },
        { label: isRoman ? '🎓 Students List' : respondInUrdu ? '🎓 طلباء لسٹ' : 'Students', tab: 'students' },
        { label: isRoman ? '💰 Fees' : respondInUrdu ? '💰 فیس چالان' : 'Fees', tab: 'fees' },
      ],
    };
  };

  const handleSend = async (userText?: string) => {
    const textToSend = userText || input;
    if (!textToSend.trim()) return;

    unlockSaasAudio();

    if (textToSend === '__OPEN_BULK_ENTRY__') {
      setShowKeySettings(false);
      setShowVoiceSettings(false);
      setShowBulkPasteModal(true);
      return;
    }

    // Close overlays cleanly so chat messages & live result are immediately visible
    setShowKeySettings(false);
    setShowVoiceSettings(false);
    setShowBulkPasteModal(false);

    const detectedLang = detectLanguage(textToSend);

    const userMsg: Message = {
      id: `usr_${Date.now()}`,
      role: 'user',
      text: textToSend,
      detectedLang,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const historySnap = messages.slice(-6).map((m) => ({ role: m.role, text: m.text }));
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    const localData = generateAIResponse(textToSend);
    const shouldUseCloud =
      (!localData.isAgentAction && (localData as any).isFallback) || isNewsOrResearchPrompt(textToSend);

    let finalResponse: Partial<Message> & { text: string; detectedLang?: 'ur' | 'en' | 'roman' } = localData;
    if (shouldUseCloud) {
      const cloudRes = await askSaasCloudCopilot({
        product: 'school',
        prompt: textToSend,
        history: historySnap,
        userRole: currentUser?.role || 'admin',
        agentPersona,
        languageMode: voiceLangPreference,
        voiceEmotion,
        voiceProfile,
        liveContext: {
          schoolName: settings?.schoolNameEn || settings?.madrasaNameEn || 'School Portal',
          totalStudents: liveStats.totalStudents,
          attendanceRate: `${liveStats.attendanceRate}%`,
          presentToday: liveStats.presentCount,
          absentToday: liveStats.absentCount,
          monthlyFeeCollected: liveStats.monthlyFeeCollected,
          pendingFees: liveStats.totalPendingFees,
          totalTeachers: liveStats.totalTeachers,
        },
      });
      if (cloudRes && cloudRes.reply) {
        if (cloudRes.mood) setAiMood(cloudRes.mood);
        let replyText = cloudRes.reply;
        let executedCloudAction = false;
        let actionButtons: { label: string; tab: string }[] | undefined = localData.actions;
        const act = cloudRes.action;

        if (act && typeof act === 'object' && act.type) {
          if (act.type === 'navigate' && act.tab && onNavigateTab) {
            onNavigateTab(String(act.tab));
            executedCloudAction = true;
            actionButtons = [{ label: `🚀 Open ${String(act.tab)}`, tab: String(act.tab) }];
          } else if (act.type === 'add_student' && act.fullName) {
            const classes = dataService.getClasses();
            const wantClass = String(act.className || 'Class 1').toLowerCase();
            const matchedClass =
              classes.find((c) => c.name.toLowerCase().includes(wantClass) || wantClass.includes(c.name.toLowerCase())) ||
              classes[0];
            const feeNum = Number(String(act.monthlyFee || '2000').replace(/[^0-9.]/g, '')) || 2000;
            const created = dataService.addStudent({
              admissionNo: act.admissionNo ? String(act.admissionNo) : `ADM-${Math.floor(1000 + Math.random() * 9000)}`,
              fullName: String(act.fullName).trim(),
              fatherName: !act.fatherName || /^[?.…\-]+$/.test(String(act.fatherName).trim()) ? 'Guardian' : String(act.fatherName).trim(),
              classId: matchedClass ? matchedClass.id : 1,
              className: matchedClass ? matchedClass.name : String(act.className || 'Class 1'),
              rollNumber: act.rollNo ? String(act.rollNo).trim() : undefined,
              phone: act.phone ? String(act.phone).trim() : '0300-0000000',
              monthlyFee: feeNum,
              feeConcessionPct: 0,
              admissionDate: new Date().toISOString().split('T')[0],
              status: 'New',
              gender: 'Male',
              notes: act.email ? `Email: ${String(act.email).trim()}` : undefined,
            });
            window.dispatchEvent(new Event('madrasa_db_ready'));
            setStatsTick((t) => t + 1);
            executedCloudAction = true;
            replyText = `${replyText}\n\n✅ **Database Verified Saved:** **${created.fullName}** (${created.admissionNo}) — ${created.className || 'Class 1'}`;
            actionButtons = [
              { label: '🎓 Students List Mein Dekhein', tab: 'students' },
              { label: '💰 Fees Ledger', tab: 'fees' },
            ];
          } else if (act.type === 'update_student_fee' && act.fullName && act.monthlyFee) {
            const students = dataService.getStudents();
            const target = students.find((s) =>
              s.fullName.toLowerCase().includes(String(act.fullName).toLowerCase().trim())
            );
            const feeNum = Number(String(act.monthlyFee).replace(/[^0-9.]/g, '')) || 0;
            if (target && feeNum > 0) {
              dataService.updateStudent(target.id, { monthlyFee: feeNum });
              window.dispatchEvent(new Event('madrasa_db_ready'));
              setStatsTick((t) => t + 1);
              executedCloudAction = true;
              replyText = `${replyText}\n\n✅ **Database Updated:** **${target.fullName}** fee set to Rs. ${feeNum}.`;
              actionButtons = [{ label: '🎓 Students List Mein Dekhein', tab: 'students' }];
            }
          } else if (act.type === 'collect_fee' && act.fullName) {
            const students = dataService.getStudents();
            const target = students.find((s) =>
              s.fullName.toLowerCase().includes(String(act.fullName).toLowerCase().trim())
            );
            const amount = Number(String(act.amount || target?.monthlyFee || 2000).replace(/[^0-9.]/g, '')) || 2000;
            const now = new Date();
            const savedFee = dataService.addFee({
              studentId: target?.id || 0,
              studentName: target ? target.fullName : String(act.fullName).trim(),
              admissionNo: target?.admissionNo || `ADM-${Math.floor(1000 + Math.random() * 9000)}`,
              periodYear: now.getFullYear(),
              periodMonth: now.getMonth() + 1,
              monthlyFee: target?.monthlyFee || amount,
              concessionPct: target?.feeConcessionPct || 0,
              amountPaid: amount,
              paymentDate: now.toISOString().split('T')[0],
              paymentMethod: 'Cash',
              receiptNo: `FEE-${Date.now().toString().slice(-6)}`,
              notes: String(act.month || 'Monthly Tuition Fee'),
            });
            window.dispatchEvent(new Event('madrasa_db_ready'));
            setStatsTick((t) => t + 1);
            executedCloudAction = true;
            replyText = `${replyText}\n\n✅ **Fee Receipt Saved:** **${savedFee.studentName}** — **Rs. ${savedFee.amountPaid}** (${savedFee.receiptNo}).`;
            actionButtons = [{ label: '💰 View Fees Ledger', tab: 'fees' }];
          } else if (act.type === 'mark_attendance') {
            const classes = dataService.getClasses();
            const wantClass = String(act.className || '').toLowerCase().trim();
            const matchedClass = wantClass
              ? classes.find((c) => c.name.toLowerCase().includes(wantClass) || wantClass.includes(c.name.toLowerCase()))
              : undefined;
            const allStudents = dataService.getStudents();
            const wantStudent = String(act.studentName || '').toLowerCase().trim();
            const statusVal = (['Present', 'Absent', 'Late', 'Leave'].includes(String(act.status || '')) ? String(act.status) : 'Present') as 'Present' | 'Absent' | 'Late' | 'Leave';
            const targets = wantStudent
              ? allStudents.filter((s) => s.fullName.toLowerCase().includes(wantStudent))
              : matchedClass
                ? allStudents.filter((s) => s.classId === matchedClass.id)
                : allStudents;
            if (targets.length > 0) {
              const today = new Date().toISOString().split('T')[0];
              dataService.saveAttendance(
                targets.map((s) => ({
                  id: 0,
                  studentId: s.id,
                  classId: s.classId || matchedClass?.id || 1,
                  date: today,
                  status: statusVal,
                  markedBy: currentUser?.id,
                  markedByName: currentUser?.fullName || 'AI Copilot',
                }))
              );
              window.dispatchEvent(new Event('madrasa_db_ready'));
              setStatsTick((t) => t + 1);
              executedCloudAction = true;
              replyText = `${replyText}\n\n✅ **Attendance Saved:** Marked **${targets.length}** student(s) as **${statusVal}** for today.`;
              actionButtons = [{ label: '📋 View Attendance Register', tab: 'attendance' }];
            }
          } else if (act.type === 'add_teacher' && act.fullName) {
            const salaryNum = Number(String(act.salary || '25000').replace(/[^0-9.]/g, '')) || 25000;
            const tCreated = dataService.addTeacher({
              userId: 0,
              employeeNo: `TCH-${Math.floor(1000 + Math.random() * 9000)}`,
              fullName: String(act.fullName).trim(),
              designation: String(act.subject || 'Teacher').trim(),
              subjectSpecialty: String(act.subject || 'General').trim(),
              joiningDate: new Date().toISOString().split('T')[0],
              monthlySalary: salaryNum,
              phone: act.phone ? String(act.phone).trim() : '0300-0000000',
              status: 'Active',
            });
            window.dispatchEvent(new Event('madrasa_db_ready'));
            setStatsTick((t) => t + 1);
            executedCloudAction = true;
            replyText = `${replyText}\n\n✅ **Teacher Added:** **${tCreated.fullName}** (${tCreated.employeeNo}) — Salary Rs. ${tCreated.monthlySalary}.`;
            actionButtons = [{ label: '👨‍🏫 Open Teachers Hub', tab: 'teachers' }];
          } else if (act.type === 'delete_student' && act.fullName) {
            const students = dataService.getStudents();
            const target = students.find((s) =>
              s.fullName.toLowerCase().includes(String(act.fullName).toLowerCase().trim())
            );
            if (target) {
              dataService.deleteStudent(target.id);
              window.dispatchEvent(new Event('madrasa_db_ready'));
              setStatsTick((t) => t + 1);
              executedCloudAction = true;
              replyText = `${replyText}\n\n🗑️ **Student Removed:** **${target.fullName}** (${target.admissionNo}) deleted from directory.`;
              actionButtons = [{ label: '🎓 Open Students Directory', tab: 'students' }];
            }
          } else if (act.type === 'add_expense' && act.amount) {
            const amt = Number(String(act.amount).replace(/[^0-9.]/g, '')) || 0;
            if (amt > 0) {
              dataService.addTransaction({
                type: 'Expense',
                category: 'Campus Expense',
                amount: amt,
                date: new Date().toISOString().split('T')[0],
                description: String(act.title || 'School Expense').trim(),
              });
              window.dispatchEvent(new Event('madrasa_db_ready'));
              setStatsTick((t) => t + 1);
              executedCloudAction = true;
              replyText = `${replyText}\n\n✅ **Expense Saved:** Rs. ${amt} (${String(act.title || 'Campus Expense')}).`;
              actionButtons = [{ label: '📒 View Accounts', tab: 'accounts' }];
            }
          } else if (act.type === 'add_store_product' && act.name) {
            dataService.saveStoreProduct({
              id: `prod_${Date.now()}`,
              name: String(act.name).trim(),
              category: (act.category as StoreProduct['category']) || 'Books',
              barcode: `SCH${Math.floor(100000 + Math.random() * 900000)}`,
              salePrice: Number(act.price) || 100,
              costPrice: Math.round((Number(act.price) || 100) * 0.8),
              stockQty: Number(act.stock) || 20,
            });
            window.dispatchEvent(new Event('madrasa_db_ready'));
            setStatsTick((t) => t + 1);
            executedCloudAction = true;
            actionButtons = [{ label: '🏬 Open Campus Store', tab: 'store' }];
          }
        }

        // Strict honesty safeguard: if AI text claimed a write succeeded without any <action>, surface real UI link instead of letting a false confirmation stand
        if (
          !executedCloudAction &&
          /(?:record has been added|has been added to|entry has been saved|dakhla.*save|add kar diya|shamil kar diya|record.*add ho gaya)/i.test(
            replyText
          )
        ) {
          replyText = `${replyText}\n\n⚠️ *Note: Database mein direct save confirm karne ke liye **"+ New Admission"** ya ek line mein details bhejein (e.g. \`Add student: Ahmed Khan, class 1, fee 2000\`).*`;
          actionButtons = [{ label: '🎓 Open Students Admission', tab: 'students' }];
        }

        const cloudDetected: 'ur' | 'en' | 'roman' =
          /[\u0600-\u06FF]/.test(replyText) ? 'ur' : cloudRes.languageMode === 'roman_urdu' || detectQueryLang(replyText) === 'roman_urdu' ? 'roman' : 'en';
        finalResponse = {
          detectedLang: cloudDetected,
          text: replyText,
          speechText: cloudRes.speechText,
          emotionHint: cloudRes.emotionHint,
          mood: cloudRes.mood,
          isAgentAction: executedCloudAction,
          actions: actionButtons,
        };
      }
    }

    const assistantMsg: Message = {
      id: `ai_${Date.now()}`,
      role: 'assistant',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      ...finalResponse,
    };

    setMessages((prev) => [...prev, assistantMsg]);
    setLoading(false);
    if (localData.isAgentAction) {
      setStatsTick((t) => t + 1);
    }
    speakText(assistantMsg.speechText || assistantMsg.text, assistantMsg.detectedLang, assistantMsg.emotionHint);
  };

  const quickPrompts = useMemo(() => {
    const role = currentUser?.role || 'admin';
    if (role === 'student') {
      return [
        { label: isUrduBase ? '📅 میرا ٹائم ٹیبل' : '📅 My Timetable', query: 'mera timetable batao' },
        { label: isUrduBase ? '📝 امتحانی رزلٹ کارڈ' : '📝 Exam Result Card', query: 'mera exam result aur marks' },
        { label: isUrduBase ? '📖 حفظ سبق ڈائری' : '📖 Sabaq Diary', query: 'aaj ka sabaq aur manzil' },
        { label: isUrduBase ? '💰 فیس بقایا' : '💰 Fee Dues', query: 'meri fees ki tafseelat' },
      ];
    }
    if (role === 'teacher') {
      return [
        { label: isUrduBase ? '📋 کلاس حاضری لگائیں' : '📋 Mark Attendance', query: 'hazaari lagane ka tareeqa' },
        { label: isUrduBase ? '📖 سبق ڈائری درج کریں' : '📖 Sabaq Diary', query: 'sabaq diary kaise darj karein' },
        { label: isUrduBase ? '📝 امتحانی نمبرات' : '📝 Enter Marks', query: 'exam marks entry' },
        { label: isUrduBase ? '💵 میری تنخواہ سلپ' : '💵 Salary Slip', query: 'teacher salary slip' },
      ];
    }
    return [
      { label: isUrduBase ? '📋 لسٹ داخلہ (Bulk AI Entry)' : '📋 Paste Bulk Students List', query: '__OPEN_BULK_ENTRY__' },
      { label: isUrduBase ? '📰 آج کی خبریں و بریفنگ' : '📰 Live News & Briefing', query: 'Aaj ki Pakistan, Business aur Education news sunao' },
      { label: isUrduBase ? '➕ طالب علم ایڈ کریں (AI Add)' : '➕ Add Student', query: 'Add student: Hamza Tariq, father Tariq Khan, class 5th, fee 2500' },
      { label: isUrduBase ? '✏️ حمزہ کی فیس 3000 کرو (AI Edit)' : '✏️ Update Hamza Fee', query: 'Hamza Tariq ki fee 3000 kardo' },
      { label: isUrduBase ? '📦 اسٹور آئٹم شامل کریں (AI Store)' : '📦 Add Store Item', query: 'Add store item: English Book Grade 5, price 350, stock 60' },
      { label: isUrduBase ? '🎓 نیا داخلہ کیسے کریں؟' : '🎓 How to Admit Student', query: 'naya dakhla kaise karein' },
      { label: isUrduBase ? '💰 فیس چالان پرنٹنگ' : '💰 Fee Challan Printing', query: 'fees challan kaise print karein' },
      { label: isUrduBase ? '📋 آج کی حاضری شرح' : "📋 Today's Attendance", query: 'aaj ki hazri aur absentees' },
      { label: isUrduBase ? '📖 قرآن حفظ ڈائری' : '📖 Quran Sabaq Diary', query: 'hifz sabaq diary' },
      { label: isUrduBase ? '💾 بیک اپ کیسے لیں؟' : '💾 How to Backup', query: 'database backup kaise karein' },
    ];
  }, [currentUser?.role, isUrduBase]);

  // Draggable floating robot button like Shopigo
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const s = localStorage.getItem('school_ai_drag_pos');
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  });
  const curPosRef = useRef<{ x: number; y: number }>(dragPos || { x: 0, y: 0 });
  const dragStartRef = useRef<{ startX: number; startY: number; left: number; top: number; hasMoved: boolean }>({
    startX: 0,
    startY: 0,
    left: 0,
    top: 0,
    hasMoved: false,
  });

  const onDragStart = (e: React.MouseEvent | React.TouchEvent) => {
    const isTouch = 'touches' in e;
    const cx = isTouch ? (e as React.TouchEvent).touches[0].clientX : (e as React.MouseEvent).clientX;
    const cy = isTouch ? (e as React.TouchEvent).touches[0].clientY : (e as React.MouseEvent).clientY;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    dragStartRef.current = {
      startX: cx,
      startY: cy,
      left: rect.left,
      top: rect.top,
      hasMoved: false,
    };

    const onMove = (me: MouseEvent | TouchEvent) => {
      const isMoveTouch = 'touches' in me;
      const mx = isMoveTouch ? (me as TouchEvent).touches[0].clientX : (me as MouseEvent).clientX;
      const my = isMoveTouch ? (me as TouchEvent).touches[0].clientY : (me as MouseEvent).clientY;
      const dx = mx - dragStartRef.current.startX;
      const dy = my - dragStartRef.current.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        dragStartRef.current.hasMoved = true;
        const newX = Math.max(12, Math.min(window.innerWidth - 64, dragStartRef.current.left + dx));
        const newY = Math.max(12, Math.min(window.innerHeight - 64, dragStartRef.current.top + dy));
        curPosRef.current = { x: newX, y: newY };
        setDragPos({ x: newX, y: newY });
      }
    };

    const onEnd = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      if (dragStartRef.current.hasMoved) {
        try {
          localStorage.setItem('school_ai_drag_pos', JSON.stringify(curPosRef.current));
        } catch {}
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);
    window.addEventListener('touchmove', onMove);
    window.addEventListener('touchend', onEnd);
  };

  // Check role permissions: if disabled by admin, return null
  if (settings?.enableAiAssistant === false) return null;
  if (currentUser?.role === 'student' && settings?.aiRoleAccessStudent === false) return null;
  if (currentUser?.role === 'teacher' && settings?.aiRoleAccessTeacher === false) return null;
  if (currentUser?.role === 'admin' && settings?.aiRoleAccessAdmin === false) return null;

  return (
    <>
      {/* Universal Floating Draggable Robot AI Launcher */}
      <div
        style={dragPos ? { position: 'fixed', left: `${dragPos.x}px`, top: `${dragPos.y}px`, zIndex: 60 } : undefined}
        className={`z-50 select-none touch-none ${!dragPos ? 'fixed bottom-24 md:bottom-6 end-4 sm:end-6' : ''}`}
      >
        <button
          type="button"
          onMouseDown={onDragStart}
          onTouchStart={onDragStart}
          onClick={(e) => {
            if (dragStartRef.current.hasMoved) {
              e.preventDefault();
              e.stopPropagation();
              return;
            }
            setIsOpen((prev) => !prev);
          }}
          className={`relative w-12 h-12 rounded-full text-white shadow-2xl border-2 transition-transform duration-200 hover:scale-110 active:scale-95 cursor-grab active:cursor-grabbing flex items-center justify-center backdrop-blur-md ${
            isOpen
              ? 'bg-amber-500 border-amber-300 ring-4 ring-amber-400/40 shadow-amber-500/50'
              : 'bg-gradient-to-tr from-blue-600 via-indigo-600 to-emerald-600 border-white/40 shadow-blue-500/40'
          }`}
          title={isUrduBase ? 'اسکول AI روبوٹ (ڈریگ کر کے کہیں بھی لے جائیں / کلک کریں)' : 'Smart AI Copilot (Drag to reposition / Click to open)'}
          aria-label="AI Assistant"
        >
          <span className="text-2xl leading-none select-none">🤖</span>
          <span className="flex h-2.5 w-2.5 absolute top-0 end-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 border border-white" />
          </span>
        </button>
      </div>

      {/* Floating Popup Window / Slide Drawer */}
      {isOpen && (
        <div
          className={`fixed z-50 transition-all duration-300 flex flex-col bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-2xl overflow-hidden backdrop-blur-2xl ${
            displayMode === 'drawer'
              ? 'inset-y-0 end-0 w-full sm:w-[460px] border-s'
              : 'bottom-20 lg:bottom-22 end-4 sm:end-6 w-[94vw] sm:w-[440px] max-h-[82vh] h-[640px] rounded-3xl'
          }`}
        >
          {/* Header Bar */}
          <div className="px-4 py-3.5 bg-gradient-to-r from-emerald-700 via-teal-700 to-stone-900 text-white flex items-center justify-between shrink-0 shadow-md">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-white/15 backdrop-blur-md flex items-center justify-center text-emerald-200 border border-white/20">
                <Bot className="w-5 h-5 text-emerald-300" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-extrabold text-sm tracking-tight">
                    {currentUser?.role === 'student'
                      ? 'Student AI Tutor'
                      : currentUser?.role === 'teacher'
                      ? 'Teacher Desk AI'
                      : 'School AI Master Copilot'}
                  </h3>
                  <span className="px-1.5 py-0.5 text-[9px] font-bold rounded-md bg-emerald-400/20 text-emerald-200 border border-emerald-300/30 capitalize">
                    Cloud AI · {aiMood}
                  </span>
                </div>
                <p className="text-[11px] text-emerald-100/90 font-medium">
                  {isUrduBase
                    ? 'اردو و انگلش صوتی معاون • تمام ماڈیولز کی معلومات'
                    : 'Bilingual Voice Copilot • Full ERP Operational Knowledge'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {/* Male / Female Expressive Persona Toggle */}
              <button
                type="button"
                onClick={() => {
                  const nextP = agentPersona === 'female' ? 'male' : 'female';
                  setAgentPersona(nextP);
                  saveAgentPersonaLocal('school', nextP);
                  void saveSaasAiSettings('school', { preferences: { agentPersona: nextP } });
                }}
                className="px-2 py-1 rounded-lg bg-emerald-950/40 hover:bg-emerald-950/70 text-emerald-100 text-[10px] font-bold transition border border-emerald-400/30 cursor-pointer"
                title="Switch Agent Voice Persona: MIRA (Female) / APEX (Male)"
              >
                {agentPersona === 'male' ? '👨 APEX' : '👩 MIRA'}
              </button>

              {/* Quick Speech Lang Cycle */}
              <button
                type="button"
                onClick={() => {
                  const order: SaasLanguageMode[] = ['auto', 'roman_urdu', 'en', 'urdu'];
                  const next = order[(order.indexOf(voiceLangPreference) + 1) % order.length];
                  setVoiceLangPreference(next);
                  saveLanguageModeLocal('school', next);
                  void saveSaasAiSettings('school', { preferences: { languageMode: next } });
                }}
                className="px-2 py-1 rounded-lg bg-emerald-950/40 hover:bg-emerald-950/70 text-emerald-200 text-[10px] font-mono font-bold transition border border-emerald-400/30 cursor-pointer"
                title="Language Mode: Auto / Roman Urdu / English / Urdu"
              >
                🎙️ {voiceLangPreference === 'auto' ? 'Auto' : voiceLangPreference === 'roman_urdu' ? 'Roman' : voiceLangPreference === 'urdu' ? 'اردو' : 'EN'}
              </button>

              {/* Cloud AI Keys Settings Button */}
              <button
                type="button"
                onClick={() => {
                  setShowKeySettings(!showKeySettings);
                  setShowVoiceSettings(false);
                }}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  showKeySettings ? 'bg-amber-400 text-stone-900 font-bold' : 'hover:bg-white/10 text-emerald-200'
                }`}
                title="AI API Keys & Cloud Brain Settings"
              >
                <KeyRound className="w-4 h-4" />
              </button>

              {/* Voice Settings Panel Toggle */}
              <button
                type="button"
                onClick={() => setShowVoiceSettings(!showVoiceSettings)}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  showVoiceSettings ? 'bg-emerald-400 text-stone-900 font-bold' : 'hover:bg-white/10 text-emerald-200'
                }`}
                title={isUrduBase ? 'صوتی آواز کی ترتیبات (Voice Settings)' : 'Voice & Language Settings'}
              >
                <Sliders className="w-4 h-4" />
              </button>

              {/* TTS Toggle */}
              <button
                type="button"
                onClick={() => {
                  const nextState = !ttsEnabled;
                  setTtsEnabled(nextState);
                  if (nextState) {
                    speakText(
                      agentPersona === 'male'
                        ? '[warm, confident] Voice output activated hai! Main APEX hoon.'
                        : '[warm, delighted] Voice output activated hai! Main MIRA hoon.',
                      undefined,
                      'delighted',
                      true
                    );
                  } else {
                    stopSaasNeuralVoice();
                  }
                }}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  ttsEnabled ? 'bg-amber-400 text-stone-900 font-bold' : 'hover:bg-white/10 text-emerald-200'
                }`}
                title={ttsEnabled ? 'آواز بند کریں (Mute Speech)' : 'بول کر جواب سنائے (Enable Voice)'}
              >
                {ttsEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>

              {/* Display Mode Toggle */}
              <button
                type="button"
                onClick={() => setDisplayMode(displayMode === 'popup' ? 'drawer' : 'popup')}
                className="p-1.5 rounded-lg hover:bg-white/10 text-emerald-200 transition-colors cursor-pointer hidden sm:block"
                title={displayMode === 'popup' ? 'سائیڈ پینل بنائیں (Drawer Mode)' : 'پاپ اپ موڈ (Popup Mode)'}
              >
                {displayMode === 'popup' ? <Maximize2 className="w-4 h-4" /> : <Minimize2 className="w-4 h-4" />}
              </button>

              {/* Close Button */}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/20 text-white transition-colors cursor-pointer"
                title="بند کریں (Close)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Cloud AI API Keys Panel */}
          {showKeySettings && (
            <CloudAiKeyPanel
              product="school"
              isUrdu={isUrduBase}
              onClose={() => setShowKeySettings(false)}
              onSaved={(saved) => {
                if (saved.preferences?.agentPersona) setAgentPersona(saved.preferences.agentPersona);
                if (saved.preferences?.languageMode) setVoiceLangPreference(saved.preferences.languageMode);
                if (saved.preferences?.voiceEmotion) setVoiceEmotion(saved.preferences.voiceEmotion);
                if (saved.preferences?.voiceProfile !== undefined) setVoiceProfile(saved.preferences.voiceProfile || '');
              }}
            />
          )}

          {/* Collapsible Voice & Language Customizer Panel */}
          {showVoiceSettings && (
            <div className="p-3 bg-stone-100 dark:bg-stone-800 border-b border-stone-200 dark:border-stone-700 text-xs space-y-2.5 animate-in slide-in-from-top duration-200">
              <div className="flex items-center justify-between font-bold text-stone-800 dark:text-stone-200">
                <span className="flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-emerald-600" />
                  {isUrduBase ? 'صوتی آواز و انٹیلی جنس ترتیبات' : 'AI Voice & Speech Controls'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowVoiceSettings(false)}
                  className="text-stone-400 hover:text-stone-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-stone-600 dark:text-stone-400 mb-1">
                    {isUrduBase ? 'زبان موڈ' : 'Language Mode'}
                  </label>
                  <select
                    value={voiceLangPreference}
                    onChange={(e) => {
                      const lm = e.target.value as SaasLanguageMode;
                      setVoiceLangPreference(lm);
                      saveLanguageModeLocal('school', lm);
                      void saveSaasAiSettings('school', { preferences: { languageMode: lm } });
                    }}
                    className="w-full p-1.5 text-[11px] rounded-lg bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 font-medium"
                  >
                    <option value="auto">✨ Auto</option>
                    <option value="roman_urdu">💬 Roman Urdu</option>
                    <option value="en">🇬🇧 English</option>
                    <option value="urdu">🇵🇰 اردو (Urdu)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-stone-600 dark:text-stone-400 mb-1">
                    {isUrduBase ? 'لہجہ و جذبات' : 'Voice Mood'}
                  </label>
                  <select
                    value={voiceEmotion}
                    onChange={(e) => {
                      const em = e.target.value as SaasVoiceEmotion;
                      setVoiceEmotion(em);
                      saveVoiceEmotionLocal('school', em);
                      void saveSaasAiSettings('school', { preferences: { voiceEmotion: em } });
                    }}
                    className="w-full p-1.5 text-[11px] rounded-lg bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 font-medium"
                  >
                    <option value="warm">Warm &amp; Caring</option>
                    <option value="romantic">Romantic &amp; Soft</option>
                    <option value="delighted">Delighted</option>
                    <option value="clear">Clear Executive</option>
                    <option value="excited">Bright &amp; Excited</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-stone-600 dark:text-stone-400 mb-1">
                    {isUrduBase ? 'رفتار (Speed)' : 'Speech Rate'}
                  </label>
                  <select
                    value={speechRate}
                    onChange={(e) => setSpeechRate(parseFloat(e.target.value))}
                    className="w-full p-1.5 text-[11px] rounded-lg bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 font-medium"
                  >
                    <option value="0.8">0.8x Slow</option>
                    <option value="1.0">1.0x Normal</option>
                    <option value="1.2">1.2x Fast</option>
                  </select>
                </div>
              </div>

              {availableVoices.length > 0 && (
                <div>
                  <label className="block text-[10px] font-bold text-stone-600 dark:text-stone-400 mb-1">
                    {isUrduBase ? 'براؤزر وائس انجن' : 'Browser Synthesizer Voice'}
                  </label>
                  <select
                    value={selectedVoiceURI}
                    onChange={(e) => setSelectedVoiceURI(e.target.value)}
                    className="w-full p-1.5 text-[11px] rounded-lg bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 font-medium truncate"
                  >
                    <option value="">{isUrduBase ? 'ڈیفالٹ قدرتی آواز' : 'Default Native Voice'}</option>
                    {availableVoices.slice(0, 15).map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex items-center justify-between pt-1 border-t border-stone-200 dark:border-stone-700 text-[11px]">
                <button
                  type="button"
                  onClick={() =>
                    speakText(
                      voiceLangPreference === 'en'
                        ? '[warm, delighted] Hello! Your School AI Assistant voice is crisp, expressive, and ready.'
                        : '[warm, delighted] Assalam-o-Alaikum! Aap ka School AI Assistant ab natural aur emotional voice mein bol raha hai.',
                      undefined,
                      'delighted',
                      true
                    )
                  }
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-500 cursor-pointer"
                >
                  {isUrduBase ? '🔊 آواز ٹیسٹ کریں' : '🔊 Test Speech'}
                </button>
                <span className="text-[10px] text-stone-500">
                  {ttsEnabled ? (isUrduBase ? 'صوتی جواب فعال ہے' : 'Auto-Speak On') : (isUrduBase ? 'صوتی جواب بند ہے' : 'Auto-Speak Off')}
                </span>
              </div>
            </div>
          )}

          {/* Bulk Student & Store Paste Modal / Drawer */}
          {showBulkPasteModal && (
            <div className="p-3.5 bg-stone-100 dark:bg-stone-800 border-b border-stone-200 dark:border-stone-700 text-xs space-y-2.5 animate-in slide-in-from-top duration-200">
              <div className="flex items-center justify-between font-bold text-stone-800 dark:text-stone-200">
                <span className="flex items-center gap-1.5 text-emerald-700 dark:text-[#39FFC8]">
                  <ClipboardList className="w-4 h-4" />
                  {isUrduBase ? '📋 لسٹ داخلہ و اسٹور انٹری (AI Autonomous Entry)' : '📋 Paste Student / Store List for Autonomous AI Entry'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowBulkPasteModal(false)}
                  className="text-stone-400 hover:text-stone-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-[11px] text-stone-600 dark:text-stone-400">
                {isUrduBase
                  ? 'طلباء کے نام، والد کا نام، کلاس اور فیس لکھیں یا کاپی پیسٹ کریں۔ AI خود تمام داخلے محفوظ کر دے گا:'
                  : 'Enter or paste students (Name, Father, Class, Fee) or store items. AI will autonomously commit to database:'}
              </p>

              <textarea
                rows={4}
                value={bulkPasteInput}
                onChange={(e) => setBulkPasteInput(e.target.value)}
                placeholder={`Hamza Tariq, father Tariq Khan, class 5th, fee 2500\nBilal Ahmed, father Ahmed Raza, class 6th, fee 2800\nUsman Ali, father Ali Khan, class 4th, fee 2200`}
                className="w-full p-2 text-xs rounded-xl bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 font-mono text-stone-800 dark:text-stone-200 focus:outline-none focus:border-emerald-500"
              />

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBulkPasteInput(`Hamza Tariq, father Tariq Khan, class 5th, fee 2500\nBilal Ahmed, father Ahmed Raza, class 6th, fee 2800\nUsman Ali, father Ali Khan, class 4th, fee 2200`);
                  }}
                  className="text-[10px] text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  {isUrduBase ? 'نمونہ لسٹ بھریں (Load Sample)' : 'Load Sample List'}
                </button>

                <button
                  type="button"
                  disabled={!bulkPasteInput.trim()}
                  onClick={() => {
                    const toSend = bulkPasteInput;
                    setShowBulkPasteModal(false);
                    setBulkPasteInput('');
                    handleSend(toSend);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/30 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {isUrduBase ? '⚡ اب ڈیٹا بیس میں داخل کریں' : '⚡ Enroll into Database via AI'}
                </button>
              </div>
            </div>
          )}

          {/* Quick Metrics Live Strip & Quick Prompts (Hidden while Settings open so panel never squashes chat) */}
          {!(showKeySettings || showVoiceSettings) && (
            <>
              <div className="grid grid-cols-3 gap-1 px-3 py-2 bg-emerald-50 dark:bg-stone-800/80 border-b border-emerald-100 dark:border-stone-800 shrink-0 text-center text-xs">
                <div className="p-1.5 rounded-xl bg-white dark:bg-stone-900 shadow-2xs border border-emerald-100 dark:border-stone-800">
                  <span className="text-[10px] text-stone-500 dark:text-stone-400 block font-semibold leading-none">
                    {isUrduBase ? 'حاضری شرح' : 'Attendance'}
                  </span>
                  <span className="font-extrabold text-emerald-700 dark:text-[#39FFC8] text-[11px] mt-0.5 block">
                    {liveStats.attendanceRate}%
                  </span>
                </div>

                <div className="p-1.5 rounded-xl bg-white dark:bg-stone-900 shadow-2xs border border-emerald-100 dark:border-stone-800">
                  <span className="text-[10px] text-stone-500 dark:text-stone-400 block font-semibold leading-none">
                    {isUrduBase ? 'ماہانہ فیس وصولی' : 'Fee Collected'}
                  </span>
                  <span className="font-extrabold text-teal-700 dark:text-teal-300 text-[11px] mt-0.5 block truncate">
                    {formatCurrency(liveStats.monthlyFeeCollected)}
                  </span>
                </div>

                <div className="p-1.5 rounded-xl bg-white dark:bg-stone-900 shadow-2xs border border-emerald-100 dark:border-stone-800">
                  <span className="text-[10px] text-stone-500 dark:text-stone-400 block font-semibold leading-none">
                    {isUrduBase ? 'کل طلباء' : 'Students'}
                  </span>
                  <span className="font-extrabold text-cyan-700 dark:text-cyan-300 text-[11px] mt-0.5 block">
                    {liveStats.totalStudents} {isUrduBase ? 'داخلے' : 'Active'}
                  </span>
                </div>
              </div>

              {/* Quick Prompts Pills */}
              <div className="p-2 border-b border-stone-100 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 shrink-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {quickPrompts.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSend(p.query)}
                    className="px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-[#39FFC8] transition-colors cursor-pointer shadow-2xs"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </>
          )}

          {/* Chat Messages Body */}
          <div className="flex-1 p-3.5 overflow-y-auto space-y-3.5 bg-stone-50/50 dark:bg-stone-950/70 custom-scrollbar text-xs">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex gap-2.5 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {m.role === 'assistant' && (
                  <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center shrink-0 shadow-md font-bold text-xs mt-0.5">
                    <Bot className="w-4 h-4 text-white" />
                  </div>
                )}

                <div
                  className={`max-w-[85%] rounded-2xl p-3 shadow-xs ${
                    m.role === 'user'
                      ? 'bg-emerald-600 text-white rounded-br-xs font-medium'
                      : 'bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-100 border border-stone-200 dark:border-stone-800 rounded-bl-xs'
                  }`}
                >
                  {m.isAgentAction && (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 mb-2.5 rounded-lg text-[10px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-800 dark:text-[#39FFC8] border border-emerald-500/30">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-[#39FFC8] animate-pulse" />
                      <span>{isUrduBase ? '⚡ AI خودکار ڈیٹا بیس کارروائی' : '⚡ AI Autonomous Action Executed'}</span>
                    </div>
                  )}
                  <p className="whitespace-pre-line leading-relaxed text-[12px]">{m.text}</p>

                  {/* Optional Metrics Chips */}
                  {m.metrics && m.metrics.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 mt-2.5 pt-2 border-t border-stone-100 dark:border-stone-800">
                      {m.metrics.map((met, mi) => (
                        <div
                          key={mi}
                          className="p-1.5 rounded-lg bg-stone-50 dark:bg-stone-800/80 text-center"
                        >
                          <span className="text-[9px] text-stone-500 dark:text-stone-400 block font-semibold">
                            {met.label}
                          </span>
                          <span className={`text-[11px] font-black ${met.color || 'text-emerald-500'}`}>
                            {met.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Clickable Action Pills */}
                  {m.actions && m.actions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2.5 pt-2 border-t border-stone-100 dark:border-stone-800">
                      {m.actions.map((act, ai) => (
                        <button
                          key={ai}
                          type="button"
                          onClick={() => {
                            if (onNavigateTab) {
                              onNavigateTab(act.tab);
                              if (displayMode === 'popup') setIsOpen(false);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-[#39FFC8] border border-emerald-500/20 hover:bg-emerald-500/20 flex items-center gap-1 transition-all cursor-pointer"
                        >
                          {act.label}
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-between mt-1.5 pt-1 text-[9px] opacity-60">
                    <span>
                      {m.detectedLang === 'ur'
                        ? '🇵🇰 اردو موڈ'
                        : m.detectedLang === 'roman'
                        ? '💬 Roman Urdu'
                        : m.detectedLang === 'en'
                        ? '🇬🇧 English Mode'
                        : ''}
                    </span>
                    <span>{m.time}</span>
                  </div>
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex gap-2 items-center text-stone-500 dark:text-stone-400 text-xs italic">
                <div className="w-6 h-6 rounded-lg bg-emerald-600 text-white flex items-center justify-center animate-spin">
                  <RefreshCw className="w-3 h-3" />
                </div>
                {isUrduBase
                  ? 'اسکول AI جواب تیار کر رہا ہے...'
                  : 'School AI is analyzing academic database...'}
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Footer with Microphone and Send Button */}
          <div className="p-2.5 bg-white dark:bg-stone-900 border-t border-stone-200 dark:border-stone-800 shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="flex items-center gap-2"
            >
              <button
                type="button"
                onClick={toggleListening}
                className={`p-2 rounded-xl transition-all cursor-pointer ${
                  isListening
                    ? 'bg-rose-500 text-white animate-pulse shadow-md shadow-rose-500/30'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-stone-700'
                }`}
                title={isListening ? 'مائیک سن رہا ہے...' : 'آواز سے بولیں (Voice Input)'}
              >
                <Mic className="w-4 h-4" />
              </button>

              {/* Quick Bulk Paste List Button */}
              <button
                type="button"
                onClick={() => setShowBulkPasteModal(!showBulkPasteModal)}
                className={`p-2 rounded-xl transition-all cursor-pointer ${
                  showBulkPasteModal
                    ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-stone-700'
                }`}
                title={isUrduBase ? 'طلباء یا سامان کی مکمل لسٹ داخل کریں (Paste Bulk List)' : 'Paste Bulk List'}
              >
                <ClipboardList className="w-4 h-4" />
              </button>

              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  currentUser?.role === 'student'
                    ? isUrduBase
                      ? 'ٹائم ٹیبل، رزلٹ یا ہوم ورک پوچھیں...'
                      : 'Ask about timetable, homework, exam marks...'
                    : currentUser?.role === 'teacher'
                    ? isUrduBase
                      ? 'حاضری، سبق ڈائری یا امتحانات پوچھیں...'
                      : 'Ask about attendance, marks entry, timetable...'
                    : isUrduBase
                    ? 'کچھ بھی کہیں، مثلاً: "Add student: Hamza, father Tariq, class 5, fee 2500"...'
                    : 'Ask anything or type: "Add student: Hamza, father Tariq, class 5, fee 2500"...'
                }
                className="flex-1 py-2 px-3 text-xs rounded-xl bg-stone-100 dark:bg-stone-800/90 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white placeholder-stone-400 focus:outline-none focus:border-emerald-500"
              />

              <button
                type="submit"
                disabled={!input.trim()}
                className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold transition-all shadow-md shadow-emerald-600/30 cursor-pointer"
                title="پیغام بھیجیں (Send)"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
};

export default SchoolAIAssistantWidget;
