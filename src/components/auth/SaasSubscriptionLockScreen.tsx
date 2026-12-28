import React, { useState, useEffect } from 'react';
import {
  Lock,
  ShieldAlert,
  RefreshCw,
  MessageSquare,
  Phone,
  CheckCircle2,
  KeyRound,
  ExternalLink,
  Database,
  Globe,
  Copy,
  Check,
  Mail,
  GraduationCap,
} from 'lucide-react';
import { SchoolSubscriptionHealth, saasSubscriptionService } from '../../services/saasSubscriptionService';
import { useLanguage } from '../../context/LanguageContext';
import { RecoveryKeyGateOverlay } from './RecoveryKeyGate';
import { classifyKey, isSameDomain, shopFoundConfirmText, switchToTenantDomain, type ResolvedShop } from '../../utils/keyResolve';
import { getTenantDomain } from '../../utils/apiConfig';

interface SaasSubscriptionLockScreenProps {
  health: SchoolSubscriptionHealth;
  instituteName: string;
  onRefresh: () => void;
}

export const SaasSubscriptionLockScreen: React.FC<SaasSubscriptionLockScreenProps> = ({
  health,
  instituteName,
  onRefresh,
}) => {
  const { language } = useLanguage();
  const isEn = language === 'en';
  function tr(enText: string, urText: string, psText?: string, arText?: string): string;
  function tr(enText: React.ReactNode, urText: React.ReactNode, psText?: React.ReactNode, arText?: React.ReactNode): React.ReactNode;
  function tr(enText: React.ReactNode, urText: React.ReactNode, psText?: React.ReactNode, arText?: React.ReactNode) {
    return language === 'ur' ? urText : language === 'ps' ? (psText || urText) : language === 'ar' ? (arText || urText) : enText;
  }
  const fontCls = isEn ? '' : 'font-urdu';
  const [activationKey, setActivationKey] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ success?: boolean; message?: string } | null>(null);
  const [isActivating, setIsActivating] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [pendingRecoveryKey, setPendingRecoveryKey] = useState('');
  const [pendingResolve, setPendingResolve] = useState<ResolvedShop | null>(null);

  useEffect(() => {
    if (pendingRecoveryKey) return; // key gate open: never auto-unlock past it
    const sync = () => {
      saasSubscriptionService.syncSaasDomainStatus().then((r) => {
        if (r?.updated) onRefresh();
      });
    };
    const timer = setInterval(sync, 15000);
    return () => clearInterval(timer);
  }, [onRefresh, pendingRecoveryKey]);

  const whatsappUrl = `https://wa.me/923037700067?text=${encodeURIComponent(
    `Assalam-o-Alaikum MBA Software Hub, I want to activate/renew our Cloud School & University ERP Portal:\n\n` +
    `🌐 Portal Domain: ${health.domain}\n` +
    `🏫 Institute: ${instituteName || health.clientName}\n\n` +
    `Please activate or send our Cloud SaaS Key.`
  )}`;

  const handleCopyDomain = () => {
    navigator.clipboard.writeText(health.domain);
    setCopiedDomain(true);
    setTimeout(() => setCopiedDomain(false), 2000);
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activationKey.trim()) return;
    setIsActivating(true);
    setStatusMsg(null);
    // License key: pehle shop resolve karke confirm dikhao. Sahi key
    // ghalat domain par dalne se "key ghalat hai" nahi aana chahiye —
    // key apni shop khud bata deti hai, domain likhna lazmi nahi.
    if (classifyKey(activationKey) === 'license' && !pendingResolve) {
      const shop = await saasSubscriptionService.resolveLicenseKey(activationKey);
      if (shop.found && shop.domain) {
        setPendingResolve(shop);
        setIsActivating(false);
        return;
      }
      if (!shop.unreachable) {
        setStatusMsg({ success: false, message: shop.message });
        setIsActivating(false);
        return;
      }
      // Resolve nahi ho saka: seedha activate try karo, server auto-detect karega.
    }
    const resolvedDomain = pendingResolve?.domain;
    setPendingResolve(null);
    const res = await saasSubscriptionService.activateKey(
      activationKey,
      pendingResolve?.shopName || instituteName || health.clientName,
      resolvedDomain
    );
    setStatusMsg({ success: res.success, message: res.message });
    setIsActivating(false);
    if (res.success && res.domain && !isSameDomain(res.domain, getTenantDomain())) {
      // Key doosri shop ki thi aur wahi activate hui — user ko sahi
      // shop par le jao.
      setTimeout(() => {
        switchToTenantDomain(res.domain as string, {
          tenantStorageKey: 'mba_school_tenant',
          flash: `License activate ho gaya — Shop mil gayi: ${res.shopName || res.domain} (${res.domain}). Yahan login karein.`,
        });
      }, 900);
    } else if (res.success) {
      setTimeout(() => onRefresh(), 800);
    }
  };

  const handleStartTrial = async () => {
    setIsActivating(true);
    setStatusMsg(null);
    const res = await saasSubscriptionService.startTrial(instituteName || health.clientName);
    setStatusMsg({ success: res.success, message: res.message });
    setIsActivating(false);
    if (res.success && res.recoveryKey) {
      // One-time key: gated screen BEFORE entering the portal.
      setPendingRecoveryKey(res.recoveryKey);
    } else if (res.success) {
      setTimeout(() => onRefresh(), 800);
    }
  };

  if (pendingRecoveryKey) {
    return (
      <RecoveryKeyGateOverlay
        recoveryKey={pendingRecoveryKey}
        heading="Aap ki Recovery Key"
        proceedLabel="Portal Mein Jayein"
        onProceed={async () => {
          setPendingRecoveryKey('');
          saasSubscriptionService.clearRecoveryGate();
          await saasSubscriptionService.syncSaasDomainStatus();
          onRefresh();
        }}
      />
    );
  }

  return (
    <div className="preserve-dark fixed inset-0 z-50 bg-slate-950 flex items-center justify-center p-4 overflow-y-auto text-white select-none">
      <div className="w-full max-w-xl max-h-[92dvh] overflow-y-auto bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5 my-auto">
        <div className="flex items-center gap-3.5 border-b border-slate-800 pb-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
            <Lock className="w-6 h-6" />
          </div>
          <div>
            <div className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-400 text-[10px] font-black uppercase border border-rose-500/30 ${fontCls}`}>
              <span>
                {health.isRevoked
                  ? tr('Portal Revoked', 'پورٹل منسوخ', 'پورټل لغوه شوی', 'تم إلغاء البوابة')
                  : tr('Subscription Required', 'سبسکرپشن درکار ہے', 'ګډون ته اړتیا ده', 'الاشتراك مطلوب')}
              </span>
            </div>
            <h2 className="text-xl font-black text-white mt-1 flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-emerald-400" />
              <span>{instituteName || health.clientName}</span>
            </h2>
            <p className={`text-xs text-slate-400 font-mono ${fontCls}`}>
              {health.domain} • {tr('Cloud School & University SaaS', 'کلاؤڈ اسکول و یونیورسٹی ساس', 'کلاوډ ښوونځی او پوهنتون ساس', 'سحابة المدارس والجامعات')}
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-emerald-950/40 border border-emerald-500/30 flex items-center gap-3 text-xs text-emerald-300">
          <Database className="w-5 h-5 text-emerald-400 shrink-0" />
          <div className={fontCls}>
            {tr(
              <>
                <span className="font-black">Data 100% Preserved: </span>
                <span>All student records, fee ledgers, attendance, and exam results remain safely preserved in the cloud.</span>
              </>,
              <>
                <span className="font-black">ڈیٹا 100% محفوظ ہے: </span>
                <span>آپ کے تمام طلباء، فیس ریکارڈز، حاضری اور امتحانی نتائج کلاؤڈ پر محفوظ ہیں۔</span>
              </>,
              <>
                <span className="font-black">ډیټا ۱۰۰٪ خوندي ده: </span>
                <span>ستاسو ټول د زده‌کوونکو، فیسونو، حاضرۍ او پایلو ریکارډونه په کلاوډ کې خوندي دي.</span>
              </>,
              <>
                <span className="font-black">البيانات محفوظة 100%: </span>
                <span>جميع سجلات الطلاب والرسوم والحضور والنتائج محفوظة بأمان في السحابة.</span>
              </>
            )}
          </div>
        </div>

        {health.isRevoked && (
          <div className="p-4 rounded-2xl bg-rose-950/80 border border-rose-500/60 flex items-start gap-3 text-xs text-rose-200">
            <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div className={fontCls}>
              <div className="font-black text-rose-300 text-sm">
                {tr('License Revoked by Vendor', 'لائسنس منسوخ کر دیا گیا', 'لایسنس لغوه شوی دی', 'تم إلغاء الترخيص')}
              </div>
              <p className="mt-1">{tr(health.messageEnglish, health.messageUrdu)}</p>
            </div>
          </div>
        )}

        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <span className={`text-slate-400 block text-[10px] ${fontCls}`}>
              {tr('Portal Domain:', 'پورٹل ڈومین:', 'د پورټل ډومین:', 'نطاق البوابة:')}
            </span>
            <span className="font-mono font-bold text-cyan-300 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5" />
              {health.domain}
            </span>
          </div>
          <button
            type="button"
            onClick={handleCopyDomain}
            className={`px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center gap-1.5 cursor-pointer ${fontCls}`}
          >
            {copiedDomain ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedDomain ? tr('Copied', 'کاپی ہو گیا') : tr('Copy Domain', 'لنک کاپی کریں')}</span>
          </button>
        </div>

        {!health.isRevoked && !health.isTrial && (
          <div className="p-3.5 rounded-2xl bg-gradient-to-r from-emerald-950/80 to-teal-950/60 border border-emerald-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className={fontCls}>
              <div className="text-xs font-black text-emerald-300">
                🌐 {tr('1-Month (30-Day) Free Web Trial — 1 Trial / IP', '1 ماہ (30 دن) کا مفت ویب ٹرائل — 1 فی آئی پی')}
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5">
                {tr(
                  'Try the complete School & University Cloud Portal free for 30 days.',
                  'اسکول اور یونیورسٹی کلاؤڈ پورٹل 1 ماہ (30 دن) کے لیے مفت آزمائیں۔'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={handleStartTrial}
              disabled={isActivating}
              className={`px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shrink-0 cursor-pointer ${fontCls}`}
            >
              🚀 {tr('Start 1-Month Trial', 'مفت ٹرائل شروع کریں')}
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <div className={`p-3 rounded-2xl bg-slate-950/80 border border-cyan-500/30 text-center ${fontCls}`}>
            <div className="text-[10px] font-black uppercase text-cyan-300">{tr('Monthly Cloud SaaS', 'ماہانہ کلاؤڈ پلان')}</div>
            <div className="text-lg font-black text-white mt-0.5">$5 <span className="text-xs font-normal text-slate-400">/ {tr('month', 'ماہ')}</span></div>
            <div className="text-[10px] text-slate-400">{tr('Full Portal · Updates & AI Ready', 'مکمل پورٹل · اپڈیٹس و اے آئی')}</div>
          </div>
          <div className={`p-3 rounded-2xl bg-slate-950/80 border border-amber-500/40 text-center ${fontCls}`}>
            <div className="text-[10px] font-black uppercase text-amber-300">{tr('One-Time Lifetime', 'لائف ٹائم لائسنس')}</div>
            <div className="text-lg font-black text-white mt-0.5">$120 <span className="text-xs font-normal text-slate-400">{tr('one-time', 'ایک بار')}</span></div>
            <div className="text-[10px] text-slate-400">{tr('Permanent License · Zero Monthly Fee', 'مستقل لائسنس · کوئی ماہانہ فیس نہیں')}</div>
          </div>
        </div>

        <form onSubmit={handleActivate} className="space-y-3 pt-2 border-t border-slate-800">
          <label className={`block text-xs font-bold text-slate-300 flex items-center gap-1.5 ${fontCls}`}>
            <KeyRound className="w-4 h-4 text-cyan-400" />
            <span>{tr('Enter Cloud SaaS Key:', 'کلاؤڈ لائسنس کی درج کریں:')}</span>
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={activationKey}
              onChange={(e) => { setActivationKey(e.target.value); setPendingResolve(null); }}
              placeholder="MBA-SAAS-SCH-..."
              className="flex-1 bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-xs font-mono text-white uppercase focus:outline-none"
            />
            <button
              type="submit"
              disabled={isActivating}
              className={`px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-black text-xs cursor-pointer ${fontCls}`}
            >
              {tr('Activate', 'فعال کریں')}
            </button>
          </div>
          <p className="text-[11px] text-slate-400">
            Domain likhne ki zaroorat nahi — license key se aap ki shop khud mil jayegi.
          </p>
          {pendingResolve && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 space-y-2">
              <p className="text-xs font-bold text-emerald-300">
                {shopFoundConfirmText(pendingResolve, getTenantDomain())}
              </p>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={isActivating}
                  className="flex-1 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer disabled:opacity-50"
                >
                  Haan, Aage Barhein — Activate Karein
                </button>
                <button
                  type="button"
                  onClick={() => setPendingResolve(null)}
                  className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs cursor-pointer"
                >
                  Nahi, Key Dobara Check Karoon Ga
                </button>
              </div>
            </div>
          )}
          {statusMsg && (
            <div
              className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 ${
                statusMsg.success
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
              }`}
            >
              {statusMsg.success ? <CheckCircle2 className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
              <span>{statusMsg.message}</span>
            </div>
          )}
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800 text-xs">
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
          >
            <MessageSquare className="w-4 h-4" />
            <span className={fontCls}>{tr('Activate / Renew via WhatsApp', 'واٹس ایپ کے ذریعے فعال کریں')}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            onClick={() => saasSubscriptionService.syncSaasDomainStatus().then(() => onRefresh())}
            className={`px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center gap-1.5 cursor-pointer ${fontCls}`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{tr('Check Status', 'اسٹیٹس چیک کریں')}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-400">
          <span className="flex items-center gap-1"><Phone className="w-3 h-3 text-emerald-400" /> +1 470 685 7449</span>
          <span className="flex items-center gap-1"><Mail className="w-3 h-3 text-cyan-400" /> info@mbasofthub.com</span>
        </div>
      </div>
    </div>
  );
};
