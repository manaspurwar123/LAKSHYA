import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Crop,
  Play,
  Plus,
  QrCode,
  Redo2,
  Sparkles,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AppSettings, Book, Question, QuestionType } from '../types/lakshya';
import { MathText } from './MathText';
import { classifyQrUrl } from '../engine/pdfImport';

interface VerificationStudioProps {
  book: Book;
  questions: Question[];
  settings: AppSettings;
  isOnline: boolean;
  onBack: () => void;
  onStartMockNow?: (bookId: string) => void;
  onSaveQuestion: (q: Question) => Promise<void>;
  onDeleteQuestion: (id: string) => Promise<void>;
  onAddQuestions: (qs: Question[]) => Promise<void>;
  onConsentAi: () => void;
}

export const VerificationStudio: React.FC<VerificationStudioProps> = ({
  book,
  questions,
  settings,
  isOnline,
  onBack,
  onStartMockNow,
  onSaveQuestion,
  onDeleteQuestion,
  onAddQuestions,
  onConsentAi,
}) => {
  const [filter, setFilter] = useState<'all' | 'low_conf' | 'missing_ans' | 'has_qr'>('all');
  const [selectedId, setSelectedId] = useState<string>(questions[0]?.id || '');
  const [zoom, setZoom] = useState<number>(1);
  const [undoStack, setUndoStack] = useState<Question[]>([]);
  const [redoStack, setRedoStack] = useState<Question[]>([]);
  const [aiExtracting, setAiExtracting] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Interactive Diagram Cropper state
  const [cropMode, setCropMode] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragRect, setDragRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const snapshotImgRef = useRef<HTMLImageElement>(null);

  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => {
      if (filter === 'low_conf') return q.extractionConfidence < settings.confidenceThreshold;
      if (filter === 'missing_ans') return !q.correctAnswer || q.verificationStatus === 'missing';
      if (filter === 'has_qr') return Boolean(q.qrLink?.url);
      return true;
    });
  }, [questions, filter, settings.confidenceThreshold]);

  const activeQuestion = useMemo(
    () => questions.find((q) => q.id === selectedId) || filteredQuestions[0] || null,
    [questions, selectedId, filteredQuestions]
  );

  const verifiedCount = questions.filter(
    (q) => q.verificationStatus === 'verified_book' || q.verificationStatus === 'user_confirmed'
  ).length;

  const commitEdit = async (updated: Question) => {
    if (activeQuestion) {
      setUndoStack((s) => [...s.slice(-19), activeQuestion]);
      setRedoStack([]);
    }
    await onSaveQuestion({ ...updated, updatedAt: Date.now() });
  };

  const handleUndo = async () => {
    const prev = undoStack[undoStack.length - 1];
    if (!prev) return;
    setUndoStack((s) => s.slice(0, -1));
    if (activeQuestion) setRedoStack((r) => [...r, activeQuestion]);
    await onSaveQuestion(prev);
    setSelectedId(prev.id);
  };

  const handleRedo = async () => {
    const next = redoStack[redoStack.length - 1];
    if (!next) return;
    setRedoStack((r) => r.slice(0, -1));
    if (activeQuestion) setUndoStack((s) => [...s, activeQuestion]);
    await onSaveQuestion(next);
    setSelectedId(next.id);
  };

  const handleAddBlankQuestion = async () => {
    const now = Date.now();
    const newQ: Question = {
      id: `${book.id}_manual_${now}`,
      bookId: book.id,
      bookTitle: book.title,
      originalNumber: `Q${questions.length + 1}`,
      questionText: 'Enter new question text here (supports LaTeX $x^2 + y^2 = r^2$)',
      type: 'MCQ',
      options: [
        { label: 'A', text: 'Option A' },
        { label: 'B', text: 'Option B' },
        { label: 'C', text: 'Option C' },
        { label: 'D', text: 'Option D' },
      ],
      correctAnswer: 'A',
      subject: book.subject,
      topic: 'Manual Entry',
      chapter: 'Custom',
      examName: book.examCategory,
      marks: 4,
      negativeMarks: 1,
      difficulty: 'Medium',
      pageNumber: 1,
      extractionConfidence: 100,
      verificationStatus: 'user_confirmed',
      sourceOrigin: 'manual',
      createdAt: now,
      updatedAt: now,
    };
    await onAddQuestions([newQ]);
    setSelectedId(newQ.id);
  };

  const handleAiVisionExtract = async () => {
    if (!activeQuestion) return;
    if (!isOnline) {
      setAiError('Internet connection required for optional AI-assisted extraction.');
      return;
    }
    if (!settings.aiConsentGranted) {
      onConsentAi();
      return;
    }

    const pageImg =
      (activeQuestion.pageNumber ? book.pageSnapshots?.[activeQuestion.pageNumber] : undefined) ||
      activeQuestion.pageImageDataUrl;

    if (!pageImg && !activeQuestion.questionText) return;

    setAiExtracting(true);
    setAiError(null);
    try {
      const payload = pageImg
        ? {
            imageBase64: pageImg.split(',')[1],
            mimeType: pageImg.startsWith('data:image/png') ? 'image/png' : 'image/jpeg',
          }
        : { pageText: activeQuestion.questionText };

      const resp = await fetch('/api/ai/extract-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'AI extraction failed.');
      const extracted = data.questions || [];
      if (extracted.length === 0) {
        setAiError('AI could not isolate clear questions from this page.');
      } else {
        const now = Date.now();
        const converted: Question[] = extracted.map(
          (
            item: {
              questionNumber?: string;
              questionText: string;
              type?: string;
              options?: string[];
              correctAnswer?: string;
              writtenSolution?: string;
              subject?: string;
              topic?: string;
            },
            idx: number
          ) => ({
            id: `${book.id}_ai_ext_${now}_${idx}`,
            bookId: book.id,
            bookTitle: book.title,
            originalNumber: item.questionNumber || `Q${questions.length + idx + 1}`,
            questionText: item.questionText,
            type: (['MCQ', 'MSQ', 'NAT', 'TF'].includes(item.type || '') ? item.type : 'MCQ') as QuestionType,
            options: Array.isArray(item.options)
              ? item.options.map((t, oi) => ({ label: String.fromCharCode(65 + oi), text: t }))
              : [],
            correctAnswer: item.correctAnswer || '',
            subject: item.subject || book.subject,
            topic: item.topic || 'AI Assisted Extract',
            chapter: `Page ${activeQuestion.pageNumber ?? 1}`,
            examName: book.examCategory,
            marks: 4,
            negativeMarks: 1,
            difficulty: 'Medium',
            pageNumber: activeQuestion.pageNumber,
            pageImageDataUrl: activeQuestion.pageImageDataUrl || pageImg,
            writtenSolution: item.writtenSolution || undefined,
            extractionConfidence: 82,
            verificationStatus: item.correctAnswer ? 'ai_suggested' : 'missing',
            sourceOrigin: 'extracted',
            createdAt: now,
            updatedAt: now,
          })
        );
        await onAddQuestions(converted);
        setSelectedId(converted[0].id);
      }
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'AI extraction failed.');
    } finally {
      setAiExtracting(false);
    }
  };

  const handleBulkApproveHighConfidence = async () => {
    const toApprove = questions.filter(
      (q) => q.correctAnswer && q.verificationStatus !== 'verified_book' && q.verificationStatus !== 'user_confirmed'
    );
    for (const q of toApprove) {
      await onSaveQuestion({ ...q, verificationStatus: 'user_confirmed', updatedAt: Date.now() });
    }
  };

  const pageSnapshotForSideViewer =
    (activeQuestion?.pageNumber ? book.pageSnapshots?.[activeQuestion.pageNumber] : undefined) ||
    activeQuestion?.pageImageDataUrl;

  const applyDiagramCrop = async () => {
    if (!activeQuestion || !dragRect || !snapshotImgRef.current) return;
    const imgEl = snapshotImgRef.current;
    const displayW = imgEl.clientWidth;
    const displayH = imgEl.clientHeight;
    if (displayW <= 0 || displayH <= 0 || dragRect.w < 12 || dragRect.h < 12) return;

    const scaleX = imgEl.naturalWidth / displayW;
    const scaleY = imgEl.naturalHeight / displayH;
    const sx = Math.max(0, Math.round(dragRect.x * scaleX));
    const sy = Math.max(0, Math.round(dragRect.y * scaleY));
    const sw = Math.min(imgEl.naturalWidth - sx, Math.round(dragRect.w * scaleX));
    const sh = Math.min(imgEl.naturalHeight - sy, Math.round(dragRect.h * scaleY));

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(imgEl, sx, sy, sw, sh, 0, 0, sw, sh);
    const croppedUrl = canvas.toDataURL('image/jpeg', 0.88);
    await commitEdit({ ...activeQuestion, pageImageDataUrl: croppedUrl });
    setCropMode(false);
    setDragRect(null);
    setDragStart(null);
  };

  return (
    <div className="space-y-5">
      {/* Studio Top Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[var(--lakshya-border)]">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2 rounded-lg bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] hover:border-[var(--lakshya-accent)]"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="font-display font-bold text-lg truncate max-w-xl">{book.title}</h1>
            <div className="text-xs text-[var(--lakshya-text-muted)] tabular-nums">
              Verification Studio · {questions.length} extracted · {verifiedCount} verified ·{' '}
              {questions.filter((q) => !q.correctAnswer).length} missing key
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onStartMockNow && questions.length > 0 && (
            <button
              onClick={() => onStartMockNow(book.id)}
              className="px-3.5 py-1.5 rounded-lg bg-[var(--lakshya-accent)] hover:bg-[var(--lakshya-accent-hover)] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" /> Start Mock Test
            </button>
          )}
          <button
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            className="px-3 py-1.5 rounded-lg border border-[var(--lakshya-border)] text-xs font-medium disabled:opacity-40 flex items-center gap-1"
          >
            <Undo2 className="w-3.5 h-3.5" /> Undo
          </button>
          <button
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            className="px-3 py-1.5 rounded-lg border border-[var(--lakshya-border)] text-xs font-medium disabled:opacity-40 flex items-center gap-1"
          >
            <Redo2 className="w-3.5 h-3.5" /> Redo
          </button>
          <button
            onClick={handleBulkApproveHighConfidence}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
          >
            <CheckCircle2 className="w-3.5 h-3.5" /> Approve Answered
          </button>
          <button
            onClick={handleAddBlankQuestion}
            className="px-3 py-1.5 rounded-lg border border-[var(--lakshya-border)] hover:border-[var(--lakshya-accent)] text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> Add Question
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'all', label: `All (${questions.length})` },
          {
            id: 'low_conf',
            label: `Low Confidence (${questions.filter((q) => q.extractionConfidence < settings.confidenceThreshold).length})`,
          },
          { id: 'missing_ans', label: `Missing Answer (${questions.filter((q) => !q.correctAnswer).length})` },
          { id: 'has_qr', label: `QR Linked (${questions.filter((q) => Boolean(q.qrLink?.url)).length})` },
        ].map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id as typeof filter)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              filter === f.id
                ? 'bg-[var(--lakshya-accent)] text-white'
                : 'bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] text-[var(--lakshya-text-muted)]'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Main Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Question List */}
        <div className="lg:col-span-3 bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] rounded-2xl p-3 max-h-[70vh] overflow-y-auto space-y-1.5">
          {filteredQuestions.map((q) => {
            const selected = activeQuestion?.id === q.id;
            return (
              <button
                key={q.id}
                onClick={() => {
                  setSelectedId(q.id);
                  setCropMode(false);
                  setDragRect(null);
                }}
                className={`w-full text-left p-3 rounded-xl border transition-colors ${
                  selected
                    ? 'bg-[var(--lakshya-accent-soft)] border-[var(--lakshya-accent)]'
                    : 'bg-[var(--lakshya-bg)] border-transparent hover:border-[var(--lakshya-border)]'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>
                    {q.originalNumber} · {q.type}
                  </span>
                  <span className="font-mono tabular-nums text-[var(--lakshya-text-muted)]">
                    {q.extractionConfidence}%
                  </span>
                </div>
                <div className="text-xs text-[var(--lakshya-text-muted)] truncate mt-1">{q.questionText}</div>
                <div className="text-[11px] mt-1 flex items-center gap-2 text-[var(--lakshya-text-muted)]">
                  <span>Key: {q.correctAnswer || 'Missing'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{q.pageImageDataUrl ? 'Has Diagram' : 'Text'}</span>
                </div>
              </button>
            );
          })}
          {filteredQuestions.length === 0 && (
            <div className="p-6 text-center text-xs text-[var(--lakshya-text-muted)]">No questions match this filter.</div>
          )}
        </div>

        {/* Center/Right Editor + Optional Side-by-Side PDF Page Snapshot */}
        {activeQuestion ? (
          <div className="lg:col-span-9 grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Question Editor */}
            <div
              className={`${
                pageSnapshotForSideViewer ? 'xl:col-span-7' : 'xl:col-span-12'
              } bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] rounded-2xl p-5 space-y-4`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--lakshya-border)]">
                <div className="text-xs text-[var(--lakshya-text-muted)] tabular-nums">
                  {activeQuestion.originalNumber} · Page {activeQuestion.pageNumber ?? 1} · Confidence{' '}
                  {activeQuestion.extractionConfidence}% · Status:{' '}
                  <strong className="text-[var(--lakshya-text)]">{activeQuestion.verificationStatus}</strong>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => commitEdit({ ...activeQuestion, verificationStatus: 'user_confirmed' })}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" /> Verify
                  </button>
                  <button
                    onClick={() => onDeleteQuestion(activeQuestion.id)}
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                    title="Delete question"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] text-[var(--lakshya-text-muted)] mb-1">Type</label>
                  <select
                    value={activeQuestion.type}
                    onChange={(e) => commitEdit({ ...activeQuestion, type: e.target.value as QuestionType })}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
                  >
                    <option value="MCQ">MCQ</option>
                    <option value="MSQ">MSQ</option>
                    <option value="NAT">NAT</option>
                    <option value="TF">True / False</option>
                    <option value="Statement">Statement</option>
                    <option value="AssertionReason">Assertion-Reason</option>
                    <option value="Diagram">Diagram</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--lakshya-text-muted)] mb-1">Subject</label>
                  <input
                    type="text"
                    value={activeQuestion.subject}
                    onChange={(e) => commitEdit({ ...activeQuestion, subject: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--lakshya-text-muted)] mb-1">Marks</label>
                  <input
                    type="number"
                    step="0.5"
                    value={activeQuestion.marks}
                    onChange={(e) => commitEdit({ ...activeQuestion, marks: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--lakshya-text-muted)] mb-1">Negative</label>
                  <input
                    type="number"
                    step="0.01"
                    value={activeQuestion.negativeMarks}
                    onChange={(e) => commitEdit({ ...activeQuestion, negativeMarks: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-1">
                  Question Text (supports LaTeX $...$)
                </label>
                <textarea
                  rows={4}
                  value={activeQuestion.questionText}
                  onChange={(e) => commitEdit({ ...activeQuestion, questionText: e.target.value })}
                  className="w-full p-3 text-sm rounded-xl bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
                />
                <div className="mt-2 p-3 rounded-xl bg-[var(--lakshya-surface-muted)] text-xs">
                  <div className="text-[11px] font-medium text-[var(--lakshya-text-muted)] mb-1">Rendered Preview:</div>
                  <MathText text={activeQuestion.questionText} />
                </div>
              </div>

              {/* Attached Diagram Preview */}
              {activeQuestion.pageImageDataUrl && (
                <div className="p-3 rounded-xl bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">Attached Diagram / Crop</span>
                    <button
                      type="button"
                      onClick={() => commitEdit({ ...activeQuestion, pageImageDataUrl: undefined })}
                      className="text-rose-500 hover:underline flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" /> Remove Diagram
                    </button>
                  </div>
                  <img
                    src={activeQuestion.pageImageDataUrl}
                    alt={`Attached diagram for ${activeQuestion.originalNumber}`}
                    referrerPolicy="no-referrer"
                    className="max-h-48 rounded-lg object-contain bg-white border border-[var(--lakshya-border)]"
                  />
                </div>
              )}

              {activeQuestion.type !== 'NAT' && (
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-[var(--lakshya-text-muted)]">Answer Options</label>
                  {activeQuestion.options.map((opt, idx) => (
                    <div key={opt.label} className="flex items-center gap-2">
                      <span className="w-6 text-xs font-mono font-bold text-center">{opt.label}</span>
                      <input
                        type="text"
                        value={opt.text}
                        onChange={(e) => {
                          const updatedOpts = activeQuestion.options.map((o, i) =>
                            i === idx ? { ...o, text: e.target.value } : o
                          );
                          commitEdit({ ...activeQuestion, options: updatedOpts });
                        }}
                        className="flex-1 px-3 py-1.5 text-xs rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
                      />
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-1">
                    Correct Answer (e.g. A, A,C, or 4.5)
                  </label>
                  <input
                    type="text"
                    value={activeQuestion.correctAnswer}
                    onChange={(e) =>
                      commitEdit({
                        ...activeQuestion,
                        correctAnswer: e.target.value,
                        verificationStatus: e.target.value.trim() ? 'user_confirmed' : 'missing',
                      })
                    }
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-1 flex items-center gap-1">
                    <QrCode className="w-3.5 h-3.5" /> QR Video Solution URL
                  </label>
                  <input
                    type="url"
                    value={activeQuestion.qrLink?.url || ''}
                    onChange={(e) => {
                      const val = e.target.value.trim();
                      commitEdit({
                        ...activeQuestion,
                        qrLink: val ? classifyQrUrl(val, activeQuestion.pageNumber) : undefined,
                      });
                    }}
                    placeholder="https://youtube.com/watch?v=..."
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-1">
                  Written Solution / Explanation (shown on Submit)
                </label>
                <textarea
                  rows={3}
                  value={activeQuestion.writtenSolution || ''}
                  onChange={(e) => commitEdit({ ...activeQuestion, writtenSolution: e.target.value })}
                  placeholder="Enter book solution or formula derivation..."
                  className="w-full p-3 text-xs rounded-xl bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
                />
              </div>
            </div>

            {/* Original PDF/Image Side-by-Side Viewer + Interactive Diagram Cropper */}
            {pageSnapshotForSideViewer && (
              <div className="xl:col-span-5 bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] rounded-2xl p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold">Original Page {activeQuestion.pageNumber ?? 1}</div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setCropMode((v) => !v);
                        setDragRect(null);
                        setDragStart(null);
                        setZoom(1);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 ${
                        cropMode
                          ? 'bg-[var(--lakshya-accent)] text-white'
                          : 'bg-[var(--lakshya-surface-muted)] hover:bg-[var(--lakshya-border)]'
                      }`}
                    >
                      <Crop className="w-3 h-3" /> {cropMode ? 'Cancel Crop' : 'Crop Diagram'}
                    </button>
                    {!cropMode && (
                      <>
                        <button
                          onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
                          className="p-1.5 rounded hover:bg-[var(--lakshya-surface-muted)]"
                        >
                          <ZoomOut className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                          className="p-1.5 rounded hover:bg-[var(--lakshya-surface-muted)]"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {cropMode && (
                  <div className="p-2.5 rounded-lg bg-[var(--lakshya-accent-soft)] text-[11px] flex items-center justify-between gap-2">
                    <span>Drag a box over the figure/diagram below, then click Apply.</span>
                    <button
                      type="button"
                      onClick={applyDiagramCrop}
                      disabled={!dragRect || dragRect.w < 12}
                      className="px-2.5 py-1 rounded bg-[var(--lakshya-accent)] text-white font-semibold disabled:opacity-40 whitespace-nowrap"
                    >
                      Apply Crop
                    </button>
                  </div>
                )}

                <div className="flex-1 overflow-auto rounded-xl bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] max-h-[55vh]">
                  <div
                    className={`relative inline-block w-full ${cropMode ? 'cursor-crosshair select-none' : ''}`}
                    onMouseDown={(e) => {
                      if (!cropMode || !snapshotImgRef.current) return;
                      const rect = snapshotImgRef.current.getBoundingClientRect();
                      const x = e.clientX - rect.left;
                      const y = e.clientY - rect.top;
                      setDragStart({ x, y });
                      setDragRect({ x, y, w: 0, h: 0 });
                    }}
                    onMouseMove={(e) => {
                      if (!cropMode || !dragStart || !snapshotImgRef.current) return;
                      const rect = snapshotImgRef.current.getBoundingClientRect();
                      const curX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
                      const curY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
                      setDragRect({
                        x: Math.min(dragStart.x, curX),
                        y: Math.min(dragStart.y, curY),
                        w: Math.abs(curX - dragStart.x),
                        h: Math.abs(curY - dragStart.y),
                      });
                    }}
                    onMouseUp={() => setDragStart(null)}
                  >
                    <img
                      ref={snapshotImgRef}
                      src={pageSnapshotForSideViewer}
                      alt={`Original page ${activeQuestion.pageNumber ?? 1}`}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      style={{ transform: `scale(${cropMode ? 1 : zoom})`, transformOrigin: 'top left' }}
                      className="max-w-none w-full transition-transform block"
                    />
                    {cropMode && dragRect && dragRect.w > 2 && dragRect.h > 2 && (
                      <div
                        className="absolute border-2 border-[var(--lakshya-accent)] bg-[var(--lakshya-accent)]/20 pointer-events-none"
                        style={{
                          left: dragRect.x,
                          top: dragRect.y,
                          width: dragRect.w,
                          height: dragRect.h,
                        }}
                      />
                    )}
                  </div>
                </div>

                {aiError && <div className="text-xs text-rose-500">{aiError}</div>}

                <button
                  onClick={handleAiVisionExtract}
                  disabled={aiExtracting}
                  className="w-full py-2 px-3 rounded-xl bg-[var(--lakshya-surface-muted)] hover:bg-[var(--lakshya-accent)] hover:text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {aiExtracting ? 'Transcribing Page with AI Vision...' : 'Optional AI Vision Transcribe This Page'}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="lg:col-span-9 p-12 text-center rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)]">
            <p className="text-sm text-[var(--lakshya-text-muted)]">Select or add a question to inspect and verify.</p>
          </div>
        )}
      </div>
    </div>
  );
};
