import React, { useState, useMemo } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { dataService } from '../../services/dataService';
import { FamilyGroup, Student } from '../../types';
import {
  Users,
  Search,
  Printer,
  Sparkles,
  Phone,
  CreditCard,
  Building2,
  CheckCircle2,
  AlertCircle,
  QrCode,
  ShieldCheck,
  ChevronRight,
  UserCheck,
  Layers,
  FileSpreadsheet,
} from 'lucide-react';
import { formatCurrency } from '../../utils/currency';

export const FamilyAccountsView: React.FC = () => {
  const { language } = useLanguage();
  const isEn = language === 'en';

  const settings = dataService.getSettings();
  const [families, setFamilies] = useState<FamilyGroup[]>(() => dataService.getFamilyGroups());
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'multichild' | 'single'>('all');
  const [selectedFamily, setSelectedFamily] = useState<FamilyGroup | null>(null);
  const [printingFamily, setPrintingFamily] = useState<FamilyGroup | null>(null);

  // Refresh family figures whenever the view regains focus (fees may
  // have been collected in another tab/screen meanwhile).
  React.useEffect(() => {
    const refresh = () => setFamilies(dataService.getFamilyGroups());
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);

  // Per-family money aggregates from the fee engine (single contract):
  // concession is gross − tuitionNet (transport is NOT a concession),
  // and the challan must respect paid/credit/fine already settled.
  const familyMoney = (family: FamilyGroup) => {
    let tuitionNet = 0;
    let transport = 0;
    let paid = 0;
    let credit = 0;
    let fine = 0;
    let remaining = 0;
    for (const st of family.students) {
      const eff = dataService.getStudentEffectiveFeeDetails(st);
      tuitionNet += eff.discountedTuition;
      transport += eff.transportFee;
      paid += eff.paidAmount;
      credit += eff.creditApplied;
      fine += eff.lateFine;
      remaining += eff.remainingWithFine;
    }
    return {
      tuitionNet,
      transport,
      paid,
      credit,
      fine,
      remaining,
      concession: Math.max(0, family.totalMonthlyFee - tuitionNet),
      net: tuitionNet + transport,
    };
  };

  const filteredFamilies = useMemo(() => {
    return families.filter((f) => {
      if (filterType === 'multichild' && f.students.length < 2) return false;
      if (filterType === 'single' && f.students.length > 1) return false;

      const q = searchQuery.toLowerCase().trim();
      if (!q) return true;

      const matchId = f.familyId.toLowerCase().includes(q);
      const matchGuardian = f.guardianName.toLowerCase().includes(q);
      const matchPhone = f.guardianPhone.toLowerCase().includes(q);
      const matchStudent = f.students.some((s) => s.fullName.toLowerCase().includes(q) || s.admissionNo.toLowerCase().includes(q));

      return matchId || matchGuardian || matchPhone || matchStudent;
    });
  }, [families, searchQuery, filterType]);

  const stats = useMemo(() => {
    const totalFamilies = families.length;
    const multiChildFamilies = families.filter((f) => f.students.length > 1).length;
    const totalStudentsInFamilies = families.reduce((sum, f) => sum + f.students.length, 0);
    const totalGrossTuition = families.reduce((sum, f) => sum + f.totalMonthlyFee, 0);
    const totalNetTuition = families.reduce((sum, f) => sum + f.netPayableFee, 0);
    // Concession excludes transport (netPayableFee includes it).
    const totalTuitionNet = families.reduce((sum, f) => sum + familyMoney(f).tuitionNet, 0);
    const totalConcessions = Math.max(0, totalGrossTuition - totalTuitionNet);

    return {
      totalFamilies,
      multiChildFamilies,
      totalStudentsInFamilies,
      totalGrossTuition,
      totalNetTuition,
      totalConcessions,
    };
  }, [families]);

  const handlePrintFamilySlip = (family: FamilyGroup) => {
    setPrintingFamily(family);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="preserve-dark relative overflow-hidden rounded-3xl bg-gradient-to-br from-stone-900 via-emerald-950 to-stone-950 p-6 sm:p-8 text-white shadow-2xl border border-emerald-500/20">
        <div className="absolute top-0 right-0 -mr-16 -mt-16 w-80 h-80 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold uppercase tracking-wider mb-2">
              <Users className="w-3.5 h-3.5" />
              {isEn ? 'Family & Sibling Management System' : 'خاندانی کھاتہ جات و برادرانہ فیس کنسیشن'}
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-3">
              {isEn ? 'Family Accounts & Sibling Billing' : 'فیملی اکاؤنٹس و مشترکہ برادرانہ چالان'}
            </h1>
            <p className="text-stone-300 text-sm mt-1 max-w-2xl">
              {isEn
                ? 'Automatic guardian grouping, multi-sibling discount concessions, and unified family fee voucher generation for enrolled brothers and sisters.'
                : 'سرپرست فون نمبر اور ولدیت کی بنیاد پر خودکار خاندانی گروپنگ، بہن بھائیوں کی فیس میں رعایتی نظام اور مشترکہ فیملی فیس چالان پرنٹنگ۔'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => {
                const refreshed = dataService.getFamilyGroups();
                setFamilies(refreshed);
                const sibCount = refreshed.filter((f) => f.students.length > 1).length;
                const stuCount = refreshed.reduce((s, f) => s + f.students.length, 0);
                setSyncMsg(
                  isEn
                    ? `Synced: ${refreshed.length} families · ${sibCount} sibling groups · ${stuCount} students`
                    : `ہم آہنگ ہو گیا: ${refreshed.length} خاندان · ${sibCount} بہن بھائی گروپس · ${stuCount} طلبہ`
                );
                setTimeout(() => setSyncMsg(null), 5000);
              }}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-2 shadow-lg transition-all cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {isEn ? 'Sync Family Groups' : 'فیملی ڈیٹا ریفریش'}
            </button>
            {syncMsg && (
              <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3 py-2">{syncMsg}</span>
            )}
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 mt-6 pt-6 border-t border-emerald-500/20">
          <div className="bg-white/5 backdrop-blur-md rounded-2xl p-3 border border-white/10">
            <div className="text-xs text-stone-400">{isEn ? 'Total Families' : 'کل خاندان'}</div>
            <div className="text-xl font-black text-white mt-1">{stats.totalFamilies}</div>
          </div>
          <div className="bg-white/5 backdrop-blur-md rounded-2xl p-3 border border-white/10">
            <div className="text-xs text-emerald-400">{isEn ? 'Multi-Child (Siblings)' : 'بہن بھائی فیملیز'}</div>
            <div className="text-xl font-black text-emerald-400 mt-1">{stats.multiChildFamilies}</div>
          </div>
          <div className="bg-white/5 backdrop-blur-md rounded-2xl p-3 border border-white/10">
            <div className="text-xs text-teal-400">{isEn ? 'Enrolled Children' : 'کل زیرِ تعلیم بچے'}</div>
            <div className="text-xl font-black text-teal-400 mt-1">{stats.totalStudentsInFamilies}</div>
          </div>
          <div className="bg-white/5 backdrop-blur-md rounded-2xl p-3 border border-white/10">
            <div className="text-xs text-stone-400">{isEn ? 'Gross Tuition Fee' : 'کل بنیادی فیس'}</div>
            <div className="text-lg font-black text-stone-200 mt-1">{formatCurrency(stats.totalGrossTuition, settings)}</div>
          </div>
          <div className="bg-white/5 backdrop-blur-md rounded-2xl p-3 border border-white/10">
            <div className="text-xs text-amber-400">{isEn ? 'Sibling Concessions' : 'برادرانہ رعایت'}</div>
            <div className="text-lg font-black text-amber-400 mt-1">{formatCurrency(stats.totalConcessions, settings)}</div>
          </div>
          <div className="bg-white/5 backdrop-blur-md rounded-2xl p-3 border border-emerald-500/30 bg-emerald-950/40">
            <div className="text-xs text-emerald-300">{isEn ? 'Net Payable Tuition' : 'خالص وصولی'}</div>
            <div className="text-lg font-black text-emerald-400 mt-1">{formatCurrency(stats.totalNetTuition, settings)}</div>
          </div>
        </div>
      </div>

      {/* Control Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-white dark:bg-stone-900 p-4 rounded-2xl border border-stone-200 dark:border-stone-800 shadow-sm">
        <div className="relative w-full sm:w-96">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={isEn ? 'Search by Family ID, Father/Guardian Name, Phone or Student...' : 'فیملی آئی ڈی، سرپرست کا نام، فون یا طالب علم سے تلاش کریں...'}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto overflow-x-auto">
          <button
            onClick={() => setFilterType('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              filterType === 'all'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:bg-stone-200'
            }`}
          >
            {isEn ? 'All Families' : 'تمام خاندان'} ({families.length})
          </button>
          <button
            onClick={() => setFilterType('multichild')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              filterType === 'multichild'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:bg-stone-200'
            }`}
          >
            {isEn ? 'Siblings (2+ Children)' : 'بہن بھائی (2 یا زائد)'} ({families.filter((f) => f.students.length > 1).length})
          </button>
          <button
            onClick={() => setFilterType('single')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              filterType === 'single'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:bg-stone-200'
            }`}
          >
            {isEn ? 'Single Child' : 'واحد بچہ'} ({families.filter((f) => f.students.length === 1).length})
          </button>
        </div>
      </div>

      {/* Family Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredFamilies.length === 0 && (
          <div className="md:col-span-2 lg:col-span-3 p-10 rounded-3xl bg-white dark:bg-stone-900 border border-dashed border-stone-300 dark:border-stone-700 text-center text-sm font-bold text-stone-500 dark:text-stone-400">
            No family groups found matching this filter (کوئی فیملی اکاؤنٹ نہیں ملا).
          </div>
        )}
        {filteredFamilies.map((family) => {
          const hasMultiple = family.students.length > 1;
          return (
            <div
              key={family.familyId}
              className={`rounded-2xl border transition-all duration-300 hover:shadow-xl flex flex-col bg-white dark:bg-stone-900 ${
                hasMultiple
                  ? 'border-emerald-500/30 ring-1 ring-emerald-500/20'
                  : 'border-stone-200 dark:border-stone-800'
              }`}
            >
              {/* Card Header */}
              <div className="p-4 border-b border-stone-100 dark:border-stone-800/80 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs ${
                      hasMultiple
                        ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                        : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    {family.familyId.replace('FAM-', '#')}
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 leading-tight">
                      {family.guardianName}
                    </h3>
                    <div className="flex items-center gap-2 text-[11px] text-stone-500 mt-0.5">
                      <Phone className="w-3 h-3" />
                      <span>{family.guardianPhone}</span>
                    </div>
                  </div>
                </div>

                {hasMultiple ? (
                  <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60 flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    {family.students.length} {isEn ? 'Siblings' : 'بہن بھائی'}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-stone-100 dark:bg-stone-800 text-stone-500">
                    {isEn ? '1 Child' : '1 بچہ'}
                  </span>
                )}
              </div>

              {/* Children Enrolled List */}
              <div className="p-4 space-y-2.5 flex-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  {isEn ? 'Enrolled Students' : 'زیرِ تعلیم طلباء'}:
                </div>
                <div className="space-y-2">
                  {family.students.map((child, index) => {
                    const isDiscounted = index > 0 || child.feeConcessionPct > 0;
                    return (
                      <div
                        key={child.id}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-stone-50 dark:bg-stone-800/50 border border-stone-100 dark:border-stone-800 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-stone-200 dark:bg-stone-700 text-stone-600 dark:text-stone-300 font-bold text-[10px] flex items-center justify-center">
                            {index + 1}
                          </span>
                          <div>
                            <div className="font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                              {child.fullName}
                              {isDiscounted && (
                                <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 font-black">
                                  {child.feeConcessionPct > 0 ? `${child.feeConcessionPct}%` : '25% Sibling'}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-stone-500 dark:text-stone-400">
                              {child.admissionNo} • {dataService.getClasses().find((c) => c.id === child.classId)?.name || child.className || 'Class'}
                            </div>
                          </div>
                        </div>
                        <div className="text-right">
                          {(() => {
                            const eff = dataService.getStudentEffectiveFeeDetails(child);
                            return (
                              <>
                                <div className="font-bold text-stone-900 dark:text-stone-100">
                                  {formatCurrency(eff.netBeforeCredit, settings)}
                                </div>
                                {eff.transportFee > 0 && (
                                  <div className="text-[10px] text-stone-500">
                                    Tuition {formatCurrency(eff.discountedTuition, settings)} + Transport {formatCurrency(eff.transportFee, settings)}
                                  </div>
                                )}
                                {eff.concessionPct > 0 && (
                                  <div className="text-[10px] text-stone-400 line-through">
                                    {formatCurrency(child.monthlyFee, settings)}
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Financial Footer */}
              <div className="p-4 bg-stone-50/80 dark:bg-stone-800/30 border-t border-stone-100 dark:border-stone-800 rounded-b-2xl">
                <div className="flex items-center justify-between text-xs mb-3">
                  <span className="text-stone-500">{isEn ? 'Total Net Monthly Fee' : 'کل خالص ماہانہ فیس'}:</span>
                  <span className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(family.netPayableFee, settings)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setSelectedFamily(family)}
                    className="flex-1 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                    {isEn ? 'View Ledger' : 'تفصیلات دیکھیں'}
                  </button>

                  <button
                    onClick={() => handlePrintFamilySlip(family)}
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md transition-all cursor-pointer"
                    title={isEn ? 'Print Unified Family Challan' : 'مشترکہ فیملی چالان پرنٹ کریں'}
                  >
                    <Printer className="w-3.5 h-3.5" />
                    {isEn ? 'Challan' : 'چالان'}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Family Detail Drawer / Modal */}
      {selectedFamily && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-start sm:items-center justify-center overflow-y-auto p-4">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-2xl w-full p-6 shadow-2xl border border-stone-200 dark:border-stone-800 max-h-[92dvh] overflow-y-auto my-auto">
            <div className="flex items-center justify-between pb-4 border-b border-stone-100 dark:border-stone-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white font-black flex items-center justify-center">
                  {selectedFamily.familyId.replace('FAM-', '#')}
                </div>
                <div>
                  <h2 className="text-lg font-black text-stone-900 dark:text-stone-100">
                    {selectedFamily.guardianName}
                  </h2>
                  <p className="text-xs text-stone-500">{selectedFamily.guardianPhone} • {selectedFamily.familyId}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedFamily(null)}
                className="w-8 h-8 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-500 flex items-center justify-center font-bold text-sm hover:bg-stone-200 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="py-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700">
                  <span className="text-[11px] text-stone-500">{isEn ? 'Total Gross Tuition' : 'مجموعی ٹیوشن فیس'}</span>
                  <div className="text-base font-bold text-stone-900 dark:text-stone-100 mt-0.5">
                    {formatCurrency(selectedFamily.totalMonthlyFee, settings)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60">
                  <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                    {isEn ? 'Net Unified Monthly Fee' : 'رعایت کے بعد خالص فیس'}
                  </span>
                  <div className="text-base font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {formatCurrency(selectedFamily.netPayableFee, settings)}
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-stone-400 mb-2">
                  {isEn ? 'All Children Profiles in School' : 'اسکول میں زیرِ تعلیم بچوں کا ریکارڈ'}
                </h4>
                <div className="space-y-2">
                  {selectedFamily.students.map((st) => {
                    const eff = dataService.getStudentEffectiveFeeDetails(st);
                    const childFees = dataService
                      .getFees()
                      .filter((f) => f.studentId === st.id || (f.admissionNo && f.admissionNo.toLowerCase() === st.admissionNo.toLowerCase()))
                      .sort((a, b) => String(b.paymentDate || '').localeCompare(String(a.paymentDate || '')) || b.id - a.id)
                      .slice(0, 5);
                    return (
                      <div
                        key={st.id}
                        className="p-3 rounded-xl border border-stone-200 dark:border-stone-800 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="text-sm font-bold text-stone-900 dark:text-stone-100">
                              {st.fullName} ({st.admissionNo})
                            </div>
                            <div className="text-xs text-stone-500">
                              {st.className} • Roll #{st.rollNumber || '—'}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
                              Net: {formatCurrency(eff.netDue, settings)}/mo
                            </div>
                            <div className="text-[11px] font-semibold">
                              <span className="text-emerald-600 dark:text-emerald-400">Paid: {formatCurrency(eff.paidAmount, settings)}</span>
                              {' · '}
                              <span className={eff.remainingBalance > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600'}>
                                Due: {formatCurrency(eff.remainingBalance, settings)}
                              </span>
                            </div>
                            {eff.advanceCreditAvailable > 0 && (
                              <div className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                                Wallet Credit: {formatCurrency(eff.advanceCreditAvailable, settings)}
                              </div>
                            )}
                          </div>
                        </div>
                        {childFees.length > 0 && (
                          <div className="pt-2 border-t border-stone-100 dark:border-stone-800 space-y-1">
                            {childFees.map((f) => (
                              <div key={f.id} className="flex items-center justify-between text-[11px] text-stone-600 dark:text-stone-400">
                                <span>{f.receiptNo} · {f.paymentDate} ({f.paymentMethod})</span>
                                <span className="font-mono font-bold text-emerald-600">+{formatCurrency(f.amountPaid, settings)}</span>
                              </div>
                            ))}
                          </div>
                        )}
                        {/* Round-16: FIFO advance-credit history — a consumed
                            credit always shows where it landed. */}
                        {dataService.getStudentCreditAllocations(st).length > 0 && (
                          <div className="pt-2 border-t border-stone-100 dark:border-stone-800 space-y-1">
                            {dataService.getStudentCreditAllocations(st).map((a) => (
                              <div key={`${a.periodYear}-${a.periodMonth}`} className="flex items-center justify-between text-[11px] text-indigo-600 dark:text-indigo-400">
                                <span>
                                  {isEn ? 'Advance Credit applied' : 'ایڈوانس کریڈٹ لگا'} —{' '}
                                  {new Date(a.periodYear, a.periodMonth - 1, 1).toLocaleDateString(isEn ? 'en-US' : 'ur-PK', { month: 'short', year: 'numeric' })}
                                </span>
                                <span className="font-mono font-bold">−{formatCurrency(a.amount, settings)}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-stone-100 dark:border-stone-800 flex flex-wrap justify-end gap-2">
              <button
                onClick={() => setSelectedFamily(null)}
                className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-xs font-bold text-stone-600 cursor-pointer"
              >
                {isEn ? 'Close' : 'بند کریں'}
              </button>
              <button
                onClick={() => {
                  handlePrintFamilySlip(selectedFamily);
                  setSelectedFamily(null);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-md cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                {isEn ? 'Print Unified Family Challan' : 'فیملی چالان پرنٹ کریں'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Unified Family Fee Challan Preview Modal (P1-6) */}
      {printingFamily && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-start justify-center p-4 overflow-y-auto">
          <div className="bg-white text-black rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92dvh] overflow-y-auto print:max-h-none print:overflow-visible my-auto">
            <div className="preserve-dark print:hidden flex items-center justify-between px-6 py-3 bg-stone-900 text-white">
              <span className="text-xs font-black tracking-wide">Unified Family Fee Challan Preview — {printingFamily.familyId}</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Challan
                </button>
                <button
                  onClick={() => setPrintingFamily(null)}
                  className="px-3 py-1.5 rounded-lg bg-stone-700 hover:bg-stone-600 text-white text-xs font-bold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          <div className="max-w-3xl mx-auto p-6">
            {/* Header */}
            <div className="flex items-center justify-between border-b-2 border-stone-900 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-xl border border-stone-400 flex items-center justify-center font-bold text-lg">
                  OIS
                </div>
                <div>
                  <h1 className="text-xl font-black uppercase tracking-tight">
                    {settings.schoolNameEn || 'School Portal'}
                  </h1>
                  <p className="text-xs text-stone-600">
                    {[settings.address, settings.phonePrimary ? `Ph: ${settings.phonePrimary}` : ''].filter(Boolean).join(' • ')}
                  </p>
                  <div className="text-[11px] font-bold text-emerald-800 mt-1">
                    OFFICIAL UNIFIED SIBLING / FAMILY FEE CHALLAN
                  </div>
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs font-black px-2 py-1 bg-stone-100 border border-stone-400 rounded">
                  FAMILY ID: {printingFamily.familyId}
                </div>
                <div className="text-[10px] text-stone-500 mt-1">
                  Issue Date: {new Date().toLocaleDateString()}
                </div>
              </div>
            </div>

            {/* Guardian Info */}
            <div className="grid grid-cols-2 gap-4 py-4 border-b border-stone-300 text-xs">
              <div>
                <span className="font-bold text-stone-600">Father / Guardian Name:</span>{' '}
                <span className="font-black text-stone-900">{printingFamily.guardianName}</span>
              </div>
              <div>
                <span className="font-bold text-stone-600">Contact Number:</span>{' '}
                <span className="font-black text-stone-900">{printingFamily.guardianPhone}</span>
              </div>
            </div>

            {/* Table of Enrolled Siblings */}
            <div className="py-4 overflow-x-auto print:overflow-visible">
              <table className="w-full min-w-[480px] print:min-w-0 text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b-2 border-stone-900 bg-stone-50">
                    <th className="py-2 px-2">#</th>
                    <th className="py-2 px-2">Student Name</th>
                    <th className="py-2 px-2">Adm No</th>
                    <th className="py-2 px-2">Class</th>
                    <th className="py-2 px-2 text-right">Standard Fee</th>
                    <th className="py-2 px-2 text-right">Concession</th>
                    <th className="py-2 px-2 text-right">Net Fee</th>
                  </tr>
                </thead>
                <tbody>
                  {printingFamily.students.map((child, idx) => {
                    const eff = dataService.getStudentEffectiveFeeDetails(child);
                    const discount = eff.concessionPct;
                    const net = eff.netBeforeCredit;
                    return (
                      <tr key={child.id} className="border-b border-stone-200">
                        <td className="py-2 px-2 font-bold">{idx + 1}</td>
                        <td className="py-2 px-2 font-bold">{child.fullName}</td>
                        <td className="py-2 px-2">{child.admissionNo}</td>
                        <td className="py-2 px-2">{child.className}</td>
                        <td className="py-2 px-2 text-right">{formatCurrency(child.monthlyFee, settings)}</td>
                        <td className="py-2 px-2 text-right font-semibold text-emerald-800">
                          {discount > 0 ? `${discount}% (Sibling)` : '—'}
                        </td>
                        <td className="py-2 px-2 text-right font-black">
                          {formatCurrency(net, settings)}
                          {eff.transportFee > 0 && (
                            <div className="text-[10px] font-semibold text-stone-500">
                              incl. Transport {formatCurrency(eff.transportFee, settings)}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Summary Box */}
            {(() => {
              const fm = familyMoney(printingFamily);
              return (
            <div className="flex flex-wrap justify-end pt-2">
              <div className="w-64 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-stone-600">Total Gross Tuition:</span>
                  <span className="font-bold">{formatCurrency(printingFamily.totalMonthlyFee, settings)}</span>
                </div>
                <div className="flex justify-between text-emerald-800">
                  <span>Sibling Concession:</span>
                  <span className="font-bold">-{formatCurrency(fm.concession, settings)}</span>
                </div>
                {fm.transport > 0 && (
                  <div className="flex justify-between">
                    <span className="text-stone-600">Transport Fee:</span>
                    <span className="font-bold">+{formatCurrency(fm.transport, settings)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-stone-600">Net Payable:</span>
                  <span className="font-bold">{formatCurrency(fm.net, settings)}</span>
                </div>
                {fm.credit > 0 && (
                  <div className="flex justify-between text-indigo-800">
                    <span>Advance Credit:</span>
                    <span className="font-bold">-{formatCurrency(fm.credit, settings)}</span>
                  </div>
                )}
                {fm.fine > 0 && (
                  <div className="flex justify-between text-rose-800">
                    <span>Late Fine:</span>
                    <span className="font-bold">+{formatCurrency(fm.fine, settings)}</span>
                  </div>
                )}
                {fm.paid > 0 && (
                  <div className="flex justify-between">
                    <span className="text-stone-600">Already Paid:</span>
                    <span className="font-bold">-{formatCurrency(fm.paid, settings)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-black border-t-2 border-stone-900 pt-1">
                  <span>Remaining Payable:</span>
                  <span>{formatCurrency(fm.remaining, settings)}</span>
                </div>
              </div>
            </div>
              );
            })()}

            {/* Signatures & Stamp */}
            <div className="grid grid-cols-3 gap-8 pt-12 text-center text-xs">
              <div>
                <div className="border-t border-stone-400 pt-1 font-bold">Accounts Officer</div>
              </div>
              <div>
                <div className="border-t border-stone-400 pt-1 font-bold">Principal / Director</div>
              </div>
              <div>
                <div className="border-t border-stone-400 pt-1 font-bold">Accounts Officer / Bank Stamp</div>
              </div>
            </div>
          </div>
          </div>
        </div>
      )}
    </div>
  );
};
