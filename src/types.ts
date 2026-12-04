export type AnswerOption = 'A' | 'B' | 'C' | 'D';
export type ExamTrack = 'JAMB' | 'WAEC';
export type QuestionExamType = 'JAMB' | 'WAEC' | 'BOTH';
export type DifficultyLevel = 'Beginner' | 'Amateur' | 'Advance' | 'Advance Pro';
export type CertificateGrade = 'Distinction' | 'Excellent' | 'Pass' | 'Try Again';

export const DIFFICULTY_LEVELS: readonly DifficultyLevel[] = [
  'Beginner',
  'Amateur',
  'Advance',
  'Advance Pro',
] as const;

export const LEVEL_DESCRIPTIONS: Record<
  DifficultyLevel,
  { label: string; badge: string; detail: string }
> = {
  Beginner: {
    label: 'BEGINNER LEVEL',
    badge: 'JAMB Foundation + WAEC',
    detail: 'Core syllabus concepts with standard JAMB & WAEC objective questions.',
  },
  Amateur: {
    label: 'AMATEUR LEVEL',
    badge: 'Standard JAMB / WAEC',
    detail: 'Authentic past-question difficulty across passages, laws, and calculations.',
  },
  Advance: {
    label: 'ADVANCE LEVEL',
    badge: 'Hard Multi-Step JAMB',
    detail: 'Tricky distractors, 2-to-3 step calculations, and applied scenarios.',
  },
  'Advance Pro': {
    label: 'ADVANCE PRO LEVEL',
    badge: 'Post-UTME + Scholarship',
    detail: 'Highest difficulty: dense passages, complex multi-step derivations & traps.',
  },
};

export const ALL_SUBJECTS = [
  'Use of English',
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Economics',
  'Government',
  'Literature in English',
  'CRS',
  'History',
  'Geography',
  'Commerce',
  'Accounting',
] as const;

export const ELECTIVE_SUBJECTS = [
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Economics',
  'Government',
  'Literature in English',
  'CRS',
  'History',
  'Geography',
  'Commerce',
  'Accounting',
] as const;

export interface ExamQuestion {
  number: number;
  id: string;
  subject: string;
  examType?: QuestionExamType;
  level?: DifficultyLevel;
  question: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
}

export interface AnswerFeedback {
  lockedAnswer: AnswerOption;
  isCorrect: boolean;
  correctAnswer: AnswerOption;
  explanation: string;
}

export interface ActiveExamSession {
  attemptId: string;
  studentName: string;
  studentPhone: string;
  examType: ExamTrack;
  level: DifficultyLevel;
  subjects: [string, string, string, string];
  startedAt: number;
  endsAt: number;
  answers: Record<string, AnswerOption>;
  feedback?: Record<string, AnswerFeedback>;
  questions: ExamQuestion[];
}

export interface SubjectScoreBreakdown {
  subject: string;
  correct: number;
  total: number;
  score: number;
}

export type AutoSubmitReason = 'timeout' | 'left_exam' | null;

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
  autoSubmittedReason?: AutoSubmitReason;
  teacherNotes?: Record<string, string>;
}

export interface QuestionReviewItem extends ExamQuestion {
  studentAnswer: AnswerOption | null;
  correctAnswer: AnswerOption;
  isCorrect: boolean;
  explanation: string;
  teacherNote?: string;
}

export interface AdminQuestion extends ExamQuestion {
  examType: QuestionExamType;
  level: DifficultyLevel;
  correctAnswer: AnswerOption;
  explanation: string;
  createdAt: string;
  updatedAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  resultId: string;
  studentName: string;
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
}

export interface PublicScoreEntry {
  resultId: string;
  studentName: string;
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
  autoSubmittedReason?: AutoSubmitReason;
}

// Live Class Types
export interface BoardStroke {
  id: string;
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>;
}

export interface ClassNote {
  id: string;
  title: string;
  text: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  senderRole: 'teacher' | 'student' | 'system';
  senderName: string;
  text: string;
  createdAt: string;
}

export interface LiveRosterMember {
  studentId: string;
  name: string;
  status: 'active' | 'left';
  handRaised: boolean;
  raisedQuestion: string;
  score: number;
  answeredCount: number;
  joinedAt: string;
}

export interface LiveQuizView {
  quizId: string;
  prompt: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  startedAt: number;
  endsAt: number;
  revealed: boolean;
  correctAnswer?: AnswerOption;
  explanation?: string;
  tally?: Record<AnswerOption, number>;
  responses?: Array<{
    studentId: string;
    studentName: string;
    answer: AnswerOption;
    isCorrect: boolean;
    answeredAt: number;
  }>;
  myAnswer?: AnswerOption | null;
  myIsCorrect?: boolean | null;
}

export interface LiveRoomState {
  classId: string;
  classCode: string;
  topic: string;
  subject: string;
  level: DifficultyLevel;
  startedAt: string;
  roster: LiveRosterMember[];
  strokes: BoardStroke[];
  notes: ClassNote[];
  chats: ChatMessage[];
  activeQuiz: LiveQuizView | null;
  myScore: number;
  myAnsweredCount: number;
}

export interface ClassRecord {
  classId: string;
  classCode: string;
  topic: string;
  subject: string;
  level: DifficultyLevel;
  startedAt: string;
  endedAt: string;
  attendees: Array<{
    name: string;
    score: number;
    answeredCount: number;
    status: 'active' | 'left';
  }>;
  questionsAsked: Array<{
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
  }>;
  notesCount: number;
}
