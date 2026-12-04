import React, { useMemo, useState } from 'react';
import { Download, HardDrive, RotateCcw, Sparkles, Trash2, Upload } from 'lucide-react';
import {
  AccentColor,
  AIExplanationCache,
  AppLanguage,
  AppSettings,
  Book,
  ExamCategory,
  FontScale,
  LakshyaExportPayload,
  Question,
  TestSession,
  ThemeMode,
  UserProfile,
} from '../types/lakshya';
import { lakshyaDb } from '../db/lakshyaDb';

interface SettingsViewProps {
  profile: UserProfile;
  settings: AppSettings;
  books: Book[];
  questions: Question[];
  sessions: TestSession[];
  aiCache: AIExplanationCache[];
  onUpdateProfile: (p: UserProfile) => Promise<void>;
  onUpdateSettings: (s: AppSettings) => Promise<void>;
  onClearAiCache: () => Promise<void>;
  onLoadSamplePacks: () => Promise<void>;
  onRestoreBackup: (payload: LakshyaExportPayload) => Promise<void>;
  onResetAllData: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  profile,
  settings,
  books,
  questions,
  sessions,
  aiCache,
  onUpdateProfile,
  onUpdateSettings,
  onClearAiCache,
  onLoadSamplePacks,
  onRestoreBackup,
  onResetAllData,
}) => {
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const storageEstimateKb = useMemo(() => {
    const booksBytes = books.reduce((sum, b) => sum + (b.fileSizeBytes || 0), 0);
    const jsonBytes = JSON.stringify({ questions, aiCache }).length;
    return Math.round((booksBytes + jsonBytes) / 1024);
  }, [books, questions, aiCache]);

  const handleExportFullBackup = async () => {
    const payload = await lakshyaDb.exportBackup();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LAKSHYA_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusNote('Full local backup downloaded as JSON.');
  };

  const handleImportBackup = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as LakshyaExportPayload;
      await onRestoreBackup(parsed);
      setStatusNote('Backup restored successfully into local IndexedDB.');
    } catch (err: unknown) {
      setStatusNote(err instanceof Error ? err.message : 'Failed to parse backup file.');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="pb-4 border-b border-[var(--lakshya-border)]">
        <h1 className="font-display text-2xl font-bold">Settings, Storage & Profile</h1>
        <p className="text-sm text-[var(--lakshya-text-muted)]">
          Customize theme, exam defaults, PDF parsing profile, optional AI consent, and offline backups.
        </p>
      </div>

      {statusNote && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
          {statusNote}
        </div>
      )}

      {/* Appearance */}
      <section className="p-6 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-5">
        <h2 className="font-display font-bold text-base">Appearance & Accessibility</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-2">Theme Mode</label>
            <div className="flex gap-2">
              {(['light', 'dark', 'amoled'] as ThemeMode[]).map((mode) => (
                <button
                  key={mode}
                  onClick={() => onUpdateSettings({ ...settings, theme: mode })}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold capitalize border ${
                    settings.theme === mode
                      ? 'bg-[var(--lakshya-accent)] text-white border-[var(--lakshya-accent)]'
                      : 'bg-[var(--lakshya-bg)] border-[var(--lakshya-border)]'
                  }`}
                >
                  {mode === 'amoled' ? 'AMOLED Black' : mode}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-2">Accent Color</label>
            <div className="flex flex-wrap gap-2">
              {(['neutral', 'indigo', 'violet', 'emerald', 'amber', 'sky'] as AccentColor[]).map((acc) => (
                <button
                  key={acc}
                  onClick={() => onUpdateSettings({ ...settings, accent: acc })}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold capitalize border ${
                    settings.accent === acc
                      ? 'bg-[var(--lakshya-accent)] text-white border-[var(--lakshya-accent)]'
                      : 'bg-[var(--lakshya-bg)] border-[var(--lakshya-border)]'
                  }`}
                >
                  {acc}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-2">Font Size</label>
            <div className="flex gap-2">
              {([
                { id: 'sm', label: 'Compact' },
                { id: 'md', label: 'Standard' },
                { id: 'lg', label: 'Large' },
              ] as Array<{ id: FontScale; label: string }>).map((fs) => (
                <button
                  key={fs.id}
                  onClick={() => onUpdateSettings({ ...settings, fontScale: fs.id })}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold border ${
                    settings.fontScale === fs.id
                      ? 'bg-[var(--lakshya-accent)] text-white border-[var(--lakshya-accent)]'
                      : 'bg-[var(--lakshya-bg)] border-[var(--lakshya-border)]'
                  }`}
                >
                  {fs.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-2">Interface Language</label>
            <div className="flex gap-2">
              {([
                { id: 'en', label: 'English' },
                { id: 'hi', label: 'हिन्दी (Hindi)' },
              ] as Array<{ id: AppLanguage; label: string }>).map((lang) => (
                <button
                  key={lang.id}
                  onClick={() => onUpdateSettings({ ...settings, language: lang.id })}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold border ${
                    settings.language === lang.id
                      ? 'bg-[var(--lakshya-accent)] text-white border-[var(--lakshya-accent)]'
                      : 'bg-[var(--lakshya-bg)] border-[var(--lakshya-border)]'
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Profile & Exam Target */}
      <section className="p-6 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-4">
        <h2 className="font-display font-bold text-base">Student Profile & Exam Goal</h2>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-[var(--lakshya-text-muted)] mb-1">Display Name</label>
            <input
              type="text"
              value={profile.name}
              onChange={(e) => onUpdateProfile({ ...profile, name: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--lakshya-text-muted)] mb-1">Target Exam</label>
            <select
              value={profile.targetExam}
              onChange={(e) => onUpdateProfile({ ...profile, targetExam: e.target.value as ExamCategory })}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
            >
              {['GATE', 'JEE Main', 'JEE Advanced', 'NEET', 'UPSC', 'SSC', 'Banking', 'CAT', 'CUET', 'Custom'].map((ex) => (
                <option key={ex} value={ex}>
                  {ex}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[var(--lakshya-text-muted)] mb-1">Exam Date</label>
            <input
              type="date"
              value={profile.examDate}
              onChange={(e) => onUpdateProfile({ ...profile, examDate: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--lakshya-text-muted)] mb-1">Daily Target Qs</label>
            <input
              type="number"
              min={5}
              max={200}
              value={profile.dailyTargetQuestions}
              onChange={(e) => onUpdateProfile({ ...profile, dailyTargetQuestions: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] tabular-nums"
            />
          </div>
        </div>
      </section>

      {/* PDF Processing & AI Settings */}
      <section className="p-6 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-4">
        <h2 className="font-display font-bold text-base">PDF Engine & Optional AI Controls</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <label className="flex items-center justify-between p-3 rounded-xl bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] cursor-pointer">
            <span>Automatic Local QR Code Scanning on PDF Import</span>
            <input
              type="checkbox"
              checked={settings.autoQrScan}
              onChange={(e) => onUpdateSettings({ ...settings, autoQrScan: e.target.checked })}
            />
          </label>
          <label className="flex items-center justify-between p-3 rounded-xl bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] cursor-pointer">
            <span>Enable Optional Gemini AI Tutor & Notes Generator</span>
            <input
              type="checkbox"
              checked={settings.aiEnabled}
              onChange={(e) => onUpdateSettings({ ...settings, aiEnabled: e.target.checked })}
            />
          </label>
          <label className="flex items-center justify-between p-3 rounded-xl bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] cursor-pointer">
            <span>Consent to Send Selected Question Snippets to AI</span>
            <input
              type="checkbox"
              checked={settings.aiConsentGranted}
              onChange={(e) => onUpdateSettings({ ...settings, aiConsentGranted: e.target.checked })}
            />
          </label>
          <div className="flex items-center justify-between p-3 rounded-xl bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]">
            <span>Cached AI Explanations ({aiCache.length})</span>
            <button onClick={onClearAiCache} className="text-rose-500 font-semibold hover:underline">
              Clear Cache
            </button>
          </div>
        </div>
      </section>

      {/* Smart Storage Manager & Backup */}
      <section className="p-6 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-bold text-base flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-[var(--lakshya-accent)]" />
            Smart Storage Manager & Local Backup
          </h2>
          <span className="text-xs font-mono tabular-nums text-[var(--lakshya-text-muted)]">
            Est. {storageEstimateKb} KB in IndexedDB
          </span>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center p-3 rounded-xl bg-[var(--lakshya-surface-muted)] text-xs tabular-nums">
          <div>
            <div className="font-mono font-bold text-base">{books.length}</div>
            <div className="text-[var(--lakshya-text-muted)]">Books</div>
          </div>
          <div>
            <div className="font-mono font-bold text-base">{questions.length}</div>
            <div className="text-[var(--lakshya-text-muted)]">Questions</div>
          </div>
          <div>
            <div className="font-mono font-bold text-base">{sessions.length}</div>
            <div className="text-[var(--lakshya-text-muted)]">Test Sessions</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleExportFullBackup}
            className="px-4 py-2 rounded-xl bg-[var(--lakshya-accent)] text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Export Full Backup (JSON)
          </button>

          <label className="px-4 py-2 rounded-xl border border-[var(--lakshya-border)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:border-[var(--lakshya-accent)]">
            <Upload className="w-3.5 h-3.5" /> Restore Backup
            <input
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImportBackup(f);
              }}
            />
          </label>

          <button
            onClick={onLoadSamplePacks}
            className="px-4 py-2 rounded-xl border border-[var(--lakshya-border)] text-xs font-semibold flex items-center gap-1.5 hover:border-[var(--lakshya-accent)]"
          >
            <Sparkles className="w-3.5 h-3.5 text-[var(--lakshya-accent)]" /> Reload Starter Practice Packs
          </button>

          <button
            onClick={() => setConfirmClearAll(true)}
            className="px-4 py-2 rounded-xl border border-rose-500/40 text-rose-500 text-xs font-semibold flex items-center gap-1.5 ml-auto"
          >
            <Trash2 className="w-3.5 h-3.5" /> Wipe Local Data
          </button>
        </div>
      </section>

      {confirmClearAll && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] rounded-2xl p-6 max-w-sm w-full space-y-4">
            <h3 className="font-display font-bold text-base">Erase All Local LAKSHYA Data?</h3>
            <p className="text-xs text-[var(--lakshya-text-muted)]">
              This clears all imported books, question banks, test history, mistakes, and settings from this browser. Export a backup first if needed.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmClearAll(false)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[var(--lakshya-border)]"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  await onResetAllData();
                  setConfirmClearAll(false);
                }}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Wipe Everything
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
