import {
  DifficultyLevel,
  MistakeEntry,
  Question,
  QuestionResponse,
  RevisionItem,
  SubjectBreakdown,
  TestResultSummary,
  TestSession,
} from '../types/lakshya';

export function isAnswerCorrect(question: Question, selectedRaw: string): boolean {
  const selected = (selectedRaw || '').trim();
  const expected = (question.correctAnswer || '').trim();
  if (!selected || !expected) return false;

  if (question.type === 'NAT') {
    const numSel = Number(selected);
    if (Number.isNaN(numSel)) return false;
    if (question.numericRange) {
      return numSel >= question.numericRange.min && numSel <= question.numericRange.max;
    }
    const numExp = Number(expected);
    if (!Number.isNaN(numExp)) {
      return Math.abs(numSel - numExp) <= 0.01;
    }
    return selected.toLowerCase() === expected.toLowerCase();
  }

  if (question.type === 'MSQ') {
    const selSet = selected
      .toUpperCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .sort()
      .join(',');
    const expSet = expected
      .toUpperCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .sort()
      .join(',');
    return selSet.length > 0 && selSet === expSet;
  }

  return selected.toUpperCase() === expected.toUpperCase();
}

export function evaluateTestSession(session: TestSession, questionMap: Record<string, Question>): TestResultSummary {
  const { config, responses, events } = session;
  let totalScore = 0;
  let maxScore = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let unattemptedCount = 0;
  let negativeMarksLost = 0;
  let timeConsumedSec = 0;

  const subjectStats: Record<string, SubjectBreakdown> = {};
  const diffStats: Record<DifficultyLevel, { total: number; correct: number }> = {
    Easy: { total: 0, correct: 0 },
    Medium: { total: 0, correct: 0 },
    Hard: { total: 0, correct: 0 },
  };

  for (const qId of config.questionIds) {
    const q = questionMap[qId];
    if (!q) continue;

    const posMarks = q.marks || config.positiveMarks;
    const negMarks = q.type === 'NAT' || q.type === 'MSQ' ? 0 : (q.negativeMarks ?? config.negativeMarks);
    maxScore += posMarks;

    if (!subjectStats[q.subject]) {
      subjectStats[q.subject] = {
        subject: q.subject,
        total: 0,
        correct: 0,
        incorrect: 0,
        unattempted: 0,
        score: 0,
        maxScore: 0,
        accuracy: 0,
      };
    }
    subjectStats[q.subject].total += 1;
    subjectStats[q.subject].maxScore += posMarks;
    diffStats[q.difficulty].total += 1;

    const resp: QuestionResponse | undefined = responses[qId];
    const selected = resp?.selectedAnswer?.trim() || '';
    timeConsumedSec += resp?.timeSpentSec || 0;

    if (!selected) {
      unattemptedCount += 1;
      subjectStats[q.subject].unattempted += 1;
    } else if (!q.correctAnswer) {
      // Unverified/missing key questions are not penalized
      unattemptedCount += 1;
    } else if (isAnswerCorrect(q, selected)) {
      correctCount += 1;
      totalScore += posMarks;
      subjectStats[q.subject].correct += 1;
      subjectStats[q.subject].score += posMarks;
      diffStats[q.difficulty].correct += 1;
    } else {
      incorrectCount += 1;
      totalScore -= negMarks;
      negativeMarksLost += negMarks;
      subjectStats[q.subject].incorrect += 1;
      subjectStats[q.subject].score -= negMarks;
    }
  }

  // Analyze replay events for correct->wrong switches
  let changedCorrectToWrong = 0;
  const selectionsByQ: Record<string, string[]> = {};
  for (const ev of events) {
    if (ev.action === 'select' && ev.value) {
      if (!selectionsByQ[ev.questionId]) selectionsByQ[ev.questionId] = [];
      selectionsByQ[ev.questionId].push(ev.value);
    }
  }
  for (const [qId, seq] of Object.entries(selectionsByQ)) {
    const q = questionMap[qId];
    if (!q || seq.length < 2) continue;
    const hadCorrect = seq.slice(0, -1).some((ans) => isAnswerCorrect(q, ans));
    const finalWrong = !isAnswerCorrect(q, seq[seq.length - 1]);
    if (hadCorrect && finalWrong) changedCorrectToWrong += 1;
  }

  const attemptedCount = correctCount + incorrectCount;
  const accuracy = attemptedCount > 0 ? Math.round((correctCount / attemptedCount) * 100) : 0;
  const percentage = maxScore > 0 ? Math.max(0, Math.round((totalScore / maxScore) * 100)) : 0;

  const subjectBreakdown = Object.values(subjectStats).map((s) => {
    const subAttempted = s.correct + s.incorrect;
    return {
      ...s,
      score: Number(s.score.toFixed(2)),
      accuracy: subAttempted > 0 ? Math.round((s.correct / subAttempted) * 100) : 0,
    };
  });

  const xpEarned = Math.max(10, correctCount * 15 + attemptedCount * 3);

  return {
    totalScore: Number(totalScore.toFixed(2)),
    maxScore: Number(maxScore.toFixed(2)),
    percentage,
    correctCount,
    incorrectCount,
    unattemptedCount,
    attemptedCount,
    accuracy,
    negativeMarksLost: Number(negativeMarksLost.toFixed(2)),
    timeConsumedSec,
    avgTimePerQuestionSec: config.questionIds.length > 0 ? Math.round(timeConsumedSec / config.questionIds.length) : 0,
    subjectBreakdown,
    difficultyBreakdown: diffStats,
    changedCorrectToWrong,
    xpEarned,
  };
}

/**
 * Rule-based SM-2 Spaced Repetition Scheduler (100% local, zero AI)
 */
export function scheduleNextRevision(
  current: RevisionItem | undefined,
  questionId: string,
  confidence: 'again' | 'hard' | 'good' | 'easy'
): RevisionItem {
  const now = Date.now();
  const prev = current ?? {
    questionId,
    intervalDays: 1,
    easeFactor: 2.5,
    repetitions: 0,
    dueAt: now,
  };

  const quality = confidence === 'again' ? 1 : confidence === 'hard' ? 3 : confidence === 'good' ? 4 : 5;
  let repetitions = prev.repetitions;
  let intervalDays = prev.intervalDays;
  let easeFactor = prev.easeFactor;

  if (quality < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    if (repetitions === 0) intervalDays = 1;
    else if (repetitions === 1) intervalDays = 3;
    else intervalDays = Math.round(prev.intervalDays * prev.easeFactor);
    repetitions += 1;
  }

  easeFactor = Math.max(1.3, prev.easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));

  return {
    questionId,
    intervalDays,
    easeFactor: Number(easeFactor.toFixed(2)),
    repetitions,
    dueAt: now + intervalDays * 86400_000,
    lastReviewedAt: now,
    lastConfidence: confidence,
  };
}

/**
 * Rule-based Adaptive Mock Selection (prioritizes mistakes, weak topics, due revisions, and unattempted items)
 */
export function selectAdaptiveQuestions(params: {
  allQuestions: Question[];
  mistakes: MistakeEntry[];
  revisions: RevisionItem[];
  sessions: TestSession[];
  limit: number;
}): Question[] {
  const { allQuestions, mistakes, revisions, sessions, limit } = params;
  const mistakeMap = new Map(mistakes.map((m) => [m.questionId, m]));
  const dueSet = new Set(revisions.filter((r) => r.dueAt <= Date.now()).map((r) => r.questionId));
  const attemptedSet = new Set<string>();
  const subjectAccuracy: Record<string, { right: number; total: number }> = {};

  for (const s of sessions) {
    if (s.status !== 'completed') continue;
    for (const b of s.result?.subjectBreakdown || []) {
      if (!subjectAccuracy[b.subject]) subjectAccuracy[b.subject] = { right: 0, total: 0 };
      subjectAccuracy[b.subject].right += b.correct;
      subjectAccuracy[b.subject].total += b.correct + b.incorrect;
    }
    for (const [qId, resp] of Object.entries(s.responses)) {
      if (resp.selectedAnswer) attemptedSet.add(qId);
    }
  }

  const scored = allQuestions
    .filter((q) => q.correctAnswer.trim().length > 0)
    .map((q) => {
      let priority = 0;
      const m = mistakeMap.get(q.id);
      if (m && !m.mastered) priority += 40 + m.wrongCount * 10;
      if (dueSet.has(q.id)) priority += 25;
      if (!attemptedSet.has(q.id)) priority += 18;
      const sub = subjectAccuracy[q.subject];
      if (sub && sub.total > 0) {
        const acc = sub.right / sub.total;
        if (acc < 0.6) priority += 22;
      }
      if (q.difficulty === 'Hard') priority += 8;
      priority += Math.random() * 6; // slight variety tie-breaker
      return { q, priority };
    })
    .sort((a, b) => b.priority - a.priority);

  return scored.slice(0, limit).map((x) => x.q);
}
