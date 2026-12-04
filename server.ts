import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {
  ALL_SUBJECTS,
  DIFFICULTY_LEVELS,
  ELECTIVE_SUBJECTS,
  type AnswerOption,
  type DifficultyLevel,
  type ExamTrack,
  type QuestionExamType,
} from './server/seed/types.ts';
import {
  computeJambRemark,
  computePercentageAndGrade,
  loadDb,
  normalizeStudentKey,
  saveDb,
  shuffleArray,
  type ExamAttempt,
  type ExamQuestionSnapshot,
  type ExamResult,
  type StoredQuestion,
  type SubjectScoreBreakdown,
} from './server/store.ts';
import {
  getActiveClassSummary,
  listActiveClassesForTeacher,
  pushNoteToActiveClass,
  setupLiveClassWebSocket,
} from './server/liveClass.ts';

const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const EXAM_DURATION_MS = 30 * 60 * 1000; // 30 minutes
const revokedTokens = new Set<string>();

function isValidOption(val: unknown): val is AnswerOption {
  return val === 'A' || val === 'B' || val === 'C' || val === 'D';
}

function isValidSubject(val: unknown): val is string {
  return typeof val === 'string' && (ALL_SUBJECTS as readonly string[]).includes(val);
}

function isValidElective(val: unknown): val is string {
  return typeof val === 'string' && (ELECTIVE_SUBJECTS as readonly string[]).includes(val);
}

function isValidExamTrack(val: unknown): val is ExamTrack {
  return val === 'JAMB' || val === 'WAEC';
}

function isValidQuestionExamType(val: unknown): val is QuestionExamType {
  return val === 'JAMB' || val === 'WAEC' || val === 'BOTH';
}

function isValidLevel(val: unknown): val is DifficultyLevel {
  return typeof val === 'string' && (DIFFICULTY_LEVELS as readonly string[]).includes(val);
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function safeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function createAdminToken(username: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      u: username,
      exp: Date.now() + TOKEN_TTL_MS,
      jti: crypto.randomUUID(),
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string | undefined): { username: string } | null {
  if (!token || revokedTokens.has(token)) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  if (!safeEqualStrings(sig, expectedSig)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      u?: string;
      exp?: number;
    };
    if (!decoded.u || !decoded.exp || Date.now() > decoded.exp) {
      return null;
    }
    return { username: decoded.u };
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | undefined {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return undefined;
  return auth.slice(7).trim();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const verified = verifyAdminToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Unauthorized. Please log in as admin.' });
    return;
  }
  next();
}

function shuffleQuestionOptions(q: StoredQuestion): {
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctAnswer: AnswerOption;
} {
  const entries: Array<{ originalKey: AnswerOption; text: string }> = [
    { originalKey: 'A', text: q.optionA },
    { originalKey: 'B', text: q.optionB },
    { originalKey: 'C', text: q.optionC },
    { originalKey: 'D', text: q.optionD },
  ];
  const shuffled = shuffleArray(entries);
  const keys: AnswerOption[] = ['A', 'B', 'C', 'D'];
  const correctIdx = shuffled.findIndex((e) => e.originalKey === q.correctAnswer);
  return {
    optionA: shuffled[0].text,
    optionB: shuffled[1].text,
    optionC: shuffled[2].text,
    optionD: shuffled[3].text,
    correctAnswer: keys[correctIdx >= 0 ? correctIdx : 0],
  };
}

function selectQuestionsForSubject(
  pool: StoredQuestion[],
  quota: number,
  examType: ExamTrack,
  level: DifficultyLevel,
  seenIds: Set<string>,
  concurrentIds: Set<string>
): StoredQuestion[] {
  const levelIndex = DIFFICULTY_LEVELS.indexOf(level);
  const scored = pool.map((q) => {
    const qLevelIdx = DIFFICULTY_LEVELS.indexOf(q.level);
    const levelDistance = qLevelIdx === -1 ? 2 : Math.abs(qLevelIdx - levelIndex);
    const trackScore = q.examType === examType ? 0 : q.examType === 'BOTH' ? 1 : 2;
    const unseenScore = seenIds.has(q.id) ? 1 : 0;
    const concurrentScore = concurrentIds.has(q.id) ? 1 : 0;
    return {
      q,
      bucket: `${unseenScore}-${concurrentScore}-${levelDistance}-${trackScore}`,
      weight:
        unseenScore * 1000 +
        concurrentScore * 100 +
        levelDistance * 10 +
        trackScore,
    };
  });

  // Group into exact buckets, shuffle each bucket independently, then draw in ascending bucket order
  const bucketMap = new Map<number, StoredQuestion[]>();
  for (const item of scored) {
    const list = bucketMap.get(item.weight) ?? [];
    list.push(item.q);
    bucketMap.set(item.weight, list);
  }

  const weights = Array.from(bucketMap.keys()).sort((a, b) => a - b);
  const chosen: StoredQuestion[] = [];
  for (const w of weights) {
    if (chosen.length >= quota) break;
    const candidates = shuffleArray(bucketMap.get(w) ?? []);
    const needed = quota - chosen.length;
    chosen.push(...candidates.slice(0, needed));
  }

  return shuffleArray(chosen);
}

function stripAnswersForExam(questions: ExamQuestionSnapshot[]) {
  return questions.map((q) => ({
    number: q.number,
    id: q.id,
    subject: q.subject,
    examType: q.examType,
    level: q.level,
    question: q.question,
    optionA: q.optionA,
    optionB: q.optionB,
    optionC: q.optionC,
    optionD: q.optionD,
  }));
}

function buildAnsweredFeedback(attempt: ExamAttempt) {
  const feedback: Record<
    string,
    {
      lockedAnswer: AnswerOption;
      isCorrect: boolean;
      correctAnswer: AnswerOption;
      explanation: string;
    }
  > = {};
  for (const q of attempt.questions) {
    const ans = attempt.answers[q.id];
    if (ans) {
      feedback[q.id] = {
        lockedAnswer: ans,
        isCorrect: ans === q.correctAnswer,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation,
      };
    }
  }
  return feedback;
}

function buildReview(attempt: ExamAttempt) {
  return attempt.questions.map((q) => {
    const studentAnswer = attempt.answers[q.id] ?? null;
    return {
      number: q.number,
      id: q.id,
      subject: q.subject,
      examType: q.examType,
      level: q.level,
      question: q.question,
      optionA: q.optionA,
      optionB: q.optionB,
      optionC: q.optionC,
      optionD: q.optionD,
      studentAnswer,
      correctAnswer: q.correctAnswer,
      isCorrect: studentAnswer === q.correctAnswer,
      explanation: q.explanation,
      teacherNote: attempt.teacherNotes?.[q.id] ?? '',
    };
  });
}

async function gradeAndFinalizeAttempt(
  attempt: ExamAttempt,
  reason: 'timeout' | 'left_exam' | null = null
): Promise<ExamResult> {
  const db = loadDb();
  const existing = db.results.find((r) => r.resultId === attempt.attemptId);
  if (existing) {
    return existing;
  }

  const subjectScores: SubjectScoreBreakdown[] = attempt.subjects.map((subject) => {
    const subQuestions = attempt.questions.filter((q) => q.subject === subject);
    const total = subQuestions.length;
    const correct = subQuestions.reduce((acc, q) => {
      return acc + (attempt.answers[q.id] === q.correctAnswer ? 1 : 0);
    }, 0);
    const score = total > 0 ? Math.round((correct / total) * 100) : 0;
    return { subject, correct, total, score };
  });

  const totalScore = subjectScores.reduce((sum, s) => sum + s.score, 0);
  const rawCorrect = subjectScores.reduce((sum, s) => sum + s.correct, 0);
  const totalQuestions = attempt.questions.length;
  const { percentage, grade } = computePercentageAndGrade(rawCorrect, totalQuestions);
  const remark = computeJambRemark(totalScore);
  const now = Date.now();
  const timeSpentSeconds = Math.min(
    EXAM_DURATION_MS / 1000,
    Math.max(1, Math.round((now - attempt.startedAt) / 1000))
  );

  const result: ExamResult = {
    resultId: attempt.attemptId,
    studentName: attempt.studentName,
    studentPhone: attempt.studentPhone,
    examType: attempt.examType,
    level: attempt.level,
    subjects: attempt.subjects,
    subjectScores,
    totalScore,
    rawCorrect,
    totalQuestions,
    percentage,
    grade,
    remark,
    createdAt: new Date(now).toISOString(),
    timeSpentSeconds,
    autoSubmittedReason: reason,
    teacherNotes: attempt.teacherNotes ?? {},
  };

  attempt.submitted = true;
  attempt.autoSubmittedReason = reason;
  db.attempts[attempt.attemptId] = attempt;
  db.results.unshift(result);
  await saveDb(db);
  return result;
}

function getLeaderboard(results: ExamResult[]) {
  return [...results]
    .sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    })
    .slice(0, 10);
}

async function createApp() {
  loadDb();

  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // Public: Subject list & question counts
  app.get('/api/subjects', (_req, res) => {
    const db = loadDb();
    const counts: Record<string, number> = {};
    for (const s of ALL_SUBJECTS) {
      counts[s] = 0;
    }
    for (const q of db.questions) {
      counts[q.subject] = (counts[q.subject] || 0) + 1;
    }
    res.json({
      subjects: ALL_SUBJECTS,
      electiveSubjects: ELECTIVE_SUBJECTS,
      levels: DIFFICULTY_LEVELS,
      counts,
    });
  });

  // Public: Quick info lookup for a Live Class Code
  app.get('/api/classes/:classCode/info', (req, res) => {
    const info = getActiveClassSummary(req.params.classCode);
    if (!info) {
      res.status(404).json({ error: 'No active live class with that code.' });
      return;
    }
    res.json(info);
  });

  // Public: Start JAMB or WAEC Exam with Difficulty Level, Shuffle, and Zero-Repeat
  app.post('/api/exams/start', async (req, res) => {
    const studentName = sanitizeText(req.body?.studentName, 100);
    const studentPhone = sanitizeText(req.body?.studentPhone, 30);
    const examType = req.body?.examType;
    const level = req.body?.level;
    const subject2 = req.body?.subject2;
    const subject3 = req.body?.subject3;
    const subject4 = req.body?.subject4;

    if (studentName.length < 2) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }
    const digitsOnly = studentPhone.replace(/\D/g, '');
    if (digitsOnly.length < 7 || digitsOnly.length > 15) {
      res.status(400).json({ error: 'Please enter a valid phone number.' });
      return;
    }
    if (!isValidExamTrack(examType)) {
      res.status(400).json({ error: 'Please choose an exam track (JAMB or WAEC).' });
      return;
    }
    if (!isValidLevel(level)) {
      res.status(400).json({
        error: 'Please choose a difficulty level (Beginner, Amateur, Advance, or Advance Pro).',
      });
      return;
    }
    if (!isValidElective(subject2) || !isValidElective(subject3) || !isValidElective(subject4)) {
      res.status(400).json({ error: 'Please select valid Subjects 2, 3, and 4.' });
      return;
    }
    if (new Set([subject2, subject3, subject4]).size !== 3) {
      res.status(400).json({ error: 'Subjects 2, 3, and 4 must be three different subjects.' });
      return;
    }

    const db = loadDb();
    const subjects: [string, string, string, string] = [
      'Use of English',
      subject2,
      subject3,
      subject4,
    ];
    const quotas = [15, 10, 10, 10];
    const now = Date.now();

    const studentKey = normalizeStudentKey(studentPhone, studentName);
    const seenIds = new Set(db.seenByStudent[studentKey] ?? []);

    // Avoid repeating same set of questions across concurrent unsubmitted attempts
    const concurrentIds = new Set<string>();
    for (const other of Object.values(db.attempts)) {
      if (!other.submitted && other.endsAt > now) {
        for (const q of other.questions) {
          concurrentIds.add(q.id);
        }
      }
    }

    const selectedQuestions: ExamQuestionSnapshot[] = [];
    const newlySelectedIds: string[] = [];
    let qNum = 1;

    for (let i = 0; i < subjects.length; i++) {
      const subj = subjects[i];
      const quota = quotas[i];
      const subjectPool = db.questions.filter((q) => q.subject === subj);
      if (subjectPool.length === 0) {
        res.status(400).json({
          error: `No questions found for ${subj}. Please ask the admin to add questions.`,
        });
        return;
      }

      const chosen = selectQuestionsForSubject(
        subjectPool,
        Math.min(quota, subjectPool.length),
        examType,
        level,
        seenIds,
        concurrentIds
      );

      for (const item of chosen) {
        const shuffledOpts = shuffleQuestionOptions(item);
        newlySelectedIds.push(item.id);
        selectedQuestions.push({
          number: qNum++,
          id: item.id,
          subject: item.subject,
          examType: item.examType,
          level: item.level,
          question: item.question,
          optionA: shuffledOpts.optionA,
          optionB: shuffledOpts.optionB,
          optionC: shuffledOpts.optionC,
          optionD: shuffledOpts.optionD,
          correctAnswer: shuffledOpts.correctAnswer,
          explanation: item.explanation,
        });
      }
    }

    // Track seen question IDs for this student (keep up to latest 500 per student)
    const updatedSeen = Array.from(new Set([...seenIds, ...newlySelectedIds])).slice(-500);
    db.seenByStudent[studentKey] = updatedSeen;

    const attempt: ExamAttempt = {
      attemptId: crypto.randomUUID(),
      studentName,
      studentPhone,
      examType,
      level,
      subjects,
      questions: selectedQuestions,
      answers: {},
      teacherNotes: {},
      startedAt: now,
      endsAt: now + EXAM_DURATION_MS,
      submitted: false,
    };

    db.attempts[attempt.attemptId] = attempt;
    await saveDb(db);

    res.status(201).json({
      attemptId: attempt.attemptId,
      studentName: attempt.studentName,
      studentPhone: attempt.studentPhone,
      examType: attempt.examType,
      level: attempt.level,
      subjects: attempt.subjects,
      startedAt: attempt.startedAt,
      endsAt: attempt.endsAt,
      answers: attempt.answers,
      feedback: {},
      questions: stripAnswersForExam(attempt.questions),
    });
  });

  // Public: Resume active exam attempt
  app.get('/api/exams/:attemptId', async (req, res) => {
    const db = loadDb();
    const attempt = db.attempts[req.params.attemptId];
    if (!attempt) {
      res.status(404).json({ error: 'Exam session not found.' });
      return;
    }

    if (attempt.submitted) {
      const result = db.results.find((r) => r.resultId === attempt.attemptId);
      res.json({
        submitted: true,
        result,
        review: buildReview(attempt),
      });
      return;
    }

    if (Date.now() >= attempt.endsAt) {
      const result = await gradeAndFinalizeAttempt(attempt, 'timeout');
      res.json({
        submitted: true,
        result,
        review: buildReview(attempt),
      });
      return;
    }

    res.json({
      submitted: false,
      attemptId: attempt.attemptId,
      studentName: attempt.studentName,
      studentPhone: attempt.studentPhone,
      examType: attempt.examType,
      level: attempt.level,
      subjects: attempt.subjects,
      startedAt: attempt.startedAt,
      endsAt: attempt.endsAt,
      answers: attempt.answers,
      feedback: buildAnsweredFeedback(attempt),
      questions: stripAnswersForExam(attempt.questions),
    });
  });

  // Public: Submit single answer with immediate feedback & permanent question lock
  app.post('/api/exams/:attemptId/answer', async (req, res) => {
    const db = loadDb();
    const attempt = db.attempts[req.params.attemptId];
    if (!attempt) {
      res.status(404).json({ error: 'Exam session not found.' });
      return;
    }
    if (attempt.submitted) {
      res.status(409).json({ error: 'Exam has already been submitted.' });
      return;
    }

    const questionId = typeof req.body?.questionId === 'string' ? req.body.questionId : '';
    const answer = req.body?.answer;
    if (!questionId || !isValidOption(answer)) {
      res.status(400).json({ error: 'Provide a valid questionId and answer (A/B/C/D).' });
      return;
    }

    const q = attempt.questions.find((item) => item.id === questionId);
    if (!q) {
      res.status(404).json({ error: 'Question not part of this exam session.' });
      return;
    }

    // Lock once answered so students cannot alter their choice after seeing the answer
    const lockedAnswer = attempt.answers[q.id] ?? answer;
    if (!attempt.answers[q.id]) {
      attempt.answers[q.id] = answer;
      db.attempts[attempt.attemptId] = attempt;
      await saveDb(db);
    }

    res.json({
      questionId: q.id,
      lockedAnswer,
      isCorrect: lockedAnswer === q.correctAnswer,
      correctAnswer: q.correctAnswer,
      explanation: q.explanation,
      answeredCount: Object.keys(attempt.answers).length,
    });
  });

  // Public: Save in-progress answers (respects locked questions)
  app.put('/api/exams/:attemptId/answers', async (req, res) => {
    const db = loadDb();
    const attempt = db.attempts[req.params.attemptId];
    if (!attempt) {
      res.status(404).json({ error: 'Exam session not found.' });
      return;
    }
    if (attempt.submitted) {
      res.status(409).json({ error: 'Exam has already been submitted.' });
      return;
    }

    const incoming = req.body?.answers;
    if (!incoming || typeof incoming !== 'object') {
      res.status(400).json({ error: 'Invalid answers payload.' });
      return;
    }

    const validIds = new Set(attempt.questions.map((q) => q.id));
    for (const [qId, opt] of Object.entries(incoming as Record<string, unknown>)) {
      if (validIds.has(qId) && isValidOption(opt) && !attempt.answers[qId]) {
        attempt.answers[qId] = opt;
      }
    }

    db.attempts[attempt.attemptId] = attempt;
    await saveDb(db);
    res.json({ ok: true, answeredCount: Object.keys(attempt.answers).length });
  });

  // Public: Submit & Grade Exam
  app.post('/api/exams/:attemptId/submit', async (req, res) => {
    const db = loadDb();
    const attempt = db.attempts[req.params.attemptId];
    if (!attempt) {
      res.status(404).json({ error: 'Exam session not found.' });
      return;
    }

    if (!attempt.submitted && req.body?.answers && typeof req.body.answers === 'object') {
      const validIds = new Set(attempt.questions.map((q) => q.id));
      for (const [qId, opt] of Object.entries(req.body.answers as Record<string, unknown>)) {
        if (validIds.has(qId) && isValidOption(opt) && !attempt.answers[qId]) {
          attempt.answers[qId] = opt;
        }
      }
    }

    const rawReason = req.body?.reason;
    const reason: 'timeout' | 'left_exam' | null =
      rawReason === 'timeout' || rawReason === 'left_exam' ? rawReason : null;

    const result = await gradeAndFinalizeAttempt(attempt, reason);
    res.json({
      result,
      review: buildReview(attempt),
    });
  });

  // Public: Retrieve Result Slip + Question Review
  app.get('/api/exams/:attemptId/result', (req, res) => {
    const db = loadDb();
    const attempt = db.attempts[req.params.attemptId];
    const result = db.results.find((r) => r.resultId === req.params.attemptId);
    if (!attempt || !result) {
      res.status(404).json({ error: 'Result slip not found.' });
      return;
    }
    res.json({
      result,
      review: buildReview(attempt),
    });
  });

  // Public: Top 10 Leaderboard & All People's Scores (no phone numbers exposed)
  app.get('/api/leaderboard', (_req, res) => {
    const db = loadDb();
    const top10 = getLeaderboard(db.results).map((r, index) => ({
      rank: index + 1,
      resultId: r.resultId,
      studentName: r.studentName,
      examType: r.examType,
      level: r.level,
      subjects: r.subjects,
      subjectScores: r.subjectScores,
      totalScore: r.totalScore,
      rawCorrect: r.rawCorrect,
      totalQuestions: r.totalQuestions,
      percentage: r.percentage,
      grade: r.grade,
      remark: r.remark,
      createdAt: r.createdAt,
    }));
    const scores = [...db.results]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((r) => ({
        resultId: r.resultId,
        studentName: r.studentName,
        examType: r.examType,
        level: r.level,
        subjects: r.subjects,
        subjectScores: r.subjectScores,
        totalScore: r.totalScore,
        rawCorrect: r.rawCorrect,
        totalQuestions: r.totalQuestions,
        percentage: r.percentage,
        grade: r.grade,
        remark: r.remark,
        createdAt: r.createdAt,
        autoSubmittedReason: r.autoSubmittedReason ?? null,
      }));
    res.json({ leaderboard: top10, scores, totalCandidates: db.results.length });
  });

  // Admin Auth Status
  app.get('/api/admin/status', (req, res) => {
    const db = loadDb();
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    const bootstrapNeeded = !envPasscode && !db.adminCredential;
    const token = extractBearerToken(req);
    const verified = verifyAdminToken(token);
    res.json({
      bootstrapNeeded,
      authenticated: Boolean(verified),
      username: verified?.username ?? null,
    });
  });

  // Admin First-Run Password Setup
  app.post('/api/admin/bootstrap', async (req, res) => {
    const db = loadDb();
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode || db.adminCredential) {
      res.status(409).json({ error: 'Admin password is already configured. Please log in.' });
      return;
    }

    const expectedUser = (process.env.ADMIN_USERNAME || 'admin').trim();
    const username = sanitizeText(req.body?.username, 50);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (username !== expectedUser) {
      res.status(400).json({ error: `Admin username must be "${expectedUser}".` });
      return;
    }
    if (password.length < 4 || password.length > 100) {
      res.status(400).json({ error: 'Password must be at least 4 characters.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPassword(password, salt);
    db.adminCredential = {
      username,
      salt,
      hash,
      createdAt: new Date().toISOString(),
    };
    await saveDb(db);

    const token = createAdminToken(username);
    res.status(201).json({ token, username });
  });

  // Admin Login
  app.post('/api/admin/login', (req, res) => {
    const db = loadDb();
    const expectedUser = (process.env.ADMIN_USERNAME || 'admin').trim();
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();

    const username = sanitizeText(req.body?.username, 50);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!envPasscode && !db.adminCredential) {
      res.status(400).json({ error: 'Admin password has not been set up yet.' });
      return;
    }

    if (!safeEqualStrings(username, expectedUser)) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    let valid = false;
    if (envPasscode) {
      valid = safeEqualStrings(password, envPasscode);
    } else if (db.adminCredential) {
      const candidateHash = hashPassword(password, db.adminCredential.salt);
      valid = safeEqualStrings(candidateHash, db.adminCredential.hash);
    }

    if (!valid) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const token = createAdminToken(username);
    res.json({ token, username });
  });

  // Admin Logout
  app.post('/api/admin/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      revokedTokens.add(token);
    }
    res.json({ ok: true });
  });

  // Admin: List Questions
  app.get('/api/admin/questions', requireAdmin, (req, res) => {
    const db = loadDb();
    const subjectFilter = typeof req.query.subject === 'string' ? req.query.subject : 'ALL';
    const levelFilter = typeof req.query.level === 'string' ? req.query.level : 'ALL';
    const examFilter = typeof req.query.examType === 'string' ? req.query.examType : 'ALL';
    const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    let filtered = db.questions;
    if (subjectFilter !== 'ALL') {
      filtered = filtered.filter((q) => q.subject === subjectFilter);
    }
    if (levelFilter !== 'ALL') {
      filtered = filtered.filter((q) => q.level === levelFilter);
    }
    if (examFilter !== 'ALL') {
      filtered = filtered.filter((q) => q.examType === examFilter || q.examType === 'BOTH');
    }
    if (search) {
      filtered = filtered.filter(
        (q) =>
          q.question.toLowerCase().includes(search) ||
          q.optionA.toLowerCase().includes(search) ||
          q.optionB.toLowerCase().includes(search) ||
          q.optionC.toLowerCase().includes(search) ||
          q.optionD.toLowerCase().includes(search)
      );
    }

    const counts: Record<string, number> = {};
    for (const s of ALL_SUBJECTS) counts[s] = 0;
    for (const q of db.questions) {
      counts[q.subject] = (counts[q.subject] || 0) + 1;
    }

    res.json({
      total: db.questions.length,
      counts,
      questions: filtered,
    });
  });

  // Admin: Add Single Question
  app.post('/api/admin/questions', requireAdmin, async (req, res) => {
    const subject = req.body?.subject;
    const examType: QuestionExamType = isValidQuestionExamType(req.body?.examType)
      ? req.body.examType
      : 'BOTH';
    const level: DifficultyLevel = isValidLevel(req.body?.level)
      ? req.body.level
      : 'Amateur';
    const question = sanitizeText(req.body?.question, 2000);
    const optionA = sanitizeText(req.body?.optionA, 500);
    const optionB = sanitizeText(req.body?.optionB, 500);
    const optionC = sanitizeText(req.body?.optionC, 500);
    const optionD = sanitizeText(req.body?.optionD, 500);
    const correctAnswer = req.body?.correctAnswer;
    const explanation = sanitizeText(req.body?.explanation, 2000);

    if (!isValidSubject(subject)) {
      res.status(400).json({ error: 'Invalid subject selected.' });
      return;
    }
    if (!question || !optionA || !optionB || !optionC || !optionD) {
      res.status(400).json({ error: 'Question and all four options (A, B, C, D) are required.' });
      return;
    }
    if (!isValidOption(correctAnswer)) {
      res.status(400).json({ error: 'Correct answer must be A, B, C, or D.' });
      return;
    }

    const now = new Date().toISOString();
    const newQuestion: StoredQuestion = {
      id: `q-${crypto.randomUUID()}`,
      subject,
      examType,
      level,
      question,
      optionA,
      optionB,
      optionC,
      optionD,
      correctAnswer,
      explanation: explanation || 'No additional explanation provided.',
      createdAt: now,
      updatedAt: now,
    };

    const db = loadDb();
    db.questions.unshift(newQuestion);
    await saveDb(db);
    res.status(201).json({ question: newQuestion });
  });

  // Admin: Bulk Add Many Questions
  app.post('/api/admin/questions/bulk', requireAdmin, async (req, res) => {
    const items = req.body?.questions;
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Provide a non-empty array of questions.' });
      return;
    }
    if (items.length > 500) {
      res.status(400).json({ error: 'Maximum 500 questions per bulk upload.' });
      return;
    }

    const now = new Date().toISOString();
    const validItems: StoredQuestion[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i] as Record<string, unknown>;
      const subject = item?.subject;
      const examType: QuestionExamType = isValidQuestionExamType(item?.examType)
        ? item.examType
        : 'BOTH';
      const level: DifficultyLevel = isValidLevel(item?.level) ? item.level : 'Amateur';
      const question = sanitizeText(item?.question, 2000);
      const optionA = sanitizeText(item?.optionA, 500);
      const optionB = sanitizeText(item?.optionB, 500);
      const optionC = sanitizeText(item?.optionC, 500);
      const optionD = sanitizeText(item?.optionD, 500);
      const correctAnswer =
        typeof item?.correctAnswer === 'string' ? item.correctAnswer.trim().toUpperCase() : '';
      const explanation = sanitizeText(item?.explanation, 2000);

      if (
        !isValidSubject(subject) ||
        !question ||
        !optionA ||
        !optionB ||
        !optionC ||
        !optionD ||
        !isValidOption(correctAnswer)
      ) {
        res.status(400).json({
          error: `Question #${i + 1} is invalid. Ensure subject, question text, options A-D, and correctAnswer (A/B/C/D) are valid.`,
        });
        return;
      }

      validItems.push({
        id: `q-${crypto.randomUUID()}`,
        subject,
        examType,
        level,
        question,
        optionA,
        optionB,
        optionC,
        optionD,
        correctAnswer,
        explanation: explanation || 'No additional explanation provided.',
        createdAt: now,
        updatedAt: now,
      });
    }

    const db = loadDb();
    db.questions.unshift(...validItems);
    await saveDb(db);
    res.status(201).json({ addedCount: validItems.length });
  });

  // Admin: Edit Question
  app.put('/api/admin/questions/:id', requireAdmin, async (req, res) => {
    const db = loadDb();
    const idx = db.questions.findIndex((q) => q.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }

    const subject = req.body?.subject;
    const examType: QuestionExamType = isValidQuestionExamType(req.body?.examType)
      ? req.body.examType
      : db.questions[idx].examType;
    const level: DifficultyLevel = isValidLevel(req.body?.level)
      ? req.body.level
      : db.questions[idx].level;
    const question = sanitizeText(req.body?.question, 2000);
    const optionA = sanitizeText(req.body?.optionA, 500);
    const optionB = sanitizeText(req.body?.optionB, 500);
    const optionC = sanitizeText(req.body?.optionC, 500);
    const optionD = sanitizeText(req.body?.optionD, 500);
    const correctAnswer = req.body?.correctAnswer;
    const explanation = sanitizeText(req.body?.explanation, 2000);

    if (!isValidSubject(subject)) {
      res.status(400).json({ error: 'Invalid subject selected.' });
      return;
    }
    if (!question || !optionA || !optionB || !optionC || !optionD) {
      res.status(400).json({ error: 'Question and options A-D are required.' });
      return;
    }
    if (!isValidOption(correctAnswer)) {
      res.status(400).json({ error: 'Correct answer must be A, B, C, or D.' });
      return;
    }

    const updated: StoredQuestion = {
      ...db.questions[idx],
      subject,
      examType,
      level,
      question,
      optionA,
      optionB,
      optionC,
      optionD,
      correctAnswer,
      explanation: explanation || 'No additional explanation provided.',
      updatedAt: new Date().toISOString(),
    };

    db.questions[idx] = updated;
    await saveDb(db);
    res.json({ question: updated });
  });

  // Admin: Delete Question
  app.delete('/api/admin/questions/:id', requireAdmin, async (req, res) => {
    const db = loadDb();
    const idx = db.questions.findIndex((q) => q.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }

    db.questions.splice(idx, 1);
    await saveDb(db);
    res.json({ ok: true });
  });

  // Admin: All Students Results & Top 10 Leaderboard
  app.get('/api/admin/results', requireAdmin, (_req, res) => {
    const db = loadDb();
    const leaderboard = getLeaderboard(db.results).map((r, index) => ({
      rank: index + 1,
      ...r,
    }));
    res.json({
      totalResults: db.results.length,
      results: db.results,
      leaderboard,
    });
  });

  // Admin: Detailed attempt review for solving & corrections
  app.get('/api/admin/results/:resultId', requireAdmin, (req, res) => {
    const db = loadDb();
    const attempt = db.attempts[req.params.resultId];
    const result = db.results.find((r) => r.resultId === req.params.resultId);
    if (!attempt || !result) {
      res.status(404).json({ error: 'Student exam record not found.' });
      return;
    }
    res.json({
      result,
      review: buildReview(attempt),
    });
  });

  // Admin: Save teacher correction / worked explanation on a student's question
  app.put('/api/admin/results/:resultId/correction', requireAdmin, async (req, res) => {
    const db = loadDb();
    const attempt = db.attempts[req.params.resultId];
    const result = db.results.find((r) => r.resultId === req.params.resultId);
    if (!attempt || !result) {
      res.status(404).json({ error: 'Student exam record not found.' });
      return;
    }

    const questionId = typeof req.body?.questionId === 'string' ? req.body.questionId : '';
    const note = sanitizeText(req.body?.note, 2000);
    const q = attempt.questions.find((item) => item.id === questionId);
    if (!q) {
      res.status(404).json({ error: 'Question not found in this attempt.' });
      return;
    }

    attempt.teacherNotes = attempt.teacherNotes ?? {};
    attempt.teacherNotes[questionId] = note;
    result.teacherNotes = { ...(result.teacherNotes ?? {}), [questionId]: note };

    db.attempts[attempt.attemptId] = attempt;
    await saveDb(db);
    res.json({ ok: true, questionId, note });
  });

  // Admin: View active & saved live class records
  app.get('/api/admin/classes', requireAdmin, (_req, res) => {
    const db = loadDb();
    res.json({
      activeClasses: listActiveClassesForTeacher(),
      pastClasses: db.classRecords,
    });
  });

  // Admin: Push a question correction note straight to an active live class board
  app.post('/api/admin/classes/push-note', requireAdmin, (req, res) => {
    const classCode = typeof req.body?.classCode === 'string' ? req.body.classCode : '';
    const title = sanitizeText(req.body?.title, 140) || 'Exam Correction';
    const text = sanitizeText(req.body?.text, 2000);
    if (!classCode || !text) {
      res.status(400).json({ error: 'Class code and correction text are required.' });
      return;
    }
    const ok = pushNoteToActiveClass(classCode, title, text);
    if (!ok) {
      res.status(404).json({ error: 'Active live class not found for that code.' });
      return;
    }
    res.json({ ok: true });
  });

  // Serve Vite dev middleware in development or static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  setupLiveClassWebSocket(httpServer, verifyAdminToken);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`BC Enterprise Tutorial Center running on http://0.0.0.0:${PORT}`);
  });
}

createApp();
