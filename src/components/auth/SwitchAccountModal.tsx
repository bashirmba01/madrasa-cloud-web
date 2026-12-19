import React, { useState } from 'react';
import {
  Lock,
  User as UserIcon,
  Eye,
  EyeOff,
  ShieldCheck,
  X,
  ArrowRight,
  Crown,
  GraduationCap,
  Smartphone,
  KeyRound,
  ArrowLeft,
} from 'lucide-react';
import { User, Role } from '../../types';
import { dataService } from '../../services/dataService';
import { verifyTOTPCode } from '../../utils/totp';

interface SwitchAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetRole: Role;
  onSuccess: (user: User) => void;
}

export const SwitchAccountModal: React.FC<SwitchAccountModalProps> = ({
  isOpen,
  onClose,
  targetRole,
  onSuccess,
}) => {
  const [step, setStep] = useState<'credentials' | '2fa'>('credentials');
  const [pendingUser, setPendingUser] = useState<User | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isVerifying2Fa, setIsVerifying2Fa] = useState(false);
  const [useBackupCode, setUseBackupCode] = useState(false);

  if (!isOpen) return null;

  const handleClose = () => {
    setStep('credentials');
    setPendingUser(null);
    setUsername('');
    setPassword('');
    setTotpCode('');
    setErrorMessage('');
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (step === 'credentials') {
      if (!username.trim() || !password.trim()) {
        setErrorMessage('براہ کرم یوزر آئی ڈی اور پاس ورڈ درج کریں۔');
        return;
      }

      const user = dataService.authenticate(username.trim(), password.trim());
      if (!user) {
        setErrorMessage('غلط یوزر نیم یا پاس ورڈ! تصدیق میں ناکامی۔');
        return;
      }

      if (user.role !== targetRole) {
        setErrorMessage(
          `یہ اکاؤنٹ '${user.role === 'admin' ? 'ایڈمن' : 'استاد'}' کا ہے — آپ '${targetRole === 'admin' ? 'ایڈمن' : 'استاد'}' پینل پر سوئچ کر رہے ہیں۔`
        );
        return;
      }

      // Check if 2FA is enabled for this account
      if (user.twoFactorEnabled) {
        setPendingUser(user);
        setStep('2fa');
        setTotpCode('');
        setErrorMessage('');
        return;
      }

      // Success without 2FA
      dataService.confirmLogin(user);
      onSuccess(user);
      handleClose();
    } else {
      // Step 2: 2FA Verification
      if (!totpCode.trim()) {
        setErrorMessage('براہ کرم 6 ہندسوں کا کوڈ یا بیک اپ کوڈ درج کریں۔');
        return;
      }

      if (!pendingUser) return;
      setIsVerifying2Fa(true);

      const secret = pendingUser.twoFactorSecret || '';
      const backup = pendingUser.twoFactorBackupCode || '';
      if (!secret && !backup) {
        setIsVerifying2Fa(false);
        setErrorMessage('اس اکاؤنٹ کے لیے 2FA سیکرٹ سیٹ نہیں ہے۔ براہ کرم ایڈمن سے رابطہ کریں۔');
        return;
      }
      const result = await verifyTOTPCode(totpCode, secret, backup);
      setIsVerifying2Fa(false);

      if (result.valid) {
        dataService.confirmLogin(pendingUser);
        onSuccess(pendingUser);
        handleClose();
      } else {
        setErrorMessage('غلط 2FA کوڈ! گوگل اتھینٹیکیٹر یا ہنگامی بیک اپ کوڈ کی تصدیق کریں۔');
      }
    }
  };

  const isAdminTarget = targetRole === 'admin';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-md max-h-[92dvh] overflow-y-auto border border-stone-200 dark:border-stone-800 p-6 space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
          <div className="flex items-center gap-2.5">
            <div
              className={`p-2 rounded-xl ${
                isAdminTarget
                  ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                  : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
              }`}
            >
              {isAdminTarget ? <Crown className="h-5 w-5" /> : <GraduationCap className="h-5 w-5" />}
            </div>
            <div>
              <h3 className="font-bold text-base text-stone-900 dark:text-stone-100">
                {isAdminTarget ? 'ایڈمن پینل لاگ ان (Switch to Admin)' : 'استاد پینل لاگ ان (Switch to Teacher)'}
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {step === 'credentials'
                  ? 'سیکیورٹی تصدیق: آگے بڑھنے کے لیے یوزر و پاس ورڈ درج کریں'
                  : 'مرحلہ 2: دو رخی تصدیقی کوڈ (2FA Code) داخل کریں'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-xl text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Error Notification */}
        {errorMessage && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-bold text-center animate-in fade-in">
            {errorMessage}
          </div>
        )}

        {/* STEP 1: USERNAME & PASSWORD */}
        {step === 'credentials' ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 text-xs flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>
                {isAdminTarget
                  ? 'ایڈمنسٹریٹر پینل پر سوئچ کرنے کے لیے ایڈمن کا یوزر نیم اور پاس ورڈ درکار ہے۔'
                  : 'استاد کے پینل پر سوئچ کرنے کے لیے متعلقہ استاد کا یوزر نیم اور پاس ورڈ درکار ہے۔'}
              </span>
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1.5">
                یوزر آئی ڈی (User ID) *
              </label>
              <div className="relative">
                <UserIcon className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
                <input
                  type="text"
                  autoFocus
                  required
                  autoComplete="off"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={isAdminTarget ? 'admin' : 'استاد کا یوزر نیم'}
                  className="w-full text-xs font-semibold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl ps-9 pe-3 py-3 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1.5">
                پاس ورڈ (Password) *
              </label>
              <div className="relative">
                <Lock className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="off"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full text-xs font-semibold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl ps-9 pe-10 py-3 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute end-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="pt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={handleClose}
                className="flex-1 py-3 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 text-xs font-bold transition-colors cursor-pointer"
              >
                منسوخ کریں (Cancel)
              </button>
              <button
                type="submit"
                className={`flex-1 py-3 px-4 rounded-xl text-white text-xs font-bold transition-all shadow-md active:scale-95 flex items-center justify-center gap-2 cursor-pointer ${
                  isAdminTarget ? 'bg-amber-700 hover:bg-amber-800' : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                تصدیق و آگے بڑھیں
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              </button>
            </div>
          </form>
        ) : (
          /* STEP 2: 2FA FOR ROLE SWITCH */
          <div className="space-y-4 animate-in fade-in">
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-center space-y-2">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center mx-auto shadow-md">
                <Smartphone className="h-5 w-5" />
              </div>
              <div>
                <h4 className="font-bold text-sm text-emerald-900 dark:text-emerald-200">
                  ٹو فیکٹر سیکیورٹی تصدیق (2FA Code)
                </h4>
                <p className="text-xs text-emerald-700 dark:text-emerald-300 mt-0.5">
                  اکاؤنٹ <strong>{pendingUser?.fullNameUrdu || pendingUser?.fullName}</strong> پر 2FA فعال ہے۔ اپنے گوگل اتھینٹیکیٹر سے 6 ہندسوں کا کوڈ درج کریں۔
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1.5 text-center">
                  {useBackupCode ? '8 ہندسوں کا ہنگامی بیک اپ کوڈ:' : '6 ہندسوں کا اتھینٹیکیٹر کوڈ:'}
                </label>
                <div className="relative">
                  <KeyRound className="absolute start-3 top-1/2 -translate-y-1/2 h-5 w-5 text-emerald-600" />
                  <input
                    type="text"
                    autoFocus
                    required
                    autoComplete="off"
                    maxLength={useBackupCode ? 10 : 8}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder={useBackupCode ? 'مثلاً: 12345678' : '• • •  • • •'}
                    className="w-full text-center text-xl tracking-[0.3em] font-mono font-bold bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl py-3.5 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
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
                  {useBackupCode ? '← موبائل کوڈ استعمال کریں' : 'ہنگامی بیک اپ کوڈ'}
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
                  واپس
                </button>
              </div>

              <div className="pt-2 flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleClose}
                  className="flex-1 py-3 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 text-xs font-bold transition-colors cursor-pointer"
                >
                  منسوخ کریں
                </button>
                <button
                  type="submit"
                  disabled={isVerifying2Fa}
                  className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all shadow-md active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {isVerifying2Fa ? 'تصدیق جاری ہے...' : 'تصدیق و لاگ ان'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
