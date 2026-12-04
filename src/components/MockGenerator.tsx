import React, { useMemo, useState } from 'react';
import { History, Play, RotateCcw, Sliders, Sparkles, Trash2 } from 'lucide-react';
import {
  AppSettings,
  Book,
  DifficultyLevel,
  ExamCategory,
  MistakeEntry,
  MockMode,
  MockTestConfig,
  Question,
  RevisionItem,
  TestSession,
} from '../types/lakshya';
import { selectAdaptiveQuestions } from '../engine/scoring';

const MOCK_MODES: MockMode[] = [
  'Full Book',
  'Subject-wise',
  'Chapter-wise',
  'Year-wise PYQ',
  'Topic-wise',
  'Daily Practice',
  'Rapid-Fire',
  'Previously Incorrect',
  'Bookmarked',
  'Weak Topics',
  'Adaptive',
  'Custom',
];

const EXAM_TEMPLATES: Record<ExamCategory, { pos: number; neg: number; calc: boolean; dur: number }> = {
  GATE: { pos: 2, neg: 0.66, calc: true, dur: 45 },
  'JEE Main': { pos: 4, neg: 1, calc: false, dur: 60 },
  'JEE Advanced': { pos: 4, neg: 1, calc: false, dur: 60 },
  NEET: { pos: 4, neg: 1, calc: false, dur: 60 },
  UPSC: { pos: 2, neg: 0.66, calc: false, dur: 45 },
  SSC: { pos: 2, neg: 0.5, calc: false, dur: 30 },
  Banking: { pos: 1, neg: 0.25, calc: false, dur: 25 },
  Railway: { pos: 1, neg: 0.33, calc: false, dur: 30 },
  CUET: { pos: 5, neg: 1, calc: false, dur: 45 },
  CAT: { pos: 3, neg: 1, calc: true, dur: 40 },
  'UGC NET': { pos: 2, neg: 0, calc: false, dur: 45 },
  'State PSC': { pos: 2, neg: 0.66, calc: false, dur: 45 },
  Teaching: { pos: 1, neg: 0, calc: false, dur: 30 },
  University: { pos: 2, neg: 0, calc: true, dur: 45 },
  School: { pos: 1, neg: 0, calc: false, dur: 30 },
  Custom: { pos: 4, neg: 1, calc: true, dur: 30 },
};

interface MockGeneratorProps {
  books: Book[];
  questions: Question[];
  sessions: TestSession[];
  mistakes: MistakeEntry[];
  revisions: RevisionItem[];
  bookmarks: string[];
  settings: AppSettings;
  defaultBookId?: string;
  onStartSession: (config: MockTestConfig) => void;
  onResumeSession: (sessionId: string) => void;
  onViewResult: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => Promise<void>;
}

export const MockGenerator: React.FC<MockGeneratorProps> = ({
  books,
  questions,
  sessions,
  mistakes,
  revisions,
  bookmarks,
  settings,
  defaultBookId,
  onStartSession,
  onResumeSession,
  onViewResult,
  onDeleteSession,
}) => {
  const [mode, setMode] = useState<MockMode>(defaultBookId ? 'Full Book' : 'Custom');
  const [selectedBookId, setSelectedBookId] = useState<string>(defaultBookId || 'ALL');
  const [selectedSubject, setSelectedSubject] = useState<string>('ALL');
  const [selectedYear, setSelectedYear] = useState<string>('ALL');
  const [difficulty, setDifficulty] = useState<'ALL' | DifficultyLevel>('ALL');
  const [testStyle, setTestStyle] = useState<'exam' | 'practice'>('exam');
  const [examTemplate, setExamTemplate] = useState<ExamCategory>('GATE');
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [durationMinutes, setDurationMinutes] = useState<number>(settings.defaultDurationMin);
  const [positiveMarks, setPositiveMarks] = useState<number>(settings.defaultPositiveMarks);
  const [negativeMarks, setNegativeMarks] = useState<number>(settings.defaultNegativeMarks);
  const [shuffleQuestions, setShuffleQuestions] = useState<boolean>(true);
  const [shuffleOptions, setShuffleOptions] = useState<boolean>(true);
  const [allowCalculator, setAllowCalculator] = useState<boolean>(true);

  const subjects = useMemo(() => ['ALL', ...Array.from(new Set(questions.map((q) => q.subject)))], [questions]);
  const years = useMemo(
    () => ['ALL', ...Array.from(new Set(questions.map((q) => q.examYear).filter(Boolean) as string[])).sort()],
    [questions]
  );

  const candidateQuestions = useMemo(() => {
    const mistakeSet = new Set(mistakes.filter((m) => !m.mastered).map((m) => m.questionId));
    const bookmarkSet = new Set(bookmarks);

    if (mode === 'Adaptive') {
      return selectAdaptiveQuestions({
        allQuestions: questions,
        mistakes,
        revisions,
        sessions,
        limit: questionCount,
      });
    }

    let pool = questions.filter((q) => {
      if (selectedBookId !== 'ALL' && q.bookId !== selectedBookId) return false;
      if (selectedSubject !== 'ALL' && q.subject !== selectedSubject) return false;
      if (selectedYear !== 'ALL' && q.examYear !== selectedYear) return false;
      if (difficulty !== 'ALL' && q.difficulty !== difficulty) return false;
      if (mode === 'Previously Incorrect' && !mistakeSet.has(q.id)) return false;
      if (mode === 'Bookmarked' && !bookmarkSet.has(q.id)) return false;
      return true;
    });

    if (mode === 'Rapid-Fire') {
      pool = pool.filter((q) => q.type !== 'Passage');
    }

    if (shuffleQuestions) {
      pool = [...pool].sort(() => Math.random() - 0.5);
    }

    return pool.slice(0, questionCount);
  }, [
    questions,
    mistakes,
    revisions,
    sessions,
    bookmarks,
    mode,
    selectedBookId,
    selectedSubject,
    selectedYear,
    difficulty,
    shuffleQuestions,
    questionCount,
  ]);

  const applyTemplate = (tpl: ExamCategory) => {
    setExamTemplate(tpl);
    const preset = EXAM_TEMPLATES[tpl];
    if (preset) {
      setPositiveMarks(preset.pos);
      setNegativeMarks(preset.neg);
      setAllowCalculator(preset.calc);
      setDurationMinutes(preset.dur);
    }
  };

  const handleLaunch = () => {
    if (candidateQuestions.length === 0) return;
    const bookName = books.find((b) => b.id === selectedBookId)?.title;
    const title =
      mode === 'Full Book' && bookName
        ? `${bookName} — Mock Test`
        : `${examTemplate} ${mode} (${candidateQuestions.length} Qs)`;

    onStartSession({
      id: `mock_${Date.now()}`,
      title,
      mode,
      examTemplate,
      testStyle,
      durationMinutes: mode === 'Rapid-Fire' ? Math.max(5, Math.ceil(candidateQuestions.length * 0.75)) : durationMinutes,
      positiveMarks,
      negativeMarks,
      shuffleQuestions,
      shuffleOptions,
      allowCalculator,
      questionIds: candidateQuestions.map((q) => q.id),
      createdAt: Date.now(),
    });
  };

  const sortedSessions = useMemo(() => [...sessions].sort((a, b) => b.startedAt - a.startedAt), [sessions]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--lakshya-border)]">
        <div>
          <h1 className="font-display text-2xl font-bold">Unlimited Mock Test Generator</h1>
          <p className="text-sm text-[var(--lakshya-text-muted)]">
            Create unlimited offline mock tests from your local question banks with configurable exam templates.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Builder Form */}
        <div className="lg:col-span-7 bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[var(--lakshya-accent)]" />
              Configure Test Parameters
            </h2>
            <div className="flex items-center gap-1 p-1 bg-[var(--lakshya-surface-muted)] rounded-lg">
              <button
                type="button"
                onClick={() => setTestStyle('exam')}
                className={`px-3 py-1 text-xs font-semibold rounded-md ${
                  testStyle === 'exam' ? 'bg-[var(--lakshya-surface)] shadow-sm' : 'text-[var(--lakshya-text-muted)]'
                }`}
              >
                Exam Mode
              </button>
              <button
                type="button"
                onClick={() => setTestStyle('practice')}
                className={`px-3 py-1 text-xs font-semibold rounded-md ${
                  testStyle === 'practice' ? 'bg-[var(--lakshya-surface)] shadow-sm' : 'text-[var(--lakshya-text-muted)]'
                }`}
              >
                Practice Mode
              </button>
            </div>
          </div>

          {/* Mode Selector */}
          <div>
            <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-2">Mock Test Mode</label>
            <div className="flex flex-wrap gap-1.5">
              {MOCK_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    mode === m
                      ? 'bg-[var(--lakshya-accent)] text-white'
                      : 'bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] text-[var(--lakshya-text-muted)]'
                  }`}
                >
                  {m === 'Adaptive' && <Sparkles className="w-3 h-3 inline mr-1" />}
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-1">Source Book</label>
              <select
                value={selectedBookId}
                onChange={(e) => setSelectedBookId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
              >
                <option value="ALL">All Books ({questions.length} Qs)</option>
                {books
                  .filter((b) => !b.archived)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-1">Subject Filter</label>
              <select
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
              >
                {subjects.map((s) => (
                  <option key={s} value={s}>
                    {s === 'ALL' ? 'All Subjects' : s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-1">Exam Template</label>
              <select
                value={examTemplate}
                onChange={(e) => applyTemplate(e.target.value as ExamCategory)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
              >
                {Object.keys(EXAM_TEMPLATES).map((k) => (
                  <option key={k} value={k}>
                    {k} Marking Pattern
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-1">PYQ Year / Difficulty</label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                  className="px-2.5 py-2 text-xs rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
                >
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y === 'ALL' ? 'All Years' : y}
                    </option>
                  ))}
                </select>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as 'ALL' | DifficultyLevel)}
                  className="px-2.5 py-2 text-xs rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
                >
                  <option value="ALL">Any Difficulty</option>
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[var(--lakshya-border)]">
            <div>
              <label className="block text-[11px] text-[var(--lakshya-text-muted)] mb-1">Questions</label>
              <input
                type="number"
                min={1}
                max={Math.max(1, questions.length)}
                value={questionCount}
                onChange={(e) => setQuestionCount(Math.max(1, Number(e.target.value)))}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--lakshya-text-muted)] mb-1">Duration (Min)</label>
              <input
                type="number"
                min={1}
                max={300}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Math.max(1, Number(e.target.value)))}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--lakshya-text-muted)] mb-1">+ve Marks</label>
              <input
                type="number"
                step="0.5"
                value={positiveMarks}
                onChange={(e) => setPositiveMarks(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--lakshya-text-muted)] mb-1">-ve Marks</label>
              <input
                type="number"
                step="0.01"
                value={negativeMarks}
                onChange={(e) => setNegativeMarks(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] tabular-nums"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={shuffleQuestions} onChange={(e) => setShuffleQuestions(e.target.checked)} />
              Randomize Question Order
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={shuffleOptions} onChange={(e) => setShuffleOptions(e.target.checked)} />
              Shuffle Options (Safe Key Mapping)
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={allowCalculator} onChange={(e) => setAllowCalculator(e.target.checked)} />
              Enable Scientific Calculator
            </label>
          </div>

          <div className="pt-3 border-t border-[var(--lakshya-border)] flex items-center justify-between gap-4">
            <div className="text-xs text-[var(--lakshya-text-muted)] tabular-nums">
              Matched Pool: <strong className="text-[var(--lakshya-text)]">{candidateQuestions.length}</strong> questions ready
            </div>
            <button
              onClick={handleLaunch}
              disabled={candidateQuestions.length === 0}
              className="px-6 py-2.5 rounded-xl bg-[var(--lakshya-accent)] hover:bg-[var(--lakshya-accent-hover)] disabled:opacity-40 text-white text-sm font-semibold flex items-center gap-2 whitespace-nowrap"
            >
              <Play className="w-4 h-4" />
              Start {testStyle === 'exam' ? 'Examination' : 'Practice Session'}
            </button>
          </div>
        </div>

        {/* Past & Active Sessions */}
        <div className="lg:col-span-5 bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] rounded-2xl p-6 space-y-4">
          <h2 className="font-display font-bold text-base flex items-center gap-2">
            <History className="w-4 h-4 text-[var(--lakshya-accent)]" />
            Mock Test History & Saved Sessions
          </h2>

          {sortedSessions.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--lakshya-text-muted)]">
              No mock tests started yet. Configure your parameters on the left and launch an instant offline mock test.
            </div>
          ) : (
            <div className="divide-y divide-[var(--lakshya-border)] max-h-[520px] overflow-y-auto">
              {sortedSessions.map((s) => (
                <div key={s.id} className="py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{s.config.title}</div>
                    <div className="text-xs text-[var(--lakshya-text-muted)] tabular-nums">
                      {s.status === 'in_progress'
                        ? `In Progress · ${Math.ceil(s.remainingSeconds / 60)}m left`
                        : `${s.result?.totalScore ?? 0}/${s.result?.maxScore ?? 0} (${s.result?.accuracy ?? 0}% acc)`}
                      {' · '}
                      {new Date(s.startedAt).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {s.status === 'in_progress' ? (
                      <button
                        onClick={() => onResumeSession(s.id)}
                        className="px-3 py-1.5 rounded-lg bg-[var(--lakshya-accent)] text-white text-xs font-semibold flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" /> Resume
                      </button>
                    ) : (
                      <button
                        onClick={() => onViewResult(s.id)}
                        className="px-3 py-1.5 rounded-lg bg-[var(--lakshya-surface-muted)] hover:bg-[var(--lakshya-accent)] hover:text-white text-xs font-semibold transition-colors"
                      >
                        Report & Replay
                      </button>
                    )}
                    <button
                      onClick={() => onDeleteSession(s.id)}
                      title="Delete attempt"
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
