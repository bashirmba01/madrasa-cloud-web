import React, { useState, useEffect } from 'react';
import { FileText, Plus, Award, CheckCircle, X, Search, Printer, Edit3 } from 'lucide-react';
import { Student, ClassItem, Exam, Result, Role } from '../../types';
import { dataService } from '../../services/dataService';
import { useLanguage } from '../../context/LanguageContext';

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

  // New Exam Form
  const [examName, setExamName] = useState('');
  const [examNameUrdu, setExamNameUrdu] = useState('');
  const [examClassId, setExamClassId] = useState<number>(classes[0]?.id || 1);
  const [examType, setExamType] = useState<Exam['examType']>('Monthly');
  const [oralMax, setOralMax] = useState<number>(70);
  const [writtenMax, setWrittenMax] = useState<number>(30);

  // Enter Marks Form
  const [targetStudentId, setTargetStudentId] = useState<number>(students[0]?.id || 1);
  const [oralMarks, setOralMarks] = useState<number>(65);
  const [writtenMarks, setWrittenMarks] = useState<number>(25);
  const [remarks, setRemarks] = useState<string>('ماشاءاللہ شاندار کارکردگی');

  const selectedExam = visibleExams.find((e) => e.id === selectedExamId) || visibleExams[0];
  const examResults = results.filter((r) => r.examId === selectedExam?.id);

  // Students belonging to the exam's assigned class
  const classStudents = selectedExam
    ? students.filter((s) => s.classId === selectedExam.classId)
    : students;

  useEffect(() => {
    if (classStudents.length > 0 && !classStudents.some((s) => s.id === targetStudentId)) {
      setTargetStudentId(classStudents[0].id);
    }
  }, [classStudents, targetStudentId]);

  const handleCreateExam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!examNameUrdu) {
      alert('براہ کرم امتحان کا نام درج کریں۔');
      return;
    }

    const targetClass = classes.find((c) => c.id === examClassId);
    const added = dataService.addExam({
      name: examName || examNameUrdu,
      nameUrdu: examNameUrdu,
      classId: examClassId,
      className: targetClass?.name,
      examType,
      oralMax,
      writtenMax,
      totalMax: oralMax + writtenMax,
      examDate: new Date().toISOString().split('T')[0],
      status: 'Ongoing',
    });

    setExams(dataService.getExams());
    setSelectedExamId(added.id);
    setIsModalOpen(false);
    setExamNameUrdu('');
  };

  const handleSaveMarks = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExam) return;

    const student = students.find((s) => s.id === targetStudentId);
    if (!student) return;

    const total = Number(oralMarks) + Number(writtenMarks);
    const max = selectedExam.totalMax || 100;
    const pct = (total / max) * 100;

    let grade = 'جید (B)';
    if (pct >= 85) grade = 'ممتاز (A+)';
    else if (pct >= 75) grade = 'جید جداً (A)';
    else if (pct >= 60) grade = 'جید (B)';
    else if (pct >= 50) grade = 'مقبول (C)';
    else grade = 'راسب (F)';

    dataService.saveResult({
      examId: selectedExam.id,
      studentId: student.id,
      studentName: student.fullNameUrdu || student.fullName,
      admissionNo: student.admissionNo,
      oralMarks: Number(oralMarks),
      writtenMarks: Number(writtenMarks),
      totalMarks: total,
      grade,
      remarks,
    });

    setResults(dataService.getResults());
    setIsMarksModalOpen(false);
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
      <div className="flex gap-2 overflow-x-auto pb-2">
        {visibleExams.length === 0 ? (
          <p className="text-xs text-stone-400 italic py-2">
            —
          </p>
        ) : (
          visibleExams.map((exam) => (
            <button
              key={exam.id}
              onClick={() => setSelectedExamId(exam.id)}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer ${
                selectedExamId === exam.id
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-800 hover:bg-stone-100'
              }`}
            >
              {language === 'en' ? exam.name : (exam.nameUrdu || exam.name)} ({exam.className})
            </button>
          ))
        )}
      </div>

      {/* Selected Exam Details Card */}
      {selectedExam && (
        <div className="p-5 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
              {selectedExam.examType}
            </span>
            <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100 mt-1">
              {language === 'en' ? selectedExam.name : (selectedExam.nameUrdu || selectedExam.name)} — {selectedExam.className}
            </h3>
            <p className="text-xs text-stone-500">{t('Date')}: {selectedExam.examDate}</p>
          </div>

          <div className="flex gap-4 text-center text-xs">
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
              <span className="text-stone-500 block">{t('OralExam')}</span>
              <span className="font-bold text-base text-emerald-800 dark:text-emerald-200">
                {selectedExam.oralMax}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800">
              <span className="text-stone-500 block">{t('WrittenExam')}</span>
              <span className="font-bold text-base text-sky-800 dark:text-sky-200">
                {selectedExam.writtenMax}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-stone-100 dark:bg-stone-800">
              <span className="text-stone-500 block">{t('TotalMarksHeader')}</span>
              <span className="font-bold text-base text-stone-900 dark:text-stone-100">
                {selectedExam.totalMax}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Results Table */}
      <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs border-collapse">
            <thead>
              <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/50 text-stone-600 dark:text-stone-400 font-bold">
                <th className="py-3 px-4 text-start">{t('StudentName')}</th>
                <th className="py-3 px-3 text-start">{t('AdmissionNo')}</th>
                <th className="py-3 px-3 text-start">{t('OralExam')}</th>
                <th className="py-3 px-3 text-start">{t('WrittenExam')}</th>
                <th className="py-3 px-3 text-start">{t('CumulativeTotal')}</th>
                <th className="py-3 px-3 text-start">{t('GradeResult')}</th>
                <th className="py-3 px-4 text-start">{t('RemarksResult')}</th>
                <th className="py-3 px-3 text-center">{t('Print')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {examResults.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-stone-400">
                    اس امتحان کے لیے ابھی نتائج درج نہیں کیے گئے۔ اوپر "نمبرات درج کریں" پر کلک کر کے اندراج کریں۔
                  </td>
                </tr>
              ) : (
                examResults.map((res) => (
                  <tr
                    key={res.id}
                    className="hover:bg-stone-50/80 dark:hover:bg-stone-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 font-bold text-stone-900 dark:text-stone-100 text-sm">
                      {res.studentName}
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {res.admissionNo}
                    </td>
                    <td className="py-3 px-3 font-semibold text-stone-700 dark:text-stone-300">
                      {res.oralMarks}
                    </td>
                    <td className="py-3 px-3 font-semibold text-stone-700 dark:text-stone-300">
                      {res.writtenMarks}
                    </td>
                    <td className="py-3 px-3 font-extrabold text-sm text-stone-900 dark:text-stone-100">
                      {res.totalMarks} / {selectedExam?.totalMax || 100}
                    </td>
                    <td className="py-3 px-3">
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 font-bold">
                        {res.grade}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-stone-500 italic text-[11px]">
                      {res.remarks || '—'}
                    </td>
                    <td className="py-3 px-3 text-center">
                      {onPrintResult && (
                        <button
                          onClick={() =>
                            onPrintResult({
                              ...res,
                              examName: selectedExam?.name,
                              examNameUrdu: selectedExam?.nameUrdu,
                              examDate: selectedExam?.examDate,
                              oralMax: selectedExam?.oralMax,
                              writtenMax: selectedExam?.writtenMax,
                            })
                          }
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
          <div className="bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-stone-200 dark:border-stone-800">
            <div className="flex items-center justify-between p-6 border-b border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                نیا امتحان بنائیں (Create New Exam)
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateExam} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  امتحان کا نام (اردو) *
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
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    کلاس منتخب کریں *
                  </label>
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

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    زبانی نمبرات (Oral Max)
                  </label>
                  <input
                    type="number"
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
                    value={writtenMax}
                    onChange={(e) => setWrittenMax(Number(e.target.value))}
                    className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-stone-100 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 font-semibold text-xs hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  منسوخ کریں
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm cursor-pointer"
                >
                  امتحان تشکیل دیں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Enter Marks Modal */}
      {isMarksModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-stone-200 dark:border-stone-800">
            <div className="flex items-center justify-between p-6 border-b border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50">
              <div>
                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                  امتحانی نمبرات درج کریں (Enter Exam Marks)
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

            <form onSubmit={handleSaveMarks} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  طالبہ منتخب کریں *
                </label>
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

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    زبانی نمبرات (Max: {selectedExam?.oralMax || 70}) *
                  </label>
                  <input
                    type="number"
                    required
                    max={selectedExam?.oralMax || 100}
                    value={oralMarks}
                    onChange={(e) => setOralMarks(Number(e.target.value))}
                    className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    تحریری نمبرات (Max: {selectedExam?.writtenMax || 30}) *
                  </label>
                  <input
                    type="number"
                    required
                    max={selectedExam?.writtenMax || 100}
                    value={writtenMarks}
                    onChange={(e) => setWrittenMarks(Number(e.target.value))}
                    className="w-full text-xs font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  اساتذہ کے تاثرات و ریمارکس (Remarks)
                </label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="ماشاءاللہ شاندار، مزید توجہ کی ضرورت..."
                  className="w-full text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-stone-800 dark:text-stone-200 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-stone-100 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => setIsMarksModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 font-semibold text-xs hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  منسوخ کریں
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs shadow-sm cursor-pointer"
                >
                  نمبرات محفوظ کریں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
