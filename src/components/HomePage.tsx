import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  BookOpen,
  Clock,
  CheckSquare,
  Award,
  AlertCircle,
  Video,
  ShieldCheck,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import {
  DIFFICULTY_LEVELS,
  ELECTIVE_SUBJECTS,
  LEVEL_DESCRIPTIONS,
  type DifficultyLevel,
  type ExamTrack,
} from '../types';

interface HomePageProps {
  subjectCounts: Record<string, number>;
  loadingCounts: boolean;
  onStartExam: (payload: {
    studentName: string;
    studentPhone: string;
    examType: ExamTrack;
    level: DifficultyLevel;
    subject2: string;
    subject3: string;
    subject4: string;
  }) => Promise<void>;
  onJoinLiveClass: (payload: { name: string; classCode: string }) => void;
  onOpenAdminTeacher: () => void;
}

const QUICK_COMBINATIONS: Array<{
  label: string;
  subjects: [string, string, string];
}> = [
  { label: 'Science', subjects: ['Mathematics', 'Physics', 'Chemistry'] },
  { label: 'Medical', subjects: ['Biology', 'Physics', 'Chemistry'] },
  { label: 'Commercial', subjects: ['Economics', 'Commerce', 'Accounting'] },
  { label: 'Arts & Law', subjects: ['Government', 'Literature in English', 'History'] },
];

export function HomePage({
  subjectCounts,
  loadingCounts,
  onStartExam,
  onJoinLiveClass,
  onOpenAdminTeacher,
}: HomePageProps) {
  // Exam Side State
  const [examType, setExamType] = useState<ExamTrack>('JAMB');
  const [studentName, setStudentName] = useState('');
  const [studentPhone, setStudentPhone] = useState('');
  const [level, setLevel] = useState<DifficultyLevel | ''>('');
  const [subject2, setSubject2] = useState('');
  const [subject3, setSubject3] = useState('');
  const [subject4, setSubject4] = useState('');
  const [examError, setExamError] = useState<string | null>(null);
  const [submittingExam, setSubmittingExam] = useState(false);

  // Live Class Student Join State
  const [classStudentName, setClassStudentName] = useState('');
  const [classCode, setClassCode] = useState('');
  const [classError, setClassError] = useState<string | null>(null);

  const chosenElectives = [subject2, subject3, subject4];
  const hasDuplicates =
    subject2 &&
    subject3 &&
    subject4 &&
    new Set(chosenElectives).size !== 3;

  const applyPreset = (combo: [string, string, string]) => {
    setSubject2(combo[0]);
    setSubject3(combo[1]);
    setSubject4(combo[2]);
    setExamError(null);
  };

  const handleExamSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setExamError(null);

    if (studentName.trim().length < 2) {
      setExamError('Please enter your full name.');
      return;
    }
    if (studentPhone.replace(/\D/g, '').length < 7) {
      setExamError('Please enter a valid phone number (at least 7 digits).');
      return;
    }
    if (!level) {
      setExamError(
        'Please select a difficulty level (Beginner, Amateur, Advance, or Advance Pro) before starting.'
      );
      return;
    }
    if (!subject2 || !subject3 || !subject4) {
      setExamError('Please select Subject 2, Subject 3, and Subject 4.');
      return;
    }
    if (new Set([subject2, subject3, subject4]).size !== 3) {
      setExamError('Subjects 2, 3, and 4 must all be different subjects.');
      return;
    }

    setSubmittingExam(true);
    try {
      await onStartExam({
        studentName: studentName.trim(),
        studentPhone: studentPhone.trim(),
        examType,
        level,
        subject2,
        subject3,
        subject4,
      });
    } catch (err) {
      setExamError(err instanceof Error ? err.message : 'Unable to start exam. Please try again.');
    } finally {
      setSubmittingExam(false);
    }
  };

  const handleJoinClassSubmit = (e: FormEvent) => {
    e.preventDefault();
    setClassError(null);
    if (classStudentName.trim().length < 2) {
      setClassError('Please enter your full name to join the live class.');
      return;
    }
    if (!classCode.trim()) {
      setClassError('Please enter the Class Code from your teacher (e.g. BC-1234).');
      return;
    }
    onJoinLiveClass({
      name: classStudentName.trim(),
      classCode: classCode.trim().toUpperCase(),
    });
  };

  const englishCount = subjectCounts['Use of English'] ?? 95;

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-emerald-50/40">
      {/* Clean School Hero Header */}
      <section className="bg-emerald-800 text-white border-b border-emerald-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-7 sm:py-10">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <p className="text-emerald-200 text-xs sm:text-sm font-bold tracking-wider uppercase">
                Official JAMB &amp; WAEC Computer-Based Exam &amp; Live Classroom
              </p>
              <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight">
                BC ENTERPRISE TUTORIAL CENTER
              </h1>
              <p className="text-base sm:text-xl font-medium text-emerald-100">
                Practice Real JAMB &amp; WAEC. Pass Once.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3 text-xs sm:text-sm shrink-0">
              <div className="bg-emerald-900/70 border border-emerald-700 rounded-xl px-4 py-3 flex items-center gap-2.5">
                <BookOpen className="w-5 h-5 text-emerald-300 shrink-0" aria-hidden="true" />
                <div>
                  <div className="font-bold tabular-nums">45 Questions</div>
                  <div className="text-emerald-200 text-[11px]">15 Eng + 10 × 3</div>
                </div>
              </div>
              <div className="bg-emerald-900/70 border border-emerald-700 rounded-xl px-4 py-3 flex items-center gap-2.5">
                <Clock className="w-5 h-5 text-emerald-300 shrink-0" aria-hidden="true" />
                <div>
                  <div className="font-bold tabular-nums">30 Minutes</div>
                  <div className="text-emerald-200 text-[11px]">Auto-shuffled pool</div>
                </div>
              </div>
              <div className="bg-emerald-900/70 border border-emerald-700 rounded-xl px-4 py-3 flex items-center gap-2.5">
                <CheckSquare className="w-5 h-5 text-emerald-300 shrink-0" aria-hidden="true" />
                <div>
                  <div className="font-bold">Instant Answer</div>
                  <div className="text-emerald-200 text-[11px]">Right/wrong + note</div>
                </div>
              </div>
              <div className="bg-emerald-900/70 border border-emerald-700 rounded-xl px-4 py-3 flex items-center gap-2.5">
                <Award className="w-5 h-5 text-amber-300 shrink-0" aria-hidden="true" />
                <div>
                  <div className="font-bold">Gold Certificate</div>
                  <div className="text-emerald-200 text-[11px]">Score 40%+ &amp; share</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Two-Sided Entrance: EXAM SIDE (Left) + CLASS SIDE (Right) */}
      <section className="max-w-7xl mx-auto px-3 sm:px-6 py-6 sm:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
          {/* LEFT SIDE: EXAM SIDE — STUDENT - Take Exam */}
          <div className="lg:col-span-7">
            <form
              onSubmit={handleExamSubmit}
              className="bg-white text-slate-900 rounded-2xl border-2 border-emerald-700 shadow-lg overflow-hidden"
            >
              <div className="bg-emerald-700 text-white px-5 sm:px-7 py-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-emerald-200 uppercase tracking-wider">
                    Exam Side
                  </div>
                  <h2 className="text-lg sm:text-2xl font-extrabold">
                    STUDENT — Take Exam
                  </h2>
                </div>
                <span className="px-3 py-1 rounded-lg bg-emerald-900/70 border border-emerald-500 text-xs font-bold">
                  JAMB &amp; WAEC CBT
                </span>
              </div>

              <div className="p-5 sm:p-7 space-y-5">
                {examError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-medium"
                  >
                    <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{examError}</span>
                  </div>
                )}

                {/* Exam Syllabus Track Divider: JAMB vs WAEC */}
                <div>
                  <span className="block text-sm font-bold text-slate-800 mb-2">
                    1. Choose Exam Syllabus
                  </span>
                  <div className="grid grid-cols-2 gap-3">
                    {(['JAMB', 'WAEC'] as const).map((track) => {
                      const active = examType === track;
                      return (
                        <button
                          key={track}
                          type="button"
                          onClick={() => setExamType(track)}
                          className={`min-h-[54px] px-4 py-3 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center justify-between ${
                            active
                              ? 'border-emerald-700 bg-emerald-50 text-emerald-950 shadow-xs'
                              : 'border-slate-200 bg-white hover:border-emerald-300 text-slate-700'
                          }`}
                        >
                          <div>
                            <div className="font-extrabold text-base">{track} Exam</div>
                            <div className="text-xs text-slate-500">
                              {track === 'JAMB'
                                ? 'UTME Syllabus Standard'
                                : 'WAEC / SSCE Syllabus Standard'}
                            </div>
                          </div>
                          {active && (
                            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Candidate Details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="studentName"
                      className="block text-sm font-bold text-slate-800 mb-1.5"
                    >
                      Full Name
                    </label>
                    <input
                      id="studentName"
                      type="text"
                      required
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      placeholder="e.g. Chinedu Okafor"
                      className="w-full min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 text-base"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="studentPhone"
                      className="block text-sm font-bold text-slate-800 mb-1.5"
                    >
                      Phone Number
                    </label>
                    <input
                      id="studentPhone"
                      type="tel"
                      required
                      value={studentPhone}
                      onChange={(e) => setStudentPhone(e.target.value)}
                      placeholder="e.g. 08031234567"
                      className="w-full min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 text-base tabular-nums"
                    />
                  </div>
                </div>

                {/* Mandatory Difficulty Level Selection */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-bold text-slate-800">
                      2. Choose Difficulty Level <span className="text-red-600">*</span>
                    </span>
                    <span className="text-xs font-semibold text-emerald-800">
                      Required before START EXAM
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {DIFFICULTY_LEVELS.map((lvl) => {
                      const info = LEVEL_DESCRIPTIONS[lvl];
                      const active = level === lvl;
                      return (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => {
                            setLevel(lvl);
                            setExamError(null);
                          }}
                          className={`min-h-[68px] p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer flex items-start justify-between gap-2 ${
                            active
                              ? 'border-emerald-700 bg-emerald-50 text-emerald-950 shadow-xs'
                              : 'border-slate-200 bg-white hover:border-emerald-300 text-slate-800'
                          }`}
                        >
                          <div>
                            <div className="font-extrabold text-sm tracking-tight">
                              {info.label}
                            </div>
                            <div className="text-[11px] font-semibold text-emerald-700">
                              {info.badge}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                              {info.detail}
                            </div>
                          </div>
                          {active && (
                            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Subject Combination */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <span className="text-sm font-bold text-slate-800">
                      3. Choose Your 4 Subjects
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-slate-500 mr-1">Quick fill:</span>
                      {QUICK_COMBINATIONS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => applyPreset(preset.subjects)}
                          className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-2">
                    {/* Subject 1: Use of English */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        1. Use of English — Compulsory (15 Qs)
                      </label>
                      <div className="min-h-[48px] px-4 rounded-xl border border-emerald-200 bg-emerald-50/80 flex items-center justify-between">
                        <span className="font-bold text-emerald-950 text-sm sm:text-base">
                          Use of English
                        </span>
                        <span className="text-xs font-mono font-semibold text-emerald-700 tabular-nums">
                          {loadingCounts ? '...' : `${englishCount} bank`}
                        </span>
                      </div>
                    </div>

                    {/* Subject 2 */}
                    <div>
                      <label
                        htmlFor="subject2"
                        className="block text-xs font-semibold text-slate-600 mb-1"
                      >
                        2. Subject 2 (10 Qs)
                      </label>
                      <select
                        id="subject2"
                        required
                        value={subject2}
                        onChange={(e) => setSubject2(e.target.value)}
                        className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 text-base"
                      >
                        <option value="">Select Subject 2</option>
                        {ELECTIVE_SUBJECTS.map((subj) => {
                          const disabled = subj === subject3 || subj === subject4;
                          return (
                            <option key={subj} value={subj} disabled={disabled}>
                              {subj}{disabled ? ' — selected' : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {/* Subject 3 */}
                    <div>
                      <label
                        htmlFor="subject3"
                        className="block text-xs font-semibold text-slate-600 mb-1"
                      >
                        3. Subject 3 (10 Qs)
                      </label>
                      <select
                        id="subject3"
                        required
                        value={subject3}
                        onChange={(e) => setSubject3(e.target.value)}
                        className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 text-base"
                      >
                        <option value="">Select Subject 3</option>
                        {ELECTIVE_SUBJECTS.map((subj) => {
                          const disabled = subj === subject2 || subj === subject4;
                          return (
                            <option key={subj} value={subj} disabled={disabled}>
                              {subj}{disabled ? ' — selected' : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {/* Subject 4 */}
                    <div>
                      <label
                        htmlFor="subject4"
                        className="block text-xs font-semibold text-slate-600 mb-1"
                      >
                        4. Subject 4 (10 Qs)
                      </label>
                      <select
                        id="subject4"
                        required
                        value={subject4}
                        onChange={(e) => setSubject4(e.target.value)}
                        className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 text-base"
                      >
                        <option value="">Select Subject 4</option>
                        {ELECTIVE_SUBJECTS.map((subj) => {
                          const disabled = subj === subject2 || subj === subject3;
                          return (
                            <option key={subj} value={subj} disabled={disabled}>
                              {subj}{disabled ? ' — selected' : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>

                  {hasDuplicates && (
                    <p className="text-xs font-semibold text-red-600 mt-2">
                      Please select three different subjects for Subjects 2, 3, and 4.
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submittingExam || !level}
                  className="w-full min-h-[56px] px-6 py-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 active:scale-[0.99] disabled:bg-slate-300 disabled:text-slate-600 text-white font-extrabold text-lg flex items-center justify-center gap-3 shadow-md transition-all cursor-pointer"
                >
                  <span>
                    {submittingExam
                      ? 'Shuffling Fresh Questions...'
                      : level
                        ? `START ${examType} EXAM (${level})`
                        : 'SELECT A LEVEL TO START EXAM'}
                  </span>
                  <ArrowRight className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </form>
          </div>

          {/* RIGHT SIDE: CLASS SIDE (Student Join Live Class + Admin/Teacher Portal) */}
          <div className="lg:col-span-5 space-y-6">
            {/* Entrance 2: STUDENT - Join Live Class */}
            <form
              onSubmit={handleJoinClassSubmit}
              className="bg-white rounded-2xl border-2 border-emerald-600 shadow-lg overflow-hidden"
            >
              <div className="bg-emerald-900 text-white px-5 sm:px-6 py-4 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-emerald-300 uppercase tracking-wider">
                    Class Side
                  </div>
                  <h2 className="text-lg sm:text-xl font-extrabold">
                    STUDENT — Join Live Class
                  </h2>
                </div>
                <Video className="w-6 h-6 text-emerald-300 shrink-0" aria-hidden="true" />
              </div>

              <div className="p-5 sm:p-6 space-y-4">
                <p className="text-sm text-slate-600">
                  Enter your name and the Class Code from your teacher to see the live whiteboard,
                  answer 30-second class quizzes, and ask questions. No password needed.
                </p>

                {classError && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-medium"
                  >
                    {classError}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="classStudentName"
                    className="block text-sm font-bold text-slate-800 mb-1.5"
                  >
                    Student Full Name
                  </label>
                  <input
                    id="classStudentName"
                    type="text"
                    value={classStudentName}
                    onChange={(e) => setClassStudentName(e.target.value)}
                    placeholder="e.g. Amina Bello"
                    className="w-full min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white text-slate-900 text-base focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="classCodeInput"
                    className="block text-sm font-bold text-slate-800 mb-1.5"
                  >
                    Live Class Code
                  </label>
                  <input
                    id="classCodeInput"
                    type="text"
                    value={classCode}
                    onChange={(e) => setClassCode(e.target.value.toUpperCase())}
                    placeholder="e.g. BC-1234"
                    className="w-full min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white font-mono font-bold uppercase tracking-wider text-slate-900 text-base focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full min-h-[54px] px-5 py-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-base flex items-center justify-center gap-2.5 shadow-sm transition-colors cursor-pointer"
                >
                  <Video className="w-5 h-5" aria-hidden="true" />
                  <span>JOIN LIVE CLASS</span>
                </button>
              </div>
            </form>

            {/* Entrance 3: ADMIN / TEACHER - Teaching Class & Monitor */}
            <div className="bg-white rounded-2xl border border-emerald-200 shadow-sm p-5 sm:p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-6 h-6" aria-hidden="true" />
                </div>
                <div>
                  <div className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
                    Staff Entrance
                  </div>
                  <h2 className="text-lg font-extrabold text-emerald-950">
                    ADMIN / TEACHER — Teaching Class &amp; Monitor
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    Start live teaching classes with a whiteboard and 30s quizzes, monitor student
                    exam scores, solve &amp; save corrections, and manage the question bank.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenAdminTeacher}
                className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-emerald-900 hover:bg-emerald-950 text-white font-bold text-base flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Sparkles className="w-5 h-5 text-amber-300" aria-hidden="true" />
                <span>Open Teacher &amp; Admin Console</span>
              </button>
            </div>

            {/* Key Exam Rules Summary Card */}
            <div className="bg-white rounded-2xl border border-emerald-200 p-5 space-y-2.5 text-sm text-slate-700">
              <h3 className="font-extrabold text-emerald-950">
                Real Exam &amp; Auto-Shuffle Guarantee
              </h3>
              <p className="leading-relaxed">
                Every exam automatically shuffles questions and A/B/C/D options and picks unseen
                questions for each student. Selecting an option shows immediate right/wrong
                explanation, and scoring 40%+ unlocks your official gold-bordered BC Enterprise
                Certificate.
              </p>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
