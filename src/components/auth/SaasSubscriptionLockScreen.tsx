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
  const [activationKey, setActivationKey] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ success?: boolean; message?: string } | null>(null);
  const [isActivating, setIsActivating] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);

  useEffect(() => {
    const sync = () => {
      saasSubscriptionService.syncSaasDomainStatus().then((r) => {
        if (r?.updated) onRefresh();
      });
    };
    const timer = setInterval(sync, 15000);
    return () => clearInterval(timer);
  }, [onRefresh]);

  const whatsappUrl = `https://wa.me/923037700067?text=${encodeURIComponent(
    `Assalam-o-Alaikum MBA Software Hub, I want to activate/renew our Cloud School & Madrasa ERP Portal:\n\n` +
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
    const res = await saasSubscriptionService.activateKey(activationKey, instituteName || health.clientName);
    setStatusMsg({ success: res.success, message: res.message });
    setIsActivating(false);
    if (res.success) {
      setTimeout(() => onRefresh(), 800);
    }
  };

  const handleStartTrial = async () => {
    setIsActivating(true);
    setStatusMsg(null);
    const res = await saasSubscriptionService.startTrial(instituteName || health.clientName);
    setStatusMsg({ success: res.success, message: res.message });
    setIsActivating(false);
    if (res.success) {
      setTimeout(() => onRefresh(), 800);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950 flex items-center justify-center p-4 overflow-y-auto text-white select-none">
      <div className="w-full max-w-xl bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5 my-auto">
        <div className="flex items-center gap-3.5 border-b border-slate-800 pb-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
            <Lock className="w-6 h-6" />
          </div>
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-400 text-[10px] font-black uppercase border border-rose-500/30">
              <span>{health.isRevoked ? 'Portal Revoked' : 'Subscription Required'}</span>
              <span>•</span>
              <span>پورٹل معطل</span>
            </div>
            <h2 className="text-xl font-black text-white mt-1 flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-emerald-400" />
              <span>{instituteName || health.clientName}</span>
            </h2>
            <p className="text-xs text-slate-400 font-mono">{health.domain} • Cloud School &amp; Madrasa SaaS</p>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-emerald-950/40 border border-emerald-500/30 flex items-center gap-3 text-xs text-emerald-300">
          <Database className="w-5 h-5 text-emerald-400 shrink-0" />
          <div>
            <span className="font-black">ڈیٹا 100% محفوظ ہے (Data Preserved): </span>
            <span>آپ کے تمام طلباء، فیس ریکارڈز، حاضری اور امتحانی نتائج کلاؤڈ پر محفوظ ہیں۔</span>
          </div>
        </div>

        {health.isRevoked && (
          <div className="p-4 rounded-2xl bg-rose-950/80 border border-rose-500/60 flex items-start gap-3 text-xs text-rose-200">
            <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-black text-rose-300 text-sm">لائسنس منسوخ (Revoked by MBA Software Hub)</div>
              <p className="mt-1">{health.messageUrdu}</p>
            </div>
          </div>
        )}

        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <span className="text-slate-400 block text-[10px]">Portal Domain (اسکول ویب لنک):</span>
            <span className="font-mono font-bold text-cyan-300 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5" />
              {health.domain}
            </span>
          </div>
          <button
            type="button"
            onClick={handleCopyDomain}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center gap-1.5 cursor-pointer"
          >
            {copiedDomain ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedDomain ? 'Copied' : 'Copy Domain'}</span>
          </button>
        </div>

        {!health.isRevoked && !health.isTrial && (
          <div className="p-3.5 rounded-2xl bg-gradient-to-r from-emerald-950/80 to-teal-950/60 border border-emerald-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-black text-emerald-300">🌐 7-Day Free Web Trial (مفت ٹرائل)</div>
              <p className="text-[11px] text-slate-300 mt-0.5">
                اسکول اور مدرسہ کلاؤڈ پورٹل 7 دن کے لیے مفت آزمائیں۔
              </p>
            </div>
            <button
              type="button"
              onClick={handleStartTrial}
              disabled={isActivating}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shrink-0 cursor-pointer"
            >
              🚀 Start 7-Day Trial
            </button>
          </div>
        )}

        <form onSubmit={handleActivate} className="space-y-3 pt-2 border-t border-slate-800">
          <label className="block text-xs font-bold text-slate-300 flex items-center gap-1.5">
            <KeyRound className="w-4 h-4 text-cyan-400" />
            <span>Enter Cloud SaaS Key (لائسنس کی درج کریں):</span>
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={activationKey}
              onChange={(e) => setActivationKey(e.target.value)}
              placeholder="MBA-SAAS-SCH-..."
              className="flex-1 bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-xs font-mono text-white uppercase focus:outline-none"
            />
            <button
              type="submit"
              disabled={isActivating}
              className="px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-black text-xs cursor-pointer"
            >
              Activate
            </button>
          </div>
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
            <span>Activate / Renew via WhatsApp</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            onClick={() => saasSubscriptionService.syncSaasDomainStatus().then(() => onRefresh())}
            className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Check Status</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-400">
          <span className="flex items-center gap-1"><Phone className="w-3 h-3 text-emerald-400" /> +92 303 7700067</span>
          <span className="flex items-center gap-1"><Mail className="w-3 h-3 text-cyan-400" /> mbasofthub@gmail.com</span>
        </div>
      </div>
    </div>
  );
};
