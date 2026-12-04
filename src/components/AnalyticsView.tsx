import React, { useMemo } from 'react';
import { BarChart3, Lightbulb, TrendingUp } from 'lucide-react';
import { Book, MistakeEntry, Question, TestSession } from '../types/lakshya';

interface AnalyticsViewProps {
  books: Book[];
  questions: Question[];
  sessions: TestSession[];
  mistakes: MistakeEntry[];
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  books,
  questions,
  sessions,
  mistakes,
}) => {
  const completed = useMemo(
    () => sessions.filter((s) => s.status === 'completed' && s.result).sort((a, b) => (a.completedAt || 0) - (b.completedAt || 0)),
    [sessions]
  );

  const metrics = useMemo(() => {
    const subjectMap: Record<string, { right: number; wrong: number; total: number }> = {};
    const diffMap: Record<string, { right: number; total: number }> = {
      Easy: { right: 0, total: 0 },
      Medium: { right: 0, total: 0 },
      Hard: { right: 0, total: 0 },
    };

    let totalTime = 0;
    let totalAttempted = 0;
    let totalCorrect = 0;
    let totalSwitches = 0;

    for (const s of completed) {
      const r = s.result!;
      totalTime += r.timeConsumedSec;
      totalAttempted += r.attemptedCount;
      totalCorrect += r.correctCount;
      totalSwitches += r.changedCorrectToWrong;
      for (const sub of r.subjectBreakdown) {
        if (!subjectMap[sub.subject]) subjectMap[sub.subject] = { right: 0, wrong: 0, total: 0 };
        subjectMap[sub.subject].right += sub.correct;
        subjectMap[sub.subject].wrong += sub.incorrect;
        subjectMap[sub.subject].total += sub.total;
      }
      for (const [d, vals] of Object.entries(r.difficultyBreakdown)) {
        diffMap[d].right += vals.correct;
        diffMap[d].total += vals.total;
      }
    }

    const subjects = Object.entries(subjectMap).map(([name, v]) => ({
      name,
      accuracy: v.right + v.wrong > 0 ? Math.round((v.right / (v.right + v.wrong)) * 100) : 0,
      attempted: v.right + v.wrong,
    }));

    // 28-day heatmap
    const dayCounts: Record<string, number> = {};
    for (const s of completed) {
      const d = new Date(s.completedAt || s.startedAt).toISOString().slice(0, 10);
      dayCounts[d] = (dayCounts[d] || 0) + (s.result?.attemptedCount || 1);
    }
    const heatmapDays = Array.from({ length: 28 }, (_, i) => {
      const dt = new Date(Date.now() - (27 - i) * 86400_000);
      const iso = dt.toISOString().slice(0, 10);
      return { iso, count: dayCounts[iso] || 0 };
    });

    // Rule-based suggestions (zero AI required)
    const suggestions: string[] = [];
    const weakSub = [...subjects].sort((a, b) => a.accuracy - b.accuracy)[0];
    if (weakSub && weakSub.accuracy < 65) {
      suggestions.push(`Prioritize ${weakSub.name} (${weakSub.accuracy}% accuracy) using an Adaptive or Weak-Topic mock.`);
    }
    if (totalSwitches > 0) {
      suggestions.push(`You changed ${totalSwitches} correct answer(s) to incorrect across tests. Trust first instincts unless you spot a clear calculation error.`);
    }
    const activeMistakes = mistakes.filter((m) => !m.mastered).length;
    if (activeMistakes >= 3) {
      suggestions.push(`Clear your Mistake Notebook (${activeMistakes} pending items) before taking another full-length exam.`);
    }
    if (suggestions.length === 0) {
      suggestions.push('Keep maintaining steady daily question volume and reviewing due flashcards in the Revision tab.');
    }

    return {
      overallAcc: totalAttempted > 0 ? Math.round((totalCorrect / totalAttempted) * 100) : 0,
      totalAttempted,
      totalStudyMin: Math.round(totalTime / 60),
      subjects,
      diffMap,
      heatmapDays,
      suggestions,
    };
  }, [completed, mistakes]);

  // SVG Line Chart coordinates
  const trendPoints = useMemo(() => {
    if (completed.length === 0) return '';
    const w = 520;
    const h = 140;
    return completed
      .slice(-10)
      .map((s, idx, arr) => {
        const x = arr.length === 1 ? w / 2 : (idx / (arr.length - 1)) * (w - 40) + 20;
        const y = h - 20 - ((s.result?.accuracy ?? 0) / 100) * (h - 40);
        return `${x},${y}`;
      })
      .join(' ');
  }, [completed]);

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-[var(--lakshya-border)]">
        <h1 className="font-display text-2xl font-bold">Performance Analytics</h1>
        <p className="text-sm text-[var(--lakshya-text-muted)]">
          Grounded entirely in your local test attempts — no fabricated percentiles or synthetic ranks.
        </p>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)]">
          <div className="text-xs text-[var(--lakshya-text-muted)]">Tests Completed</div>
          <div className="font-display font-bold text-2xl mt-1 tabular-nums">{completed.length}</div>
        </div>
        <div className="p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)]">
          <div className="text-xs text-[var(--lakshya-text-muted)]">Cumulative Accuracy</div>
          <div className="font-display font-bold text-2xl mt-1 tabular-nums">{metrics.overallAcc}%</div>
        </div>
        <div className="p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)]">
          <div className="text-xs text-[var(--lakshya-text-muted)]">Study Time Logged</div>
          <div className="font-display font-bold text-2xl mt-1 tabular-nums">{metrics.totalStudyMin} min</div>
        </div>
        <div className="p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)]">
          <div className="text-xs text-[var(--lakshya-text-muted)]">Question Bank Size</div>
          <div className="font-display font-bold text-2xl mt-1 tabular-nums">
            {questions.length} Qs · {books.length} Books
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Accuracy Trend Line Chart */}
        <div className="lg:col-span-7 p-6 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[var(--lakshya-accent)]" />
              Accuracy Trend (Last 10 Tests)
            </h2>
          </div>
          {completed.length === 0 ? (
            <div className="h-36 flex items-center justify-center text-xs text-[var(--lakshya-text-muted)]">
              Complete mock tests to plot your accuracy curve.
            </div>
          ) : (
            <svg viewBox="0 0 520 140" className="w-full h-40 overflow-visible">
              <line x1="20" y1="20" x2="500" y2="20" stroke="var(--lakshya-border)" strokeDasharray="3 3" />
              <line x1="20" y1="70" x2="500" y2="70" stroke="var(--lakshya-border)" strokeDasharray="3 3" />
              <line x1="20" y1="120" x2="500" y2="120" stroke="var(--lakshya-border)" />
              <polyline
                fill="none"
                stroke="var(--lakshya-accent)"
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={trendPoints}
              />
              {completed.slice(-10).map((s, idx, arr) => {
                const x = arr.length === 1 ? 260 : (idx / (arr.length - 1)) * 480 + 20;
                const acc = s.result?.accuracy ?? 0;
                const y = 120 - (acc / 100) * 100;
                return (
                  <g key={s.id}>
                    <circle cx={x} cy={y} r="4" fill="var(--lakshya-accent)" />
                    <text x={x} y={y - 10} textAnchor="middle" fontSize="10" fill="var(--lakshya-text-muted)">
                      {acc}%
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        {/* Subject Mastery Bar Chart */}
        <div className="lg:col-span-5 p-6 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-4">
          <h2 className="font-display font-bold text-base flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[var(--lakshya-accent)]" />
            Subject Mastery
          </h2>
          {metrics.subjects.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--lakshya-text-muted)]">
              No subject statistics recorded yet.
            </div>
          ) : (
            <div className="space-y-3">
              {metrics.subjects.map((sub) => (
                <div key={sub.name} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium">{sub.name}</span>
                    <span className="font-mono tabular-nums text-[var(--lakshya-text-muted)]">
                      {sub.accuracy}% ({sub.attempted} Qs)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--lakshya-surface-muted)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--lakshya-accent)]"
                      style={{ width: `${Math.max(5, sub.accuracy)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Consistency Heatmap + Rule-Based Recommendations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 p-6 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-4">
          <h2 className="font-display font-bold text-base">28-Day Practice Consistency</h2>
          <div className="grid grid-cols-7 gap-2">
            {metrics.heatmapDays.map((day) => {
              const level =
                day.count === 0
                  ? 'bg-[var(--lakshya-surface-muted)]'
                  : day.count < 5
                    ? 'bg-emerald-500/35'
                    : day.count < 15
                      ? 'bg-emerald-500/70'
                      : 'bg-emerald-500';
              return (
                <div
                  key={day.iso}
                  title={`${day.iso}: ${day.count} questions`}
                  className={`h-8 rounded-lg ${level} flex items-center justify-center text-[10px] font-mono tabular-nums`}
                >
                  {day.count > 0 ? day.count : ''}
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-6 p-6 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-4">
          <h2 className="font-display font-bold text-base flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-amber-500" />
            Actionable Improvement Insights
          </h2>
          <ul className="space-y-2.5 text-xs text-[var(--lakshya-text-muted)]">
            {metrics.suggestions.map((tip, i) => (
              <li key={i} className="p-3 rounded-xl bg-[var(--lakshya-surface-muted)] text-[var(--lakshya-text)]">
                {tip}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};
