import React, { useState } from 'react';
import { ArrowRight, BookOpen, CheckCircle2, FileUp, QrCode, Sparkles, Target, TrendingUp } from 'lucide-react';
import { ExamCategory, UserProfile } from '../types/lakshya';

const EXAM_CATEGORIES: ExamCategory[] = [
  'GATE',
  'JEE Main',
  'JEE Advanced',
  'NEET',
  'UPSC',
  'SSC',
  'Banking',
  'Railway',
  'CUET',
  'CAT',
  'UGC NET',
  'State PSC',
  'Teaching',
  'University',
  'School',
  'Custom',
];

interface OnboardingViewProps {
  initialProfile: UserProfile;
  onComplete: (profile: UserProfile, loadSamples: boolean) => void;
}

export const OnboardingView: React.FC<OnboardingViewProps> = ({ initialProfile, onComplete }) => {
  const [name, setName] = useState(initialProfile.name === 'Aspirant' ? '' : initialProfile.name);
  const [email, setEmail] = useState(initialProfile.email || '');
  const [authMode, setAuthMode] = useState<'guest' | 'email'>(initialProfile.email ? 'email' : 'guest');
  const [targetExam, setTargetExam] = useState<ExamCategory>(initialProfile.targetExam);
  const [examDate, setExamDate] = useState(initialProfile.examDate);
  const [dailyTarget, setDailyTarget] = useState(initialProfile.dailyTargetQuestions);
  const [loadSamples, setLoadSamples] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onComplete(
      {
        ...initialProfile,
        name: name.trim() || 'Aspirant',
        email: authMode === 'email' ? email.trim() : '',
        authMode,
        targetExam,
        examDate,
        dailyTargetQuestions: Math.max(5, Math.min(200, dailyTarget)),
        onboardingCompleted: true,
      },
      loadSamples
    );
  };

  const pillars = [
    { icon: FileUp, title: 'Upload Any Book or PDF', desc: 'Import PYQ books, scanned sheets, or notes without cloud lock-in.' },
    { icon: BookOpen, title: 'Zero-AI Mock Conversion', desc: 'Deterministic parsing builds interactive MCQs, MSQs, and NATs offline.' },
    { icon: Target, title: 'Realistic CBT Simulator', desc: 'Timer, palette, scratchpad, scientific calculator, and attempt replay.' },
    { icon: QrCode, title: 'QR Video & AI Explanations', desc: 'Preserve original book solutions, QR videos, and optional Gemini doubts.' },
    { icon: TrendingUp, title: 'Mistake & Revision Engine', desc: 'Spaced repetition flashcards and adaptive tests on weak chapters.' },
  ];

  return (
    <div className="min-h-screen bg-[var(--lakshya-bg)] text-[var(--lakshya-text)] flex items-center justify-center p-4 md:p-8">
      <div className="max-w-6xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left editorial showcase */}
        <div className="lg:col-span-6 flex flex-col justify-between bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] rounded-2xl overflow-hidden">
          <div className="p-8 sm:p-10 bg-[var(--lakshya-surface-muted)] border-b border-[var(--lakshya-border)]">
            <div className="flex items-center gap-3 mb-8"><Target className="w-8 h-8" /><span className="text-xl font-semibold tracking-tight">LAKSHYA</span></div>
            <div className="text-xs uppercase tracking-widest text-[var(--lakshya-text-muted)] mb-3">Your personal study workspace</div>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight leading-tight">Your books.<br/>Your exams.<br/>Your pace.</h1>
            <p className="text-sm text-[var(--lakshya-text-muted)] mt-4">Turn your study material into a personal test series.</p>
          </div>

          <div className="p-6 space-y-4">
            <p className="text-sm text-[var(--lakshya-text-muted)]">
              Offline-first exam preparation workspace built to preserve your personal PYQ books, equations, diagrams, and QR video solutions.
            </p>
            <div className="space-y-3">
              {pillars.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-[var(--lakshya-accent-soft)] text-[var(--lakshya-accent)] flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold">
                        0{idx + 1}. {item.title}
                      </div>
                      <div className="text-xs text-[var(--lakshya-text-muted)]">{item.desc}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right setup form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-6 bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-6"
        >
          <div className="space-y-5">
            <div>
              <h2 className="font-display text-2xl font-bold">Configure Your Workspace</h2>
              <p className="text-sm text-[var(--lakshya-text-muted)] mt-1">
                Everything runs locally in your browser storage. No mandatory account or cloud upload required.
              </p>
            </div>

            {/* Mode selector */}
            <div className="flex items-center gap-2 p-1 bg-[var(--lakshya-surface-muted)] rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setAuthMode('guest')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  authMode === 'guest'
                    ? 'bg-[var(--lakshya-surface)] text-[var(--lakshya-text)] shadow-sm'
                    : 'text-[var(--lakshya-text-muted)]'
                }`}
              >
                Offline Guest Mode
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('email')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  authMode === 'email'
                    ? 'bg-[var(--lakshya-surface)] text-[var(--lakshya-text)] shadow-sm'
                    : 'text-[var(--lakshya-text-muted)]'
                }`}
              >
                Local Profile + Email (no sign-in)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-1.5">Your Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Aarav Sharma"
                  className="w-full px-3 py-2.5 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] focus:outline-none focus:ring-2 focus:ring-[var(--lakshya-accent)]"
                />
              </div>
              {authMode === 'email' && (
                <div>
                  <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-1.5">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3 py-2.5 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] focus:outline-none focus:ring-2 focus:ring-[var(--lakshya-accent)]"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-1.5">Target Exam Date</label>
                <input
                  type="date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--lakshya-accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-1.5">Daily Question Goal</label>
                <input
                  type="number"
                  min={5}
                  max={200}
                  value={dailyTarget}
                  onChange={(e) => setDailyTarget(Number(e.target.value))}
                  className="w-full px-3 py-2.5 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--lakshya-accent)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-2">Select Target Examination</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {EXAM_CATEGORIES.map((exam) => {
                  const active = targetExam === exam;
                  return (
                    <button
                      type="button"
                      key={exam}
                      onClick={() => setTargetExam(exam)}
                      className={`px-2.5 py-2 text-xs font-medium rounded-lg border text-left transition-colors truncate ${
                        active
                          ? 'bg-[var(--lakshya-accent)] text-white border-[var(--lakshya-accent)]'
                          : 'bg-[var(--lakshya-bg)] border-[var(--lakshya-border)] hover:border-[var(--lakshya-accent)]'
                      }`}
                    >
                      {exam}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[var(--lakshya-surface-muted)] cursor-pointer">
              <input
                type="checkbox"
                checked={loadSamples}
                onChange={(e) => setLoadSamples(e.target.checked)}
                className="mt-0.5 rounded"
              />
              <div className="text-xs">
                <div className="font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--lakshya-accent)]" />
                  Include Starter PYQ Practice Sets (GATE, JEE, UPSC)
                </div>
                <div className="text-[var(--lakshya-text-muted)] mt-0.5">
                  Adds 9 open-licensed practice questions with LaTeX formulas and a QR video solution link so you can test mocks immediately alongside your own PDFs.
                </div>
              </div>
            </label>
          </div>

          <button
            type="submit"
            className="w-full py-3 px-6 rounded-xl bg-[var(--lakshya-accent)] hover:bg-[var(--lakshya-accent-hover)] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <CheckCircle2 className="w-4 h-4" />
            Enter LAKSHYA Study Workspace
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
