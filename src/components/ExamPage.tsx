import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Grid,
  Send,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ChevronUp,
  Lock,
} from 'lucide-react';
import type { ActiveExamSession, AnswerFeedback, AnswerOption } from '../types';
import { submitSingleAnswer } from '../api';

interface ExamPageProps {
  session: ActiveExamSession;
  onSubmitExam: (
    answers: Record<string, AnswerOption>,
    reason?: 'timeout' | 'left_exam' | null
  ) => Promise<void>;
}

function formatTimeLeft(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export function ExamPage({ session, onSubmitExam }: ExamPageProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, AnswerOption>>(session.answers || {});
  const [feedbackMap, setFeedbackMap] = useState<Record<string, AnswerFeedback>>(
    session.feedback || {}
  );
  const [answeringId, setAnsweringId] = useState<string | null>(null);
  const [answerError, setAnswerError] = useState<string | null>(null);

  const [timeLeftMs, setTimeLeftMs] = useState(() => Math.max(0, session.endsAt - Date.now()));
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState(false);
  const [desktopPaletteOpen, setDesktopPaletteOpen] = useState(true);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [leftExamAlert, setLeftExamAlert] = useState(false);

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const autoSubmittedRef = useRef(false);
  const armedRef = useRef(false);

  const questions = session.questions;
  const currentQuestion = questions[currentIndex];
  const answeredCount = Object.keys(answers).length;
  const unansweredCount = questions.length - answeredCount;

  const subjectRanges = useMemo(() => {
    return session.subjects.map((subject) => {
      const indices: number[] = [];
      questions.forEach((q, idx) => {
        if (q.subject === subject) indices.push(idx);
      });
      const firstIdx = indices[0] ?? 0;
      const lastIdx = indices[indices.length - 1] ?? 0;
      const subjAnswered = indices.filter((idx) => Boolean(answers[questions[idx].id])).length;
      return {
        subject,
        firstIdx,
        firstNum: questions[firstIdx]?.number ?? 1,
        lastNum: questions[lastIdx]?.number ?? 1,
        total: indices.length,
        answered: subjAnswered,
      };
    });
  }, [session.subjects, questions, answers]);

  // Countdown timer + auto-submit at 00:00:00
  useEffect(() => {
    const tick = () => {
      const remaining = Math.max(0, session.endsAt - Date.now());
      setTimeLeftMs(remaining);
      if (remaining <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        setSubmitting(true);
        onSubmitExam(answersRef.current, 'timeout').catch(() => {
          autoSubmittedRef.current = false;
          setSubmitting(false);
        });
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [session.endsAt, onSubmitExam]);

  // Anti-cheat: auto-submit immediately if user leaves tab, minimizes, switches app, or clicks outside
  useEffect(() => {
    const armTimer = window.setTimeout(() => {
      armedRef.current = true;
    }, 350);

    const triggerAutoLeave = () => {
      if (!armedRef.current || autoSubmittedRef.current) return;
      autoSubmittedRef.current = true;
      setShowConfirmModal(false);
      setLeftExamAlert(true);
      setSubmitting(true);
      onSubmitExam(answersRef.current, 'left_exam').catch(() => {
        onSubmitExam(answersRef.current, 'left_exam').catch(() => {
          autoSubmittedRef.current = false;
          setSubmitting(false);
        });
      });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        triggerAutoLeave();
      }
    };

    const handleWindowBlur = () => {
      triggerAutoLeave();
    };

    const handlePageHide = () => {
      triggerAutoLeave();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.clearTimeout(armTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [onSubmitExam]);

  const selectOption = async (opt: AnswerOption) => {
    if (!currentQuestion || submitting || answeringId) return;
    // Already locked once answered
    if (answers[currentQuestion.id] || feedbackMap[currentQuestion.id]) return;

    setAnswerError(null);
    setAnsweringId(currentQuestion.id);
    try {
      const fb = await submitSingleAnswer(session.attemptId, currentQuestion.id, opt);
      setAnswers((prev) => ({ ...prev, [currentQuestion.id]: fb.lockedAnswer }));
      setFeedbackMap((prev) => ({
        ...prev,
        [currentQuestion.id]: {
          lockedAnswer: fb.lockedAnswer,
          isCorrect: fb.isCorrect,
          correctAnswer: fb.correctAnswer,
          explanation: fb.explanation,
        },
      }));
    } catch (err) {
      setAnswerError(
        err instanceof Error ? err.message : 'Could not save answer. Please tap again.'
      );
    } finally {
      setAnsweringId(null);
    }
  };

  // Keyboard navigation (A/B/C/D and Left/Right arrows)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (showConfirmModal || submitting) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const key = e.key.toUpperCase();
      if (key === 'A' || key === 'B' || key === 'C' || key === 'D') {
        void selectOption(key as AnswerOption);
      } else if (e.key === 'ArrowRight') {
        setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        setCurrentIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  });

  const handleFinalSubmit = async () => {
    if (autoSubmittedRef.current) return;
    autoSubmittedRef.current = true;
    setSubmitError(null);
    setSubmitting(true);
    try {
      await onSubmitExam(answers, null);
    } catch (err) {
      autoSubmittedRef.current = false;
      setSubmitError(err instanceof Error ? err.message : 'Failed to submit exam.');
      setSubmitting(false);
    }
  };

  const isLowTime = timeLeftMs > 0 && timeLeftMs <= 3 * 60 * 1000;
  const isWarnTime = timeLeftMs > 3 * 60 * 1000 && timeLeftMs <= 10 * 60 * 1000;

  if (!currentQuestion) {
    return null;
  }

  const options: Array<{ key: AnswerOption; text: string }> = [
    { key: 'A', text: currentQuestion.optionA },
    { key: 'B', text: currentQuestion.optionB },
    { key: 'C', text: currentQuestion.optionC },
    { key: 'D', text: currentQuestion.optionD },
  ];

  const selectedOpt = answers[currentQuestion.id];
  const currentFeedback = feedbackMap[currentQuestion.id];
  const isLocked = Boolean(selectedOpt && currentFeedback);

  return (
    <div className="min-h-screen bg-emerald-50/40 flex flex-col">
      {/* Compact Sticky Top CBT Bar (Emerald Green Theme) */}
      <header className="sticky top-0 z-30 bg-emerald-900 text-white border-b border-emerald-950 shadow-sm">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="min-w-0">
            <div className="text-xs text-emerald-200 font-medium truncate">
              {session.examType} · {session.level} Level · {session.studentName}
            </div>
            <div className="text-sm sm:text-base font-bold truncate">
              Q{currentQuestion.number} / {questions.length} · {currentQuestion.subject}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Countdown Timer */}
            <div
              aria-label="Exam timer"
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-mono font-bold text-sm sm:text-base tabular-nums border ${
                isLowTime
                  ? 'bg-red-600 border-red-400 text-white'
                  : isWarnTime
                    ? 'bg-amber-400 border-amber-300 text-slate-950'
                    : 'bg-emerald-950 border-emerald-700 text-white'
              }`}
            >
              <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{formatTimeLeft(timeLeftMs)}</span>
            </div>

            {/* Mobile Palette Toggle */}
            <button
              type="button"
              onClick={() => setMobilePaletteOpen((v) => !v)}
              className="lg:hidden min-h-[40px] px-2.5 py-1.5 rounded-lg bg-emerald-800 hover:bg-emerald-700 border border-emerald-600 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Grid className="w-4 h-4" aria-hidden="true" />
              <span className="tabular-nums">
                {answeredCount}/{questions.length}
              </span>
            </button>

            {/* Top Submit Button (Desktop) */}
            <button
              type="button"
              onClick={() => setShowConfirmModal(true)}
              disabled={submitting}
              className="hidden sm:flex min-h-[40px] px-4 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-extrabold items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>Submit Exam</span>
            </button>
          </div>
        </div>
      </header>

      {/* Subject Switcher Strip */}
      <div className="bg-white border-b border-emerald-200">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 flex items-center gap-2 overflow-x-auto">
          {subjectRanges.map((sr) => {
            const active = currentQuestion.subject === sr.subject;
            return (
              <button
                key={sr.subject}
                type="button"
                onClick={() => setCurrentIndex(sr.firstIdx)}
                className={`px-3.5 py-2 min-h-[40px] rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer flex items-center gap-2 border ${
                  active
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50 hover:text-emerald-800'
                }`}
              >
                <span>{sr.subject}</span>
                <span
                  className={`font-mono text-xs tabular-nums ${
                    active ? 'text-emerald-100' : 'text-slate-500'
                  }`}
                >
                  {sr.answered}/{sr.total}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setDesktopPaletteOpen((v) => !v)}
            className="hidden lg:flex ml-auto px-3 py-2 min-h-[40px] rounded-lg text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {desktopPaletteOpen ? (
              <>
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
                <span>Hide Palette (1–{questions.length})</span>
              </>
            ) : (
              <>
                <Grid className="w-4 h-4" aria-hidden="true" />
                <span>Show Palette (1–{questions.length})</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Top Question Palette (1 to 45): Green = Answered, Red = Not Answered */}
      <section
        aria-label={`Question palette 1 to ${questions.length}`}
        className={`bg-white border-b border-emerald-200 ${
          mobilePaletteOpen ? 'block' : 'hidden'
        } ${desktopPaletteOpen ? 'lg:block' : 'lg:hidden'}`}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-4 font-semibold text-slate-700">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-3.5 rounded bg-emerald-600 inline-block" />
                <span>Answered ({answeredCount})</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-3.5 rounded bg-red-600 inline-block" />
                <span>Not Answered ({unansweredCount})</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-3.5 rounded border-2 border-emerald-950 bg-white inline-block" />
                <span>Current (Q{currentQuestion.number})</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobilePaletteOpen(false)}
              className="lg:hidden text-emerald-700 font-bold py-1 px-2"
            >
              Close Grid
            </button>
          </div>

          <div className="grid grid-cols-9 sm:grid-cols-15 md:grid-cols-[repeat(23,minmax(0,1fr))] lg:grid-cols-[repeat(45,minmax(0,1fr))] gap-1 max-h-56 overflow-y-auto p-1">
            {questions.map((q, idx) => {
              const isAnswered = Boolean(answers[q.id]);
              const isCurrent = idx === currentIndex;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    setCurrentIndex(idx);
                    setMobilePaletteOpen(false);
                    setAnswerError(null);
                  }}
                  aria-label={`Question ${q.number}, ${isAnswered ? 'Answered' : 'Not Answered'}`}
                  className={`h-8 sm:h-7 rounded text-[11px] font-mono font-bold tabular-nums flex items-center justify-center transition-transform cursor-pointer ${
                    isAnswered
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-red-600 hover:bg-red-700 text-white'
                  } ${isCurrent ? 'ring-2 ring-emerald-950 ring-offset-1 scale-105 z-10' : ''}`}
                >
                  {q.number}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main Question Stage */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-8 pb-28 sm:pb-10">
        <div className="bg-white rounded-2xl border border-emerald-200 shadow-sm overflow-hidden">
          {/* Question Header */}
          <div className="bg-emerald-50 border-b border-emerald-100 px-4 sm:px-7 py-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-sm sm:text-base font-bold text-emerald-950">
              <span className="font-mono tabular-nums">Question {currentQuestion.number}</span>
              <span aria-hidden="true" className="text-emerald-400">·</span>
              <span className="text-emerald-800">{currentQuestion.subject}</span>
              <span className="text-xs font-semibold text-emerald-700 bg-white px-2 py-0.5 rounded border border-emerald-200">
                {session.level}
              </span>
            </div>
            <div className="text-xs font-semibold tabular-nums flex items-center gap-1.5">
              {isLocked ? (
                <span className="inline-flex items-center gap-1 text-emerald-800">
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Locked ({selectedOpt})</span>
                </span>
              ) : (
                <span className="text-red-600">Select an Option</span>
              )}
            </div>
          </div>

          {/* Question Body */}
          <div className="p-4 sm:p-7 space-y-6">
            <p className="text-base sm:text-xl font-semibold text-slate-900 leading-relaxed whitespace-pre-line">
              {currentQuestion.question}
            </p>

            {answerError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-medium">
                {answerError}
              </div>
            )}

            {/* Big Touch-Friendly Options A, B, C, D with Instant Lock & Color Reveal */}
            <div className="space-y-3" role="radiogroup" aria-label="Answer choices">
              {options.map((opt) => {
                const isSelected = selectedOpt === opt.key;
                const isRightOption = currentFeedback?.correctAnswer === opt.key;
                const isWrongPick = isLocked && isSelected && !currentFeedback?.isCorrect;

                let containerCls =
                  'border-slate-200 bg-white hover:border-emerald-400 hover:bg-emerald-50/40 text-slate-800 cursor-pointer';
                let badgeCls = 'bg-slate-100 text-slate-700 border border-slate-300';

                if (isLocked) {
                  if (isRightOption) {
                    containerCls = 'border-emerald-600 bg-emerald-50 text-emerald-950 shadow-xs cursor-default';
                    badgeCls = 'bg-emerald-700 text-white';
                  } else if (isWrongPick) {
                    containerCls = 'border-red-600 bg-red-50 text-red-950 cursor-default';
                    badgeCls = 'bg-red-600 text-white';
                  } else {
                    containerCls = 'border-slate-200 bg-slate-50/70 text-slate-500 cursor-default';
                    badgeCls = 'bg-slate-100 text-slate-400 border border-slate-200';
                  }
                } else if (answeringId === currentQuestion.id) {
                  containerCls = 'border-emerald-400 bg-emerald-50/60 text-slate-700 cursor-wait';
                }

                return (
                  <button
                    key={opt.key}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    disabled={isLocked || submitting || answeringId === currentQuestion.id}
                    onClick={() => void selectOption(opt.key)}
                    className={`w-full min-h-[58px] p-3.5 sm:p-4 rounded-xl border-2 text-left flex items-center gap-3.5 transition-all active:scale-[0.995] ${containerCls}`}
                  >
                    <span
                      className={`w-10 h-10 rounded-lg font-mono font-bold text-base flex items-center justify-center shrink-0 transition-colors ${badgeCls}`}
                    >
                      {opt.key}
                    </span>
                    <span className="flex-1 text-sm sm:text-base font-medium leading-snug">
                      {opt.text}
                    </span>
                    {isLocked && isRightOption && (
                      <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0" aria-hidden="true" />
                    )}
                    {isWrongPick && (
                      <XCircle className="w-6 h-6 text-red-600 shrink-0" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Immediate Answer Feedback Banner */}
            {currentFeedback && (
              <div
                role="status"
                className={`rounded-xl border-2 p-4 sm:p-5 space-y-2 ${
                  currentFeedback.isCorrect
                    ? 'bg-emerald-50 border-emerald-500 text-emerald-950'
                    : 'bg-red-50 border-red-500 text-red-950'
                }`}
              >
                <div className="flex items-center gap-2 font-extrabold text-base sm:text-lg">
                  {currentFeedback.isCorrect ? (
                    <>
                      <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" aria-hidden="true" />
                      <span>Correct! Well done.</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-5 h-5 text-red-600 shrink-0" aria-hidden="true" />
                      <span>
                        Wrong — Correct Answer is Option {currentFeedback.correctAnswer}
                      </span>
                    </>
                  )}
                </div>
                <p className="text-sm leading-relaxed text-slate-800">
                  <strong className="font-bold">Explanation: </strong>
                  {currentFeedback.explanation}
                </p>
              </div>
            )}
          </div>

          {/* Desktop Action Footer inside Card */}
          <div className="hidden sm:flex items-center justify-between gap-4 px-7 py-4 bg-slate-50 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                setAnswerError(null);
                setCurrentIndex((prev) => Math.max(0, prev - 1));
              }}
              disabled={currentIndex === 0}
              className="min-h-[48px] px-6 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-40 text-slate-800 font-bold text-base flex items-center gap-2 cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" aria-hidden="true" />
              <span>Previous</span>
            </button>

            <span className="text-xs text-slate-500 font-medium">
              {isLocked
                ? 'Answer locked. Click Next to continue.'
                : 'Select A, B, C, or D for instant check'}
            </span>

            <div className="flex items-center gap-3">
              {currentIndex < questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    setAnswerError(null);
                    setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1));
                  }}
                  className="min-h-[48px] px-7 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-base flex items-center gap-2 cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="w-5 h-5" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowConfirmModal(true)}
                  className="min-h-[48px] px-7 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-base flex items-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span>Finish &amp; Submit</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Mobile Bottom Thumb-Zone Action Bar (Big Buttons) */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-emerald-200 px-3 py-2.5 shadow-lg">
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => {
              setAnswerError(null);
              setCurrentIndex((prev) => Math.max(0, prev - 1));
            }}
            disabled={currentIndex === 0}
            className="min-h-[48px] rounded-xl bg-slate-100 border border-slate-300 disabled:opacity-40 text-slate-900 font-bold text-sm flex items-center justify-center gap-1 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            <span>Previous</span>
          </button>

          <button
            type="button"
            onClick={() => setShowConfirmModal(true)}
            disabled={submitting}
            className="min-h-[48px] rounded-xl bg-amber-400 active:bg-amber-500 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span>Submit</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAnswerError(null);
              setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1));
            }}
            disabled={currentIndex === questions.length - 1}
            className="min-h-[48px] rounded-xl bg-emerald-700 active:bg-emerald-800 disabled:opacity-40 text-white font-bold text-sm flex items-center justify-center gap-1 cursor-pointer"
          >
            <span>Next</span>
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Submit Confirmation Modal */}
      {showConfirmModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-xl space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 id="submit-modal-title" className="text-lg font-bold text-slate-900">
                  Submit {session.examType} Exam?
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Once submitted, your final score, percentage, and certificate eligibility will be
                  calculated.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                <div className="text-2xl font-extrabold font-mono text-emerald-700 tabular-nums">
                  {answeredCount}
                </div>
                <div className="text-xs font-semibold text-emerald-800">Answered</div>
              </div>
              <div className="p-3 rounded-xl bg-red-50 border border-red-200">
                <div className="text-2xl font-extrabold font-mono text-red-700 tabular-nums">
                  {unansweredCount}
                </div>
                <div className="text-xs font-semibold text-red-800">Not Answered</div>
              </div>
            </div>

            {submitError && <p className="text-sm font-medium text-red-600">{submitError}</p>}

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowConfirmModal(false)}
                className="min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold text-sm cursor-pointer"
              >
                Continue Exam
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleFinalSubmit}
                className="min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm cursor-pointer"
              >
                {submitting ? 'Submitting...' : 'Yes, Submit Now'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Anti-Cheat Leave Lock Overlay */}
      {leftExamAlert && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border-2 border-red-600 max-w-md w-full p-6 shadow-2xl text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-red-100 text-red-700 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="text-lg font-extrabold text-red-900">
              You left the exam! Your exam has been submitted.
            </h2>
            <p className="text-sm text-slate-600">
              Your exam is now locked and redirecting to your result slip...
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
