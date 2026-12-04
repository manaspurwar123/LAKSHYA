import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  FileCheck2,
  FileUp,
  Home,
  Layers,
  Moon,
  PanelLeft,
  X,
  Plus,
  Target,
  Settings,
  Sun,
  Swords,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  AIExplanationCache,
  AppSettings,
  Book,
  DuelMatchRecord,
  LakshyaExportPayload,
  MistakeEntry,
  MockTestConfig,
  PaletteStatus,
  Question,
  QuestionResponse,
  RevisionItem,
  TestSession,
  UserProfile,
} from './types/lakshya';
import { DEFAULT_PROFILE, DEFAULT_SETTINGS, lakshyaDb } from './db/lakshyaDb';
import { SAMPLE_PACKS } from './data/samplePacks';
import { evaluateTestSession, isAnswerCorrect } from './engine/scoring';
import { t } from './i18n/translations';
import { OnboardingView } from './components/OnboardingView';
import { HomeDashboard } from './components/HomeDashboard';
import { LibraryAndImport } from './components/LibraryAndImport';
import { VerificationStudio } from './components/VerificationStudio';
import { MockGenerator } from './components/MockGenerator';
import { ExamInterface } from './components/ExamInterface';
import { TestResultView } from './components/TestResultView';
import { MistakeNotebookView } from './components/MistakeNotebookView';
import { RevisionView } from './components/RevisionView';
import { AnalyticsView } from './components/AnalyticsView';
import { DuelArenaView } from './components/DuelArenaView';
import { SettingsView } from './components/SettingsView';
import { AiTutorDrawer } from './components/AiTutorDrawer';
import { QrVideoModal } from './components/QrVideoModal';

type NavTab =
  | 'home'
  | 'library'
  | 'mocks'
  | 'analytics'
  | 'mistakes'
  | 'revision'
  | 'duel'
  | 'settings';

export default function App() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [books, setBooks] = useState<Book[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [sessions, setSessions] = useState<TestSession[]>([]);
  const [mistakes, setMistakes] = useState<MistakeEntry[]>([]);
  const [revisions, setRevisions] = useState<RevisionItem[]>([]);
  const [bookmarks, setBookmarks] = useState<string[]>([]);
  const [aiCache, setAiCache] = useState<AIExplanationCache[]>([]);
  const [duels, setDuels] = useState<DuelMatchRecord[]>([]);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [importOpen, setImportOpen] = useState(false);
  const [studioBookId, setStudioBookId] = useState<string | null>(null);
  const [mockDefaultBookId, setMockDefaultBookId] = useState<string | undefined>(undefined);
  const [activeExamSessionId, setActiveExamSessionId] = useState<string | null>(null);
  const [viewingResultSessionId, setViewingResultSessionId] = useState<string | null>(null);

  const [tutorTarget, setTutorTarget] = useState<{ question: Question; userAnswer?: string } | null>(null);
  const [qrTarget, setQrTarget] = useState<Question | null>(null);
  const [consentModalOpen, setConsentModalOpen] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);

  useEffect(() => {
    if (!mobileMenu) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setMobileMenu(false); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [mobileMenu]);

  // Sync online/offline listener
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Load persisted IndexedDB state
  useEffect(() => {
    lakshyaDb
      .loadAll()
      .then((data) => {
        const today = new Date().toISOString().slice(0, 10);
        const loadedSettings =
          data.settings.aiUsageDate === today
            ? data.settings
            : { ...data.settings, aiUsedToday: 0, aiUsageDate: today };
        setProfile(data.profile);
        setSettings(loadedSettings);
        setBooks(data.books);
        setQuestions(data.questions);
        setSessions(data.sessions);
        setMistakes(data.mistakes);
        setRevisions(data.revisions);
        setBookmarks(data.bookmarks);
        setAiCache(data.aiCache);
        setDuels(data.duels);
      })
      .catch((err) => { console.error('Could not open local workspace', err); setLoadError('Unable to open local browser storage. Check your browser storage permissions and reload.'); })
      .finally(() => setLoading(false));
  }, []);

  // Apply theme, AMOLED, accent color, and font scale to root element
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'amoled');
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else if (settings.theme === 'amoled') {
      root.classList.add('dark', 'amoled');
    }
    root.setAttribute('data-accent', settings.accent);
    root.setAttribute('data-font-scale', settings.fontScale);
  }, [settings.theme, settings.accent, settings.fontScale]);

  const questionMap = useMemo(() => {
    const map: Record<string, Question> = {};
    for (const q of questions) map[q.id] = q;
    return map;
  }, [questions]);

  const updateProfile = useCallback(async (next: UserProfile) => {
    setProfile(next);
    await lakshyaDb.saveProfile(next);
  }, []);

  const updateSettings = useCallback(async (next: AppSettings) => {
    setSettings(next);
    await lakshyaDb.saveSettings(next);
  }, []);

  const loadSamplePacks = useCallback(async () => {
    const existingIds = new Set(books.map((b) => b.id));
    const newBooks: Book[] = [];
    const newQuestions: Question[] = [];
    for (const pack of SAMPLE_PACKS) {
      if (!existingIds.has(pack.book.id)) {
        newBooks.push(pack.book);
        await lakshyaDb.saveBook(pack.book);
      }
      for (const q of pack.questions) {
        if (!questionMap[q.id]) {
          newQuestions.push(q);
        }
      }
    }
    if (newQuestions.length > 0) {
      await lakshyaDb.saveQuestions(newQuestions);
    }
    if (newBooks.length > 0) setBooks((prev) => [...prev, ...newBooks]);
    if (newQuestions.length > 0) setQuestions((prev) => [...prev, ...newQuestions]);
  }, [books, questionMap]);

  const handleOnboardingComplete = async (nextProfile: UserProfile, shouldLoadSamples: boolean) => {
    await updateProfile(nextProfile);
    if (shouldLoadSamples) {
      await loadSamplePacks();
    }
  };

  const handleBookImported = async (book: Book, newQuestions: Question[]) => {
    await lakshyaDb.saveBook(book);
    await lakshyaDb.saveQuestions(newQuestions);
    setBooks((prev) => [book, ...prev]);
    setQuestions((prev) => [...prev, ...newQuestions]);
  };

  const handleUpdateBook = async (book: Book) => {
    await lakshyaDb.saveBook(book);
    setBooks((prev) => prev.map((b) => (b.id === book.id ? book : b)));
  };

  const handleDeleteBook = async (bookId: string) => {
    await lakshyaDb.deleteBook(bookId);
    setBooks((prev) => prev.filter((b) => b.id !== bookId));
    setQuestions((prev) => prev.filter((q) => q.bookId !== bookId));
    if (studioBookId === bookId) setStudioBookId(null);
  };

  const handleSaveQuestion = async (q: Question) => {
    await lakshyaDb.saveQuestion(q);
    setQuestions((prev) => {
      const exists = prev.some((x) => x.id === q.id);
      return exists ? prev.map((x) => (x.id === q.id ? q : x)) : [...prev, q];
    });
  };

  const handleAddQuestions = async (qs: Question[]) => {
    await lakshyaDb.saveQuestions(qs);
    setQuestions((prev) => [...prev, ...qs]);
  };

  const handleDeleteQuestion = async (id: string) => {
    await lakshyaDb.deleteQuestion(id);
    setQuestions((prev) => prev.filter((q) => q.id !== id));
  };

  const handleStartMockSession = async (config: MockTestConfig) => {
    const initialResponses: Record<string, QuestionResponse> = {};
    config.questionIds.forEach((id, idx) => {
      const q = questionMap[id];
      const optLabels = q?.options.map((o) => o.label) || [];
      const shuffledOrder =
        config.shuffleOptions && optLabels.length > 1
          ? [...optLabels].sort(() => Math.random() - 0.5)
          : optLabels;

      initialResponses[id] = {
        questionId: id,
        selectedAnswer: '',
        status: idx === 0 ? ('unanswered' as PaletteStatus) : ('not_visited' as PaletteStatus),
        timeSpentSec: 0,
        answerChanges: 0,
        shuffledOptionOrder: shuffledOrder,
      };
    });

    const newSession: TestSession = {
      id: `sess_${Date.now()}`,
      config,
      startedAt: Date.now(),
      remainingSeconds: config.durationMinutes * 60,
      currentIndex: 0,
      responses: initialResponses,
      events: [
        {
          timestamp: 0,
          questionId: config.questionIds[0],
          questionIndex: 0,
          action: 'visit',
        },
      ],
      scratchpadText: '',
      status: 'in_progress',
    };

    await lakshyaDb.saveSession(newSession);
    setSessions((prev) => [newSession, ...prev]);
    setActiveExamSessionId(newSession.id);
    setViewingResultSessionId(null);
  };

  const handleUpdateSession = useCallback(async (updated: TestSession) => {
    await lakshyaDb.saveSession(updated);
    setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  }, []);

  const handleSubmitSession = useCallback(
    async (finalSession: TestSession) => {
      const result = evaluateTestSession(finalSession, questionMap);
      const completedSession: TestSession = {
        ...finalSession,
        status: 'completed',
        completedAt: Date.now(),
        result,
        events: [
          ...finalSession.events,
          {
            timestamp: Date.now() - finalSession.startedAt,
            questionId: finalSession.config.questionIds[finalSession.currentIndex] || '',
            questionIndex: finalSession.currentIndex,
            action: 'submit',
          },
        ],
      };

      await lakshyaDb.saveSession(completedSession);
      setSessions((prev) => prev.map((s) => (s.id === completedSession.id ? completedSession : s)));

      // Automatically record incorrect questions into Mistake Notebook
      const existingByQ = new Map(mistakes.map((m) => [m.questionId, m]));
      const updatedMistakes: MistakeEntry[] = [...mistakes];

      for (const qId of completedSession.config.questionIds) {
        const q = questionMap[qId];
        const sel = completedSession.responses[qId]?.selectedAnswer?.trim() || '';
        if (!q || !sel || !q.correctAnswer) continue;
        if (!isAnswerCorrect(q, sel)) {
          const prev = existingByQ.get(qId);
          const nextEntry: MistakeEntry = prev
            ? {
                ...prev,
                wrongCount: prev.wrongCount + 1,
                lastWrongAt: Date.now(),
                mastered: false,
              }
            : {
                id: `mistake_${qId}_${Date.now()}`,
                questionId: qId,
                category: 'Conceptual',
                personalNote: '',
                wrongCount: 1,
                lastWrongAt: Date.now(),
                mastered: false,
              };
          await lakshyaDb.saveMistake(nextEntry);
          const idx = updatedMistakes.findIndex((x) => x.questionId === qId);
          if (idx >= 0) updatedMistakes[idx] = nextEntry;
          else updatedMistakes.push(nextEntry);
        }
      }
      setMistakes(updatedMistakes);

      // Award XP & update streak
      const todayStr = new Date().toISOString().slice(0, 10);
      const yesterdayStr = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
      const nextStreak =
        profile.lastStudyDate === todayStr
          ? profile.streakDays
          : profile.lastStudyDate === yesterdayStr
            ? profile.streakDays + 1
            : 1;
      const nextXp = profile.xp + result.xpEarned;
      const nextLevel = Math.floor(nextXp / 250) + 1;
      await updateProfile({
        ...profile,
        xp: nextXp,
        level: nextLevel,
        streakDays: nextStreak,
        lastStudyDate: todayStr,
      });

      setActiveExamSessionId(null);
      setViewingResultSessionId(completedSession.id);
    },
    [questionMap, mistakes, profile, updateProfile]
  );

  const handleToggleBookmark = async (qId: string) => {
    const next = bookmarks.includes(qId) ? bookmarks.filter((x) => x !== qId) : [...bookmarks, qId];
    setBookmarks(next);
    await lakshyaDb.saveBookmarks(next);
  };

  const handleQuickPractice = (mode: 'mistakes' | 'bookmarks' | 'daily' | 'weak') => {
    let pool: Question[] = [];
    if (mode === 'mistakes') {
      const mSet = new Set(mistakes.filter((m) => !m.mastered).map((m) => m.questionId));
      pool = questions.filter((q) => mSet.has(q.id));
    } else if (mode === 'bookmarks') {
      const bSet = new Set(bookmarks);
      pool = questions.filter((q) => bSet.has(q.id));
    } else {
      pool = [...questions].sort(() => Math.random() - 0.5).slice(0, 10);
    }

    if (pool.length === 0) {
      setActiveTab('mocks');
      return;
    }

    handleStartMockSession({
      id: `quick_${Date.now()}`,
      title:
        mode === 'mistakes'
          ? 'Mistake Notebook Retry'
          : mode === 'bookmarks'
            ? 'Bookmarked Questions Drill'
            : 'Daily Practice Sprint',
      mode: mode === 'mistakes' ? 'Previously Incorrect' : mode === 'bookmarks' ? 'Bookmarked' : 'Daily Practice',
      examTemplate: profile.targetExam,
      testStyle: 'practice',
      durationMinutes: Math.max(5, pool.length * 2),
      positiveMarks: settings.defaultPositiveMarks,
      negativeMarks: settings.defaultNegativeMarks,
      shuffleQuestions: true,
      shuffleOptions: true,
      allowCalculator: true,
      questionIds: pool.map((q) => q.id),
      createdAt: Date.now(),
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--lakshya-bg)] text-[var(--lakshya-text)] flex items-center justify-center">
        <div className="text-sm font-medium text-[var(--lakshya-text-muted)]">Loading LAKSHYA local workspace...</div>
      </div>
    );
  }

  if (loadError) {
    return <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center"><AlertTriangle className="w-8 h-8"/><p>{loadError}</p><button className="lak-action-primary" onClick={() => window.location.reload()}>Reload workspace</button></div>;
  }

  if (!profile.onboardingCompleted) {
    return <OnboardingView initialProfile={profile} onComplete={handleOnboardingComplete} />;
  }

  const activeExamSession = activeExamSessionId
    ? sessions.find((s) => s.id === activeExamSessionId) || null
    : null;
  const viewingResultSession = viewingResultSessionId
    ? sessions.find((s) => s.id === viewingResultSessionId) || null
    : null;
  const studioBook = studioBookId ? books.find((b) => b.id === studioBookId) || null : null;

  // Active CBT Examination Full Viewport Mode
  if (activeExamSession) {
    return (
      <>
        <ExamInterface
          session={activeExamSession}
          questionMap={questionMap}
          bookmarks={bookmarks}
          onToggleBookmark={handleToggleBookmark}
          onUpdateSession={handleUpdateSession}
          onSubmitSession={handleSubmitSession}
          onExitWithoutSubmit={() => setActiveExamSessionId(null)}
          onOpenTutor={(q, ua) => setTutorTarget({ question: q, userAnswer: ua })}
          onOpenQr={(q) => setQrTarget(q)}
        />
        {tutorTarget && (
          <AiTutorDrawer
            question={tutorTarget.question}
            userAnswer={tutorTarget.userAnswer}
            settings={settings}
            isOnline={isOnline}
            aiCache={aiCache}
            onCacheSaved={async (item) => {
              await lakshyaDb.saveAICache(item);
              setAiCache((prev) => [...prev, item]);
            }}
            onIncrementAiUsage={() => updateSettings({ ...settings, aiUsedToday: settings.aiUsedToday + 1 })}
            onOpenQrVideo={() => setQrTarget(tutorTarget.question)}
            onConsentAi={() => setConsentModalOpen(true)}
            onClose={() => setTutorTarget(null)}
          />
        )}
        {qrTarget?.qrLink && (
          <QrVideoModal
            qrLink={qrTarget.qrLink}
            questionNumber={qrTarget.originalNumber}
            onClose={() => setQrTarget(null)}
          />
        )}
      </>
    );
  }

  const navItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: t(settings.language, 'nav_home'), icon: Home },
    { id: 'library', label: t(settings.language, 'nav_library'), icon: BookOpen },
    { id: 'mocks', label: t(settings.language, 'nav_mocks'), icon: FileCheck2 },
    { id: 'analytics', label: t(settings.language, 'nav_analytics'), icon: BarChart3 },
    { id: 'mistakes', label: t(settings.language, 'nav_mistakes'), icon: AlertTriangle },
    { id: 'revision', label: t(settings.language, 'nav_revision'), icon: Layers },
    { id: 'duel', label: t(settings.language, 'nav_duel'), icon: Swords },
    { id: 'settings', label: t(settings.language, 'nav_settings'), icon: Settings },
  ];

  const cycleTheme = () => {
    const next = settings.theme === 'light' ? 'dark' : settings.theme === 'dark' ? 'amoled' : 'light';
    updateSettings({ ...settings, theme: next });
  };

  return (
    <div className="min-h-screen bg-[var(--lakshya-bg)] text-[var(--lakshya-text)] flex">
      {mobileMenu && <button aria-label="Close navigation" className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={() => setMobileMenu(false)} />}
      <aside className={`lak-sidebar ${mobileMenu ? 'is-open' : ''} ${sidebarCollapsed ? 'is-collapsed' : ''}`} aria-label="Workspace navigation">
        <div className="flex flex-col gap-5 min-h-0 flex-1">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2 min-w-0"><Target className="w-6 h-6 shrink-0"/><span className="sidebar-label font-semibold text-lg tracking-tight">LAKSHYA</span></div>
            <button className="lak-icon-button hidden lg:flex" aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setSidebarCollapsed(!sidebarCollapsed)}><PanelLeft className="w-4 h-4"/></button>
            <button className="lak-icon-button lg:hidden" aria-label="Close menu" onClick={() => setMobileMenu(false)}><X className="w-5 h-5"/></button>
          </div>
          <button title="Import study material" className="lak-nav-button lak-new" onClick={() => {setActiveTab('library');setStudioBookId(null);setViewingResultSessionId(null);setImportOpen(true);setMobileMenu(false);}}><Plus className="w-5 h-5 shrink-0"/><span className="sidebar-label">New import</span></button>
          <nav className="space-y-1 overflow-y-auto min-h-0">
            <div className="sidebar-label text-[11px] uppercase tracking-wider px-3 pb-2 text-[var(--lakshya-text-muted)]">Workspace</div>
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id && !studioBook && !viewingResultSession;
              return <button key={item.id} title={item.label} aria-current={active ? 'page' : undefined} className={`lak-nav-button ${active ? 'is-active' : ''}`} onClick={() => {setActiveTab(item.id);setStudioBookId(null);setViewingResultSessionId(null);setMobileMenu(false);}}><Icon className="w-[18px] h-[18px] shrink-0"/><span className="sidebar-label truncate">{item.label}</span></button>;
            })}
          </nav>
          <div className="sidebar-label px-3 pt-2 border-t border-[var(--lakshya-border)] min-h-0 overflow-y-auto">
            <div className="text-[11px] uppercase tracking-wider text-[var(--lakshya-text-muted)] py-3">Recent books</div>
            {books.filter(b => !b.archived).slice(0,5).map(b => <button key={b.id} title={b.title} className="lak-nav-button text-left" onClick={() => {setActiveTab('library');setStudioBookId(b.id);setViewingResultSessionId(null);setMobileMenu(false);}}><span className="truncate">{b.title}</span></button>)}
            {!books.some(b=>!b.archived) && <p className="text-xs text-[var(--lakshya-text-muted)]">Your imported books appear here.</p>}
          </div>
        </div>
        <div className="pt-3 border-t border-[var(--lakshya-border)]">
          <button className="lak-nav-button" title="Profile and settings" onClick={() => {setActiveTab('settings');setStudioBookId(null);setViewingResultSessionId(null);setMobileMenu(false);}}><span className="lak-avatar">{profile.name.slice(0,1).toUpperCase()}</span><span className="sidebar-label min-w-0 text-left"><span className="block truncate">{profile.name}</span><span className="block text-xs text-[var(--lakshya-text-muted)]">{isOnline ? 'Local workspace' : 'Offline'}</span></span></button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-0">
        {/* Top Utility Header */}
        <header className="px-4 sm:px-8 py-3.5 bg-[var(--lakshya-bg)] flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button className="lak-icon-button lg:hidden" aria-label="Open navigation" aria-expanded={mobileMenu} onClick={() => setMobileMenu(true)}><PanelLeft className="w-5 h-5"/></button>
            <span className="lg:hidden font-display font-semibold text-base tracking-tight whitespace-nowrap">
              LAKSHYA
            </span>
            <span className="hidden lg:inline text-sm font-medium text-[var(--lakshya-text-muted)] truncate">
              {navItems.find(item => item.id === activeTab)?.label}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => updateSettings({ ...settings, language: settings.language === 'en' ? 'hi' : 'en' })}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--lakshya-border)] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              {settings.language === 'en' ? 'EN / हिं' : 'हिं / EN'}
            </button>
            <button
              onClick={cycleTheme}
              title={`Theme: ${settings.theme}`}
              className="p-2 rounded-lg border border-[var(--lakshya-border)] hover:bg-[var(--lakshya-surface-muted)] shrink-0"
            >
              {settings.theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            <button
              onClick={() => {
                setActiveTab('library');
                setStudioBookId(null);
                setViewingResultSessionId(null);
                setImportOpen(true);
              }}
              className="px-3.5 py-2 rounded-xl bg-[var(--lakshya-accent)] hover:bg-[var(--lakshya-accent-hover)] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t(settings.language, 'import_cta')}</span>
              <span className="sm:hidden">Import</span>
            </button>
          </div>
        </header>

        {/* Active View */}
        <main className="flex-1 p-4 sm:p-8 max-w-6xl w-full mx-auto">
          {studioBook ? (
            <VerificationStudio
              book={studioBook}
              questions={questions.filter((q) => q.bookId === studioBook.id)}
              settings={settings}
              isOnline={isOnline}
              onBack={() => setStudioBookId(null)}
              onStartMockNow={(bid) => {
                setStudioBookId(null);
                setMockDefaultBookId(bid);
                setActiveTab('mocks');
              }}
              onSaveQuestion={handleSaveQuestion}
              onDeleteQuestion={handleDeleteQuestion}
              onAddQuestions={handleAddQuestions}
              onConsentAi={() => setConsentModalOpen(true)}
            />
          ) : viewingResultSession ? (
            <TestResultView
              session={viewingResultSession}
              questionMap={questionMap}
              settings={settings}
              isOnline={isOnline}
              aiCache={aiCache}
              onCacheSaved={async (item) => {
                await lakshyaDb.saveAICache(item);
                setAiCache((prev) => [...prev, item]);
              }}
              onIncrementAiUsage={() => updateSettings({ ...settings, aiUsedToday: settings.aiUsedToday + 1 })}
              onConsentAi={() => setConsentModalOpen(true)}
              onBack={() => setViewingResultSessionId(null)}
              onOpenTutor={(q, ua) => setTutorTarget({ question: q, userAnswer: ua })}
              onOpenQr={(q) => setQrTarget(q)}
            />
          ) : (
            <>
              {activeTab === 'home' && (
                <HomeDashboard
                  profile={profile}
                  language={settings.language}
                  books={books}
                  questions={questions}
                  sessions={sessions}
                  mistakes={mistakes}
                  revisions={revisions}
                  bookmarks={bookmarks}
                  onNavigate={(tab) => setActiveTab(tab as NavTab)}
                  onOpenImport={() => {
                    setActiveTab('library');
                    setImportOpen(true);
                  }}
                  onResumeSession={(sid) => setActiveExamSessionId(sid)}
                  onStartQuickPractice={handleQuickPractice}
                  onOpenBookStudio={(bid) => {
                    setActiveTab('library');
                    setStudioBookId(bid);
                  }}
                />
              )}

              {activeTab === 'library' && (
                <LibraryAndImport
                  books={books}
                  questions={questions}
                  settings={settings}
                  isOnline={isOnline}
                  importOpen={importOpen}
                  onOpenImport={() => setImportOpen(true)}
                  onCloseImport={() => setImportOpen(false)}
                  onBookImported={handleBookImported}
                  onUpdateBook={handleUpdateBook}
                  onDeleteBook={handleDeleteBook}
                  onUpdateQuestions={async (qs) => {
                    await lakshyaDb.saveQuestions(qs);
                    setQuestions((prev) => {
                      const map = new Map(qs.map((x) => [x.id, x]));
                      return prev.map((old) => map.get(old.id) || old);
                    });
                  }}
                  onOpenStudio={(bid) => setStudioBookId(bid)}
                  onStartBookMock={(bid) => {
                    setMockDefaultBookId(bid);
                    setActiveTab('mocks');
                  }}
                  onConsentAi={() => setConsentModalOpen(true)}
                />
              )}

              {activeTab === 'mocks' && (
                <MockGenerator
                  books={books}
                  questions={questions}
                  sessions={sessions}
                  mistakes={mistakes}
                  revisions={revisions}
                  bookmarks={bookmarks}
                  settings={settings}
                  defaultBookId={mockDefaultBookId}
                  onStartSession={handleStartMockSession}
                  onResumeSession={(sid) => setActiveExamSessionId(sid)}
                  onViewResult={(sid) => setViewingResultSessionId(sid)}
                  onDeleteSession={async (sid) => {
                    await lakshyaDb.deleteSession(sid);
                    setSessions((prev) => prev.filter((s) => s.id !== sid));
                  }}
                />
              )}

              {activeTab === 'analytics' && (
                <AnalyticsView books={books} questions={questions} sessions={sessions} mistakes={mistakes} />
              )}

              {activeTab === 'mistakes' && (
                <MistakeNotebookView
                  mistakes={mistakes}
                  questionMap={questionMap}
                  onUpdateMistake={async (entry) => {
                    await lakshyaDb.saveMistake(entry);
                    setMistakes((prev) => prev.map((m) => (m.id === entry.id ? entry : m)));
                  }}
                  onRetryMistakes={() => handleQuickPractice('mistakes')}
                  onOpenTutor={(q) => setTutorTarget({ question: q })}
                  onOpenQr={(q) => setQrTarget(q)}
                />
              )}

              {activeTab === 'revision' && (
                <RevisionView
                  questions={questions}
                  revisions={revisions}
                  mistakes={mistakes}
                  bookmarks={bookmarks}
                  onSaveRevision={async (item) => {
                    await lakshyaDb.saveRevision(item);
                    setRevisions((prev) => {
                      const idx = prev.findIndex((r) => r.questionId === item.questionId);
                      if (idx >= 0) {
                        const copy = [...prev];
                        copy[idx] = item;
                        return copy;
                      }
                      return [...prev, item];
                    });
                  }}
                  onOpenQr={(q) => setQrTarget(q)}
                />
              )}

              {activeTab === 'duel' && (
                <DuelArenaView
                  questions={questions}
                  duels={duels}
                  onRecordDuel={async (duel) => {
                    await lakshyaDb.saveDuel(duel);
                    setDuels((prev) => [...prev, duel]);
                    await updateProfile({
                      ...profile,
                      xp: profile.xp + duel.xpEarned,
                      level: Math.floor((profile.xp + duel.xpEarned) / 250) + 1,
                    });
                  }}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  profile={profile}
                  settings={settings}
                  books={books}
                  questions={questions}
                  sessions={sessions}
                  aiCache={aiCache}
                  onUpdateProfile={updateProfile}
                  onUpdateSettings={updateSettings}
                  onClearAiCache={async () => {
                    await lakshyaDb.clearAICache();
                    setAiCache([]);
                  }}
                  onLoadSamplePacks={loadSamplePacks}
                  onRestoreBackup={async (payload: LakshyaExportPayload) => {
                    await lakshyaDb.importBackup(payload);
                    const fresh = await lakshyaDb.loadAll();
                    setProfile(fresh.profile);
                    setSettings(fresh.settings);
                    setBooks(fresh.books);
                    setQuestions(fresh.questions);
                    setSessions(fresh.sessions);
                    setMistakes(fresh.mistakes);
                    setRevisions(fresh.revisions);
                    setBookmarks(fresh.bookmarks);
                    setAiCache(fresh.aiCache);
                    setDuels(fresh.duels);
                  }}
                  onResetAllData={async () => {
                    await lakshyaDb.clearAllLocalData();
                    setBooks([]);
                    setQuestions([]);
                    setSessions([]);
                    setMistakes([]);
                    setRevisions([]);
                    setBookmarks([]);
                    setAiCache([]);
                    setDuels([]);
                    setProfile(DEFAULT_PROFILE);
                    setSettings(DEFAULT_SETTINGS);
                  }}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom 5-Tab Navigation (<=15% viewport height) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--lakshya-surface)] border-t border-[var(--lakshya-border)] grid grid-cols-5 py-1.5">
        {[
          { id: 'home', label: 'Home', icon: Home },
          { id: 'library', label: 'Library', icon: BookOpen },
          { id: 'mocks', label: 'Mocks', icon: FileCheck2 },
          { id: 'analytics', label: 'Stats', icon: BarChart3 },
          { id: 'settings', label: 'Profile', icon: Settings },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                setActiveTab(item.id as NavTab);
                setStudioBookId(null);
                setViewingResultSessionId(null);
              }}
              className={`flex flex-col items-center justify-center py-1 text-[11px] font-medium ${
                active ? 'text-[var(--lakshya-accent)]' : 'text-[var(--lakshya-text-muted)]'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* AI Tutor & Doubt Drawer */}
      {tutorTarget && (
        <AiTutorDrawer
          question={tutorTarget.question}
          userAnswer={tutorTarget.userAnswer}
          settings={settings}
          isOnline={isOnline}
          aiCache={aiCache}
          onCacheSaved={async (item) => {
            await lakshyaDb.saveAICache(item);
            setAiCache((prev) => [...prev, item]);
          }}
          onIncrementAiUsage={() => updateSettings({ ...settings, aiUsedToday: settings.aiUsedToday + 1 })}
          onOpenQrVideo={() => setQrTarget(tutorTarget.question)}
          onConsentAi={() => setConsentModalOpen(true)}
          onClose={() => setTutorTarget(null)}
        />
      )}

      {/* QR Video Solution Modal */}
      {qrTarget?.qrLink && (
        <QrVideoModal
          qrLink={qrTarget.qrLink}
          questionNumber={qrTarget.originalNumber}
          onClose={() => setQrTarget(null)}
        />
      )}

      {/* Explicit External AI Consent Modal */}
      {consentModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] rounded-2xl p-6 max-w-md w-full space-y-4">
            <h3 className="font-display font-bold text-base">Allow Optional AI Processing?</h3>
            <p className="text-xs text-[var(--lakshya-text-muted)] leading-relaxed">
              LAKSHYA keeps your PDFs and books offline by default. To answer this specific AI explanation, doubt, or Notes-to-Mock request, only the selected question snippet or pasted notes will be sent to the Gemini API on the server.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConsentModalOpen(false)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[var(--lakshya-border)]"
              >
                Keep Strictly Offline
              </button>
              <button
                onClick={async () => {
                  await updateSettings({ ...settings, aiConsentGranted: true });
                  setConsentModalOpen(false);
                }}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--lakshya-accent)] text-white"
              >
                Allow Optional AI
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
