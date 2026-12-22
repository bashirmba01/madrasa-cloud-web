import React, { useState, useEffect } from 'react';
import { FileText, Plus, Award, X, Printer, Edit3, Trophy } from 'lucide-react';
import { Student, ClassItem, Exam, Result, Role, SubjectDefinition } from '../../types';
import { dataService } from '../../services/dataService';
import { useLanguage } from '../../context/LanguageContext';
import { getLocalTodayIso } from '../../utils/formatters';
import { Badge, gradeTone } from '../common/Badge';
import { InlineAdd } from '../common/InlineAdd';
import { recomputeResult, rankResults, validateExamInput, gradeLabel, isPassing } from '../../services/examEngine';

const DEFAULT_SUBJECTS: SubjectDefinition[] = [
  { name: 'English', maxMarks: 100 },
  { name: 'Urdu', maxMarks: 100 },
  { name: 'Mathematics', maxMarks: 100 },
  { name: 'Science / Islamiyat', maxMarks: 100 },
];

interface ExamsViewProps {
  students: Student[];
  classes: ClassItem[];
  onPrintResult?: (resultData: any) => void;
  role?: Role;
}

export const ExamsView: React.FC<ExamsViewProps> = ({ students, classes, onPrintResult, role = 'admin' }) => {
  const { t, language } = useLanguage();
  const [exams, setExams] = useState<Exam[]>(() => dataService.getExams());
  const [results, setResults] = useState<Result[]>(() => dataService.getResults());

  const visibleExams = role === 'teacher'
    ? exams.filter((e) => !e.classId || classes.some((c) => c.id === e.classId))
    : exams;

  const [selectedExamId, setSelectedExamId] = useState<number>(() => {
    const list = dataService.getExams();
    const filtered = role === 'teacher'
      ? list.filter((e) => !e.classId || classes.some((c) => c.id === e.classId))
      : list;
    return filtered.length > 0 ? filtered[0].id : 1;
  });

  useEffect(() => {
    if (visibleExams.length > 0 && !visibleExams.some((e) => e.id === selectedExamId)) {
      setSelectedExamId(visibleExams[0].id);
    }
  }, [visibleExams, selectedExamId]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isMarksModalOpen, setIsMarksModalOpen] = useState(false);
  const [viewModeTab, setViewModeTab] = useState<'results' | 'merit'>('results');
  const [examToast, setExamToast] = useState<{ ok: boolean; text: string } | null>(null);

  // New Exam Form
  const [examName, setExamName] = useState('');
  const [examNameUrdu, setExamNameUrdu] = useState('');
  const [examClassId, setExamClassId] = useState<number>(classes[0]?.id || 1);
  const [examType, setExamType] = useState<Exam['examType']>('Monthly');
  const [examMode, setExamMode] = useState<'subject_based' | 'oral_written'>('subject_based');
  const [subjectsList, setSubjectsList] = useState<SubjectDefinition[]>(DEFAULT_SUBJECTS);
  const [oralMax, setOralMax] = useState<number>(70);
  const [writtenMax, setWrittenMax] = useState<number>(30);

  // Enter Marks Form (strict string inputs so invalid letters never silently coerce to 0)
  const [targetStudentId, setTargetStudentId] = useState<number>(students[0]?.id || 1);
  const [oralInput, setOralInput] = useState<string>('');
  const [writtenInput, setWrittenInput] = useState<string>('');
  const [subjectInputs, setSubjectInputs] = useState<Record<string, string>>({});
  const [remarks, setRemarks] = useState<string>('');
  const [marksErr, setMarksErr] = useState<string>('');

  const selectedExam = visibleExams.find((e) => e.id === selectedExamId) || visibleExams[0];
  const examResults = results.filter((r) => r.examId === selectedExam?.id);
  const rankedResults = React.useMemo(() => {
    // Sweep B: totals/percentage/grade recomputed from components
    // clamped to the exam maxes; position is always the computed
    // competition rank (1, 2, 2, 4) — stored values are never trusted.
    const recomputed = examResults.map((r) => {
      const rec = recomputeResult(r, selectedExam);
      return {
        ...r,
        oralMarks: rec.oralMarks,
        writtenMarks: rec.writtenMarks,
        subjectMarks: rec.subjectMarks,
        totalMarks: rec.totalMarks,
        computedTotalMax: rec.totalMax,
        computedPct: rec.percentage,
        computedGrade: rec.grade,
      };
    });
    return rankResults(recomputed);
  }, [examResults, selectedExam]);

  // Students belonging to the exam's class OR who already appeared/have results in this exam (keeps promoted students editable)
  const classStudents = selectedExam
    ? students.filter((s) => s.classId === selectedExam.classId || examResults.some((r) => r.studentId === s.id))
    : students;

  useEffect(() => {
    if (classStudents.length > 0 && !classStudents.some((s) => s.id === targetStudentId)) {
      setTargetStudentId(classStudents[0].id);
    }
  }, [classStudents, targetStudentId]);

  // Reset / load saved marks whenever selected student or exam changes or modal opens
  useEffect(() => {
    if (!isMarksModalOpen || !selectedExam) return;
    setMarksErr('');
    const existing = results.find((r) => r.examId === selectedExam.id && r.studentId === targetStudentId);
    if (selectedExam.examMode === 'subject_based' && selectedExam.subjects?.length) {
      const nextMap: Record<string, string> = {};
      selectedExam.subjects.forEach((sub) => {
        const foundSub = existing?.subjectMarks?.find((m) => m.subject === sub.name);
        nextMap[sub.name] = foundSub !== undefined ? String(foundSub.obtained) : '';
      });
      setSubjectInputs(nextMap);
      setRemarks(existing?.remarks || '');
    } else {
      setOralInput(existing ? String(existing.oralMarks) : '');
      setWrittenInput(existing ? String(existing.writtenMarks) : '');
      setRemarks(existing?.remarks || '');
    }
  }, [isMarksModalOpen, targetStudentId, selectedExamId]);

  const showToast = (ok: boolean, text: string) => {
    setExamToast({ ok, text });
    setTimeout(() => setExamToast(null), 4000);
  };

  const handleCreateExam = (e: React.FormEvent) => {
    e.preventDefault();
    const title = examName.trim() || examNameUrdu.trim();
    if (!title) {
      showToast(false, language === 'en' ? 'Please enter an exam name.' : 'براہ کرم امتحان کا نام درج کریں۔');
      return;
    }

    // Sweep B: finite max > 0 per component, total > 0, unique
    // trimmed case-insensitive subject names.
    const validation = validateExamInput({
      examMode,
      subjects: subjectsList,
      oralMax: Number(oralMax),
      writtenMax: Number(writtenMax),
    });
    if (!validation.ok) {
      showToast(false, validation.errors[0]);
      return;
    }
    const cleanSubs = validation.subjects;
    const totalMax = validation.totalMax;

    const targetClass = classes.find((c) => c.id === examClassId);
    let added;
    try {
      added = dataService.addExam({
      name: examName.trim() || examNameUrdu.trim(),
      nameUrdu: examNameUrdu.trim() || examName.trim(),
      classId: examClassId,
      className: targetClass?.name,
      examType,
      examMode,
      subjects: cleanSubs.length > 0 ? cleanSubs : undefined,
      oralMax: examMode === 'subject_based' ? 0 : oralMax,
      writtenMax: examMode === 'subject_based' ? totalMax : writtenMax,
      totalMax,
        examDate: getLocalTodayIso(),
        status: 'Ongoing',
      });
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : 'Could not create exam.');
      return;
    }

    setExams(dataService.getExams());
    setSelectedExamId(added.id);
    setIsModalOpen(false);
    setExamName('');
    setExamNameUrdu('');
    showToast(true, language === 'en' ? `Created exam: ${added.name}` : `امتحان ${added.nameUrdu || added.name} بن گیا۔`);
  };

  const handleSaveMarks = (e: React.FormEvent) => {
    e.preventDefault();
    setMarksErr('');
    if (!selectedExam) return;

    const student = students.find((s) => s.id === targetStudentId);
    if (!student) {
      setMarksErr(language === 'en' ? 'Please select a valid student.' : 'براہ کرم طالب علم منتخب کریں۔');
      return;
    }

    const numRegex = /^\d+(\.\d+)?$/;
    let total = 0;
    let oralVal = 0;
    let writtenVal = 0;
    let savedSubjects: { subject: string; obtained: number; maxMarks: number }[] | undefined;

    if (selectedExam.examMode === 'subject_based' && selectedExam.subjects?.length) {
      savedSubjects = [];
      for (const sub of selectedExam.subjects) {
        const raw = (subjectInputs[sub.name] ?? '').trim();
        if (!raw || !numRegex.test(raw)) {
          setMarksErr(language === 'en' ? `Enter numeric marks for ${sub.name} (0–${sub.maxMarks}).` : `${sub.name} کے درست عددی نمبرات درج کریں۔`);
          return;
        }
        const val = Number(raw);
        if (val < 0 || val > sub.maxMarks) {
          setMarksErr(language === 'en' ? `${sub.name} marks must be between 0 and ${sub.maxMarks}.` : `${sub.name} کے نمبرات 0 اور ${sub.maxMarks} کے درمیان ہونے چاہئیں۔`);
          return;
        }
        savedSubjects.push({ subject: sub.name, obtained: val, maxMarks: sub.maxMarks });
        total += val;
      }
      writtenVal = total;
    } else {
      const oRaw = oralInput.trim();
      const wRaw = writtenInput.trim();
      const oMax = selectedExam.oralMax ?? 0;
      const wMax = selectedExam.writtenMax ?? 0;
      if (!oRaw || !numRegex.test(oRaw) || !wRaw || !numRegex.test(wRaw)) {
        setMarksErr(language === 'en' ? 'Marks must be valid positive numbers (no letters or blanks).' : 'براہ کرم زبانی اور تحریری نمبرات میں صرف درست ہندسے درج کریں۔');
        return;
      }
      oralVal = Number(oRaw);
      writtenVal = Number(wRaw);
      if (oralVal < 0 || oralVal > oMax) {
        setMarksErr(language === 'en' ? `Oral marks must be 0–${oMax}.` : `زبانی نمبرات 0 سے ${oMax} کے درمیان ہوں۔`);
        return;
      }
      if (writtenVal < 0 || writtenVal > wMax) {
        setMarksErr(language === 'en' ? `Written marks must be 0–${wMax}.` : `تحریری نمبرات 0 سے ${wMax} کے درمیان ہوں۔`);
        return;
      }
      total = oralVal + writtenVal;
    }

    // Sweep B: one grade scale (85/75/65/50) via the exam engine;
    // saveResult recomputes total/percentage/grade from components.
    const rec = recomputeResult(
      { oralMarks: oralVal, writtenMarks: writtenVal, totalMarks: total, subjectMarks: savedSubjects },
      selectedExam
    );
    const pct = rec.percentage;
    const grade = rec.grade;

    const finalRemark = remarks.trim() || (isPassing(pct) ? (language === 'en' ? 'Passed' : 'کامیاب') : (language === 'en' ? 'Failed — Needs Improvement' : 'ناکام — محنت کی ضرورت ہے'));

    dataService.saveResult({
      examId: selectedExam.id,
      studentId: student.id,
      studentName: language === 'en' ? student.fullName : (student.fullNameUrdu || student.fullName),
      admissionNo: student.admissionNo,
      oralMarks: rec.oralMarks,
      writtenMarks: rec.writtenMarks,
      totalMarks: rec.totalMarks,
      subjectMarks: rec.subjectMarks,
      grade,
      remarks: finalRemark,
    });

    setResults(dataService.getResults());
    setIsMarksModalOpen(false);
    showToast(true, language === 'en' ? `Saved marks for ${student.fullName}` : `${student.fullName} کے نمبرات محفوظ ہو گئے۔`);
  };

  return (
    <div className="space-y-6 pb-20 lg:pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <FileText className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
            {t('ExamsTitle')}
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {t('ExamsSubtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setIsMarksModalOpen(true)}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs transition-all shadow-sm active:scale-95 cursor-pointer"
          >
            <Edit3 className="h-4 w-4" />
            {t('EnterMarksBtn')}
          </button>

          <button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-all shadow-sm active:scale-95 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            {t('NewExamBtn')}
          </button>
        </div>
      </div>

      {/* Exam Selector Strip */}
      {examToast && (
        <div className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between ${examToast.ok ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 text-emerald-800 dark:text-emerald-300' : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 text-rose-800 dark:text-rose-300'}`}>
          <span>{examToast.text}</span>
          <button onClick={() => setExamToast(null)} className="cursor-pointer"><X className="h-4 w-4" /></button>
        </div>
      )}

      <div className="tab-scroll gap-2 pb-2">
        {visibleExams.length === 0 ? (
          <div className="w-full p-4 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-xs text-stone-500 text-center">
            {language === 'en' ? 'No exams scheduled yet. Click "+ New Exam" to create a subject-based or oral/written exam.' : 'ابھی کوئی امتحان درج نہیں ہوا۔ نیا امتحان بنانے کے لیے بٹن دبائیں۔'}
          </div>
        ) : (
          visibleExams.map((exam) => (
            <button
              key={exam.id}
              onClick={() => setSelectedExamId(exam.id)}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer ${
                selectedExamId === exam.id
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-800 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
            >
              {language === 'en' ? exam.name : (exam.nameUrdu || exam.name)} ({exam.className})
            </button>
          ))
        )}
      </div>

      {/* Selected Exam Details & View Mode Switch */}
      {selectedExam && (
        <div className="p-5 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
              {selectedExam.examType} {selectedExam.examMode === 'subject_based' ? '• Subject-Based' : '• Oral / Written'}
            </span>
            <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100 mt-1">
              {language === 'en' ? selectedExam.name : (selectedExam.nameUrdu || selectedExam.name)} — {selectedExam.className}
            </h3>
            <p className="text-xs text-stone-500">{t('Date')}: {selectedExam.examDate}</p>
          </div>

          <div className="tab-scroll gap-2 items-center text-center text-xs">
            <button
              type="button"
              onClick={() => setViewModeTab('results')}
              className={`px-3 py-2 rounded-xl font-bold cursor-pointer ${viewModeTab === 'results' ? 'bg-emerald-600 text-white' : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300'}`}
            >
              {language === 'en' ? 'Marks Sheet' : 'نمبرات شیٹ'} ({rankedResults.length})
            </button>
            <button
              type="button"
              onClick={() => setViewModeTab('merit')}
              className={`px-3 py-2 rounded-xl font-bold flex items-center gap-1 cursor-pointer ${viewModeTab === 'merit' ? 'bg-amber-500 text-stone-950' : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300'}`}
            >
              <Trophy className="h-3.5 w-3.5" />
              {language === 'en' ? 'Merit List & Positions' : 'میرٹ لسٹ و پوزیشنز'}
            </button>
            <div className="p-2.5 rounded-xl bg-stone-100 dark:bg-stone-800">
              <span className="text-stone-500 text-[10px] block">{t('TotalMarksHeader')}</span>
              <span className="font-bold text-sm text-stone-900 dark:text-stone-100">{selectedExam.totalMax}</span>
            </div>
          </div>
        </div>
      )}

      {/* Results / Merit Table */}
      <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-start text-xs border-collapse">
            <thead>
              <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/50 text-stone-600 dark:text-stone-400 font-bold">
                <th className="py-3 px-3 text-center">{language === 'en' ? 'Pos' : 'پوزیشن'}</th>
                <th className="py-3 px-4 text-start">{t('StudentName')}</th>
                <th className="py-3 px-3 text-start">{t('AdmissionNo')}</th>
                <th className="py-3 px-3 text-start">{selectedExam?.examMode === 'subject_based' ? (language === 'en' ? 'Subjects Breakdown' : 'مضامین کی تفصیل') : `${t('OralExam')} / ${t('WrittenExam')}`}</th>
                <th className="py-3 px-3 text-start">{t('CumulativeTotal')}</th>
                <th className="py-3 px-3 text-start">%</th>
                <th className="py-3 px-3 text-start">{t('GradeResult')}</th>
                <th className="py-3 px-4 text-start">{t('RemarksResult')}</th>
                <th className="py-3 px-3 text-center">{t('Print')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {rankedResults.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-stone-400">
                    {language === 'en' ? 'No exam marks recorded yet. Click "Enter Marks" above to add student marks.' : 'اس امتحان کے لیے ابھی نتائج درج نہیں کیے گئے۔ اوپر "نمبرات درج کریں" پر کلک کر کے اندراج کریں۔'}
                  </td>
                </tr>
              ) : (
                (viewModeTab === 'merit'
                  ? rankedResults
                  : examResults
                      .map((r) => rankedResults.find((x) => x.studentId === r.studentId))
                      .filter((r): r is NonNullable<typeof r> => Boolean(r))
                ).map((res) => (
                  <tr
                    key={res.id}
                    className="hover:bg-stone-50/80 dark:hover:bg-stone-800/40 transition-colors"
                  >
                    <td className="py-3 px-3 text-center font-mono font-black text-amber-700 dark:text-amber-400">
                      #{res.computedPosition}
                    </td>
                    <td className="py-3 px-4 font-bold text-stone-900 dark:text-stone-100 text-sm">
                      {res.studentName}
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {res.admissionNo}
                    </td>
                    <td className="py-3 px-3 font-semibold text-stone-700 dark:text-stone-300">
                      {res.subjectMarks && res.subjectMarks.length > 0
                        ? res.subjectMarks.map((sm) => `${sm.subject}: ${sm.obtained}/${sm.maxMarks}`).join(' • ')
                        : `${res.oralMarks} / ${res.writtenMarks}`}
                    </td>
                    <td className="py-3 px-3 font-extrabold text-sm text-stone-900 dark:text-stone-100">
                      {res.totalMarks} / {res.computedTotalMax}
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-stone-700 dark:text-stone-300">
                      {res.computedPct}%
                    </td>
                    <td className="py-3 px-3">
                      {/* D16: grade F renders red, not green */}
                      <Badge tone={gradeTone(res.computedGrade)}>{gradeLabel(res.computedGrade, language)}</Badge>
                    </td>
                    <td className="py-3 px-4 text-stone-700 dark:text-stone-200 font-semibold text-[11px]">
                      {res.remarks || '—'}
                    </td>
                    <td className="py-3 px-3 text-center">
                      {onPrintResult && (
                        <button
                          onClick={() => {
                            const stu = students.find((s) => s.id === res.studentId);
                            const cls = classes.find((c) => c.id === (selectedExam?.classId || stu?.classId));
                            onPrintResult({
                              ...res,
                              fatherName: stu?.fatherNameUrdu || stu?.fatherName || '—',
                              className: selectedExam?.className || cls?.name || '—',
                              totalMarks: res.totalMarks,
                              totalMax: res.computedTotalMax,
                              percentage: res.computedPct,
                              grade: res.computedGrade,
                              position: res.computedPosition,
                              examName: selectedExam?.name,
                              examNameUrdu: selectedExam?.nameUrdu,
                              examDate: selectedExam?.examDate,
                              examMode: selectedExam?.examMode,
                              subjects: selectedExam?.subjects,
                              oralMax: selectedExam?.oralMax,
                              writtenMax: selectedExam?.writtenMax,
                            });
                          }}
                          className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900 text-emerald-800 dark:text-emerald-300 transition-colors inline-flex items-center gap-1 text-[11px] font-bold cursor-pointer"
                          title={t('Print')}
                        >
                          <Printer className="h-3.5 w-3.5" />
                          {t('Print')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Exam Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden border border-stone-200 dark:border-stone-800">
            <div className="shrink-0 flex items-center justify-between p-6 border-b border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                {language === 'en' ? 'Create New Exam' : 'نیا امتحان بنائیں'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateExam} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto min-h-0 p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  {language === 'en' ? 'Exam Name (Urdu) *' : 'امتحان کا نام (اردو) *'}
                </label>
                <input
                  type="text"
                  required
                  value={examNameUrdu}
                  onChange={(e) => setExamNameUrdu(e.target.value)}
                  placeholder="مثلاً: سالانہ امتحان برائے حفظ القرآن"
                  className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                      کلاس منتخب کریں *
                    </label>
                    <InlineAdd kind="class" label="+ Nayi Class" onCreated={(c) => setExamClassId(c.id)} />
                  </div>
                  <select
                    value={examClassId}
                    onChange={(e) => setExamClassId(Number(e.target.value))}
                    className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} — {c.nameUrdu}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    قسم (Exam Type)
                  </label>
                  <select
                    value={examType}
                    onChange={(e) => setExamType(e.target.value as Exam['examType'])}
                    className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                  >
                    <option value="Monthly">ماہانہ ٹیسٹ (Monthly)</option>
                    <option value="MidTerm">ششماہی امتحان (Mid-Term)</option>
                    <option value="Final">سالانہ امتحان (Final)</option>
                    <option value="Surprise">اچانک ٹیسٹ (Surprise)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setExamMode('subject_based')}
                  className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${examMode === 'subject_based' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-stone-50 dark:bg-stone-800 border-stone-200 dark:border-stone-700'}`}
                >
                  {language === 'en' ? 'Subject-Based Exam' : 'مضامین کے مطابق امتحان'}
                </button>
                <button
                  type="button"
                  onClick={() => setExamMode('oral_written')}
                  className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${examMode === 'oral_written' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-stone-50 dark:bg-stone-800 border-stone-200 dark:border-stone-700'}`}
                >
                  {language === 'en' ? 'Oral + Written (70/30)' : 'زبانی + تحریری'}
                </button>
              </div>

              {examMode === 'subject_based' ? (
                <div className="space-y-2 p-3 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200 dark:border-stone-700">
                  <div className="flex justify-between items-center text-xs font-bold">
                    <span>{language === 'en' ? 'Subjects & Max Marks' : 'مضامین اور کل نمبرات'}</span>
                    <button
                      type="button"
                      onClick={() => setSubjectsList([...subjectsList, { name: `Subject ${subjectsList.length + 1}`, maxMarks: 100 }])}
                      className="text-emerald-600 hover:underline cursor-pointer"
                    >
                      + {language === 'en' ? 'Add Subject' : 'مضمون شامل کریں'}
                    </button>
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {subjectsList.map((sub, idx) => (
                      <div key={idx} className="flex gap-2 items-center">
                        <input
                          type="text"
                          value={sub.name}
                          onChange={(e) => setSubjectsList(subjectsList.map((s, i) => i === idx ? { ...s, name: e.target.value } : s))}
                          className="flex-1 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg px-2.5 py-1.5"
                          placeholder="Subject"
                        />
                        <input
                          type="number"
                          min={1}
                          value={sub.maxMarks}
                          onChange={(e) => setSubjectsList(subjectsList.map((s, i) => i === idx ? { ...s, maxMarks: Number(e.target.value) || 0 } : s))}
                          className="w-20 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg px-2 py-1.5 font-mono"
                        />
                        {subjectsList.length > 1 && (
                          <button type="button" onClick={() => setSubjectsList(subjectsList.filter((_, i) => i !== idx))} className="text-rose-500 cursor-pointer"><X className="h-4 w-4" /></button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                      زبانی نمبرات (Oral Max)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={oralMax}
                      onChange={(e) => setOralMax(Number(e.target.value))}
                      className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                      تحریری نمبرات (Written Max)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={writtenMax}
                      onChange={(e) => setWrittenMax(Number(e.target.value))}
                      className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              )}

              </div>
              <div className="shrink-0 flex flex-wrap justify-end gap-3 px-6 py-4 border-t border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 font-semibold text-xs hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  {language === 'en' ? 'Cancel' : 'منسوخ کریں'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm cursor-pointer"
                >
                  {language === 'en' ? 'Create Exam' : 'امتحان تشکیل دیں'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Enter Marks Modal */}
      {isMarksModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden border border-stone-200 dark:border-stone-800">
            <div className="shrink-0 flex items-center justify-between p-6 border-b border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
              <div>
                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                  {language === 'en' ? 'Enter Exam Marks' : 'امتحانی نمبرات درج کریں'}
                </h3>
                <p className="text-xs text-stone-500">
                  {selectedExam?.nameUrdu} — {selectedExam?.className}
                </p>
              </div>
              <button
                onClick={() => setIsMarksModalOpen(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMarks} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto min-h-0 p-6 space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                    {language === 'en' ? 'Select Student *' : 'طالبہ منتخب کریں *'}
                  </label>
                  <InlineAdd kind="student" label="+ Add Student" onCreated={(s) => setTargetStudentId(s.id)} />
                </div>
                <select
                  value={targetStudentId}
                  onChange={(e) => setTargetStudentId(Number(e.target.value))}
                  className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                >
                  {classStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullNameUrdu || s.fullName} ({s.admissionNo})
                    </option>
                  ))}
                </select>
              </div>

              {selectedExam?.examMode === 'subject_based' && selectedExam.subjects?.length ? (
                <div className="space-y-2 max-h-56 overflow-y-auto p-3 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200 dark:border-stone-700">
                  {selectedExam.subjects.map((sub) => (
                    <div key={sub.name} className="flex items-center justify-between gap-3">
                      <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                        {sub.name} <span className="text-stone-400">(Max: {sub.maxMarks})</span> *
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={subjectInputs[sub.name] ?? ''}
                        onChange={(e) => { const v = e.target.value; if (/^\d*\.?\d*$/.test(v)) setSubjectInputs({ ...subjectInputs, [sub.name]: v }); }}
                        placeholder={`0–${sub.maxMarks}`}
                        className="w-24 text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-800 dark:text-stone-200 font-mono"
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                      زبانی نمبرات (Max: {selectedExam?.oralMax ?? 0}) *
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={oralInput}
                      onChange={(e) => { const v = e.target.value; if (/^\d*\.?\d*$/.test(v)) setOralInput(v); }}
                      placeholder={`0–${selectedExam?.oralMax ?? 0}`}
                      className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                      تحریری نمبرات (Max: {selectedExam?.writtenMax ?? 0}) *
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={writtenInput}
                      onChange={(e) => { const v = e.target.value; if (/^\d*\.?\d*$/.test(v)) setWrittenInput(v); }}
                      placeholder={`0–${selectedExam?.writtenMax ?? 0}`}
                      className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500 font-mono"
                    />
                  </div>
                </div>
              )}

              {marksErr && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 text-rose-700 dark:text-rose-300 text-xs font-bold">
                  {marksErr}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  {language === 'en' ? 'Teacher Remarks' : 'اساتذہ کے تاثرات و ریمارکس'}
                </label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="ماشاءاللہ شاندار، مزید توجہ کی ضرورت..."
                  className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              </div>
              <div className="shrink-0 flex flex-wrap justify-end gap-3 px-6 py-4 border-t border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
                <button
                  type="button"
                  onClick={() => setIsMarksModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 font-semibold text-xs hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  {language === 'en' ? 'Cancel' : 'منسوخ کریں'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs shadow-sm cursor-pointer"
                >
                  {language === 'en' ? 'Save Marks' : 'نمبرات محفوظ کریں'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
