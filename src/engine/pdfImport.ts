import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import jsQR from 'jsqr';
import { Book, ExamCategory, QRLinkInfo, Question } from '../types/lakshya';
import {
  SolutionEntry,
  extractAnswerKeyMap,
  extractSolutionsMap,
  parseRawTextToQuestions,
  questionNeedsDiagram,
} from './parser';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ImportProgress {
  phase: 'reading' | 'parsing' | 'scanning_qr' | 'complete' | 'paused' | 'cancelled' | 'error';
  currentPage: number;
  totalPages: number;
  extractedCount: number;
  qrDetectedCount: number;
  message: string;
}

export interface PdfImportControl {
  paused: boolean;
  cancelled: boolean;
}

export async function computeFileSignature(file: File): Promise<string> {
  const slice = await file.slice(0, Math.min(file.size, 65536)).arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', slice);
  const arr = Array.from(new Uint8Array(hashBuffer));
  return `${file.size}_${arr.map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16)}`;
}

export function classifyQrUrl(raw: string, pageNumber?: number): QRLinkInfo {
  const trimmed = raw.trim();
  let parsed: URL | null = null;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      url: trimmed,
      pageNumber,
      sourceType: 'unverified',
      isSafe: false,
      label: 'Non-URL QR payload',
    };
  }

  const isHttp = parsed.protocol === 'https:' || parsed.protocol === 'http:';
  const host = parsed.hostname.toLowerCase();
  const isYoutube = host.includes('youtube.com') || host.includes('youtu.be');
  const isSafe = parsed.protocol === 'https:' && !host.includes('localhost') && !host.startsWith('127.');

  return {
    url: trimmed,
    pageNumber,
    sourceType: isYoutube ? 'youtube' : isHttp ? 'web' : 'unverified',
    isSafe,
    label: isYoutube ? 'YouTube Video Solution' : `External Solution (${host})`,
  };
}

export async function scanCanvasForQr(canvas: HTMLCanvasElement): Promise<string | null> {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const code = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: 'dontInvert',
  });
  return code?.data || null;
}

/**
 * Crops a vertical region [yTopRatio .. yBottomRatio] of a rendered page canvas
 * so each question gets ONLY its own diagram/figure crop cleanly!
 */
function cropCanvasRegion(
  sourceCanvas: HTMLCanvasElement,
  yTopRatio: number,
  yBottomRatio: number
): string {
  const sy = Math.max(0, Math.floor(yTopRatio * sourceCanvas.height));
  const ey = Math.min(sourceCanvas.height, Math.ceil(yBottomRatio * sourceCanvas.height));
  const sh = Math.max(40, ey - sy);
  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = sourceCanvas.width;
  cropCanvas.height = sh;
  const ctx = cropCanvas.getContext('2d');
  if (!ctx) return sourceCanvas.toDataURL('image/jpeg', 0.8);
  ctx.drawImage(sourceCanvas, 0, sy, sourceCanvas.width, sh, 0, 0, sourceCanvas.width, sh);
  return cropCanvas.toDataURL('image/jpeg', 0.84);
}

/**
 * Inspects PDF operator list to detect if a page contains embedded raster images or vector diagrams/graphs.
 */
async function detectPageHasGraphics(page: pdfjsLib.PDFPageProxy): Promise<boolean> {
  try {
    const opList = await page.getOperatorList();
    let drawOps = 0;
    for (const fn of opList.fnArray) {
      if (
        fn === pdfjsLib.OPS.paintImageXObject ||
        fn === pdfjsLib.OPS.paintInlineImageXObject ||
        fn === pdfjsLib.OPS.paintImageMaskXObject
      ) {
        return true;
      }
      if (fn === pdfjsLib.OPS.stroke || fn === pdfjsLib.OPS.fill || fn === pdfjsLib.OPS.eoFill) {
        drawOps++;
      }
    }
    return drawOps >= 12;
  } catch {
    return false;
  }
}

export async function scanImageFile(
  file: File,
  bookId: string,
  bookTitle: string,
  subject: string,
  examCategory: ExamCategory
): Promise<{ book: Book; questions: Question[]; qrFound: QRLinkInfo | null; previewDataUrl: string }> {
  const fileHash = await computeFileSignature(file);
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  const maxDim = 1400;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  const ctx = canvas.getContext('2d');
  ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);

  const qrRaw = await scanCanvasForQr(canvas);
  const qrInfo = qrRaw ? classifyQrUrl(qrRaw, 1) : null;
  const compressedPreview = canvas.toDataURL('image/jpeg', 0.82);

  const now = Date.now();
  const book: Book = {
    id: bookId,
    title: bookTitle,
    folder: examCategory,
    examCategory,
    subject,
    fileType: 'image',
    fileHash,
    totalPages: 1,
    fileSizeBytes: file.size,
    archived: false,
    bookmarkedPages: [],
    personalNotes: '',
    lastReadPage: 1,
    pageSnapshots: { 1: compressedPreview },
    createdAt: now,
    updatedAt: now,
  };

  const question: Question = {
    id: `${bookId}_img_1_${now}`,
    bookId,
    bookTitle,
    originalNumber: 'Q1',
    questionText: `Scanned question sheet from ${file.name}. Review the preserved diagram/image below or click AI Vision Extract in Studio to convert it into typed text.`,
    type: 'Diagram',
    options: [
      { label: 'A', text: 'Option A' },
      { label: 'B', text: 'Option B' },
      { label: 'C', text: 'Option C' },
      { label: 'D', text: 'Option D' },
    ],
    correctAnswer: '',
    subject,
    topic: 'Image Import',
    chapter: 'Page 1',
    examName: examCategory,
    marks: 4,
    negativeMarks: 1,
    difficulty: 'Medium',
    pageNumber: 1,
    pageImageDataUrl: compressedPreview,
    qrLink: qrInfo || undefined,
    extractionConfidence: 55,
    verificationStatus: 'unverified',
    sourceOrigin: 'extracted',
    createdAt: now,
    updatedAt: now,
  };

  return { book, questions: [question], qrFound: qrInfo, previewDataUrl: compressedPreview };
}

export async function processPdfFilePageByPage(params: {
  file: File;
  bookId: string;
  bookTitle: string;
  subject: string;
  examCategory: ExamCategory;
  parsingProfile: 'Standard PYQ' | 'GATE Technical' | 'UPSC Statement' | 'Coaching Sheet';
  autoQrScan: boolean;
  pageRange?: { start: number; end: number };
  password?: string;
  control: PdfImportControl;
  onProgress: (progress: ImportProgress) => void;
}): Promise<{
  book: Book;
  questions: Question[];
  warnings: string[];
  rawTextByPage: Record<number, string>;
}> {
  const { file, bookId, bookTitle, subject, examCategory, parsingProfile, autoQrScan, pageRange, password, control, onProgress } = params;
  const fileHash = await computeFileSignature(file);
  const arrayBuffer = await file.arrayBuffer();

  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    password: password || undefined,
  });

  const pdfDoc = await loadingTask.promise;
  const totalPages = pdfDoc.numPages;
  const startPage = Math.max(1, pageRange?.start ?? 1);
  const endPage = Math.min(totalPages, pageRange?.end ?? totalPages);

  const pageSnapshots: Record<number, string> = {};
  const rawTextByPage: Record<number, string> = {};
  const allQuestions: Question[] = [];
  const globalKeyMap: Record<string, string> = {};
  const globalSolutionMap: Record<string, SolutionEntry> = {};
  const warnings: string[] = [];
  let qrDetectedCount = 0;

  for (let pageNum = startPage; pageNum <= endPage; pageNum++) {
    if (control.cancelled) {
      onProgress({
        phase: 'cancelled',
        currentPage: pageNum - 1,
        totalPages: endPage,
        extractedCount: allQuestions.length,
        qrDetectedCount,
        message: 'Import cancelled by user.',
      });
      throw new Error('IMPORT_CANCELLED');
    }

    while (control.paused) {
      onProgress({
        phase: 'paused',
        currentPage: pageNum - 1,
        totalPages: endPage,
        extractedCount: allQuestions.length,
        qrDetectedCount,
        message: `Paused at page ${pageNum - 1} of ${endPage}.`,
      });
      await new Promise((r) => setTimeout(r, 250));
      if (control.cancelled) throw new Error('IMPORT_CANCELLED');
    }

    onProgress({
      phase: 'parsing',
      currentPage: pageNum,
      totalPages: endPage,
      extractedCount: allQuestions.length,
      qrDetectedCount,
      message: `Extracting text, diagrams & QR links from page ${pageNum} of ${endPage}...`,
    });

    const page = await pdfDoc.getPage(pageNum);
    const textContent = await page.getTextContent();
    const viewport = page.getViewport({ scale: 1.45 });

    // Build line-by-line text AND track top-to-bottom Y ratios (0..1) of question numbers for exact diagram cropping
    const items = textContent.items as Array<{ str: string; transform: number[] }>;
    let lastY: number | null = null;
    let pageText = '';
    const lineEntries: Array<{ text: string; yRatio: number }> = [];
    let currentLine = '';
    let currentLineYRatio = 0;

    for (const item of items) {
      const y = item.transform?.[5];
      const yRatio = typeof y === 'number' ? Math.max(0, Math.min(1, 1 - y / (viewport.height / 1.45))) : 0;
      if (lastY !== null && typeof y === 'number' && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) {
          lineEntries.push({ text: currentLine.trim(), yRatio: currentLineYRatio });
        }
        pageText += '\n';
        currentLine = '';
        currentLineYRatio = yRatio;
      } else if (pageText.length > 0 && !pageText.endsWith(' ') && !pageText.endsWith('\n')) {
        pageText += ' ';
        currentLine += ' ';
      } else if (currentLine === '') {
        currentLineYRatio = yRatio;
      }
      pageText += item.str;
      currentLine += item.str;
      if (typeof y === 'number') lastY = y;
    }
    if (currentLine.trim()) {
      lineEntries.push({ text: currentLine.trim(), yRatio: currentLineYRatio });
    }

    rawTextByPage[pageNum] = pageText;

    // Collect answer keys & separate solutions across pages
    Object.assign(globalKeyMap, extractAnswerKeyMap(pageText));
    Object.assign(globalSolutionMap, extractSolutionsMap(pageText));

    const hasGraphics = await detectPageHasGraphics(page);
    const parsed = parseRawTextToQuestions(pageText, {
      bookId,
      bookTitle,
      defaultSubject: subject,
      defaultExam: examCategory,
      parsingProfile,
      pageNumber: pageNum,
    });

    const anyQuestionNeedsDiagram = parsed.questions.some((q) => q.type === 'Diagram' || questionNeedsDiagram(q.questionText));
    const shouldRenderPage = autoQrScan || hasGraphics || anyQuestionNeedsDiagram || pageNum <= 25;

    let pageQr: QRLinkInfo | null = null;
    let pageCanvas: HTMLCanvasElement | null = null;
    let fullSnapshotUrl: string | undefined;

    if (shouldRenderPage) {
      pageCanvas = document.createElement('canvas');
      pageCanvas.width = viewport.width;
      pageCanvas.height = viewport.height;
      const ctx = pageCanvas.getContext('2d');
      if (ctx) {
        await page.render({ canvasContext: ctx, viewport, canvas: pageCanvas }).promise;
        if (autoQrScan) {
          const qrData = await scanCanvasForQr(pageCanvas);
          if (qrData) {
            pageQr = classifyQrUrl(qrData, pageNum);
            qrDetectedCount++;
          }
        }
        if (pageNum <= 25) {
          fullSnapshotUrl = pageCanvas.toDataURL('image/jpeg', 0.75);
          pageSnapshots[pageNum] = fullSnapshotUrl;
        }
      }
    }

    if (parsed.questions.length === 0 && pageText.trim().length < 30 && fullSnapshotUrl) {
      // Scanned page fallback: preserve whole page image so user can inspect or AI-extract
      const now = Date.now();
      allQuestions.push({
        id: `${bookId}_scan_p${pageNum}_${now}`,
        bookId,
        bookTitle,
        originalNumber: `P${pageNum}`,
        questionText: `Scanned page ${pageNum}. Original page image preserved below — open Verification Studio to crop or run AI Vision transcription.`,
        type: 'Diagram',
        options: [
          { label: 'A', text: 'Option A' },
          { label: 'B', text: 'Option B' },
          { label: 'C', text: 'Option C' },
          { label: 'D', text: 'Option D' },
        ],
        correctAnswer: '',
        subject,
        topic: 'Scanned Page',
        chapter: `Page ${pageNum}`,
        examName: examCategory,
        marks: 4,
        negativeMarks: 1,
        difficulty: 'Medium',
        pageNumber: pageNum,
        pageImageDataUrl: fullSnapshotUrl,
        qrLink: pageQr || undefined,
        extractionConfidence: 45,
        verificationStatus: 'unverified',
        sourceOrigin: 'extracted',
        createdAt: now,
        updatedAt: now,
      });
    } else {
      // Match each extracted question to its vertical Y band on the page so diagrams crop cleanly per question!
      const qBounds: Array<{ num: string; yTop: number }> = [];
      for (const q of parsed.questions) {
        const qNumOnly = q.originalNumber.replace(/^Q/i, '');
        const starterPattern = new RegExp(`^(?:Question\\s+|Q\\.?\\s*)?${qNumOnly}\\s*(?:\\.|\\)|:)`, 'i');
        const hit = lineEntries.find((le) => starterPattern.test(le.text));
        qBounds.push({
          num: q.originalNumber,
          yTop: hit ? Math.max(0, hit.yRatio - 0.03) : 0,
        });
      }

      for (let qi = 0; qi < parsed.questions.length; qi++) {
        const q = parsed.questions[qi];
        if (pageQr && !q.qrLink) {
          q.qrLink = pageQr;
        }

        const needsCrop =
          hasGraphics ||
          q.type === 'Diagram' ||
          questionNeedsDiagram(q.questionText) ||
          q.extractionConfidence < 75;

        if (needsCrop && pageCanvas) {
          const yTop = qBounds[qi]?.yTop ?? qi / Math.max(1, parsed.questions.length);
          const nextTop = qBounds[qi + 1]?.yTop;
          const yBottom =
            typeof nextTop === 'number' && nextTop > yTop + 0.06
              ? Math.min(1, nextTop + 0.01)
              : Math.min(1, yTop + 0.38);

          q.pageImageDataUrl = cropCanvasRegion(pageCanvas, yTop, yBottom);
        }

        allQuestions.push(q);
      }
    }

    page.cleanup();
  }

  // Reconcile end-of-book Answer Keys and Hints & Solutions across ALL pages
  for (const q of allQuestions) {
    const numOnly = q.originalNumber.replace(/^Q/i, '').trim();
    const mappedSol = globalSolutionMap[numOnly];
    const mappedKey = globalKeyMap[numOnly] || mappedSol?.answer;

    if (!q.correctAnswer && mappedKey) {
      q.correctAnswer = mappedKey;
      q.verificationStatus = 'verified_book';
      q.extractionConfidence = Math.min(98, q.extractionConfidence + 15);
    }
    if (!q.writtenSolution && mappedSol?.solution) {
      q.writtenSolution = mappedSol.solution;
      q.extractionConfidence = Math.min(98, q.extractionConfidence + 5);
    }
  }

  if (allQuestions.length === 0) {
    warnings.push(
      'No structured questions were automatically matched. Try importing a plain-text file or using Verification Studio.'
    );
  }

  const now = Date.now();
  const book: Book = {
    id: bookId,
    title: bookTitle,
    folder: examCategory,
    examCategory,
    subject,
    fileType: 'pdf',
    fileHash,
    totalPages,
    fileSizeBytes: file.size,
    archived: false,
    bookmarkedPages: [],
    personalNotes: '',
    lastReadPage: startPage,
    pageSnapshots,
    createdAt: now,
    updatedAt: now,
  };

  onProgress({
    phase: 'complete',
    currentPage: endPage,
    totalPages: endPage,
    extractedCount: allQuestions.length,
    qrDetectedCount,
    message: `Extracted ${allQuestions.length} typed questions and ${qrDetectedCount} QR solution links.`,
  });

  return { book, questions: allQuestions, warnings, rawTextByPage };
}
