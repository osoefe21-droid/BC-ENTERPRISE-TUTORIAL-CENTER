import { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  XCircle,
  MinusCircle,
  RotateCcw,
  Share2,
  Phone,
  User,
  Calendar,
  AlertTriangle,
  MessageSquare,
} from 'lucide-react';
import type { AnswerOption, ExamResult, QuestionReviewItem } from '../types';
import { CertificateCard } from './CertificateCard';

interface ResultPageProps {
  result: ExamResult;
  review: QuestionReviewItem[];
  onTryAgain: () => void;
  onViewScores?: () => void;
}

type StatusFilter = 'all' | 'correct' | 'wrong' | 'unanswered';

export function ResultPage({ result, review, onTryAgain, onViewScores }: ResultPageProps) {
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const correctCount = useMemo(() => review.filter((r) => r.isCorrect).length, [review]);
  const unansweredCount = useMemo(
    () => review.filter((r) => r.studentAnswer === null).length,
    [review]
  );
  const wrongCount = review.length - correctCount - unansweredCount;

  const passedCertificate = result.percentage >= 40;

  const filteredReview = useMemo(() => {
    return review.filter((item) => {
      if (subjectFilter !== 'ALL' && item.subject !== subjectFilter) return false;
      if (statusFilter === 'correct') return item.isCorrect;
      if (statusFilter === 'wrong') return !item.isCorrect && item.studentAnswer !== null;
      if (statusFilter === 'unanswered') return item.studentAnswer === null;
      return true;
    });
  }, [review, subjectFilter, statusFilter]);

  const remarkTone =
    result.totalScore >= 200
      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
      : result.totalScore >= 150
        ? 'bg-amber-50 border-amber-300 text-amber-900'
        : 'bg-red-50 border-red-300 text-red-900';

  const whatsappText = useMemo(() => {
    const headline = `I just scored ${result.percentage}% in BC Enterprise Exam - ${result.level} Level! Try yours`;
    const lines = [
      headline,
      '',
      `*BC ENTERPRISE TUTORIAL CENTER — ${result.examType} RESULT*`,
      `Candidate: ${result.studentName}`,
      `Score: ${result.rawCorrect}/${result.totalQuestions} (${result.percentage}% · ${result.grade})`,
      `Aggregate: ${result.totalScore} / 400`,
      ...result.subjectScores.map((s) => `${s.subject}: ${s.score}/100 (${s.correct}/${s.total})`),
    ];
    return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
  }, [result]);

  const formattedDate = new Date(result.createdAt).toLocaleString('en-NG', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-emerald-50/40 py-6 sm:py-10">
      <div className="max-w-5xl mx-auto px-3 sm:px-6 space-y-8">
        {result.autoSubmittedReason === 'left_exam' && (
          <div
            role="alert"
            className="rounded-2xl border-2 border-red-600 bg-red-50 p-4 sm:p-5 flex items-start gap-3 text-red-950 shadow-sm no-print"
          >
            <AlertTriangle className="w-6 h-6 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-extrabold text-base sm:text-lg text-red-900">
                You left the exam! Your exam has been submitted.
              </p>
              <p className="text-sm text-red-800 mt-0.5">
                This exam session is locked because you left the exam tab or window. You cannot
                continue answering.
              </p>
            </div>
          </div>
        )}

        {result.autoSubmittedReason === 'timeout' && (
          <div
            role="status"
            className="rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:p-5 flex items-start gap-3 text-amber-950 shadow-sm no-print"
          >
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-bold text-sm sm:text-base text-amber-950">
                Time Up (30 Minutes Elapsed) — Exam Automatically Submitted
              </p>
              <p className="text-xs sm:text-sm text-amber-800 mt-0.5">
                Your answers were saved and scored automatically when the countdown reached 00:00:00.
              </p>
            </div>
          </div>
        )}

        {/* Certificate Section (>= 40%) OR Try Again Prompt (< 40%) */}
        {passedCertificate ? (
          <CertificateCard result={result} />
        ) : (
          <section className="bg-white rounded-2xl border-2 border-red-300 p-6 text-center space-y-4 shadow-sm no-print">
            <div className="w-12 h-12 rounded-full bg-red-100 text-red-700 flex items-center justify-center mx-auto">
              <RotateCcw className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-extrabold text-red-900">
                Score: {result.percentage}% ({result.rawCorrect}/{result.totalQuestions}) — Try Again
              </h2>
              <p className="text-sm text-slate-600 max-w-lg mx-auto">
                Students who score 40% or above earn an official BC Enterprise Gold Certificate.
                Review the corrections below and try another fresh shuffled set!
              </p>
            </div>
            <button
              type="button"
              onClick={onTryAgain}
              className="min-h-[50px] px-7 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-base inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-5 h-5" aria-hidden="true" />
              <span>Try Again</span>
            </button>
          </section>
        )}

        {/* Official Result Slip */}
        <section
          aria-label="Exam Result Slip"
          className="bg-white rounded-2xl border-2 border-emerald-800 shadow-lg overflow-hidden no-print"
        >
          <div className="bg-emerald-800 text-white px-5 sm:px-8 py-6 text-center space-y-1">
            <p className="text-xs sm:text-sm font-semibold text-emerald-200 tracking-wide">
              BC ENTERPRISE TUTORIAL CENTER
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              {result.examType} PRACTICE RESULT SLIP ({result.level.toUpperCase()})
            </h1>
            <p className="text-xs text-emerald-200 font-mono">
              Slip Ref: {result.resultId.slice(0, 8).toUpperCase()}
            </p>
          </div>

          <div className="p-5 sm:p-8 space-y-6">
            {/* Candidate Details */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-emerald-50/70 border border-emerald-100 text-sm">
              <div className="flex items-center gap-2.5">
                <User className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <div>
                  <div className="text-xs text-slate-500 font-medium">Candidate Name</div>
                  <div className="font-bold text-slate-900">{result.studentName}</div>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <div>
                  <div className="text-xs text-slate-500 font-medium">Phone Number</div>
                  <div className="font-bold text-slate-900 tabular-nums">{result.studentPhone}</div>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <Calendar className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <div>
                  <div className="text-xs text-slate-500 font-medium">Exam Date</div>
                  <div className="font-bold text-slate-900 tabular-nums">{formattedDate}</div>
                </div>
              </div>
            </div>

            {/* 4 Subjects Score Breakdown */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="bg-slate-50 px-4 sm:px-6 py-3 border-b border-slate-200 flex items-center justify-between text-xs font-bold text-slate-600">
                <span>SUBJECT</span>
                <span>SCORE (/100)</span>
              </div>
              <div className="divide-y divide-slate-200">
                {result.subjectScores.map((subj) => (
                  <div
                    key={subj.subject}
                    className="px-4 sm:px-6 py-4 flex items-center justify-between gap-4"
                  >
                    <div>
                      <div className="font-bold text-slate-900 text-base sm:text-lg">
                        {subj.subject}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        Correct Answers: {subj.correct} / {subj.total}
                      </div>
                    </div>
                    <div className="text-right font-mono font-extrabold text-xl sm:text-2xl text-emerald-800 tabular-nums">
                      {subj.score}
                      <span className="text-sm font-semibold text-slate-400"> / 100</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Total Score Banner */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-emerald-900 text-white rounded-2xl p-6 text-center space-y-1">
                <div className="text-xs sm:text-sm font-semibold text-emerald-200 tracking-wide">
                  TOTAL AGGREGATE SCORE
                </div>
                <div className="text-4xl font-extrabold font-mono tabular-nums">
                  {result.totalScore} <span className="text-2xl text-emerald-300">/ 400</span>
                </div>
              </div>
              <div className="bg-emerald-800 text-white rounded-2xl p-6 text-center space-y-1">
                <div className="text-xs sm:text-sm font-semibold text-emerald-200 tracking-wide">
                  RAW SCORE &amp; GRADE
                </div>
                <div className="text-3xl sm:text-4xl font-extrabold font-mono tabular-nums">
                  {result.rawCorrect}/{result.totalQuestions}{' '}
                  <span className="text-amber-300">({result.percentage}%)</span>
                </div>
                <div className="text-sm font-bold text-emerald-100">{result.grade}</div>
              </div>
            </div>

            <div className={`rounded-xl border-2 p-4 text-center ${remarkTone}`}>
              <div className="flex items-center justify-center gap-2 font-extrabold text-base sm:text-lg">
                <Award className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>{result.remark}</span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <a
                href={whatsappText}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[52px] px-5 py-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-base flex items-center justify-center gap-2.5 transition-colors"
              >
                <Share2 className="w-5 h-5" aria-hidden="true" />
                <span>Share Result on WhatsApp</span>
              </a>

              {onViewScores && (
                <button
                  type="button"
                  onClick={onViewScores}
                  className="min-h-[52px] px-5 py-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-900 font-bold text-base flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <span>View All Scores</span>
                </button>
              )}

              <button
                type="button"
                onClick={onTryAgain}
                className="min-h-[52px] px-5 py-3.5 rounded-xl bg-emerald-950 hover:bg-slate-900 text-white font-bold text-base flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-5 h-5" aria-hidden="true" />
                <span>Try Again</span>
              </button>
            </div>
          </div>
        </section>

        {/* Full Questions, Correct Answers, Explanations & Teacher Corrections Review */}
        <section className="bg-white rounded-2xl border border-emerald-200 shadow-sm p-5 sm:p-8 space-y-6 no-print">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-emerald-950">
                Questions, Answers &amp; Explanations
              </h2>
              <p className="text-sm text-slate-600 mt-1 tabular-nums">
                {correctCount} Correct · {wrongCount} Wrong · {unansweredCount} Unanswered
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSubjectFilter('ALL')}
                className={`px-3.5 py-2 min-h-[40px] rounded-lg text-xs sm:text-sm font-semibold border cursor-pointer transition-colors ${
                  subjectFilter === 'ALL'
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50'
                }`}
              >
                All Subjects ({review.length})
              </button>
              {result.subjects.map((subj) => (
                <button
                  key={subj}
                  type="button"
                  onClick={() => setSubjectFilter(subj)}
                  className={`px-3.5 py-2 min-h-[40px] rounded-lg text-xs sm:text-sm font-semibold border cursor-pointer transition-colors ${
                    subjectFilter === subj
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50'
                  }`}
                >
                  {subj}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'all', label: `All (${review.length})` },
                  { id: 'correct', label: `Correct (${correctCount})` },
                  { id: 'wrong', label: `Wrong (${wrongCount})` },
                  { id: 'unanswered', label: `Unanswered (${unansweredCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    statusFilter === tab.id
                      ? 'bg-emerald-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredReview.length === 0 ? (
            <div className="text-center py-10 text-slate-500 text-sm">
              No questions match this filter.
            </div>
          ) : (
            <div className="space-y-5">
              {filteredReview.map((item) => {
                const optionList: Array<{ key: AnswerOption; text: string }> = [
                  { key: 'A', text: item.optionA },
                  { key: 'B', text: item.optionB },
                  { key: 'C', text: item.optionC },
                  { key: 'D', text: item.optionD },
                ];

                return (
                  <article
                    key={item.id}
                    className="rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4 bg-white"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-bold text-emerald-950">
                        <span className="font-mono tabular-nums">Question {item.number}</span>
                        <span aria-hidden="true" className="mx-2 text-slate-300">·</span>
                        <span className="text-emerald-700">{item.subject}</span>
                      </div>

                      {item.isCorrect ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          <span>Correct</span>
                        </span>
                      ) : item.studentAnswer === null ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-500">
                          <MinusCircle className="w-4 h-4" aria-hidden="true" />
                          <span>Not Answered</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-red-600">
                          <XCircle className="w-4 h-4" aria-hidden="true" />
                          <span>Incorrect (You picked {item.studentAnswer})</span>
                        </span>
                      )}
                    </div>

                    <p className="text-sm sm:text-base font-semibold text-slate-900 leading-relaxed whitespace-pre-line">
                      {item.question}
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {optionList.map((opt) => {
                        const isCorrectOpt = opt.key === item.correctAnswer;
                        const isStudentPick = opt.key === item.studentAnswer;

                        let style = 'border-slate-200 bg-slate-50 text-slate-700';
                        if (isCorrectOpt) {
                          style = 'border-emerald-500 bg-emerald-50 text-emerald-950 font-semibold';
                        } else if (isStudentPick && !isCorrectOpt) {
                          style = 'border-red-400 bg-red-50 text-red-900';
                        }

                        return (
                          <div
                            key={opt.key}
                            className={`px-3.5 py-2.5 rounded-lg border text-sm flex items-start gap-2 ${style}`}
                          >
                            <span className="font-mono font-bold shrink-0">{opt.key}.</span>
                            <span className="flex-1">{opt.text}</span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="rounded-lg bg-emerald-50/70 border border-emerald-200 p-3.5 text-sm text-slate-800">
                      <span className="font-bold text-emerald-900">
                        Correct Answer ({item.correctAnswer}):{' '}
                      </span>
                      <span>{item.explanation}</span>
                    </div>

                    {item.teacherNote && (
                      <div className="rounded-lg bg-amber-50 border border-amber-300 p-3.5 text-sm text-amber-950 flex items-start gap-2">
                        <MessageSquare className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                        <div>
                          <span className="font-extrabold">Teacher Correction Note: </span>
                          <span>{item.teacherNote}</span>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
