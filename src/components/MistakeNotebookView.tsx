import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Play, QrCode, RotateCcw, Sparkles } from 'lucide-react';
import { MistakeCategory, MistakeEntry, Question } from '../types/lakshya';
import { MathText } from './MathText';

const MISTAKE_CATEGORIES: MistakeCategory[] = [
  'Conceptual',
  'Calculation',
  'Misread Question',
  'Time Management',
  'Guessing',
  'Formula',
  'Silly Mistake',
];

interface MistakeNotebookViewProps {
  mistakes: MistakeEntry[];
  questionMap: Record<string, Question>;
  onUpdateMistake: (entry: MistakeEntry) => Promise<void>;
  onRetryMistakes: (questionIds: string[]) => void;
  onOpenTutor: (question: Question) => void;
  onOpenQr: (question: Question) => void;
}

export const MistakeNotebookView: React.FC<MistakeNotebookViewProps> = ({
  mistakes,
  questionMap,
  onUpdateMistake,
  onRetryMistakes,
  onOpenTutor,
  onOpenQr,
}) => {
  const [statusFilter, setStatusFilter] = useState<'active' | 'mastered'>('active');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | MistakeCategory>('ALL');

  const entriesWithQ = useMemo(() => {
    return mistakes
      .map((m) => ({ entry: m, q: questionMap[m.questionId] }))
      .filter((item): item is { entry: MistakeEntry; q: Question } => Boolean(item.q))
      .filter((item) => (statusFilter === 'active' ? !item.entry.mastered : item.entry.mastered))
      .filter((item) => categoryFilter === 'ALL' || item.entry.category === categoryFilter)
      .sort((a, b) => b.entry.wrongCount - a.entry.wrongCount || b.entry.lastWrongAt - a.entry.lastWrongAt);
  }, [mistakes, questionMap, statusFilter, categoryFilter]);

  const activeIds = useMemo(
    () => mistakes.filter((m) => !m.mastered && questionMap[m.questionId]).map((m) => m.questionId),
    [mistakes, questionMap]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--lakshya-border)]">
        <div>
          <h1 className="font-display text-2xl font-bold">Mistake Notebook</h1>
          <p className="text-sm text-[var(--lakshya-text-muted)]">
            Incorrect answers from mock tests are automatically captured here for root-cause tagging and re-practice.
          </p>
        </div>

        <button
          onClick={() => onRetryMistakes(activeIds)}
          disabled={activeIds.length === 0}
          className="px-4 py-2.5 rounded-xl bg-[var(--lakshya-accent)] hover:bg-[var(--lakshya-accent-hover)] disabled:opacity-40 text-white text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Play className="w-4 h-4" />
          Retry {activeIds.length} Mistakes
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[var(--lakshya-surface-muted)] rounded-xl">
          <button
            onClick={() => setStatusFilter('active')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
              statusFilter === 'active' ? 'bg-[var(--lakshya-surface)] shadow-sm' : 'text-[var(--lakshya-text-muted)]'
            }`}
          >
            Active ({mistakes.filter((m) => !m.mastered).length})
          </button>
          <button
            onClick={() => setStatusFilter('mastered')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
              statusFilter === 'mastered' ? 'bg-[var(--lakshya-surface)] shadow-sm' : 'text-[var(--lakshya-text-muted)]'
            }`}
          >
            Mastered ({mistakes.filter((m) => m.mastered).length})
          </button>
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | MistakeCategory)}
          className="px-3 py-2 text-xs rounded-lg bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)]"
        >
          <option value="ALL">All Mistake Categories</option>
          {MISTAKE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {entriesWithQ.length === 0 ? (
        <div className="p-12 text-center rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-2">
          <CheckCircle2 className="w-9 h-9 mx-auto text-emerald-500" />
          <div className="font-display font-semibold text-base">
            {statusFilter === 'active' ? 'No pending mistakes' : 'No mastered mistakes yet'}
          </div>
          <p className="text-xs text-[var(--lakshya-text-muted)] max-w-md mx-auto">
            Attempt a mock test to automatically log any incorrect questions with repetition tracking.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {entriesWithQ.map(({ entry, q }) => (
            <div
              key={entry.id}
              className="p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="w-4 h-4 text-rose-500" />
                  <span>
                    {q.subject} · {q.topic} · {q.originalNumber}
                  </span>
                  <span className="text-rose-500 font-mono tabular-nums">· Missed {entry.wrongCount}x</span>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={entry.category}
                    onChange={(e) => onUpdateMistake({ ...entry, category: e.target.value as MistakeCategory })}
                    className="px-2.5 py-1 text-xs rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
                  >
                    {MISTAKE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => onUpdateMistake({ ...entry, mastered: !entry.mastered })}
                    className="px-3 py-1 rounded-lg border border-[var(--lakshya-border)] hover:border-emerald-500 text-xs font-semibold flex items-center gap-1"
                  >
                    {entry.mastered ? <RotateCcw className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3 text-emerald-500" />}
                    {entry.mastered ? 'Reopen' : 'Mark Mastered'}
                  </button>
                </div>
              </div>

              <div className="text-sm">
                <MathText text={q.questionText} />
              </div>

              <div className="text-xs text-[var(--lakshya-text-muted)]">
                Official Key: <strong className="text-[var(--lakshya-text)]">{q.correctAnswer}</strong>
                {q.writtenSolution && ` · ${q.writtenSolution.slice(0, 140)}...`}
              </div>

              <div>
                <input
                  type="text"
                  value={entry.personalNote}
                  onChange={(e) => onUpdateMistake({ ...entry, personalNote: e.target.value })}
                  placeholder="Write personal takeaway (e.g., forgot negative sign in integration limit)..."
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {q.qrLink?.url && (
                  <button
                    onClick={() => onOpenQr(q)}
                    className="px-3 py-1.5 rounded-lg bg-[var(--lakshya-accent)] text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <QrCode className="w-3.5 h-3.5" /> Watch Original Solution
                  </button>
                )}
                <button
                  onClick={() => onOpenTutor(q)}
                  className="px-3 py-1.5 rounded-lg bg-[var(--lakshya-surface-muted)] text-xs font-semibold flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[var(--lakshya-accent)]" /> Solution & AI Doubt
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
