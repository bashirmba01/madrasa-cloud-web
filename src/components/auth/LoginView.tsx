import React, { useState } from 'react';
import { getTenantDomain, getTenantSlug, CLOUD_BACKEND_URL, authHeaders, captureTenantToken, getTenantToken, isCloudSaasMode } from '../../utils/apiConfig';
import {
  Lock,
  User as UserIcon,
  Eye,
  EyeOff,
  ShieldCheck,
  ArrowRight,
  GraduationCap,
  Crown,
  KeyRound,
  Smartphone,
  ArrowLeft,
  Sun,
  Moon,
  BookOpen,
  Languages,
} from 'lucide-react';
import { User, MadrasaSettings, Role } from '../../types';
import { dataService } from '../../services/dataService';
import { saasSubscriptionService } from '../../services/saasSubscriptionService';
import { verifyTOTPCode } from '../../utils/totp';
import { useTheme } from '../../context/ThemeContext';
import { useLanguage } from '../../context/LanguageContext';
import { Language } from '../../i18n/translations';
import { resolveLoginTheme } from '../../utils/loginTheme';
import { verifyErrorMessage, verifyTenantLoginWithRetry } from '../../utils/cloudLogin';
import { RecoveryKeyGateOverlay } from './RecoveryKeyGate';
import { classifyKey, consumeTenantFlash, isSameDomain, normalizeDomain, serverMessage, shopFoundConfirmText, switchToTenantDomain, type ResolvedShop } from '../../utils/keyResolve';

interface LoginViewProps {
  settings: MadrasaSettings;
  onLoginSuccess: (user: User) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ settings, onLoginSuccess }) => {
  const { isDark, toggleTheme } = useTheme();
  const { language, setLanguage } = useLanguage();
  const isRu = language === 'ru';
  const isEn = language === 'en' || isRu;
  const tr = (enText: string, urText: string, psText?: string, arText?: string, ruText?: string) =>
    language === 'ru' ? (ruText || enText) : language === 'ur' ? urText : language === 'ps' ? (psText || urText) : language === 'ar' ? (arText || urText) : enText;
  const fontCls = isEn ? '' : 'font-urdu';

  // Smart login: remember last role + username on this device (never the
  // password). Scoped per tenant so one school's user never surfaces on
  // another school's login.
  const rememberedKey = `school_last_login_${getTenantSlug()}`;
  const remembered = (() => {
    try {
      const raw = localStorage.getItem(rememberedKey);
      return raw ? (JSON.parse(raw) as { role: Role; username: string }) : null;
    } catch {
      return null;
    }
  })();
  // Tenant-switch / expiry lock: a stored session for this tenant was
  // locked (different school was active last, or session expired), so
  // the password must be re-entered. Prefill that username + role.
  const lockedSession = dataService.getLockedSession();
  const [selectedRole, setSelectedRole] = useState<Role>((lockedSession?.role as Role) ?? remembered?.role ?? 'admin');
  const [username, setUsername] = useState(lockedSession?.username ?? remembered?.username ?? '');
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [showPinPad, setShowPinPad] = useState((remembered?.role ?? 'admin') === 'student');

  const rememberLogin = (role: Role, user: string) => {
    try {
      localStorage.setItem(rememberedKey, JSON.stringify({ role, username: user }));
    } catch {
      /* storage unavailable — login still proceeds */
    }
  };
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [logoError, setLogoError] = useState(false);
  const [bannerError, setBannerError] = useState(false);

  // Reset image error flags when settings change after cloud sync
  React.useEffect(() => {
    setLogoError(false);
    setBannerError(false);
  }, [settings.logoUrl, settings.loginBannerUrl]);

  // 2FA Flow State
  const [step, setStep] = useState<'credentials' | '2fa' | 'changePassword'>('credentials');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [pendingUser, setPendingUser] = useState<User | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [isVerifying2Fa, setIsVerifying2Fa] = useState(false);
  const [useBackupCode, setUseBackupCode] = useState(false);

  // Forgot Password / Recovery Modal State
  const [showRecovery, setShowRecovery] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [recoveryVerified, setRecoveryVerified] = useState(false);
  const [recoveryOtpSent, setRecoveryOtpSent] = useState(false);
  const [recoveryOtpCode, setRecoveryOtpCode] = useState('');
  const [recoveryNewPwd, setRecoveryNewPwd] = useState('');
  const [recoveryMsg, setRecoveryMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [showRecoveryInput, setShowRecoveryInput] = useState(false);
  const [pendingRecoveryKey, setPendingRecoveryKey] = useState<{ key: string; proceed: () => void } | null>(null);
  // Key/domain UX (2026-12-28): license key par domain optional + shop
  // confirm; recovery key par domain lazmi; login par needsDomain aye
  // to hi domain field dikhao.
  const [recoveryDomain, setRecoveryDomain] = useState('');
  const [showRecoveryDomain, setShowRecoveryDomain] = useState(false);
  const [pendingResolve, setPendingResolve] = useState<{ shop: ResolvedShop; key: string } | null>(null);
  const [recoveryResolvedDomain, setRecoveryResolvedDomain] = useState('');
  const [loginDomain, setLoginDomain] = useState('');
  const [showLoginDomain, setShowLoginDomain] = useState(false);
  const [loginNotice, setLoginNotice] = useState('');
  React.useEffect(() => {
    const { flash, username: prefill } = consumeTenantFlash();
    if (flash) setLoginNotice(flash);
    if (prefill) setUsername(prefill);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleOpenRecovery = () => {
    setShowRecovery(true);
    setRecoveryInput('');
    setRecoveryDomain(getTenantDomain());
    setShowRecoveryDomain(false);
    setPendingResolve(null);
    setRecoveryResolvedDomain('');
    setRecoveryVerified(false);
    setRecoveryOtpSent(false);
    setRecoveryOtpCode('');
    setRecoveryNewPwd('');
    setRecoveryMsg(null);
  };

  const handleVerifyRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = recoveryInput.trim();
    if (!val) return;
    setRecoveryBusy(true);
    setRecoveryMsg(null);

    if (recoveryOtpSent) {
      const res = await saasSubscriptionService.verifyRecoveryOtp(val, recoveryOtpCode);
      setRecoveryBusy(false);
      if (res.verified) {
        if (res.recoveryToken) setRecoveryToken(res.recoveryToken);
        setRecoveryVerified(true);
        setRecoveryMsg({ ok: true, text: isEn ? res.message : 'OTP تصدیق ہو گئی! اب نیا ایڈمن پاس ورڈ سیٹ کریں۔' });
      } else {
        setRecoveryMsg({ ok: false, text: isEn ? res.message : 'غلط یا مدت ختم OTP کوڈ۔' });
      }
      return;
    }

    if (val.includes('@')) {
      const otpRes = await saasSubscriptionService.requestRecoveryOtp(val);
      setRecoveryBusy(false);
      if (otpRes.sent) {
        setRecoveryOtpSent(true);
        setRecoveryMsg({ ok: true, text: otpRes.message });
      } else {
        setRecoveryMsg({
          ok: false,
          text: isEn ? otpRes.message : 'ای میل OTP دستیاب نہیں ہے۔ براہ کرم اپنا کلاؤڈ لائسنس کی یا ریکوری کی درج کریں۔',
        });
      }
      return;
    }

    // License key (MBA-SAAS-): pehle shop resolve karke confirm dikhao —
    // sahi key ghalat domain par "key ghalat hai" nahi kehna.
    if (classifyKey(val) === 'license' && !pendingResolve) {
      const shop = await saasSubscriptionService.resolveLicenseKey(val);
      setRecoveryBusy(false);
      if (shop.found && shop.domain) {
        setPendingResolve({ shop, key: val });
        setRecoveryMsg({ ok: true, text: shopFoundConfirmText(shop, getTenantDomain()) });
        return;
      }
      if (!shop.unreachable) {
        setRecoveryMsg({ ok: false, text: shop.message });
        return;
      }
      // Resolve server tak nahi pahuncha: seedha verify try karo,
      // server khud shop auto-detect kar lega.
      setRecoveryBusy(true);
    }

    const resolvedDomain = pendingResolve?.shop.domain;
    // Doosri shop ki key hai to password usi shop par badalna hai —
    // user ko sahi shop par le jao, wahan key dobara dalegi (key
    // kabhi store nahi hoti).
    if (resolvedDomain && !isSameDomain(resolvedDomain, getTenantDomain())) {
      switchToTenantDomain(resolvedDomain, {
        tenantStorageKey: 'mba_school_tenant',
        flash: `Shop mil gayi: ${pendingResolve?.shop.shopName || resolvedDomain} (${resolvedDomain}) — ab yahan apni license key dobara dal kar password reset karein.`,
      });
      return;
    }

    const kind = classifyKey(val);
    if (kind === 'recovery' && !normalizeDomain(recoveryDomain)) {
      setRecoveryBusy(false);
      setShowRecoveryDomain(true);
      setRecoveryMsg({ ok: false, text: 'Recovery Key ke liye apni shop ka domain lazmi likhein (masalan: aapkidukan.mbasofthub.com).' });
      return;
    }
    const res = await saasSubscriptionService.verifyRecoveryKey(
      val,
      resolvedDomain || (kind === 'recovery' ? recoveryDomain : undefined)
    );
    setRecoveryBusy(false);
    setPendingResolve(null);
    if (res.verified) {
      if (res.domain && !isSameDomain(res.domain, getTenantDomain())) {
        switchToTenantDomain(res.domain, {
          tenantStorageKey: 'mba_school_tenant',
          flash: `Shop mil gayi: ${res.shopName || res.domain} (${res.domain}) — ab yahan apni key dobara dal kar password reset karein.`,
        });
        return;
      }
      if (res.recoveryToken) setRecoveryToken(res.recoveryToken);
      setRecoveryResolvedDomain(res.domain || resolvedDomain || '');
      setRecoveryVerified(true);
      setRecoveryMsg({ ok: true, text: res.message });
    } else {
      if (res.needsDomain) setShowRecoveryDomain(true);
      setRecoveryMsg({ ok: false, text: res.message });
    }
  };

  const handleResetAdminPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryVerified) return;
    const adminUser = dataService.getAdminUser();
    const cleanPwd = recoveryNewPwd.trim();
    if (cleanPwd.length < 4) {
      setRecoveryMsg({ ok: false, text: isEn ? 'Password must be at least 4 characters long.' : 'پاس ورڈ کم از کم 4 حروف پر مشتمل ہونا چاہیے۔' });
      return;
    }
    const res = dataService.updateAdminCredentials(adminUser.username, cleanPwd);
    if (!res.success) {
      setRecoveryMsg({ ok: false, text: isEn ? res.message : 'پاس ورڈ محفوظ کرنے میں ناکامی۔' });
      return;
    }
    // Await the cloud update: it ROTATES the recovery key and returns
    // the new one once. Fire-and-forget discarded it, stranding the
    // admin on the next forgotten password.
    setRecoveryBusy(true);
    const cloudRes = await saasSubscriptionService.updatePasswordWithRecovery({
      username: adminUser.username,
      newPassword: cleanPwd,
      recoveryToken,
      domain: recoveryResolvedDomain || undefined,
    });
    setRecoveryBusy(false);
    const finishReset = () => {
      setSelectedRole('admin');
      setUsername(adminUser.username);
      setPassword(cleanPwd);
      setRecoveryToken('');
      setShowRecovery(false);
      setErrorMessage('');
    };
    if (cloudRes.recoveryKey) {
      setPendingRecoveryKey({ key: cloudRes.recoveryKey, proceed: finishReset });
    } else {
      finishReset();
    }
  };

  const [recoveryToken, setRecoveryToken] = useState<string>('');
  const [showRecoveryPwd, setShowRecoveryPwd] = useState<boolean>(false);
  const [saasHealth, setSaasHealth] = useState(() => saasSubscriptionService.getHealth());
  React.useEffect(() => {
    const refresh = () => setSaasHealth(saasSubscriptionService.getHealth());
    window.addEventListener('school_subscription_changed', refresh);
    return () => window.removeEventListener('school_subscription_changed', refresh);
  }, []);

  const handleRoleTabChange = (role: Role) => {
    setSelectedRole(role);
    setStep('credentials');
    setPendingUser(null);
    setErrorMessage('');
    setUsername(remembered?.role === role ? remembered.username : '');
    setPassword('');
    setShowPinPad(role === 'student');
    // Staff PIN tiles cover admin+teachers; students keep the
    // admission-no + PIN-pad password form.
    if (role === 'student') setLoginMode('password');
    setPinEntry('');
    setSelectedPinUser(null);
  };

  // ---- Staff PIN quick login (tile + keypad) ----
  const [loginMode, setLoginMode] = useState<'password' | 'pin'>('password');
  const [pinCandidates, setPinCandidates] = useState<ReturnType<typeof dataService.getStaffPinCandidates>>([]);
  const [selectedPinUser, setSelectedPinUser] = useState<{ username: string; fullName: string; role: Role } | null>(null);
  const [pinEntry, setPinEntry] = useState('');

  React.useEffect(() => {
    const load = () => setPinCandidates(dataService.getStaffPinCandidates());
    load();
    window.addEventListener('madrasa_db_ready', load);
    window.addEventListener('madrasa_data_updated', load);
    return () => {
      window.removeEventListener('madrasa_db_ready', load);
      window.removeEventListener('madrasa_data_updated', load);
    };
  }, []);

  /**
   * Shared post-authentication flow for password and PIN logins:
   * forced password change first, then the 2FA gate, then entry.
   */
  const completeStaffLogin = (user: User) => {
    if (user.mustChangePassword) {
      setPendingUser(user);
      setStep('changePassword');
      setNewPassword('');
      setConfirmNewPassword('');
      setErrorMessage('');
      return;
    }
    if (user.twoFactorEnabled) {
      setPendingUser(user);
      setStep('2fa');
      setTotpCode('');
      setErrorMessage('');
      return;
    }
    dataService.confirmLogin(user);
    rememberLogin(user.role, user.username);
    onLoginSuccess(user);
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    if (!selectedPinUser) {
      setErrorMessage(tr('Please select your name first.', 'پہلے اپنا نام منتخب کریں۔', undefined, undefined, 'Pehle apna naam muntakhib karen.'));
      return;
    }
    if (pinEntry.length < 4) {
      setErrorMessage(tr('Enter your 4-8 digit PIN.', 'اپنا 4 تا 8 ہندسوں کا PIN درج کریں۔', undefined, undefined, 'Apna 4-8 digit PIN likhen.'));
      return;
    }
    let user: User | null = null;
    try {
      user = dataService.loginWithPin(selectedPinUser.username, pinEntry);
    } catch (lockErr: any) {
      setPinEntry('');
      setErrorMessage(lockErr?.message || tr('Account temporarily locked. Please contact School Admin.', 'اکاؤنٹ عارضی طور پر بند ہے۔ ایڈمن سے رابطہ کریں۔', undefined, undefined, 'Account band hai. Admin se rabta karen.'));
      return;
    }
    if (!user) {
      setPinEntry('');
      setErrorMessage(tr('Incorrect PIN! Please try again.', 'غلط PIN! دوبارہ کوشش کریں۔', undefined, undefined, 'Ghalat PIN! Dobara koshish karen.'));
      return;
    }
    setPinEntry('');
    setSelectedRole(user.role);
    // PIN login has no password to exchange for a fresh cloud tenant
    // token; sync resumes with the stored token or after the next
    // password login (same degraded-sync contract as offline login).
    completeStaffLogin(user);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (step === 'credentials') {
      if (!username.trim() || !password.trim()) {
        setErrorMessage(isEn ? 'Please enter User ID / Roll No and password.' : 'براہ کرم یوزر آئی ڈی اور پاس ورڈ درج کریں۔');
        return;
      }

      let user: User | null = null;
      let tokenCapturedThisLogin = false;
      if (selectedRole === 'student') {
        try {
          user = dataService.loginStudent(username.trim(), password.trim());
        } catch (lockErr: any) {
          setErrorMessage(lockErr?.message || (isEn ? 'Account temporarily locked. Please contact School Admin.' : 'اکاؤنٹ عارضی طور پر بند ہے۔ براہ کرم ایڈمن سے رابطہ کریں۔'));
          return;
        }
      } else {
        // Never authenticate against the pre-hydration defaults:
        // a fast first login would reject the valid password.
        await dataService.whenReady();
        try {
          user = dataService.authenticate(username.trim(), password.trim());
        } catch (lockErr: any) {
          setErrorMessage(lockErr?.message || (isEn ? 'Account temporarily locked. Please contact School Admin.' : 'اکاؤنٹ عارضی طور پر بند ہے۔ براہ کرم ایڈمن سے رابطہ کریں۔'));
          return;
        }
        if (!user && selectedRole === 'admin') {
          // Domain optional: pehle username+password se shop auto-detect;
          // needsDomain aye to domain field dikha kar dobara mango.
          const verify = await verifyTenantLoginWithRetry(fetch as any, `${CLOUD_BACKEND_URL}/api/saas/verify-tenant-login`, {
            ...(showLoginDomain && normalizeDomain(loginDomain) ? { domain: normalizeDomain(loginDomain) } : {}),
            username: username.trim(),
            password: password.trim(),
            productCode: 'SCH',
          });
          if (verify.outcome === 'needs_domain') {
            setShowLoginDomain(true);
            setErrorMessage(serverMessage(verify.data, 'Ye username ek se zyada shop par hai — apni shop ka domain likh kar dobara login karein.'));
            return;
          }
          if (verify.outcome === 'authenticated' && verify.data?.domain && !isSameDomain(verify.data.domain, getTenantDomain())) {
            // Sahi login, ghalat shop ka page: user ko us ki shop par le jao.
            switchToTenantDomain(verify.data.domain, {
              tenantStorageKey: 'mba_school_tenant',
              flash: `Shop mil gayi: ${verify.data.shopName || verify.data.domain} (${normalizeDomain(verify.data.domain)}) — yahan apna password dal kar login karein.`,
              username: username.trim(),
            });
            return;
          }
          if (verify.outcome === 'authenticated') {
            const d = verify.data;
            captureTenantToken(d);
            tokenCapturedThisLogin = true;
            const adm = dataService.getAdminUser();
            const resolvedUser = d.adminUser || adm.username || 'admin';
            dataService.updateAdminCredentials(resolvedUser, password.trim());
            if (d.shopName || d.ownerName || d.phone || d.email || d.city) {
              const curS = dataService.getSettings();
              const isPlaceholderName = !curS.schoolNameEn || curS.schoolNameEn === 'School Portal' || curS.schoolNameEn.endsWith(' Educational Institute') || curS.schoolNameEn === 'Oxford Grammar Public School';
              dataService.updateSettings({
                ...(d.shopName && isPlaceholderName ? {
                  schoolNameEn: d.shopName,
                  schoolNameUr: d.shopName,
                  madrasaNameEn: d.shopName,
                  madrasaNameUr: d.shopName,
                  dmcHeaderNote: d.shopName,
                } : {}),
                ...(d.ownerName && (!curS.principalNameEn || curS.principalNameEn === 'Principal / Administrator') ? { principalNameEn: d.ownerName } : {}),
                ...(d.phone && !curS.phonePrimary ? { phonePrimary: d.phone } : {}),
                ...(d.email && !curS.email ? { email: d.email } : {}),
                ...(d.city && (!curS.address || curS.address === 'Main Campus') ? { address: d.city } : {}),
              }, { localOnly: true });
            }
            try {
              user = dataService.authenticate(resolvedUser, password.trim());
            } catch {
              user = null;
            }
            if (!user) {
              // The backend just verified this password; a local
              // cache race must not dead-end a proven login. Build
              // the session from the stored admin record (secrets
              // stripped, exactly like authenticate returns).
              const stored = dataService.getAdminUser();
              if (stored && stored.role === 'admin' && stored.username.toLowerCase() === String(resolvedUser).toLowerCase()) {
                user = { ...stored, password: '', pinHash: undefined };
              }
            }
          } else if (verify.outcome === 'rate_limited' || verify.outcome === 'unreachable') {
            // The password was never checked — say so honestly
            // instead of blaming the credentials.
            setErrorMessage(verifyErrorMessage(verify.outcome, isEn));
            return;
          } else if (verify.data?.message) {
            // Server ka Roman Urdu message — generic angrezi nahi.
            setErrorMessage(serverMessage(verify.data, 'Login nahi ho saka — username aur password dobara check karein.'));
            return;
          }
        }
      }

      if (!user) {
        setErrorMessage(
          isEn
            ? 'Invalid username, Roll No, or password! Please check credentials.'
            : 'غلط یوزر نیم، رول نمبر یا پاس ورڈ! براہ کرم دوبارہ چیک کریں۔'
        );
        return;
      }

      // Check role permission
      if (user.role !== selectedRole && !(selectedRole === 'student' && user.role === 'student')) {
        setErrorMessage(
          isEn
            ? `This account belongs to '${user.role}' — but you selected the '${selectedRole}' tab.`
            : `یہ اکاؤنٹ '${user.role}' کا ہے — آپ نے '${selectedRole}' ٹیب منتخب کیا ہے۔`
        );
        return;
      }

      // Cloud tenants: obtain/refresh the tenant sync token from the
      // backend so /api/school/* sync calls carry Authorization. A
      // server rejection never blocks the local session — sync simply
      // retries after a later successful login.
      if (selectedRole === 'admin' && isCloudSaasMode()) {
        if (tokenCapturedThisLogin) {
          // Token already captured by the verification above —
          // do not spend a second rate-limited verify call.
          dataService.retryCloudSyncAfterLogin().catch(() => {});
        } else {
          const verify = await verifyTenantLoginWithRetry(fetch as any, `${CLOUD_BACKEND_URL}/api/saas/verify-tenant-login`, {
            domain: getTenantDomain(),
            username: username.trim(),
            password: password.trim(),
            productCode: 'SCH',
          });
          if (verify.outcome === 'authenticated' && captureTenantToken(verify.data)) {
            dataService.retryCloudSyncAfterLogin().catch(() => {});
          } else if (verify.outcome === 'rate_limited' || verify.outcome === 'unreachable') {
            // Local session opens, but without a sync token every
            // cloud push would 401 silently. Keep retrying the
            // token refresh in the background (in-memory only).
            dataService.scheduleTokenRefresh(username.trim(), password.trim());
          }
        }
      }

      // Seeded/default accounts must set a new password before entering;
      // 2FA accounts pass the authenticator gate. Shared with PIN login.
      completeStaffLogin(user);
    } else if (step === '2fa') {
      if (!pendingUser) return;
      if (!totpCode.trim()) {
        setErrorMessage(
          useBackupCode
            ? (isEn ? 'Please enter your 8-digit emergency backup code.' : 'براہ کرم 8 ہندسوں کا بیک اپ کوڈ درج کریں۔')
            : (isEn ? 'Please enter 6-digit Google Authenticator code.' : 'براہ کرم 6 ہندسوں کا گوگل کوڈ درج کریں۔')
        );
        return;
      }

      setIsVerifying2Fa(true);

      const secret = pendingUser.twoFactorSecret || '';
      const backup = pendingUser.twoFactorBackupCode || '';
      if (!secret && !backup) {
        setIsVerifying2Fa(false);
        setErrorMessage(isEn ? '2FA is not configured securely for this account. Contact School Admin.' : 'اس اکاؤنٹ کے لیے 2FA سیٹ نہیں ہے۔ ایڈمن سے رابطہ کریں۔');
        return;
      }
      const result = await verifyTOTPCode(totpCode, secret, backup);
      setIsVerifying2Fa(false);

      if (result.valid) {
        if (pendingUser.mustChangePassword) {
          setStep('changePassword');
          setNewPassword('');
          setConfirmNewPassword('');
          setErrorMessage('');
          return;
        }
        dataService.confirmLogin(pendingUser);
        rememberLogin(selectedRole, pendingUser.username);
        onLoginSuccess(pendingUser);
      } else {
        setErrorMessage(
          isEn
            ? 'Invalid security code! Please enter the fresh 6-digit code or valid emergency backup code.'
            : 'غلط سیکیورٹی کوڈ! براہ کرم گوگل اتھینٹیکیٹر میں موجود تازہ ترین 6 ہندسوں کا کوڈ یا درست ہنگامی بیک اپ کوڈ درج کریں۔'
        );
      }
    } else if (step === 'changePassword') {
      if (!pendingUser) return;
      if (newPassword.trim().length < 6) {
        setErrorMessage(isEn ? 'New password must be at least 6 characters.' : 'نیا پاس ورڈ کم از کم 6 حروف کا ہو۔');
        return;
      }
      if (newPassword.trim() !== confirmNewPassword.trim()) {
        setErrorMessage(isEn ? 'Passwords do not match. Please re-enter.' : 'پاس ورڈ مماثل نہیں۔ دوبارہ درج کریں۔');
        return;
      }
      if (newPassword.trim() === password.trim()) {
        setErrorMessage(isEn ? 'New password must be different from the default password.' : 'نیا پاس ورڈ ڈیفالٹ پاس ورڈ سے مختلف ہو۔');
        return;
      }
      const ok = dataService.setUserPassword(pendingUser.id, newPassword.trim());
      if (!ok) {
        setErrorMessage(isEn ? 'Could not save the new password. Please try again.' : 'نیا پاس ورڈ محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔');
        return;
      }
      const finalUser: User = { ...pendingUser, password: '', mustChangePassword: false };
      if (finalUser.twoFactorEnabled) {
        setPendingUser(finalUser);
        setStep('2fa');
        setTotpCode('');
        setErrorMessage('');
        return;
      }
      dataService.confirmLogin(finalUser);
      rememberLogin(selectedRole, finalUser.username);
      onLoginSuccess(finalUser);
    }
  };

  const instituteNameEn = settings.schoolNameEn || settings.madrasaNameEn || 'School & University Cloud ERP';
  const instituteNameUr = settings.schoolNameUr || settings.madrasaNameUr || 'اسکول و یونیورسٹی کلاؤڈ پورٹل';
  const instituteAddress = isEn
    ? (settings.address || 'Main Campus')
    : (settings.addressUr || settings.address || 'مرکزی کیمپس');
  const theme = resolveLoginTheme(settings, isEn);
  const isLocalDev = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  if (pendingRecoveryKey) {
    return (
      <RecoveryKeyGateOverlay
        recoveryKey={pendingRecoveryKey.key}
        heading="Aap ki Nayi Recovery Key"
        proceedLabel="Login Par Jayein"
        onProceed={() => { const p = pendingRecoveryKey.proceed; setPendingRecoveryKey(null); p(); }}
      />
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-3 sm:p-6 bg-gradient-to-br from-stone-100 via-emerald-50 to-stone-200 dark:from-slate-950 dark:via-slate-900 dark:to-stone-950 text-stone-900 dark:text-stone-100 font-sans">
      {/* Grand Split-Screen Card */}
      <div className="w-full max-w-5xl bg-[#FAF8F2] dark:bg-stone-900 rounded-3xl shadow-2xl border border-stone-300 dark:border-stone-800 overflow-hidden flex flex-col md:flex-row min-h-[600px]">
        {/* Left Hero Banner (Customizable Title, Subtitle, Image & Color Theme) */}
        <div
          className="preserve-dark md:w-7/12 p-6 sm:p-8 flex flex-col justify-between text-white relative overflow-hidden"
          style={theme.heroGradientStyle}
        >
          {/* Awais artwork backdrop (books + graduation cap, bottom corner) */}
          <div className="awais-login-art absolute inset-0 pointer-events-none" aria-hidden="true" />

          {/* Subtle Grid Pattern Background */}
          <div
            className="absolute inset-0 opacity-10 pointer-events-none"
            style={{
              backgroundImage: `radial-gradient(${theme.glowHex} 1px, transparent 1px)`,
              backgroundSize: '16px 16px',
            }}
          />

          {/* Top Brand Card */}
          <div className="relative z-10 p-4 rounded-2xl bg-black/40 border border-white/20 backdrop-blur-md flex items-center gap-4 shadow-lg">
            <div
              className="h-16 w-16 rounded-2xl border-2 border-[#E0B243]/80 flex items-center justify-center overflow-hidden shrink-0 shadow-lg"
              style={{ backgroundColor: theme.darkBaseHex }}
            >
              {settings.logoUrl && !logoError ? (
                <img
                  src={settings.logoUrl}
                  alt="Institute Logo"
                  onError={() => setLogoError(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <GraduationCap className="h-9 w-9 text-amber-300" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className={`text-lg sm:text-xl font-black text-[#F2C75C] tracking-wide leading-tight drop-shadow-md ${fontCls}`}>
                {isEn ? instituteNameEn : instituteNameUr}
              </h2>
              <p className={`text-[12px] font-bold text-white/95 tracking-wide mt-0.5 ${fontCls}`}>
                {tr(
                  'School & University Cloud ERP',
                  'اسکول و یونیورسٹی کلاؤڈ ای آر پی',
                  'د ښوونځي او پوهنتون کلاوډ سیستم',
                  'نظام إدارة المدارس والجامعات السحابي'
                )}
              </p>
            </div>
          </div>

          {/* Center Hero Heading & Custom Artwork */}
          <div className="relative z-10 py-4 text-center space-y-3 my-auto">
            <h1
              className="text-2xl sm:text-3xl font-black tracking-wide font-serif"
              style={{ color: theme.titleHex, textShadow: `0 0 20px ${theme.glowHex}55` }}
            >
              {theme.heroTitle}
              <span className="block text-xs sm:text-sm font-semibold text-white/85 mt-1 font-sans">
                {theme.heroSubtitle}
              </span>
            </h1>

            {/* Custom Campus Banner Frame (if uploaded in Settings) */}
            {settings.loginBannerUrl && !bannerError ? (
              <div className="max-w-[360px] mx-auto rounded-2xl overflow-hidden border-2 border-white/25 shadow-2xl bg-black/40 p-2">
                <img
                  src={settings.loginBannerUrl}
                  alt="Campus Banner"
                  onError={() => setBannerError(true)}
                  className="w-full h-44 object-cover rounded-xl"
                />
                <div className="text-center py-2 text-xs font-bold text-white/90">{isEn ? instituteNameEn : instituteNameUr}</div>
              </div>
            ) : (
              /* Default Modern Campus Graphic Frame */
              <div className="max-w-[340px] mx-auto rounded-2xl overflow-hidden border-2 border-white/20 shadow-2xl bg-black/30 p-5 flex flex-col items-center justify-center">
                <div className="w-16 h-16 rounded-2xl bg-white/10 border border-white/25 flex items-center justify-center mb-2 text-white">
                  <GraduationCap className="w-10 h-10 text-amber-300" />
                </div>
                <div className="text-sm font-bold text-white tracking-wide">{isEn ? instituteNameEn : instituteNameUr}</div>
                <div className="text-xs text-white/80 mt-1">{instituteAddress}</div>
                <div className="mt-2.5 flex items-center gap-2">
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-black/40 border border-white/25 text-white/90 ${fontCls}`}>
                    {tr(
                      `Academic Session ${settings.academicYear || '2026/2027'}`,
                      `تعلیمی سال ${settings.academicYear || '2026/2027'}`,
                      `تعلیمي کال ${settings.academicYear || '2026/2027'}`,
                      `العام الدراسي ${settings.academicYear || '2026/2027'}`
                    )}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Hero Footer */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-xs pt-3 border-t border-white/15 text-white/80 font-sans">
            <span className={`pill-nowrap font-bold flex items-center gap-1.5 ${fontCls}`}>
              <ShieldCheck className="h-4 w-4" style={{ color: theme.glowHex }} />
              {instituteAddress.split(',')[0] || tr('Main Campus', 'مرکزی کیمپس', 'مرکزي څانګه', 'الحرم الرئيسي')}
            </span>
            <span className={`pill-nowrap font-mono text-[10px] px-2 py-0.5 rounded-full bg-black/35 border border-white/20 ${fontCls}`}>
              {tr('v3.0 Cloud SaaS • Multi-Tenant Secured', 'کلاؤڈ ساس v3.0 • محفوظ پورٹل', 'کلاوډ ساس v3.0 • خوندي پورټل', 'سحابي v3.0 • بوابة محمية')}
            </span>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="md:w-5/12 p-6 sm:p-8 flex flex-col justify-between bg-white dark:bg-stone-900">
          <div>
            {saasHealth.isCloudSaas && (saasHealth.isTrial || saasHealth.isLocked) && (
              <div dir={isEn ? 'ltr' : 'rtl'} className={`mb-3.5 px-3.5 py-2.5 rounded-2xl border text-xs flex items-center justify-between gap-2 ${
                saasHealth.isLocked
                  ? 'bg-rose-500/10 border-rose-500/40'
                  : 'bg-gradient-to-r from-lime-400/20 to-emerald-500/15 border-emerald-500/35'
              }`}>
                <div className="min-w-0">
                  <div className={`text-[10px] font-black uppercase tracking-wider ${saasHealth.isLocked ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-lime-300'} ${fontCls}`}>
                    ⚡ {saasHealth.isLocked
                      ? tr('Trial Expired / Activation Required', 'ٹرائل ختم / ایکٹیویشن درکار ہے', 'ازمایښت پای ته ورسېد', 'انتهت الفترة التجريبية')
                      : tr('1-Month Campus Trial Workspace', '1 ماہ کا کیمپس ٹرائل ورک اسپیس', 'د ۱ میاشتې ازمایښتي کیمپس', 'مساحة تجربة الحرم لمدة شهر')}
                  </div>
                  <div className="font-bold text-stone-900 dark:text-white truncate">
                    {saasHealth.clientName || (isEn ? instituteNameEn : instituteNameUr)}
                  </div>
                </div>
                <span className={`px-2 py-0.5 rounded-full font-black text-[10px] shrink-0 ${
                  saasHealth.isLocked
                    ? 'bg-rose-600 text-white'
                    : 'bg-emerald-600 dark:bg-lime-400 text-white dark:text-slate-950'
                }`}>
                  {saasHealth.isLocked
                    ? tr('EXPIRED', 'ختم شدہ', 'ختم شوی', 'منتهي')
                    : `${saasHealth.daysRemaining}D ACTIVE`}
                </span>
              </div>
            )}
            {/* Header with Dark Mode & Language Switcher */}
            <div className="flex flex-wrap items-start justify-between gap-2 pb-2">
              <div className="space-y-1">
                <h2 className={`text-2xl font-black text-stone-900 dark:text-stone-100 ${fontCls}`}>
                  {tr('System Login', 'سسٹم لاگ ان', 'سیسټم ته ننوتل', 'تسجيل الدخول', 'System Login')}
                </h2>
                <p className={`text-xs text-stone-500 dark:text-stone-400 ${fontCls}`}>
                  {step === 'credentials'
                    ? tr('Select your role and enter credentials', 'اپنا رول منتخب کریں اور یوزر آئی ڈی و پاس ورڈ درج کریں۔', 'خپل رول وټاکئ او کارن نوم و پټنوم داخل کړئ.', 'اختر دورك وأدخل بيانات الاعتماد الخاصة بك.')
                    : tr('Step 2: Enter 2-Factor Authentication Code', 'مرحلہ 2: دو رخی تصدیقی کوڈ درج کریں۔', '۲ پړاو: د دوه اړخیز تایید کوډ داخل کړئ.', 'الخطوة 2: أدخل رمز التحقق الثنائي.')}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {/* Language Switcher supporting EN / UR / PS / AR */}
                <label className="relative flex items-center gap-1 px-2.5 py-1 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 text-xs font-bold border border-stone-200 dark:border-stone-700 transition-colors cursor-pointer shadow-2xs">
                  <Languages className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <select
                    aria-label={tr('Select Language', 'زبان منتخب کریں', 'ژبه وټاکئ', 'اختر اللغة')}
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as Language)}
                    className="bg-transparent text-xs font-bold outline-none cursor-pointer"
                  >
                    <option value="en" className="bg-white dark:bg-stone-900 text-stone-900 dark:text-white">English</option>
                    <option value="ru" className="bg-white dark:bg-stone-900 text-stone-900 dark:text-white">Roman Urdu</option>
                    <option value="ur" className="bg-white dark:bg-stone-900 text-stone-900 dark:text-white">اردو</option>
                    <option value="ps" className="bg-white dark:bg-stone-900 text-stone-900 dark:text-white">پښتو</option>
                    <option value="ar" className="bg-white dark:bg-stone-900 text-stone-900 dark:text-white">العربية</option>
                  </select>
                </label>

                {/* Theme Switcher */}
                <button
                  type="button"
                  onClick={toggleTheme}
                  title={isDark ? tr('Switch to Light Mode', 'روشن موڈ آن کریں', 'روښانه بڼه فعاله کړئ', 'الوضع الفاتح') : tr('Switch to Dark Mode', 'ڈارک موڈ آن کریں', 'تیاره بڼه فعاله کړئ', 'الوضع الداكن')}
                  className="p-2 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 transition-colors cursor-pointer shrink-0 shadow-xs"
                >
                  {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-indigo-500" />}
                </button>
              </div>
            </div>

            {/* Locked session (tenant switch / expiry): password re-entry */}
            {step === 'credentials' && lockedSession && (
              <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs font-bold text-amber-900 dark:text-amber-200">
                <Lock className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  {tr(
                    `Session locked for ${lockedSession.username} — please re-enter your password to continue.`,
                    `سیشن مقفل ہے (${lockedSession.username}) — جاری رکھنے کے لیے پاس ورڈ دوبارہ درج کریں۔`,
                    undefined,
                    undefined,
                    `Session locked hai (${lockedSession.username}) — password dobara likh kar continue karen.`
                  )}
                </span>
              </div>
            )}

            {/* Remembered school/user chip (smart login) */}
            {step === 'credentials' && !lockedSession && remembered?.username && remembered.role === selectedRole && (
              <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="truncate">
                  {tr('Welcome back', 'خوش آمدید', 'ښه راغلاست', 'مرحباً بعودتك', 'Khush Aamdeed')} — {remembered.username} · {isEn ? instituteNameEn : instituteNameUr}
                </span>
              </div>
            )}

            {/* 3 Role Cards: Admin, Teacher, Student-Parent */}
            {step === 'credentials' && (
              <div className="mt-4 grid grid-cols-3 gap-2" role="radiogroup" aria-label={tr('Select your role', 'اپنا رول منتخب کریں', 'خپل رول وټاکئ', 'اختر دورك', 'Apna role muntakhib karen')}>
                {([
                  { role: 'admin' as Role, icon: Crown, title: tr('Admin', 'ایڈمن', 'اډمن', 'المدير', 'Admin'), sub: tr('Full control', 'مکمل کنٹرول', 'بشپړ کنټرول', 'تحكم كامل', 'Mukammal control') },
                  { role: 'teacher' as Role, icon: GraduationCap, title: tr('Faculty', 'اساتذہ', 'استاذان', 'المعلم', 'Asatza'), sub: tr('Class & marks', 'کلاس و نمبرات', 'ټولګی او نمرې', 'الصف والدرجات', 'Class o number') },
                  { role: 'student' as Role, icon: BookOpen, title: tr('Student', 'طالب علم', 'زده‌کوونکی', 'الطالب', 'Talib Ilm'), sub: tr('Parent portal', 'سرپرست پورٹل', 'د والدینو پورټل', 'بوابة ولي الأمر', 'Sarparast portal') },
                ]).map(({ role, icon: RoleIcon, title, sub }) => (
                  <button
                    key={role}
                    type="button"
                    role="radio"
                    aria-checked={selectedRole === role}
                    onClick={() => handleRoleTabChange(role)}
                    style={selectedRole === role ? theme.buttonStyle : undefined}
                    className={`py-3 px-2 rounded-2xl text-xs font-bold transition-all flex flex-col items-center justify-center gap-1 cursor-pointer border focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                      selectedRole === role
                        ? 'text-white shadow-lg border-transparent scale-[1.02]'
                        : 'bg-stone-50 dark:bg-stone-800/80 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-emerald-400/60 hover:text-emerald-700 dark:hover:text-emerald-300'
                    }`}
                  >
                    <RoleIcon className="h-5 w-5" />
                    <span className={fontCls}>{title}</span>
                    <span className={`text-[10px] font-semibold ${selectedRole === role ? 'text-white/85' : 'text-stone-400 dark:text-stone-500'} ${fontCls}`}>{sub}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Login mode: Password vs Staff PIN (admin/teachers) */}
            {step === 'credentials' && selectedRole !== 'student' && (
              <div className="mt-3 grid grid-cols-2 gap-1 p-1 rounded-2xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700" role="tablist" aria-label={tr('Login method', 'لاگ ان طریقہ', undefined, undefined, 'Login ka tareeqa')}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={loginMode === 'password'}
                  onClick={() => { setLoginMode('password'); setErrorMessage(''); setPinEntry(''); }}
                  className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    loginMode === 'password'
                      ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-sm border border-stone-200 dark:border-stone-700'
                      : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  {tr('Password Login', 'پاس ورڈ لاگ ان', undefined, undefined, 'Password Login')}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={loginMode === 'pin'}
                  onClick={() => { setLoginMode('pin'); setErrorMessage(''); setPassword(''); }}
                  className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    loginMode === 'pin'
                      ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-sm border border-stone-200 dark:border-stone-700'
                      : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  {tr('Staff PIN Login', 'اسٹاف PIN لاگ ان', undefined, undefined, 'PIN Se Login Karen')}
                </button>
              </div>
            )}

            {/* Error Message */}
            {errorMessage && (
              <span className="sr-only" role="alert">{errorMessage}</span>
            )}
            {errorMessage && (
              <div className="mt-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-bold animate-in fade-in text-center">
                {errorMessage}
              </div>
            )}
            {loginNotice && (
              <div className="mt-3 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold animate-in fade-in text-center">
                {loginNotice}
              </div>
            )}

            {/* STEP: FORCED PASSWORD CHANGE (seeded/default accounts) */}
            {step === 'changePassword' ? (
              <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
                <p className={`text-xs font-semibold text-stone-600 dark:text-stone-300 ${fontCls}`}>
                  {isEn
                    ? 'This account still uses a default password. Set a new password to continue.'
                    : 'یہ اکاؤنٹ اب بھی ڈیفالٹ پاس ورڈ پر ہے۔ آگے بڑھنے کے لیے نیا پاس ورڈ مقرر کریں۔'}
                </p>
                <div>
                  <label className={`block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1 ${fontCls}`}>
                    {tr('New Password *', 'نیا پاس ورڈ *', 'نوی پټنوم *', 'كلمة المرور الجديدة *')}
                  </label>
                  <input
                    type="password"
                    required
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full text-xs font-semibold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#0A6B63]"
                  />
                </div>
                <div>
                  <label className={`block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1 ${fontCls}`}>
                    {tr('Confirm New Password *', 'نیا پاس ورڈ دوبارہ *', 'نوی پټنوم بیا *', 'تأكيد كلمة المرور *')}
                  </label>
                  <input
                    type="password"
                    required
                    autoComplete="new-password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full text-xs font-semibold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#0A6B63]"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-[#0A6B63] hover:bg-[#085750] text-white font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer"
                >
                  {isEn ? 'Save New Password & Continue' : 'نیا پاس ورڈ محفوظ کریں'}
                </button>
              </form>
            ) : step === 'credentials' && loginMode === 'pin' && selectedRole !== 'student' ? (
              /* STAFF PIN LOGIN: tap your tile, enter PIN on the keypad */
              <form onSubmit={handlePinSubmit} className="mt-4 space-y-3.5">
                {pinCandidates.length === 0 ? (
                  <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-xs font-semibold text-center">
                    {tr(
                      'No staff PIN is set yet. Admin can set PINs in Settings → Staff PIN Login, or use Password Login.',
                      'ابھی کسی اسٹاف کا PIN سیٹ نہیں ہے۔ ایڈمن Settings سے PIN سیٹ کر سکتا ہے، یا پاس ورڈ لاگ ان استعمال کریں۔',
                      undefined,
                      undefined,
                      'Abhi kisi staff ka PIN set nahi hai. Admin Settings se PIN set kar sakta hai, ya Password Login use karen.'
                    )}
                  </div>
                ) : (
                  <>
                    <p className={`text-xs font-bold text-stone-700 dark:text-stone-300 ${fontCls}`}>
                      {tr('Select your name:', 'اپنا نام منتخب کریں:', undefined, undefined, 'Apna naam muntakhib karen:')}
                    </p>
                    <div className="grid grid-cols-3 gap-2 max-h-44 overflow-y-auto pe-1" role="radiogroup" aria-label={tr('Select staff member', 'اسٹاف منتخب کریں', undefined, undefined, 'Staff muntakhib karen')}>
                      {pinCandidates.map((c) => {
                        const active = selectedPinUser?.username === c.username;
                        const initials = c.fullName.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
                        return (
                          <button
                            key={c.username}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => { setSelectedPinUser({ username: c.username, fullName: c.fullName, role: c.role }); setPinEntry(''); setErrorMessage(''); }}
                            className={`py-2.5 px-1.5 rounded-2xl text-[11px] font-bold transition-all flex flex-col items-center justify-center gap-1 cursor-pointer border focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                              active
                                ? 'bg-emerald-600 text-white shadow-lg border-transparent scale-[1.02]'
                                : 'bg-stone-50 dark:bg-stone-800/80 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700 hover:border-emerald-400/60'
                            }`}
                          >
                            {c.photoPath ? (
                              <img src={c.photoPath} alt="" className="h-9 w-9 rounded-full object-cover border border-white/40" />
                            ) : (
                              <span className={`h-9 w-9 rounded-full flex items-center justify-center text-xs font-black ${active ? 'bg-white/20 text-white' : 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300'}`}>
                                {initials}
                              </span>
                            )}
                            <span className="truncate max-w-full">{isEn ? c.fullName : (c.fullNameUrdu || c.fullName)}</span>
                            <span className={`text-[9px] font-semibold uppercase tracking-wide ${active ? 'text-white/85' : 'text-stone-400 dark:text-stone-500'}`}>
                              {c.role === 'admin' ? tr('Admin', 'ایڈمن', undefined, undefined, 'Admin') : tr('Faculty', 'اساتذہ', undefined, undefined, 'Asatza')}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* PIN dots */}
                    <div className="flex items-center justify-center gap-2 py-1" aria-label={tr('PIN entry', 'PIN اندراج', undefined, undefined, 'PIN entry')}>
                      {Array.from({ length: 8 }).map((_, i) => (
                        <span
                          key={i}
                          className={`h-3 w-3 rounded-full border transition-all ${
                            i < pinEntry.length
                              ? 'bg-emerald-600 border-emerald-600 scale-110'
                              : 'bg-transparent border-stone-300 dark:border-stone-600'
                          } ${i >= 4 && pinEntry.length <= i ? 'opacity-40' : ''}`}
                        />
                      ))}
                    </div>

                    {/* Numeric keypad */}
                    <div className="grid grid-cols-3 gap-1.5 max-w-[240px] mx-auto" aria-label="PIN keypad">
                      {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((k) => (
                        <button
                          key={k}
                          type="button"
                          aria-label={k === '⌫' ? 'Backspace' : k === 'C' ? 'Clear' : `Digit ${k}`}
                          onClick={() => {
                            if (k === 'C') setPinEntry('');
                            else if (k === '⌫') setPinEntry((p) => p.slice(0, -1));
                            else setPinEntry((p) => (p.length < 8 ? p + k : p));
                          }}
                          className="pin-key py-3 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-base font-black text-stone-800 dark:text-stone-100 hover:border-emerald-400/70 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 active:scale-95 cursor-pointer focus-visible:ring-2 focus-visible:ring-emerald-400"
                        >
                          {k}
                        </button>
                      ))}
                    </div>

                    <button
                      type="submit"
                      disabled={!selectedPinUser || pinEntry.length < 4}
                      style={theme.buttonStyle}
                      className={`w-full py-3 rounded-xl hover:brightness-110 text-white font-bold text-xs shadow-lg transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${fontCls}`}
                    >
                      <KeyRound className="h-4 w-4" />
                      <span>{tr('Login with PIN', 'PIN سے لاگ ان کریں', undefined, undefined, 'PIN Se Login Karen')}</span>
                    </button>
                    <p className="text-center text-[11px] text-stone-500 dark:text-stone-400">
                      {tr('5 wrong attempts lock the account for 15 minutes.', '5 غلط کوششوں پر اکاؤنٹ 15 منٹ بند ہو جاتا ہے۔', undefined, undefined, '5 ghalat koshishon par account 15 minute band ho jata hai.')}
                    </p>
                  </>
                )}
              </form>
            ) : step === 'credentials' ? (
              <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
                <div>
                  <label className={`block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1 ${fontCls}`}>
                    {selectedRole === 'student'
                      ? tr('Admission No / Roll No *', 'داخلہ نمبر / رول نمبر *', 'د داخلې شمیره *', 'رقم القبول / الطالب *')
                      : tr('Username / User ID *', 'یوزر آئی ڈی *', 'کارن نوم *', 'اسم المستخدم *')}
                  </label>
                  <div className="relative">
                    <UserIcon className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
                    <input
                      type="text"
                      required
                      autoFocus
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder={
                        isLocalDev
                          ? (selectedRole === 'admin' ? 'admin' : selectedRole === 'teacher' ? 'teacher' : 'STD-0001')
                          : (selectedRole === 'student' ? (isEn ? 'Enter Admission / Roll No' : 'داخلہ / رول نمبر درج کریں') : (isEn ? 'Enter Username / ID' : 'یوزر آئی ڈی درج کریں'))
                      }
                      className="w-full text-xs font-semibold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl ps-9 pe-3 py-2.5 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#0A6B63]"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className={`block text-xs font-bold text-stone-700 dark:text-stone-300 ${fontCls}`}>
                      {selectedRole === 'student'
                        ? tr('Student PIN / Password *', 'طالب علم پن کوڈ / پاس ورڈ *', 'د زده‌کوونکي پټنوم *', 'رمز الطالب *')
                        : tr('Password *', 'پاس ورڈ *', 'پټنوم *', 'كلمة المرور *')}
                    </label>
                    <button
                      type="button"
                      onClick={handleOpenRecovery}
                      className={`text-[11px] font-bold text-[#0A6B63] dark:text-emerald-400 hover:underline cursor-pointer ${fontCls}`}
                    >
                      {tr('Forgot ID / Password?', 'یوزر آئی ڈی یا پاس ورڈ بھول گئے؟', 'آی ډي / پټنوم مو هیر شوی؟', 'نسيت كلمة المرور؟')}
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onKeyUp={(e) => setCapsLockOn(e.getModifierState?.('CapsLock') ?? false)}
                      onKeyDown={(e) => setCapsLockOn(e.getModifierState?.('CapsLock') ?? false)}
                      onBlur={() => setCapsLockOn(false)}
                      placeholder="••••••••••••"
                      className="w-full text-xs font-semibold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl ps-9 pe-10 py-2.5 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#0A6B63]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute end-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {capsLockOn && (
                  <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5" />
                    {tr('Caps Lock is ON — your password may be wrong', 'Caps Lock آن ہے — پاس ورڈ غلط ہو سکتا ہے', 'Caps Lock فعال دی', 'Caps Lock مفعّل', 'Caps Lock ON hai — password ghalat ho sakta hai')}
                  </p>
                )}

                {/* Numeric PIN pad for student/teacher quick entry */}
                {selectedRole !== 'admin' && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setShowPinPad((v) => !v)}
                      className="text-[11px] font-bold text-[#0A6B63] dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      {showPinPad
                        ? tr('Use keyboard instead', 'کی بورڈ استعمال کریں', 'کیبورډ وکاروئ', 'استخدم لوحة المفاتيح', 'Keyboard use karen')
                        : tr('Use PIN pad', 'PIN پیڈ استعمال کریں', 'PIN پیډ وکاروئ', 'استخدم لوحة PIN', 'PIN pad use karen')}
                    </button>
                    {showPinPad && (
                      <div className="grid grid-cols-3 gap-1.5 max-w-[220px] mx-auto" aria-label="PIN pad">
                        {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((k) => (
                          <button
                            key={k}
                            type="button"
                            aria-label={k === '⌫' ? 'Backspace' : k === 'C' ? 'Clear' : `Digit ${k}`}
                            onClick={() => {
                              if (k === 'C') setPassword('');
                              else if (k === '⌫') setPassword((p) => p.slice(0, -1));
                              else setPassword((p) => (p.length < 16 ? p + k : p));
                            }}
                            className="pin-key py-2.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-sm font-black text-stone-800 dark:text-stone-100 hover:border-emerald-400/70 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 cursor-pointer focus-visible:ring-2 focus-visible:ring-emerald-400"
                          >
                            {k}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Role Specific Security Info Box */}
                {selectedRole === 'admin' ? (
                  <div className="p-3 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200 text-xs flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-[#0A6B63] shrink-0" />
                    <span>
                      {(settings.twoFactorAdminRequired || dataService.getAdminUser()?.twoFactorEnabled)
                        ? tr('Secure Admin Portal — 2FA & private tenant session protection', 'محفوظ ایڈمن پورٹل — 2FA و پرائیویٹ سیشن پروٹیکشن')
                        : tr('Secure Admin Portal — Private tenant session protection', 'محفوظ ایڈمن پورٹل — پرائیویٹ سیشن پروٹیکشن')}
                    </span>
                  </div>
                ) : selectedRole === 'teacher' ? (
                  <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 text-teal-900 dark:text-teal-200 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-bold">
                      <ShieldCheck className="h-4 w-4 text-teal-600 shrink-0" />
                      <span>{isEn ? 'Teacher Academic Workspace:' : 'اساتذہ و معلمات کا لاگ ان:'}</span>
                    </div>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      {isEn ? 'Manage daily attendance, classroom syllabus, tuition collection, and timetable.' : 'اپنی کلاس کی حاضری، نصاب و اسباق، اور فیس وصولی کے لیے لاگ ان ہوں۔'}
                    </p>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-bold">
                      <BookOpen className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span>{isEn ? 'Student & Parent Portal:' : 'طلباء و سرپرست لاگ ان:'}</span>
                    </div>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      {isEn ? 'Access personal attendance records, exam datesheet, printable DMC, and fee challan.' : 'اپنی حاضری رپورٹ، امتحانی ڈیٹ شیٹ، رزلٹ کارڈ اور فیس چالان کے لیے لاگ ان ہوں۔'}
                    </p>
                  </div>
                )}

                {showLoginDomain && (
                  <div>
                    <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                      Apni Shop Ka Domain (lazmi)
                    </label>
                    <input
                      type="text"
                      autoComplete="off"
                      value={loginDomain}
                      onChange={(e) => setLoginDomain(e.target.value)}
                      placeholder="aapkidukan.mbasofthub.com"
                      className="w-full text-xs font-semibold bg-stone-50 dark:bg-stone-800 border border-amber-400 dark:border-amber-600 rounded-xl px-3 py-2.5 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#0A6B63] font-mono"
                    />
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-1">
                      Ye username ek se zyada shop par hai, is liye apni shop ka domain likhna lazmi hai.
                    </p>
                  </div>
                )}

                {/* Sign In Button */}
                <button
                  type="submit"
                  style={theme.buttonStyle}
                  className={`w-full py-3 rounded-xl hover:brightness-110 text-white font-bold text-xs shadow-lg transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer mt-2 ${fontCls}`}
                >
                  <span>{tr('Sign In to Portal', 'پورٹل میں لاگ ان کریں', 'سیسټم ته ننوځئ', 'تسجيل الدخول', 'Portal me login karen')}</span>
                  <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                </button>

                <p className="text-center text-[11px] text-stone-500 dark:text-stone-400">
                  <button
                    type="button"
                    onClick={handleOpenRecovery}
                    className="font-bold text-[#0A6B63] dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    {tr('Locked out? Recover your account here', 'اکاؤنٹ بند ہے؟ یہاں سے بحال کریں', 'حساب بند دی؟ دلته یې بیرته ترلاسه کړئ', 'هل تم إغلاق الحساب؟ استعده هنا', 'School band hai? Recovery yahan se karen')}
                  </button>
                </p>
              </form>
            ) : (
              /* STEP 2: 2FA AUTHENTICATOR VERIFICATION */
              <div className="mt-4 space-y-3.5 animate-in fade-in">
                <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-center space-y-1.5">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center mx-auto shadow-md">
                    <Smartphone className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className={`font-bold text-sm text-emerald-900 dark:text-emerald-200 ${fontCls}`}>
                      {tr('2-Factor Authentication (2FA)', 'دو رخی تصدیقی کوڈ', 'دوه اړخیزه تاییدي', 'المصادقة الثنائية')}
                    </h3>
                    <p className="text-xs text-emerald-700 dark:text-emerald-300 mt-0.5">
                      {isEn
                        ? `Welcome ${pendingUser?.fullName}! Enter the 6-digit code from your Google Authenticator.`
                        : `محترم ${pendingUser?.fullNameUrdu || pendingUser?.fullName}! اپنے گوگل اتھینٹیکیٹر سے 6 ہندسوں کا کوڈ درج کریں۔`}
                    </p>
                  </div>
                </div>

                <form onSubmit={handleSubmit} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1 text-center">
                      {useBackupCode
                        ? (isEn ? 'Enter 8-digit Emergency Backup Code:' : '8 ہندسوں کا ہنگامی بیک اپ کوڈ درج کریں:')
                        : (isEn ? '6-Digit Authenticator Code:' : '6 ہندسوں کا سیکیورٹی کوڈ:')}
                    </label>
                    <div className="relative">
                      <KeyRound className="absolute start-3 top-1/2 -translate-y-1/2 h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                      <input
                        type="text"
                        autoFocus
                        required
                        autoComplete="off"
                        maxLength={useBackupCode ? 10 : 8}
                        value={totpCode}
                        onChange={(e) => setTotpCode(e.target.value)}
                        placeholder={useBackupCode ? '12345678' : '• • •  • • •'}
                        className="w-full text-center text-xl tracking-[0.3em] font-mono font-bold bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl py-3 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#0A6B63]"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setUseBackupCode(!useBackupCode);
                        setTotpCode('');
                        setErrorMessage('');
                      }}
                      className="text-emerald-700 dark:text-emerald-400 hover:underline font-semibold cursor-pointer"
                    >
                      {useBackupCode
                        ? (isEn ? '← Use Authenticator App Code' : '← موبائل کوڈ استعمال کریں')
                        : (isEn ? 'Use Emergency Backup Code' : 'ہنگامی بیک اپ کوڈ استعمال کریں')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStep('credentials');
                        setPendingUser(null);
                        setTotpCode('');
                        setErrorMessage('');
                      }}
                      className="text-stone-500 hover:underline cursor-pointer flex items-center gap-1"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>{isEn ? 'Back' : 'واپس'}</span>
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={isVerifying2Fa}
                    style={theme.buttonStyle}
                    className="w-full py-3 rounded-xl hover:brightness-110 text-white font-bold text-xs shadow-lg transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>{isVerifying2Fa ? (isEn ? 'Verifying...' : 'تصدیق جاری ہے...') : (isEn ? 'Verify & Enter Dashboard' : 'کوڈ تصدیق کریں اور لاگ ان ہوں')}</span>
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* Institutional + MBA SoftHub Promotional Support Footer */}
          <div className="pt-3 mt-3 border-t border-stone-100 dark:border-stone-800 text-center space-y-1.5">
            {settings.loginShowFooterContact !== false && (
              <div className={`text-center text-[10px] text-stone-400 ${fontCls}`}>
                {isEn ? instituteNameEn : instituteNameUr} • {instituteAddress}
                {settings.phonePrimary ? ` • ${tr('Tel', 'فون', 'تلیفون', 'هاتف')}: ${settings.phonePrimary}` : ''}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[10px] text-stone-500 dark:text-stone-400 font-sans" dir="ltr">
              <span className="font-bold text-stone-700 dark:text-stone-300">⚡ MBA SoftHub</span>
              <span>•</span>
              <a href="https://mbasofthub.com" target="_blank" rel="noopener noreferrer" className="text-emerald-700 dark:text-emerald-400 font-bold hover:underline">
                mbasofthub.com
              </a>
              <span>•</span>
              <a href="mailto:support@mbasofthub.com" className="text-sky-700 dark:text-sky-400 hover:underline">
                support@mbasofthub.com
              </a>
              <span>•</span>
              <a href="https://wa.me/14706857449" target="_blank" rel="noopener noreferrer" className="text-emerald-700 dark:text-emerald-400 font-mono font-semibold hover:underline">
                +1 470 685 7449
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Password & User ID Recovery Modal */}
      {showRecovery && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 p-5 shadow-2xl space-y-3.5 text-xs">
            <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-800 pb-2.5">
              <h3 className="font-black text-sm text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-emerald-600" />
                <span>{isEn ? 'Recover User ID & Reset Password' : 'یوزر آئی ڈی اور پاس ورڈ بحالی'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowRecovery(false)}
                className="px-2 py-1 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 font-bold cursor-pointer"
              >
                ×
              </button>
            </div>

            <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed">
              {isEn
                ? 'Admin / Owner: Enter your One-Time Recovery Key (MBA-REC-...), Portal Cloud License Key (MBA-SAAS-SCH-...), or registered Admin Email (OTP).'
                : 'ایڈمن / اونر: اپنا ون ٹائم ریکوری کی (MBA-REC-...)، کلاؤڈ لائسنس کی (MBA-SAAS-SCH-...) یا رجسٹرڈ ای میل (OTP) درج کریں۔'}
            </p>

            {!recoveryVerified ? (
              <form onSubmit={handleVerifyRecovery} className="space-y-2.5">
                <div className="relative">
                  <input
                    type={showRecoveryInput ? 'text' : 'password'}
                    required
                    disabled={recoveryOtpSent}
                    autoComplete="off"
                    value={recoveryInput}
                    onChange={(e) => { setRecoveryInput(e.target.value); setPendingResolve(null); }}
                    placeholder={isEn ? 'Enter MBA-REC-... or MBA-SAAS-... key or Email' : 'MBA-REC-... / MBA-SAAS-... یا رجسٹرڈ ای میل'}
                    className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl px-3 pe-10 py-2 text-stone-900 dark:text-stone-100 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRecoveryInput(!showRecoveryInput)}
                    aria-label={showRecoveryInput ? 'Hide recovery key' : 'Show recovery key'}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 cursor-pointer"
                  >
                    {showRecoveryInput ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {(showRecoveryDomain || classifyKey(recoveryInput) === 'recovery') && !recoveryOtpSent && (
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                      Apni Shop Ka Domain (Recovery Key ke liye lazmi)
                    </label>
                    <input
                      type="text"
                      autoComplete="off"
                      value={recoveryDomain}
                      onChange={(e) => setRecoveryDomain(e.target.value)}
                      placeholder="aapkidukan.mbasofthub.com"
                      className="w-full bg-stone-50 dark:bg-stone-800 border border-amber-400 dark:border-amber-600 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 font-mono"
                    />
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-1">
                      License Key (MBA-SAAS-) par domain ki zaroorat nahi — shop khud mil jati hai. Recovery Key (MBA-REC-) par domain lazmi hai.
                    </p>
                  </div>
                )}
                {pendingResolve && (
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 space-y-2">
                    <p className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200">
                      {shopFoundConfirmText(pendingResolve.shop, getTenantDomain())}
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={recoveryBusy}
                        className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
                      >
                        Haan, Aage Barhein
                      </button>
                      <button
                        type="button"
                        onClick={() => { setPendingResolve(null); setRecoveryMsg(null); }}
                        className="flex-1 py-2 rounded-xl bg-stone-200 dark:bg-stone-700 text-stone-800 dark:text-stone-100 font-bold cursor-pointer"
                      >
                        Nahi, Key Dobara Check Karoon Ga
                      </button>
                    </div>
                  </div>
                )}
                {recoveryOtpSent && (
                  <input
                    type="text"
                    required
                    value={recoveryOtpCode}
                    onChange={(e) => setRecoveryOtpCode(e.target.value)}
                    placeholder={isEn ? 'Enter 6-digit OTP code from Email' : 'ای میل سے موصول 6 ہندسوں کا OTP کوڈ درج کریں'}
                    className="w-full bg-stone-50 dark:bg-stone-800 border border-emerald-500 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 font-mono font-bold text-center tracking-widest"
                  />
                )}
                <button
                  type="submit"
                  disabled={recoveryBusy || !recoveryInput.trim() || (recoveryOtpSent && recoveryOtpCode.trim().length < 4)}
                  style={theme.buttonStyle}
                  className="w-full py-2.5 rounded-xl text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {recoveryBusy
                    ? (isEn ? 'Verifying...' : 'تصدیق جاری ہے...')
                    : recoveryOtpSent
                    ? (isEn ? 'Verify OTP Code' : 'OTP کوڈ کی تصدیق کریں')
                    : (isEn ? 'Verify Key / Send Email OTP' : 'تصدیق کریں / OTP بھیجیں')}
                </button>
              </form>
            ) : (
              <form onSubmit={handleResetAdminPassword} className="space-y-2.5">
                <div className="relative">
                  <input
                    type={showRecoveryPwd ? 'text' : 'password'}
                    required
                    minLength={4}
                    autoComplete="new-password"
                    value={recoveryNewPwd}
                    onChange={(e) => setRecoveryNewPwd(e.target.value)}
                    placeholder={isEn ? 'Enter New Password (min 4 chars)' : 'نیا پاس ورڈ درج کریں (کم از کم 4 حروف)'}
                    className="w-full bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl px-3 pe-10 py-2 text-stone-900 dark:text-stone-100 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRecoveryPwd(!showRecoveryPwd)}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 cursor-pointer"
                  >
                    {showRecoveryPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <button
                  type="submit"
                  style={theme.buttonStyle}
                  className="w-full py-2.5 rounded-xl text-white font-bold cursor-pointer"
                >
                  {isEn ? 'Save New Password & Fill Login' : 'نیا پاس ورڈ محفوظ کریں'}
                </button>
              </form>
            )}

            {recoveryMsg && (
              <div className={`p-2.5 rounded-xl border text-[11px] font-semibold ${recoveryMsg.ok ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 text-emerald-800 dark:text-emerald-300' : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 text-rose-800 dark:text-rose-300'}`}>
                {recoveryMsg.text}
              </div>
            )}

          </div>
        </div>
      )}
    </div>
  );
};
