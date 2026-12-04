import type {
  ActiveExamSession,
  AdminQuestion,
  AnswerFeedback,
  AnswerOption,
  ClassRecord,
  DifficultyLevel,
  ExamResult,
  ExamTrack,
  LeaderboardEntry,
  PublicScoreEntry,
  QuestionExamType,
  QuestionReviewItem,
} from './types';

async function requestJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchSubjects(): Promise<{
  subjects: string[];
  electiveSubjects: string[];
  levels: DifficultyLevel[];
  counts: Record<string, number>;
}> {
  return requestJson('/api/subjects');
}

export async function startExam(payload: {
  studentName: string;
  studentPhone: string;
  examType: ExamTrack;
  level: DifficultyLevel;
  subject2: string;
  subject3: string;
  subject4: string;
}): Promise<ActiveExamSession> {
  return requestJson('/api/exams/start', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function resumeExam(attemptId: string): Promise<
  | ({ submitted: false } & ActiveExamSession)
  | { submitted: true; result: ExamResult; review: QuestionReviewItem[] }
> {
  return requestJson(`/api/exams/${encodeURIComponent(attemptId)}`);
}

export async function submitSingleAnswer(
  attemptId: string,
  questionId: string,
  answer: AnswerOption
): Promise<AnswerFeedback & { questionId: string; answeredCount: number }> {
  return requestJson(`/api/exams/${encodeURIComponent(attemptId)}/answer`, {
    method: 'POST',
    body: JSON.stringify({ questionId, answer }),
  });
}

export async function saveExamAnswers(
  attemptId: string,
  answers: Record<string, AnswerOption>
): Promise<{ ok: boolean; answeredCount: number }> {
  return requestJson(`/api/exams/${encodeURIComponent(attemptId)}/answers`, {
    method: 'PUT',
    body: JSON.stringify({ answers }),
  });
}

export async function submitExam(
  attemptId: string,
  answers: Record<string, AnswerOption>,
  reason?: 'timeout' | 'left_exam' | null
): Promise<{ result: ExamResult; review: QuestionReviewItem[] }> {
  return requestJson(`/api/exams/${encodeURIComponent(attemptId)}/submit`, {
    method: 'POST',
    keepalive: true,
    body: JSON.stringify({ answers, reason: reason ?? null }),
  });
}

export async function fetchExamResult(
  attemptId: string
): Promise<{ result: ExamResult; review: QuestionReviewItem[] }> {
  return requestJson(`/api/exams/${encodeURIComponent(attemptId)}/result`);
}

export async function fetchLeaderboard(): Promise<{
  leaderboard: LeaderboardEntry[];
  scores: PublicScoreEntry[];
  totalCandidates: number;
}> {
  return requestJson('/api/leaderboard');
}

export async function fetchLiveClassInfo(classCode: string): Promise<{
  classId: string;
  classCode: string;
  topic: string;
  subject: string;
  level: DifficultyLevel;
  startedAt: string;
  studentCount: number;
}> {
  return requestJson(`/api/classes/${encodeURIComponent(classCode)}/info`);
}

// Admin API (token held in React memory only)
export async function fetchAdminStatus(token: string | null): Promise<{
  bootstrapNeeded: boolean;
  authenticated: boolean;
  username: string | null;
}> {
  return requestJson('/api/admin/status', {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

export async function bootstrapAdmin(payload: {
  username: string;
  password: string;
}): Promise<{ token: string; username: string }> {
  return requestJson('/api/admin/bootstrap', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function loginAdmin(payload: {
  username: string;
  password: string;
}): Promise<{ token: string; username: string }> {
  return requestJson('/api/admin/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function logoutAdmin(token: string): Promise<void> {
  await requestJson('/api/admin/logout', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function fetchAdminQuestions(
  token: string,
  subject = 'ALL',
  search = '',
  level = 'ALL',
  examType = 'ALL'
): Promise<{
  total: number;
  counts: Record<string, number>;
  questions: AdminQuestion[];
}> {
  const params = new URLSearchParams();
  if (subject) params.set('subject', subject);
  if (level) params.set('level', level);
  if (examType) params.set('examType', examType);
  if (search) params.set('q', search);
  return requestJson(`/api/admin/questions?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function createAdminQuestion(
  token: string,
  payload: {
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
): Promise<{ question: AdminQuestion }> {
  return requestJson('/api/admin/questions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

export async function bulkCreateAdminQuestions(
  token: string,
  questions: Array<{
    subject: string;
    examType?: QuestionExamType;
    level?: DifficultyLevel;
    question: string;
    optionA: string;
    optionB: string;
    optionC: string;
    optionD: string;
    correctAnswer: AnswerOption;
    explanation: string;
  }>
): Promise<{ addedCount: number }> {
  return requestJson('/api/admin/questions/bulk', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ questions }),
  });
}

export async function updateAdminQuestion(
  token: string,
  id: string,
  payload: {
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
): Promise<{ question: AdminQuestion }> {
  return requestJson(`/api/admin/questions/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

export async function deleteAdminQuestion(token: string, id: string): Promise<void> {
  await requestJson(`/api/admin/questions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function fetchAdminResults(token: string): Promise<{
  totalResults: number;
  results: ExamResult[];
  leaderboard: Array<ExamResult & { rank: number }>;
}> {
  return requestJson('/api/admin/results', {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function fetchAdminResultDetail(
  token: string,
  resultId: string
): Promise<{ result: ExamResult; review: QuestionReviewItem[] }> {
  return requestJson(`/api/admin/results/${encodeURIComponent(resultId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function saveAdminCorrection(
  token: string,
  resultId: string,
  questionId: string,
  note: string
): Promise<{ ok: boolean; questionId: string; note: string }> {
  return requestJson(`/api/admin/results/${encodeURIComponent(resultId)}/correction`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ questionId, note }),
  });
}

export async function fetchAdminClasses(token: string): Promise<{
  activeClasses: Array<{
    classId: string;
    classCode: string;
    topic: string;
    subject: string;
    level: DifficultyLevel;
    startedAt: string;
    studentCount: number;
  }>;
  pastClasses: ClassRecord[];
}> {
  return requestJson('/api/admin/classes', {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function pushNoteToLiveClass(
  token: string,
  payload: { classCode: string; title: string; text: string }
): Promise<{ ok: boolean }> {
  return requestJson('/api/admin/classes/push-note', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}
