import { getLocalTodayIso } from '../../utils/formatters';
import React, { useState, useEffect } from 'react';
import { InlineAdd } from '../common/InlineAdd';
import { BookOpenCheck, Star, Calendar, User, Check, History } from 'lucide-react';
import { EmptyState } from '../common/EmptyState';
import { Student, StudentProgress, User as UserType } from '../../types';
import { validateHifzEntry, sortHifzHistory, computeHifzStats, starCount, clampRating } from '../../services/hifzEngine';

interface HifzProgressViewProps {
  students: Student[];
  progressRecords: StudentProgress[];
  onAddProgress: (record: Omit<StudentProgress, 'id'>) => void;
  currentUser?: UserType;
}

export const HifzProgressView: React.FC<HifzProgressViewProps> = ({
  students,
  progressRecords,
  onAddProgress,
  currentUser,
}) => {
  const [selectedStudentId, setSelectedStudentId] = useState<number>(students[0]?.id || 1);

  useEffect(() => {
    if (students.length > 0 && !students.some((s) => s.id === selectedStudentId)) {
      setSelectedStudentId(students[0].id);
    }
  }, [students, selectedStudentId]);

  const [reportDate, setReportDate] = useState<string>(
    getLocalTodayIso()
  );
  const [rating, setRating] = useState<number>(5);
  const [behaviour, setBehaviour] = useState<StudentProgress['behaviour']>('Excellent');
  const [sabaq, setSabaq] = useState<string>('');
  const [sabqi, setSabqi] = useState<string>('');
  const [manzil, setManzil] = useState<string>('');
  const [progressText, setProgressText] = useState<string>('');
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);
  const [hifzError, setHifzError] = useState<string>('');

  const selectedStudent = students.find((s) => s.id === selectedStudentId);
  // Sweep B: history newest-first; summary figures from the engine.
  const studentHistory = sortHifzHistory(progressRecords.filter((p) => p.studentId === selectedStudentId));
  const hifzStats = computeHifzStats(studentHistory, getLocalTodayIso());

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setHifzError('');
    // Sweep B: trimmed sabaq required; date required, valid, not future.
    const validation = validateHifzEntry({ sabaq, reportDate }, getLocalTodayIso());
    if (!validation.ok) {
      setHifzError(validation.errors[0]);
      return;
    }

    try {
      onAddProgress({
        studentId: selectedStudentId,
        // Sweep B: recorder identity comes from the signed-in user
        // only — no invented teacherId 1 fallback.
        teacherId: currentUser?.teacherId,
        teacherName: currentUser?.fullNameUrdu || currentUser?.fullName,
        reportDate,
        rating: clampRating(rating),
        behaviour,
        sabaq: sabaq.trim(),
        sabqi: sabqi.trim(),
        manzil: manzil.trim(),
        progressText: progressText || 'سبق سنا دیا گیا۔',
      });
    } catch (err) {
      setHifzError(err instanceof Error ? err.message : 'سبق محفوظ نہیں ہو سکا۔');
      return;
    }

    setSavedSuccess(true);
    setSabaq('');
    setSabqi('');
    setManzil('');
    setProgressText('');
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  return (
    <div className="space-y-6 pb-20 lg:pb-8">
      {/* Header */}
      <div>
        <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
          <BookOpenCheck className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
          روزانہ سبق، سبقی و منزل ڈائری (Daily Hifz & Nazra Tracker)
        </h2>
        <p className="text-xs text-stone-500 dark:text-stone-400">
          قرآن مجید کے حفظ و ناظرہ کا روزمرہ تعلیمی ریکارڈ اور تکرار کی نگرانی
        </p>
      </div>

      {savedSuccess && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <Check className="h-4 w-4 text-emerald-600" />
          آج کا سبق کامیابی سے ڈائری میں محفوظ ہو گیا ہے۔
        </div>
      )}

      {hifzError && (
        <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs font-bold">
          {hifzError}
        </div>
      )}

      {/* Sweep B summary strip for the selected student */}
      {students.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-center text-xs">
          <div className="p-3 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800">
            <span className="text-stone-400 block text-[10px] font-bold">کل اندراج (Entries)</span>
            <span className="font-black text-stone-900 dark:text-stone-100 font-mono">{hifzStats.count}</span>
          </div>
          <div className="p-3 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800">
            <span className="text-stone-400 block text-[10px] font-bold">اوسط ریٹنگ (Avg)</span>
            <span className="font-black text-amber-600 font-mono">{hifzStats.avgRating} / 5</span>
          </div>
          <div className="p-3 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800">
            <span className="text-stone-400 block text-[10px] font-bold">سبقی کوریج</span>
            <span className="font-black text-sky-600 font-mono">{hifzStats.sabqiCoveragePct}%</span>
          </div>
          <div className="p-3 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800">
            <span className="text-stone-400 block text-[10px] font-bold">منزل کوریج</span>
            <span className="font-black text-amber-600 font-mono">{hifzStats.manzilCoveragePct}%</span>
          </div>
          <div className="p-3 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800">
            <span className="text-stone-400 block text-[10px] font-bold">اس ماہ (This Month)</span>
            <span className="font-black text-emerald-600 font-mono">{hifzStats.entriesThisMonth}</span>
          </div>
          <div className="p-3 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800">
            <span className="text-stone-400 block text-[10px] font-bold">آخری اندراج</span>
            <span className="font-black text-stone-900 dark:text-stone-100 font-mono">{hifzStats.lastEntryDate || '—'}</span>
          </div>
        </div>
      )}

      {/* Main Grid: Entry Form (Left) & Student Progress History (Right) */}
      {students.length === 0 ? (
        <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800">
          <EmptyState
            icon={BookOpenCheck}
            title="ابھی کوئی طالب علم داخل نہیں ہے۔ (No students admitted yet)"
            description="روزانہ سبق اور ڈائری درج کرنے کے لیے پہلے Students Hub میں طلباء کا داخلہ کریں۔"
          />
        </div>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Entry Form */}
        <div className="lg:col-span-7 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 p-6 shadow-xs">
          <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 mb-4 pb-2 border-b border-stone-100 dark:border-stone-800">
            آج کا نیا سبق درج کریں
          </h3>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Student & Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                    طالب علم / طالبہ منتخب کریں *
                  </label>
                  <InlineAdd kind="student" label="+ Naya Student" onCreated={(s) => setSelectedStudentId(s.id)} />
                </div>
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(Number(e.target.value))}
                  className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullNameUrdu || s.fullName} ({s.admissionNo})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  تاریخ سبق
                </label>
                <input
                  type="date"
                  required
                  max={getLocalTodayIso()}
                  value={reportDate}
                  onChange={(e) => setReportDate(e.target.value)}
                  className="w-full text-xs font-semibold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                />
              </div>
            </div>

            {/* Sabaq (New Lesson) */}
            <div>
              <label className="block text-xs font-bold text-emerald-800 dark:text-emerald-300 mb-1">
                📖 آج کا سبق (Sabaq - New Lesson) *
              </label>
              <input
                type="text"
                required
                value={sabaq}
                onChange={(e) => setSabaq(e.target.value)}
                placeholder="مثلاً: سورۃ البقرۃ آیات 142 تا 152 (نصف پاؤ)"
                className="w-full text-xs bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-300 dark:border-emerald-800 rounded-xl px-3 py-2.5 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-emerald-500 font-semibold"
              />
            </div>

            {/* Sabqi & Manzil */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-sky-800 dark:text-sky-300 mb-1">
                  🔄 سبقی (Sabqi - Recent Revision)
                </label>
                <input
                  type="text"
                  value={sabqi}
                  onChange={(e) => setSabqi(e.target.value)}
                  placeholder="مثلاً: پارہ 2، رکوع 1 تا 3"
                  className="w-full text-xs bg-sky-50/40 dark:bg-sky-950/20 border border-sky-300 dark:border-sky-800 rounded-xl px-3 py-2.5 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-amber-800 dark:text-amber-300 mb-1">
                  ⭐ منزل (Manzil - Major Revision)
                </label>
                <input
                  type="text"
                  value={manzil}
                  onChange={(e) => setManzil(e.target.value)}
                  placeholder="مثلاً: پارہ 1 مکمل تکرار"
                  className="w-full text-xs bg-amber-50/40 dark:bg-amber-950/20 border border-amber-300 dark:border-amber-800 rounded-xl px-3 py-2.5 text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            {/* Rating & Behaviour */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  کارکردگی ریٹنگ (Rating): {rating} / 5
                </label>
                <div className="flex gap-2 items-center">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      type="button"
                      key={star}
                      onClick={() => setRating(star)}
                      className="p-1 text-2xl transition-transform hover:scale-125 cursor-pointer"
                    >
                      {star <= rating ? '⭐' : '☆'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  اخلاق و رویہ (Behaviour)
                </label>
                <select
                  value={behaviour}
                  onChange={(e) => setBehaviour(e.target.value as StudentProgress['behaviour'])}
                  className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                >
                  <option value="Excellent">بہترین (Excellent)</option>
                  <option value="Good">اچھا (Good)</option>
                  <option value="Average">مناسب (Average)</option>
                  <option value="Needs Work">مزید محنت درکار (Needs Work)</option>
                </select>
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                استاد کے تفصیلی نوٹس / ہدایات
              </label>
              <textarea
                rows={2}
                value={progressText}
                onChange={(e) => setProgressText(e.target.value)}
                placeholder="تجوید، مخارج یا یادداشت کے متعلق ہدایات لکھیں..."
                className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer"
            >
              سبق محفوظ کریں (Save Progress Record)
            </button>
          </form>
        </div>

        {/* History Timeline */}
        <div className="lg:col-span-5 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 p-6 shadow-xs flex flex-col">
          <div className="flex items-center gap-2 mb-4 pb-2 border-b border-stone-100 dark:border-stone-800">
            <History className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            <div>
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                پچھلا تعلیمی ریکارڈ (History)
              </h3>
              <p className="text-[11px] text-stone-500">
                {selectedStudent?.fullNameUrdu || selectedStudent?.fullName}
              </p>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto space-y-3 max-h-[500px] pe-1">
            {studentHistory.length === 0 ? (
              <p className="text-xs text-stone-400 text-center py-8">
                اس طالب علم کا ابھی تک کوئی سابقہ ریکارڈ درج نہیں ہے۔
              </p>
            ) : (
              studentHistory.map((h) => (
                <div
                  key={h.id}
                  className="p-3.5 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-stone-600 dark:text-stone-300">
                      {h.reportDate}
                      {h.teacherName ? <span className="text-stone-400 font-semibold"> • {h.teacherName}</span> : null}
                    </span>
                    <span className="text-xs">{'⭐'.repeat(starCount(h.rating))}</span>
                  </div>

                  <div className="text-xs space-y-1">
                    <p>
                      <span className="font-bold text-emerald-700 dark:text-emerald-400">سبق: </span>
                      <span className="text-stone-900 dark:text-stone-100 font-semibold">{h.sabaq}</span>
                    </p>
                    {h.sabqi && (
                      <p>
                        <span className="font-bold text-sky-700 dark:text-sky-400">سبقی: </span>
                        <span className="text-stone-700 dark:text-stone-300">{h.sabqi}</span>
                      </p>
                    )}
                    {h.manzil && (
                      <p>
                        <span className="font-bold text-amber-700 dark:text-amber-400">منزل: </span>
                        <span className="text-stone-700 dark:text-stone-300">{h.manzil}</span>
                      </p>
                    )}
                  </div>

                  {h.progressText && (
                    <p className="text-[11px] text-stone-500 italic bg-white dark:bg-stone-900/60 p-2 rounded border border-stone-200/40 dark:border-stone-800">
                      "{h.progressText}"
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
      )}
    </div>
  );
};
