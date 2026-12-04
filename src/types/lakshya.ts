export type ExamCategory =
  | 'GATE'
  | 'JEE Main'
  | 'JEE Advanced'
  | 'NEET'
  | 'UPSC'
  | 'SSC'
  | 'Banking'
  | 'Railway'
  | 'CUET'
  | 'CAT'
  | 'UGC NET'
  | 'State PSC'
  | 'Teaching'
  | 'University'
  | 'School'
  | 'Custom';

export type QuestionType =
  | 'MCQ'
  | 'MSQ'
  | 'NAT'
  | 'TF'
  | 'AssertionReason'
  | 'MatchFollowing'
  | 'FillBlank'
  | 'Statement'
  | 'Passage'
  | 'Diagram';

export type DifficultyLevel = 'Easy' | 'Medium' | 'Hard';

export type AnswerVerificationStatus =
  | 'verified_book'
  | 'user_confirmed'
  | 'ai_suggested'
  | 'unverified'
  | 'missing';

export type ThemeMode = 'light' | 'dark' | 'amoled';
export type AccentColor = 'neutral' | 'indigo' | 'violet' | 'emerald' | 'amber' | 'sky';
export type FontScale = 'sm' | 'md' | 'lg';
export type AppLanguage = 'en' | 'hi';

export interface QuestionOption {
  label: string; // 'A', 'B', 'C', 'D'
  text: string;
}

export interface QRLinkInfo {
  url: string;
  label?: string;
  pageNumber?: number;
  sourceType: 'youtube' | 'publisher' | 'web' | 'unverified';
  isSafe: boolean;
}

export interface Question {
  id: string;
  bookId: string;
  bookTitle: string;
  originalNumber: string;
  questionText: string;
  type: QuestionType;
  options: QuestionOption[];
  correctAnswer: string; // 'A' or 'A,C' or '4.5'
  numericRange?: { min: number; max: number };
  subject: string;
  topic: string;
  chapter: string;
  examName: string;
  examYear?: string;
  marks: number;
  negativeMarks: number;
  difficulty: DifficultyLevel;
  pageNumber?: number;
  pageImageDataUrl?: string; // preserved region/page snapshot
  writtenSolution?: string;
  formulaHint?: string;
  qrLink?: QRLinkInfo;
  extractionConfidence: number; // 0-100 based on structural checks
  verificationStatus: AnswerVerificationStatus;
  sourceOrigin: 'extracted' | 'manual' | 'ai_generated' | 'sample';
  createdAt: number;
  updatedAt: number;
}

export interface Book {
  id: string;
  title: string;
  folder: string;
  examCategory: ExamCategory;
  subject: string;
  fileType: 'pdf' | 'image' | 'text' | 'notes' | 'sample';
  fileHash: string;
  totalPages: number;
  fileSizeBytes: number;
  archived: boolean;
  bookmarkedPages: number[];
  personalNotes: string;
  lastReadPage: number;
  pageSnapshots?: Record<number, string>; // small preview data URLs for verification studio
  createdAt: number;
  updatedAt: number;
}

export type MockMode =
  | 'Full Book'
  | 'Chapter-wise'
  | 'Subject-wise'
  | 'Year-wise PYQ'
  | 'Topic-wise'
  | 'Custom'
  | 'Daily Practice'
  | 'Rapid-Fire'
  | 'Previously Incorrect'
  | 'Bookmarked'
  | 'Weak Topics'
  | 'Adaptive';

export type PaletteStatus =
  | 'not_visited'
  | 'unanswered'
  | 'answered'
  | 'marked_review'
  | 'answered_marked';

export interface AttemptEvent {
  timestamp: number; // ms since test start
  questionId: string;
  questionIndex: number;
  action: 'visit' | 'select' | 'clear' | 'mark' | 'unmark' | 'save_next' | 'submit';
  value?: string;
  previousValue?: string;
}

export interface QuestionResponse {
  questionId: string;
  selectedAnswer: string;
  status: PaletteStatus;
  timeSpentSec: number;
  answerChanges: number;
  shuffledOptionOrder?: string[]; // original labels in displayed order e.g. ['C','A','D','B']
}

export interface MockTestConfig {
  id: string;
  title: string;
  mode: MockMode;
  examTemplate: ExamCategory;
  testStyle: 'exam' | 'practice';
  durationMinutes: number;
  positiveMarks: number;
  negativeMarks: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  allowCalculator: boolean;
  questionIds: string[];
  createdAt: number;
}

export interface TestSession {
  id: string;
  config: MockTestConfig;
  startedAt: number;
  completedAt?: number;
  remainingSeconds: number;
  currentIndex: number;
  responses: Record<string, QuestionResponse>;
  events: AttemptEvent[];
  scratchpadText: string;
  status: 'in_progress' | 'completed';
  result?: TestResultSummary;
}

export interface SubjectBreakdown {
  subject: string;
  total: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  score: number;
  maxScore: number;
  accuracy: number;
}

export interface TestResultSummary {
  totalScore: number;
  maxScore: number;
  percentage: number;
  correctCount: number;
  incorrectCount: number;
  unattemptedCount: number;
  attemptedCount: number;
  accuracy: number;
  negativeMarksLost: number;
  timeConsumedSec: number;
  avgTimePerQuestionSec: number;
  subjectBreakdown: SubjectBreakdown[];
  difficultyBreakdown: Record<DifficultyLevel, { total: number; correct: number }>;
  changedCorrectToWrong: number;
  xpEarned: number;
}

export type MistakeCategory =
  | 'Conceptual'
  | 'Calculation'
  | 'Misread Question'
  | 'Time Management'
  | 'Guessing'
  | 'Formula'
  | 'Silly Mistake';

export interface MistakeEntry {
  id: string;
  questionId: string;
  category: MistakeCategory;
  personalNote: string;
  wrongCount: number;
  lastWrongAt: number;
  mastered: boolean;
}

export interface RevisionItem {
  questionId: string;
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  dueAt: number;
  lastReviewedAt?: number;
  lastConfidence?: 'again' | 'hard' | 'good' | 'easy';
}

export interface AIExplanationCache {
  key: string; // `${questionId}::${mode}`
  questionId: string;
  mode: string;
  content: string;
  model: string;
  createdAt: number;
}

export interface AIConversationMessage {
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
}

export interface DuelMatchRecord {
  id: string;
  mode: '1v1 Battle' | 'Rapid-Fire' | 'Subject Battle' | 'Daily Challenge';
  opponentName: string;
  playerScore: number;
  opponentScore: number;
  accuracy: number;
  xpEarned: number;
  playedAt: number;
  won: boolean;
}

export interface UserProfile {
  name: string;
  email: string;
  authMode: 'guest' | 'email' | 'google';
  targetExam: ExamCategory;
  examDate: string; // YYYY-MM-DD
  dailyTargetQuestions: number;
  xp: number;
  level: number;
  streakDays: number;
  lastStudyDate: string; // YYYY-MM-DD
  onboardingCompleted: boolean;
}

export interface AppSettings {
  theme: ThemeMode;
  accent: AccentColor;
  fontScale: FontScale;
  language: AppLanguage;
  animationsEnabled: boolean;
  defaultDurationMin: number;
  defaultPositiveMarks: number;
  defaultNegativeMarks: number;
  aiEnabled: boolean;
  aiConsentGranted: boolean;
  aiDailyLimit: number;
  aiUsedToday: number;
  aiUsageDate: string;
  parsingProfile: 'Standard PYQ' | 'GATE Technical' | 'UPSC Statement' | 'Coaching Sheet';
  autoQrScan: boolean;
  confidenceThreshold: number;
}

export interface LakshyaExportPayload {
  version: number;
  exportedAt: number;
  profile: UserProfile;
  settings: AppSettings;
  books: Book[];
  questions: Question[];
  sessions: TestSession[];
  mistakes: MistakeEntry[];
  bookmarks: string[];
  revisions: RevisionItem[];
  duels: DuelMatchRecord[];
}
