import React, { useMemo } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  BookOpen,
  Calendar,
  CheckCircle2,
  FileUp,
  Flame,
  Play,
  RotateCcw,
  Swords,
  Target,
} from 'lucide-react';
import {
  AppLanguage,
  Book,
  MistakeEntry,
  Question,
  RevisionItem,
  TestSession,
  UserProfile,
} from '../types/lakshya';
import { t } from '../i18n/translations';
import { isAnswerCorrect } from '../engine/scoring';

interface HomeDashboardProps {
  profile: UserProfile;
  language: AppLanguage;
  books: Book[];
  questions: Question[];
  sessions: TestSession[];
  mistakes: MistakeEntry[];
  revisions: RevisionItem[];
  bookmarks: string[];
  onNavigate: (tab: string) => void;
  onOpenImport: () => void;
  onResumeSession: (sessionId: string) => void;
  onStartQuickPractice: (mode: 'mistakes' | 'bookmarks' | 'daily' | 'weak') => void;
  onOpenBookStudio: (bookId: string) => void;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  profile,
  language,
  books,
  questions,
  sessions,
  mistakes,
  revisions,
  bookmarks,
  onNavigate,
  onOpenImport,
  onResumeSession,
  onStartQuickPractice,
  onOpenBookStudio,
}) => {
  const activeSession = useMemo(
    () => sessions.find((s) => s.status === 'in_progress'),
    [sessions]
  );

  const completedSessions = useMemo(
    () => sessions.filter((s) => s.status === 'completed').sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0)),
    [sessions]
  );

  const stats = useMemo(() => {
    let attempted = 0;
    let correct = 0;
    let todayAttempted = 0;
    const todayStr = new Date().toISOString().slice(0, 10);
    const topicPerf: Record<string, { right: number; total: number }> = {};
    const qMap = new Map(questions.map((q) => [q.id, q]));

    for (const s of completedSessions) {
      attempted += s.result?.attemptedCount || 0;
      correct += s.result?.correctCount || 0;
      const sDate = new Date(s.completedAt || s.startedAt).toISOString().slice(0, 10);
      if (sDate === todayStr) {
        todayAttempted += s.result?.attemptedCount || 0;
      }
      for (const [qId, resp] of Object.entries(s.responses)) {
        if (!resp.selectedAnswer) continue;
        const q = qMap.get(qId);
        if (!q) continue;
        if (!topicPerf[q.topic]) topicPerf[q.topic] = { right: 0, total: 0 };
        topicPerf[q.topic].total += 1;
        if (q.correctAnswer && isAnswerCorrect(q, resp.selectedAnswer)) {
          topicPerf[q.topic].right += 1;
        }
      }
    }

    const weakTopics = Object.entries(topicPerf)
      .filter(([, v]) => v.total >= 1)
      .map(([topic, v]) => ({
        topic,
        accuracy: Math.round((v.right / v.total) * 100),
        total: v.total,
      }))
      .sort((a, b) => a.accuracy - b.accuracy)
      .slice(0, 4);

    const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
    const targetProgress = Math.min(100, Math.round((todayAttempted / Math.max(1, profile.dailyTargetQuestions)) * 100));

    const examMs = new Date(profile.examDate).getTime();
    const daysLeft = Number.isNaN(examMs) ? 0 : Math.max(0, Math.ceil((examMs - Date.now()) / 86400_000));

    return { attempted, accuracy, todayAttempted, targetProgress, weakTopics, daysLeft };
  }, [completedSessions, questions, profile.dailyTargetQuestions, profile.examDate]);

  const activeMistakes = mistakes.filter((m) => !m.mastered).length;
  const dueRevisions = revisions.filter((r) => r.dueAt <= Date.now()).length;

  return (
    <div className="space-y-8">
      <section className="max-w-3xl mx-auto pt-8 sm:pt-14 pb-5 text-center space-y-6">
        <div className="space-y-3">
          <div className="text-xs font-medium tracking-wide text-[var(--lakshya-text-muted)]">{profile.targetExam} preparation · Personal workspace</div>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">{language === 'hi' ? 'आज क्या पढ़ना है?' : 'What would you like to study today?'}</h1>
          <p className="text-sm text-[var(--lakshya-text-muted)]">Any book. Any exam. Unlimited mock tests.</p>
        </div>
        <div className="lak-composer text-left space-y-4">
          <div className="flex gap-3 items-start"><BookOpen className="w-5 h-5 mt-0.5 shrink-0 text-[var(--lakshya-text-muted)]"/><div><div className="font-medium">Turn your study material into a mock test</div><p className="text-sm text-[var(--lakshya-text-muted)] mt-1">Import a PDF, question bank, image or notes to get started.</p></div></div>
          <div className="flex items-center flex-wrap gap-2 justify-between"><span className="text-xs text-[var(--lakshya-text-muted)]">{questions.length} questions · {books.filter(b=>!b.archived).length} books · stored locally</span><button className="lak-action-primary" onClick={onOpenImport}><FileUp className="w-4 h-4"/> {t(language,'import_cta')} <ArrowRight className="w-4 h-4"/></button></div>
        </div>
        <div className="flex flex-wrap gap-2 justify-center">
          <button className="lak-action-chip" onClick={()=>onNavigate('mocks')}><Play className="w-4 h-4"/>Create mock</button>
          <button className="lak-action-chip" onClick={()=>onStartQuickPractice('daily')}><Target className="w-4 h-4"/>Daily practice</button>
          <button className="lak-action-chip" onClick={()=>onNavigate('library')}><BookOpen className="w-4 h-4"/>My library</button>
          <button className="lak-action-chip" onClick={()=>onNavigate('revision')}><RotateCcw className="w-4 h-4"/>Revision</button>
        </div>
      </section>
      <div className="flex justify-between items-center"><h2 className="text-lg font-semibold">Your progress</h2><button className="text-sm text-[var(--lakshya-text-muted)] hover:underline" onClick={()=>onNavigate('analytics')}>View analytics</button></div>

      {/* Interrupted Mock Banner */}
      {activeSession && (
        <section className="p-4 sm:p-5 rounded-2xl bg-[var(--lakshya-accent-soft)] border border-[var(--lakshya-accent)]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-[var(--lakshya-accent)]">
              In-Progress Examination Saved Automatically
            </div>
            <div className="font-display font-bold text-base">{activeSession.config.title}</div>
            <div className="text-xs text-[var(--lakshya-text-muted)] tabular-nums">
              {Object.values(activeSession.responses).filter((r) => r.selectedAnswer).length} of {activeSession.config.questionIds.length} answered · {Math.ceil(activeSession.remainingSeconds / 60)} min remaining
            </div>
          </div>
          <button
            onClick={() => onResumeSession(activeSession.id)}
            className="px-4 py-2.5 rounded-xl bg-[var(--lakshya-accent)] text-white text-sm font-semibold flex items-center gap-2 hover:bg-[var(--lakshya-accent-hover)] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-4 h-4" />
            {t(language, 'resume_test')}
          </button>
        </section>
      )}

      {/* 4-column Tabular KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--lakshya-text-muted)]">
            <span>{t(language, 'daily_target')}</span>
            <Target className="w-4 h-4 text-[var(--lakshya-accent)]" />
          </div>
          <div className="text-2xl font-display font-bold tabular-nums">
            {stats.todayAttempted} / {profile.dailyTargetQuestions}
          </div>
          <div className="w-full h-1.5 rounded-full bg-[var(--lakshya-surface-muted)] overflow-hidden">
            <div
              className="h-full bg-[var(--lakshya-accent)] rounded-full transition-all"
              style={{ width: `${stats.targetProgress}%` }}
            />
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--lakshya-text-muted)]">
            <span>{t(language, 'streak')}</span>
            <Flame className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-display font-bold tabular-nums">
            {profile.streakDays} {profile.streakDays === 1 ? 'Day' : 'Days'}
          </div>
          <div className="text-xs text-[var(--lakshya-text-muted)]">
            Consistent daily practice
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--lakshya-text-muted)]">
            <span>{t(language, 'accuracy')}</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-display font-bold tabular-nums">
            {stats.accuracy}%
          </div>
          <div className="text-xs text-[var(--lakshya-text-muted)] tabular-nums">
            {stats.attempted} total attempted
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--lakshya-text-muted)]">
            <span>{t(language, 'exam_countdown')}</span>
            <Calendar className="w-4 h-4 text-violet-500" />
          </div>
          <div className="text-2xl font-display font-bold tabular-nums">
            {stats.daysLeft} Days
          </div>
          <div className="text-xs text-[var(--lakshya-text-muted)] tabular-nums">
            {profile.targetExam} · {profile.examDate}
          </div>
        </div>
      </section>

      {/* Main Split: Quick Study Modes + Recent Books */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Practice Queues & Weak Topics */}
        <div className="lg:col-span-5 space-y-6">
          <div className="p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-4">
            <h2 className="font-display font-bold text-base">Targeted Study Queues</h2>
            <div className="divide-y divide-[var(--lakshya-border)]">
              <button
                onClick={() => onStartQuickPractice('daily')}
                className="w-full py-3 flex items-center justify-between text-left hover:opacity-80 transition-opacity"
              >
                <div className="flex items-center gap-3">
                  <Target className="w-4 h-4 text-[var(--lakshya-accent)]" />
                  <div>
                    <div className="text-sm font-semibold">Daily 10-Question Sprint</div>
                    <div className="text-xs text-[var(--lakshya-text-muted)]">Instant practice across your books</div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[var(--lakshya-text-muted)]" />
              </button>

              <button
                onClick={() => (activeMistakes > 0 ? onStartQuickPractice('mistakes') : onNavigate('mistakes'))}
                className="w-full py-3 flex items-center justify-between text-left hover:opacity-80 transition-opacity"
              >
                <div className="flex items-center gap-3">
                  <AlertCircle className="w-4 h-4 text-rose-500" />
                  <div>
                    <div className="text-sm font-semibold">Wrong-Question Practice</div>
                    <div className="text-xs text-[var(--lakshya-text-muted)] tabular-nums">
                      {activeMistakes} pending mistakes in notebook
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[var(--lakshya-text-muted)]" />
              </button>

              <button
                onClick={() => (bookmarks.length > 0 ? onStartQuickPractice('bookmarks') : onNavigate('library'))}
                className="w-full py-3 flex items-center justify-between text-left hover:opacity-80 transition-opacity"
              >
                <div className="flex items-center gap-3">
                  <Bookmark className="w-4 h-4 text-amber-500" />
                  <div>
                    <div className="text-sm font-semibold">Bookmarked Questions</div>
                    <div className="text-xs text-[var(--lakshya-text-muted)] tabular-nums">
                      {bookmarks.length} saved for quick drill
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[var(--lakshya-text-muted)]" />
              </button>

              <button
                onClick={() => onNavigate('revision')}
                className="w-full py-3 flex items-center justify-between text-left hover:opacity-80 transition-opacity"
              >
                <div className="flex items-center gap-3">
                  <RotateCcw className="w-4 h-4 text-emerald-500" />
                  <div>
                    <div className="text-sm font-semibold">Spaced Repetition Queue</div>
                    <div className="text-xs text-[var(--lakshya-text-muted)] tabular-nums">
                      {dueRevisions} cards due for review
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[var(--lakshya-text-muted)]" />
              </button>

              <button
                onClick={() => onNavigate('duel')}
                className="w-full pt-3 pb-1 flex items-center justify-between text-left hover:opacity-80 transition-opacity"
              >
                <div className="flex items-center gap-3">
                  <Swords className="w-4 h-4 text-violet-500" />
                  <div>
                    <div className="text-sm font-semibold">Duel Arena Shortcut</div>
                    <div className="text-xs text-[var(--lakshya-text-muted)]">Rapid-fire 1v1 challenge with XP</div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[var(--lakshya-text-muted)]" />
              </button>
            </div>
          </div>

          {/* Weak Topics */}
          <div className="p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-base">{t(language, 'weak_topics')}</h2>
              {stats.weakTopics.length > 0 && (
                <button
                  onClick={() => onStartQuickPractice('weak')}
                  className="text-xs font-semibold text-[var(--lakshya-accent)] hover:underline whitespace-nowrap"
                >
                  Practice Weak Topics
                </button>
              )}
            </div>
            {stats.weakTopics.length === 0 ? (
              <p className="text-xs text-[var(--lakshya-text-muted)]">
                Complete your first mock test to automatically detect low-accuracy topics here.
              </p>
            ) : (
              <div className="space-y-3">
                {stats.weakTopics.map((item) => (
                  <div key={item.topic} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium truncate">{item.topic}</span>
                      <span className="font-mono tabular-nums text-[var(--lakshya-text-muted)]">
                        {item.accuracy}% ({item.total} Qs)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--lakshya-surface-muted)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-rose-500"
                        style={{ width: `${Math.max(8, item.accuracy)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Recent Books & Recent Results */}
        <div className="lg:col-span-7 space-y-6">
          <div className="p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-base">{t(language, 'recent_books')}</h2>
              <button
                onClick={() => onNavigate('library')}
                className="text-xs font-semibold text-[var(--lakshya-accent)] hover:underline whitespace-nowrap"
              >
                Open Full Library
              </button>
            </div>

            {books.filter((b) => !b.archived).length === 0 ? (
              <div className="py-8 text-center space-y-3">
                <BookOpen className="w-8 h-8 mx-auto text-[var(--lakshya-text-muted)]" />
                <div className="text-sm font-medium">No books imported yet</div>
                <p className="text-xs text-[var(--lakshya-text-muted)] max-w-sm mx-auto">
                  Upload any PYQ PDF, scanned question sheet image, or study notes to convert it into an offline mock test series.
                </p>
                <button
                  onClick={onOpenImport}
                  className="px-4 py-2 rounded-lg bg-[var(--lakshya-accent)] text-white text-xs font-semibold"
                >
                  Import First Book
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[var(--lakshya-border)]">
                {books
                  .filter((b) => !b.archived)
                  .slice(0, 5)
                  .map((book) => {
                    const bookQs = questions.filter((q) => q.bookId === book.id);
                    const verifiedCount = bookQs.filter(
                      (q) => q.verificationStatus === 'verified_book' || q.verificationStatus === 'user_confirmed'
                    ).length;
                    const qrCount = bookQs.filter((q) => Boolean(q.qrLink?.url)).length;
                    return (
                      <div key={book.id} className="py-3.5 flex items-center justify-between gap-4">
                        <div className="min-w-0 space-y-1">
                          <div className="font-semibold text-sm truncate">{book.title}</div>
                          <div className="text-xs text-[var(--lakshya-text-muted)] flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                            <span>{book.examCategory}</span>
                            <span aria-hidden="true">·</span>
                            <span>{book.subject}</span>
                            <span aria-hidden="true">·</span>
                            <span>{bookQs.length} Qs ({verifiedCount} verified)</span>
                            {qrCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{qrCount} QR Videos</span>
                              </>
                            )}
                          </div>
                        </div>
                        <button
                          onClick={() => onOpenBookStudio(book.id)}
                          className="px-3 py-1.5 rounded-lg bg-[var(--lakshya-surface-muted)] hover:bg-[var(--lakshya-accent)] hover:text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                        >
                          Open Studio
                        </button>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          {/* Recent Mock Attempts */}
          <div className="p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-base">Recent Mock Attempts</h2>
              <button
                onClick={() => onNavigate('analytics')}
                className="text-xs font-semibold text-[var(--lakshya-accent)] hover:underline whitespace-nowrap"
              >
                Full Analytics
              </button>
            </div>
            {completedSessions.length === 0 ? (
              <p className="text-xs text-[var(--lakshya-text-muted)] py-4">
                No completed mock tests yet. Start a test from the Mock Tests tab to unlock score breakdowns and attempt replay.
              </p>
            ) : (
              <div className="divide-y divide-[var(--lakshya-border)]">
                {completedSessions.slice(0, 4).map((s) => (
                  <div key={s.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{s.config.title}</div>
                      <div className="text-xs text-[var(--lakshya-text-muted)] tabular-nums">
                        {new Date(s.completedAt || s.startedAt).toLocaleDateString()} · {s.config.mode} · {s.result?.accuracy ?? 0}% accuracy
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono font-bold text-sm tabular-nums">
                        {s.result?.totalScore ?? 0} / {s.result?.maxScore ?? 0}
                      </div>
                      <div className="text-xs text-[var(--lakshya-text-muted)] tabular-nums">
                        {s.result?.percentage ?? 0}%
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
