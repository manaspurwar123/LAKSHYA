import React, { useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, Clock, Copy, Swords, Trophy, XCircle } from 'lucide-react';
import { DuelMatchRecord, Question } from '../types/lakshya';
import { MathText } from './MathText';
import { isAnswerCorrect } from '../engine/scoring';

interface DuelArenaViewProps {
  questions: Question[];
  duels: DuelMatchRecord[];
  onRecordDuel: (duel: DuelMatchRecord) => Promise<void>;
}

export const DuelArenaView: React.FC<DuelArenaViewProps> = ({ questions, duels, onRecordDuel }) => {
  const [mode, setMode] = useState<DuelMatchRecord['mode']>('1v1 Battle');
  const [phase, setPhase] = useState<'lobby' | 'playing' | 'summary'>('lobby');
  const [battleQs, setBattleQs] = useState<Question[]>([]);
  const [idx, setIdx] = useState(0);
  const [timer, setTimer] = useState(20);
  const [playerScore, setPlayerScore] = useState(0);
  const [opponentScore, setOpponentScore] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Only open/sample questions (never share user's private uploaded books automatically!)
  const sharedBattlePool = useMemo(
    () =>
      questions.filter(
        (q) => q.sourceOrigin === 'sample' && q.options.length >= 2 && q.correctAnswer.trim().length > 0
      ),
    [questions]
  );

  useEffect(() => {
    if (phase !== 'playing') return;
    if (timer <= 0) {
      handleAnswer('');
      return;
    }
    const id = setTimeout(() => setTimer((t) => t - 1), 1000);
    return () => clearTimeout(id);
  });

  const startBattle = () => {
    if (sharedBattlePool.length === 0) return;
    const picked = [...sharedBattlePool].sort(() => Math.random() - 0.5).slice(0, 5);
    setBattleQs(picked);
    setIdx(0);
    setTimer(mode === 'Rapid-Fire' ? 12 : 20);
    setPlayerScore(0);
    setOpponentScore(0);
    setCorrectCount(0);
    setFeedback(null);
    setPhase('playing');
  };

  const handleAnswer = async (label: string) => {
    const q = battleQs[idx];
    if (!q || feedback) return;

    const right = label ? isAnswerCorrect(q, label) : false;
    const speedBonus = right ? Math.max(2, Math.round(timer / 2)) : 0;
    const pDelta = right ? 20 + speedBonus : 0;
    // Calibrated competitive opponent pace
    const oppRight = Math.random() < 0.65;
    const oDelta = oppRight ? 20 + Math.floor(Math.random() * 8) : 0;

    const nextPlayer = playerScore + pDelta;
    const nextOpponent = opponentScore + oDelta;
    const nextCorrect = correctCount + (right ? 1 : 0);

    setPlayerScore(nextPlayer);
    setOpponentScore(nextOpponent);
    setCorrectCount(nextCorrect);
    setFeedback(right ? `Correct! +${pDelta} pts (incl. speed bonus)` : `Missed! Official key: ${q.correctAnswer}`);

    setTimeout(async () => {
      setFeedback(null);
      if (idx + 1 < battleQs.length) {
        setIdx((i) => i + 1);
        setTimer(mode === 'Rapid-Fire' ? 12 : 20);
      } else {
        const won = nextPlayer >= nextOpponent;
        const xpEarned = won ? 60 : 25;
        await onRecordDuel({
          id: `duel_${Date.now()}`,
          mode,
          opponentName: 'Offline Practice Bot',
          playerScore: nextPlayer,
          opponentScore: nextOpponent,
          accuracy: Math.round((nextCorrect / battleQs.length) * 100),
          xpEarned,
          playedAt: Date.now(),
          won,
        });
        setPhase('summary');
      }
    }, 900);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--lakshya-border)]">
        <div>
          <h1 className="font-display text-2xl font-bold">Duel Arena</h1>
          <p className="text-sm text-[var(--lakshya-text-muted)]">
            Practice speed and accuracy against a simulated offline opponent. Live multiplayer is not connected. Private books remain local.
          </p>
        </div>

        <span className="text-xs text-[var(--lakshya-text-muted)] border border-[var(--lakshya-border)] rounded-full px-3 py-2">Offline · practice bot</span>
      </div>

      {phase === 'lobby' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 p-6 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-5">
            <h2 className="font-display font-bold text-base flex items-center gap-2">
              <Swords className="w-4 h-4 text-[var(--lakshya-accent)]" />
              Select Battle Format
            </h2>
            <div className="grid grid-cols-2 gap-3">
              {(['1v1 Battle', 'Rapid-Fire', 'Subject Battle', 'Daily Challenge'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={`p-4 rounded-xl border text-left transition-colors ${
                    mode === m
                      ? 'bg-[var(--lakshya-accent-soft)] border-[var(--lakshya-accent)]'
                      : 'bg-[var(--lakshya-bg)] border-[var(--lakshya-border)]'
                  }`}
                >
                  <div className="font-semibold text-sm">{m}</div>
                  <div className="text-xs text-[var(--lakshya-text-muted)] mt-0.5">
                    {m === 'Rapid-Fire' ? '12s per question · Max speed bonus' : '20s per question · 5-round clash'}
                  </div>
                </button>
              ))}
            </div>

            <button
              onClick={startBattle}
              disabled={sharedBattlePool.length === 0}
              className="w-full py-3 rounded-xl bg-[var(--lakshya-accent)] hover:bg-[var(--lakshya-accent-hover)] disabled:opacity-40 text-white text-sm font-semibold"
            >
              {sharedBattlePool.length === 0
                ? 'Load Starter Practice Packs in Settings to Enable Arena'
                : `Enter ${mode} (${sharedBattlePool.length} Authorized Questions)`}
            </button>
          </div>

          <div className="lg:col-span-5 p-6 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-4">
            <h2 className="font-display font-bold text-base flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-500" />
              Match History
            </h2>
            {duels.length === 0 ? (
              <p className="text-xs text-[var(--lakshya-text-muted)] py-8 text-center">
                No battles played yet. Win matches to earn virtual XP!
              </p>
            ) : (
              <div className="divide-y divide-[var(--lakshya-border)] max-h-80 overflow-y-auto">
                {[...duels]
                  .sort((a, b) => b.playedAt - a.playedAt)
                  .map((d) => (
                    <div key={d.id} className="py-3 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-semibold">
                          {d.won ? 'Victory' : 'Defeat'} · {d.mode}
                        </div>
                        <div className="text-[var(--lakshya-text-muted)] tabular-nums">
                          vs {d.opponentName} · {d.accuracy}% acc
                        </div>
                      </div>
                      <div className="font-mono font-bold tabular-nums">
                        {d.playerScore} - {d.opponentScore}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {phase === 'playing' && battleQs[idx] && (
        <div className="max-w-3xl mx-auto p-6 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-5">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums">
            <span>
              You: <strong className="text-[var(--lakshya-accent)]">{playerScore}</strong> pts
            </span>
            <span className="px-3 py-1 rounded-lg bg-[var(--lakshya-surface-muted)] flex items-center gap-1.5 font-bold">
              <Clock className="w-3.5 h-3.5" /> {timer}s
            </span>
            <span>
              Opponent: <strong>{opponentScore}</strong> pts
            </span>
          </div>

          <div className="text-xs text-[var(--lakshya-text-muted)] tabular-nums">
            Round {idx + 1} of {battleQs.length} · {battleQs[idx].subject}
          </div>

          <div className="p-4 rounded-xl bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] text-base">
            <MathText text={battleQs[idx].questionText} />
          </div>

          <div className="space-y-2">
            {battleQs[idx].options.map((opt) => (
              <button
                key={opt.label}
                onClick={() => handleAnswer(opt.label)}
                disabled={Boolean(feedback)}
                className="w-full text-left p-3.5 rounded-xl bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] hover:border-[var(--lakshya-accent)] text-sm flex items-start gap-3"
              >
                <span className="font-mono font-bold">{opt.label}.</span>
                <MathText text={opt.text} />
              </button>
            ))}
          </div>

          {feedback && (
            <div className="p-3 rounded-xl bg-[var(--lakshya-surface-muted)] text-xs font-semibold text-center">
              {feedback}
            </div>
          )}
        </div>
      )}

      {phase === 'summary' && (
        <div className="max-w-lg mx-auto p-8 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] text-center space-y-4">
          {playerScore >= opponentScore ? (
            <Award className="w-12 h-12 mx-auto text-emerald-500" />
          ) : (
            <XCircle className="w-12 h-12 mx-auto text-amber-500" />
          )}
          <h2 className="font-display font-bold text-2xl">
            {playerScore >= opponentScore ? 'Match Victory!' : 'Close Match!'}
          </h2>
          <div className="font-mono text-lg tabular-nums">
            {playerScore} pts vs {opponentScore} pts
          </div>
          <div className="text-xs text-[var(--lakshya-text-muted)] flex items-center justify-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            Accuracy: {Math.round((correctCount / Math.max(1, battleQs.length)) * 100)}%
          </div>
          <div className="flex justify-center gap-3 pt-2">
            <button
              onClick={() => setPhase('lobby')}
              className="px-4 py-2 rounded-xl border border-[var(--lakshya-border)] text-xs font-semibold"
            >
              Back to Lobby
            </button>
            <button
              onClick={startBattle}
              className="px-5 py-2 rounded-xl bg-[var(--lakshya-accent)] text-white text-xs font-semibold"
            >
              Rematch
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
