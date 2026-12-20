import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck, EyeOff } from 'lucide-react';
import { dataService } from '../../services/dataService';
import {
  financeGateState,
  readFinanceUnlockSession,
  readFinanceUnlockUntil,
  subscribeFinanceLock,
  unlockFinance,
  lockFinance,
} from '../../services/financeLock';
import { useLanguage } from '../../context/LanguageContext';

/** Reactive finance-lock state shared by every finance surface. */
export function useFinanceLock() {
  const [tick, setTick] = useState(0);
  useEffect(() => subscribeFinanceLock(() => setTick((t) => t + 1)), []);
  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 30000);
    return () => window.clearInterval(id);
  }, []);
  void tick;
  const state = financeGateState({
    hasPin: dataService.hasFinancialPin(),
    unlockedUntil: readFinanceUnlockUntil(),
    now: Date.now(),
    // The unlock counts only for the login session that earned it:
    // logout -> re-login (or account/tenant switch) starts locked.
    unlockStamp: readFinanceUnlockSession(),
    sessionStamp: dataService.getFinanceSessionStamp(),
  });
  const unlock = () => unlockFinance(Date.now(), dataService.getFinanceSessionStamp());
  return { state, locked: state !== 'unlocked', unlock, lock: lockFinance };
}

/**
 * Gates finance data behind the Financial PIN. When no PIN exists yet,
 * the first unlock sets one (same setup flow the Dashboard had).
 * Children render only while unlocked; a lock button re-locks.
 */
export const FinancePinGate: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => {
  const { language } = useLanguage();
  const isEn = language === 'en';
  const { state, locked, unlock } = useFinanceLock();
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState('');

  if (!locked) {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap justify-end gap-2">
          <button
            onClick={() => lockFinance()}
            className="inline-flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-full bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:text-rose-600 cursor-pointer"
          >
            <EyeOff className="w-3.5 h-3.5" />
            {isEn ? 'Lock Figures' : 'اعداد بند کریں'}
          </button>
        </div>
        {children}
      </div>
    );
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (state === 'setup') {
      if (pin.trim().length < 4) {
        setError(isEn ? 'PIN must be at least 4 digits.' : 'پن کم از کم 4 ہندسوں کا ہو۔');
        return;
      }
      if (pin.trim() !== confirmPin.trim()) {
        setError(isEn ? 'PINs do not match. Please re-enter.' : 'پن مماثل نہیں۔ دوبارہ درج کریں۔');
        return;
      }
      if (!dataService.setFinancialPin(pin)) {
        setError(isEn ? 'Could not save PIN. Please try again.' : 'پن محفوظ نہیں ہو سکا۔');
        return;
      }
      unlock();
      setPin('');
      setConfirmPin('');
      setError('');
      return;
    }
    if (dataService.verifyFinancialPin(pin)) {
      unlock();
      setPin('');
      setError('');
    } else {
      setError(isEn ? 'Invalid financial PIN code! Please enter correct code.' : 'غلط مالیاتی پن کوڈ! براہ کرم درست کوڈ درج کریں۔');
    }
  };

  return (
    <div className="flex items-center justify-center py-16">
      <form onSubmit={handleSubmit} className="w-full max-w-sm bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl shadow-xl p-6 space-y-4 text-center">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center">
          <Lock className="w-7 h-7 text-emerald-600 dark:text-emerald-400" />
        </div>
        <div>
          <h3 className="font-black text-stone-900 dark:text-stone-100">{title}</h3>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
            {state === 'setup'
              ? isEn
                ? 'Set a Financial PIN to protect finance figures.'
                : 'مالیاتی اعداد کی حفاظت کے لیے پن مقرر کریں۔'
              : isEn
              ? 'Enter the Financial PIN to view finance figures.'
              : 'مالیاتی اعداد دیکھنے کے لیے پن درج کریں۔'}
          </p>
        </div>
        <input
          type="password"
          inputMode="numeric"
          autoFocus
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/[^\d]/g, ''))}
          placeholder={isEn ? 'Financial PIN' : 'مالیاتی پن'}
          className="w-full text-center tracking-[0.3em] font-black bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 focus:ring-2 focus:ring-emerald-500"
        />
        {state === 'setup' && (
          <input
            type="password"
            inputMode="numeric"
            value={confirmPin}
            onChange={(e) => setConfirmPin(e.target.value.replace(/[^\d]/g, ''))}
            placeholder={isEn ? 'Confirm PIN' : 'پن کی تصدیق'}
            className="w-full text-center tracking-[0.3em] font-black bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 focus:ring-2 focus:ring-emerald-500"
          />
        )}
        {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
        <button type="submit" className="w-full inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm px-4 py-2.5 rounded-xl cursor-pointer">
          <ShieldCheck className="w-4 h-4" />
          {state === 'setup' ? (isEn ? 'Set PIN & Unlock' : 'پن مقرر کریں اور کھولیں') : isEn ? 'Unlock Figures' : 'اعداد کھولیں'}
        </button>
      </form>
    </div>
  );
};
