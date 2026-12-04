import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  Play,
  QrCode,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { AIExplanationCache, AppSettings, Question, TestSession } from '../types/lakshya';
import { isAnswerCorrect } from '../engine/scoring';
import { MathText } from './MathText';

interface TestResultViewProps {
  session: TestSession;
  questionMap: Record<string, Question>;
  settings: AppSettings;
  isOnline: boolean;
  aiCache: AIExplanationCache[];
  onCacheSaved: (item: AIExplanationCache) => Promise<void>;
  onIncrementAiUsage: () => void;
  onConsentAi: () => void;
  onBack: () => void;
  onOpenTutor: (question: Question, userAnswer: string) => void;
  onOpenQr: (question: Question) => void;
}

export const TestResultView: React.FC<TestResultViewProps> = ({
  session,
  questionMap,
  settings,
  isOnline,
  aiCache,
  onCacheSaved,
  onIncrementAiUsage,
  onConsentAi,
  onBack,
  onOpenTutor,
  onOpenQr,
}) => {
  const [tab, setTab] = useState<'overview' | 'replay'>('overview');
  const [solFilter, setSolFilter] = useState<'all' | 'incorrect' | 'correct' | 'unattempted'>('all');
  const [replayStep, setReplayStep] = useState<number>(0);
  const [loadingInlineId, setLoadingInlineId] = useState<string | null>(null);
  const [inlineError, setInlineError] = useState<Record<string, string>>({});

  const result = session.result;

  const reviewItems = useMemo(() => {
    return session.config.questionIds
      .map((id, idx) => {
        const q = questionMap[id];
        if (!q) return null;
        const resp = session.responses[id];
        const sel = resp?.selectedAnswer?.trim() || '';
        const status: 'correct' | 'incorrect' | 'unattempted' = !sel
          ? 'unattempted'
          : isAnswerCorrect(q, sel)
            ? 'correct'
            : 'incorrect';
        return { q, idx: idx + 1, selected: sel, timeSpentSec: resp?.timeSpentSec || 0, status };
      })
      .filter(Boolean) as Array<{
      q: Question;
      idx: number;
      selected: string;
      timeSpentSec: number;
      status: 'correct' | 'incorrect' | 'unattempted';
    }>;
  }, [session, questionMap]);

  const filteredReview = useMemo(() => {
    if (solFilter === 'all') return reviewItems;
    return reviewItems.filter((item) => item.status === solFilter);
  }, [reviewItems, solFilter]);

  const handleGenerateInlineSolution = async (q: Question, selected: string) => {
    const mode = 'Step-by-Step Solution';
    const key = `${q.id}::${mode}`;
    if (aiCache.some((c) => c.key === key)) return;
    if (!isOnline) {
      setInlineError((e) => ({ ...e, [q.id]: 'Offline: connect to generate AI solution.' }));
      return;
    }
    if (!settings.aiConsentGranted) {
      onConsentAi();
      return;
    }
    setLoadingInlineId(q.id);
    setInlineError((e) => ({ ...e, [q.id]: '' }));
    try {
      const resp = await fetch('/api/ai/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionText: q.questionText,
          options: q.options,
          correctAnswer: q.correctAnswer,
          userAnswer: selected,
          mode,
          subject: q.subject,
          topic: q.topic,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to generate solution.');
      await onCacheSaved({
        key,
        questionId: q.id,
        mode,
        content: data.explanation,
        model: data.model || 'gemini-4-hydrogen',
        createdAt: Date.now(),
      });
      onIncrementAiUsage();
    } catch (err: unknown) {
      setInlineError((e) => ({
        ...e,
        [q.id]: err instanceof Error ? err.message : 'Failed to generate solution.',
      }));
    } finally {
      setLoadingInlineId(null);
    }
  };

  const handleDownloadReport = () => {
    const lines = [
      `LAKSHYA Mock Test Report: ${session.config.title}`,
      `Date: ${new Date(session.completedAt || session.startedAt).toLocaleString()}`,
      `Score: ${result?.totalScore ?? 0} / ${result?.maxScore ?? 0} (${result?.percentage ?? 0}%)`,
      `Accuracy: ${result?.accuracy ?? 0}% | Correct: ${result?.correctCount ?? 0} | Incorrect: ${result?.incorrectCount ?? 0} | Unattempted: ${result?.unattemptedCount ?? 0}`,
      `Negative Marks Lost: ${result?.negativeMarksLost ?? 0}`,
      '',
      'Question Review & Solutions:',
      ...reviewItems.map(
        (r) =>
          `Q${r.idx} (${r.status.toUpperCase()}) | Selected: ${r.selected || '-'} | Correct: ${r.q.correctAnswer} | Time: ${r.timeSpentSec}s\n${r.q.questionText}\nSolution: ${r.q.writtenSolution || 'N/A'}\n`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LAKSHYA_Report_${session.id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!result) return null;

  const activeReplayEvent = session.events[replayStep];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--lakshya-border)]">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2 rounded-lg bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] hover:border-[var(--lakshya-accent)]"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="font-display text-xl font-bold">{session.config.title}</h1>
            <div className="text-xs text-[var(--lakshya-text-muted)] tabular-nums">
              Submitted {new Date(session.completedAt || session.startedAt).toLocaleString()} · +{result.xpEarned} XP Earned
            </div>
          </div>
        </div>

        <button
          onClick={handleDownloadReport}
          className="px-4 py-2 rounded-xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          Export Report
        </button>
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1 p-1 bg-[var(--lakshya-surface-muted)] rounded-xl w-fit">
        <button
          onClick={() => setTab('overview')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            tab === 'overview' ? 'bg-[var(--lakshya-surface)] shadow-sm' : 'text-[var(--lakshya-text-muted)]'
          }`}
        >
          Score & Solutions ({reviewItems.length})
        </button>
        <button
          onClick={() => setTab('replay')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            tab === 'replay' ? 'bg-[var(--lakshya-surface)] shadow-sm' : 'text-[var(--lakshya-text-muted)]'
          }`}
        >
          Attempt Replay ({session.events.length} events)
        </button>
      </div>

      {tab === 'overview' && (
        <div className="space-y-8">
          {/* Primary Score Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)]">
              <div className="text-xs text-[var(--lakshya-text-muted)]">Total Score</div>
              <div className="font-display font-bold text-2xl mt-1 tabular-nums">
                {result.totalScore} / {result.maxScore}
              </div>
              <div className="text-xs text-[var(--lakshya-accent)] font-semibold tabular-nums">{result.percentage}%</div>
            </div>
            <div className="p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)]">
              <div className="text-xs text-[var(--lakshya-text-muted)]">Accuracy</div>
              <div className="font-display font-bold text-2xl mt-1 tabular-nums">{result.accuracy}%</div>
              <div className="text-xs text-[var(--lakshya-text-muted)] tabular-nums">{result.attemptedCount} attempted</div>
            </div>
            <div className="p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)]">
              <div className="text-xs text-[var(--lakshya-text-muted)]">Correct / Wrong</div>
              <div className="font-display font-bold text-2xl mt-1 tabular-nums">
                <span className="text-emerald-500">{result.correctCount}</span> /{' '}
                <span className="text-rose-500">{result.incorrectCount}</span>
              </div>
              <div className="text-xs text-[var(--lakshya-text-muted)] tabular-nums">{result.unattemptedCount} skipped</div>
            </div>
            <div className="p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)]">
              <div className="text-xs text-[var(--lakshya-text-muted)]">Negative Marks Lost</div>
              <div className="font-display font-bold text-2xl mt-1 text-rose-500 tabular-nums">
                -{result.negativeMarksLost}
              </div>
              <div className="text-xs text-[var(--lakshya-text-muted)] tabular-nums">
                {result.changedCorrectToWrong} right→wrong switches
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)]">
              <div className="text-xs text-[var(--lakshya-text-muted)]">Time Consumed</div>
              <div className="font-display font-bold text-2xl mt-1 tabular-nums">
                {Math.floor(result.timeConsumedSec / 60)}m {result.timeConsumedSec % 60}s
              </div>
              <div className="text-xs text-[var(--lakshya-text-muted)] tabular-nums">
                {result.avgTimePerQuestionSec}s avg / Q
              </div>
            </div>
          </div>

          {/* Subject-wise table */}
          <div className="bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] rounded-2xl p-6 space-y-4">
            <h2 className="font-display font-bold text-base">Subject-Wise Performance</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--lakshya-border)] text-[var(--lakshya-text-muted)] text-left">
                    <th className="py-2 pr-4 font-medium">Subject</th>
                    <th className="py-2 px-3 font-medium text-right">Questions</th>
                    <th className="py-2 px-3 font-medium text-right">Correct</th>
                    <th className="py-2 px-3 font-medium text-right">Incorrect</th>
                    <th className="py-2 px-3 font-medium text-right">Accuracy</th>
                    <th className="py-2 pl-3 font-medium text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--lakshya-border)] tabular-nums">
                  {result.subjectBreakdown.map((sub) => (
                    <tr key={sub.subject}>
                      <td className="py-2.5 pr-4 font-semibold">{sub.subject}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{sub.total}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-500">{sub.correct}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-rose-500">{sub.incorrect}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{sub.accuracy}%</td>
                      <td className="py-2.5 pl-3 text-right font-mono font-semibold">
                        {sub.score} / {sub.maxScore}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Detailed Question-by-Question Solutions (Always Visible Right After Submit) */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-lg">Question-by-Question Solutions</h2>
                <p className="text-xs text-[var(--lakshya-text-muted)]">
                  Compare your response against the official answer key, diagrams, and step-by-step explanations.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'all', label: `All (${reviewItems.length})` },
                  { id: 'incorrect', label: `Incorrect (${result.incorrectCount})` },
                  { id: 'correct', label: `Correct (${result.correctCount})` },
                  { id: 'unattempted', label: `Skipped (${result.unattemptedCount})` },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setSolFilter(f.id as typeof solFilter)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                      solFilter === f.id
                        ? 'bg-[var(--lakshya-accent)] text-white'
                        : 'bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              {filteredReview.map((item) => {
                const cachedAi = aiCache.find((c) => c.key === `${item.q.id}::Step-by-Step Solution`);
                const selectedSet = new Set(item.selected.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean));
                const correctSet = new Set(item.q.correctAnswer.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean));

                return (
                  <div
                    key={item.q.id}
                    className="p-5 sm:p-6 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs pb-3 border-b border-[var(--lakshya-border)]">
                      <div className="flex items-center gap-2 font-semibold">
                        {item.status === 'correct' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                        ) : item.status === 'incorrect' ? (
                          <XCircle className="w-4 h-4 text-rose-500" />
                        ) : (
                          <Clock className="w-4 h-4 text-amber-500" />
                        )}
                        <span>
                          Q{item.idx} · {item.status.toUpperCase()} · {item.q.subject} · {item.q.topic}
                        </span>
                      </div>
                      <div className="font-mono tabular-nums text-[var(--lakshya-text-muted)]">
                        Time: {item.timeSpentSec}s · Your Ans: <strong>{item.selected || 'Skipped'}</strong> · Key:{' '}
                        <strong>{item.q.correctAnswer || 'Unverified'}</strong>
                      </div>
                    </div>

                    <div className="text-sm leading-relaxed">
                      <MathText text={item.q.questionText} />
                    </div>

                    {item.q.pageImageDataUrl && (
                      <img
                        src={item.q.pageImageDataUrl}
                        alt={`Diagram for Q${item.idx}`}
                        referrerPolicy="no-referrer"
                        className="max-h-64 rounded-xl border border-[var(--lakshya-border)] object-contain bg-white"
                      />
                    )}

                    {/* Options Comparison */}
                    {item.q.options.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        {item.q.options.map((opt) => {
                          const isCorrectOpt = correctSet.has(opt.label.toUpperCase());
                          const isSelectedOpt = selectedSet.has(opt.label.toUpperCase());
                          const styleClass = isCorrectOpt
                            ? 'bg-emerald-500/10 border-emerald-500/40'
                            : isSelectedOpt
                              ? 'bg-rose-500/10 border-rose-500/40'
                              : 'bg-[var(--lakshya-bg)] border-[var(--lakshya-border)]';
                          return (
                            <div key={opt.label} className={`p-3 rounded-xl border flex items-start gap-2 ${styleClass}`}>
                              <span className="font-mono font-bold shrink-0">{opt.label}.</span>
                              <span className="flex-1">
                                <MathText text={opt.text} />
                              </span>
                              {isCorrectOpt && (
                                <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                                  Correct
                                </span>
                              )}
                              {!isCorrectOpt && isSelectedOpt && (
                                <span className="text-[10px] font-semibold text-rose-500 shrink-0">Your Choice</span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Solution Display */}
                    {item.q.writtenSolution ? (
                      <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs sm:text-sm space-y-1.5">
                        <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5" />
                          Solution & Explanation
                        </div>
                        <MathText text={item.q.writtenSolution} />
                        {item.q.formulaHint && (
                          <div className="pt-1.5 text-xs font-mono text-[var(--lakshya-text-muted)]">
                            Formula: <MathText text={item.q.formulaHint} />
                          </div>
                        )}
                      </div>
                    ) : cachedAi ? (
                      <div className="p-4 rounded-xl bg-[var(--lakshya-surface-muted)] text-xs sm:text-sm space-y-1.5">
                        <div className="text-xs font-semibold text-[var(--lakshya-accent)] flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5" />
                          AI-Generated Step-by-Step Solution (Verify with Official Key)
                        </div>
                        <MathText text={cachedAi.content} />
                      </div>
                    ) : (
                      <div className="p-3.5 rounded-xl bg-[var(--lakshya-surface-muted)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--lakshya-text-muted)]">
                        <span>No written explanation was included for this question in the uploaded PDF.</span>
                        <button
                          onClick={() => handleGenerateInlineSolution(item.q, item.selected)}
                          disabled={loadingInlineId === item.q.id}
                          className="px-3 py-1.5 rounded-lg bg-[var(--lakshya-accent)] text-white font-semibold flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          {loadingInlineId === item.q.id ? 'Generating Solution...' : 'Generate Solution (AI)'}
                        </button>
                      </div>
                    )}

                    {inlineError[item.q.id] && (
                      <div className="text-xs text-rose-500">{inlineError[item.q.id]}</div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {item.q.qrLink?.url && (
                        <button
                          onClick={() => onOpenQr(item.q)}
                          className="px-3 py-1.5 rounded-lg bg-[var(--lakshya-accent)] text-white text-xs font-semibold flex items-center gap-1.5"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          Watch Original Solution
                        </button>
                      )}
                      <button
                        onClick={() => onOpenTutor(item.q, item.selected)}
                        className="px-3 py-1.5 rounded-lg bg-[var(--lakshya-surface-muted)] hover:border-[var(--lakshya-accent)] border border-transparent text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[var(--lakshya-accent)]" />
                        Ask Follow-Up Doubt
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === 'replay' && (
        <div className="bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-base">Mock Test Attempt Replay</h2>
              <p className="text-xs text-[var(--lakshya-text-muted)]">
                Step through your exact navigation sequence, answer switches, and time spent per question.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setReplayStep((s) => Math.max(0, s - 1))}
                disabled={replayStep === 0}
                className="px-3 py-1.5 rounded-lg border border-[var(--lakshya-border)] text-xs disabled:opacity-40"
              >
                Prev Event
              </button>
              <button
                onClick={() => setReplayStep((s) => Math.min(session.events.length - 1, s + 1))}
                disabled={replayStep >= session.events.length - 1}
                className="px-3 py-1.5 rounded-lg bg-[var(--lakshya-accent)] text-white text-xs font-semibold disabled:opacity-40 flex items-center gap-1"
              >
                <Play className="w-3 h-3" /> Next Event
              </button>
            </div>
          </div>

          {activeReplayEvent ? (
            <div className="p-4 rounded-xl bg-[var(--lakshya-surface-muted)] space-y-2 text-xs">
              <div className="font-mono tabular-nums font-semibold">
                Event #{replayStep + 1} at +{Math.round(activeReplayEvent.timestamp / 1000)}s · Question{' '}
                {activeReplayEvent.questionIndex + 1} · Action: {activeReplayEvent.action.toUpperCase()}
              </div>
              {activeReplayEvent.value && (
                <div>
                  Selected: <strong>{activeReplayEvent.value}</strong>
                  {activeReplayEvent.previousValue ? ` (changed from ${activeReplayEvent.previousValue})` : ''}
                </div>
              )}
              <div className="text-[var(--lakshya-text-muted)]">
                {questionMap[activeReplayEvent.questionId]?.questionText}
              </div>
            </div>
          ) : (
            <div className="text-xs text-[var(--lakshya-text-muted)]">No attempt events recorded for this test.</div>
          )}

          {/* Time Allocation Bar Chart */}
          <div className="space-y-2 pt-2 border-t border-[var(--lakshya-border)]">
            <div className="text-xs font-semibold">Time Spent per Question</div>
            <div className="space-y-2">
              {reviewItems.map((item) => {
                const maxTime = Math.max(10, ...reviewItems.map((r) => r.timeSpentSec));
                const widthPct = Math.round((item.timeSpentSec / maxTime) * 100);
                return (
                  <div key={item.q.id} className="flex items-center gap-3 text-xs tabular-nums">
                    <span className="w-10 font-mono">Q{item.idx}</span>
                    <div className="flex-1 h-2.5 rounded-full bg-[var(--lakshya-surface-muted)] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          item.status === 'correct'
                            ? 'bg-emerald-500'
                            : item.status === 'incorrect'
                              ? 'bg-rose-500'
                              : 'bg-amber-500'
                        }`}
                        style={{ width: `${Math.max(4, widthPct)}%` }}
                      />
                    </div>
                    <span className="w-12 text-right font-mono">{item.timeSpentSec}s</span>
                    <span className="w-20 text-right capitalize text-[var(--lakshya-text-muted)]">{item.status}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
