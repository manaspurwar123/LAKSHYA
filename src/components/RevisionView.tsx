import React, { useMemo, useState } from 'react';
import { CheckCircle2, Eye, Layers, QrCode, RotateCcw } from 'lucide-react';
import { MistakeEntry, Question, RevisionItem } from '../types/lakshya';
import { MathText } from './MathText';
import { scheduleNextRevision } from '../engine/scoring';

interface RevisionViewProps {
  questions: Question[];
  revisions: RevisionItem[];
  mistakes: MistakeEntry[];
  bookmarks: string[];
  onSaveRevision: (item: RevisionItem) => Promise<void>;
  onOpenQr: (question: Question) => void;
}

export const RevisionView: React.FC<RevisionViewProps> = ({
  questions,
  revisions,
  mistakes,
  bookmarks,
  onSaveRevision,
  onOpenQr,
}) => {
  const [queueFilter, setQueueFilter] = useState<'due' | 'mistakes' | 'bookmarks' | 'formulas'>('due');
  const [flipped, setFlipped] = useState(false);
  const [cardIndex, setCardIndex] = useState(0);

  const revMap = useMemo(() => new Map(revisions.map((r) => [r.questionId, r])), [revisions]);
  const mistakeSet = useMemo(() => new Set(mistakes.filter((m) => !m.mastered).map((m) => m.questionId)), [mistakes]);
  const bookmarkSet = useMemo(() => new Set(bookmarks), [bookmarks]);

  const activeQueue = useMemo(() => {
    const now = Date.now();
    const withAnswers = questions.filter((q) => Boolean(q.correctAnswer?.trim()));
    if (queueFilter === 'mistakes') return withAnswers.filter((q) => mistakeSet.has(q.id));
    if (queueFilter === 'bookmarks') return withAnswers.filter((q) => bookmarkSet.has(q.id));
    if (queueFilter === 'formulas') return withAnswers.filter((q) => Boolean(q.formulaHint || q.writtenSolution));
    // 'due': prioritized by due revisions + mistakes + unreviewed
    return withAnswers
      .filter((q) => {
        const rev = revMap.get(q.id);
        return !rev || rev.dueAt <= now;
      })
      .sort((a, b) => {
        const am = mistakeSet.has(a.id) ? 1 : 0;
        const bm = mistakeSet.has(b.id) ? 1 : 0;
        return bm - am;
      });
  }, [questions, queueFilter, mistakeSet, bookmarkSet, revMap]);

  const currentCard = activeQueue[cardIndex] || activeQueue[0] || null;

  const handleRate = async (confidence: 'again' | 'hard' | 'good' | 'easy') => {
    if (!currentCard) return;
    const nextItem = scheduleNextRevision(revMap.get(currentCard.id), currentCard.id, confidence);
    await onSaveRevision(nextItem);
    setFlipped(false);
    setCardIndex((i) => (i + 1 < activeQueue.length ? i + 1 : 0));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--lakshya-border)]">
        <div>
          <h1 className="font-display text-2xl font-bold">Smart Spaced Repetition</h1>
          <p className="text-sm text-[var(--lakshya-text-muted)]">
            Local SM-2 adaptive interval flashcards — works 100% offline with zero AI required.
          </p>
        </div>

        <div className="text-xs font-mono tabular-nums text-[var(--lakshya-text-muted)]">
          Queue: {activeQueue.length} cards · Reviewed total: {revisions.length}
        </div>
      </div>

      {/* Queue Filters */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'due', label: 'Due Today' },
          { id: 'mistakes', label: `Mistakes (${mistakeSet.size})` },
          { id: 'bookmarks', label: `Bookmarked (${bookmarkSet.size})` },
          { id: 'formulas', label: 'Formula & Solution Deck' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => {
              setQueueFilter(tab.id as typeof queueFilter);
              setCardIndex(0);
              setFlipped(false);
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
              queueFilter === tab.id
                ? 'bg-[var(--lakshya-accent)] text-white'
                : 'bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {!currentCard ? (
        <div className="p-12 text-center rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-2">
          <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-500" />
          <div className="font-display font-bold text-base">Revision Queue Complete</div>
          <p className="text-xs text-[var(--lakshya-text-muted)]">
            All cards in this filter have been scheduled for future intervals. Switch to Formula Deck to keep practicing.
          </p>
        </div>
      ) : (
        <div className="max-w-3xl mx-auto bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between text-xs text-[var(--lakshya-text-muted)] tabular-nums">
            <span className="flex items-center gap-1.5 font-semibold">
              <Layers className="w-4 h-4 text-[var(--lakshya-accent)]" />
              Card {Math.min(cardIndex + 1, activeQueue.length)} of {activeQueue.length} · {currentCard.subject} ·{' '}
              {currentCard.topic}
            </span>
            {revMap.get(currentCard.id) && (
              <span className="font-mono">
                Interval: {revMap.get(currentCard.id)?.intervalDays}d · Ease: {revMap.get(currentCard.id)?.easeFactor}
              </span>
            )}
          </div>

          <div className="p-5 rounded-xl bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] space-y-4">
            <div className="text-base leading-relaxed">
              <MathText text={currentCard.questionText} />
            </div>
            {currentCard.options.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 text-xs">
                {currentCard.options.map((opt) => (
                  <div key={opt.label} className="p-2.5 rounded-lg bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)]">
                    <span className="font-mono font-bold mr-2">{opt.label}.</span>
                    <MathText text={opt.text} />
                  </div>
                ))}
              </div>
            )}
          </div>

          {!flipped ? (
            <button
              onClick={() => setFlipped(true)}
              className="w-full py-3 rounded-xl bg-[var(--lakshya-accent)] hover:bg-[var(--lakshya-accent-hover)] text-white text-sm font-semibold flex items-center justify-center gap-2"
            >
              <Eye className="w-4 h-4" />
              Reveal Answer & Formula
            </button>
          ) : (
            <div className="space-y-5">
              <div className="p-5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2.5 text-sm">
                <div className="font-bold text-emerald-700 dark:text-emerald-300">
                  Correct Answer: {currentCard.correctAnswer}
                </div>
                {currentCard.formulaHint && (
                  <div className="text-xs font-mono">
                    Formula: <MathText text={currentCard.formulaHint} />
                  </div>
                )}
                {currentCard.writtenSolution && (
                  <div className="text-xs leading-relaxed">
                    <MathText text={currentCard.writtenSolution} />
                  </div>
                )}
                {currentCard.qrLink?.url && (
                  <button
                    onClick={() => onOpenQr(currentCard)}
                    className="mt-1 px-3 py-1.5 rounded-lg bg-[var(--lakshya-accent)] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <QrCode className="w-3.5 h-3.5" /> Watch Original Solution
                  </button>
                )}
              </div>

              <div className="space-y-2">
                <div className="text-xs text-center text-[var(--lakshya-text-muted)]">
                  Rate recall confidence to schedule next revision interval
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    onClick={() => handleRate('again')}
                    className="py-2.5 px-3 rounded-xl border border-rose-500/40 text-rose-500 hover:bg-rose-500/10 text-xs font-semibold flex items-center justify-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Again (1d)
                  </button>
                  <button
                    onClick={() => handleRate('hard')}
                    className="py-2.5 px-3 rounded-xl border border-amber-500/40 text-amber-600 dark:text-amber-300 hover:bg-amber-500/10 text-xs font-semibold"
                  >
                    Hard
                  </button>
                  <button
                    onClick={() => handleRate('good')}
                    className="py-2.5 px-3 rounded-xl bg-[var(--lakshya-accent)] text-white text-xs font-semibold"
                  >
                    Good
                  </button>
                  <button
                    onClick={() => handleRate('easy')}
                    className="py-2.5 px-3 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
                  >
                    Easy
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
