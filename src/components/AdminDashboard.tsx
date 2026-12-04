import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  PlusCircle,
  Upload,
  ListChecks,
  Users,
  Trophy,
  LogOut,
  Pencil,
  Trash2,
  Download,
  Lock,
  Search,
  CheckCircle2,
  AlertCircle,
  Video,
  MessageSquare,
  X,
  Send,
} from 'lucide-react';
import {
  ALL_SUBJECTS,
  DIFFICULTY_LEVELS,
  type AdminQuestion,
  type AnswerOption,
  type DifficultyLevel,
  type ExamResult,
  type QuestionExamType,
  type QuestionReviewItem,
} from '../types';
import {
  bootstrapAdmin,
  bulkCreateAdminQuestions,
  createAdminQuestion,
  deleteAdminQuestion,
  fetchAdminQuestions,
  fetchAdminResultDetail,
  fetchAdminResults,
  fetchAdminStatus,
  loginAdmin,
  logoutAdmin,
  pushNoteToLiveClass,
  saveAdminCorrection,
  updateAdminQuestion,
} from '../api';
import { LiveClassAdmin } from './LiveClassAdmin';

interface AdminDashboardProps {
  token: string | null;
  onTokenChange: (token: string | null) => void;
  onQuestionsUpdated: () => void;
}

type AdminTab = 'live_class' | 'results' | 'leaderboard' | 'add' | 'bulk' | 'manage';

interface ParsedBulkItem {
  subject: string;
  examType: QuestionExamType;
  level: DifficultyLevel;
  question: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctAnswer: AnswerOption;
  explanation: string;
}

function parseBulkText(
  raw: string,
  defaultSubject: string,
  defaultExamType: QuestionExamType,
  defaultLevel: DifficultyLevel
): {
  items: ParsedBulkItem[];
  error: string | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { items: [], error: null };

  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as Array<Record<string, unknown>>;
      if (!Array.isArray(parsed)) {
        return { items: [], error: 'JSON must be an array of question objects.' };
      }
      const items: ParsedBulkItem[] = [];
      for (let i = 0; i < parsed.length; i++) {
        const obj = parsed[i];
        const subj =
          typeof obj.subject === 'string' && obj.subject.trim()
            ? obj.subject.trim()
            : defaultSubject;
        const ans = String(obj.correctAnswer || '').trim().toUpperCase();
        if (
          !obj.question ||
          !obj.optionA ||
          !obj.optionB ||
          !obj.optionC ||
          !obj.optionD ||
          !['A', 'B', 'C', 'D'].includes(ans)
        ) {
          return {
            items: [],
            error: `JSON item #${i + 1} is missing required fields (question, optionA-D, correctAnswer A-D).`,
          };
        }
        items.push({
          subject: subj,
          examType:
            obj.examType === 'JAMB' || obj.examType === 'WAEC' || obj.examType === 'BOTH'
              ? obj.examType
              : defaultExamType,
          level: (DIFFICULTY_LEVELS as readonly string[]).includes(String(obj.level))
            ? (obj.level as DifficultyLevel)
            : defaultLevel,
          question: String(obj.question).trim(),
          optionA: String(obj.optionA).trim(),
          optionB: String(obj.optionB).trim(),
          optionC: String(obj.optionC).trim(),
          optionD: String(obj.optionD).trim(),
          correctAnswer: ans as AnswerOption,
          explanation: String(obj.explanation || 'No explanation provided.').trim(),
        });
      }
      return { items, error: null };
    } catch {
      return { items: [], error: 'Invalid JSON syntax.' };
    }
  }

  const blocks = trimmed.split(/\n\s*\n+/);
  const items: ParsedBulkItem[] = [];

  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const lines = blocks[bIdx]
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    let subject = defaultSubject;
    let question = '';
    let optionA = '';
    let optionB = '';
    let optionC = '';
    let optionD = '';
    let correctAnswer = '';
    let explanation = '';

    for (const line of lines) {
      if (/^SUB(JECT)?\s*:/i.test(line)) {
        subject = line.replace(/^SUB(JECT)?\s*:/i, '').trim();
      } else if (/^Q(\d+)?\s*[:.)]/i.test(line)) {
        question = line.replace(/^Q(\d+)?\s*[:.)]/i, '').trim();
      } else if (/^A\s*[:.)]/i.test(line)) {
        optionA = line.replace(/^A\s*[:.)]/i, '').trim();
      } else if (/^B\s*[:.)]/i.test(line)) {
        optionB = line.replace(/^B\s*[:.)]/i, '').trim();
      } else if (/^C\s*[:.)]/i.test(line)) {
        optionC = line.replace(/^C\s*[:.)]/i, '').trim();
      } else if (/^D\s*[:.)]/i.test(line)) {
        optionD = line.replace(/^D\s*[:.)]/i, '').trim();
      } else if (/^(ANS(WER)?|CORRECT)\s*:/i.test(line)) {
        correctAnswer = line.replace(/^(ANS(WER)?|CORRECT)\s*:/i, '').trim().toUpperCase();
      } else if (/^EXP(LANATION)?\s*:/i.test(line)) {
        explanation = line.replace(/^EXP(LANATION)?\s*:/i, '').trim();
      } else if (!question) {
        question = line;
      }
    }

    if (
      !question ||
      !optionA ||
      !optionB ||
      !optionC ||
      !optionD ||
      !['A', 'B', 'C', 'D'].includes(correctAnswer)
    ) {
      return {
        items: [],
        error: `Block #${bIdx + 1} is incomplete. Each block needs Q:, A:, B:, C:, D:, and ANS: A/B/C/D.`,
      };
    }

    items.push({
      subject,
      examType: defaultExamType,
      level: defaultLevel,
      question,
      optionA,
      optionB,
      optionC,
      optionD,
      correctAnswer: correctAnswer as AnswerOption,
      explanation: explanation || 'No explanation provided.',
    });
  }

  return { items, error: null };
}

const SAMPLE_BULK_TEMPLATE = `Q: If log_2(x - 1) + log_2(x + 3) = 5, find the positive value of x.
A: 5
B: 7
C: 4
D: 8
ANS: A
EXP: log_2[(x-1)(x+3)] = 5 => x^2 + 2x - 3 = 32 => x^2 + 2x - 35 = 0 => (x+7)(x-5) = 0 => x = 5.`;

export function AdminDashboard({
  token,
  onTokenChange,
  onQuestionsUpdated,
}: AdminDashboardProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [bootstrapNeeded, setBootstrapNeeded] = useState(false);
  const [authUsername, setAuthUsername] = useState('admin');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('live_class');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [activeClassCode, setActiveClassCode] = useState<string | null>(null);

  // Single Question Form State
  const [subject, setSubject] = useState<string>('Use of English');
  const [examType, setExamType] = useState<QuestionExamType>('BOTH');
  const [level, setLevel] = useState<DifficultyLevel>('Advance');
  const [questionText, setQuestionText] = useState('');
  const [optionA, setOptionA] = useState('');
  const [optionB, setOptionB] = useState('');
  const [optionC, setOptionC] = useState('');
  const [optionD, setOptionD] = useState('');
  const [correctAnswer, setCorrectAnswer] = useState<AnswerOption>('A');
  const [explanation, setExplanation] = useState('');
  const [savingSingle, setSavingSingle] = useState(false);

  // Bulk Import State
  const [bulkSubject, setBulkSubject] = useState<string>('Mathematics');
  const [bulkExamType, setBulkExamType] = useState<QuestionExamType>('BOTH');
  const [bulkLevel, setBulkLevel] = useState<DifficultyLevel>('Advance');
  const [bulkRaw, setBulkRaw] = useState('');
  const [savingBulk, setSavingBulk] = useState(false);

  // Manage Questions State
  const [questions, setQuestions] = useState<AdminQuestion[]>([]);
  const [questionCounts, setQuestionCounts] = useState<Record<string, number>>({});
  const [totalQuestions, setTotalQuestions] = useState(0);
  const [manageSubject, setManageSubject] = useState<string>('ALL');
  const [manageLevel, setManageLevel] = useState<string>('ALL');
  const [manageSearch, setManageSearch] = useState('');
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<AdminQuestion | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Results, Monitor & Teacher Corrections State
  const [results, setResults] = useState<ExamResult[]>([]);
  const [leaderboard, setLeaderboard] = useState<Array<ExamResult & { rank: number }>>([]);
  const [loadingResults, setLoadingResults] = useState(false);
  const [resultSearch, setResultSearch] = useState('');

  const [inspectingResult, setInspectingResult] = useState<{
    result: ExamResult;
    review: QuestionReviewItem[];
  } | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const [onlyWrongReview, setOnlyWrongReview] = useState(true);

  useEffect(() => {
    let active = true;
    fetchAdminStatus(token)
      .then((res) => {
        if (!active) return;
        setBootstrapNeeded(res.bootstrapNeeded);
        if (!res.authenticated && token) {
          onTokenChange(null);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, onTokenChange]);

  const loadQuestions = useCallback(async () => {
    if (!token) return;
    setLoadingQuestions(true);
    try {
      const data = await fetchAdminQuestions(token, manageSubject, manageSearch, manageLevel);
      setQuestions(data.questions);
      setQuestionCounts(data.counts);
      setTotalQuestions(data.total);
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load questions.',
      });
    } finally {
      setLoadingQuestions(false);
    }
  }, [token, manageSubject, manageSearch, manageLevel]);

  const loadResults = useCallback(async () => {
    if (!token) return;
    setLoadingResults(true);
    try {
      const data = await fetchAdminResults(token);
      setResults(data.results);
      setLeaderboard(data.leaderboard);
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load student results.',
      });
    } finally {
      setLoadingResults(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    if (activeTab === 'manage') {
      void loadQuestions();
    } else if (activeTab === 'results' || activeTab === 'leaderboard') {
      void loadResults();
    }
  }, [token, activeTab, loadQuestions, loadResults]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const res = bootstrapNeeded
        ? await bootstrapAdmin({ username: authUsername.trim(), password: authPassword })
        : await loginAdmin({ username: authUsername.trim(), password: authPassword });
      onTokenChange(res.token);
      setAuthPassword('');
      setBootstrapNeeded(false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      await logoutAdmin(token).catch(() => {});
    }
    onTokenChange(null);
  };

  const handleAddSingle = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setToast(null);
    setSavingSingle(true);
    try {
      await createAdminQuestion(token, {
        subject,
        examType,
        level,
        question: questionText.trim(),
        optionA: optionA.trim(),
        optionB: optionB.trim(),
        optionC: optionC.trim(),
        optionD: optionD.trim(),
        correctAnswer,
        explanation: explanation.trim(),
      });
      setQuestionText('');
      setOptionA('');
      setOptionB('');
      setOptionC('');
      setOptionD('');
      setExplanation('');
      setCorrectAnswer('A');
      setToast({
        type: 'success',
        text: `Question added to ${subject} (${examType} · ${level}).`,
      });
      onQuestionsUpdated();
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not add question.',
      });
    } finally {
      setSavingSingle(false);
    }
  };

  const parsedBulk = useMemo(
    () => parseBulkText(bulkRaw, bulkSubject, bulkExamType, bulkLevel),
    [bulkRaw, bulkSubject, bulkExamType, bulkLevel]
  );

  const handleBulkImport = async () => {
    if (!token || parsedBulk.items.length === 0 || parsedBulk.error) return;
    setToast(null);
    setSavingBulk(true);
    try {
      const res = await bulkCreateAdminQuestions(token, parsedBulk.items);
      setBulkRaw('');
      setToast({
        type: 'success',
        text: `Imported ${res.addedCount} questions successfully.`,
      });
      onQuestionsUpdated();
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Bulk import failed.',
      });
    } finally {
      setSavingBulk(false);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !editingQuestion) return;
    try {
      await updateAdminQuestion(token, editingQuestion.id, {
        subject: editingQuestion.subject,
        examType: editingQuestion.examType,
        level: editingQuestion.level,
        question: editingQuestion.question,
        optionA: editingQuestion.optionA,
        optionB: editingQuestion.optionB,
        optionC: editingQuestion.optionC,
        optionD: editingQuestion.optionD,
        correctAnswer: editingQuestion.correctAnswer,
        explanation: editingQuestion.explanation,
      });
      setEditingQuestion(null);
      setToast({ type: 'success', text: 'Question updated.' });
      await loadQuestions();
      onQuestionsUpdated();
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update question.',
      });
    }
  };

  const handleDeleteConfirm = async (id: string) => {
    if (!token) return;
    try {
      await deleteAdminQuestion(token, id);
      setDeletingId(null);
      setToast({ type: 'success', text: 'Question deleted.' });
      await loadQuestions();
      onQuestionsUpdated();
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete question.',
      });
    }
  };

  const openCorrectionInspector = async (resultId: string) => {
    if (!token) return;
    setLoadingDetail(true);
    try {
      const data = await fetchAdminResultDetail(token, resultId);
      setInspectingResult(data);
      const drafts: Record<string, string> = {};
      for (const item of data.review) {
        drafts[item.id] = item.teacherNote || '';
      }
      setNoteDrafts(drafts);
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not load student attempt details.',
      });
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleSaveCorrection = async (questionId: string) => {
    if (!token || !inspectingResult) return;
    const note = (noteDrafts[questionId] || '').trim();
    setSavingNoteId(questionId);
    try {
      await saveAdminCorrection(token, inspectingResult.result.resultId, questionId, note);
      setInspectingResult((prev) =>
        prev
          ? {
              ...prev,
              review: prev.review.map((r) =>
                r.id === questionId ? { ...r, teacherNote: note } : r
              ),
            }
          : prev
      );
      setToast({ type: 'success', text: 'Correction saved for student.' });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save correction.',
      });
    } finally {
      setSavingNoteId(null);
    }
  };

  const handlePushToLiveClass = async (item: QuestionReviewItem) => {
    if (!token || !activeClassCode) return;
    const extraNote = (noteDrafts[item.id] || '').trim();
    const body = [
      `Q: ${item.question}`,
      `Correct Answer (${item.correctAnswer}): ${item.explanation}`,
      extraNote ? `Teacher Note: ${extraNote}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
    try {
      await pushNoteToLiveClass(token, {
        classCode: activeClassCode,
        title: `Correction (${item.subject} · ${inspectingResult?.result.studentName})`,
        text: body,
      });
      setToast({
        type: 'success',
        text: `Correction pushed to Live Class ${activeClassCode}!`,
      });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not push to live class.',
      });
    }
  };

  const filteredResults = useMemo(() => {
    const q = resultSearch.trim().toLowerCase();
    if (!q) return results;
    return results.filter(
      (r) =>
        r.studentName.toLowerCase().includes(q) ||
        r.studentPhone.toLowerCase().includes(q) ||
        r.examType.toLowerCase().includes(q) ||
        r.level.toLowerCase().includes(q)
    );
  }, [results, resultSearch]);

  const downloadResultsCsv = () => {
    const headers = [
      'Date',
      'Track',
      'Level',
      'Name',
      'Phone',
      'Raw Correct',
      'Total Questions',
      'Percentage',
      'Grade',
      'Total / 400',
      'Remark',
    ];
    const rows = filteredResults.map((r) => [
      new Date(r.createdAt).toISOString(),
      r.examType,
      r.level,
      r.studentName,
      r.studentPhone,
      String(r.rawCorrect),
      String(r.totalQuestions),
      `${r.percentage}%`,
      r.grade,
      String(r.totalScore),
      r.remark,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bc-enterprise-results.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (statusLoading) {
    return (
      <main className="min-h-[calc(100vh-4rem)] bg-emerald-50/40 flex items-center justify-center p-6">
        <p className="text-sm font-semibold text-slate-600">Checking admin access...</p>
      </main>
    );
  }

  if (!token) {
    return (
      <main className="min-h-[calc(100vh-4rem)] bg-emerald-50/40 flex items-center justify-center p-4">
        <form
          onSubmit={handleAuthSubmit}
          className="w-full max-w-md bg-white rounded-2xl border-2 border-emerald-700 shadow-lg p-6 sm:p-8 space-y-5"
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-emerald-950">
                {bootstrapNeeded ? 'Set Teacher / Admin Password' : 'Teacher & Admin Login'}
              </h1>
              <p className="text-xs text-slate-600 mt-0.5">
                {bootstrapNeeded
                  ? 'First-time setup: set your staff password to lock Teaching Class & Monitor.'
                  : 'Only authorized BC Enterprise teachers & admins can start live classes or edit questions.'}
              </p>
            </div>
          </div>

          {authError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-medium"
            >
              {authError}
            </div>
          )}

          <div>
            <label htmlFor="admin-user" className="block text-sm font-semibold text-slate-800 mb-1">
              Username
            </label>
            <input
              id="admin-user"
              type="text"
              required
              value={authUsername}
              onChange={(e) => setAuthUsername(e.target.value)}
              className="w-full min-h-[48px] px-4 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-600 text-base"
            />
          </div>

          <div>
            <label htmlFor="admin-pass" className="block text-sm font-semibold text-slate-800 mb-1">
              Password
            </label>
            <input
              id="admin-pass"
              type="password"
              required
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
              placeholder={bootstrapNeeded ? 'Enter new admin password' : 'Enter admin password'}
              className="w-full min-h-[48px] px-4 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-600 text-base"
            />
          </div>

          <button
            type="submit"
            disabled={authSubmitting}
            className="w-full min-h-[50px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-base cursor-pointer"
          >
            {authSubmitting
              ? 'Verifying...'
              : bootstrapNeeded
                ? 'Save Password & Enter Console'
                : 'Sign In as Teacher / Admin'}
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-emerald-50/40 py-6 sm:py-8">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 space-y-6">
        {/* Admin Header */}
        <div className="bg-emerald-900 text-white rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-emerald-200">
              BC ENTERPRISE TEACHER &amp; ADMIN CONSOLE
            </p>
            <h1 className="text-xl sm:text-2xl font-extrabold">
              Live Teaching Class, Student Monitor &amp; Question Bank
            </h1>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-700 border border-emerald-600 text-sm font-semibold flex items-center gap-2 self-start sm:self-auto cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'live_class', label: 'Teaching Live Class', icon: Video },
              { id: 'results', label: 'Monitor & Corrections', icon: Users },
              { id: 'leaderboard', label: 'Leaderboard (Top 10)', icon: Trophy },
              { id: 'add', label: 'Add Question', icon: PlusCircle },
              { id: 'bulk', label: 'Add Many Questions', icon: Upload },
              { id: 'manage', label: 'Question Bank', icon: ListChecks },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setToast(null);
                  setActiveTab(tab.id);
                }}
                className={`min-h-[46px] px-4 py-2.5 rounded-xl font-bold text-sm flex items-center gap-2 border cursor-pointer transition-colors ${
                  active
                    ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-emerald-50 hover:text-emerald-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {toast && (
          <div
            role="status"
            className={`p-4 rounded-xl border flex items-center gap-2.5 text-sm font-semibold ${
              toast.type === 'success'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
            )}
            <span>{toast.text}</span>
          </div>
        )}

        {/* TAB: LIVE TEACHING CLASS */}
        {activeTab === 'live_class' && (
          <LiveClassAdmin token={token} onActiveCodeChange={setActiveClassCode} />
        )}

        {/* TAB: MONITOR STUDENTS & SOLVE CORRECTIONS */}
        {activeTab === 'results' && (
          <div className="bg-white rounded-2xl border border-emerald-200 p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-emerald-950">
                  Student Monitor &amp; Exam Corrections ({results.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  View every candidate&apos;s score, percentage, and click Solve / Corrections to
                  write feedback or teach mistakes in Live Class.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="search"
                  value={resultSearch}
                  onChange={(e) => setResultSearch(e.target.value)}
                  placeholder="Search name, phone, level..."
                  className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm"
                />
                <button
                  type="button"
                  onClick={downloadResultsCsv}
                  disabled={filteredResults.length === 0}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Download CSV</span>
                </button>
              </div>
            </div>

            {loadingResults ? (
              <div className="py-10 text-center text-sm text-slate-500">Loading results...</div>
            ) : filteredResults.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                No student results recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-bold text-slate-500">
                      <th className="py-3 pr-4">Student</th>
                      <th className="py-3 pr-4">Track &amp; Level</th>
                      <th className="py-3 pr-4">Subjects (/100)</th>
                      <th className="py-3 pr-4 text-right">Score &amp; %</th>
                      <th className="py-3 pr-4 text-right">Date</th>
                      <th className="py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredResults.map((r) => (
                      <tr key={r.resultId}>
                        <td className="py-3.5 pr-4">
                          <div className="font-bold text-slate-900">{r.studentName}</div>
                          <div className="text-xs font-mono text-slate-500 tabular-nums">
                            {r.studentPhone}
                          </div>
                        </td>
                        <td className="py-3.5 pr-4 text-xs font-semibold text-emerald-900">
                          {r.examType} · {r.level}
                        </td>
                        <td className="py-3.5 pr-4 text-xs text-slate-600">
                          {r.subjectScores.map((s) => `${s.subject}: ${s.score}/100`).join(' · ')}
                        </td>
                        <td className="py-3.5 pr-4 text-right font-mono font-extrabold text-emerald-800 tabular-nums whitespace-nowrap">
                          {r.totalScore}/400 ({r.percentage}%)
                        </td>
                        <td className="py-3.5 pr-4 text-right text-xs text-slate-500 tabular-nums whitespace-nowrap">
                          {new Date(r.createdAt).toLocaleDateString('en-NG', {
                            dateStyle: 'medium',
                          })}
                        </td>
                        <td className="py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            disabled={loadingDetail}
                            onClick={() => openCorrectionInspector(r.resultId)}
                            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Solve / Corrections</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB: LEADERBOARD TOP 10 */}
        {activeTab === 'leaderboard' && (
          <div className="bg-white rounded-2xl border border-emerald-200 p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-emerald-950">
                Top 10 Highest Student Scores
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Includes full candidate contact details and difficulty level.
              </p>
            </div>

            {loadingResults ? (
              <div className="py-10 text-center text-sm text-slate-500">Loading leaderboard...</div>
            ) : leaderboard.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                No exam results recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {leaderboard.map((entry) => (
                  <div
                    key={entry.resultId}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3">
                      <span className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-900 font-mono font-extrabold text-sm flex items-center justify-center shrink-0 tabular-nums">
                        #{entry.rank}
                      </span>
                      <div>
                        <div className="font-bold text-slate-900">
                          {entry.studentName}{' '}
                          <span className="text-xs font-mono font-normal text-slate-500 tabular-nums">
                            ({entry.studentPhone}) · {entry.examType} · {entry.level}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          {entry.subjectScores
                            .map((s) => `${s.subject}: ${s.score}/100`)
                            .join(' · ')}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      <span className="text-xs text-slate-500 tabular-nums">
                        {entry.percentage}% ({entry.grade})
                      </span>
                      <span className="font-mono font-extrabold text-xl text-emerald-800 tabular-nums">
                        {entry.totalScore} / 400
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB: ADD SINGLE QUESTION */}
        {activeTab === 'add' && (
          <form
            onSubmit={handleAddSingle}
            className="bg-white rounded-2xl border border-emerald-200 p-5 sm:p-8 space-y-5 max-w-3xl"
          >
            <h2 className="text-lg sm:text-xl font-bold text-emerald-950">
              Add New JAMB / WAEC Question
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="lg:col-span-2">
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  Subject
                </label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 bg-white text-base font-medium"
                >
                  {ALL_SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  Syllabus Track
                </label>
                <select
                  value={examType}
                  onChange={(e) => setExamType(e.target.value as QuestionExamType)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm font-bold"
                >
                  <option value="BOTH">JAMB &amp; WAEC</option>
                  <option value="JAMB">JAMB Only</option>
                  <option value="WAEC">WAEC Only</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  Difficulty Level
                </label>
                <select
                  value={level}
                  onChange={(e) => setLevel(e.target.value as DifficultyLevel)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm font-bold"
                >
                  {DIFFICULTY_LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                Question Text
              </label>
              <textarea
                required
                rows={3}
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                placeholder="Type the exam question here..."
                className="w-full p-3.5 rounded-xl border border-slate-300 text-base"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  Option A
                </label>
                <input
                  type="text"
                  required
                  value={optionA}
                  onChange={(e) => setOptionA(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-base"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  Option B
                </label>
                <input
                  type="text"
                  required
                  value={optionB}
                  onChange={(e) => setOptionB(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-base"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  Option C
                </label>
                <input
                  type="text"
                  required
                  value={optionC}
                  onChange={(e) => setOptionC(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-base"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  Option D
                </label>
                <input
                  type="text"
                  required
                  value={optionD}
                  onChange={(e) => setOptionD(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-base"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  Correct Answer
                </label>
                <select
                  value={correctAnswer}
                  onChange={(e) => setCorrectAnswer(e.target.value as AnswerOption)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 bg-white text-base font-bold"
                >
                  <option value="A">Option A</option>
                  <option value="B">Option B</option>
                  <option value="C">Option C</option>
                  <option value="D">Option D</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  Explanation (shown immediately &amp; on Review)
                </label>
                <input
                  type="text"
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                  placeholder="Step-by-step reason why the correct answer is right..."
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-base"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingSingle}
              className="min-h-[50px] px-7 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-base cursor-pointer"
            >
              {savingSingle ? 'Saving Question...' : 'Save Question'}
            </button>
          </form>
        )}

        {/* TAB: ADD MANY QUESTIONS */}
        {activeTab === 'bulk' && (
          <div className="bg-white rounded-2xl border border-emerald-200 p-5 sm:p-8 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-emerald-950">
                  Add Many Questions at Once
                </h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  Paste blocks separated by a blank line (Q:, A:, B:, C:, D:, ANS:, EXP:) or a JSON
                  array.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBulkRaw(SAMPLE_BULK_TEMPLATE)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-semibold text-xs whitespace-nowrap cursor-pointer"
              >
                Load Sample Format
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-3xl">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  Default Subject
                </label>
                <select
                  value={bulkSubject}
                  onChange={(e) => setBulkSubject(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 bg-white font-medium"
                >
                  {ALL_SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  Default Exam Track
                </label>
                <select
                  value={bulkExamType}
                  onChange={(e) => setBulkExamType(e.target.value as QuestionExamType)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 bg-white font-medium"
                >
                  <option value="BOTH">JAMB &amp; WAEC</option>
                  <option value="JAMB">JAMB</option>
                  <option value="WAEC">WAEC</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  Default Level
                </label>
                <select
                  value={bulkLevel}
                  onChange={(e) => setBulkLevel(e.target.value as DifficultyLevel)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 bg-white font-medium"
                >
                  {DIFFICULTY_LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <textarea
              rows={10}
              value={bulkRaw}
              onChange={(e) => setBulkRaw(e.target.value)}
              placeholder={SAMPLE_BULK_TEMPLATE}
              className="w-full p-4 rounded-xl border border-slate-300 font-mono text-sm leading-relaxed"
            />

            {parsedBulk.error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-medium">
                {parsedBulk.error}
              </div>
            )}

            {parsedBulk.items.length > 0 && !parsedBulk.error && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-semibold">
                Ready to import {parsedBulk.items.length} valid question
                {parsedBulk.items.length === 1 ? '' : 's'}.
              </div>
            )}

            <button
              type="button"
              disabled={savingBulk || parsedBulk.items.length === 0 || Boolean(parsedBulk.error)}
              onClick={handleBulkImport}
              className="min-h-[50px] px-7 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold text-base cursor-pointer"
            >
              {savingBulk
                ? 'Importing Questions...'
                : `Import ${parsedBulk.items.length || ''} Questions`}
            </button>
          </div>
        )}

        {/* TAB: MANAGE QUESTION BANK */}
        {activeTab === 'manage' && (
          <div className="bg-white rounded-2xl border border-emerald-200 p-5 sm:p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-emerald-950">
                  Manage Question Bank ({totalQuestions} total)
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Search, filter by subject or level, edit, or delete saved questions.
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <select
                  value={manageSubject}
                  onChange={(e) => setManageSubject(e.target.value)}
                  className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold"
                >
                  <option value="ALL">All Subjects ({totalQuestions})</option>
                  {ALL_SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s} ({questionCounts[s] ?? 0})
                    </option>
                  ))}
                </select>

                <select
                  value={manageLevel}
                  onChange={(e) => setManageLevel(e.target.value)}
                  className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold"
                >
                  <option value="ALL">All Levels</option>
                  {DIFFICULTY_LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>

                <div className="relative">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={manageSearch}
                    onChange={(e) => setManageSearch(e.target.value)}
                    placeholder="Search questions..."
                    className="w-full sm:w-56 min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
            </div>

            {loadingQuestions ? (
              <div className="py-10 text-center text-sm text-slate-500">Loading questions...</div>
            ) : questions.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                No questions found matching your filter.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {questions.slice(0, 100).map((q) => (
                  <div
                    key={q.id}
                    className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                  >
                    <div className="space-y-1.5 flex-1">
                      <div className="text-xs font-bold text-emerald-700">
                        {q.subject} · {q.examType} · {q.level} · Correct: {q.correctAnswer}
                      </div>
                      <div className="text-sm sm:text-base font-semibold text-slate-900">
                        {q.question}
                      </div>
                      <div className="text-xs text-slate-600 grid grid-cols-1 sm:grid-cols-2 gap-1 pt-1">
                        <span>A. {q.optionA}</span>
                        <span>B. {q.optionB}</span>
                        <span>C. {q.optionC}</span>
                        <span>D. {q.optionD}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setEditingQuestion(q)}
                        className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>

                      {deletingId === q.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDeleteConfirm(q.id)}
                            className="min-h-[40px] px-3 py-2 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingId(null)}
                            className="min-h-[40px] px-2.5 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setDeletingId(q.id)}
                          className="min-h-[40px] px-3 py-2 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Student Corrections & Teaching Modal */}
      {inspectingResult && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
        >
          <div className="bg-white rounded-2xl border-2 border-emerald-700 max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl">
            <div className="bg-emerald-900 text-white px-5 py-4 flex items-center justify-between gap-3 rounded-t-xl">
              <div>
                <div className="text-xs font-bold text-emerald-200">
                  SOLVE &amp; CORRECTIONS · {inspectingResult.result.examType} ·{' '}
                  {inspectingResult.result.level}
                </div>
                <h3 className="text-lg font-extrabold">
                  {inspectingResult.result.studentName} —{' '}
                  {inspectingResult.result.rawCorrect}/{inspectingResult.result.totalQuestions} (
                  {inspectingResult.result.percentage}%)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectingResult(null)}
                className="p-2 rounded-lg bg-emerald-800 hover:bg-emerald-700 text-white cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-3 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="inline-flex items-center gap-2 font-bold text-emerald-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyWrongReview}
                  onChange={(e) => setOnlyWrongReview(e.target.checked)}
                />
                <span>Show only missed / unanswered questions</span>
              </label>
              {activeClassCode && (
                <span className="font-bold text-emerald-800">
                  Live Class Active: {activeClassCode} (can push corrections live)
                </span>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              {inspectingResult.review
                .filter((item) => (!onlyWrongReview ? true : !item.isCorrect))
                .map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 p-4 space-y-3 bg-white"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                      <span className="text-emerald-900">
                        Q{item.number} · {item.subject}
                      </span>
                      <span className={item.isCorrect ? 'text-emerald-700' : 'text-red-600'}>
                        Student picked: {item.studentAnswer ?? 'None'} · Correct:{' '}
                        {item.correctAnswer}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 whitespace-pre-line">
                      {item.question}
                    </p>
                    <p className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg">
                      <strong>Solution:</strong> {item.explanation}
                    </p>

                    <div className="space-y-2 pt-1">
                      <textarea
                        rows={2}
                        value={noteDrafts[item.id] ?? ''}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        placeholder="Write teacher correction / step-by-step guidance for this student..."
                        className="w-full p-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={savingNoteId === item.id}
                          onClick={() => handleSaveCorrection(item.id)}
                          className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                        >
                          {savingNoteId === item.id ? 'Saving...' : 'Save Correction Note'}
                        </button>
                        {activeClassCode && (
                          <button
                            type="button"
                            onClick={() => handlePushToLiveClass(item)}
                            className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Send className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Teach in Live Class ({activeClassCode})</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Edit Question Modal */}
      {editingQuestion && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full p-6 space-y-4 shadow-xl my-8"
          >
            <h3 className="text-lg font-bold text-emerald-950">Edit Question</h3>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Subject</label>
                <select
                  value={editingQuestion.subject}
                  onChange={(e) =>
                    setEditingQuestion({ ...editingQuestion, subject: e.target.value })
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm"
                >
                  {ALL_SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Track</label>
                <select
                  value={editingQuestion.examType}
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      examType: e.target.value as QuestionExamType,
                    })
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm"
                >
                  <option value="BOTH">JAMB &amp; WAEC</option>
                  <option value="JAMB">JAMB</option>
                  <option value="WAEC">WAEC</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Level</label>
                <select
                  value={editingQuestion.level}
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      level: e.target.value as DifficultyLevel,
                    })
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm"
                >
                  {DIFFICULTY_LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Question</label>
              <textarea
                rows={3}
                required
                value={editingQuestion.question}
                onChange={(e) =>
                  setEditingQuestion({ ...editingQuestion, question: e.target.value })
                }
                className="w-full p-3 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(['A', 'B', 'C', 'D'] as const).map((optKey) => {
                const field = `option${optKey}` as const;
                return (
                  <div key={optKey}>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Option {optKey}
                    </label>
                    <input
                      type="text"
                      required
                      value={editingQuestion[field]}
                      onChange={(e) =>
                        setEditingQuestion({
                          ...editingQuestion,
                          [field]: e.target.value,
                        })
                      }
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Correct Answer
                </label>
                <select
                  value={editingQuestion.correctAnswer}
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      correctAnswer: e.target.value as AnswerOption,
                    })
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-bold"
                >
                  <option value="A">A</option>
                  <option value="B">B</option>
                  <option value="C">C</option>
                  <option value="D">D</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Explanation
                </label>
                <input
                  type="text"
                  value={editingQuestion.explanation}
                  onChange={(e) =>
                    setEditingQuestion({ ...editingQuestion, explanation: e.target.value })
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
