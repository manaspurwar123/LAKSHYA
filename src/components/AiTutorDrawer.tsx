import React, { useEffect, useState } from 'react';
import { BookOpen, MessageSquare, QrCode, Send, Sparkles, X } from 'lucide-react';
import { AIConversationMessage, AIExplanationCache, AppSettings, Question } from '../types/lakshya';
import { lakshyaDb } from '../db/lakshyaDb';
import { MathText } from './MathText';

const EXPLANATION_MODES = [
  'Short Explanation',
  'Detailed Explanation',
  'Step-by-Step Solution',
  'Formula Only',
  'Shortcut and Trick',
  'Beginner-Friendly Explanation',
  'Hindi Explanation',
  'Hinglish Explanation',
  'Explain Why Other Options Are Incorrect',
] as const;

interface AiTutorDrawerProps {
  question: Question;
  userAnswer?: string;
  settings: AppSettings;
  isOnline: boolean;
  aiCache: AIExplanationCache[];
  onCacheSaved: (item: AIExplanationCache) => Promise<void>;
  onIncrementAiUsage: () => void;
  onOpenQrVideo: () => void;
  onConsentAi: () => void;
  onClose: () => void;
}

export const AiTutorDrawer: React.FC<AiTutorDrawerProps> = ({
  question,
  userAnswer,
  settings,
  isOnline,
  aiCache,
  onCacheSaved,
  onIncrementAiUsage,
  onOpenQrVideo,
  onConsentAi,
  onClose,
}) => {
  const [selectedMode, setSelectedMode] = useState<string>('Step-by-Step Solution');
  const [loadingExplain, setLoadingExplain] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [doubtMessages, setDoubtMessages] = useState<AIConversationMessage[]>([]);
  const [doubtInput, setDoubtInput] = useState('');
  const [loadingDoubt, setLoadingDoubt] = useState(false);

  const cacheKey = `${question.id}::${selectedMode}`;
  const cachedExplanation = aiCache.find((c) => c.key === cacheKey);

  useEffect(() => {
    lakshyaDb.getAIChat(question.id).then(setDoubtMessages);
  }, [question.id]);

  const handleRequestExplanation = async () => {
    if (cachedExplanation) return;
    if (!settings.aiEnabled) {
      setErrorMsg('AI assistance is disabled in Settings.');
      return;
    }
    if (!isOnline) {
      setErrorMsg('You are offline. Original book solutions and cached AI explanations remain available.');
      return;
    }
    if (!settings.aiConsentGranted) {
      onConsentAi();
      return;
    }
    if (settings.aiUsedToday >= settings.aiDailyLimit) {
      setErrorMsg(`Daily AI limit (${settings.aiDailyLimit}) reached.`);
      return;
    }

    setLoadingExplain(true);
    setErrorMsg(null);
    try {
      const resp = await fetch('/api/ai/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionText: question.questionText,
          options: question.options,
          correctAnswer: question.correctAnswer,
          userAnswer,
          mode: selectedMode,
          subject: question.subject,
          topic: question.topic,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to fetch AI explanation.');

      const entry: AIExplanationCache = {
        key: cacheKey,
        questionId: question.id,
        mode: selectedMode,
        content: data.explanation,
        model: data.model || 'gemini-4-hydrogen',
        createdAt: Date.now(),
      };
      await onCacheSaved(entry);
      onIncrementAiUsage();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'AI explanation failed.');
    } finally {
      setLoadingExplain(false);
    }
  };

  const handleSendDoubt = async (promptOverride?: string) => {
    const msg = (promptOverride ?? doubtInput).trim();
    if (!msg) return;
    if (!isOnline) {
      setErrorMsg('Internet connection required for follow-up AI doubts.');
      return;
    }
    if (!settings.aiConsentGranted) {
      onConsentAi();
      return;
    }

    const updatedHistory: AIConversationMessage[] = [
      ...doubtMessages,
      { role: 'user', text: msg, timestamp: Date.now() },
    ];
    setDoubtMessages(updatedHistory);
    if (!promptOverride) setDoubtInput('');
    setLoadingDoubt(true);
    setErrorMsg(null);

    try {
      const context = [
        `Question (${question.originalNumber}): ${question.questionText}`,
        question.options.map((o) => `${o.label}. ${o.text}`).join('\n'),
        `Correct Answer: ${question.correctAnswer || 'Unverified'}`,
        userAnswer ? `Student answered: ${userAnswer}` : '',
        question.writtenSolution ? `Book solution: ${question.writtenSolution}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const resp = await fetch('/api/ai/doubt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionContext: context,
          history: updatedHistory.slice(-6),
          userMessage: msg,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'AI doubt request failed.');

      const finalHistory: AIConversationMessage[] = [
        ...updatedHistory,
        { role: 'assistant', text: data.reply, timestamp: Date.now() },
      ];
      setDoubtMessages(finalHistory);
      await lakshyaDb.saveAIChat(question.id, finalHistory);
      onIncrementAiUsage();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Doubt solving failed.');
    } finally {
      setLoadingDoubt(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex justify-end">
      <div className="w-full max-w-xl bg-[var(--lakshya-surface)] border-l border-[var(--lakshya-border)] h-full flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--lakshya-border)] flex items-center justify-between">
          <div>
            <h3 className="font-display font-bold text-base">
              Solution & Doubt Studio · {question.originalNumber}
            </h3>
            <div className="text-xs text-[var(--lakshya-text-muted)]">
              Priority: Book Solution → QR Video → Cached → AI
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-[var(--lakshya-surface-muted)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* 1. Original Question & Answer Summary */}
          <div className="p-4 rounded-xl bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] space-y-2 text-sm">
            <MathText text={question.questionText} />
            <div className="pt-2 border-t border-[var(--lakshya-border)] text-xs flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
              <span>
                Correct Answer: <strong>{question.correctAnswer || 'Unverified'}</strong>
              </span>
              {userAnswer && (
                <span>
                  Your Answer: <strong>{userAnswer}</strong>
                </span>
              )}
              {question.pageNumber && <span>Source Page: {question.pageNumber}</span>}
            </div>
          </div>

          {/* 2. Priority 1: Original Written Solution */}
          {question.writtenSolution && (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 space-y-1.5">
              <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5" />
                Original Book Written Solution
              </div>
              <div className="text-sm">
                <MathText text={question.writtenSolution} />
              </div>
              {question.formulaHint && (
                <div className="pt-2 text-xs font-mono text-[var(--lakshya-text-muted)]">
                  Formula: <MathText text={question.formulaHint} />
                </div>
              )}
            </div>
          )}

          {/* 3. Priority 2: QR Video Solution */}
          {question.qrLink?.url && (
            <button
              onClick={onOpenQrVideo}
              className="w-full py-3 px-4 rounded-xl bg-[var(--lakshya-accent)] hover:bg-[var(--lakshya-accent-hover)] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <QrCode className="w-4 h-4" />
              Watch Original Solution ({question.qrLink.sourceType === 'youtube' ? 'YouTube Embed' : 'Publisher Link'})
            </button>
          )}

          {/* 4. Priority 3 & 4: Cached / Optional AI Explanation */}
          <div className="space-y-3 pt-2 border-t border-[var(--lakshya-border)]">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[var(--lakshya-accent)]" />
                Optional AI Explanation
              </div>
              <span className="text-[11px] text-[var(--lakshya-text-muted)] tabular-nums">
                {settings.aiUsedToday}/{settings.aiDailyLimit} today
              </span>
            </div>

            <div className="flex gap-2">
              <select
                value={selectedMode}
                onChange={(e) => setSelectedMode(e.target.value)}
                className="flex-1 px-3 py-2 text-xs rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
              >
                {EXPLANATION_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <button
                onClick={handleRequestExplanation}
                disabled={loadingExplain || Boolean(cachedExplanation)}
                className="px-4 py-2 rounded-lg bg-[var(--lakshya-accent)] text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
              >
                {cachedExplanation ? 'Cached' : loadingExplain ? 'Generating...' : 'Explain with AI'}
              </button>
            </div>

            {cachedExplanation && (
              <div className="p-4 rounded-xl bg-[var(--lakshya-surface-muted)] space-y-2 text-sm">
                <div className="text-[11px] text-[var(--lakshya-text-muted)]">
                  AI-Generated ({cachedExplanation.mode}) · Verify with official key
                </div>
                <MathText text={cachedExplanation.content} />
              </div>
            )}
          </div>

          {/* 5. Question-Specific Doubt Chat */}
          <div className="space-y-3 pt-2 border-t border-[var(--lakshya-border)]">
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-[var(--lakshya-accent)]" />
              Ask Follow-up Doubts
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                'Explain in simpler language',
                'Explain my mistake',
                'Show shortcut formula',
                'Generate a similar question',
              ].map((quick) => (
                <button
                  key={quick}
                  onClick={() => handleSendDoubt(quick)}
                  disabled={loadingDoubt}
                  className="px-2.5 py-1 text-[11px] rounded-lg bg-[var(--lakshya-surface-muted)] hover:border-[var(--lakshya-accent)] border border-transparent transition-colors"
                >
                  {quick}
                </button>
              ))}
            </div>

            {doubtMessages.length > 0 && (
              <div className="space-y-2.5">
                {doubtMessages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`p-3 rounded-xl text-xs ${
                      m.role === 'user'
                        ? 'bg-[var(--lakshya-accent-soft)] ml-8'
                        : 'bg-[var(--lakshya-surface-muted)] mr-4'
                    }`}
                  >
                    <div className="font-semibold mb-1">{m.role === 'user' ? 'You' : 'AI Tutor (Verify)'}</div>
                    <MathText text={m.text} />
                  </div>
                ))}
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Bottom Doubt Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendDoubt();
          }}
          className="p-4 border-t border-[var(--lakshya-border)] flex items-center gap-2"
        >
          <input
            type="text"
            value={doubtInput}
            onChange={(e) => setDoubtInput(e.target.value)}
            placeholder="Ask a follow-up doubt on this question..."
            className="flex-1 px-3 py-2 text-xs rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] focus:outline-none focus:ring-2 focus:ring-[var(--lakshya-accent)]"
          />
          <button
            type="submit"
            disabled={loadingDoubt || !doubtInput.trim()}
            className="p-2 rounded-lg bg-[var(--lakshya-accent)] text-white disabled:opacity-40"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
