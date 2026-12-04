export type AnswerOption = 'A' | 'B' | 'C' | 'D';
export type ExamTrack = 'JAMB' | 'WAEC';
export type QuestionExamType = 'JAMB' | 'WAEC' | 'BOTH';
export type DifficultyLevel = 'Beginner' | 'Amateur' | 'Advance' | 'Advance Pro';

export const DIFFICULTY_LEVELS: readonly DifficultyLevel[] = [
  'Beginner',
  'Amateur',
  'Advance',
  'Advance Pro',
] as const;

export interface SeedQuestion {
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

export function makeSeed(
  prefix: string,
  subject: string,
  items: Array<
    [
      question: string,
      optionA: string,
      optionB: string,
      optionC: string,
      optionD: string,
      correctAnswer: AnswerOption,
      explanation: string,
      level?: DifficultyLevel,
      examType?: QuestionExamType,
    ]
  >
): SeedQuestion[] {
  return items.map((item, idx) => {
    const fallbackLevel: DifficultyLevel = idx % 2 === 0 ? 'Beginner' : 'Amateur';
    const fallbackExam: QuestionExamType =
      idx % 3 === 0 ? 'JAMB' : idx % 3 === 1 ? 'WAEC' : 'BOTH';
    return {
      id: `${prefix}-${String(idx + 1).padStart(3, '0')}`,
      subject,
      examType: item[8] ?? fallbackExam,
      level: item[7] ?? fallbackLevel,
      question: item[0],
      optionA: item[1],
      optionB: item[2],
      optionC: item[3],
      optionD: item[4],
      correctAnswer: item[5],
      explanation: item[6],
    };
  });
}
