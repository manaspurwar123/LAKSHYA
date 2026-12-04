import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eraser,
  Flag,
  Maximize2,
  Minimize2,
  NotebookPen,
  QrCode,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { PaletteStatus, Question, QuestionResponse, TestSession } from '../types/lakshya';
import { MathText } from './MathText';
import { isAnswerCorrect } from '../engine/scoring';

interface ExamInterfaceProps {
  session: TestSession;
  questionMap: Record<string, Question>;
  bookmarks: string[];
  onToggleBookmark: (qId: string) => void;
  onUpdateSession: (session: TestSession) => Promise<void>;
  onSubmitSession: (session: TestSession) => Promise<void>;
  onExitWithoutSubmit: () => void;
  onOpenTutor: (question: Question, userAnswer: string) => void;
  onOpenQr: (question: Question) => void;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function safeCalcEvaluate(expr: string): string {
  try {
    const clean = expr
      .replace(/π/g, `(${Math.PI})`)
      .replace(/\be\b/g, `(${Math.E})`)
      .replace(/√\(/g, 'Math.sqrt(')
      .replace(/sin\(/g, 'Math.sin(')
      .replace(/cos\(/g, 'Math.cos(')
      .replace(/tan\(/g, 'Math.tan(')
      .replace(/log\(/g, 'Math.log10(')
      .replace(/ln\(/g, 'Math.log(')
      .replace(/\^/g, '**');
    if (/[^0-9+\-*/().,%\sMathsqrtincostalog]/.test(clean.replace(/Math\.(sqrt|sin|cos|tan|log10|log)/g, ''))) {
      return 'Err';
    }
    const fn = new Function(`"use strict"; return (${clean});`);
    const val = fn();
    if (typeof val !== 'number' || !Number.isFinite(val)) return 'Err';
    return String(Number(val.toFixed(6)));
  } catch {
    return 'Err';
  }
}

export const ExamInterface: React.FC<ExamInterfaceProps> = ({
  session,
  questionMap,
  bookmarks,
  onToggleBookmark,
  onUpdateSession,
  onSubmitSession,
  onExitWithoutSubmit,
  onOpenTutor,
  onOpenQr,
}) => {
  const [localSession, setLocalSession] = useState<TestSession>(session);
  const [showCalc, setShowCalc] = useState(false);
  const [showScratchpad, setShowScratchpad] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [calcExpr, setCalcExpr] = useState('');
  const [fontScale, setFontScale] = useState<number>(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [zoomedDiagram, setZoomedDiagram] = useState<string | null>(null);
  const [practiceRevealed, setPracticeRevealed] = useState<Record<string, boolean>>({});
  const containerRef = useRef<HTMLDivElement>(null);
  const latestSessionRef = useRef(localSession);
  latestSessionRef.current = localSession;

  const qIds = localSession.config.questionIds;
  const currentQId = qIds[localSession.currentIndex];
  const currentQ = questionMap[currentQId];

  // Countdown & per-question timer
  useEffect(() => {
    const interval = setInterval(() => {
      setLocalSession((prev) => {
        if (prev.status === 'completed') return prev;
        const nextRem = prev.remainingSeconds - 1;
        const activeId = prev.config.questionIds[prev.currentIndex];
        const prevResp = prev.responses[activeId] || {
          questionId: activeId,
          selectedAnswer: '',
          status: 'unanswered' as PaletteStatus,
          timeSpentSec: 0,
          answerChanges: 0,
        };
        const nextSession: TestSession = {
          ...prev,
          remainingSeconds: Math.max(0, nextRem),
          responses: {
            ...prev.responses,
            [activeId]: {
              ...prevResp,
              timeSpentSec: prevResp.timeSpentSec + 1,
            },
          },
        };
        if (nextRem <= 0) {
          clearInterval(interval);
          onSubmitSession(nextSession);
        }
        return nextSession;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [onSubmitSession]);

  // Auto-save to IndexedDB every 5 seconds
  useEffect(() => {
    const saveTimer = setInterval(() => {
      onUpdateSession(latestSessionRef.current);
    }, 5000);
    return () => {
      clearInterval(saveTimer);
      onUpdateSession(latestSessionRef.current);
    };
  }, [onUpdateSession]);

  const displayedOptions = useMemo(() => {
    if (!currentQ) return [];
    const resp = localSession.responses[currentQ.id];
    const order = resp?.shuffledOptionOrder;
    if (!order || order.length !== currentQ.options.length) return currentQ.options;
    return order.map((origLabel, idx) => {
      const found = currentQ.options.find((o) => o.label === origLabel) || currentQ.options[idx];
      return { displayLabel: String.fromCharCode(65 + idx), origLabel: found.label, text: found.text };
    });
  }, [currentQ, localSession.responses]);

  const currentResp: QuestionResponse = currentQ
    ? localSession.responses[currentQ.id] || {
        questionId: currentQ.id,
        selectedAnswer: '',
        status: 'unanswered',
        timeSpentSec: 0,
        answerChanges: 0,
      }
    : {
        questionId: '',
        selectedAnswer: '',
        status: 'unanswered',
        timeSpentSec: 0,
        answerChanges: 0,
      };

  const navigateTo = (targetIdx: number) => {
    if (targetIdx < 0 || targetIdx >= qIds.length) return;
    const targetId = qIds[targetIdx];
    setLocalSession((prev) => {
      const existing = prev.responses[targetId] || {
        questionId: targetId,
        selectedAnswer: '',
        status: 'unanswered' as PaletteStatus,
        timeSpentSec: 0,
        answerChanges: 0,
      };
      return {
        ...prev,
        currentIndex: targetIdx,
        responses: {
          ...prev.responses,
          [targetId]: {
            ...existing,
            status: existing.status === 'not_visited' ? 'unanswered' : existing.status,
          },
        },
        events: [
          ...prev.events,
          {
            timestamp: Date.now() - prev.startedAt,
            questionId: targetId,
            questionIndex: targetIdx,
            action: 'visit',
          },
        ],
      };
    });
  };

  const selectAnswer = (origValue: string, isMsq = false) => {
    if (!currentQ) return;
    setLocalSession((prev) => {
      const existing = prev.responses[currentQ.id] || {
        questionId: currentQ.id,
        selectedAnswer: '',
        status: 'unanswered' as PaletteStatus,
        timeSpentSec: 0,
        answerChanges: 0,
      };
      let nextVal = origValue;
      if (isMsq) {
        const parts = existing.selectedAnswer ? existing.selectedAnswer.split(',').filter(Boolean) : [];
        nextVal = parts.includes(origValue)
          ? parts.filter((x) => x !== origValue).sort().join(',')
          : [...parts, origValue].sort().join(',');
      }
      const changed = existing.selectedAnswer && existing.selectedAnswer !== nextVal ? 1 : 0;
      const nextStatus: PaletteStatus = nextVal
        ? existing.status === 'marked_review' || existing.status === 'answered_marked'
          ? 'answered_marked'
          : 'answered'
        : 'unanswered';

      return {
        ...prev,
        responses: {
          ...prev.responses,
          [currentQ.id]: {
            ...existing,
            selectedAnswer: nextVal,
            status: nextStatus,
            answerChanges: existing.answerChanges + changed,
          },
        },
        events: [
          ...prev.events,
          {
            timestamp: Date.now() - prev.startedAt,
            questionId: currentQ.id,
            questionIndex: prev.currentIndex,
            action: 'select',
            value: nextVal,
            previousValue: existing.selectedAnswer,
          },
        ],
      };
    });
  };

  const handleClearResponse = () => {
    if (!currentQ) return;
    setLocalSession((prev) => {
      const existing = prev.responses[currentQ.id];
      if (!existing) return prev;
      return {
        ...prev,
        responses: {
          ...prev.responses,
          [currentQ.id]: {
            ...existing,
            selectedAnswer: '',
            status: 'unanswered',
          },
        },
        events: [
          ...prev.events,
          {
            timestamp: Date.now() - prev.startedAt,
            questionId: currentQ.id,
            questionIndex: prev.currentIndex,
            action: 'clear',
            previousValue: existing.selectedAnswer,
          },
        ],
      };
    });
  };

  const handleSaveAndNext = (markReview = false) => {
    if (!currentQ) return;
    setLocalSession((prev) => {
      const existing = prev.responses[currentQ.id] || {
        questionId: currentQ.id,
        selectedAnswer: '',
        status: 'unanswered' as PaletteStatus,
        timeSpentSec: 0,
        answerChanges: 0,
      };
      const hasAns = Boolean(existing.selectedAnswer.trim());
      const nextStatus: PaletteStatus = markReview
        ? hasAns
          ? 'answered_marked'
          : 'marked_review'
        : hasAns
          ? 'answered'
          : 'unanswered';

      const nextIdx = prev.currentIndex + 1 < qIds.length ? prev.currentIndex + 1 : prev.currentIndex;
      const nextQId = qIds[nextIdx];
      const nextQResp = prev.responses[nextQId] || {
        questionId: nextQId,
        selectedAnswer: '',
        status: 'unanswered' as PaletteStatus,
        timeSpentSec: 0,
        answerChanges: 0,
      };

      return {
        ...prev,
        currentIndex: nextIdx,
        responses: {
          ...prev.responses,
          [currentQ.id]: { ...existing, status: nextStatus },
          ...(nextIdx !== prev.currentIndex
            ? {
                [nextQId]: {
                  ...nextQResp,
                  status: nextQResp.status === 'not_visited' ? 'unanswered' : nextQResp.status,
                },
              }
            : {}),
        },
        events: [
          ...prev.events,
          {
            timestamp: Date.now() - prev.startedAt,
            questionId: currentQ.id,
            questionIndex: prev.currentIndex,
            action: markReview ? 'mark' : 'save_next',
            value: existing.selectedAnswer,
          },
        ],
      };
    });
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement && containerRef.current) {
      containerRef.current.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const paletteCounts = useMemo(() => {
    const counts = { answered: 0, unanswered: 0, marked_review: 0, answered_marked: 0, not_visited: 0 };
    for (const id of qIds) {
      const st = localSession.responses[id]?.status || 'not_visited';
      counts[st] = (counts[st] || 0) + 1;
    }
    return counts;
  }, [qIds, localSession.responses]);

  if (!currentQ) {
    return (
      <div className="p-8 text-center">
        <p className="text-sm">Questions for this test could not be located.</p>
        <button onClick={onExitWithoutSubmit} className="mt-4 px-4 py-2 rounded-lg bg-[var(--lakshya-accent)] text-white text-xs">
          Back
        </button>
      </div>
    );
  }

  const isBookmarked = bookmarks.includes(currentQ.id);
  const isPractice = localSession.config.testStyle === 'practice';
  const showPracticeCheck = isPractice && (practiceRevealed[currentQ.id] || Boolean(currentResp.selectedAnswer));

  return (
    <div ref={containerRef} className="min-h-screen bg-[var(--lakshya-bg)] text-[var(--lakshya-text)] flex flex-col">
      {/* Top CBT Exam Header */}
      <header className="px-4 sm:px-6 py-3 bg-[var(--lakshya-surface)] border-b border-[var(--lakshya-border)] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px] text-[var(--lakshya-text-muted)]">
            {localSession.config.examTemplate} · {localSession.config.testStyle === 'practice' ? 'Practice Mode' : 'Exam Mode'}
          </div>
          <h1 className="font-display font-bold text-sm sm:text-base truncate">{localSession.config.title}</h1>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div
            className={`px-3 py-1.5 rounded-lg font-mono font-bold text-sm tabular-nums flex items-center gap-1.5 border ${
              localSession.remainingSeconds < 120
                ? 'bg-rose-500/10 border-rose-500/40 text-rose-500'
                : 'bg-[var(--lakshya-surface-muted)] border-[var(--lakshya-border)]'
            }`}
          >
            <Clock className="w-4 h-4" />
            {formatClock(localSession.remainingSeconds)}
          </div>

          {localSession.config.allowCalculator && (
            <button
              onClick={() => setShowCalc((v) => !v)}
              title="Scientific Calculator"
              className={`p-2 rounded-lg border ${
                showCalc
                  ? 'bg-[var(--lakshya-accent)] text-white border-[var(--lakshya-accent)]'
                  : 'border-[var(--lakshya-border)] hover:bg-[var(--lakshya-surface-muted)]'
              }`}
            >
              <Calculator className="w-4 h-4" />
            </button>
          )}

          <button
            onClick={() => setShowScratchpad((v) => !v)}
            title="Rough Scratchpad"
            className={`p-2 rounded-lg border ${
              showScratchpad
                ? 'bg-[var(--lakshya-accent)] text-white border-[var(--lakshya-accent)]'
                : 'border-[var(--lakshya-border)] hover:bg-[var(--lakshya-surface-muted)]'
            }`}
          >
            <NotebookPen className="w-4 h-4" />
          </button>

          <button
            onClick={toggleFullscreen}
            title="Toggle Fullscreen"
            className="hidden sm:flex p-2 rounded-lg border border-[var(--lakshya-border)] hover:bg-[var(--lakshya-surface-muted)]"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            onClick={() => setShowSubmitConfirm(true)}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
          >
            Submit Test
          </button>
        </div>
      </header>

      {/* Main Split Body */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12">
        {/* Left Question Canvas */}
        <div className="lg:col-span-9 p-4 sm:p-6 flex flex-col justify-between gap-6">
          <div className="space-y-5">
            {/* Question Metadata Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--lakshya-border)]">
              <div className="text-xs font-medium text-[var(--lakshya-text-muted)] tabular-nums">
                Question {localSession.currentIndex + 1} of {qIds.length} · {currentQ.type} · +{currentQ.marks} / -
                {currentQ.type === 'NAT' || currentQ.type === 'MSQ' ? 0 : currentQ.negativeMarks} · {currentQ.subject}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setFontScale((s) => Math.max(0.85, Number((s - 0.1).toFixed(2))))}
                  className="p-1.5 rounded hover:bg-[var(--lakshya-surface-muted)]"
                  title="Zoom out"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setFontScale((s) => Math.min(1.4, Number((s + 0.1).toFixed(2))))}
                  className="p-1.5 rounded hover:bg-[var(--lakshya-surface-muted)]"
                  title="Zoom in"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  onClick={() => onToggleBookmark(currentQ.id)}
                  className={`p-1.5 rounded ${
                    isBookmarked ? 'text-amber-500 bg-amber-500/10' : 'hover:bg-[var(--lakshya-surface-muted)]'
                  }`}
                  title="Bookmark question"
                >
                  <Bookmark className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Question Stem */}
            <div
              style={{ fontSize: `${fontScale}rem` }}
              className="leading-relaxed p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-4"
            >
              <MathText text={currentQ.questionText} />
              {currentQ.pageImageDataUrl && (
                <div className="pt-3 border-t border-[var(--lakshya-border)] space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-medium text-[var(--lakshya-text-muted)]">
                    <span>Figure / Diagram ({currentQ.originalNumber})</span>
                    <button
                      type="button"
                      onClick={() => setZoomedDiagram(currentQ.pageImageDataUrl!)}
                      className="text-[var(--lakshya-accent)] hover:underline flex items-center gap-1"
                    >
                      <ZoomIn className="w-3.5 h-3.5" /> Expand Diagram
                    </button>
                  </div>
                  <img
                    src={currentQ.pageImageDataUrl}
                    alt={`Diagram for ${currentQ.originalNumber}`}
                    referrerPolicy="no-referrer"
                    onClick={() => setZoomedDiagram(currentQ.pageImageDataUrl!)}
                    className="max-h-80 rounded-xl border border-[var(--lakshya-border)] object-contain bg-white cursor-zoom-in"
                  />
                </div>
              )}
            </div>

            {/* Answer Input Area */}
            {currentQ.type === 'NAT' ? (
              <div className="p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] max-w-sm space-y-3">
                <label className="block text-xs font-semibold text-[var(--lakshya-text-muted)]">
                  Numerical Answer (Enter integer or decimal)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={currentResp.selectedAnswer}
                  onChange={(e) => selectAnswer(e.target.value)}
                  placeholder="Type numeric value..."
                  className="w-full px-3.5 py-2.5 text-base font-mono rounded-xl bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] focus:outline-none focus:ring-2 focus:ring-[var(--lakshya-accent)]"
                />
                <div className="grid grid-cols-4 gap-1.5">
                  {['7', '8', '9', '-', '4', '5', '6', '.', '1', '2', '3', '0'].map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => selectAnswer(currentResp.selectedAnswer + key)}
                      className="py-2 rounded-lg bg-[var(--lakshya-surface-muted)] hover:bg-[var(--lakshya-border)] font-mono text-sm font-semibold"
                    >
                      {key}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {displayedOptions.map((opt) => {
                  const displayLabel = 'displayLabel' in opt ? opt.displayLabel : opt.label;
                  const origLabel = 'origLabel' in opt ? opt.origLabel : opt.label;
                  const isMsq = currentQ.type === 'MSQ';
                  const selectedParts = currentResp.selectedAnswer.split(',').filter(Boolean);
                  const isSelected = isMsq
                    ? selectedParts.includes(origLabel)
                    : currentResp.selectedAnswer === origLabel;

                  return (
                    <button
                      key={origLabel}
                      type="button"
                      onClick={() => selectAnswer(origLabel, isMsq)}
                      className={`w-full text-left p-4 rounded-xl border flex items-start gap-3 transition-colors ${
                        isSelected
                          ? 'bg-[var(--lakshya-accent-soft)] border-[var(--lakshya-accent)]'
                          : 'bg-[var(--lakshya-surface)] border-[var(--lakshya-border)] hover:border-[var(--lakshya-accent)]/60'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 border ${
                          isSelected
                            ? 'bg-[var(--lakshya-accent)] text-white border-[var(--lakshya-accent)]'
                            : 'bg-[var(--lakshya-bg)] border-[var(--lakshya-border)]'
                        }`}
                      >
                        {displayLabel}
                      </span>
                      <span className="text-sm pt-0.5 flex-1">
                        <MathText text={opt.text} />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Practice Mode Immediate Solution Reveal */}
            {isPractice && (
              <div className="space-y-3">
                {!showPracticeCheck ? (
                  <button
                    onClick={() => setPracticeRevealed((p) => ({ ...p, [currentQ.id]: true }))}
                    className="px-4 py-2 rounded-lg border border-[var(--lakshya-border)] text-xs font-semibold hover:border-[var(--lakshya-accent)]"
                  >
                    Reveal Answer & Explanation
                  </button>
                ) : (
                  <div className="p-4 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-2.5 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">
                        {currentResp.selectedAnswer
                          ? isAnswerCorrect(currentQ, currentResp.selectedAnswer)
                            ? 'Correct Answer'
                            : `Incorrect · Official Answer: ${currentQ.correctAnswer}`
                          : `Official Answer: ${currentQ.correctAnswer || 'Unverified'}`}
                      </span>
                      <div className="flex items-center gap-2">
                        {currentQ.qrLink?.url && (
                          <button
                            onClick={() => onOpenQr(currentQ)}
                            className="px-2.5 py-1 rounded-lg bg-[var(--lakshya-accent)] text-white text-xs font-semibold flex items-center gap-1"
                          >
                            <QrCode className="w-3.5 h-3.5" /> Watch Original Solution
                          </button>
                        )}
                        <button
                          onClick={() => onOpenTutor(currentQ, currentResp.selectedAnswer)}
                          className="px-2.5 py-1 rounded-lg bg-[var(--lakshya-surface-muted)] text-xs font-semibold flex items-center gap-1"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-[var(--lakshya-accent)]" /> AI Tutor
                        </button>
                      </div>
                    </div>
                    {currentQ.writtenSolution && (
                      <div className="text-xs text-[var(--lakshya-text-muted)] pt-2 border-t border-[var(--lakshya-border)]">
                        <MathText text={currentQ.writtenSolution} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bottom Exam Action Bar */}
          <div className="pt-4 border-t border-[var(--lakshya-border)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => navigateTo(localSession.currentIndex - 1)}
                disabled={localSession.currentIndex === 0}
                className="px-3.5 py-2 rounded-lg border border-[var(--lakshya-border)] text-xs font-semibold disabled:opacity-40 flex items-center gap-1 whitespace-nowrap"
              >
                <ChevronLeft className="w-4 h-4" /> Previous
              </button>
              <button
                onClick={handleClearResponse}
                className="px-3.5 py-2 rounded-lg border border-[var(--lakshya-border)] text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
              >
                <Eraser className="w-3.5 h-3.5" /> Clear Response
              </button>
              <button
                onClick={() => handleSaveAndNext(true)}
                className="px-3.5 py-2 rounded-lg border border-amber-500/40 text-amber-600 dark:text-amber-300 text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
              >
                <Flag className="w-3.5 h-3.5" /> Save & Mark for Review
              </button>
            </div>

            <button
              onClick={() => handleSaveAndNext(false)}
              className="px-5 py-2 rounded-lg bg-[var(--lakshya-accent)] hover:bg-[var(--lakshya-accent-hover)] text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
            >
              {localSession.currentIndex + 1 === qIds.length ? 'Save Answer' : 'Save & Next'}
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Right Question Palette */}
        <aside className="lg:col-span-3 bg-[var(--lakshya-surface)] border-t lg:border-t-0 lg:border-l border-[var(--lakshya-border)] p-4 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <h2 className="font-display font-bold text-sm">Question Palette</h2>

            <div className="grid grid-cols-2 gap-2 text-[11px] tabular-nums">
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded bg-emerald-600 text-white flex items-center justify-center font-mono text-[10px]">
                  {paletteCounts.answered}
                </span>
                Answered
              </div>
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded bg-rose-500 text-white flex items-center justify-center font-mono text-[10px]">
                  {paletteCounts.unanswered}
                </span>
                Unanswered
              </div>
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded bg-violet-600 text-white flex items-center justify-center font-mono text-[10px]">
                  {paletteCounts.marked_review}
                </span>
                Marked
              </div>
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded bg-amber-500 text-white flex items-center justify-center font-mono text-[10px]">
                  {paletteCounts.answered_marked}
                </span>
                Ans & Marked
              </div>
            </div>

            <div className="grid grid-cols-5 gap-2 pt-2">
              {qIds.map((id, idx) => {
                const st = localSession.responses[id]?.status || 'not_visited';
                const active = idx === localSession.currentIndex;
                const bgClass =
                  st === 'answered'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : st === 'unanswered'
                      ? 'bg-rose-500 text-white border-rose-500'
                      : st === 'marked_review'
                        ? 'bg-violet-600 text-white border-violet-600'
                        : st === 'answered_marked'
                          ? 'bg-amber-500 text-white border-amber-500'
                          : 'bg-[var(--lakshya-bg)] border-[var(--lakshya-border)]';

                return (
                  <button
                    key={id}
                    onClick={() => navigateTo(idx)}
                    className={`h-9 rounded-lg font-mono text-xs font-bold border transition-transform ${bgClass} ${
                      active ? 'ring-2 ring-[var(--lakshya-accent)] ring-offset-2 ring-offset-[var(--lakshya-surface)]' : ''
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            onClick={onExitWithoutSubmit}
            className="w-full py-2 rounded-lg border border-[var(--lakshya-border)] text-xs font-medium text-[var(--lakshya-text-muted)] hover:text-[var(--lakshya-text)]"
          >
            Save & Pause Test
          </button>
        </aside>
      </div>

      {/* Floating Scientific Calculator */}
      {showCalc && (
        <div className="fixed bottom-4 right-4 z-40 w-72 bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] rounded-2xl shadow-xl p-4 space-y-3">
          <div className="flex items-center justify-between text-xs font-bold">
            <span>Scientific Calculator</span>
            <button onClick={() => setShowCalc(false)}>
              <X className="w-4 h-4" />
            </button>
          </div>
          <input
            type="text"
            value={calcExpr}
            onChange={(e) => setCalcExpr(e.target.value)}
            placeholder="0"
            className="w-full px-3 py-2 text-right font-mono text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
          />
          <div className="grid grid-cols-4 gap-1.5 text-xs font-mono">
            {['sin(', 'cos(', 'tan(', '√(', 'log(', 'ln(', '^', 'π', '7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', '0', '.', '(', ')'].map(
              (btn) => (
                <button
                  key={btn}
                  onClick={() => setCalcExpr((p) => p + btn)}
                  className="py-2 rounded bg-[var(--lakshya-surface-muted)] hover:bg-[var(--lakshya-border)] font-semibold"
                >
                  {btn}
                </button>
              )
            )}
            <button
              onClick={() => setCalcExpr('')}
              className="col-span-2 py-2 rounded bg-rose-500/15 text-rose-500 font-semibold"
            >
              CLR
            </button>
            <button
              onClick={() => setCalcExpr((p) => p + '+')}
              className="py-2 rounded bg-[var(--lakshya-surface-muted)] font-semibold"
            >
              +
            </button>
            <button
              onClick={() => setCalcExpr((p) => safeCalcEvaluate(p))}
              className="py-2 rounded bg-[var(--lakshya-accent)] text-white font-semibold"
            >
              =
            </button>
          </div>
        </div>
      )}

      {/* Floating Scratchpad */}
      {showScratchpad && (
        <div className="fixed bottom-4 left-4 z-40 w-80 bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] rounded-2xl shadow-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold">
            <span>Rough Scratchpad (Auto-saved)</span>
            <button onClick={() => setShowScratchpad(false)}>
              <X className="w-4 h-4" />
            </button>
          </div>
          <textarea
            rows={7}
            value={localSession.scratchpadText}
            onChange={(e) => setLocalSession((p) => ({ ...p, scratchpadText: e.target.value }))}
            placeholder="Jot intermediate steps, equations, or elimination notes..."
            className="w-full p-2.5 text-xs font-mono rounded-xl bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
          />
        </div>
      )}

      {/* Submit Confirmation Modal */}
      {showSubmitConfirm && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] rounded-2xl p-6 max-w-md w-full space-y-4">
            <h3 className="font-display font-bold text-lg">Submit Examination?</h3>
            <div className="grid grid-cols-3 gap-2 text-center p-3 rounded-xl bg-[var(--lakshya-surface-muted)] text-xs tabular-nums">
              <div>
                <div className="font-mono font-bold text-base text-emerald-500">
                  {paletteCounts.answered + paletteCounts.answered_marked}
                </div>
                <div>Answered</div>
              </div>
              <div>
                <div className="font-mono font-bold text-base text-rose-500">
                  {paletteCounts.unanswered + paletteCounts.not_visited}
                </div>
                <div>Unattempted</div>
              </div>
              <div>
                <div className="font-mono font-bold text-base text-violet-500">
                  {paletteCounts.marked_review + paletteCounts.answered_marked}
                </div>
                <div>Marked</div>
              </div>
            </div>
            {(paletteCounts.unanswered + paletteCounts.not_visited) > 0 && (
              <p className="text-xs text-amber-600 dark:text-amber-300">
                You still have unattempted questions remaining. Are you sure you want to finish and score this test?
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowSubmitConfirm(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-[var(--lakshya-border)]"
              >
                Return to Exam
              </button>
              <button
                onClick={() => onSubmitSession(localSession)}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                Confirm & Submit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Diagram Zoom Lightbox */}
      {zoomedDiagram && (
        <div
          onClick={() => setZoomedDiagram(null)}
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 cursor-zoom-out"
        >
          <div className="relative max-w-4xl w-full bg-[var(--lakshya-surface)] rounded-2xl p-3 border border-[var(--lakshya-border)]">
            <button
              type="button"
              onClick={() => setZoomedDiagram(null)}
              className="absolute top-3 right-3 p-1.5 rounded-lg bg-black/70 text-white hover:bg-black"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={zoomedDiagram}
              alt="Expanded question diagram"
              referrerPolicy="no-referrer"
              className="w-full max-h-[82vh] object-contain rounded-xl bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
};
