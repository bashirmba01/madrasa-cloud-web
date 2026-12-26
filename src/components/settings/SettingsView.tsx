import React, { useState, useEffect, useRef } from 'react';
import {
  Settings,
  Save,
  Download,
  Upload,
  ShieldCheck,
  Check,
  Database,
  Lock,
  KeyRound,
  Smartphone,
  Copy,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  UserCheck,
  Building2,
  GraduationCap,
  BookOpen,
  QrCode,
  Wifi,
  CreditCard,
  Layers,
  Sparkles,
  ExternalLink,
  Receipt,
  FileSpreadsheet,
  Award,
  Image,
  Palette,
  Globe,
  Coins,
  DollarSign,
  RotateCw,
  Tag,
  Bot,
  Volume2,
  Sliders,
  Mic,
  RefreshCw,
  ClipboardCheck,
  MessageCircle,
  Send,
} from 'lucide-react';
import { MadrasaSettings, User, ChallanConfig, InstituteMode } from '../../types';
import { dataService } from '../../services/dataService';
import { buildStudentQrPayload } from '../../services/attendanceEngine';
import { campusNameFor, showCampusLabels } from '../../services/campus';
import { RESTORE_FEEDBACK_KEY, RESTORE_PAGE_LOAD_ID, RESTORE_RELOAD_DELAY_MS, markRestoreFeedbackShown, parseRestoreFeedbackRecord, restoreFeedbackLifecycle, serializeRestoreFeedback } from '../../services/backup';
import { useLanguage } from '../../context/LanguageContext';
import {
  formatSecretForDisplay,
  getOtpAuthUrl,
  generateQrDataUrl,
  verifyTOTPCode,
  generateRandomBase32Secret,
} from '../../utils/totp';
import {
  validateAdminCredentials,
  validateBannerUrl,
  validateFinancialPin,
  validateLanPin,
  buildTenantLanUrl,
  ADMIN_PASSWORD_MIN_LENGTH,
} from './settingsValidation';
import {
  SUPPORTED_CURRENCIES,
  COUNTRY_PRESETS,
  formatCurrency,
} from '../../utils/currency';
import { LOGIN_THEME_PRESETS, LoginHeroPresetId, resolveLoginTheme } from '../../utils/loginTheme';
import { authHeaders, getTenantDomain } from '../../utils/apiConfig';
import { saasSubscriptionService } from '../../services/saasSubscriptionService';
import { RecoveryKeyGateOverlay, RecoveryKeySettingsCard } from '../auth/RecoveryKeyGate';
import { SlipHeader } from '../print/SlipHeader';
import { resolveSidebarBg, sidebarWatermarkOpacity, clampSidebarBgVisibility } from '../../utils/sidebarBg';

/**
 * Settings form state. Extends MadrasaSettings with the DMC signature
 * name fields (Round-15 D20) so the print side can read them from
 * settings instead of hardcoded names. They persist through
 * dataService.updateSettings like every other settings key.
 */
type SettingsFormData = MadrasaSettings & {
  dmcPrincipalSignatureName?: string;
  dmcExamInChargeSignatureName?: string;
};

/**
 * Normalize form state the same way Save does, so the dirty-check and
 * the persisted payload always agree. A blank financial PIN means
 * "keep current", so it normalizes to the stored (hashed) value.
 */
function normalizeSettingsForSave(fd: SettingsFormData): SettingsFormData {
  const stored = dataService.getSettings();
  const pinRaw = String(fd.financialPin || '');
  const keepPin = !pinRaw.trim() || pinRaw.startsWith('s256i$');
  return {
    ...fd,
    schoolNameEn: fd.schoolNameEn || fd.madrasaNameEn,
    schoolNameUr: fd.schoolNameUr || fd.madrasaNameUr,
    madrasaNameEn: fd.schoolNameEn || fd.madrasaNameEn,
    madrasaNameUr: fd.schoolNameUr || fd.madrasaNameUr,
    founderEn: fd.principalNameEn || fd.founderEn,
    founderUr: fd.principalNameUr || fd.founderUr,
    financialPin: keepPin ? stored.financialPin : pinRaw.trim(),
  };
}

/**
 * Copy text with a fallback for insecure (plain-http LAN) contexts
 * where navigator.clipboard is unavailable (Round-15 D14). Returns
 * true only when the copy actually succeeded.
 */
async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Distinct short labels for the login theme chips (Round-15 D20).
 * The preset full names contain two "Royal …" entries, so showing
 * only the first word made two chips read identically ("Royal").
 */
const LOGIN_PRESET_SHORT_LABEL_EN: Record<string, string> = {
  emerald: 'Emerald Teal',
  royal_blue: 'Sapphire Blue',
  indigo: 'Midnight Indigo',
  amber_gold: 'Gold & Amber',
  crimson: 'Ruby Crimson',
};

interface SettingsViewProps {
  settings: MadrasaSettings;
  onUpdateSettings: (newSettings: Partial<MadrasaSettings>) => void;
  onExportBackup: () => void;
  currentUser?: User;
  onUpdateCurrentUser?: (user: User) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  onExportBackup,
  currentUser,
  onUpdateCurrentUser,
}) => {
  const { t, language } = useLanguage();
  const isEn = language === 'en';
  const [formData, setFormData] = useState<SettingsFormData>(settings);
  const [savedSuccess, setSavedSuccess] = useState(false);
  // Round-15: settings-level error/notice feedback (same banner style as
  // the credential messages) so invalid saves never fail silently.
  const [settingsErrorMsg, setSettingsErrorMsg] = useState('');
  const [settingsNoticeMsg, setSettingsNoticeMsg] = useState('');
  // Snapshot of the last persisted settings, for the no-change guard.
  const savedSnapshotRef = useRef<string>('');
  if (!savedSnapshotRef.current) {
    savedSnapshotRef.current = JSON.stringify(normalizeSettingsForSave(settings));
  }

  useEffect(() => {
    const syncForm = () => {
      const fresh = dataService.getSettings();
      setFormData(fresh);
      savedSnapshotRef.current = JSON.stringify(normalizeSettingsForSave(fresh));
    };
    window.addEventListener('madrasa_db_ready', syncForm);
    return () => window.removeEventListener('madrasa_db_ready', syncForm);
  }, []);

  const showSettingsError = (msg: string) => {
    setSettingsNoticeMsg('');
    setSettingsErrorMsg(msg);
    setTimeout(() => setSettingsErrorMsg(''), 7000);
  };

  const showSettingsNotice = (msg: string) => {
    setSettingsErrorMsg('');
    setSettingsNoticeMsg(msg);
    setTimeout(() => setSettingsNoticeMsg(''), 6000);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Round-14: accept large PNG/JPG logos but downscale to max 1024px
    // before storing — a multi-MB data URL would blow the localStorage
    // quota and break cloud sync. PNG transparency is preserved.
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const img = new window.Image();
      img.onload = () => {
        const MAX = 1024;
        const scale = Math.min(1, MAX / Math.max(img.width, img.height));
        if (scale >= 1) {
          setFormData((prev) => ({ ...prev, logoUrl: reader.result as string }));
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setFormData((prev) => ({ ...prev, logoUrl: reader.result as string }));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setFormData((prev) => ({ ...prev, logoUrl: canvas.toDataURL('image/png') }));
      };
      img.onerror = () => setFormData((prev) => ({ ...prev, logoUrl: reader.result as string }));
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const handleSlipHeaderImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Same 1024px downscale discipline as the logo upload: a multi-MB data
    // URL would blow the localStorage quota and break cloud sync.
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const img = new window.Image();
      img.onload = () => {
        const MAX = 1024;
        const scale = Math.min(1, MAX / Math.max(img.width, img.height));
        if (scale >= 1) {
          setFormData((prev) => ({ ...prev, slipHeaderImageUrl: reader.result as string }));
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setFormData((prev) => ({ ...prev, slipHeaderImageUrl: reader.result as string }));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setFormData((prev) => ({ ...prev, slipHeaderImageUrl: canvas.toDataURL('image/png') }));
      };
      img.onerror = () => setFormData((prev) => ({ ...prev, slipHeaderImageUrl: reader.result as string }));
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const handleSidebarBgImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    // Sidebar background: PNG/JPG/WebP up to 10MB, downscaled to max
    // 1024px wide before storing (same quota discipline as the logo).
    const okType = ['image/png', 'image/jpeg', 'image/webp'].includes(file.type);
    if (!okType) {
      showSettingsError(
        isEn
          ? 'Sidebar background must be a PNG, JPG or WebP image.'
          : 'سائیڈ بار پس منظر PNG، JPG یا WebP تصویر ہونا چاہیے۔'
      );
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      showSettingsError(
        isEn
          ? 'Sidebar background image is larger than 10MB — please choose a smaller image.'
          : 'سائیڈ بار پس منظر کی تصویر 10MB سے بڑی ہے — چھوٹی تصویر منتخب کریں۔'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const img = new window.Image();
      img.onload = () => {
        const MAX_W = 1024;
        const scale = Math.min(1, MAX_W / img.width);
        if (scale >= 1) {
          setFormData((prev) => ({ ...prev, sidebarBgImageUrl: reader.result as string, sidebarBgMode: 'custom' }));
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setFormData((prev) => ({ ...prev, sidebarBgImageUrl: reader.result as string, sidebarBgMode: 'custom' }));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setFormData((prev) => ({ ...prev, sidebarBgImageUrl: canvas.toDataURL('image/png'), sidebarBgMode: 'custom' }));
      };
      img.onerror = () => {
        showSettingsError(
          isEn ? 'That image could not be read — please try another file.' : 'یہ تصویر پڑھی نہیں جا سکی — کوئی اور فائل آزمائیں۔'
        );
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const handleBannerUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setFormData((prev) => ({ ...prev, loginBannerUrl: reader.result as string }));
        }
      };
      reader.readAsDataURL(file);
    }
  };

  // Admin Username & Password Change State
  const [adminUsername, setAdminUsername] = useState(() => dataService.getAdminUser().username || 'admin');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [confirmAdminPassword, setConfirmAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [showFinancialPin, setShowFinancialPin] = useState(false);
  const [currentFinancialPin, setCurrentFinancialPin] = useState('');
  // Forgotten-PIN recovery (Admin only): re-enter the Admin account
  // password to set a new PIN when the current PIN is lost.
  const [showPinReset, setShowPinReset] = useState(false);
  const [resetAdminPassword, setResetAdminPassword] = useState('');
  const [resetNewPin, setResetNewPin] = useState('');
  const [resetConfirmPin, setResetConfirmPin] = useState('');
  const [pinResetMsg, setPinResetMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const handleFinancePinReset = () => {
    const result = dataService.resetFinancialPin(resetAdminPassword, resetNewPin, resetConfirmPin);
    if (!result.ok) {
      const text =
        result.error === 'not_admin'
          ? isEn
            ? 'Only the logged-in Admin can reset the Financial PIN.'
            : 'مالیاتی پن صرف لاگ ان ایڈمن ہی ری سیٹ کر سکتا ہے۔'
          : result.error === 'admin_password_required'
          ? isEn
            ? 'Enter the Admin account password to reset the PIN.'
            : 'پن ری سیٹ کرنے کے لیے ایڈمن اکاؤنٹ کا پاس ورڈ درج کریں۔'
          : result.error === 'admin_password_wrong'
          ? isEn
            ? 'Admin password is incorrect. PIN was not changed.'
            : 'ایڈمن پاس ورڈ غلط ہے۔ پن تبدیل نہیں ہوا۔'
          : result.error === 'confirm_mismatch'
          ? isEn
            ? 'New PIN and confirm PIN do not match. PIN was not changed.'
            : 'نیا پن اور تصدیقی پن ایک جیسے نہیں ہیں۔ پن تبدیل نہیں ہوا۔'
          : isEn
          ? 'New PIN must be 4 to 8 digits (numbers only). PIN was not changed.'
          : 'نیا پن 4 سے 8 ہندسوں پر مشتمل ہونا چاہیے (صرف نمبر)۔ پن تبدیل نہیں ہوا۔';
      setPinResetMsg({ ok: false, text });
      return;
    }
    setResetAdminPassword('');
    setResetNewPin('');
    setResetConfirmPin('');
    setCurrentFinancialPin('');
    // Reflect the persisted hash so the card keeps showing "PIN set"
    // and the main Save flow does not try to change it again.
    const fresh = dataService.getSettings();
    setFormData((prev) => ({ ...prev, financialPin: fresh.financialPin }));
    savedSnapshotRef.current = JSON.stringify(normalizeSettingsForSave({ ...formData, financialPin: fresh.financialPin }));
    setPinResetMsg({
      ok: true,
      text: isEn
        ? 'Financial PIN reset. Figures are locked — unlock with the new PIN.'
        : 'مالیاتی پن ری سیٹ ہو گیا۔ اعداد بند ہیں — نئے پن سے کھولیں۔',
    });
    refreshAuditLogEntries();
  };
  const [show2faSecrets, setShow2faSecrets] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [credSuccessMsg, setCredSuccessMsg] = useState('');
  const [rotatedRecoveryKey, setRotatedRecoveryKey] = useState('');

  // Staff PIN quick-login management (Admin only; Settings is admin-gated)
  const [staffPinList, setStaffPinList] = useState(() => dataService.getStaffPinStatus());
  const [pinInputs, setPinInputs] = useState<Record<string, string>>({});
  const [pinMsg, setPinMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const refreshStaffPins = () => setStaffPinList(dataService.getStaffPinStatus());
  const handleSetStaffPin = (username: string) => {
    const pin = (pinInputs[username] || '').trim();
    const res = dataService.setStaffPin(username, pin);
    setPinMsg({ ok: res.success, text: res.message });
    if (res.success) {
      setPinInputs((prev) => ({ ...prev, [username]: '' }));
      refreshStaffPins();
    }
  };
  const handleClearStaffPin = (username: string) => {
    const res = dataService.clearStaffPin(username);
    setPinMsg({ ok: res.success, text: res.message });
    if (res.success) refreshStaffPins();
  };

  // WhatsApp Cloud API alerts (Admin only; Settings is admin-gated).
  // Own save path: the token field never echoes the saved value, and
  // a blank token on save keeps the stored one (dataService rule).
  const [waForm, setWaForm] = useState(() => {
    const s = dataService.getSettings();
    return {
      waEnabled: !!s.waEnabled,
      waPhoneNumberId: s.waPhoneNumberId || '',
      waAccessToken: '',
      waTemplateName: s.waTemplateName || '',
      waTemplateLang: s.waTemplateLang || 'en_US',
      waTemplateFeeReminder: s.waTemplateFeeReminder ?? 'fee_reminder',
      waTemplateFeeReceived: s.waTemplateFeeReceived ?? 'fee_received',
      waTemplateStudentAbsent: s.waTemplateStudentAbsent ?? 'student_absent',
      waAutoFeeReceived: !!s.waAutoFeeReceived,
    };
  });
  const [waHasToken, setWaHasToken] = useState(() => !!String(dataService.getSettings().waAccessToken || '').trim());
  const [waMsg, setWaMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [waTestPhone, setWaTestPhone] = useState('');
  const [waSending, setWaSending] = useState(false);
  const [waTestResult, setWaTestResult] = useState('');
  const [waLog, setWaLog] = useState(() => dataService.getWhatsAppLog());
  const handleSaveWhatsApp = () => {
    const saved = dataService.updateSettings({
      waEnabled: waForm.waEnabled,
      waPhoneNumberId: waForm.waPhoneNumberId.trim(),
      waAccessToken: waForm.waAccessToken,
      waTemplateName: waForm.waTemplateName.trim(),
      waTemplateLang: waForm.waTemplateLang.trim() || 'en_US',
      waTemplateFeeReminder: waForm.waTemplateFeeReminder.trim(),
      waTemplateFeeReceived: waForm.waTemplateFeeReceived.trim(),
      waTemplateStudentAbsent: waForm.waTemplateStudentAbsent.trim(),
      waAutoFeeReceived: waForm.waAutoFeeReceived,
    });
    setWaHasToken(!!String(saved.waAccessToken || '').trim());
    setWaForm((prev) => ({ ...prev, waAccessToken: '' }));
    // Keep the main settings form in sync so a later full-form save
    // cannot write stale WhatsApp values back over these.
    setFormData((prev) => ({
      ...prev,
      waEnabled: saved.waEnabled,
      waPhoneNumberId: saved.waPhoneNumberId,
      waAccessToken: saved.waAccessToken,
      waTemplateName: saved.waTemplateName,
      waTemplateLang: saved.waTemplateLang,
      waTemplateFeeReminder: saved.waTemplateFeeReminder,
      waTemplateFeeReceived: saved.waTemplateFeeReceived,
      waTemplateStudentAbsent: saved.waTemplateStudentAbsent,
      waAutoFeeReceived: saved.waAutoFeeReceived,
    }));
    setWaMsg({ ok: true, text: isEn ? 'WhatsApp alert settings saved.' : 'WhatsApp alert settings save ho gayin.' });
  };
  const handleWhatsAppTest = async () => {
    const phone = waTestPhone.trim();
    if (!phone) {
      setWaTestResult(isEn ? 'Enter a recipient number first (e.g. 0300-1234567).' : 'Pehle recipient number likhein (masalan 0300-1234567).');
      return;
    }
    setWaSending(true);
    setWaTestResult('');
    try {
      const result = await dataService.sendWhatsAppAlert(phone, isEn ? 'Test message from your school software.' : 'Aapke school software se test message.', { kind: 'test' });
      setWaLog(dataService.getWhatsAppLog());
      setWaTestResult(
        result.ok
          ? `status: sent · provider: whatsapp-cloud · to: ${result.to || ''}${result.messageId ? ` · messageId: ${result.messageId}` : ''}`
          : `status: failed · ${result.error || 'WhatsApp send failed'}`
      );
    } finally {
      setWaSending(false);
    }
  };
  const [credErrorMsg, setCredErrorMsg] = useState('');
  const [isUpdatingCreds, setIsUpdatingCreds] = useState(false);

  // Student & Faculty ID Card Studio Side States
  const [studentCardSide, setStudentCardSide] = useState<'front' | 'back'>('front');
  const [teacherCardSide, setTeacherCardSide] = useState<'front' | 'back'>('front');
  const previewStudents = dataService.getStudents();
  const previewClasses = dataService.getClasses();
  const [selectedCardStudentId, setSelectedCardStudentId] = useState<number>(() => previewStudents[0]?.id || 0);
  const selectedCardStudent = previewStudents.find(s => s.id === selectedCardStudentId) || previewStudents[0];
  const selectedCardClass = previewClasses.find(c => c.id === selectedCardStudent?.classId);
  const [studentCardQrUrl, setStudentCardQrUrl] = useState<string>('');
  const previewTeachers = dataService.getTeachers();
  const [selectedCardTeacherId, setSelectedCardTeacherId] = useState<number>(() => previewTeachers[0]?.id || 0);
  const selectedCardTeacher = previewTeachers.find((t) => t.id === selectedCardTeacherId) || previewTeachers[0];
  const [teacherCardQrUrl, setTeacherCardQrUrl] = useState<string>('');
  useEffect(() => {
    const emp = selectedCardTeacher?.employeeNo || `EMP-${selectedCardTeacher?.id || 0}`;
    const name = selectedCardTeacher?.fullName || 'Faculty';
    generateQrDataUrl(`FACULTY:${emp}|NAME:${name}|SCH:${formData.schoolNameEn || 'MBA'}`).then(setTeacherCardQrUrl).catch(() => {});
  }, [selectedCardTeacher?.employeeNo, selectedCardTeacher?.fullName, formData.schoolNameEn]);
  useEffect(() => {
    const adm = selectedCardStudent?.admissionNo || 'STD-0001';
    const name = selectedCardStudent?.fullName || 'Sample Student';
    generateQrDataUrl(buildStudentQrPayload(adm, name, formData.schoolNameEn || 'MBA')).then(setStudentCardQrUrl).catch(() => {});
  }, [selectedCardStudent?.admissionNo, selectedCardStudent?.fullName, formData.schoolNameEn]);

  // 2FA State & Handlers
  // Round-15 D21: never fall back to a well-known test secret/backup
  // code. When no secret is stored yet, the UI offers to generate a
  // real random one (see handleGenerate2faSecret below).
  const adminSecret = formData.twoFactorAdminSecret || '';
  const adminBackupCode = formData.twoFactorAdminBackupCode || '';
  const has2faSecret = adminSecret.trim().length > 0;

  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedBackup, setCopiedBackup] = useState(false);
  const [testOtp, setTestOtp] = useState('');
  const [testResult, setTestResult] = useState<{ success?: boolean; message?: string } | null>(null);

  // Challan Configuration State
  const [challanConfig, setChallanConfig] = useState<ChallanConfig>(() => dataService.getChallanConfig());
  const [challanSaved, setChallanSaved] = useState(false);
  const [restoreFeedback, setRestoreFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  // Re-show restore feedback parked before the post-restore reload.
  // The park is bound to its page load: a remount in the same load
  // (restore's data refresh can remount Settings before the reload
  // fires) shows the banner but must NOT consume the park — only the
  // first mount after the reload marks it shown, and dismiss or a
  // later page load clears it.
  useEffect(() => {
    try {
      const now = Date.now();
      const parked = parseRestoreFeedbackRecord(sessionStorage.getItem(RESTORE_FEEDBACK_KEY), now);
      const { show, action } = restoreFeedbackLifecycle(parked, RESTORE_PAGE_LOAD_ID, now);
      if (show) setRestoreFeedback(show);
      if (action === 'clear') {
        sessionStorage.removeItem(RESTORE_FEEDBACK_KEY);
      } else if (action === 'mark-shown' && parked) {
        sessionStorage.setItem(RESTORE_FEEDBACK_KEY, markRestoreFeedbackShown(parked, now, RESTORE_PAGE_LOAD_ID));
      }
    } catch {}
  }, []);
  const dismissRestoreFeedback = () => {
    setRestoreFeedback(null);
    try {
      sessionStorage.removeItem(RESTORE_FEEDBACK_KEY);
    } catch {}
  };
  const [campusList, setCampusList] = useState(() => dataService.getCampuses());
  const [newCampusName, setNewCampusName] = useState('');
  const [campusMsg, setCampusMsg] = useState('');

  // Mobile QR LAN Sync Modal & QR State
  const [showQrModal, setShowQrModal] = useState(false);
  const [lanQrDataUrl, setLanQrDataUrl] = useState<string>('');
  const [copiedLanUrl, setCopiedLanUrl] = useState(false);
  const [copiedLanPin, setCopiedLanPin] = useState(false);
  const [showLanPin, setShowLanPin] = useState(false);

  // Round-15 D14: the LAN/mobile link must carry the tenant parameter
  // so a phone opening it lands on this school's portal, not the
  // generic one. Tenant comes from the current ?tenant= param first.
  const lanBaseUrl = typeof window !== 'undefined'
    ? (window.location.port
        ? `${window.location.protocol}//${window.location.hostname}:${window.location.port}`
        : window.location.origin)
    : 'https://school.mbasofthub.com';
  const lanTenant = typeof window !== 'undefined'
    ? (new URLSearchParams(window.location.search).get('tenant') || getTenantDomain())
    : '';
  const lanUrl = buildTenantLanUrl(lanBaseUrl, lanTenant);

  // LAN PIN set-form + copy feedback (Round-15 D14/D21)
  const [lanPinInput, setLanPinInput] = useState('');
  const [lanPinMsg, setLanPinMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [lanCopyMsg, setLanCopyMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Data maintenance (Sync Family Groups / Run Audit) feedback
  const [maintenanceBusy, setMaintenanceBusy] = useState<'family' | 'audit' | null>(null);
  const [maintenanceResult, setMaintenanceResult] = useState<{
    title: string;
    ok: boolean;
    lines: string[];
  } | null>(null);
  // Read-only audit trail (newest first). Run Audit previously
  // showed only an entry count, so recorded actions — e.g. a
  // Finance PIN Reset — were invisible anywhere in the app.
  const [auditLogEntries, setAuditLogEntries] = useState(() => dataService.getAuditLogs());
  const [auditLogFilter, setAuditLogFilter] = useState('');
  const refreshAuditLogEntries = () => setAuditLogEntries(dataService.getAuditLogs());

  useEffect(() => {
    async function loadQr() {
      if (!has2faSecret) {
        setQrDataUrl('');
        return;
      }
      const authUrl = getOtpAuthUrl(
        'admin',
        formData.schoolNameEn || formData.madrasaNameEn || 'School & University Portal',
        adminSecret
      );
      const qr = await generateQrDataUrl(authUrl);
      setQrDataUrl(qr);
    }
    loadQr();
  }, [formData.madrasaNameEn, adminSecret, has2faSecret]);

  useEffect(() => {
    async function loadLanQr() {
      const qr = await generateQrDataUrl(lanUrl);
      setLanQrDataUrl(qr);
    }
    loadLanQr();
  }, [lanUrl]);

  const handleSaveChallan = (e: React.FormEvent) => {
    e.preventDefault();
    dataService.saveChallanConfig(challanConfig);
    setChallanSaved(true);
    setTimeout(() => setChallanSaved(false), 3000);
  };

  const handleModeChange = (newMode: InstituteMode) => {
    setFormData((prev) => ({ ...prev, instituteMode: newMode }));
    dataService.setInstituteMode(newMode);
    onUpdateSettings({ instituteMode: newMode });
    savedSnapshotRef.current = JSON.stringify(
      normalizeSettingsForSave({ ...formData, instituteMode: newMode })
    );
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  const handleTestVerify = async () => {
    if (!has2faSecret) {
      setTestResult({
        success: false,
        message: isEn
          ? 'No 2FA secret yet — generate one first, then scan the QR code.'
          : 'ابھی 2FA سیکرٹ موجود نہیں — پہلے سیکرٹ بنائیں، پھر QR اسکین کریں۔',
      });
      return;
    }
    if (!testOtp.trim()) {
      setTestResult({ success: false, message: 'براہ کرم کوڈ درج کریں۔' });
      return;
    }
    const res = await verifyTOTPCode(testOtp, adminSecret, adminBackupCode);
    if (res.valid) {
      setTestResult({
        success: true,
        message:
          res.reason === 'backup'
            ? '✓ ہنگامی بیک اپ کوڈ درست ہے!'
            : '✓ گوگل کوڈ درست ہے! 2FA کامیابی سے کام کر رہا ہے۔',
      });
    } else {
      setTestResult({
        success: false,
        message: '✗ کوڈ غلط ہے یا وقت کی مطابقت ختم ہو چکی ہے۔ دوبارہ کوشش کریں۔',
      });
    }
  };

  const handleUpdateAdminCredentials = (e: React.FormEvent) => {
    e.preventDefault();
    setCredErrorMsg('');
    setCredSuccessMsg('');

    // Round-15 D1 (CRITICAL): validate before saving. Empty username,
    // short/mismatched password, or a no-change submission must show
    // an error and must NOT save or show a success message.
    const currentUsername = dataService.getAdminUser().username || '';
    const validation = validateAdminCredentials({
      username: adminUsername,
      newPassword: newAdminPassword,
      confirmPassword: confirmAdminPassword,
      currentUsername,
    });

    if (!validation.ok) {
      const messages: Record<string, string> = {
        username_required: isEn
          ? 'Admin username is required — it cannot be empty.'
          : 'ایڈمن یوزر نیم لازمی ہے — خالی نہیں چھوڑا جا سکتا۔',
        username_invalid: isEn
          ? 'Username must be at least 3 characters with no spaces.'
          : 'یوزر نیم کم از کم 3 حروف کا ہو اور اس میں اسپیس نہ ہو۔',
        password_too_short: isEn
          ? `New password must be at least ${ADMIN_PASSWORD_MIN_LENGTH} characters long.`
          : `نیا پاس ورڈ کم از کم ${ADMIN_PASSWORD_MIN_LENGTH} حروف یا ہندسوں پر مشتمل ہونا چاہیے۔`,
        confirm_required: isEn
          ? 'Please re-type the new password in the Confirm Password field.'
          : 'براہ کرم تصدیقی خانے میں نیا پاس ورڈ دوبارہ درج کریں۔',
        password_mismatch: isEn
          ? 'New password and Confirm Password do not match.'
          : 'نئے پاس ورڈ اور تصدیقی پاس ورڈ میں مطابقت نہیں ہے۔',
        no_changes: isEn
          ? 'No changes to save — the username is unchanged and no new password was entered.'
          : 'کوئی تبدیلی نہیں کی گئی — یوزر نیم وہی ہے اور نیا پاس ورڈ درج نہیں کیا گیا۔ تبدیلی کر کے دوبارہ محفوظ کریں۔',
      };
      setCredErrorMsg(messages[validation.error] || messages.username_required);
      return;
    }

    setIsUpdatingCreds(true);
    const res = dataService.updateAdminCredentials(
      validation.username,
      validation.passwordChanged ? newAdminPassword.trim() : undefined
    );
    setIsUpdatingCreds(false);

    if (res.success) {
      if (newAdminPassword.trim()) {
        fetch('https://api.mbasofthub.com/api/saas/update-tenant-password', {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            domain: getTenantDomain(),
            username: adminUsername.trim().toLowerCase(),
            newPassword: newAdminPassword.trim(),
          }),
        })
          .then((r) => r.json().catch(() => ({})))
          .then((d) => { if (d?.recoveryKey) setRotatedRecoveryKey(d.recoveryKey); })
          .catch(() => {});
      }
      setCredSuccessMsg(res.message);
      if (res.user && onUpdateCurrentUser) {
        onUpdateCurrentUser(res.user);
      }
      setNewAdminPassword('');
      setConfirmAdminPassword('');
      setTimeout(() => setCredSuccessMsg(''), 6000);
    } else {
      setCredErrorMsg(res.message);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsErrorMsg('');
    setSettingsNoticeMsg('');

    // Round-15 D13: the login banner must be a valid https image URL
    // (or an uploaded data:image). Invalid values are never saved.
    const bannerCheck = validateBannerUrl(formData.loginBannerUrl);
    if (!bannerCheck.ok) {
      showSettingsError(
        bannerCheck.error === 'banner_not_https'
          ? isEn
            ? 'Login banner URL must start with https:// — plain http or other links are not saved. Fix the banner URL and save again.'
            : 'لاگ ان بینر کا لنک https:// سے شروع ہونا چاہیے — http یا دیگر لنک محفوظ نہیں ہوتے۔ بینر لنک درست کر کے دوبارہ محفوظ کریں۔'
          : isEn
          ? 'Login banner URL is not a valid link. Enter a full https:// image URL, upload a photo, or clear the field.'
          : 'لاگ ان بینر کا لنک درست نہیں ہے۔ مکمل https:// تصویری لنک درج کریں، تصویر اپ لوڈ کریں، یا خانہ خالی چھوڑ دیں۔'
      );
      return;
    }

    // Financial PIN, when a new one is typed, must be 4–8 digits.
    const pinRaw = String(formData.financialPin || '');
    if (pinRaw.trim() && !pinRaw.startsWith('s256i$') && !validateFinancialPin(pinRaw).ok) {
      showSettingsError(
        isEn
          ? 'Financial PIN must be 4 to 8 digits (numbers only). Settings were not saved.'
          : 'مالیاتی پن 4 سے 8 ہندسوں پر مشتمل ہونا چاہیے (صرف نمبر)۔ ترتیبات محفوظ نہیں ہوئیں۔'
      );
      return;
    }

    // Changing an existing PIN requires the current PIN — an admin
    // session alone must not silently replace it.
    const isNewPin = !!pinRaw.trim() && !pinRaw.startsWith('s256i$');
    if (isNewPin && dataService.hasFinancialPin()) {
      const change = dataService.changeFinancialPin(currentFinancialPin, pinRaw);
      if (!change.ok) {
        showSettingsError(
          change.error === 'current_required'
            ? isEn
              ? 'Enter the current Financial PIN to change it. Settings were not saved.'
              : 'پن بدلنے کے لیے موجودہ مالیاتی پن درج کریں۔ ترتیبات محفوظ نہیں ہوئیں۔'
            : isEn
            ? 'Current Financial PIN is incorrect. Settings were not saved.'
            : 'موجودہ مالیاتی پن غلط ہے۔ ترتیبات محفوظ نہیں ہوئیں۔'
        );
        return;
      }
      setCurrentFinancialPin('');
    }

    const cleanSettings = normalizeSettingsForSave(formData);

    // Round-15 D1: saving with no changes must not claim success.
    if (JSON.stringify(cleanSettings) === savedSnapshotRef.current) {
      showSettingsNotice(
        isEn
          ? 'No changes to save — settings are already up to date.'
          : 'کوئی تبدیلی نہیں کی گئی — ترتیبات پہلے سے محفوظ ہیں۔'
      );
      return;
    }

    dataService.updateSettings(cleanSettings);
    onUpdateSettings(cleanSettings);
    savedSnapshotRef.current = JSON.stringify(normalizeSettingsForSave(cleanSettings));
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
    // Honest sync state: a save that only landed on this device
    // (cloud token missing/expired) must not read as backed up.
    setTimeout(() => {
      if (dataService.getSyncStatus() === 'unauthorized') {
        showSettingsNotice(
          isEn
            ? 'Saved on this device only — cloud sync is paused. Sign in again to resume cloud backup; your changes will upload automatically.'
            : 'صرف اس ڈیوائس پر محفوظ ہوا — کلاؤڈ ہم آہنگی رکی ہوئی ہے۔ دوبارہ لاگ ان کریں، تبدیلیاں خود اپ لوڈ ہو جائیں گی۔'
        );
      }
    }, 1200);
  };

  // Round-15 D12: AI visibility toggles apply immediately — persist and
  // reflect in the live widget/topbar without waiting for Save.
  const handleAiImmediateToggle = (key: 'enableAiAssistant' | 'enableAiTopbarButton', next: boolean) => {
    setFormData((prev) => ({ ...prev, [key]: next }));
    onUpdateSettings({ [key]: next });
    savedSnapshotRef.current = JSON.stringify(
      normalizeSettingsForSave({ ...formData, [key]: next })
    );
    showSettingsNotice(
      key === 'enableAiAssistant'
        ? next
          ? isEn ? 'AI Assistant widget is ON — applied immediately.' : 'AI اسسٹنٹ وجٹ آن ہو گیا — فوری لاگو ہو گیا ہے۔'
          : isEn ? 'AI Assistant widget is OFF — applied immediately.' : 'AI اسسٹنٹ وجٹ بند ہو گیا — فوری لاگو ہو گیا ہے۔'
        : next
        ? isEn ? 'Topbar AI button is ON — applied immediately.' : 'ٹاپ بار AI بٹن آن ہو گیا — فوری لاگو ہو گیا ہے۔'
        : isEn ? 'Topbar AI button is OFF — applied immediately.' : 'ٹاپ بار AI بٹن بند ہو گیا — فوری لاگو ہو گیا ہے۔'
    );
  };

  // Round-15 D21: generate a real random 2FA secret + backup code and
  // persist them (updateSettings syncs them to the admin user).
  const handleGenerate2faSecret = () => {
    const secret = generateRandomBase32Secret(20);
    const backup = String(Math.floor(10000000 + Math.random() * 90000000));
    const patch = { twoFactorAdminSecret: secret, twoFactorAdminBackupCode: backup };
    setFormData((prev) => ({ ...prev, ...patch }));
    onUpdateSettings(patch);
    savedSnapshotRef.current = JSON.stringify(normalizeSettingsForSave({ ...formData, ...patch }));
    setShow2faSecrets(true);
    showSettingsNotice(
      isEn
        ? 'New 2FA secret generated — scan the QR code with your authenticator app now.'
        : 'نیا 2FA سیکرٹ بن گیا ہے — اب QR کوڈ اپنی آتھنٹیکیٹر ایپ سے اسکین کریں۔'
    );
  };

  const handleToggle2fa = () => {
    const nextVal = !formData.twoFactorAdminRequired;
    if (nextVal && !has2faSecret) {
      // Turning 2FA on without a secret would lock the admin out —
      // generate and persist a real secret in the same step.
      const secret = generateRandomBase32Secret(20);
      const backup = String(Math.floor(10000000 + Math.random() * 90000000));
      const patch = {
        twoFactorAdminRequired: true,
        twoFactorAdminSecret: secret,
        twoFactorAdminBackupCode: backup,
      };
      setFormData((prev) => ({ ...prev, ...patch }));
      onUpdateSettings(patch);
      savedSnapshotRef.current = JSON.stringify(normalizeSettingsForSave({ ...formData, ...patch }));
      setShow2faSecrets(true);
      showSettingsNotice(
        isEn
          ? '2FA is ON — scan the QR code below with Google Authenticator before your next login.'
          : '2FA فعال ہو گیا ہے — اگلے لاگ ان سے پہلے نیچے دیا گیا QR کوڈ Google Authenticator سے اسکین کریں۔'
      );
      return;
    }
    setFormData((prev) => ({ ...prev, twoFactorAdminRequired: nextVal }));
    onUpdateSettings({ twoFactorAdminRequired: nextVal });
    savedSnapshotRef.current = JSON.stringify(
      normalizeSettingsForSave({ ...formData, twoFactorAdminRequired: nextVal })
    );
  };

  // Round-15 D14: copy with real success/failure feedback.
  const handleCopyText = async (
    text: string,
    setCopied: (v: boolean) => void,
    label: string
  ) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      setLanCopyMsg({
        ok: true,
        text: isEn ? `${label} copied to clipboard.` : `${label} کاپی ہو گیا ہے۔`,
      });
    } else {
      setLanCopyMsg({
        ok: false,
        text: isEn
          ? `Could not copy automatically — please copy the ${label.toLowerCase()} manually.`
          : `خودکار کاپی نہیں ہو سکی — براہ کرم ${label} خود کاپی کریں۔`,
      });
    }
    setTimeout(() => setLanCopyMsg(null), 4000);
  };

  // Round-15 D14/D21: set a real LAN sync PIN (no fake fallback PIN).
  const handleSetLanPin = () => {
    const pin = lanPinInput.trim();
    if (!validateLanPin(pin).ok) {
      setLanPinMsg({
        ok: false,
        text: isEn
          ? 'LAN PIN must be 4 to 8 digits (numbers only).'
          : 'LAN پن 4 سے 8 ہندسوں پر مشتمل ہونا چاہیے (صرف نمبر)۔',
      });
      return;
    }
    setFormData((prev) => ({ ...prev, lanSyncPin: pin }));
    onUpdateSettings({ lanSyncPin: pin });
    savedSnapshotRef.current = JSON.stringify(normalizeSettingsForSave({ ...formData, lanSyncPin: pin }));
    setLanPinInput('');
    setShowLanPin(true);
    setLanPinMsg({
      ok: true,
      text: isEn ? 'LAN sync PIN saved.' : 'LAN ہم آہنگی پن محفوظ ہو گیا ہے۔',
    });
    setTimeout(() => setLanPinMsg(null), 4000);
  };

  // Round-15 D14: Sync Family Groups — recompute sibling groups from
  // live student data, refresh listeners, and report real counts.
  const handleSyncFamilyGroups = () => {
    setMaintenanceBusy('family');
    try {
      const groups = dataService.getFamilyGroups();
      const siblingGroups = groups.filter((g) => g.students.length > 1);
      const groupedStudents = groups.reduce((sum, g) => sum + g.students.length, 0);
      dataService.addAuditLog(
        'Family Groups Sync',
        `Synced ${groups.length} family groups (${siblingGroups.length} sibling groups, ${groupedStudents} students)`
      );
      window.dispatchEvent(new Event('madrasa_db_ready'));
      setMaintenanceResult({
        title: isEn ? 'Family Groups Synced' : 'فیملی گروپس ہم آہنگ ہو گئے',
        ok: true,
        lines: [
          isEn ? `Total family groups: ${groups.length}` : `کل فیملی گروپس: ${groups.length}`,
          isEn
            ? `Sibling groups (2+ children): ${siblingGroups.length}`
            : `بہن بھائی والے گروپس (2+ بچے): ${siblingGroups.length}`,
          isEn ? `Students grouped: ${groupedStudents}` : `گروپ شدہ طلباء: ${groupedStudents}`,
        ],
      });
    } catch (err: any) {
      setMaintenanceResult({
        title: isEn ? 'Family Sync Failed' : 'فیملی ہم آہنگی ناکام',
        ok: false,
        lines: [err?.message || (isEn ? 'Unknown error' : 'نامعلوم خرابی')],
      });
    } finally {
      setMaintenanceBusy(null);
    }
  };

  // Round-15 D14: Run Audit — real integrity checks over live data,
  // with an audit-log entry and a readable result list.
  const handleRunAudit = () => {
    setMaintenanceBusy('audit');
    try {
      const students = dataService.getStudents();
      const teachers = dataService.getTeachers();
      const classes = dataService.getClasses();
      const fees = dataService.getFees();
      const attendance = dataService.getAttendance();
      const auditLogs = dataService.getAuditLogs();
      const activeStudents = students.filter((s) => s.status !== 'Graduated' && s.status !== 'LeftMadrasa');
      const classIds = new Set(classes.map((c) => c.id));
      const studentIds = new Set(students.map((s) => s.id));

      const orphanClassStudents = activeStudents.filter((s) => s.classId && !classIds.has(s.classId));
      const orphanFees = fees.filter((f) => f.studentId && !studentIds.has(f.studentId));
      const admissionCounts = new Map<string, number>();
      for (const s of students) {
        const adm = String(s.admissionNo || '').trim().toLowerCase();
        if (adm) admissionCounts.set(adm, (admissionCounts.get(adm) || 0) + 1);
      }
      const duplicateAdmissions = [...admissionCounts.values()].filter((n) => n > 1).length;
      const missingPhone = activeStudents.filter((s) => !(s.guardianPhone || s.phone || s.whatsapp)).length;

      const issues =
        orphanClassStudents.length + orphanFees.length + duplicateAdmissions + missingPhone;

      const lines: string[] = [
        isEn
          ? `Records: ${activeStudents.length} active students, ${teachers.length} teachers, ${classes.length} classes, ${fees.length} fee records, ${attendance.length} attendance records`
          : `ریکارڈز: ${activeStudents.length} فعال طلباء، ${teachers.length} اساتذہ، ${classes.length} کلاسز، ${fees.length} فیس ریکارڈ، ${attendance.length} حاضری ریکارڈ`,
        orphanClassStudents.length === 0
          ? isEn ? '✓ Every active student belongs to an existing class' : '✓ ہر فعال طالب علم موجودہ کلاس میں ہے'
          : isEn
          ? `⚠ ${orphanClassStudents.length} student(s) point to a missing class`
          : `⚠ ${orphanClassStudents.length} طالب علم غائب کلاس کی طرف اشارہ کرتے ہیں`,
        orphanFees.length === 0
          ? isEn ? '✓ Every fee record belongs to an existing student' : '✓ ہر فیس ریکارڈ موجودہ طالب علم کا ہے'
          : isEn
          ? `⚠ ${orphanFees.length} fee record(s) belong to a missing student`
          : `⚠ ${orphanFees.length} فیس ریکارڈ غائب طالب علم کے ہیں`,
        duplicateAdmissions === 0
          ? isEn ? '✓ No duplicate admission numbers' : '✓ داخلہ نمبرز میں کوئی تکرار نہیں'
          : isEn
          ? `⚠ ${duplicateAdmissions} admission number(s) are duplicated`
          : `⚠ ${duplicateAdmissions} داخلہ نمبر دہرائے گئے ہیں`,
        missingPhone === 0
          ? isEn ? '✓ Every active student has a guardian phone' : '✓ ہر فعال طالب علم کا سرپرست فون موجود ہے'
          : isEn
          ? `⚠ ${missingPhone} active student(s) have no guardian phone`
          : `⚠ ${missingPhone} فعال طلباء کا سرپرست فون موجود نہیں`,
        isEn ? `Audit log entries on record: ${auditLogs.length}` : `آڈٹ لاگ اندراجات: ${auditLogs.length}`,
      ];

      dataService.addAuditLog(
        'System Audit',
        `Audit completed: ${issues} issue(s) found across ${activeStudents.length} active students`
      );
      refreshAuditLogEntries();

      setMaintenanceResult({
        title:
          issues === 0
            ? isEn ? 'Audit Complete — No Issues Found' : 'آڈٹ مکمل — کوئی مسئلہ نہیں ملا'
            : isEn ? `Audit Complete — ${issues} Issue(s) Found` : `آڈٹ مکمل — ${issues} مسائل ملے`,
        ok: issues === 0,
        lines,
      });
    } catch (err: any) {
      setMaintenanceResult({
        title: isEn ? 'Audit Failed' : 'آڈٹ ناکام',
        ok: false,
        lines: [err?.message || (isEn ? 'Unknown error' : 'نامعلوم خرابی')],
      });
    } finally {
      setMaintenanceBusy(null);
    }
  };

  return (
    <div className="space-y-6 pb-20 lg:pb-8">
      {/* Header */}
      <div>
        <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
          <Settings className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
          {isEn ? 'System Settings & Profile' : 'تنظیمات و پروفائل'}
        </h2>
        <p className="text-xs text-stone-500 dark:text-stone-400">
          {isEn
            ? 'School profile & branding, academic year, DMC transcript configuration, and cloud backup'
            : 'ادارے کی بنیادی معلومات، تعلیمی سال، رابطہ نمبرز، ڈی ایم سی اور کلاؤڈ ڈیٹا بیک اپ'}
        </p>
      </div>

      {savedSuccess && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <Check className="h-4 w-4 text-emerald-600" />
          تنظیمات کامیابی سے محفوظ ہو گئی ہیں۔
        </div>
      )}

      {settingsErrorMsg && (
        <div role="alert" className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          {settingsErrorMsg}
        </div>
      )}

      {settingsNoticeMsg && (
        <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-amber-600 shrink-0" />
          {settingsNoticeMsg}
        </div>
      )}


      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Profile Form */}
        <div className="lg:col-span-8 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 p-6 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 pb-3 border-b border-stone-100 dark:border-stone-800">
            <div>
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <Building2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                اسکول و ادارے کی بنیادی معلومات (School Profile & Branding)
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                یہاں اسکول کا نام، پتہ، رابطہ نمبر اور پرنسپل کا نام تبدیل کریں — یہ تمام سلپس، لاگ ان اور پورٹل پر فوری لاگو ہوگا۔
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 self-start sm:self-auto">
              Live Dynamic Sync
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* School Names: English & Urdu */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  اسکول کا نام (انگلش - English Name) *
                </label>
                <input
                  type="text"
                  required
                  value={formData.schoolNameEn || formData.madrasaNameEn || ''}
                  onChange={(e) => setFormData({ 
                    ...formData, 
                    schoolNameEn: e.target.value,
                    madrasaNameEn: e.target.value 
                  })}
                  placeholder="e.g. Oxford Grammar Public School"
                  className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  اسکول کا نام (اردو - Urdu Name) *
                </label>
                <input
                  type="text"
                  required
                  value={formData.schoolNameUr || formData.madrasaNameUr || ''}
                  onChange={(e) => setFormData({ 
                    ...formData, 
                    schoolNameUr: e.target.value,
                    madrasaNameUr: e.target.value 
                  })}
                  placeholder="مثال: آکسفورڈ گرامر پبلک اسکول"
                  className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {/* Principal Names: English & Urdu */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  پرنسپل / سربراہ ادارہ (English)
                </label>
                <input
                  type="text"
                  value={formData.principalNameEn || ''}
                  onChange={(e) => setFormData({ ...formData, principalNameEn: e.target.value, founderEn: e.target.value })}
                  placeholder="e.g. Prof. Muhammad Yaseen"
                  className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  پرنسپل / سربراہ ادارہ (اردو)
                </label>
                <input
                  type="text"
                  value={formData.principalNameUr || ''}
                  onChange={(e) => setFormData({ ...formData, principalNameUr: e.target.value, founderUr: e.target.value })}
                  placeholder="مثال: پروفیسر محمد یاسین"
                  className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {/* Contact Numbers & Academic Year */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  پرائمری رابطہ فون نمبر *
                </label>
                <input
                  type="text"
                  value={formData.phonePrimary}
                  onChange={(e) => setFormData({ ...formData, phonePrimary: e.target.value })}
                  className="w-full text-xs font-mono font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  ثانوی رابطہ فون نمبر
                </label>
                <input
                  type="text"
                  value={formData.phoneSecondary}
                  onChange={(e) => setFormData({ ...formData, phoneSecondary: e.target.value })}
                  className="w-full text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  تعلیمی سال (Academic Year)
                </label>
                <input
                  type="text"
                  value={formData.academicYear}
                  onChange={(e) => setFormData({ ...formData, academicYear: e.target.value })}
                  placeholder="2026/2027"
                  className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {/* Address English & Urdu */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  کیمپس کا پتہ (English Address)
                </label>
                <input
                  type="text"
                  value={formData.address || ''}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  placeholder="e.g. Model Town, Airport Road, Quetta"
                  className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  کیمپس کا پتہ (اردو - Urdu Address)
                </label>
                <input
                  type="text"
                  value={formData.addressUr || ''}
                  onChange={(e) => setFormData({ ...formData, addressUr: e.target.value })}
                  placeholder="مثال: ماڈل ٹاؤن، ایئرپورٹ روڈ، کوئٹہ"
                  className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {/* Registration & Email */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  {isEn ? 'Registration No.' : 'رجسٹریشن نمبر'}
                </label>
                <input
                  type="text"
                  value={formData.registrationNo || ''}
                  onChange={(e) => setFormData({ ...formData, registrationNo: e.target.value })}
                  placeholder="REG-SCH-2026/889"
                  className="w-full text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  {isEn ? 'Official Email' : 'ای میل ایڈریس'}
                </label>
                <input
                  type="email"
                  value={formData.email || ''}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="info@institute.edu.pk"
                  className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {/* Logo & Login Banner Upload Section */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-stone-50/80 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700">
              {/* Logo Upload Card */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-stone-900 dark:text-stone-100">
                  {isEn ? 'School Logo (Upload or URL)' : 'اسکول لوگو (فائل یا لنک)'}
                </label>
                <div className="flex items-center gap-3">
                  <div className="h-14 w-14 rounded-full border-2 border-emerald-500 overflow-hidden bg-white shrink-0 shadow-xs flex items-center justify-center">
                    {formData.logoUrl ? (
                      <img src={formData.logoUrl} alt="Logo Preview" className="h-full w-full object-cover" />
                    ) : (
                      <Image className="h-6 w-6 text-stone-400" />
                    )}
                  </div>
                  <div className="flex-1 space-y-1">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-stone-700 border border-stone-300 dark:border-stone-600 text-xs font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-100 cursor-pointer transition-colors shadow-2xs">
                      <Upload className="h-3.5 w-3.5 text-emerald-600" />
                      <span>{isEn ? 'Choose Image' : 'لوگو منتخب کریں'}</span>
                      <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                    </label>
                    {formData.logoUrl && (
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, logoUrl: '' })}
                        className="text-[10px] text-rose-600 hover:underline block cursor-pointer"
                      >
                        {isEn ? 'Remove Logo' : 'لوگو ہٹائیں'}
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="text"
                  value={formData.logoUrl || ''}
                  onChange={(e) => setFormData({ ...formData, logoUrl: e.target.value })}
                  placeholder="./assets/logo.jpg"
                  className="w-full text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 font-mono"
                />
                {/* Round-14: logo scale control — applies to challan print,
                    ID cards and the student portal header. */}
                <div className="pt-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-stone-700 dark:text-stone-200">
                      {isEn ? 'Logo Scale (Challan / ID Card / Portal)' : 'لوگو سائز (چالان / آئی ڈی کارڈ / پورٹل)'}
                    </label>
                    <span className="text-[11px] font-mono font-bold text-emerald-600">{formData.logoScale || 100}%</span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={200}
                    step={5}
                    value={formData.logoScale || 100}
                    onChange={(e) => setFormData({ ...formData, logoScale: Number(e.target.value) })}
                    className="w-full accent-emerald-600 cursor-pointer"
                    aria-label={isEn ? 'Logo scale' : 'لوگو سائز'}
                  />
                  {formData.logoUrl && (
                    <div className="mt-1 flex items-center justify-center rounded-xl border border-dashed border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900 py-2 overflow-hidden">
                      <img
                        src={formData.logoUrl}
                        alt="Logo scale preview"
                        className="object-contain"
                        style={{ height: `${Math.round(36 * ((formData.logoScale || 100) / 100))}px`, maxWidth: '160px' }}
                      />
                    </div>
                  )}
                </div>

                {/* Slip header options: what prints at the top of challans,
                    receipts and ID cards — Logo / Name / Logo+Name / Custom
                    Image, with name & image scaling and alignment. */}
                <div className="pt-2 space-y-2">
                  <label className="text-[11px] font-bold text-stone-700 dark:text-stone-200">
                    {isEn ? 'Slip Header (Challan / Receipt / ID Card Top)' : 'سلپ ہیڈر (چالان / رسید / آئی ڈی کارڈ کے اوپر)'}
                  </label>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={isEn ? 'Slip header mode' : 'سلپ ہیڈر موڈ'}>
                    {([
                      { key: 'logo', en: 'Logo', ur: 'لوگو' },
                      { key: 'name', en: 'School Name', ur: 'اسکول نام' },
                      { key: 'logo_name', en: 'Logo + Name', ur: 'لوگو + نام' },
                      { key: 'custom_image', en: 'Custom Image', ur: 'کسٹم تصویر' },
                    ] as const).map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => setFormData({ ...formData, slipHeaderMode: m.key })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                          (formData.slipHeaderMode || 'logo_name') === m.key
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 border-stone-300 dark:border-stone-600'
                        }`}
                      >
                        {isEn ? m.en : m.ur}
                      </button>
                    ))}
                  </div>

                  {(formData.slipHeaderMode || 'logo_name') === 'custom_image' && (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <label className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-stone-800 text-white cursor-pointer">
                          {isEn ? 'Upload Header Image' : 'ہیڈر تصویر اپ لوڈ کریں'}
                          <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleSlipHeaderImageUpload} />
                        </label>
                        {formData.slipHeaderImageUrl && (
                          <button
                            type="button"
                            onClick={() => setFormData({ ...formData, slipHeaderImageUrl: '' })}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-100 text-rose-700 border border-rose-300 cursor-pointer"
                          >
                            {isEn ? 'Remove' : 'حذف کریں'}
                          </button>
                        )}
                      </div>
                      <div>
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] font-bold text-stone-700 dark:text-stone-200">
                            {isEn ? 'Header Image Size' : 'ہیڈر تصویر سائز'}
                          </label>
                          <span className="text-[11px] font-mono font-bold text-emerald-600">{formData.slipHeaderImageScale || 100}%</span>
                        </div>
                        <input
                          type="range"
                          min={50}
                          max={300}
                          step={5}
                          value={formData.slipHeaderImageScale || 100}
                          onChange={(e) => setFormData({ ...formData, slipHeaderImageScale: Number(e.target.value) })}
                          className="w-full accent-emerald-600 cursor-pointer"
                          aria-label={isEn ? 'Header image size' : 'ہیڈر تصویر سائز'}
                        />
                      </div>
                    </div>
                  )}

                  {(formData.slipHeaderMode || 'logo_name') !== 'custom_image' && (formData.slipHeaderMode || 'logo_name') !== 'logo' && (
                    <div>
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-bold text-stone-700 dark:text-stone-200">
                          {isEn ? 'School Name Size' : 'اسکول نام سائز'}
                        </label>
                        <span className="text-[11px] font-mono font-bold text-emerald-600">{formData.slipHeaderNameScale || 100}%</span>
                      </div>
                      <input
                        type="range"
                        min={100}
                        max={300}
                        step={5}
                        value={formData.slipHeaderNameScale || 100}
                        onChange={(e) => setFormData({ ...formData, slipHeaderNameScale: Number(e.target.value) })}
                        className="w-full accent-emerald-600 cursor-pointer"
                        aria-label={isEn ? 'School name size' : 'اسکول نام سائز'}
                      />
                      <label className="flex items-center gap-2 text-[11px] font-bold text-stone-700 dark:text-stone-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formData.slipHeaderNameBold !== false}
                          onChange={(e) => setFormData({ ...formData, slipHeaderNameBold: e.target.checked })}
                          className="accent-emerald-600"
                        />
                        {isEn ? 'Bold school name' : 'اسکول نام موٹا (Bold)'}
                      </label>
                    </div>
                  )}

                  <div className="flex items-center gap-1.5" role="group" aria-label={isEn ? 'Header alignment' : 'ہیڈر سیدھ'}>
                    <span className="text-[11px] font-bold text-stone-700 dark:text-stone-200">{isEn ? 'Align:' : 'سیدھ:'}</span>
                    {([
                      { key: 'left', en: 'Left', ur: 'بائیں' },
                      { key: 'center', en: 'Center', ur: 'درمیان' },
                      { key: 'right', en: 'Right', ur: 'دائیں' },
                    ] as const).map((a) => (
                      <button
                        key={a.key}
                        type="button"
                        onClick={() => setFormData({ ...formData, slipHeaderAlign: a.key })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                          (formData.slipHeaderAlign || 'center') === a.key
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 border-stone-300 dark:border-stone-600'
                        }`}
                      >
                        {isEn ? a.en : a.ur}
                      </button>
                    ))}
                  </div>

                  {/* Live preview of the printed slip header */}
                  <div className="rounded-xl border border-dashed border-stone-300 dark:border-stone-600 bg-white py-2 px-3 overflow-hidden">
                    <SlipHeader
                      settings={formData}
                      name={isEn ? (formData.schoolNameEn || formData.madrasaNameEn || 'School Name') : (formData.schoolNameUr || formData.madrasaNameUr || 'اسکول نام')}
                      baseNamePx={14}
                      baseImagePx={36}
                      maxImageWidthPx={160}
                      nameClassName="text-stone-900"
                    />
                  </div>
                </div>

                {/* Sidebar background: artwork behind the glass sidebar —
                    default art / custom image / logo / brand name / none,
                    with a visibility slider and a live mini preview. */}
                <div className="pt-2 space-y-2">
                  <label className="text-[11px] font-bold text-stone-700 dark:text-stone-200">
                    {isEn ? 'Sidebar Background (Glass Menu Artwork)' : 'سائیڈ بار پس منظر (گلاس مینیو آرٹ)'}
                  </label>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={isEn ? 'Sidebar background mode' : 'سائیڈ بار پس منظر موڈ'}>
                    {([
                      { key: 'default', en: 'Default Art', ur: 'ڈیفالٹ آرٹ' },
                      { key: 'custom', en: 'Custom Image', ur: 'کسٹم تصویر' },
                      { key: 'logo', en: 'Logo', ur: 'لوگو' },
                      { key: 'brand', en: 'Brand Name', ur: 'برانڈ نام' },
                      { key: 'none', en: 'None (Plain Glass)', ur: 'کوئی نہیں (سادہ گلاس)' },
                    ] as const).map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => setFormData({ ...formData, sidebarBgMode: m.key })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                          (formData.sidebarBgMode || 'default') === m.key
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 border-stone-300 dark:border-stone-600'
                        }`}
                      >
                        {isEn ? m.en : m.ur}
                      </button>
                    ))}
                  </div>

                  {(formData.sidebarBgMode || 'default') === 'custom' && (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <label className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-stone-800 text-white cursor-pointer">
                          {isEn ? 'Upload Background Image' : 'پس منظر تصویر اپ لوڈ کریں'}
                          <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleSidebarBgImageUpload} />
                        </label>
                        {formData.sidebarBgImageUrl && (
                          <button
                            type="button"
                            onClick={() => setFormData({ ...formData, sidebarBgImageUrl: '' })}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-100 text-rose-700 border border-rose-300 cursor-pointer"
                          >
                            {isEn ? 'Remove' : 'حذف کریں'}
                          </button>
                        )}
                      </div>
                      <p className="text-[10px] text-stone-500 dark:text-stone-400">
                        {isEn
                          ? 'PNG / JPG / WebP, up to 10MB — resized automatically. Shown behind the glass menu.'
                          : 'PNG / JPG / WebP، 10MB تک — خودکار سائز ہو جائے گا۔ گلاس مینیو کے پیچھے نظر آئے گا۔'}
                      </p>
                      {!formData.sidebarBgImageUrl && (
                        <p className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                          {isEn
                            ? 'No image uploaded yet — the default artwork will show until you upload one.'
                            : 'ابھی کوئی تصویر اپ لوڈ نہیں — اپ لوڈ کرنے تک ڈیفالٹ آرٹ نظر آئے گا۔'}
                        </p>
                      )}
                    </div>
                  )}

                  {(formData.sidebarBgMode || 'default') === 'logo' && !formData.logoUrl && (
                    <p className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                      {isEn
                        ? 'No school logo uploaded yet — upload a logo above, or the default artwork will show.'
                        : 'ابھی اسکول لوگو اپ لوڈ نہیں — اوپر لوگو اپ لوڈ کریں، ورنہ ڈیفالٹ آرٹ نظر آئے گا۔'}
                    </p>
                  )}

                  {(formData.sidebarBgMode || 'default') !== 'none' && (
                    <div>
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-bold text-stone-700 dark:text-stone-200">
                          {isEn ? 'Background Visibility' : 'پس منظر کی نمایاں پن'}
                        </label>
                        <span className="text-[11px] font-mono font-bold text-emerald-600">{clampSidebarBgVisibility(formData.sidebarBgVisibility)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={clampSidebarBgVisibility(formData.sidebarBgVisibility)}
                        onChange={(e) => setFormData({ ...formData, sidebarBgVisibility: Number(e.target.value) })}
                        className="w-full accent-emerald-600 cursor-pointer"
                        aria-label={isEn ? 'Sidebar background visibility' : 'سائیڈ بار پس منظر کی نمایاں پن'}
                      />
                    </div>
                  )}

                  {/* Live mini-sidebar preview (uses unsaved form values) */}
                  {(() => {
                    const previewBg = resolveSidebarBg(
                      formData,
                      isEn ? (formData.schoolNameEn || formData.madrasaNameEn || 'School Name') : (formData.schoolNameUr || formData.madrasaNameUr || 'اسکول نام')
                    );
                    return (
                      <div className="flex items-start gap-3">
                        <div
                          data-sb-bg={previewBg.effectiveMode}
                          style={previewBg.cssVars as React.CSSProperties}
                          className="dark awais-sidebar-art relative w-40 h-52 rounded-2xl overflow-hidden shrink-0 shadow-md"
                          aria-hidden="true"
                        >
                          {previewBg.watermark && (
                            <div className="sidebar-bg-watermark" style={{ opacity: sidebarWatermarkOpacity(previewBg.visibility), fontSize: '26px' }}>
                              {previewBg.watermark}
                            </div>
                          )}
                          <div className="relative z-10 p-2.5 space-y-1.5">
                            <div className="text-[9px] font-black text-[#9CFFE3] truncate">
                              {isEn ? (formData.schoolNameEn || formData.madrasaNameEn || 'School Name') : (formData.schoolNameUr || formData.madrasaNameUr || 'اسکول نام')}
                            </div>
                            {['Dashboard', 'Students', 'Fees', 'Settings'].map((row, i) => (
                              <div
                                key={row}
                                className={`rounded-lg px-2 py-1 text-[9px] font-bold ${
                                  i === 0 ? 'bg-emerald-950/90 text-[#39FFC8] border border-[#39FFC8]/40' : 'text-stone-300'
                                }`}
                              >
                                {row}
                              </div>
                            ))}
                          </div>
                        </div>
                        <p className="text-[10px] text-stone-500 dark:text-stone-400 leading-relaxed">
                          {isEn
                            ? 'Live preview — this is how the glass sidebar will look. Menu text stays readable in every mode. Applies to the desktop sidebar, collapsed rail and mobile menu after Save.'
                            : 'لائیو پیش نظارہ — گلاس سائیڈ بار ایسا نظر آئے گا۔ ہر موڈ میں مینیو متن پڑھنے کے قابل رہتا ہے۔ محفوظ کرنے کے بعد ڈیسک ٹاپ سائیڈ بار، چھوٹی ریل اور موبائل مینیو پر لاگو ہوگا۔'}
                          {previewBg.fellBack && (
                            <span className="block mt-1 font-bold text-amber-600 dark:text-amber-400">
                              {isEn ? 'Showing default artwork (fallback).' : 'ڈیفالٹ آرٹ نظر آ رہا ہے (فال بیک)۔'}
                            </span>
                          )}
                        </p>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Login Banner Upload Card */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-stone-900 dark:text-stone-100">
                  {isEn ? 'Login Page Campus Photo / Banner' : 'لاگ ان اسکرین کا کیمپس فوٹو / بینر'}
                </label>
                <div className="flex items-center gap-3">
                  <div className="h-14 w-24 rounded-xl border-2 border-teal-500 overflow-hidden bg-black/20 shrink-0 shadow-xs flex items-center justify-center">
                    {formData.loginBannerUrl ? (
                      <img src={formData.loginBannerUrl} alt="Banner Preview" className="h-full w-full object-cover" />
                    ) : (
                      <span className="text-[9px] text-stone-500 dark:text-stone-300 font-mono text-center">Default Artwork</span>
                    )}
                  </div>
                  <div className="flex-1 space-y-1">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-stone-700 border border-stone-300 dark:border-stone-600 text-xs font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-100 cursor-pointer transition-colors shadow-2xs">
                      <Upload className="h-3.5 w-3.5 text-teal-600" />
                      <span>{isEn ? 'Upload Campus Photo' : 'کیمپس تصویر اپ لوڈ کریں'}</span>
                      <input type="file" accept="image/*" onChange={handleBannerUpload} className="hidden" />
                    </label>
                    {formData.loginBannerUrl && (
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, loginBannerUrl: '' })}
                        className="text-[10px] text-rose-600 hover:underline block cursor-pointer"
                      >
                        {isEn ? 'Reset to Default' : 'ڈیفالٹ تصویر پر لائیں'}
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="text"
                  value={formData.loginBannerUrl || ''}
                  onChange={(e) => setFormData({ ...formData, loginBannerUrl: e.target.value })}
                  placeholder="https://example.com/campus.jpg"
                  aria-invalid={!validateBannerUrl(formData.loginBannerUrl).ok}
                  className={`w-full text-xs bg-white dark:bg-stone-800 border rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 font-mono ${
                    validateBannerUrl(formData.loginBannerUrl).ok
                      ? 'border-stone-200 dark:border-stone-700'
                      : 'border-rose-400 dark:border-rose-600'
                  }`}
                />
                {!validateBannerUrl(formData.loginBannerUrl).ok && (
                  <p className="text-[10px] font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
                    <AlertCircle className="h-3 w-3 shrink-0" />
                    {isEn
                      ? 'Enter a valid https:// image URL — invalid links are not saved.'
                      : 'درست https:// تصویری لنک درج کریں — غلط لنک محفوظ نہیں ہوگا۔'}
                  </p>
                )}
              </div>
            </div>

            {/* Login Interface Designer (Title, Subtitle, Color Theme & Live Preview) */}
            {(() => {
              const previewTheme = resolveLoginTheme(formData, isEn);
              return (
                <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-slate-50 to-stone-100/80 dark:from-stone-800/70 dark:to-stone-900/80 border border-stone-200 dark:border-stone-700 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-stone-200 dark:border-stone-700">
                    <div>
                      <h4 className="text-xs sm:text-sm font-black text-stone-900 dark:text-stone-100 flex items-center gap-2">
                        <Palette className="h-4 w-4 text-emerald-600" />
                        <span>{isEn ? 'Login Interface Designer (Title, Image & Theme Color)' : 'لاگ ان اسکرین ڈیزائنر (عنوان، تصویر اور کلر تھیم)'}</span>
                      </h4>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400">
                        {isEn ? 'Customize your login page headline, tagline, theme color, and footer contact.' : 'لاگ ان پیج کا ٹائٹل، ذیلی عبارت، کلر تھیم اور فوٹر رابطہ تفصیلات تبدیل کریں۔'}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    <div className="lg:col-span-7 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                            {isEn ? 'Login Headline (English)' : 'لاگ ان ٹائٹل (انگلش)'}
                          </label>
                          <input
                            type="text"
                            value={formData.loginTitleEn || ''}
                            onChange={(e) => setFormData({ ...formData, loginTitleEn: e.target.value })}
                            placeholder={formData.schoolNameEn || 'Institute Name'}
                            className="w-full text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                            {isEn ? 'Login Headline (Urdu)' : 'لاگ ان ٹائٹل (اردو)'}
                          </label>
                          <input
                            type="text"
                            value={formData.loginTitleUr || ''}
                            onChange={(e) => setFormData({ ...formData, loginTitleUr: e.target.value })}
                            placeholder={formData.schoolNameUr || 'ادارے کا نام'}
                            className="w-full text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                            {isEn ? 'Login Subtitle / Tagline (English)' : 'لاگ ان ذیلی عبارت (انگلش)'}
                          </label>
                          <input
                            type="text"
                            value={formData.loginSubtitleEn || ''}
                            onChange={(e) => setFormData({ ...formData, loginSubtitleEn: e.target.value })}
                            placeholder="Academic ERP & Multi-Role Educational Cloud Portal"
                            className="w-full text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                            {isEn ? 'Login Subtitle / Tagline (Urdu)' : 'لاگ ان ذیلی عبارت (اردو)'}
                          </label>
                          <input
                            type="text"
                            value={formData.loginSubtitleUr || ''}
                            onChange={(e) => setFormData({ ...formData, loginSubtitleUr: e.target.value })}
                            placeholder="تعلیمی و تدریسی اکیڈمک کلاؤڈ پورٹل"
                            className="w-full text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1.5">
                          {isEn ? 'Login Accent Theme & Color' : 'لاگ ان کلر تھیم اور رنگ'}
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                          {Object.values(LOGIN_THEME_PRESETS).map((preset) => {
                            const selected = (formData.loginHeroPreset || 'emerald') === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => setFormData({
                                  ...formData,
                                  loginHeroPreset: preset.id as LoginHeroPresetId,
                                  loginThemeColor: preset.primaryHex,
                                })}
                                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border transition-all cursor-pointer ${
                                  selected
                                    ? 'border-stone-900 dark:border-white bg-white dark:bg-stone-700 shadow-xs'
                                    : 'border-stone-200 dark:border-stone-700 bg-white/60 dark:bg-stone-800/60 hover:bg-white dark:hover:bg-stone-700'
                                }`}
                              >
                                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: preset.primaryHex }} />
                                <span className="text-stone-800 dark:text-stone-200">{isEn ? (LOGIN_PRESET_SHORT_LABEL_EN[preset.id] || preset.labelEn) : preset.labelUr.split(' ')[0]}</span>
                              </button>
                            );
                          })}
                          <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-800 text-[11px] font-bold text-stone-700 dark:text-stone-200 cursor-pointer">
                            <input
                              type="color"
                              value={formData.loginThemeColor || '#0A6B63'}
                              onChange={(e) => setFormData({
                                ...formData,
                                loginHeroPreset: 'custom',
                                loginThemeColor: e.target.value,
                              })}
                              className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                            />
                            <span>{isEn ? 'Custom' : 'اپنا رنگ'}</span>
                          </label>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] font-bold text-stone-700 dark:text-stone-300">
                          {isEn ? 'Show Address & Phone in Login Footer' : 'لاگ ان فوٹر پر پتہ اور فون نمبر دکھائیں'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, loginShowFooterContact: formData.loginShowFooterContact === false ? true : false })}
                          className={`px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                            formData.loginShowFooterContact !== false
                              ? 'bg-emerald-600 text-white'
                              : 'bg-stone-300 dark:bg-stone-700 text-stone-700 dark:text-stone-300'
                          }`}
                        >
                          {formData.loginShowFooterContact !== false ? (isEn ? 'Visible' : 'ظاہر') : (isEn ? 'Hidden' : 'مخفی')}
                        </button>
                      </div>
                    </div>

                    {/* Live Mini Login Preview */}
                    <div
                      className="preserve-dark lg:col-span-5 rounded-2xl p-4 text-white shadow-xl border border-white/15 space-y-3 relative overflow-hidden"
                      style={previewTheme.heroGradientStyle}
                    >
                      <div className="flex items-center justify-between text-[10px] uppercase tracking-wider opacity-80">
                        <span>{isEn ? 'Live Login Preview' : 'لائیو پری ویو'}</span>
                        <span className="px-2 py-0.5 rounded-full bg-black/30 font-mono">{previewTheme.accentHex}</span>
                      </div>
                      <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-black/35 border border-white/15">
                        <div className="w-10 h-10 rounded-xl bg-white/10 border border-amber-300/60 flex items-center justify-center overflow-hidden shrink-0">
                          {formData.logoUrl ? (
                            <img src={formData.logoUrl} alt="Logo" className="w-full h-full object-cover" />
                          ) : (
                            <GraduationCap className="w-5 h-5 text-amber-300" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-black truncate" style={{ color: previewTheme.titleHex }}>
                            {previewTheme.heroTitle}
                          </div>
                          <div className="text-[10px] text-white/80 truncate">{previewTheme.heroSubtitle}</div>
                        </div>
                      </div>
                      {formData.loginBannerUrl && (
                        <div className="rounded-xl overflow-hidden border border-white/20 h-20 bg-black/30">
                          <img src={formData.loginBannerUrl} alt="Login Banner" className="w-full h-full object-cover" />
                        </div>
                      )}
                      <div className="pt-1">
                        <div
                          className="w-full py-1.5 rounded-lg text-center text-[11px] font-black text-white shadow"
                          style={previewTheme.buttonStyle}
                        >
                          {isEn ? 'Sign In Button Color' : 'لاگ ان بٹن کا رنگ'}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Chanda / Donations Toggle */}
            <div className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-stone-900 dark:text-stone-100 block">
                  {isEn ? 'Enable Chanda & Donations Management' : 'چندہ و عطیات کا انتظام فعال کریں (Donations Module)'}
                </span>
                <span className="text-[11px] text-stone-500 dark:text-stone-400">
                  {isEn
                    ? 'Turn ON if your institute collects donations, charity, or Zakat funds. When OFF, donation tabs are hidden from Finance & Dashboard.'
                    : 'اگر آپ کا ادارہ چندہ، زکوٰۃ یا عطیات وصول کرتا ہے تو اسے آن کریں۔ ورنہ یہ بند رہے گا اور مالیات سے چندہ کا ماڈیول مخفی رہے گا۔'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setFormData({ ...formData, enableDonations: !formData.enableDonations })}
                className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  formData.enableDonations
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-stone-200 dark:bg-stone-700 text-stone-700 dark:text-stone-300'
                }`}
              >
                {formData.enableDonations ? (isEn ? 'Active (ON)' : 'فعال ہے (Active)') : (isEn ? 'Disabled (OFF)' : 'غیر فعال (OFF)')}
              </button>
            </div>

            {/* AI Assistant & Voice Control Center */}
            <div className="p-5 rounded-3xl bg-gradient-to-br from-emerald-500/10 via-teal-500/5 to-cyan-500/5 border-2 border-emerald-500/40 dark:border-emerald-500/30 space-y-4 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-emerald-200 dark:border-emerald-800/60">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-2xl bg-gradient-to-tr from-emerald-600 via-teal-600 to-cyan-600 text-white shadow-md shadow-emerald-600/20">
                    <Bot className="h-6 w-6" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="font-black text-sm text-stone-900 dark:text-stone-100">
                        {isEn
                          ? 'AI Assistant & Intelligent Speech Synthesis Controls'
                          : 'اسکول AI اسسٹنٹ و صوتی انٹیلی جنس کنٹرول سینٹر'}
                      </h4>
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-emerald-500/20 text-emerald-700 dark:text-[#39FFC8] border border-emerald-500/30">
                        Voice & Role AI
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                      {isEn
                        ? 'Configure AI assistant visibility, topbar quick launch button, Urdu/English speech synthesis, and role permissions.'
                        : 'اے آئی اسسٹنٹ کی ظاہری حالت، ٹاپ بار کوئیک بٹن، اردو/انگریزی آواز کی رفتار اور پورٹل رولز سیٹ کریں'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (formData.enableAiAssistant === false) {
                        showSettingsError(
                          isEn
                            ? 'The AI widget is OFF — turn it ON below first, then test.'
                            : 'AI وجٹ بند ہے — پہلے نیچے سے اسے آن کریں، پھر ٹیسٹ کریں۔'
                        );
                        return;
                      }
                      window.dispatchEvent(new CustomEvent('open_school_ai'));
                    }}
                    className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs shadow-sm flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                  >
                    <Bot className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Test AI Widget' : 'ٹیسٹ AI اسسٹنٹ'}</span>
                  </button>
                </div>
              </div>

              {/* Master AI Assistant Toggle */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-white dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 flex items-center justify-between shadow-2xs">
                  <div>
                    <span className="text-xs font-bold text-stone-900 dark:text-stone-100 block">
                      {isEn ? 'Floating AI Assistant Widget' : 'فلوٹنگ AI اسسٹنٹ وجٹ (Corner Widget)'}
                    </span>
                    <span className="text-[10px] text-stone-500 dark:text-stone-400">
                      {isEn ? 'Corner floating badge on bottom-right' : 'نیچے دائیں کونے میں مستقل AI روبوٹ آئیکن'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAiImmediateToggle('enableAiAssistant', formData.enableAiAssistant === false)}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      formData.enableAiAssistant !== false
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-stone-200 dark:bg-stone-700 text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    {formData.enableAiAssistant !== false ? (isEn ? 'ON' : 'فعال') : (isEn ? 'OFF' : 'بند')}
                  </button>
                </div>

                <div className="p-3.5 rounded-2xl bg-white dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 flex items-center justify-between shadow-2xs">
                  <div>
                    <span className="text-xs font-bold text-stone-900 dark:text-stone-100 block">
                      {isEn ? 'Topbar Quick Launch Button' : 'ٹاپ بار کوئیک AI بٹن (Topbar Launch)'}
                    </span>
                    <span className="text-[10px] text-stone-500 dark:text-stone-400">
                      {isEn ? 'Quick-access AI button in top navigation' : 'ہیڈر و ٹاپ نیویگیشن میں کوئیک AI بٹن'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAiImmediateToggle('enableAiTopbarButton', formData.enableAiTopbarButton === false)}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      formData.enableAiTopbarButton !== false
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-stone-200 dark:bg-stone-700 text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    {formData.enableAiTopbarButton !== false ? (isEn ? 'ON' : 'فعال') : (isEn ? 'OFF' : 'بند')}
                  </button>
                </div>
              </div>

              <p className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3 shrink-0" />
                {isEn
                  ? 'The two ON/OFF toggles above apply immediately — no need to press Save.'
                  : 'اوپر والے دونوں ON/OFF بٹن فوری لاگو ہوتے ہیں — Save دبانے کی ضرورت نہیں۔'}
              </p>

              {/* Voice, Language & Auto-Speak Options */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-2xl bg-white dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700">
                  <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Voice Language Detection' : 'زبان و صوتی طریقہ کار'}
                  </label>
                  <select
                    value={formData.aiVoiceLanguage || 'auto'}
                    onChange={(e) => setFormData({ ...formData, aiVoiceLanguage: e.target.value as any })}
                    className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-xl px-2.5 py-2 text-stone-900 dark:text-stone-100"
                  >
                    <option value="auto">{isEn ? '✨ Auto-Detect (Urdu/English)' : '✨ خودکار زبان سمجھیں (اردو/انگریزی)'}</option>
                    <option value="ur">🇵🇰 اردو میں بولے (Urdu Natural)</option>
                    <option value="en">🇬🇧 English Speech Only</option>
                  </select>
                </div>

                <div className="p-3 rounded-2xl bg-white dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700">
                  <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Speech Speed / Rate' : 'بولنے کی رفتار (Speed)'}
                  </label>
                  <select
                    value={formData.aiSpeechRate ?? 1.0}
                    onChange={(e) => setFormData({ ...formData, aiSpeechRate: parseFloat(e.target.value) })}
                    className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-xl px-2.5 py-2 text-stone-900 dark:text-stone-100"
                  >
                    <option value="0.8">0.8x (آہستہ / Slow)</option>
                    <option value="1.0">1.0x (معمول / Normal)</option>
                    <option value="1.2">1.2x (تیز / Fast)</option>
                  </select>
                </div>

                <div className="p-3 rounded-2xl bg-white dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 flex flex-col justify-between">
                  <div>
                    <span className="text-xs font-bold text-stone-900 dark:text-stone-100 block">
                      {isEn ? 'Auto-Speak Responses (TTS)' : 'خودکار بول کر جواب سنائے'}
                    </span>
                    <span className="text-[10px] text-stone-500 dark:text-stone-400">
                      {isEn ? 'Read responses aloud with speech' : 'ٹیکسٹ ٹو اسپیچ خودکار چلائیں'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, aiAutoSpeak: !formData.aiAutoSpeak })}
                    className={`mt-2 px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      formData.aiAutoSpeak
                        ? 'bg-amber-500 text-stone-900 shadow-xs'
                        : 'bg-stone-200 dark:bg-stone-700 text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    {formData.aiAutoSpeak ? (isEn ? 'Enabled (ON)' : 'فعال ہے (ON)') : (isEn ? 'Muted (OFF)' : 'بند ہے (OFF)')}
                  </button>
                </div>
              </div>

              {/* Role Permissions */}
              <div className="p-3.5 rounded-2xl bg-white dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700">
                <span className="text-xs font-bold text-stone-900 dark:text-stone-100 block mb-1">
                  {isEn ? 'Account Roles Access Permissions' : 'کن پورٹلز میں AI اسسٹنٹ دستیاب ہو (Role Permissions)'}
                </span>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 mb-3">
                  {isEn
                    ? 'Control which user types (Admin, Faculty Teachers, Students/Parents) can see and converse with the AI Assistant.'
                    : 'منتخب کریں کہ کن اکاؤنٹس کو AI اسسٹنٹ دستیاب ہو۔ ہر رول کے لیے الگ الگ ڈیٹا فلٹر ہوتا ہے۔'}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <label className="flex items-center gap-2 p-2 rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.aiRoleAccessAdmin !== false}
                      onChange={(e) => setFormData({ ...formData, aiRoleAccessAdmin: e.target.checked })}
                      className="rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
                      {isEn ? '🏛️ Admin Portal' : '🏛️ ایڈمن کنٹرول روم'}
                    </span>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.aiRoleAccessTeacher !== false}
                      onChange={(e) => setFormData({ ...formData, aiRoleAccessTeacher: e.target.checked })}
                      className="rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
                      {isEn ? '👨‍🏫 Teacher Desk' : '👨‍🏫 اساتذہ و فیکلٹی ڈیسک'}
                    </span>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.aiRoleAccessStudent !== false}
                      onChange={(e) => setFormData({ ...formData, aiRoleAccessStudent: e.target.checked })}
                      className="rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
                      {isEn ? '🎓 Student / Parent Portal' : '🎓 طلباء و سرپرست پورٹل'}
                    </span>
                  </label>
                </div>
              </div>
            </div>

            {/* International Billing & Multi-Currency Standards */}
            <div className="p-5 rounded-3xl bg-gradient-to-br from-emerald-500/10 via-teal-500/5 to-transparent border-2 border-emerald-500/40 dark:border-emerald-500/30 space-y-4 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-emerald-200 dark:border-emerald-800/60">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-600/20">
                    <Globe className="h-6 w-6" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="font-black text-sm text-stone-900 dark:text-stone-100">
                        {isEn
                          ? 'International Multi-Currency & Regional Billing Standards'
                          : 'بین الاقوامی ملٹی کرنسی و علاقائی بلنگ ترتیبات'}
                      </h4>
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                        Global Standard
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                      {isEn
                        ? 'Select country currency (PKR, USD, AED, SAR, EUR, GBP, etc.), symbol position, decimals, and VAT/tax.'
                        : 'ہر ملک کی کرنسی (روپیہ، ڈالر، درہم، ریال، یورو)، پوزیشن، اعشاریہ اور ٹیکس/VAT سیٹ کریں'}
                    </p>
                  </div>
                </div>

                <span className="self-start sm:self-auto px-3 py-1 rounded-xl bg-white dark:bg-stone-800 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 text-xs font-mono font-bold">
                  Active: {formData.currencyCode || 'PKR'} ({formData.currencySymbol || 'Rs.'})
                </span>
              </div>

              {/* 1-Click Country Presets */}
              <div>
                <label className="block text-xs font-bold text-stone-800 dark:text-stone-200 mb-1.5">
                  {isEn ? '1-Click Country & Regional Standards Presets:' : 'ایک کلک علاقائی و ملکی معیاری پری سیٹس:'}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                  {COUNTRY_PRESETS.map((preset) => {
                    const isSelected = (formData.countryPreset || 'PK') === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setFormData((prev) => ({
                            ...prev,
                            countryPreset: preset.id,
                            currencyCode: preset.currencyCode,
                            currencySymbol: preset.currencySymbol,
                            currencyPosition: preset.position,
                            currencyDecimalPlaces: preset.decimals,
                            currency: preset.currencyCode,
                            taxName: preset.taxName,
                            taxRate: preset.taxRate,
                            dateFormat: preset.dateFormat,
                          }));
                        }}
                        className={`p-2.5 rounded-2xl border text-start transition-all cursor-pointer flex flex-col justify-between ${
                          isSelected
                            ? 'bg-white dark:bg-stone-800 border-emerald-500 ring-2 ring-emerald-500/20 shadow-sm'
                            : 'bg-white/70 dark:bg-stone-900/60 border-stone-200 dark:border-stone-800 hover:border-emerald-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xl">{preset.flag}</span>
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                            {preset.currencyCode}
                          </span>
                        </div>
                        <div className="mt-1.5">
                          <span className="font-bold text-[11px] block text-stone-900 dark:text-stone-100 leading-tight">
                            {isEn ? preset.name : preset.nameUrdu}
                          </span>
                          <span className="text-[9px] text-stone-500 block font-mono mt-0.5">
                            {preset.currencySymbol} • {preset.decimals} dec
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Currency Dropdown & Custom Inputs Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
                {/* Currency Selector */}
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Standard Currency List' : 'معیاری کرنسی منتخب کریں'}
                  </label>
                  <select
                    value={formData.currencyCode || 'PKR'}
                    onChange={(e) => {
                      const code = e.target.value;
                      const found = SUPPORTED_CURRENCIES.find((c) => c.code === code);
                      if (found) {
                        setFormData((prev) => ({
                          ...prev,
                          currencyCode: found.code,
                          currencySymbol: found.symbol,
                          currencyPosition: found.defaultPosition,
                          currencyDecimalPlaces: found.defaultDecimals,
                          currency: found.code,
                          countryPreset: found.code === 'PKR' ? 'PK' : found.code === 'AED' ? 'AE' : found.code === 'SAR' ? 'SA' : found.code === 'USD' ? 'US' : found.code === 'GBP' ? 'GB' : 'CUSTOM',
                        }));
                      } else {
                        setFormData((prev) => ({
                          ...prev,
                          currencyCode: code,
                          countryPreset: 'CUSTOM',
                        }));
                      }
                    }}
                    className="w-full text-xs font-bold bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.countryFlag} {c.code} - {isEn ? c.name : c.nameUrdu} ({c.symbol})
                      </option>
                    ))}
                    <option value="CUSTOM">🌐 Custom Currency / دیگر کرنسی</option>
                  </select>
                </div>

                {/* Custom Currency Symbol */}
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Currency Symbol' : 'کرنسی علامت (Symbol)'}
                  </label>
                  <input
                    type="text"
                    value={formData.currencySymbol || ''}
                    onChange={(e) => setFormData({ ...formData, currencySymbol: e.target.value })}
                    placeholder="e.g. Rs., $, AED, SAR, €"
                    className="w-full text-xs font-bold font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {/* Symbol Position */}
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Symbol Position' : 'علامت کی پوزیشن'}
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, currencyPosition: 'prefix' })}
                      className={`py-2 px-2.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                        (formData.currencyPosition || 'prefix') === 'prefix'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      {isEn ? 'Prefix ($100)' : 'پہلے ($100)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, currencyPosition: 'suffix' })}
                      className={`py-2 px-2.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                        formData.currencyPosition === 'suffix'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      {isEn ? 'Suffix (100 AED)' : 'بعد میں (100 AED)'}
                    </button>
                  </div>
                </div>

                {/* Decimal Precision */}
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Decimal Places' : 'اعشاریہ (Decimal Places)'}
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, currencyDecimalPlaces: 0 })}
                      className={`py-2 px-2.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                        (formData.currencyDecimalPlaces ?? 0) === 0
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      0 ({isEn ? 'e.g. 5,000' : 'بغیر اعشاریہ'})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, currencyDecimalPlaces: 2 })}
                      className={`py-2 px-2.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                        formData.currencyDecimalPlaces === 2
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      2 ({isEn ? 'e.g. 5,000.00' : 'دو اعشاریہ'})
                    </button>
                  </div>
                </div>
              </div>

              {/* Interactive Live Currency Preview Card */}
              <div className="p-3.5 rounded-2xl bg-white dark:bg-stone-900 border border-emerald-200 dark:border-emerald-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span className="font-bold text-stone-800 dark:text-stone-200">
                    {isEn ? 'Live Billing Format Preview:' : 'لائیو فارمیٹ کا نمونہ:'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 font-mono font-bold text-xs">
                  <span className="px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700">
                    Student Fee: {formatCurrency(1500, formData)}
                  </span>
                  <span className="px-2.5 py-1 rounded-xl bg-teal-50 dark:bg-teal-950 text-teal-800 dark:text-teal-200 border border-teal-300 dark:border-teal-700">
                    Salary Slip: {formatCurrency(45000, formData)}
                  </span>
                  <span className="px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-950 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700">
                    Store Receipt: {formatCurrency(2850.5, formData)}
                  </span>
                </div>
              </div>

              {/* Regional Tax / VAT & Date Format Settings */}
              <div className="p-4 rounded-2xl bg-stone-50/90 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold text-stone-900 dark:text-stone-100 block">
                      {isEn ? 'Regional Tax / VAT Billing Engine' : 'ٹیکس و ویلیو ایڈڈ ٹیکس (VAT / Tax Engine)'}
                    </span>
                    <span className="text-[10px] text-stone-500">
                      {isEn
                        ? 'Enable VAT or regional sales tax for UAE (5%), KSA (15%), or custom tax compliance.'
                        : 'خلیجی ممالک (5% یو اے ای، 15% سعودی عرب) یا دیگر ٹیکس کا حساب فعال کریں'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, taxEnabled: !formData.taxEnabled })}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      formData.taxEnabled
                        ? 'bg-emerald-600 text-white'
                        : 'bg-stone-200 dark:bg-stone-700 text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    {formData.taxEnabled ? (isEn ? 'Tax Active (ON)' : 'ٹیکس فعال') : (isEn ? 'Tax Disabled (OFF)' : 'غیر فعال')}
                  </button>
                </div>

                {formData.taxEnabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-stone-200 dark:border-stone-700 animate-in fade-in">
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-400 mb-1">
                        {isEn ? 'Tax Label Name' : 'ٹیکس کا نام'}
                      </label>
                      <input
                        type="text"
                        value={formData.taxName || 'VAT'}
                        onChange={(e) => setFormData({ ...formData, taxName: e.target.value })}
                        placeholder="e.g. VAT, GST, Sales Tax"
                        className="w-full text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-400 mb-1">
                        {isEn ? 'Tax Rate (%)' : 'ٹیکس کی شرح (%)'}
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.1"
                        value={formData.taxRate ?? 5}
                        onChange={(e) => setFormData({ ...formData, taxRate: parseFloat(e.target.value) || 0 })}
                        className="w-full text-xs font-mono font-bold bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-400 mb-1">
                        {isEn ? 'Tax / TRN / NTN Number' : 'ٹیکس رجسٹریشن نمبر'}
                      </label>
                      <input
                        type="text"
                        value={formData.taxRegistrationNo || ''}
                        onChange={(e) => setFormData({ ...formData, taxRegistrationNo: e.target.value })}
                        placeholder="e.g. 100345678900003"
                        className="w-full text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Detailed Marks Certificate (DMC) Customization Section */}
            <div className="p-5 rounded-2xl bg-gradient-to-br from-amber-500/10 via-amber-500/5 to-transparent border-2 border-amber-400/40 dark:border-amber-500/30 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-amber-200 dark:border-amber-800/60">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-amber-500 text-white shadow-xs">
                    <Award className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="font-black text-sm text-stone-900 dark:text-stone-100">
                      {isEn ? 'Detailed Marks Certificate (DMC) Design & Settings' : 'تفصیلی تعلیمی رزلٹ کارڈ (DMC) ڈیزائن و ترتیبات'}
                    </h4>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      {isEn ? 'Customize certificate appearance, border themes, security QR, signatures and grading scale' : 'ڈی ایم سی کا ڈیزائن، بارڈر تھیم، تصدیقی کیو آر، دستخط اور عناصر کو اپنی مرضی کے مطابق آن یا آف کریں'}
                    </p>
                  </div>
                </div>
              </div>

              {/* DMC Theme Selection */}
              <div>
                <label className="block text-xs font-bold text-stone-800 dark:text-stone-200 mb-2">
                  {isEn ? 'DMC Certificate Border & Color Theme:' : 'ڈی ایم سی سرٹیفکیٹ بارڈر و کلر تھیم:'}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {[
                    { id: 'gold_luxury', label: isEn ? '👑 Imperial Gold Luxury' : '👑 امپیریل گولڈ لگژری', desc: 'Gold ornamental double frame' },
                    { id: 'academic_navy', label: isEn ? '🎓 Oxford Academic Navy' : '🎓 آکسفورڈ اکیڈمک نیوی', desc: 'Classic navy blue seal' },
                    { id: 'classic_emerald', label: isEn ? '🌿 Classic Emerald' : '🌿 کلاسک ایمرلڈ', desc: 'Traditional deep green border' },
                    { id: 'modern_minimal', label: isEn ? '⚡ Modern Minimalist' : '⚡ ماڈرن منیمسٹ', desc: 'Sleek dark monochrome' },
                  ].map((th) => (
                    <button
                      key={th.id}
                      type="button"
                      onClick={() => setFormData({ ...formData, dmcTheme: th.id as any })}
                      className={`p-3 rounded-xl border-2 text-start transition-all cursor-pointer ${
                        (formData.dmcTheme || 'gold_luxury') === th.id
                          ? 'bg-white dark:bg-stone-800 border-amber-500 shadow-md scale-[1.02]'
                          : 'bg-white/60 dark:bg-stone-900/60 border-stone-200 dark:border-stone-800 hover:border-amber-300'
                      }`}
                    >
                      <span className="font-bold text-xs block text-stone-900 dark:text-stone-100">{th.label}</span>
                      <span className="text-[10px] text-stone-500 block mt-0.5">{th.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* DMC Feature Toggles Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 pt-2">
                {[
                  { key: 'dmcShowQrCode', label: isEn ? 'Online Verification QR Code' : 'آن لائن تصدیقی کیو آر کوڈ' },
                  { key: 'dmcShowPosition', label: isEn ? 'Class Position / Rank' : 'کلاس پوزیشن / رینک' },
                  { key: 'dmcShowAttendance', label: isEn ? 'Annual Attendance Record %' : 'سالانہ حاضری فیصد' },
                  { key: 'dmcShowGradingScale', label: isEn ? 'Grading Scale Legend Table' : 'گریڈنگ اسکیل جدول' },
                  { key: 'dmcShowSignatures', label: isEn ? 'Signatures & Official Seal' : 'اساتذہ و پرنسپل کے دستخط و مہر' },
                  { key: 'dmcShowRemarks', label: isEn ? 'Evaluator Remarks' : 'استاد / ایویلیوایٹر کے ریمارکس' },
                ].map((item) => {
                  const isChecked = (formData as any)[item.key] !== false;
                  return (
                    <label
                      key={item.key}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 cursor-pointer text-xs font-semibold text-stone-800 dark:text-stone-200"
                    >
                      <span>{item.label}</span>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => setFormData({ ...formData, [item.key]: e.target.checked })}
                        className="rounded text-amber-600 focus:ring-amber-500 h-4 w-4"
                      />
                    </label>
                  );
                })}
              </div>

              {/* DMC Notes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Accreditation / Board Note (DMC Top)' : 'بورڈ الحاق / اکیڈمک نوٹ (ڈی ایم سی کے اوپر)'}
                  </label>
                  <input
                    type="text"
                    value={formData.dmcHeaderNote || ''}
                    onChange={(e) => setFormData({ ...formData, dmcHeaderNote: e.target.value })}
                    placeholder="Affiliated with Board of Intermediate & Secondary Education"
                    className="w-full text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'School Motto / Bottom Note (DMC Footer)' : 'اسکول کا موٹو / باٹم نوٹ (ڈی ایم سی کے نیچے)'}
                  </label>
                  <input
                    type="text"
                    value={formData.dmcFooterNote || ''}
                    onChange={(e) => setFormData({ ...formData, dmcFooterNote: e.target.value })}
                    placeholder="Knowledge is Light • Oxford Grammar Public School"
                    className="w-full text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100"
                  />
                </div>
              </div>

              {/* DMC Signature Names (Round-15 D20): printed on the DMC
                  from settings — never hardcoded person names. */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Principal Signature Name (DMC)' : 'پرنسپل دستخط کا نام (DMC)'}
                  </label>
                  <input
                    type="text"
                    value={formData.dmcPrincipalSignatureName || ''}
                    onChange={(e) => setFormData({ ...formData, dmcPrincipalSignatureName: e.target.value })}
                    placeholder={formData.principalNameEn || (isEn ? 'e.g. Prof. Muhammad Yaseen' : 'مثال: پروفیسر محمد یاسین')}
                    className="w-full text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100"
                  />
                  <span className="text-[10px] text-stone-400 mt-1 block">
                    {isEn
                      ? 'Blank = use the Principal name from School Profile above.'
                      : 'خالی چھوڑیں تو اوپر والے پرنسپل نام کا استعمال ہوگا۔'}
                  </span>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Exam In-charge Signature Name (DMC)' : 'ناظم امتحانات دستخط کا نام (DMC)'}
                  </label>
                  <input
                    type="text"
                    value={formData.dmcExamInChargeSignatureName || ''}
                    onChange={(e) => setFormData({ ...formData, dmcExamInChargeSignatureName: e.target.value })}
                    placeholder={isEn ? 'e.g. Exam Controller name' : 'مثال: ناظم امتحانات کا نام'}
                    className="w-full text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100"
                  />
                  <span className="text-[10px] text-stone-400 mt-1 block">
                    {isEn
                      ? 'Shown under the Exam In-charge signature line on the printed DMC.'
                      : 'پرنٹ شدہ DMC پر ناظم امتحانات کے دستخط کے نیچے ظاہر ہوگا۔'}
                  </span>
                </div>
              </div>

              {/* LIVE DMC TRANSCRIPT CERTIFICATE PREVIEW */}
              <div className="pt-2">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-amber-200 dark:border-amber-800/40">
                  <div className="flex items-center gap-2">
                    <Eye className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                    <span className="text-xs font-black text-stone-900 dark:text-stone-100">
                      {isEn ? 'Live DMC Transcript Certificate Preview' : 'براہِ راست ڈی ایم سی رزلٹ کارڈ پیش نظارہ'}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                    Live Real-Time Sync
                  </span>
                </div>

                {/* Scaled Luxury DMC Card Container */}
                <div className="preserve-dark p-3 sm:p-5 rounded-2xl bg-stone-950/80 border border-amber-500/20 shadow-inner overflow-x-auto">
                  <div
                    className={`max-w-2xl mx-auto p-5 sm:p-6 rounded-2xl bg-white text-stone-900 shadow-2xl border-4 relative overflow-hidden transition-all ${
                      (formData.dmcTheme || 'gold_luxury') === 'gold_luxury'
                        ? 'border-amber-500 ring-2 ring-amber-300'
                        : formData.dmcTheme === 'academic_navy'
                        ? 'border-blue-900 ring-2 ring-blue-300'
                        : formData.dmcTheme === 'classic_emerald'
                        ? 'border-emerald-700 ring-2 ring-emerald-300'
                        : 'border-stone-800 ring-1 ring-stone-300'
                    }`}
                  >
                    {/* Watermark Crest */}
                    <div className="absolute inset-0 flex items-center justify-center opacity-[0.04] pointer-events-none select-none">
                      <Award className="w-96 h-96 text-stone-900" />
                    </div>

                    {/* Certificate Top Header */}
                    <div className="text-center space-y-1 pb-3 border-b-2 border-stone-200 relative">
                      <div className="flex items-center justify-center gap-2">
                        {formData.logoUrl ? (
                          <img src={formData.logoUrl} alt="Logo" className="w-10 h-10 object-contain rounded-full border border-stone-200" />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-amber-500/10 text-amber-600 flex items-center justify-center font-black text-base border border-amber-500/30">
                            OG
                          </div>
                        )}
                        <div>
                          <h3 className="font-black text-base tracking-wide uppercase text-stone-900">
                            {formData.schoolNameEn || formData.madrasaNameEn || 'School Cloud Portal'}
                          </h3>
                          <p className="text-[10px] text-stone-500 font-serif italic">
                            {formData.dmcHeaderNote || 'Official Academic Transcript Preview'}
                          </p>
                        </div>
                      </div>
                      <div className="inline-block mt-1 px-4 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300">
                        OFFICIAL DETAILED MARKS CERTIFICATE (DMC)
                      </div>
                    </div>

                    {/* Student Info Bar */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] py-3 border-b border-stone-200">
                      <div>
                        <span className="text-stone-400 block text-[9px] uppercase font-bold">Candidate Name</span>
                        <span className="font-bold text-stone-900">Sample Student</span>
                      </div>
                      <div>
                        <span className="text-stone-400 block text-[9px] uppercase font-bold">Roll Number</span>
                        <span className="font-mono font-bold text-stone-900">STD-0001</span>
                      </div>
                      <div>
                        <span className="text-stone-400 block text-[9px] uppercase font-bold">Class & Section</span>
                        <span className="font-bold text-stone-900">Sample Class</span>
                      </div>
                      <div>
                        <span className="text-stone-400 block text-[9px] uppercase font-bold">Academic Session</span>
                        <span className="font-bold text-stone-900">{formData.studentCardValiditySession || '2026-2027'}</span>
                      </div>
                    </div>

                    {/* Badges Bar (Position & Attendance) */}
                    {(formData.dmcShowPosition !== false || formData.dmcShowAttendance !== false) && (
                      <div className="flex flex-wrap items-center gap-3 py-2 text-xs">
                        {formData.dmcShowPosition !== false && (
                          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-bold text-[11px]">
                            <span>🏆</span>
                            <span>Class Rank: 1st Position (Top Merit)</span>
                          </div>
                        )}
                        {formData.dmcShowAttendance !== false && (
                          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold text-[11px]">
                            <span>📅</span>
                            <span>Annual Attendance: 96.5% (212/220 Days)</span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Marks Table */}
                    <div className="py-2 overflow-x-auto print:overflow-visible">
                      <table className="w-full min-w-[420px] print:min-w-0 text-xs text-left border border-stone-200">
                        <thead className={`text-[10px] uppercase font-bold ${
                          (formData.dmcTheme || 'gold_luxury') === 'academic_navy'
                            ? 'bg-blue-900 text-white'
                            : formData.dmcTheme === 'classic_emerald'
                            ? 'bg-emerald-800 text-white'
                            : formData.dmcTheme === 'modern_minimal'
                            ? 'preserve-dark bg-stone-900 text-white'
                            : 'bg-amber-700 text-white'
                        }`}>
                          <tr>
                            <th className="py-1 px-2 border-e border-white/20">Subject</th>
                            <th className="py-1 px-2 text-center border-e border-white/20">Max Marks</th>
                            <th className="py-1 px-2 text-center border-e border-white/20">Obtained</th>
                            <th className="py-1 px-2 text-center">Grade</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100 text-[11px]">
                          <tr>
                            <td className="py-1 px-2 font-medium">English Compulsory</td>
                            <td className="py-1 px-2 text-center font-mono">75</td>
                            <td className="py-1 px-2 text-center font-mono font-bold">69</td>
                            <td className="py-1 px-2 text-center font-bold text-emerald-600">A+</td>
                          </tr>
                          <tr className="bg-stone-50/60">
                            <td className="py-1 px-2 font-medium">Mathematics</td>
                            <td className="py-1 px-2 text-center font-mono">75</td>
                            <td className="py-1 px-2 text-center font-mono font-bold">74</td>
                            <td className="py-1 px-2 text-center font-bold text-emerald-600">A+</td>
                          </tr>
                          <tr>
                            <td className="py-1 px-2 font-medium">Physics & Lab</td>
                            <td className="py-1 px-2 text-center font-mono">75</td>
                            <td className="py-1 px-2 text-center font-mono font-bold">71</td>
                            <td className="py-1 px-2 text-center font-bold text-emerald-600">A+</td>
                          </tr>
                          <tr className="bg-stone-50/60 font-bold border-t-2 border-stone-300">
                            <td className="py-1.5 px-2 uppercase">Grand Total (Passed)</td>
                            <td className="py-1.5 px-2 text-center font-mono">225</td>
                            <td className="py-1.5 px-2 text-center font-mono text-emerald-700 font-black">214 (95.1%)</td>
                            <td className="py-1.5 px-2 text-center text-emerald-700 font-black">A+ (Grade)</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Grading Scale Legend */}
                    {formData.dmcShowGradingScale !== false && (
                      <div className="p-2 rounded-lg bg-stone-50 border border-stone-200 text-[9px] text-stone-600 flex justify-between items-center my-1.5">
                        <span className="font-bold">Grading Legend:</span>
                        <span>A+ &gt;= 85%</span>
                        <span>A &gt;= 75%</span>
                        <span>B &gt;= 65%</span>
                        <span>C &gt;= 50%</span>
                        <span className="text-rose-600 font-bold">F &lt; 50% (Fail)</span>
                      </div>
                    )}

                    {/* Remarks & QR Code Row */}
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                      {formData.dmcShowRemarks !== false ? (
                        <div className="flex-1 p-2 rounded-lg bg-amber-50/60 border border-amber-200 text-[10px] text-stone-700">
                          <span className="font-bold text-amber-900 block text-[9px] uppercase">Evaluator Remarks:</span>
                          <span className="italic">"Outstanding academic aptitude, excellent disciplinary record, and exemplary conduct."</span>
                        </div>
                      ) : <div />}

                      {formData.dmcShowQrCode !== false && (
                        <div className="flex items-center gap-2 p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white shadow-xs">
                          <QrCode className="w-10 h-10 text-stone-900" />
                          <div className="text-[8px] font-mono text-stone-500 dark:text-stone-400 leading-tight">
                            <span className="font-bold block text-stone-900">VERIFIED</span>
                            <span>Scan to authenticate</span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Signatures Row */}
                    {formData.dmcShowSignatures !== false && (
                      <div className="grid grid-cols-3 gap-4 pt-6 text-center text-[10px]">
                        <div>
                          <div className="border-b border-stone-400 pb-1 font-serif italic text-stone-700 font-bold">
                            {formData.dmcExamInChargeSignatureName?.trim() || 'Exam In-charge'}
                          </div>
                          <span className="text-[9px] text-stone-500 dark:text-stone-400 uppercase font-semibold">Exam In-charge</span>
                        </div>
                        <div className="flex flex-col items-center">
                          <div className="w-8 h-8 rounded-full border border-dashed border-amber-600/50 flex items-center justify-center text-[7px] text-amber-700 font-black uppercase">
                            SEAL
                          </div>
                          <span className="text-[9px] text-stone-500 dark:text-stone-400 uppercase font-semibold">Official Seal</span>
                        </div>
                        <div>
                          <div className="border-b border-stone-400 pb-1 font-serif italic text-stone-700 font-bold">
                            {formData.dmcPrincipalSignatureName?.trim() || formData.principalNameEn || 'Principal'}
                          </div>
                          <span className="text-[9px] text-stone-500 dark:text-stone-400 uppercase font-semibold">Principal</span>
                        </div>
                      </div>
                    )}

                    {/* Footer Motto */}
                    {formData.dmcFooterNote && (
                      <div className="text-center pt-3 text-[9px] text-stone-400 italic">
                        {formData.dmcFooterNote}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* ========================================================================= */}
            {/* STUDENT ID CARD DESIGNER & LIVE PREVIEW STUDIO (FRONT & BACK)             */}
            {/* ========================================================================= */}
            <div className="p-5 rounded-2xl bg-gradient-to-br from-blue-500/10 via-blue-500/5 to-transparent border-2 border-blue-400/40 dark:border-blue-500/30 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-blue-200 dark:border-blue-800/60">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-blue-600 text-white shadow-xs">
                    <CreditCard className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="font-black text-sm text-stone-900 dark:text-stone-100 flex items-center gap-2">
                      <span>{isEn ? 'Student Smart ID Card Designer & Settings' : 'طلباء کا اسمارٹ شناختی کارڈ ڈیزائن و ترتیبات'}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 font-bold">
                        Smart ID Studio
                      </span>
                    </h4>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      {isEn ? 'Customize student badge theme, orientation, barcodes, emergency contacts, and live front/back view' : 'طلباء کے شناختی کارڈ کے تھیمز، بارڈر، بارکوڈ، کیو آر اور فرنٹ/بیک کا براہِ راست پیش نظارہ'}
                    </p>
                  </div>
                </div>

                {/* Flip Card Front/Back Toggle */}
                <div className="flex items-center gap-2 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setStudentCardSide(prev => prev === 'front' ? 'back' : 'front')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Flip Card: {studentCardSide === 'front' ? 'Show Back / پچھلا رُخ' : 'Show Front / اگلا رُخ'}</span>
                  </button>
                </div>
              </div>

              {/* Student Card Theme Presets */}
              <div>
                <label className="block text-xs font-bold text-stone-800 dark:text-stone-200 mb-2">
                  {isEn ? 'Student Card Color Theme & Prestige Palette:' : 'کارڈ کا کلر تھیم منتخب کریں:'}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {[
                    { id: 'navy_gold', label: '👑 Oxford Navy & Gold' },
                    { id: 'emerald_classic', label: '🌿 Emerald Classic' },
                    { id: 'crimson_luxury', label: '🍷 Crimson Luxury' },
                    { id: 'royal_purple', label: '🔮 Royal Purple' },
                    { id: 'slate_modern', label: '⚡ Slate Modern' },
                  ].map(th => (
                    <button
                      key={th.id}
                      type="button"
                      onClick={() => setFormData({ ...formData, studentCardTheme: th.id as any })}
                      className={`p-2.5 rounded-xl border-2 text-start transition-all cursor-pointer ${
                        (formData.studentCardTheme || 'navy_gold') === th.id
                          ? 'bg-white dark:bg-stone-800 border-blue-500 shadow-md scale-[1.02]'
                          : 'bg-white/60 dark:bg-stone-900/60 border-stone-200 dark:border-stone-800 hover:border-blue-300'
                      }`}
                    >
                      <span className="font-bold text-xs block text-stone-900 dark:text-stone-100 leading-tight">{th.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Orientation & Form Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                    Orientation / کارڈ رخ
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, studentCardOrientation: 'vertical' })}
                      className={`py-1.5 px-2 rounded-xl border text-center font-bold text-xs transition-all cursor-pointer ${
                        (formData.studentCardOrientation || 'vertical') === 'vertical'
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'bg-white dark:bg-stone-800 border-stone-200 text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      Vertical (Badge)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, studentCardOrientation: 'horizontal' })}
                      className={`py-1.5 px-2 rounded-xl border text-center font-bold text-xs transition-all cursor-pointer ${
                        formData.studentCardOrientation === 'horizontal'
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'bg-white dark:bg-stone-800 border-stone-200 text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      Horizontal (Wallet)
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                    Academic Session / تعلیمی سال
                  </label>
                  <input
                    type="text"
                    value={formData.studentCardValiditySession || formData.academicYear || '2026-2027'}
                    onChange={e => setFormData({ ...formData, studentCardValiditySession: e.target.value })}
                    placeholder={formData.academicYear || '2026-2027'}
                    className="w-full text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-1.5 text-stone-900 dark:text-stone-100 font-bold"
                  />
                </div>

                <div className="sm:col-span-2 grid grid-cols-2 gap-2 pt-1">
                  {[
                    { key: 'studentCardShowBarcode', label: 'Barcode / QR Scanner' },
                    { key: 'studentCardShowBloodGroup', label: 'Blood Group Indicator' },
                    { key: 'studentCardShowEmergencyPhone', label: 'Emergency Contact' },
                    { key: 'studentCardShowSignature', label: 'Principal Stamp & Signature' },
                  ].map(item => {
                    const isChecked = (formData as any)[item.key] !== false;
                    return (
                      <label
                        key={item.key}
                        className="flex items-center justify-between p-2 rounded-xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 cursor-pointer text-[11px] font-bold text-stone-800 dark:text-stone-200"
                      >
                        <span>{item.label}</span>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={e => setFormData({ ...formData, [item.key]: e.target.checked })}
                          className="rounded text-blue-600 dark:text-blue-400 focus:ring-blue-500 h-4 w-4"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* LIVE STUDENT CARD PREVIEW (FRONT & BACK) */}
              <div className="pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-blue-200 dark:border-blue-800/40">
                  <div className="flex items-center gap-2">
                    <Eye className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <span className="text-xs font-black text-stone-900 dark:text-stone-100">
                      {isEn ? `Live Student Card Preview (${studentCardSide.toUpperCase()} VIEW)` : `طلباء شناختی کارڈ پیش نظارہ (${studentCardSide === 'front' ? 'اگلا رُخ' : 'پچھلا رُخ'})`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {previewStudents.length > 0 && (
                      <select
                        value={selectedCardStudent?.id || 0}
                        onChange={(e) => setSelectedCardStudentId(Number(e.target.value))}
                        className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white dark:bg-stone-800 border border-blue-300 dark:border-blue-700 text-stone-800 dark:text-stone-200"
                      >
                        {previewStudents.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.fullName} ({st.admissionNo})
                          </option>
                        ))}
                      </select>
                    )}
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/30">
                      Theme: {(formData.studentCardTheme || 'navy_gold').replace('_', ' ').toUpperCase()}
                    </span>
                  </div>
                </div>

                {/* Card Canvas */}
                <div className="preserve-dark p-4 sm:p-6 rounded-2xl bg-stone-950/80 border border-blue-500/20 shadow-inner flex overflow-x-auto">
                  {/* Card Container */}
                  <div
                    className={`preserve-dark rounded-2xl shadow-2xl text-white relative overflow-hidden transition-all border-2 shrink-0 mx-auto ${
                      (formData.studentCardOrientation || 'vertical') === 'vertical'
                        ? 'w-[280px] min-h-[430px]'
                        : 'w-[420px] min-h-[250px]'
                    } ${
                      (formData.studentCardTheme || 'navy_gold') === 'navy_gold'
                        ? 'border-amber-400/60 bg-gradient-to-b from-blue-950 via-slate-900 to-stone-900 text-white'
                        : formData.studentCardTheme === 'emerald_classic'
                        ? 'border-emerald-400/60 bg-gradient-to-b from-emerald-950 via-teal-950 to-stone-900 text-white'
                        : formData.studentCardTheme === 'crimson_luxury'
                        ? 'border-rose-400/60 bg-gradient-to-b from-rose-950 via-red-950 to-stone-900 text-white'
                        : formData.studentCardTheme === 'royal_purple'
                        ? 'border-purple-400/60 bg-gradient-to-b from-purple-950 via-indigo-950 to-stone-900 text-white'
                        : 'border-cyan-400/60 bg-gradient-to-b from-slate-900 via-zinc-900 to-black text-white'
                    }`}
                  >
                    {studentCardSide === 'front' ? (
                      /* FRONT SIDE */
                      <div className="p-4 flex flex-col justify-between h-full relative">
                        {/* Top School Header */}
                        <div className="text-center pb-2 border-b border-white/15 relative">
                          <div className="flex items-center justify-center gap-1.5">
                            {formData.logoUrl ? (
                              <img src={formData.logoUrl} alt="Logo" className="w-8 h-8 rounded-full border border-white/30 object-contain" />
                            ) : (
                              <div className="w-7 h-7 rounded-full bg-white/20 text-white flex items-center justify-center text-xs font-black">
                                🎓
                              </div>
                            )}
                            <h4 className="font-black text-xs uppercase tracking-wider text-white">
                              {formData.schoolNameEn || formData.madrasaNameEn || 'School & University Institute'}
                            </h4>
                          </div>
                          <span className="text-[8px] font-mono tracking-widest text-amber-300 font-bold uppercase block mt-0.5">
                            STUDENT IDENTITY CARD
                          </span>
                        </div>

                        {/* Student Center Info */}
                        <div className={`py-3 flex items-center text-center gap-3 ${
                          formData.studentCardOrientation === 'horizontal'
                            ? 'flex-row text-start'
                            : 'flex-col'
                        }`}>
                          {/* Student Photo */}
                          <div className="relative">
                            <div className="w-20 h-20 rounded-2xl border-2 border-amber-400/70 p-1 bg-white/10 shadow-lg flex items-center justify-center">
                              <div className="w-full h-full rounded-xl bg-stone-800 text-stone-300 flex items-center justify-center text-3xl font-black">
                                👤
                              </div>
                            </div>
                            <span className="absolute -bottom-1 -end-1 px-1.5 py-0.5 rounded-md bg-emerald-500 text-white font-mono text-[8px] font-black">
                              VERIFIED
                            </span>
                          </div>

                          <div>
                            <h5 className="font-black text-sm text-white tracking-wide">
                              {selectedCardStudent?.fullName || 'Sample Student'}
                            </h5>
                            {selectedCardStudent?.fullNameUrdu && selectedCardStudent.fullNameUrdu !== selectedCardStudent.fullName ? (
                              <p className="text-[10px] text-amber-300 font-urdu font-bold">
                                {selectedCardStudent.fullNameUrdu}
                              </p>
                            ) : !selectedCardStudent ? (
                              <p className="text-[10px] text-amber-300 font-urdu font-bold">طالب علم کا نام</p>
                            ) : null}
                          </div>

                          <div className="w-full flex-1 grid grid-cols-2 gap-1.5 text-[10px] bg-white/10 p-2 rounded-xl border border-white/10">
                            <div className="text-start">
                              <span className="text-stone-400 block text-[8px] uppercase">Roll No</span>
                              <span className="font-mono font-black text-white">{selectedCardStudent?.admissionNo || 'STD-0001'}</span>
                            </div>
                            <div className="text-end">
                              <span className="text-stone-400 block text-[8px] uppercase">Class</span>
                              <span className="font-bold text-white">{selectedCardClass?.name || selectedCardStudent?.className || 'Assigned Class'}</span>
                            </div>
                            {formData.studentCardShowBloodGroup !== false && (
                              <div className="text-start pt-1 border-t border-white/10">
                                <span className="text-stone-400 block text-[8px] uppercase">Blood Group</span>
                                <span className="font-bold text-rose-400">{selectedCardStudent?.bloodGroup || '—'}</span>
                              </div>
                            )}
                            <div className="text-end pt-1 border-t border-white/10">
                              <span className="text-stone-400 block text-[8px] uppercase">Session</span>
                              <span className="font-bold text-amber-300">{formData.studentCardValiditySession || '2026-2027'}</span>
                            </div>
                            {showCampusLabels(dataService.getCampuses()) && (
                              <div className="text-start pt-1 border-t border-white/10 col-span-2">
                                <span className="text-stone-400 block text-[8px] uppercase">Campus</span>
                                <span className="font-bold text-emerald-300">{campusNameFor(dataService.getCampuses(), selectedCardStudent?.campusId)}</span>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Bottom Barcode & Signature */}
                        <div className="pt-2 border-t border-white/15 flex items-center justify-between">
                          {formData.studentCardShowBarcode !== false ? (
                            <div className="space-y-0.5">
                              <div className="font-mono text-[8px] tracking-widest text-stone-400">||| | | || ||| || |||</div>
                              <span className="text-[7px] text-stone-400 font-mono">{selectedCardStudent?.admissionNo || 'STD-0001'}</span>
                            </div>
                          ) : <div />}

                          {formData.studentCardShowSignature !== false && (
                            <div className="text-center">
                              <span className="font-serif italic text-[10px] text-stone-300 font-bold block">{formData.principalNameEn || 'Principal'}</span>
                              <span className="text-[7px] uppercase tracking-wider text-amber-300 block">Principal Signature</span>
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      /* BACK SIDE */
                      <div className="p-4 flex flex-col justify-between h-full relative text-white" style={{ backgroundColor: '#1c1917', color: '#ffffff' }}>
                        {/* Magnetic Strip */}
                        <div className="h-7 -mx-4 -mt-4 bg-black border-b border-white/20 flex items-center px-4">
                          <span className="text-[7px] text-stone-500 font-mono tracking-widest">SECURE CAMPUS RFID ACCESS STRIPE</span>
                        </div>

                        {/* Back Content */}
                        <div className="space-y-3 py-3 text-center">
                          <div className="flex justify-center">
                            <div className="p-1.5 rounded-xl bg-white border border-stone-200">
                              {teacherCardQrUrl ? (
                                <img src={teacherCardQrUrl} alt="Faculty ID QR" className="w-16 h-16 object-contain" />
                              ) : (
                                <QrCode className="w-14 h-14 text-stone-900" />
                              )}
                            </div>
                          </div>

                          <div className="text-[9px] text-stone-300 space-y-1">
                            <p className="font-bold text-amber-300 uppercase tracking-wider">Instructions & Rules:</p>
                            <p>1. This card must be worn visibly at all times on campus.</p>
                            <p>2. Non-transferable. Loss must be reported to office immediately.</p>
                            <p>3. Required for exam entry and library borrow privileges.</p>
                          </div>

                          <div className="p-2 rounded-xl bg-white/5 border border-white/10 text-[9px] space-y-0.5">
                            <span className="text-stone-400 block uppercase font-bold text-[8px]">Campus Helpline & Return</span>
                            <span className="text-white font-mono">{formData.studentCardEmergencyText || formData.phonePrimary || 'Contact School Office'}</span>
                            <span className="text-stone-400 block text-[8px]">{formData.studentCardReturnAddress || formData.address || 'Main Campus'}</span>
                          </div>
                        </div>

                        {/* Seal & Issuing Authority */}
                        <div className="pt-2 border-t border-white/15 text-center text-[8px] text-stone-400 font-mono">
                          ISSUED BY {(formData.schoolNameEn || formData.madrasaNameEn || 'SCHOOL ERP').toUpperCase()} • VALID TILL {formData.studentCardValiditySession || '2027'}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* ========================================================================= */}
            {/* TEACHER / FACULTY ID CARD DESIGNER & LIVE PREVIEW STUDIO (FRONT & BACK)    */}
            {/* ========================================================================= */}
            <div className="p-5 rounded-2xl bg-gradient-to-br from-emerald-500/10 via-emerald-500/5 to-transparent border-2 border-emerald-400/40 dark:border-emerald-500/30 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-emerald-200 dark:border-emerald-800/60">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-emerald-600 text-white shadow-xs">
                    <UserCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="font-black text-sm text-stone-900 dark:text-stone-100 flex items-center gap-2">
                      <span>{isEn ? 'Faculty & Staff ID Card Designer & Settings' : 'اساتذہ و اسٹاف کا آفیشل شناختی کارڈ ڈیزائن و ترتیبات'}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-bold">
                        Executive ID Studio
                      </span>
                    </h4>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      {isEn ? 'Customize faculty badges with smart security chips, department designations, and executive gradients' : 'اساتذہ کے اسمارٹ کارڈ، ڈیپارٹمنٹ ڈیزگنیشن، اسمارٹ چپ اور فرنٹ/بیک کا لائیو ڈیزائن'}
                    </p>
                  </div>
                </div>

                {/* Flip Card Front/Back Toggle */}
                <div className="flex items-center gap-2 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setTeacherCardSide(prev => prev === 'front' ? 'back' : 'front')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Flip Card: {teacherCardSide === 'front' ? 'Show Back / پچھلا رُخ' : 'Show Front / اگلا رُخ'}</span>
                  </button>
                </div>
              </div>

              {/* Faculty Card Themes */}
              <div>
                <label className="block text-xs font-bold text-stone-800 dark:text-stone-200 mb-2">
                  {isEn ? 'Faculty Card Executive Palette & Theme:' : 'اساتذہ کے کارڈ کا تھیم منتخب کریں:'}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {[
                    { id: 'navy_executive', label: '🏛️ Executive Navy' },
                    { id: 'emerald_pro', label: '🌿 Emerald Pro' },
                    { id: 'ruby_burgundy', label: '💎 Ruby Burgundy' },
                    { id: 'indigo_tech', label: '⚡ Indigo Tech' },
                    { id: 'cyber_amber', label: '🌟 Cyber Amber' },
                  ].map(th => (
                    <button
                      key={th.id}
                      type="button"
                      onClick={() => setFormData({ ...formData, teacherCardTheme: th.id as any })}
                      className={`p-2.5 rounded-xl border-2 text-start transition-all cursor-pointer ${
                        (formData.teacherCardTheme || 'navy_executive') === th.id
                          ? 'bg-white dark:bg-stone-800 border-emerald-500 shadow-md scale-[1.02]'
                          : 'bg-white/60 dark:bg-stone-900/60 border-stone-200 dark:border-stone-800 hover:border-emerald-300'
                      }`}
                    >
                      <span className="font-bold text-xs block text-stone-900 dark:text-stone-100 leading-tight">{th.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Orientation & Feature Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                    Orientation / کارڈ رخ
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, teacherCardOrientation: 'vertical' })}
                      className={`py-1.5 px-2 rounded-xl border text-center font-bold text-xs transition-all cursor-pointer ${
                        (formData.teacherCardOrientation || 'vertical') === 'vertical'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      Vertical (Badge)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, teacherCardOrientation: 'horizontal' })}
                      className={`py-1.5 px-2 rounded-xl border text-center font-bold text-xs transition-all cursor-pointer ${
                        formData.teacherCardOrientation === 'horizontal'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      Horizontal (Wallet)
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                    Card Title Urdu / عنوان اردو
                  </label>
                  <input
                    type="text"
                    value={formData.teacherCardTitleUrdu || 'فیکلٹی و تدریسی کارڈ'}
                    onChange={e => setFormData({ ...formData, teacherCardTitleUrdu: e.target.value })}
                    placeholder="فیکلٹی و تدریسی کارڈ"
                    className="w-full text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-1.5 text-stone-900 dark:text-stone-100 font-urdu font-bold text-end"
                    dir="rtl"
                  />
                </div>

                <div className="sm:col-span-2 grid grid-cols-2 gap-2 pt-1">
                  {[
                    { key: 'teacherCardShowChip', label: 'Smart Security Chip' },
                    { key: 'teacherCardShowQr', label: 'RFID / Biometric QR' },
                    { key: 'teacherCardShowBloodGroup', label: 'Blood Group' },
                    { key: 'teacherCardShowSignature', label: 'Authorized Signatory' },
                  ].map(item => {
                    const isChecked = (formData as any)[item.key] !== false;
                    return (
                      <label
                        key={item.key}
                        className="flex items-center justify-between p-2 rounded-xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 cursor-pointer text-[11px] font-bold text-stone-800 dark:text-stone-200"
                      >
                        <span>{item.label}</span>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={e => setFormData({ ...formData, [item.key]: e.target.checked })}
                          className="rounded text-emerald-600 focus:ring-emerald-500 h-4 w-4"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* LIVE TEACHER CARD PREVIEW (FRONT & BACK) */}
              <div className="pt-2">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-emerald-200 dark:border-emerald-800/40">
                  <div className="flex items-center gap-2">
                    <Eye className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-xs font-black text-stone-900 dark:text-stone-100">
                      {isEn ? `Live Faculty Card Preview (${teacherCardSide.toUpperCase()} VIEW)` : `اساتذہ شناختی کارڈ پیش نظارہ (${teacherCardSide === 'front' ? 'اگلا رُخ' : 'پچھلا رُخ'})`}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                    Theme: {(formData.teacherCardTheme || 'navy_executive').replace('_', ' ').toUpperCase()}
                  </span>
                </div>

                {/* Faculty selector: card always renders a real teacher record */}
                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-stone-600 dark:text-stone-300">{isEn ? 'Faculty Member:' : 'فیکلٹی ممبر:'}</label>
                  <select
                    value={selectedCardTeacher?.id || ''}
                    onChange={(e) => setSelectedCardTeacherId(Number(e.target.value))}
                    className="flex-1 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 font-bold"
                  >
                    {previewTeachers.length === 0 && <option value="">{isEn ? 'No faculty record yet' : 'کوئی ریکارڈ نہیں'}</option>}
                    {previewTeachers.map((t) => (
                      <option key={t.id} value={t.id}>{t.fullName} ({t.employeeNo})</option>
                    ))}
                  </select>
                </div>

                {/* Card Canvas */}
                <div className="preserve-dark p-4 sm:p-6 rounded-2xl bg-stone-950/80 border border-emerald-500/20 shadow-inner flex overflow-x-auto">
                  {/* Card Container */}
                  <div
                    className={`preserve-dark rounded-2xl shadow-2xl text-white relative overflow-hidden transition-all border-2 shrink-0 mx-auto ${
                      (formData.teacherCardOrientation || 'vertical') === 'vertical'
                        ? 'w-[280px] min-h-[430px]'
                        : 'w-[420px] min-h-[250px]'
                    } ${
                      (formData.teacherCardTheme || 'navy_executive') === 'navy_executive'
                        ? 'border-sky-400/60 bg-gradient-to-b from-slate-950 via-blue-950 to-stone-900 text-white'
                        : formData.teacherCardTheme === 'emerald_pro'
                        ? 'border-emerald-400/60 bg-gradient-to-b from-emerald-950 via-teal-950 to-stone-900 text-white'
                        : formData.teacherCardTheme === 'ruby_burgundy'
                        ? 'border-rose-400/60 bg-gradient-to-b from-stone-950 via-rose-950 to-red-950 text-white'
                        : formData.teacherCardTheme === 'indigo_tech'
                        ? 'border-violet-400/60 bg-gradient-to-b from-indigo-950 via-purple-950 to-stone-900 text-white'
                        : 'border-amber-400/60 bg-gradient-to-b from-amber-950 via-stone-950 to-black text-white'
                    }`}
                  >
                    {teacherCardSide === 'front' ? (
                      /* FRONT SIDE */
                      <div className="p-4 flex flex-col justify-between h-full relative">
                        {/* Top Header */}
                        <div className="text-center pb-2 border-b border-white/15 relative">
                          <div className="flex items-center justify-center gap-1.5">
                            {formData.logoUrl ? (
                              <img src={formData.logoUrl} alt="Logo" className="w-8 h-8 rounded-full border border-white/30 object-contain" />
                            ) : (
                              <div className="w-7 h-7 rounded-full bg-emerald-500/30 text-white flex items-center justify-center text-xs font-black">
                                🏛️
                              </div>
                            )}
                            <h4 className="font-black text-xs uppercase tracking-wider text-white">
                              {formData.schoolNameEn || formData.madrasaNameEn || 'School & University Institute'}
                            </h4>
                          </div>
                          <span className="text-[8px] font-mono tracking-widest text-emerald-300 font-bold uppercase block mt-0.5">
                            FACULTY & STAFF IDENTITY CARD
                          </span>
                        </div>

                        {/* Chip & Photo Row */}
                        <div className="py-2 flex items-center justify-between px-2">
                          {formData.teacherCardShowChip !== false ? (
                            /* Simulated Gold Smart Card Chip */
                            <div className="w-10 h-8 rounded-md bg-gradient-to-br from-amber-200 via-amber-400 to-amber-600 border border-amber-500 shadow-sm relative overflow-hidden flex items-center justify-center">
                              <div className="w-full h-[1px] bg-amber-800/40 absolute top-2.5" />
                              <div className="w-full h-[1px] bg-amber-800/40 absolute bottom-2.5" />
                              <div className="h-full w-[1px] bg-amber-800/40 absolute left-3" />
                              <div className="h-full w-[1px] bg-amber-800/40 absolute right-3" />
                              <span className="text-[6px] font-mono text-amber-950 font-bold">EMV</span>
                            </div>
                          ) : <div />}

                          {/* Faculty Photo: actual record photo, else initials */}
                          <div className="w-20 h-20 rounded-2xl border-2 border-emerald-400/70 p-1 bg-white/10 shadow-lg flex items-center justify-center overflow-hidden">
                            {selectedCardTeacher?.photoPath ? (
                              <img src={selectedCardTeacher.photoPath} alt="" className="w-full h-full rounded-xl object-cover" />
                            ) : (
                              <div className="w-full h-full rounded-xl bg-stone-800 text-stone-300 flex items-center justify-center text-2xl font-black">
                                {(selectedCardTeacher?.fullName || '?').trim().split(/\s+/).map((w) => w.charAt(0)).slice(0, 2).join('').toUpperCase() || '?'}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Faculty Details (Live from selected real teacher — P1-8) */}
                        {(() => {
                          const activeT = selectedCardTeacher || null;
                          return (
                            <>
                              <div className="text-center space-y-1">
                                <h5 className="font-black text-sm text-white tracking-wide">
                                  {activeT?.fullName || 'No Faculty Record Added'}
                                </h5>
                                <p className="text-[11px] font-bold text-emerald-300">
                                  {activeT?.designation || 'Faculty Member'}
                                </p>
                                <p className="text-[9px] text-stone-400 uppercase tracking-wider">
                                  Dept: {activeT?.subjectSpecialty || 'General'}
                                </p>
                              </div>

                              <div className="w-full grid grid-cols-2 gap-1.5 text-[10px] bg-white/10 p-2 rounded-xl border border-white/10 my-1">
                                <div className="text-start">
                                  <span className="text-stone-400 block text-[8px] uppercase">Employee ID</span>
                                  <span className="font-mono font-black text-white">{activeT?.employeeNo || '—'}</span>
                                </div>
                                <div className="text-end">
                                  <span className="text-stone-400 block text-[8px] uppercase">Status</span>
                                  <span className="font-bold text-emerald-300">{activeT?.status || '—'}</span>
                                </div>
                                {formData.teacherCardShowBloodGroup !== false && (
                                  <div className="text-start pt-1 border-t border-white/10">
                                    <span className="text-stone-400 block text-[8px] uppercase">Blood Group</span>
                                    <span className="font-bold text-rose-400">{(activeT as any)?.bloodGroup || '—'}</span>
                                  </div>
                                )}
                                <div className="text-end pt-1 border-t border-white/10">
                                  <span className="text-stone-400 block text-[8px] uppercase">Joined</span>
                                  <span className="font-bold text-stone-200">{activeT?.joiningDate || '—'}</span>
                                </div>
                              </div>

                              <div className="pt-2 border-t border-white/15 flex items-center justify-between">
                                <div className="text-[7px] text-stone-400 font-mono">
                                  OFFICIAL CARD • {formData.academicYear || '2026-2027'}
                                </div>

                                {formData.teacherCardShowSignature !== false && (
                                  <div className="text-center">
                                    <span className="font-serif italic text-[10px] text-stone-300 font-bold block">{formData.principalNameEn || 'Principal'}</span>
                                    <span className="text-[7px] uppercase tracking-wider text-emerald-300 block">Authorized Signatory</span>
                                  </div>
                                )}
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    ) : (
                      /* BACK SIDE */
                      <div className="p-4 flex flex-col justify-between h-full relative text-white" style={{ backgroundColor: '#1c1917', color: '#ffffff' }}>
                        {/* Magnetic Strip */}
                        <div className="h-7 -mx-4 -mt-4 bg-black border-b border-white/20 flex items-center px-4">
                          <span className="text-[7px] text-stone-500 font-mono tracking-widest">FACULTY ATTENDANCE RFID STRIPE</span>
                        </div>

                        {/* Back Content */}
                        <div className="space-y-3 py-3 text-center">
                          <div className="flex justify-center">
                            <div className="p-1.5 rounded-xl bg-white border border-stone-200">
                              {teacherCardQrUrl ? (
                                <img src={teacherCardQrUrl} alt="Faculty ID QR" className="w-16 h-16 object-contain" />
                              ) : (
                                <QrCode className="w-14 h-14 text-stone-900" />
                              )}
                            </div>
                          </div>

                          <div className="text-[9px] text-stone-300 space-y-1">
                            <p className="font-bold text-emerald-300 uppercase tracking-wider">Faculty Terms & Policy:</p>
                            <p>1. This card is official property of the school administration.</p>
                            <p>2. Must be scanned daily at biometric turnstiles for duty attendance.</p>
                            <p>3. If lost or damaged, notify HR office immediately.</p>
                          </div>

                          <div className="p-2 rounded-xl bg-white/5 border border-white/10 text-[9px] space-y-0.5">
                            <span className="text-stone-400 block uppercase font-bold text-[8px]">Administration &amp; Helpdesk</span>
                            <span className="text-white font-mono">
                              {formData.phonePrimary || 'Tel: Campus Office'}{formData.email ? ` | ${formData.email}` : ''}
                            </span>
                            <span className="text-stone-400 block text-[8px]">{formData.address || formData.schoolNameEn || 'Main Campus'}</span>
                          </div>
                        </div>

                        {/* Seal & Issuing Authority */}
                        <div className="pt-2 border-t border-white/15 text-center text-[8px] text-stone-400 font-mono">
                          AUTHORIZED BY PRINCIPAL OFFICE • {formData.schoolNameEn || 'OXFORD GRAMMAR'}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Financial Secret PIN Security */}
            <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/50 space-y-2.5">
              <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-bold text-xs">
                <KeyRound className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                خفیہ مالیاتی پن کوڈ (Financial Secret PIN Code)
              </div>
              <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed">
                یہ خفیہ 4 ہندسوں والا پن کوڈ ڈیش بورڈ پر کل کیش فنڈز اور فیس ریکوری کی رقم کو چھپانے / دیکھنے (Eye Toggle) کے لیے استعمال ہوتا ہے۔
              </p>
              {!!formData.financialPin && (
                <div className="max-w-xs">
                  <input
                    type="password"
                    maxLength={8}
                    inputMode="numeric"
                    autoComplete="off"
                    value={currentFinancialPin}
                    onChange={(e) => setCurrentFinancialPin(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder={isEn ? 'Current PIN (required to change)' : 'موجودہ پن (تبدیلی کے لیے لازم)'}
                    className="w-full text-center tracking-[0.3em] font-mono text-base font-bold bg-white dark:bg-stone-900 border border-amber-300 dark:border-amber-700/60 rounded-xl px-4 py-2.5 text-amber-950 dark:text-amber-200 placeholder:text-[11px] placeholder:tracking-normal placeholder:font-sans placeholder:font-semibold focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              )}
              <div className="max-w-xs relative">
                <input
                  type={showFinancialPin ? 'text' : 'password'}
                  maxLength={8}
                  inputMode="numeric"
                  autoComplete="off"
                  value={formData.financialPin && !String(formData.financialPin).startsWith('s256i$') ? formData.financialPin : ''}
                  onChange={(e) => setFormData({ ...formData, financialPin: e.target.value.replace(/[^\d]/g, '') })}
                  placeholder={formData.financialPin ? 'New PIN — blank = keep' : 'Set PIN (4–8 digits)'}
                  className="w-full text-center tracking-[0.3em] font-mono text-base font-bold bg-white dark:bg-stone-900 border border-amber-300 dark:border-amber-700/60 rounded-xl px-4 pe-16 py-2.5 text-amber-950 dark:text-amber-200 placeholder:text-[11px] placeholder:tracking-normal placeholder:font-sans placeholder:font-semibold focus:ring-2 focus:ring-amber-500"
                />
                <button
                  type="button"
                  onClick={() => setShowFinancialPin(v => !v)}
                  className="absolute end-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-amber-700 dark:text-amber-300 px-2 py-1 rounded hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer"
                >
                  {showFinancialPin ? 'Hide' : 'Show'}
                </button>
              </div>
              {!!formData.financialPin && currentUser?.role === 'admin' && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => { setShowPinReset((v) => !v); setPinResetMsg(null); }}
                    className="text-[11px] font-bold text-amber-700 dark:text-amber-300 underline underline-offset-2 cursor-pointer"
                  >
                    {isEn ? 'Forgot the PIN? Reset PIN (Admin password required)' : 'پن بھول گئے؟ پن ری سیٹ کریں (ایڈمن پاس ورڈ لازم)'}
                  </button>
                  {showPinReset && (
                    <div className="mt-2 space-y-2 max-w-xs">
                      <input
                        type="password"
                        autoComplete="current-password"
                        value={resetAdminPassword}
                        onChange={(e) => setResetAdminPassword(e.target.value)}
                        placeholder={isEn ? 'Admin account password' : 'ایڈمن اکاؤنٹ کا پاس ورڈ'}
                        className="w-full bg-white dark:bg-stone-900 border border-amber-300 dark:border-amber-700/60 rounded-xl px-4 py-2.5 text-sm font-semibold text-amber-950 dark:text-amber-200 placeholder:text-[11px] focus:ring-2 focus:ring-amber-500"
                      />
                      <input
                        type="password"
                        maxLength={8}
                        inputMode="numeric"
                        autoComplete="off"
                        value={resetNewPin}
                        onChange={(e) => setResetNewPin(e.target.value.replace(/[^\d]/g, ''))}
                        placeholder={isEn ? 'New PIN (4–8 digits)' : 'نیا پن (4–8 ہندسے)'}
                        className="w-full text-center tracking-[0.3em] font-mono text-base font-bold bg-white dark:bg-stone-900 border border-amber-300 dark:border-amber-700/60 rounded-xl px-4 py-2.5 text-amber-950 dark:text-amber-200 placeholder:text-[11px] placeholder:tracking-normal placeholder:font-sans placeholder:font-semibold focus:ring-2 focus:ring-amber-500"
                      />
                      <input
                        type="password"
                        maxLength={8}
                        inputMode="numeric"
                        autoComplete="off"
                        value={resetConfirmPin}
                        onChange={(e) => setResetConfirmPin(e.target.value.replace(/[^\d]/g, ''))}
                        placeholder={isEn ? 'Confirm new PIN' : 'نئے پن کی تصدیق'}
                        className="w-full text-center tracking-[0.3em] font-mono text-base font-bold bg-white dark:bg-stone-900 border border-amber-300 dark:border-amber-700/60 rounded-xl px-4 py-2.5 text-amber-950 dark:text-amber-200 placeholder:text-[11px] placeholder:tracking-normal placeholder:font-sans placeholder:font-semibold focus:ring-2 focus:ring-amber-500"
                      />
                      <button
                        type="button"
                        onClick={handleFinancePinReset}
                        className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer"
                      >
                        {isEn ? 'Reset PIN' : 'پن ری سیٹ کریں'}
                      </button>
                      <p className="text-[10px] text-stone-500 dark:text-stone-400 leading-relaxed">
                        {isEn
                          ? 'Resetting locks finance figures immediately and is recorded in the audit log.'
                          : 'ری سیٹ کرنے سے مالیاتی اعداد فوراً بند ہو جائیں گے اور یہ عمل آڈٹ لاگ میں درج ہوگا۔'}
                      </p>
                    </div>
                  )}
                  {pinResetMsg && (
                    <div
                      role="status"
                      className={`mt-2 p-2.5 rounded-xl border text-[11px] font-bold ${
                        pinResetMsg.ok
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200'
                          : 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200'
                      }`}
                    >
                      {pinResetMsg.text}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Admin Username & Password Change Card */}
            <div className="p-5 rounded-2xl bg-gradient-to-br from-stone-50 to-amber-50/40 dark:from-stone-800/80 dark:to-amber-950/20 border border-amber-200/80 dark:border-amber-800/60 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-amber-200/60 dark:border-amber-800/40">
                <div className="flex items-center gap-2.5">
                  <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20">
                    <Lock className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-stone-900 dark:text-stone-100 flex items-center gap-2">
                      ایڈمن اکاؤنٹ لاگ ان و پاس ورڈ تبدیلی
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-200 font-mono font-bold">
                        Admin Login
                      </span>
                    </h4>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      ایڈمن پینل، لاگ ان اسکرین اور رول سوئچنگ کے لیے نیا یوزر نیم اور پاس ورڈ سیٹ کریں
                    </p>
                  </div>
                </div>
              </div>

              {credSuccessMsg && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2 animate-in fade-in">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  {credSuccessMsg}
                </div>
              )}

              {credErrorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-center gap-2 animate-in fade-in">
                  <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
                  {credErrorMsg}
                </div>
              )}

              <div className="space-y-3">
                {/* Admin Username */}
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    ایڈمن یوزر نیم (Admin Username) *
                  </label>
                  <div className="relative max-w-sm">
                    <UserCheck className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={adminUsername}
                      onChange={(e) => { setAdminUsername(e.target.value); setCredErrorMsg(''); }}
                      placeholder="admin"
                      className="w-full text-xs font-mono font-bold bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl ps-9 pe-3 py-2.5 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <span className="text-[10px] text-stone-400 mt-1 block">
                    موجودہ لاگ ان یوزر: <strong className="font-mono text-stone-700 dark:text-stone-300">{dataService.getAdminUser().username}</strong>
                  </span>
                </div>

                {/* Passwords Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
                  {/* New Password */}
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                      نیا پاس ورڈ (New Password)
                    </label>
                    <div className="relative">
                      <KeyRound className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
                      <input
                        type={showAdminPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={newAdminPassword}
                        onChange={(e) => { setNewAdminPassword(e.target.value); setCredErrorMsg(''); }}
                        placeholder="نیا پاس ورڈ درج کریں"
                        className="w-full text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl ps-9 pe-9 py-2.5 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-amber-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAdminPassword(!showAdminPassword)}
                        className="absolute end-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 dark:hover:text-stone-300 cursor-pointer"
                        title={showAdminPassword ? 'پاس ورڈ چھپائیں' : 'پاس ورڈ دیکھیں'}
                      >
                        {showAdminPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    <span className="text-[10px] text-stone-400 mt-1 block">
                      {isEn
                        ? `Leave blank to keep the current password. A new password needs at least ${ADMIN_PASSWORD_MIN_LENGTH} characters.`
                        : `اگر پاس ورڈ وہی رکھنا ہو تو خالی چھوڑ دیں۔ نیا پاس ورڈ کم از کم ${ADMIN_PASSWORD_MIN_LENGTH} حروف کا ہو۔`}
                    </span>
                  </div>

                  {/* Confirm Password */}
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                      نئے پاس ورڈ کی تصدیق (Confirm Password)
                    </label>
                    <div className="relative">
                      <KeyRound className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmAdminPassword}
                        onChange={(e) => { setConfirmAdminPassword(e.target.value); setCredErrorMsg(''); }}
                        placeholder="دوبارہ نیا پاس ورڈ درج کریں"
                        disabled={!newAdminPassword}
                        className="w-full text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl ps-9 pe-9 py-2.5 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-amber-500 disabled:opacity-50"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        className="absolute end-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 dark:hover:text-stone-300 cursor-pointer"
                        title={showConfirmPassword ? 'پاس ورڈ چھپائیں' : 'پاس ورڈ دیکھیں'}
                      >
                        {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={handleUpdateAdminCredentials}
                    disabled={isUpdatingCreds}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-bold text-xs shadow-sm transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="h-4 w-4" />
                    {isUpdatingCreds ? 'محفوظ ہو رہا ہے...' : 'ایڈمن لاگ ان معلومات تبدیل کریں (Save Admin Login)'}
                  </button>
                  {adminUsername.trim().toLowerCase() === (dataService.getAdminUser().username || '').toLowerCase() && !newAdminPassword && (
                    <span className="text-[10px] text-stone-400 mt-1.5 block">
                      {isEn
                        ? 'No changes yet — edit the username or enter a new password, then save.'
                        : 'ابھی کوئی تبدیلی نہیں کی گئی — یوزر نیم بدلیں یا نیا پاس ورڈ درج کریں، پھر محفوظ کریں۔'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Recovery Key card (admin only): hash-only on server, rotate with re-entry */}
            <RecoveryKeySettingsCard
              isAdmin={currentUser?.role === 'admin'}
              defaultUsername={dataService.getAdminUser().username || 'admin'}
              onRotate={(u, p) => saasSubscriptionService.rotateRecoveryKey(u, p)}
            />
            {rotatedRecoveryKey && (
              <RecoveryKeyGateOverlay
                recoveryKey={rotatedRecoveryKey}
                heading="Aap ki Nayi Recovery Key"
                proceedLabel="Band Karein"
                onProceed={() => setRotatedRecoveryKey('')}
              />
            )}

            {/* Staff PIN Quick Login Card (tile + keypad login) */}
            <div className="p-5 rounded-2xl bg-gradient-to-br from-stone-50 to-emerald-50/40 dark:from-stone-800/80 dark:to-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/60 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-emerald-200/60 dark:border-emerald-800/40">
                <div className="flex items-center gap-2.5">
                  <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
                    <KeyRound className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-stone-900 dark:text-stone-100 flex items-center gap-2">
                      اسٹاف PIN لاگ ان
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-200 font-mono font-bold">
                        Staff PIN Login
                      </span>
                    </h4>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      {isEn
                        ? 'Staff tap their name tile on the login screen and enter a 4-8 digit PIN. PINs are stored hashed; 5 wrong attempts lock the account for 15 minutes.'
                        : 'اسٹاف لاگ ان اسکرین پر اپنا نام منتخب کر کے 4 تا 8 ہندسوں کا PIN درج کرتے ہیں۔ PIN محفوظ (hashed) رہتا ہے؛ 5 غلط کوششوں پر اکاؤنٹ 15 منٹ بند ہو جاتا ہے۔'}
                    </p>
                  </div>
                </div>
              </div>

              {pinMsg && (
                <div className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 animate-in fade-in ${
                  pinMsg.ok
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200'
                    : 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200'
                }`}>
                  {pinMsg.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
                  {pinMsg.text}
                </div>
              )}

              <div className="space-y-2">
                {staffPinList.map((s) => (
                  <div key={s.username} className="flex flex-col sm:flex-row sm:items-center gap-2 p-3 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700">
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                        {s.fullName}
                        <span className="ms-2 text-[10px] px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400 font-mono">
                          {s.username} · {s.role === 'admin' ? 'Admin' : 'Faculty'}
                        </span>
                      </div>
                      <div className={`text-[11px] font-semibold ${s.hasPin ? 'text-emerald-600 dark:text-emerald-400' : 'text-stone-400'}`}>
                        {s.hasPin ? 'PIN set hai ••••' : (isEn ? 'No PIN set' : 'PIN سیٹ نہیں ہے')}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="password"
                        inputMode="numeric"
                        autoComplete="new-password"
                        maxLength={8}
                        value={pinInputs[s.username] || ''}
                        onChange={(e) => setPinInputs((prev) => ({ ...prev, [s.username]: e.target.value.replace(/\D/g, '') }))}
                        placeholder={isEn ? 'New PIN (4-8 digits)' : 'نیا PIN (4-8 ہندسے)'}
                        aria-label={`PIN for ${s.fullName}`}
                        className="w-36 text-xs font-mono font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => handleSetStaffPin(s.username)}
                        className="px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-sm transition-all active:scale-95 cursor-pointer"
                      >
                        {s.hasPin ? (isEn ? 'Reset PIN' : 'PIN بدلیں') : (isEn ? 'Set PIN' : 'PIN سیٹ کریں')}
                      </button>
                      {s.hasPin && (
                        <button
                          type="button"
                          onClick={() => handleClearStaffPin(s.username)}
                          className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-bold text-xs transition-all active:scale-95 cursor-pointer"
                        >
                          {isEn ? 'Remove' : 'حذف'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {staffPinList.length === 0 && (
                  <p className="text-xs text-stone-500 dark:text-stone-400">{isEn ? 'No staff accounts found.' : 'کوئی اسٹاف اکاؤنٹ نہیں ملا۔'}</p>
                )}
              </div>
            </div>

            {/* WhatsApp Cloud API Alerts Card */}
            <div className="p-5 rounded-2xl bg-gradient-to-br from-stone-50 to-emerald-50/40 dark:from-stone-800/80 dark:to-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/60 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-emerald-200/60 dark:border-emerald-800/40">
                <div className="flex items-center gap-2.5">
                  <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
                    <MessageCircle className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-stone-900 dark:text-stone-100 flex items-center gap-2">
                      {isEn ? 'WhatsApp Alerts' : 'WhatsApp Alerts (Paighamat)'}
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-200 font-mono font-bold">
                        Meta Cloud API
                      </span>
                    </h4>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      {isEn
                        ? 'Send fee reminders and alerts to parents on WhatsApp. Needs a Meta WhatsApp number, Phone Number ID and a permanent access token. Template messages deliver anytime; plain text only within 24h of the parent\u2019s reply.'
                        : 'Parents ko WhatsApp par fee reminders aur alerts bhejein. Is ke liye Meta WhatsApp number, Phone Number ID aur permanent access token chahiye. Template message har waqt jata hai; aam text sirf parent ke reply ke 24 ghante ke andar.'}
                    </p>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs font-bold text-stone-700 dark:text-stone-200 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={waForm.waEnabled}
                    onChange={(e) => setWaForm((p) => ({ ...p, waEnabled: e.target.checked }))}
                    className="h-4 w-4 accent-emerald-600"
                  />
                  {isEn ? 'Enabled' : 'On karein'}
                </label>
              </div>

              {waMsg && (
                <div className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${waMsg.ok ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200' : 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200'}`}>
                  {waMsg.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
                  {waMsg.text}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-stone-600 dark:text-stone-300 block mb-1">{isEn ? 'Phone Number ID' : 'Phone Number ID (Meta se)'}</label>
                  <input
                    type="text"
                    value={waForm.waPhoneNumberId}
                    onChange={(e) => setWaForm((p) => ({ ...p, waPhoneNumberId: e.target.value }))}
                    placeholder="1556184207572600"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-xs font-mono text-stone-900 dark:text-stone-100"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-stone-600 dark:text-stone-300 block mb-1">{isEn ? 'Access Token' : 'Access Token (khufiya)'}</label>
                  <input
                    type="password"
                    autoComplete="off"
                    value={waForm.waAccessToken}
                    onChange={(e) => setWaForm((p) => ({ ...p, waAccessToken: e.target.value }))}
                    placeholder={waHasToken ? (isEn ? 'Token saved \u2713 — leave blank to keep' : 'Token save hai \u2713 — khali chhorein to wahi rahega') : 'EAA...'}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-xs font-mono text-stone-900 dark:text-stone-100"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-stone-600 dark:text-stone-300 block mb-1">{isEn ? 'Template name (test & fallback)' : 'Template ka naam (test aur fallback)'}</label>
                  <input
                    id="wa-template-name"
                    type="text"
                    value={waForm.waTemplateName}
                    onChange={(e) => setWaForm((p) => ({ ...p, waTemplateName: e.target.value }))}
                    placeholder="hello_world"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-xs font-mono text-stone-900 dark:text-stone-100"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-stone-600 dark:text-stone-300 block mb-1">{isEn ? 'Template language' : 'Template ki zuban'}</label>
                  <input
                    type="text"
                    value={waForm.waTemplateLang}
                    onChange={(e) => setWaForm((p) => ({ ...p, waTemplateLang: e.target.value }))}
                    placeholder="en_US"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-xs font-mono text-stone-900 dark:text-stone-100"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-emerald-200/60 dark:border-emerald-800/40 space-y-3">
                <div>
                  <p className="text-[11px] font-bold text-stone-600 dark:text-stone-300">{isEn ? 'Per-event templates' : 'Har event ka template'}</p>
                  <p className="text-[10px] text-stone-400 mt-0.5">
                    {isEn
                      ? 'Each event sends its own approved Meta template. Leave a field blank to use the template name above.'
                      : 'Har event apna approved Meta template bhejta hai. Koi khana khali chhorein to upar wala template naam chalega.'}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-stone-600 dark:text-stone-300 block mb-1">{isEn ? 'Fee Reminder template' : 'Fee Reminder template ka naam'}</label>
                    <input
                      id="wa-template-fee-reminder"
                      type="text"
                      value={waForm.waTemplateFeeReminder}
                      onChange={(e) => setWaForm((p) => ({ ...p, waTemplateFeeReminder: e.target.value }))}
                      placeholder="fee_reminder"
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-xs font-mono text-stone-900 dark:text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-stone-600 dark:text-stone-300 block mb-1">{isEn ? 'Fee Received template' : 'Fee Received template ka naam'}</label>
                    <input
                      id="wa-template-fee-received"
                      type="text"
                      value={waForm.waTemplateFeeReceived}
                      onChange={(e) => setWaForm((p) => ({ ...p, waTemplateFeeReceived: e.target.value }))}
                      placeholder="fee_received"
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-xs font-mono text-stone-900 dark:text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-stone-600 dark:text-stone-300 block mb-1">{isEn ? 'Student Absent template' : 'Student Absent template ka naam'}</label>
                    <input
                      id="wa-template-student-absent"
                      type="text"
                      value={waForm.waTemplateStudentAbsent}
                      onChange={(e) => setWaForm((p) => ({ ...p, waTemplateStudentAbsent: e.target.value }))}
                      placeholder="student_absent"
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-xs font-mono text-stone-900 dark:text-stone-100"
                    />
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="flex items-center gap-2 text-xs font-bold text-stone-700 dark:text-stone-200 cursor-pointer">
                      <input
                        id="wa-auto-fee-received"
                        type="checkbox"
                        checked={waForm.waAutoFeeReceived}
                        onChange={(e) => setWaForm((p) => ({ ...p, waAutoFeeReceived: e.target.checked }))}
                        className="h-4 w-4 accent-emerald-600"
                      />
                      {isEn ? 'Auto-send Fee Received on fee collect' : 'Fee collect par Fee Received khud bhejein (auto)'}
                    </label>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveWhatsApp}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition-all active:scale-95 cursor-pointer"
                >
                  <Save className="h-4 w-4" />
                  {isEn ? 'Save WhatsApp Settings' : 'WhatsApp Settings Save Karein'}
                </button>
                <span className="text-[10px] text-stone-400">
                  {waHasToken
                    ? (isEn ? 'A token is saved. Saving with the token field blank keeps it.' : 'Token save hai. Token wala khana khali rakh kar save karne se wahi token rahega.')
                    : (isEn ? 'No token saved yet.' : 'Abhi token save nahi hai.')}
                </span>
              </div>

              <div className="pt-3 border-t border-emerald-200/60 dark:border-emerald-800/40 space-y-2">
                <p className="text-[11px] font-bold text-stone-600 dark:text-stone-300">{isEn ? 'Send test message' : 'Test message bhejein'}</p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={waTestPhone}
                    onChange={(e) => setWaTestPhone(e.target.value)}
                    placeholder="0300-1234567"
                    aria-label={isEn ? 'Test recipient phone' : 'Test number'}
                    className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-xs font-mono text-stone-900 dark:text-stone-100"
                  />
                  <button
                    type="button"
                    onClick={handleWhatsAppTest}
                    disabled={waSending}
                    className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 font-bold text-xs shadow-sm transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    {waSending ? (isEn ? 'Sending…' : 'Bhej raha hai…') : (isEn ? 'Send Test' : 'Test Bhejein')}
                  </button>
                </div>
                {waTestResult && (
                  <p className="text-[11px] font-mono break-all text-stone-600 dark:text-stone-300">{waTestResult}</p>
                )}
              </div>

              <div className="pt-3 border-t border-emerald-200/60 dark:border-emerald-800/40 space-y-2">
                <p className="text-[11px] font-bold text-stone-600 dark:text-stone-300">{isEn ? `WhatsApp message log (${waLog.length})` : `WhatsApp message log (${waLog.length})`}</p>
                {waLog.length === 0 ? (
                  <p className="text-xs text-stone-500 dark:text-stone-400">{isEn ? 'No WhatsApp messages sent yet.' : 'Abhi koi WhatsApp message nahi bheja gaya.'}</p>
                ) : (
                  <div className="space-y-1.5 max-h-64 overflow-y-auto">
                    {waLog.slice(0, 20).map((entry) => (
                      <div key={entry.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 p-2.5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-[11px]">
                        <span className={`px-2 py-0.5 rounded-full font-bold ${entry.status === 'sent' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200'}`}>{entry.status}</span>
                        <span className="font-mono font-bold text-stone-800 dark:text-stone-200">{entry.to}</span>
                        <span className="text-stone-400">{entry.provider} · {entry.template} · {entry.kind}</span>
                        <span className="text-stone-400">{new Date(entry.at).toLocaleString()}</span>
                        {entry.error && <span className="text-rose-600 dark:text-rose-400 break-all">{entry.error}</span>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Google Authenticator (2FA) Security Card */}
            <div className="p-5 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-200/80 dark:border-stone-700">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300">
                    <Smartphone className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                      دو مرحلہ تصدیق (2FA - Google Authenticator)
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-semibold">
                        100% آف لائن
                      </span>
                    </h4>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      ایڈمن لاگ ان پر Google Authenticator یا 2FAS ایپ سے 6 ہندسوں کا OTP کوڈ
                    </p>
                  </div>
                </div>

                {/* Main Admin 2FA Toggle */}
                <button
                  type="button"
                  onClick={handleToggle2fa}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs flex items-center gap-1.5 ${
                    formData.twoFactorAdminRequired
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-stone-200 hover:bg-stone-300 dark:bg-stone-700 dark:hover:bg-stone-600 text-stone-700 dark:text-stone-300'
                  }`}
                >
                  <ShieldCheck className="h-4 w-4" />
                  {formData.twoFactorAdminRequired ? '2FA فعال ہے (Active)' : '2FA غیر فعال ہے (Disabled)'}
                </button>
              </div>

              {/* QR & Setup Details */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                {/* QR Code Container */}
                <div className="md:col-span-4 flex flex-col items-center justify-center p-3 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-700 text-center">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt="Admin 2FA QR"
                      className="w-36 h-36 rounded-xl border border-stone-100 dark:border-stone-800 shadow-xs"
                    />
                  ) : !has2faSecret ? (
                    <div className="w-36 h-36 flex flex-col items-center justify-center gap-2 text-xs text-stone-400 px-2">
                      <span>{isEn ? 'No 2FA secret yet' : 'ابھی 2FA سیکرٹ موجود نہیں'}</span>
                      <button
                        type="button"
                        onClick={handleGenerate2faSecret}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-xs cursor-pointer"
                      >
                        {isEn ? 'Generate Secret' : 'سیکرٹ بنائیں'}
                      </button>
                    </div>
                  ) : (
                    <div className="w-36 h-36 flex items-center justify-center text-xs text-stone-400">
                      کیو آر کوڈ لوڈ ہو رہا ہے...
                    </div>
                  )}
                  <span className="text-[10px] text-stone-500 mt-2 font-medium">
                    {has2faSecret
                      ? 'Google Authenticator سے اسکین کریں'
                      : isEn
                      ? 'Generate a secret to get your QR code'
                      : 'QR کوڈ کے لیے پہلے سیکرٹ بنائیں'}
                  </span>
                </div>

                {/* Key Details & Live Test */}
                <div className="md:col-span-8 space-y-3">
                  {/* Secret Key Box */}
                  <div className="p-3 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] text-stone-400 block font-medium">
                        دستی خفیہ کوڈ (Secret Key):
                      </span>
                      <span className="font-mono text-xs font-bold tracking-wider text-emerald-800 dark:text-emerald-300">
                        {has2faSecret
                          ? show2faSecrets
                            ? formatSecretForDisplay(adminSecret)
                            : '•••• •••• •••• ••••'
                          : isEn
                          ? 'Not generated yet'
                          : 'ابھی نہیں بنا'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShow2faSecrets(v => !v)}
                        disabled={!has2faSecret}
                        className="px-2 py-1 rounded-lg bg-stone-100 dark:bg-stone-800 text-[10px] font-bold text-stone-700 dark:text-stone-300 cursor-pointer disabled:opacity-40"
                      >
                        {show2faSecrets ? 'Hide' : 'Reveal'}
                      </button>
                      <button
                        type="button"
                        disabled={!has2faSecret}
                        onClick={() => handleCopyText(adminSecret, setCopiedSecret, isEn ? 'Secret key' : 'خفیہ کوڈ')}
                        className="p-1.5 rounded-lg bg-stone-100 hover:bg-emerald-50 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-600 hover:text-emerald-600 transition-colors cursor-pointer"
                        title="کاپی کریں"
                      >
                        {copiedSecret ? (
                          <Check className="h-4 w-4 text-emerald-600" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Backup Emergency Code */}
                  <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/80 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] text-amber-800 dark:text-amber-300 font-medium block">
                        ہنگامی بحالی کوڈ (Emergency Backup Code):
                      </span>
                      <span className="font-mono text-xs font-bold text-amber-950 dark:text-amber-100">
                        {adminBackupCode
                          ? show2faSecrets
                            ? adminBackupCode
                            : '••••••••'
                          : isEn
                          ? 'Not generated yet'
                          : 'ابھی نہیں بنا'}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={!adminBackupCode}
                      onClick={() => handleCopyText(adminBackupCode, setCopiedBackup, isEn ? 'Backup code' : 'بیک اپ کوڈ')}
                      className="p-1.5 rounded-lg bg-white dark:bg-stone-800 text-amber-800 dark:text-amber-200 hover:text-amber-900 shadow-xs cursor-pointer"
                      title="کاپی کریں"
                    >
                      {copiedBackup ? (
                        <Check className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </button>
                  </div>

                  {/* Interactive Test Verifier */}
                  <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800/60 space-y-2">
                    <span className="text-[11px] font-bold text-indigo-950 dark:text-indigo-200 block">
                      لائیو ٹیسٹ: موبائل سے 6 ہندسوں کا کوڈ چیک کریں
                    </span>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={8}
                        value={testOtp}
                        onChange={(e) => {
                          setTestOtp(e.target.value);
                          setTestResult(null);
                        }}
                        placeholder="000000"
                        className="w-28 text-center font-mono font-bold text-sm tracking-widest bg-white dark:bg-stone-900 border border-indigo-200 dark:border-indigo-700 rounded-lg px-2 py-1.5 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={handleTestVerify}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
                      >
                        کوڈ کی تصدیق کریں
                      </button>
                    </div>

                    {testResult && (
                      <div
                        className={`text-[11px] font-semibold flex items-center gap-1.5 pt-1 ${
                          testResult.success
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {testResult.success ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <AlertCircle className="h-3.5 w-3.5" />
                        )}
                        {testResult.message}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Teacher 2FA Note */}
              <div className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-800/40 text-[11px] text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong>اساتذہ کے لیے 2FA اختیاری ہے:</strong> اساتذہ پر 2FA زبردستی لاگو نہیں کیا گیا۔ اگر آپ کسی مخصوص استاد کے لیے 2FA آن کرنا چاہتے ہیں تو آپ <strong>شعبۂ اساتذہ (Teachers)</strong> میں جا کر اس استاد کے کارڈ پر موجود بٹن سے باآسانی 1-کلک میں آن یا آف کر سکتے ہیں۔
                </p>
              </div>
            </div>

            {/* 3-Part Bank Challan Designer */}
            <div className="p-5 rounded-2xl bg-gradient-to-br from-stone-50 to-blue-50/30 dark:from-stone-800/80 dark:to-cyan-950/20 border border-blue-200/80 dark:border-cyan-800/60 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-blue-200/60 dark:border-cyan-800/40">
                <div className="flex items-center gap-2.5">
                  <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-700 dark:text-cyan-400 border border-blue-500/20">
                    <Receipt className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-stone-900 dark:text-stone-100 flex items-center gap-2">
                      3-حصص بینک چالان ڈیزائنر (3-Part Bank Challan Designer)
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-blue-100 dark:bg-blue-950 text-blue-900 dark:text-cyan-200 font-mono font-bold">
                        A4 3-Part
                      </span>
                    </h4>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      بینک، ادارہ اور طالب علم کی کاپیاں، اکاؤنٹ نمبر، فیس ڈیڈ لائن اور جرمانہ کی ترتیبات
                    </p>
                  </div>
                </div>
              </div>

              {challanSaved && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  بینک چالان کی ترتیبات کامیابی سے محفوظ ہو گئی ہیں۔
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    بینک کا نام (Bank Name) *
                  </label>
                  <input
                    type="text"
                    value={challanConfig.bankName}
                    onChange={(e) => setChallanConfig({ ...challanConfig, bankName: e.target.value })}
                    className="w-full text-xs font-bold bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    کھاتے کا عنوان (Account Title) *
                  </label>
                  <input
                    type="text"
                    value={challanConfig.accountTitle}
                    onChange={(e) => setChallanConfig({ ...challanConfig, accountTitle: e.target.value })}
                    className="w-full text-xs font-bold bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    اکاؤنٹ نمبر / IBAN *
                  </label>
                  <input
                    type="text"
                    value={challanConfig.accountNumber}
                    onChange={(e) => setChallanConfig({ ...challanConfig, accountNumber: e.target.value })}
                    className="w-full text-xs font-mono font-bold bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    برانچ کوڈ (Branch Code)
                  </label>
                  <input
                    type="text"
                    value={challanConfig.branchCode}
                    onChange={(e) => setChallanConfig({ ...challanConfig, branchCode: e.target.value })}
                    className="w-full text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    ماہانہ آخری تاریخ (Due Day of Month)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={challanConfig.dueDayOfMonth}
                    onChange={(e) => setChallanConfig({ ...challanConfig, dueDayOfMonth: Number(e.target.value) || 10 })}
                    className="w-full text-xs font-mono font-bold bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    یومیہ لیٹ فیس جرمانہ (Rs. Fine per Day)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={challanConfig.lateFeeFinePerDay}
                    onChange={(e) => setChallanConfig({ ...challanConfig, lateFeeFinePerDay: Number(e.target.value) || 0 })}
                    className="w-full text-xs font-mono font-bold bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  چالان پر ہدایات (Urdu Instructions)
                </label>
                <input
                  type="text"
                  value={challanConfig.instructionsUrdu}
                  onChange={(e) => setChallanConfig({ ...challanConfig, instructionsUrdu: e.target.value })}
                  className="w-full text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* 3-Part Live Preview Miniature */}
              <div className="p-3 rounded-xl bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-700">
                <div className="text-[10px] font-bold text-stone-500 dark:text-stone-400 mb-2 flex items-center gap-1.5">
                  <FileSpreadsheet className="h-3.5 w-3.5 text-blue-500" />
                  3-حصص چالان کا لائیو خاکہ (3-Part Live Layout Preview)
                </div>
                <div className="grid grid-cols-3 gap-2 text-center text-[10px]">
                  <div className="p-2 rounded-lg bg-white dark:bg-stone-800 border border-dashed border-stone-300 dark:border-stone-700">
                    <span className="font-bold text-blue-600 dark:text-cyan-400 block mb-1">1. بینک کاپی (Bank)</span>
                    <span className="text-[8px] text-stone-400 font-mono block truncate">{challanConfig.bankName}</span>
                    <span className="text-[8px] text-stone-400 font-mono block truncate">{challanConfig.accountNumber}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-white dark:bg-stone-800 border border-dashed border-stone-300 dark:border-stone-700">
                    <span className="font-bold text-emerald-600 dark:text-[#39FFC8] block mb-1">2. ادارہ کاپی (Institute)</span>
                    <span className="text-[8px] text-stone-400 font-mono block truncate">Due: {challanConfig.dueDayOfMonth}th</span>
                    <span className="text-[8px] text-stone-400 font-mono block truncate">Fine: Rs. {challanConfig.lateFeeFinePerDay}/day</span>
                  </div>
                  <div className="p-2 rounded-lg bg-white dark:bg-stone-800 border border-dashed border-stone-300 dark:border-stone-700">
                    <span className="font-bold text-purple-600 dark:text-purple-400 block mb-1">3. طالب علم کاپی (Student)</span>
                    <span className="text-[8px] text-stone-400 font-mono block truncate">Fee + Sibling Disc</span>
                    <span className="text-[8px] text-stone-400 font-mono block truncate">Official Stamp</span>
                  </div>
                </div>
              </div>

              <div>
                <button
                  type="button"
                  onClick={handleSaveChallan}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition-all active:scale-95 cursor-pointer flex items-center gap-1.5"
                >
                  <Save className="h-3.5 w-3.5" />
                  چالان کی ترتیبات محفوظ کریں (Save Challan Config)
                </button>
              </div>
            </div>

            <div className="pt-3">
              <button
                type="submit"
                className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer"
              >
                <Save className="h-4 w-4" />
                تنظیمات محفوظ کریں (Save Settings)
              </button>
            </div>
          </form>
        </div>

        {/* Cloud & Backup Card + Mobile QR LAN Sync */}
        <div className="lg:col-span-4 space-y-6">
          {/* Mobile QR Code & Local Wi-Fi LAN Sync Card */}
          <div className="glass-card p-5 rounded-3xl border border-cyan-500/30 dark:border-cyan-500/20 shadow-xl space-y-4 relative overflow-hidden">
            <div className="flex items-center justify-between pb-3 border-b border-stone-200/80 dark:border-emerald-950/80">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20">
                  <QrCode className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                    موبائل کیو آر و لوکل LAN ہم آہنگی
                  </h3>
                  <p className="text-[10px] text-stone-500 dark:text-stone-400">
                    کیبل فری بغیر انٹرنیٹ موبائل رسائی
                  </p>
                </div>
              </div>
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-cyan-500 shadow-[0_0_8px_#06b6d4]" />
              </span>
            </div>

            {/* QR Code Container */}
            <div className="flex flex-col items-center justify-center p-3 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 text-center">
              {lanQrDataUrl ? (
                <img
                  src={lanQrDataUrl}
                  alt="Local LAN QR Code"
                  className="w-36 h-36 rounded-xl border border-stone-100 dark:border-stone-800 shadow-sm"
                />
              ) : (
                <div className="w-36 h-36 flex items-center justify-center text-xs text-stone-400">
                  کیو آر کوڈ لوڈ ہو رہا ہے...
                </div>
              )}
              <span className="text-[10px] text-stone-500 dark:text-stone-400 mt-2 font-medium">
                موبائل کیمرے سے اسکین کریں
              </span>
            </div>

            {/* LAN URL & PIN Details */}
            <div className="space-y-2.5">
              <div className="p-2.5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 flex items-center justify-between text-xs">
                <div className="min-w-0 flex-1">
                  <span className="text-[9px] text-stone-400 block">لوکل وائی فائی لنک (LAN URL):</span>
                  <span className="font-mono font-bold text-cyan-700 dark:text-cyan-300 text-[11px] truncate block">
                    {lanUrl}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyText(lanUrl, setCopiedLanUrl, isEn ? 'LAN link' : 'LAN لنک')}
                  className="p-1.5 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-600 hover:text-cyan-600 cursor-pointer"
                  title="لنک کاپی کریں"
                >
                  {copiedLanUrl ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>

              {lanCopyMsg && (
                <p className={`text-[10px] font-bold flex items-center gap-1 ${lanCopyMsg.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {lanCopyMsg.ok ? <CheckCircle2 className="h-3 w-3 shrink-0" /> : <AlertCircle className="h-3 w-3 shrink-0" />}
                  {lanCopyMsg.text}
                </p>
              )}

              <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 flex items-center justify-between text-xs">
                <div>
                  <span className="text-[9px] text-amber-800 dark:text-amber-300 block">ہم آہنگی پن کوڈ (Sync PIN):</span>
                  <span className="font-mono font-bold text-amber-950 dark:text-amber-200 text-sm tracking-widest">
                    {formData.lanSyncPin
                      ? showLanPin
                        ? formData.lanSyncPin
                        : '••••••'
                      : isEn
                      ? 'Not set'
                      : 'سیٹ نہیں'}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowLanPin((v) => !v)}
                    disabled={!formData.lanSyncPin}
                    className="p-1.5 rounded-lg bg-white dark:bg-stone-800 text-stone-600 hover:text-amber-600 cursor-pointer disabled:opacity-40"
                    title={showLanPin ? 'Hide PIN' : 'Show PIN'}
                    aria-label={showLanPin ? 'Hide PIN' : 'Show PIN'}
                  >
                    {showLanPin ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    disabled={!formData.lanSyncPin}
                    onClick={() => handleCopyText(formData.lanSyncPin || '', setCopiedLanPin, isEn ? 'Sync PIN' : 'ہم آہنگی پن')}
                    className="p-1.5 rounded-lg bg-white dark:bg-stone-800 text-stone-600 hover:text-amber-600 cursor-pointer disabled:opacity-40"
                    title="پن کوڈ کاپی کریں"
                  >
                    {copiedLanPin ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              {/* Set / change the LAN sync PIN (Round-15 D14/D21) */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={8}
                  value={lanPinInput}
                  onChange={(e) => { setLanPinInput(e.target.value.replace(/[^\d]/g, '')); setLanPinMsg(null); }}
                  placeholder={isEn ? 'New PIN (4–8 digits)' : 'نیا پن (4–8 ہندسے)'}
                  className="flex-1 min-w-0 text-xs font-mono font-bold bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 placeholder:text-[10px] placeholder:font-sans focus:ring-2 focus:ring-cyan-500"
                />
                <button
                  type="button"
                  onClick={handleSetLanPin}
                  className="shrink-0 px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white font-bold text-[11px] shadow-xs cursor-pointer"
                >
                  {isEn ? 'Set PIN' : 'پن سیٹ کریں'}
                </button>
              </div>
              {lanPinMsg && (
                <p className={`text-[10px] font-bold flex items-center gap-1 ${lanPinMsg.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {lanPinMsg.ok ? <CheckCircle2 className="h-3 w-3 shrink-0" /> : <AlertCircle className="h-3 w-3 shrink-0" />}
                  {lanPinMsg.text}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer"
            >
              <ExternalLink className="h-4 w-4" />
              بڑا کیو آر کوڈ ڈسپلے کریں (View Full QR)
            </button>
          </div>

          <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-stone-100 dark:border-stone-800">
              <Database className="h-5 w-5 text-emerald-600" />
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                بیک اپ و ڈیٹا حفاظت
              </h3>
            </div>

            <p className="text-xs text-stone-500 dark:text-stone-400">
              آپ اپنے تمام طلباء، اساتذہ، فیس اور حاضری کے ریکارڈ کا مکمل ڈیٹا بیک اپ 1 کلک میں ڈاؤن لوڈ کر کے اپنے پاس محفوظ رکھ سکتے ہیں۔
            </p>

            <button
              onClick={onExportBackup}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 font-bold text-xs transition-colors cursor-pointer"
            >
              <Download className="h-4 w-4 text-emerald-600" />
              مکمل ڈیٹا بیک اپ ڈاؤن لوڈ کریں (Download .JSON)
            </button>

            <label className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 font-bold text-xs transition-colors cursor-pointer">
              <Upload className="h-4 w-4 text-emerald-600" />
              فائل سے ڈیٹا بحال کریں (Restore from Backup)
              <input
                type="file"
                accept=".json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = (evt) => {
                    try {
                      const data = JSON.parse(evt.target?.result as string);
                      const result = dataService.restoreFullBackupWithSummary(data);
                      if (result.ok) {
                        const c = result.counts;
                        const summary = isEn
                          ? `Backup restored: ${c.students || 0} students, ${c.teachers || 0} teachers, ${c.fees || 0} fee records, ${c.attendance || 0} attendance records, ${c.transactions || 0} ledger entries. Reloading…`
                          : `بیک اپ بحال ہو گیا: ${c.students || 0} طلباء، ${c.teachers || 0} اساتذہ، ${c.fees || 0} فیس ریکارڈ، ${c.attendance || 0} حاضری ریکارڈ۔ صفحہ ریفریش ہو رہا ہے…`;
                        setRestoreFeedback({ ok: true, message: summary });
                        // Park the feedback so the banner is re-shown
                        // after the reload instead of vanishing with it.
                        try {
                          sessionStorage.setItem(RESTORE_FEEDBACK_KEY, serializeRestoreFeedback({ ok: true, message: summary }, Date.now()));
                        } catch {}
                        window.setTimeout(() => window.location.reload(), RESTORE_RELOAD_DELAY_MS);
                      } else {
                        setRestoreFeedback({ ok: false, message: (isEn ? 'Restore failed: ' : 'بحالی ناکام: ') + (result.error || 'Invalid backup file.') });
                      }
                    } catch (err: any) {
                      setRestoreFeedback({ ok: false, message: (isEn ? 'Could not read backup file: ' : 'فائل پڑھنے میں غلطی: ') + (err?.message || 'Invalid JSON') });
                    }
                  };
                  reader.onerror = () => setRestoreFeedback({ ok: false, message: isEn ? 'Could not read the selected file.' : 'منتخب فائل پڑھی نہیں جا سکی۔' });
                  reader.readAsText(file);
                }}
              />
            </label>

            {restoreFeedback && (
              <div
                role="status"
                data-testid="restore-feedback"
                className={`p-3 rounded-xl border text-xs font-bold ${
                  restoreFeedback.ok
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200'
                    : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200'
                }`}
              >
                {restoreFeedback.ok ? '✅ ' : '⚠️ '}
                {restoreFeedback.message}
                <button
                  type="button"
                  onClick={dismissRestoreFeedback}
                  aria-label={isEn ? 'Dismiss' : 'بند کریں'}
                  className="float-right ml-2 font-black opacity-60 hover:opacity-100 cursor-pointer"
                >
                  ×
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={async () => {
                if (confirm(isEn
                  ? 'Clear all sample/demo students, fees, attendance, and transactions to start fresh with 0 records?'
                  : 'کیا آپ تمام ڈیمو طلباء، فیس، حاضری اور اکاؤنٹس کا ریکارڈ صاف کر کے نیا اسکول / یونیورسٹی پورٹل صفر سے شروع کرنا چاہتے ہیں؟')) {
                  await dataService.resetToFreshClient();
                  alert(isEn ? 'Portal reset cleanly with 0 records!' : 'پورٹل صاف ہو گیا ہے! صفحہ ریفریش ہو رہا ہے۔');
                  window.location.reload();
                }
              }}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/50 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-bold text-xs transition-colors cursor-pointer"
            >
              🧹 {isEn ? 'Start Fresh (Clear Demo Data)' : 'نیا آغاز کریں (ڈیمو ڈیٹا صاف کریں)'}
            </button>
          </div>

          {/* Multi-campus management (Lifetime multi-branch) */}
          <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-stone-100 dark:border-stone-800">
              <Building2 className="h-5 w-5 text-emerald-600" />
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                {isEn ? 'Campuses / Branches' : 'کیمپس / برانچز'}
              </h3>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {isEn
                ? 'Add campuses to run multiple branches. Students, classes and faculty can be assigned per campus; the top bar switches campus. Single-campus schools need no change.'
                : 'متعدد برانچز چلانے کے لیے کیمپس شامل کریں۔ طلباء، کلاسز اور اساتذہ ہر کیمپس میں مقرر کیے جا سکتے ہیں۔'}
            </p>
            <div className="space-y-2">
              {campusList.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700">
                  <span className="text-xs font-black text-stone-800 dark:text-stone-100">
                    {c.name} {c.id === 'main' && <span className="text-[10px] font-bold text-emerald-600">(Main)</span>}
                    {c.isActive === false && <span className="text-[10px] font-bold text-rose-500"> — {isEn ? 'Inactive' : 'غیر فعال'}</span>}
                  </span>
                  {c.id !== 'main' && (
                    <span className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => { dataService.saveCampus({ ...c, isActive: c.isActive === false }); setCampusList(dataService.getCampuses()); }}
                        className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 cursor-pointer"
                      >
                        {c.isActive === false ? (isEn ? 'Activate' : 'فعال کریں') : isEn ? 'Deactivate' : 'غیر فعال کریں'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const ok = dataService.deleteCampus(c.id);
                          setCampusMsg(ok ? (isEn ? `Campus "${c.name}" deleted.` : `کیمپس "${c.name}" حذف ہو گیا۔`) : (isEn ? 'Cannot delete: students/classes/faculty are still assigned to this campus.' : 'حذف نہیں ہو سکتا: اس کیمپس میں ریکارڈ موجود ہیں۔'));
                          setCampusList(dataService.getCampuses());
                        }}
                        className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 cursor-pointer"
                      >
                        {isEn ? 'Delete' : 'حذف'}
                      </button>
                    </span>
                  )}
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={newCampusName}
                onChange={(e) => setNewCampusName(e.target.value)}
                placeholder={isEn ? 'New campus name (e.g. Satellite Town Campus)' : 'نیا کیمپس نام'}
                className="flex-1 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5"
              />
              <button
                type="button"
                onClick={() => {
                  const name = newCampusName.trim();
                  if (!name) return;
                  dataService.saveCampus({ id: `campus-${Date.now()}`, name, isActive: true });
                  setCampusList(dataService.getCampuses());
                  setNewCampusName('');
                  setCampusMsg(isEn ? `Campus "${name}" added.` : `کیمپس "${name}" شامل ہو گیا۔`);
                }}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer"
              >
                {isEn ? 'Add Campus' : 'کیمپس شامل کریں'}
              </button>
            </div>
            {campusMsg && <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">{campusMsg}</p>}
          </div>

          {/* Data Maintenance: Sync Family Groups + Run Audit (Round-15 D14) */}
          <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-stone-100 dark:border-stone-800">
              <ClipboardCheck className="h-5 w-5 text-emerald-600" />
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                {isEn ? 'Data Maintenance' : 'ڈیٹا مینٹیننس'}
              </h3>
            </div>

            <p className="text-xs text-stone-500 dark:text-stone-400">
              {isEn
                ? 'Rebuild sibling family groups from current student records, or run an integrity audit over students, fees and classes.'
                : 'موجودہ طلباء ریکارڈ سے فیملی گروپس دوبارہ بنائیں، یا طلباء، فیس اور کلاسز کا آڈٹ چلائیں۔'}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleSyncFamilyGroups}
                disabled={maintenanceBusy !== null}
                className="flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition-all active:scale-95 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${maintenanceBusy === 'family' ? 'animate-spin' : ''}`} />
                {maintenanceBusy === 'family'
                  ? isEn ? 'Syncing…' : 'ہم آہنگی جاری…'
                  : isEn ? 'Sync Family Groups' : 'فیملی گروپس ہم آہنگ کریں'}
              </button>
              <button
                type="button"
                onClick={handleRunAudit}
                disabled={maintenanceBusy !== null}
                className="flex items-center justify-center gap-2 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-sm transition-all active:scale-95 cursor-pointer disabled:opacity-50"
              >
                <ClipboardCheck className="h-4 w-4" />
                {maintenanceBusy === 'audit'
                  ? isEn ? 'Auditing…' : 'آڈٹ جاری…'
                  : isEn ? 'Run Audit' : 'آڈٹ چلائیں'}
              </button>
            </div>

            {maintenanceResult && (
              <div
                className={`p-3.5 rounded-2xl border text-xs space-y-1.5 ${
                  maintenanceResult.ok
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                    : 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                }`}
              >
                <p className="font-bold flex items-center gap-1.5">
                  {maintenanceResult.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  )}
                  {maintenanceResult.title}
                </p>
                <ul className="space-y-1 ps-5 list-disc">
                  {maintenanceResult.lines.map((line, i) => (
                    <li key={i} className="leading-relaxed">{line}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Audit Log: read-only trail so recorded actions
                (PIN resets, fee payments, audits) are visible. */}
            <div className="pt-2 border-t border-stone-100 dark:border-stone-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-black text-stone-700 dark:text-stone-200">
                  {isEn ? `Audit Log (${auditLogEntries.length})` : `آڈٹ لاگ (${auditLogEntries.length})`}
                </h4>
                <button
                  type="button"
                  onClick={refreshAuditLogEntries}
                  className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                >
                  {isEn ? 'Refresh' : 'تازہ کریں'}
                </button>
              </div>
              <input
                type="text"
                value={auditLogFilter}
                onChange={(e) => setAuditLogFilter(e.target.value)}
                placeholder={isEn ? 'Filter by action, actor or detail…' : 'عمل، صارف یا تفصیل سے تلاش…'}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-xs text-stone-900 dark:text-stone-100"
              />
              <div data-testid="audit-log-list" className="max-h-72 overflow-y-auto rounded-xl border border-stone-200/80 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800">
                {auditLogEntries
                  .filter((e) => {
                    const q = auditLogFilter.trim().toLowerCase();
                    if (!q) return true;
                    return `${e.action} ${e.actor} ${e.details}`.toLowerCase().includes(q);
                  })
                  .slice(0, 50)
                  .map((e) => (
                    <div key={e.id} className="px-3 py-2 text-[11px] space-y-0.5">
                      <p className="font-bold text-stone-800 dark:text-stone-100">
                        {e.action}
                        <span className="font-normal text-stone-400"> · {e.actor} · {new Date(e.timestamp).toLocaleString()}</span>
                      </p>
                      <p className="text-stone-500 dark:text-stone-400 leading-relaxed">{e.details}</p>
                    </div>
                  ))}
                {auditLogEntries.length === 0 && (
                  <p className="px-3 py-3 text-[11px] text-stone-400">
                    {isEn ? 'No audit entries yet.' : 'ابھی کوئی آڈٹ اندراج نہیں۔'}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="bg-gradient-to-br from-emerald-50 to-teal-50 dark:from-emerald-950/30 dark:to-teal-950/30 rounded-2xl border border-emerald-200/60 dark:border-emerald-800/40 p-5 space-y-3">
            <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-bold text-xs">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              کلاؤڈ سیکیورٹی و انکرپشن
            </div>
            <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed">
              ڈیٹا کلاؤڈ پر 256-bit انکرپشن کے ساتھ محفوظ ہے۔ تمام کمپیوٹرز اور موبائل فونز پر خودکار ریئل ٹائم ہم آہنگی (Real-time Sync) فعال ہے۔
            </p>
          </div>
        </div>
      </div>

      {/* Fullscreen Mobile QR Scan Modal */}
      {showQrModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setShowQrModal(false)}
        >
          <div
            className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-white dark:bg-stone-900 rounded-3xl border border-cyan-500/40 p-6 shadow-2xl relative space-y-5 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-stone-200 dark:border-stone-800">
              <div className="flex items-center gap-2 text-start">
                <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
                  <Wifi className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100">
                    موبائل سے براہِ راست جڑیں
                  </h3>
                  <p className="text-[11px] text-stone-400">
                    اسی وائی فائی سے موبائل کنیکٹ کر کے اسکین کریں
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowQrModal(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
              >
                <EyeOff className="h-5 w-5" />
              </button>
            </div>

            <div className="p-4 bg-white rounded-2xl inline-block border-2 border-dashed border-cyan-500/40 shadow-inner">
              {lanQrDataUrl && (
                <img
                  src={lanQrDataUrl}
                  alt="LAN Sync QR Code Fullscreen"
                  className="w-56 h-56 mx-auto rounded-xl"
                />
              )}
            </div>

            <div className="p-3 rounded-2xl bg-stone-50 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 text-xs space-y-1">
              <span className="text-[10px] text-stone-400 block">لوکل ایڈریس (URL):</span>
              <span className="font-mono font-bold text-cyan-600 dark:text-cyan-300 text-sm">
                {lanUrl}
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200 font-bold flex items-center justify-center gap-2">
              <span>ہم آہنگی پن کوڈ:</span>
              <span className="font-mono text-base tracking-widest text-amber-600 dark:text-amber-400">
                {formData.lanSyncPin
                  ? showLanPin
                    ? formData.lanSyncPin
                    : '••••••'
                  : isEn
                  ? 'Not set'
                  : 'سیٹ نہیں'}
              </span>
              <button
                type="button"
                onClick={() => setShowLanPin((v) => !v)}
                disabled={!formData.lanSyncPin}
                className="p-1.5 rounded-lg bg-white/70 dark:bg-stone-800 text-stone-600 hover:text-amber-600 cursor-pointer disabled:opacity-40"
                title={showLanPin ? 'Hide PIN' : 'Show PIN'}
                aria-label={showLanPin ? 'Hide PIN' : 'Show PIN'}
              >
                {showLanPin ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>

            <button
              onClick={() => setShowQrModal(false)}
              className="w-full py-2.5 rounded-xl bg-stone-200 dark:bg-stone-800 hover:bg-stone-300 text-stone-800 dark:text-stone-200 text-xs font-bold transition-colors cursor-pointer"
            >
              بند کریں (Close)
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
