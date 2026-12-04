import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { SEED_QUESTIONS } from './seed/index.ts';
import type {
  AnswerOption,
  DifficultyLevel,
  ExamTrack,
  QuestionExamType,
  SeedQuestion,
} from './seed/types.ts';

export interface StoredQuestion extends SeedQuestion {
  createdAt: string;
  updatedAt: string;
}

export interface ExamQuestionSnapshot {
  number: number;
  id: string;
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

export interface ExamAttempt {
  attemptId: string;
  studentName: string;
  studentPhone: string;
  examType: ExamTrack;
  level: DifficultyLevel;
  subjects: [string, string, string, string];
  questions: ExamQuestionSnapshot[];
  answers: Record<string, AnswerOption>;
  teacherNotes?: Record<string, string>;
  startedAt: number;
  endsAt: number;
  submitted: boolean;
  autoSubmittedReason?: 'timeout' | 'left_exam' | null;
}

export interface SubjectScoreBreakdown {
  subject: string;
  correct: number;
  total: number;
  score: number;
}

export type CertificateGrade = 'Distinction' | 'Excellent' | 'Pass' | 'Try Again';

export interface ExamResult {
  resultId: string;
  studentName: string;
  studentPhone: string;
  examType: ExamTrack;
  level: DifficultyLevel;
  subjects: [string, string, string, string];
  subjectScores: SubjectScoreBreakdown[];
  totalScore: number;
  rawCorrect: number;
  totalQuestions: number;
  percentage: number;
  grade: CertificateGrade;
  remark: string;
  createdAt: string;
  timeSpentSeconds: number;
  autoSubmittedReason?: 'timeout' | 'left_exam' | null;
  teacherNotes?: Record<string, string>;
}

export interface ClassRecordQuestion {
  id: string;
  prompt: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctAnswer: AnswerOption;
  explanation: string;
  totalAnswers: number;
  correctCount: number;
}

export interface ClassRecordAttendee {
  name: string;
  score: number;
  answeredCount: number;
  status: 'active' | 'left';
}

export interface ClassRecord {
  classId: string;
  classCode: string;
  topic: string;
  subject: string;
  level: DifficultyLevel;
  startedAt: string;
  endedAt: string;
  attendees: ClassRecordAttendee[];
  questionsAsked: ClassRecordQuestion[];
  notesCount: number;
}

export interface AdminCredential {
  username: string;
  salt: string;
  hash: string;
  createdAt: string;
}

export interface DatabaseSchema {
  questions: StoredQuestion[];
  attempts: Record<string, ExamAttempt>;
  results: ExamResult[];
  seenByStudent: Record<string, string[]>;
  classRecords: ClassRecord[];
  adminCredential: AdminCredential | null;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

let dbCache: DatabaseSchema | null = null;
let writeQueue: Promise<void> = Promise.resolve();

export function computePercentageAndGrade(
  rawCorrect: number,
  totalQuestions: number
): { percentage: number; grade: CertificateGrade } {
  const percentage = totalQuestions > 0 ? Math.round((rawCorrect / totalQuestions) * 100) : 0;
  let grade: CertificateGrade = 'Try Again';
  if (percentage >= 75) {
    grade = 'Distinction';
  } else if (percentage >= 60) {
    grade = 'Excellent';
  } else if (percentage >= 40) {
    grade = 'Pass';
  }
  return { percentage, grade };
}

export function normalizeStudentKey(phone: string, name: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length >= 7) {
    return `phone:${digits.slice(-10)}`;
  }
  return `name:${name.trim().toLowerCase()}`;
}

function createInitialDb(): DatabaseSchema {
  const now = new Date().toISOString();
  return {
    questions: SEED_QUESTIONS.map((q) => ({
      ...q,
      createdAt: now,
      updatedAt: now,
    })),
    attempts: {},
    results: [],
    seenByStudent: {},
    classRecords: [],
    adminCredential: null,
  };
}

export function loadDb(): DatabaseSchema {
  if (dbCache) {
    return dbCache;
  }

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
    dbCache = initial;
    return dbCache;
  }

  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
    const seedById = new Map(SEED_QUESTIONS.map((q) => [q.id, q]));

    let dirty = false;
    const loadedQuestions: StoredQuestion[] =
      Array.isArray(parsed.questions) && parsed.questions.length > 0
        ? parsed.questions.map((q) => {
            const seedMatch = seedById.get(q.id);
            const examType: QuestionExamType =
              q.examType ?? seedMatch?.examType ?? 'BOTH';
            const level: DifficultyLevel =
              q.level ?? seedMatch?.level ?? 'Amateur';
            if (q.examType !== examType || q.level !== level) {
              dirty = true;
            }
            return { ...q, examType, level };
          })
        : createInitialDb().questions;

    const existingIds = new Set(loadedQuestions.map((q) => q.id));
    const missingSeed = SEED_QUESTIONS.filter((q) => !existingIds.has(q.id));
    if (missingSeed.length > 0) {
      dirty = true;
      const now = new Date().toISOString();
      for (const q of missingSeed) {
        loadedQuestions.push({ ...q, createdAt: now, updatedAt: now });
      }
    }

    const loadedResults: ExamResult[] = Array.isArray(parsed.results)
      ? parsed.results.map((r) => {
          const totalQuestions =
            typeof r.totalQuestions === 'number' && r.totalQuestions > 0
              ? r.totalQuestions
              : r.subjectScores.reduce((acc, s) => acc + s.total, 0) || 45;
          const rawCorrect =
            typeof r.rawCorrect === 'number'
              ? r.rawCorrect
              : r.subjectScores.reduce((acc, s) => acc + s.correct, 0);
          const { percentage, grade } = computePercentageAndGrade(
            rawCorrect,
            totalQuestions
          );
          const examType: ExamTrack = r.examType === 'WAEC' ? 'WAEC' : 'JAMB';
          const level: DifficultyLevel = r.level ?? 'Amateur';
          if (
            typeof r.rawCorrect !== 'number' ||
            typeof r.percentage !== 'number' ||
            !r.examType ||
            !r.level
          ) {
            dirty = true;
          }
          return {
            ...r,
            examType,
            level,
            rawCorrect,
            totalQuestions,
            percentage: typeof r.percentage === 'number' ? r.percentage : percentage,
            grade: r.grade ?? grade,
          };
        })
      : [];

    dbCache = {
      questions: loadedQuestions,
      attempts: parsed.attempts && typeof parsed.attempts === 'object' ? parsed.attempts : {},
      results: loadedResults,
      seenByStudent:
        parsed.seenByStudent && typeof parsed.seenByStudent === 'object'
          ? parsed.seenByStudent
          : {},
      classRecords: Array.isArray(parsed.classRecords) ? parsed.classRecords : [],
      adminCredential: parsed.adminCredential ?? null,
    };

    if (dirty) {
      void saveDb(dbCache);
    }
  } catch {
    dbCache = createInitialDb();
  }

  return dbCache;
}

export function saveDb(nextDb: DatabaseSchema): Promise<void> {
  dbCache = nextDb;
  const serialized = JSON.stringify(nextDb, null, 2);
  writeQueue = writeQueue.then(async () => {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DB_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    await fs.promises.writeFile(tmpFile, serialized, 'utf8');
    await fs.promises.rename(tmpFile, DB_FILE);
  });
  return writeQueue;
}

export function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function computeJambRemark(totalScore: number): string {
  if (totalScore >= 200) {
    return 'EXCELLENT - You Can Get Admission';
  }
  if (totalScore >= 150) {
    return 'GOOD - Keep Practicing';
  }
  return 'YOU NEED MORE PRACTICE';
}
