import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookOpen,
  CheckCircle2,
  Download,
  FileText,
  FileUp,
  FolderOpen,
  Image as ImageIcon,
  KeyRound,
  Lock,
  Pause,
  Play,
  QrCode,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { AppSettings, Book, ExamCategory, Question } from '../types/lakshya';
import { extractAnswerKeyMap, parseRawTextToQuestions } from '../engine/parser';
import {
  ImportProgress,
  PdfImportControl,
  computeFileSignature,
  processPdfFilePageByPage,
  scanImageFile,
} from '../engine/pdfImport';

interface LibraryAndImportProps {
  books: Book[];
  questions: Question[];
  settings: AppSettings;
  isOnline: boolean;
  importOpen: boolean;
  onCloseImport: () => void;
  onOpenImport: () => void;
  onBookImported: (book: Book, questions: Question[]) => Promise<void>;
  onUpdateBook: (book: Book) => Promise<void>;
  onDeleteBook: (bookId: string) => Promise<void>;
  onUpdateQuestions: (questions: Question[]) => Promise<void>;
  onOpenStudio: (bookId: string) => void;
  onStartBookMock: (bookId: string) => void;
  onConsentAi: () => void;
}

const EXAM_OPTIONS: ExamCategory[] = [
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
  'Custom',
];

export const LibraryAndImport: React.FC<LibraryAndImportProps> = ({
  books,
  questions,
  settings,
  isOnline,
  importOpen,
  onCloseImport,
  onOpenImport,
  onBookImported,
  onUpdateBook,
  onDeleteBook,
  onUpdateQuestions,
  onOpenStudio,
  onStartBookMock,
  onConsentAi,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [activeNoteBookId, setActiveNoteBookId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Import modal states
  const [importMode, setImportMode] = useState<'file' | 'text' | 'ai_notes'>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [bookTitle, setBookTitle] = useState('');
  const [subject, setSubject] = useState('General');
  const [examCategory, setExamCategory] = useState<ExamCategory>('GATE');
  const [parsingProfile, setParsingProfile] = useState(settings.parsingProfile);
  const [pageStart, setPageStart] = useState<number>(1);
  const [pageEnd, setPageEnd] = useState<number>(50);
  const [pdfPassword, setPdfPassword] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);
  const [rawPasteText, setRawPasteText] = useState('');
  const [aiNotesDifficulty, setAiNotesDifficulty] = useState<'Easy' | 'Medium' | 'Hard' | 'Mixed'>('Medium');
  const [aiNotesCount, setAiNotesCount] = useState<number>(5);
  const [aiNotesTypes, setAiNotesTypes] = useState<string[]>(['MCQ']);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const controlRef = useRef<PdfImportControl>({ paused: false, cancelled: false });

  // Answer Key Separate Mapper modal
  const [keyMapperBookId, setKeyMapperBookId] = useState<string | null>(null);
  const [keyMapperText, setKeyMapperText] = useState('');
  const [keyMapperNotice, setKeyMapperNotice] = useState<string | null>(null);

  const folders = useMemo(() => {
    const set = new Set<string>(books.map((b) => b.folder));
    return ['ALL', ...Array.from(set)];
  }, [books]);

  const filteredBooks = useMemo(() => {
    return books
      .filter((b) => (showArchived ? b.archived : !b.archived))
      .filter((b) => folderFilter === 'ALL' || b.folder === folderFilter)
      .filter(
        (b) =>
          !searchQuery.trim() ||
          b.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          b.subject.toLowerCase().includes(searchQuery.toLowerCase())
      )
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [books, showArchived, folderFilter, searchQuery]);

  const handleFilePick = async (file: File) => {
    setSelectedFile(file);
    setImportError(null);
    setDuplicateWarning(null);
    setNeedsPassword(false);
    if (!bookTitle) {
      setBookTitle(file.name.replace(/\.[^.]+$/, ''));
    }
    try {
      const sig = await computeFileSignature(file);
      const dup = books.find((b) => b.fileHash === sig);
      if (dup) {
        setDuplicateWarning(`Possible duplicate detected: "${dup.title}" matches this file's signature.`);
      }
    } catch {
      // ignore signature failure
    }
  };

  const resetImportModal = () => {
    setSelectedFile(null);
    setBookTitle('');
    setRawPasteText('');
    setPdfPassword('');
    setNeedsPassword(false);
    setProgress(null);
    setImportError(null);
    setDuplicateWarning(null);
    setIsProcessing(false);
    controlRef.current = { paused: false, cancelled: false };
    onCloseImport();
  };

  const handleRunFileImport = async () => {
    if (!selectedFile) return;
    setImportError(null);
    setIsProcessing(true);
    controlRef.current = { paused: false, cancelled: false };
    const bookId = `book_${Date.now()}`;
    const title = bookTitle.trim() || selectedFile.name;

    try {
      if (selectedFile.type.startsWith('image/') || /\.(jpg|jpeg|png|webp)$/i.test(selectedFile.name)) {
        setProgress({
          phase: 'scanning_qr',
          currentPage: 1,
          totalPages: 1,
          extractedCount: 0,
          qrDetectedCount: 0,
          message: 'Processing image and scanning for QR video solution codes...',
        });
        const res = await scanImageFile(selectedFile, bookId, title, subject, examCategory);
        await onBookImported(res.book, res.questions);
        resetImportModal();
        onOpenStudio(bookId);
        return;
      }

      if (selectedFile.type === 'text/plain' || /\.(txt|md|csv)$/i.test(selectedFile.name)) {
        const text = await selectedFile.text();
        const fileHash = await computeFileSignature(selectedFile);
        const parsed = parseRawTextToQuestions(text, {
          bookId,
          bookTitle: title,
          defaultSubject: subject,
          defaultExam: examCategory,
          parsingProfile,
        });
        const newBook: Book = {
          id: bookId,
          title,
          folder: examCategory,
          examCategory,
          subject,
          fileType: 'text',
          fileHash,
          totalPages: 1,
          fileSizeBytes: selectedFile.size,
          archived: false,
          bookmarkedPages: [],
          personalNotes: '',
          lastReadPage: 1,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        await onBookImported(newBook, parsed.questions);
        resetImportModal();
        onOpenStudio(bookId);
        return;
      }

      // PDF processing (page-by-page, offline Zero-AI)
      const res = await processPdfFilePageByPage({
        file: selectedFile,
        bookId,
        bookTitle: title,
        subject,
        examCategory,
        parsingProfile,
        autoQrScan: settings.autoQrScan,
        pageRange: { start: pageStart, end: pageEnd },
        password: pdfPassword || undefined,
        control: controlRef.current,
        onProgress: (p) => setProgress(p),
      });

      await onBookImported(res.book, res.questions);
      resetImportModal();
      onOpenStudio(bookId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'IMPORT_CANCELLED') {
        setImportError('Import cancelled cleanly. No partial book was saved.');
      } else if (/password/i.test(msg) || (err as { name?: string })?.name === 'PasswordException') {
        setNeedsPassword(true);
        setImportError('This PDF is password-protected. Enter the PDF password above and click Import again.');
      } else {
        setImportError(`Import failed: ${msg}`);
      }
      setIsProcessing(false);
    }
  };

  const handleRunTextImport = async () => {
    if (rawPasteText.trim().length < 15) {
      setImportError('Paste at least 15 characters of questions or study material.');
      return;
    }
    setImportError(null);
    const bookId = `book_${Date.now()}`;
    const title = bookTitle.trim() || `Imported Notes (${new Date().toLocaleDateString()})`;

    if (importMode === 'text') {
      // Zero-AI Deterministic Extraction
      const parsed = parseRawTextToQuestions(rawPasteText, {
        bookId,
        bookTitle: title,
        defaultSubject: subject,
        defaultExam: examCategory,
        parsingProfile,
      });
      const newBook: Book = {
        id: bookId,
        title,
        folder: examCategory,
        examCategory,
        subject,
        fileType: 'text',
        fileHash: `text_${Date.now()}`,
        totalPages: 1,
        fileSizeBytes: rawPasteText.length,
        archived: false,
        bookmarkedPages: [],
        personalNotes: '',
        lastReadPage: 1,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await onBookImported(newBook, parsed.questions);
      resetImportModal();
      onOpenStudio(bookId);
      return;
    }

    // Notes-to-Mock AI Generate Mode
    if (!isOnline) {
      setImportError('Notes-to-Mock AI Generate Mode requires an active internet connection. Use Extract Mode offline instead.');
      return;
    }
    if (!settings.aiConsentGranted) {
      onConsentAi();
      return;
    }

    setIsProcessing(true);
    try {
      const resp = await fetch('/api/ai/generate-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          notesText: rawPasteText,
          subject,
          difficulty: aiNotesDifficulty,
          count: aiNotesCount,
          questionTypes: aiNotesTypes,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to generate questions.');

      const now = Date.now();
      const generatedQuestions: Question[] = (data.questions || []).map(
        (
          item: {
            questionText: string;
            type?: string;
            options?: string[];
            correctAnswer?: string;
            topic?: string;
            difficulty?: string;
            explanation?: string;
          },
          idx: number
        ) => ({
          id: `${bookId}_ai_${idx}_${now}`,
          bookId,
          bookTitle: title,
          originalNumber: `Q${idx + 1}`,
          questionText: item.questionText,
          type: item.type === 'MSQ' || item.type === 'NAT' || item.type === 'TF' ? item.type : 'MCQ',
          options: Array.isArray(item.options)
            ? item.options.map((optText, oi) => ({
                label: String.fromCharCode(65 + oi),
                text: optText,
              }))
            : [],
          correctAnswer: String(item.correctAnswer || 'A').toUpperCase(),
          subject,
          topic: item.topic || 'Generated from Notes',
          chapter: 'AI Study Notes',
          examName: examCategory,
          marks: 4,
          negativeMarks: item.type === 'NAT' || item.type === 'MSQ' ? 0 : 1,
          difficulty: item.difficulty === 'Easy' || item.difficulty === 'Hard' ? item.difficulty : 'Medium',
          writtenSolution: item.explanation ? `[AI-Generated] ${item.explanation}` : undefined,
          extractionConfidence: 85,
          verificationStatus: 'ai_suggested',
          sourceOrigin: 'ai_generated',
          createdAt: now,
          updatedAt: now,
        })
      );

      const newBook: Book = {
        id: bookId,
        title,
        folder: examCategory,
        examCategory,
        subject,
        fileType: 'notes',
        fileHash: `notes_${now}`,
        totalPages: 1,
        fileSizeBytes: rawPasteText.length,
        archived: false,
        bookmarkedPages: [],
        personalNotes: '',
        lastReadPage: 1,
        createdAt: now,
        updatedAt: now,
      };

      await onBookImported(newBook, generatedQuestions);
      resetImportModal();
      onOpenStudio(bookId);
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'AI generation failed.');
      setIsProcessing(false);
    }
  };

  const handleApplySeparateAnswerKey = async () => {
    if (!keyMapperBookId || !keyMapperText.trim()) return;
    const keyMap = extractAnswerKeyMap(keyMapperText);
    const bookQs = questions.filter((q) => q.bookId === keyMapperBookId);
    let updatedCount = 0;
    const updatedList: Question[] = [];

    for (const q of bookQs) {
      const numOnly = q.originalNumber.replace(/^Q/i, '').trim();
      const matched = keyMap[numOnly];
      if (matched) {
        updatedCount++;
        updatedList.push({
          ...q,
          correctAnswer: matched,
          verificationStatus: 'verified_book',
          extractionConfidence: Math.min(98, q.extractionConfidence + 15),
          updatedAt: Date.now(),
        });
      }
    }

    if (updatedList.length > 0) {
      await onUpdateQuestions(updatedList);
      setKeyMapperNotice(`Mapped ${updatedCount} answers to questions in this book.`);
    } else {
      setKeyMapperNotice('No matching question numbers found. Try formatting like "1. B  2. C  3. A".');
    }
  };

  const handleExportBookJson = (book: Book) => {
    const bookQs = questions.filter((q) => q.bookId === book.id);
    const blob = new Blob([JSON.stringify({ book, questions: bookQs }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${book.title.replace(/[^a-z0-9]/gi, '_')}_bank.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeNoteBook = books.find((b) => b.id === activeNoteBookId) || null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--lakshya-border)]">
        <div>
          <h1 className="font-display text-2xl font-bold">Personal Digital Library</h1>
          <p className="text-sm text-[var(--lakshya-text-muted)]">
            Private local collection · {books.length} books · {questions.length} extracted questions
          </p>
        </div>
        <button
          onClick={onOpenImport}
          className="px-4 py-2.5 rounded-xl bg-[var(--lakshya-accent)] hover:bg-[var(--lakshya-accent-hover)] text-white text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <FileUp className="w-4 h-4" />
          Import PDF / Images / Notes
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {folders.map((folder) => (
            <button
              key={folder}
              onClick={() => setFolderFilter(folder)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                folderFilter === folder
                  ? 'bg-[var(--lakshya-accent)] text-white'
                  : 'bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] text-[var(--lakshya-text-muted)] hover:text-[var(--lakshya-text)]'
              }`}
            >
              {folder === 'ALL' ? 'All Folders' : folder}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <div className="relative flex-1 md:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--lakshya-text-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search books or subjects..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] focus:outline-none focus:ring-2 focus:ring-[var(--lakshya-accent)]"
            />
          </div>
          <button
            onClick={() => setShowArchived((v) => !v)}
            className={`px-3 py-2 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 ${
              showArchived
                ? 'bg-[var(--lakshya-accent-soft)] border-[var(--lakshya-accent)] text-[var(--lakshya-accent)]'
                : 'bg-[var(--lakshya-surface)] border-[var(--lakshya-border)] text-[var(--lakshya-text-muted)]'
            }`}
          >
            {showArchived ? 'Viewing Archived' : 'Show Archived'}
          </button>
        </div>
      </div>

      {/* Books Grid */}
      {filteredBooks.length === 0 ? (
        <div className="p-12 text-center rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] space-y-3">
          <FolderOpen className="w-10 h-10 mx-auto text-[var(--lakshya-text-muted)]" />
          <div className="font-display font-semibold text-base">
            {showArchived ? 'No archived books' : 'No matching books in your library'}
          </div>
          <p className="text-xs text-[var(--lakshya-text-muted)] max-w-md mx-auto">
            Import a PDF book, scanned question paper image, or study notes to build your local question bank.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredBooks.map((book) => {
            const bookQs = questions.filter((q) => q.bookId === book.id);
            const verified = bookQs.filter(
              (q) => q.verificationStatus === 'verified_book' || q.verificationStatus === 'user_confirmed'
            ).length;
            const qrCount = bookQs.filter((q) => Boolean(q.qrLink?.url)).length;
            const verificationPct = bookQs.length > 0 ? Math.round((verified / bookQs.length) * 100) : 0;

            return (
              <div
                key={book.id}
                className="p-5 rounded-2xl bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs text-[var(--lakshya-text-muted)] flex items-center gap-1.5">
                        <span>{book.examCategory}</span>
                        <span aria-hidden="true">·</span>
                        <span>{book.subject}</span>
                        <span aria-hidden="true">·</span>
                        <span className="uppercase">{book.fileType}</span>
                      </div>
                      <h3 className="font-display font-bold text-base mt-1 leading-snug">{book.title}</h3>
                    </div>
                    <BookOpen className="w-5 h-5 text-[var(--lakshya-accent)] shrink-0" />
                  </div>

                  {/* Book stats */}
                  <div className="grid grid-cols-4 gap-2 pt-2 border-t border-[var(--lakshya-border)] text-center">
                    <div>
                      <div className="font-mono font-bold text-sm tabular-nums">{book.totalPages}</div>
                      <div className="text-[11px] text-[var(--lakshya-text-muted)]">Pages</div>
                    </div>
                    <div>
                      <div className="font-mono font-bold text-sm tabular-nums">{bookQs.length}</div>
                      <div className="text-[11px] text-[var(--lakshya-text-muted)]">Questions</div>
                    </div>
                    <div>
                      <div className="font-mono font-bold text-sm tabular-nums">{verified}</div>
                      <div className="text-[11px] text-[var(--lakshya-text-muted)]">Verified</div>
                    </div>
                    <div>
                      <div className="font-mono font-bold text-sm tabular-nums">{qrCount}</div>
                      <div className="text-[11px] text-[var(--lakshya-text-muted)]">QR Links</div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-[var(--lakshya-text-muted)] tabular-nums">
                      <span>Answer Verification Progress</span>
                      <span>{verificationPct}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--lakshya-surface-muted)] overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full"
                        style={{ width: `${verificationPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--lakshya-border)]">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => onStartBookMock(book.id)}
                      disabled={bookQs.length === 0}
                      className="px-3 py-1.5 rounded-lg bg-[var(--lakshya-accent)] hover:bg-[var(--lakshya-accent-hover)] disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Start Mock
                    </button>
                    <button
                      onClick={() => onOpenStudio(book.id)}
                      className="px-3 py-1.5 rounded-lg bg-[var(--lakshya-surface-muted)] hover:bg-[var(--lakshya-border)] text-xs font-semibold whitespace-nowrap"
                    >
                      Verify / Edit
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => {
                        setKeyMapperBookId(book.id);
                        setKeyMapperText('');
                        setKeyMapperNotice(null);
                      }}
                      title="Map separate answer key"
                      className="p-1.5 rounded-lg hover:bg-[var(--lakshya-surface-muted)] text-[var(--lakshya-text-muted)]"
                    >
                      <KeyRound className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setActiveNoteBookId(book.id)}
                      title="Book notes & page bookmarks"
                      className="p-1.5 rounded-lg hover:bg-[var(--lakshya-surface-muted)] text-[var(--lakshya-text-muted)]"
                    >
                      <FileText className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleExportBookJson(book)}
                      title="Export question bank JSON"
                      className="p-1.5 rounded-lg hover:bg-[var(--lakshya-surface-muted)] text-[var(--lakshya-text-muted)]"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onUpdateBook({ ...book, archived: !book.archived, updatedAt: Date.now() })}
                      title={book.archived ? 'Unarchive book' : 'Archive book'}
                      className="p-1.5 rounded-lg hover:bg-[var(--lakshya-surface-muted)] text-[var(--lakshya-text-muted)]"
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setConfirmDeleteId(book.id)}
                      title="Delete book"
                      className="p-1.5 rounded-lg hover:bg-rose-500/10 text-rose-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Book Delete Confirmation */}
      {confirmDeleteId && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] rounded-2xl p-6 max-w-sm w-full space-y-4">
            <h3 className="font-display font-bold text-base">Delete Book & Questions?</h3>
            <p className="text-xs text-[var(--lakshya-text-muted)]">
              This permanently removes the selected book and all its extracted questions from local IndexedDB storage.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmDeleteId(null)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[var(--lakshya-border)]"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  await onDeleteBook(confirmDeleteId);
                  setConfirmDeleteId(null);
                }}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Book Notes & Bookmarks Drawer */}
      {activeNoteBook && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] rounded-2xl p-6 max-w-lg w-full space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base truncate">{activeNoteBook.title}</h3>
              <button onClick={() => setActiveNoteBookId(null)} className="p-1 rounded-lg hover:bg-[var(--lakshya-surface-muted)]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-1.5">Personal Study Notes</label>
              <textarea
                rows={5}
                value={activeNoteBook.personalNotes}
                onChange={(e) =>
                  onUpdateBook({ ...activeNoteBook, personalNotes: e.target.value, updatedAt: Date.now() })
                }
                placeholder="Write chapter shortcuts, high-yield formulas, or revision reminders..."
                className="w-full p-3 text-sm rounded-xl bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] focus:outline-none focus:ring-2 focus:ring-[var(--lakshya-accent)]"
              />
            </div>
            <div className="text-xs text-[var(--lakshya-text-muted)]">
              Bookmarked Pages: {activeNoteBook.bookmarkedPages.length > 0 ? activeNoteBook.bookmarkedPages.join(', ') : 'None'}
            </div>
          </div>
        </div>
      )}

      {/* Separate Answer Key Mapper Modal */}
      {keyMapperBookId && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] rounded-2xl p-6 max-w-lg w-full space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Import Separate Answer Key</h3>
              <button onClick={() => setKeyMapperBookId(null)} className="p-1 rounded-lg hover:bg-[var(--lakshya-surface-muted)]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--lakshya-text-muted)]">
              Paste the answer key section from the end of a chapter or separate key sheet (e.g., <code className="font-mono">1. (b)  2. (c)  3. A  4. 12.5</code>).
            </p>
            <textarea
              rows={5}
              value={keyMapperText}
              onChange={(e) => setKeyMapperText(e.target.value)}
              placeholder="1. (B)  2. (A)  3. (D)  4. 4.5"
              className="w-full p-3 text-xs font-mono rounded-xl bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] focus:outline-none focus:ring-2 focus:ring-[var(--lakshya-accent)]"
            />
            {keyMapperNotice && (
              <div className="text-xs font-medium text-emerald-600 dark:text-emerald-400">{keyMapperNotice}</div>
            )}
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setKeyMapperBookId(null)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[var(--lakshya-border)]"
              >
                Close
              </button>
              <button
                onClick={handleApplySeparateAnswerKey}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--lakshya-accent)] text-white"
              >
                Map Answers Locally
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Universal Import Engine Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] rounded-2xl max-w-2xl w-full overflow-hidden my-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--lakshya-border)]">
              <div>
                <h2 className="font-display font-bold text-lg">Universal Import & Conversion Engine</h2>
                <p className="text-xs text-[var(--lakshya-text-muted)]">
                  Zero-AI local PDF & QR parsing by default · Optional AI Notes-to-Mock generation
                </p>
              </div>
              <button
                onClick={resetImportModal}
                aria-label="Close import modal"
                className="p-1.5 rounded-lg hover:bg-[var(--lakshya-surface-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
              {/* Mode selector */}
              <div className="flex flex-wrap items-center gap-1 p-1 bg-[var(--lakshya-surface-muted)] rounded-xl w-fit">
                <button
                  onClick={() => setImportMode('file')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    importMode === 'file' ? 'bg-[var(--lakshya-surface)] shadow-sm' : 'text-[var(--lakshya-text-muted)]'
                  }`}
                >
                  PDF / Image / TXT File (Offline)
                </button>
                <button
                  onClick={() => setImportMode('text')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    importMode === 'text' ? 'bg-[var(--lakshya-surface)] shadow-sm' : 'text-[var(--lakshya-text-muted)]'
                  }`}
                >
                  Extract Mode (Paste Questions)
                </button>
                <button
                  onClick={() => setImportMode('ai_notes')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    importMode === 'ai_notes' ? 'bg-[var(--lakshya-surface)] shadow-sm' : 'text-[var(--lakshya-text-muted)]'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-[var(--lakshya-accent)]" />
                  Generate Mode (Notes-to-Mock AI)
                </button>
              </div>

              {/* Common book metadata */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-1">Book / Paper Title</label>
                  <input
                    type="text"
                    value={bookTitle}
                    onChange={(e) => setBookTitle(e.target.value)}
                    placeholder="e.g., Made Easy GATE CS PYQ 2024"
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-1">Exam Category</label>
                  <select
                    value={examCategory}
                    onChange={(e) => setExamCategory(e.target.value as ExamCategory)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
                  >
                    {EXAM_OPTIONS.map((ex) => (
                      <option key={ex} value={ex}>
                        {ex}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-1">Primary Subject</label>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g., Physics / Polity"
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
                  />
                </div>
                {importMode !== 'ai_notes' && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[var(--lakshya-text-muted)] mb-1">Publisher Parsing Profile</label>
                    <select
                      value={parsingProfile}
                      onChange={(e) => setParsingProfile(e.target.value as AppSettings['parsingProfile'])}
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
                    >
                      <option value="Standard PYQ">Standard PYQ (Q1. / (A)-(D) / Ans:)</option>
                      <option value="GATE Technical">GATE Technical (2 Marks, NAT/MSQ aware)</option>
                      <option value="UPSC Statement">UPSC Statement (Consider statements 1 & 2)</option>
                      <option value="Coaching Sheet">Coaching Sheet (End-of-sheet Answer Key)</option>
                    </select>
                  </div>
                )}
              </div>

              {importMode === 'file' && (
                <div className="space-y-4">
                  <label className="block border-2 border-dashed border-[var(--lakshya-border)] hover:border-[var(--lakshya-accent)] rounded-2xl p-6 text-center cursor-pointer transition-colors">
                    <input
                      type="file"
                      accept=".pdf,.txt,.md,.jpg,.jpeg,.png,.webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleFilePick(f);
                      }}
                    />
                    <div className="flex flex-col items-center gap-2">
                      {selectedFile ? (
                        <>
                          <CheckCircle2 className="w-7 h-7 text-emerald-500" />
                          <div className="text-sm font-semibold">{selectedFile.name}</div>
                          <div className="text-xs text-[var(--lakshya-text-muted)] tabular-nums">
                            {(selectedFile.size / 1024).toFixed(1)} KB · Click to switch file
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center gap-2 text-[var(--lakshya-accent)]">
                            <FileUp className="w-6 h-6" />
                            <ImageIcon className="w-6 h-6" />
                            <QrCode className="w-6 h-6" />
                          </div>
                          <div className="text-sm font-semibold">Select PDF Book, Question Image, or Text File</div>
                          <div className="text-xs text-[var(--lakshya-text-muted)]">
                            Processes page-by-page locally without uploading your private books to any server.
                          </div>
                        </>
                      )}
                    </div>
                  </label>

                  {selectedFile?.name.toLowerCase().endsWith('.pdf') && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs text-[var(--lakshya-text-muted)] mb-1">Start Page</label>
                        <input
                          type="number"
                          min={1}
                          value={pageStart}
                          onChange={(e) => setPageStart(Math.max(1, Number(e.target.value)))}
                          className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[var(--lakshya-text-muted)] mb-1">End Page</label>
                        <input
                          type="number"
                          min={pageStart}
                          value={pageEnd}
                          onChange={(e) => setPageEnd(Math.max(pageStart, Number(e.target.value)))}
                          className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] tabular-nums"
                        />
                      </div>
                      {needsPassword && (
                        <div className="col-span-2 sm:col-span-1">
                          <label className="block text-xs text-amber-500 font-medium mb-1 flex items-center gap-1">
                            <Lock className="w-3 h-3" /> PDF Password
                          </label>
                          <input
                            type="password"
                            value={pdfPassword}
                            onChange={(e) => setPdfPassword(e.target.value)}
                            placeholder="Enter password"
                            className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-amber-500"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {importMode !== 'file' && (
                <div className="space-y-3">
                  <textarea
                    rows={7}
                    value={rawPasteText}
                    onChange={(e) => setRawPasteText(e.target.value)}
                    placeholder={
                      importMode === 'text'
                        ? 'Paste formatted questions:\n\n1. What is the time complexity of binary search?\n(A) O(n)  (B) O(log n)  (C) O(n log n)  (D) O(1)\nAns: B\nSol: Binary search halves the search space at each step.'
                        : 'Paste your lecture notes, textbook summary, or chapter theory here. Gemini will generate fresh MCQ/MSQ/NAT questions strictly grounded in your notes...'
                    }
                    className="w-full p-3.5 text-sm rounded-xl bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] focus:outline-none focus:ring-2 focus:ring-[var(--lakshya-accent)]"
                  />

                  {importMode === 'ai_notes' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs text-[var(--lakshya-text-muted)] mb-1">Questions Count</label>
                        <input
                          type="number"
                          min={1}
                          max={15}
                          value={aiNotesCount}
                          onChange={(e) => setAiNotesCount(Number(e.target.value))}
                          className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)] tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[var(--lakshya-text-muted)] mb-1">Difficulty</label>
                        <select
                          value={aiNotesDifficulty}
                          onChange={(e) => setAiNotesDifficulty(e.target.value as 'Easy' | 'Medium' | 'Hard' | 'Mixed')}
                          className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]"
                        >
                          <option value="Easy">Easy</option>
                          <option value="Medium">Medium</option>
                          <option value="Hard">Hard</option>
                          <option value="Mixed">Mixed</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-[var(--lakshya-text-muted)] mb-1">Types</label>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {['MCQ', 'MSQ', 'NAT', 'TF'].map((qt) => {
                            const active = aiNotesTypes.includes(qt);
                            return (
                              <button
                                key={qt}
                                type="button"
                                onClick={() =>
                                  setAiNotesTypes((prev) =>
                                    prev.includes(qt) ? (prev.length > 1 ? prev.filter((x) => x !== qt) : prev) : [...prev, qt]
                                  )
                                }
                                className={`px-2 py-1 text-xs rounded border ${
                                  active
                                    ? 'bg-[var(--lakshya-accent)] text-white border-[var(--lakshya-accent)]'
                                    : 'border-[var(--lakshya-border)]'
                                }`}
                              >
                                {qt}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {duplicateWarning && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300">
                  {duplicateWarning}
                </div>
              )}

              {importError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300">
                  {importError}
                </div>
              )}

              {progress && isProcessing && (
                <div className="p-4 rounded-xl bg-[var(--lakshya-surface-muted)] space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span>{progress.message}</span>
                    <span className="font-mono tabular-nums">
                      Page {progress.currentPage}/{progress.totalPages}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--lakshya-bg)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--lakshya-accent)] transition-all"
                      style={{
                        width: `${progress.totalPages > 0 ? Math.round((progress.currentPage / progress.totalPages) * 100) : 10}%`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[var(--lakshya-text-muted)]">
                    <span className="tabular-nums">
                      {progress.extractedCount} Qs · {progress.qrDetectedCount} QR Codes
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          controlRef.current.paused = !controlRef.current.paused;
                        }}
                        className="px-2.5 py-1 rounded border border-[var(--lakshya-border)] flex items-center gap-1"
                      >
                        {controlRef.current.paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                        {controlRef.current.paused ? 'Resume' : 'Pause'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          controlRef.current.cancelled = true;
                        }}
                        className="px-2.5 py-1 rounded border border-rose-500/40 text-rose-500"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-[var(--lakshya-border)] flex items-center justify-end gap-3">
              <button
                onClick={resetImportModal}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-[var(--lakshya-border)]"
              >
                Cancel
              </button>
              {importMode === 'file' ? (
                <button
                  onClick={handleRunFileImport}
                  disabled={!selectedFile || isProcessing}
                  className="px-5 py-2 text-xs font-semibold rounded-lg bg-[var(--lakshya-accent)] hover:bg-[var(--lakshya-accent-hover)] disabled:opacity-40 text-white"
                >
                  {isProcessing ? 'Processing Pages...' : 'Convert Locally to Question Bank'}
                </button>
              ) : (
                <button
                  onClick={handleRunTextImport}
                  disabled={isProcessing}
                  className="px-5 py-2 text-xs font-semibold rounded-lg bg-[var(--lakshya-accent)] hover:bg-[var(--lakshya-accent-hover)] disabled:opacity-40 text-white"
                >
                  {isProcessing
                    ? 'Generating...'
                    : importMode === 'ai_notes'
                      ? 'Generate Mock Questions (AI)'
                      : 'Extract Questions Locally'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
