import { AnswerVerificationStatus, DifficultyLevel, Question, QuestionOption, QuestionType } from '../types/lakshya';

export interface ParseOptions {
  bookId: string;
  bookTitle: string;
  defaultSubject: string;
  defaultExam: string;
  parsingProfile: 'Standard PYQ' | 'GATE Technical' | 'UPSC Statement' | 'Coaching Sheet';
  pageNumber?: number;
}

export interface SolutionEntry {
  answer?: string;
  solution: string;
}

export interface ParsedDocumentResult {
  questions: Question[];
  answerKeyMap: Record<string, string>;
  solutionMap: Record<string, SolutionEntry>;
  detectedYears: string[];
  warnings: string[];
}

export function normalizeText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function questionNeedsDiagram(stem: string): boolean {
  return /\b(fig(?:\.|ure)?|diagram|circuit|graph|plot|chart|shown\s+(?:below|above|in\s+the)|adjacent\s+figure|given\s+figure|following\s+figure|network|flowchart|block\s+diagram|waveform|schematic|triangle|circle\s+with)\b/i.test(
    stem
  );
}

/**
 * Extracts standalone answer key blocks like:
 * "Answer Key: 1. (b)  2. (c)  3. A  4. 12.5"
 * or "1-B, 2-D, 3-A"
 */
export function extractAnswerKeyMap(text: string): Record<string, string> {
  const map: Record<string, string> = {};
  const lines = text.split('\n');
  let inKeySection = false;

  for (const line of lines) {
    if (/^\s*(answer\s*key|answers|key\s*sheet|उत्तर\s*माला)\b/i.test(line)) {
      inKeySection = true;
    }

    const pairRegex = /(?:^|\s)(?:Q\.?\s*)?(\d{1,4})\s*(?:\.|\)|:|-|–)\s*(?:\(([A-Da-d])\)|([A-Da-d])(?=\s|$|,|;)|(-?\d+(?:\.\d+)?)(?=\s|$|,|;))/g;
    let match: RegExpExecArray | null;
    const matchesInLine: Array<[string, string]> = [];

    while ((match = pairRegex.exec(line)) !== null) {
      const qNum = match[1];
      const ans = (match[2] || match[3] || match[4] || '').toUpperCase();
      if (qNum && ans) {
        matchesInLine.push([qNum, ans]);
      }
    }

    if (inKeySection || matchesInLine.length >= 2) {
      for (const [qNum, ans] of matchesInLine) {
        map[qNum] = ans;
      }
    }
  }
  return map;
}

/**
 * Extracts end-of-chapter / end-of-PDF "Hints & Solutions" / "Detailed Solutions" sections
 * and maps each numbered explanation to its question number.
 */
export function extractSolutionsMap(rawText: string): Record<string, SolutionEntry> {
  const normalized = normalizeText(rawText);
  const solMap: Record<string, SolutionEntry> = {};

  const solHeaderRegex = /(?:^|\n)\s*(?:hints?\s*(?:&|and)?\s*solutions?|detailed\s+solutions?|solutions?\s*(?:&|and)?\s*explanations?|explanations?|उत्तर\s*(?:एवं|तथा)?\s*व्याख्या)\s*[:\-–]?\s*(?:\n|$)/i;
  const headerMatch = solHeaderRegex.exec(normalized);
  if (!headerMatch) return solMap;

  const solCorpus = normalized.slice(headerMatch.index + headerMatch[0].length).trim();
  const starterRegex = /(?:^|\n)\s*(?:Sol(?:ution)?\.?\s*|Q\.?\s*|Question\s+)?(\d{1,4})\s*(?:\.|\)|:)\s+/g;
  const starts: Array<{ num: string; index: number; contentStart: number }> = [];
  let m: RegExpExecArray | null;

  while ((m = starterRegex.exec(solCorpus)) !== null) {
    const num = m[1];
    const prevNum = starts.length > 0 ? Number(starts[starts.length - 1].num) : 0;
    const currNum = Number(num);
    if (starts.length === 0 || currNum >= prevNum) {
      starts.push({ num, index: m.index, contentStart: m.index + m[0].length });
    }
  }

  for (let i = 0; i < starts.length; i++) {
    const s = starts[i];
    const end = i + 1 < starts.length ? starts[i + 1].index : solCorpus.length;
    const body = solCorpus.slice(s.contentStart, end).trim();
    if (!body) continue;

    // Check if solution starts with "(b)" or "Ans: B"
    let ans: string | undefined;
    let cleanSol = body;
    const leadAns = body.match(/^(?:\(([A-Da-d])\)|Ans(?:wer)?\.?\s*[:\-–]?\s*\(?([A-Da-d]|-?\d+(?:\.\d+)?)\)?)\s*[:.\-–]?\s*([\s\S]*)/i);
    if (leadAns) {
      ans = (leadAns[1] || leadAns[2] || '').toUpperCase();
      if (leadAns[3]?.trim()) {
        cleanSol = leadAns[3].trim();
      }
    }

    solMap[s.num] = {
      answer: ans,
      solution: cleanSol,
    };
  }

  return solMap;
}

function detectQuestionType(text: string, options: QuestionOption[], hasDiagram: boolean): QuestionType {
  if (/assertion\s*(?:\(A\)|:)|reason\s*(?:\(R\)|:)/i.test(text)) return 'AssertionReason';
  if (/match\s+(?:the\s+following|list\s*[-–]?\s*i)/i.test(text)) return 'MatchFollowing';
  if (/consider\s+the\s+following\s+statements?/i.test(text)) return 'Statement';
  if (options.length === 2 && /true/i.test(options[0].text) && /false/i.test(options[1].text)) return 'TF';
  if (options.length === 0) return 'NAT';
  if (/multiple\s+correct|more\s+than\s+one/i.test(text)) return 'MSQ';
  if (hasDiagram) return 'Diagram';
  return 'MCQ';
}

function parseInlineOptions(block: string): { stem: string; options: QuestionOption[]; remainder: string } {
  const solSplit = block.split(/\n\s*(?:Ans(?:wer)?\.?|Sol(?:ution)?\.?|Exp(?:lanation)?\.?|Hint|उत्तर|व्याख्या)\s*[:\-–]/i);
  const questionPart = solSplit[0] || block;
  const remainder = solSplit.slice(1).join('\n').trim();

  const optionRegex = /(?:^|\n|\s)(?:\(([A-Da-d])\)|([A-Da-d])[\.\)])\s+/g;
  const markers: Array<{ label: string; index: number; endOfMarker: number }> = [];
  let m: RegExpExecArray | null;

  while ((m = optionRegex.exec(questionPart)) !== null) {
    const label = (m[1] || m[2]).toUpperCase();
    const expectedNext = String.fromCharCode(65 + markers.length);
    if (label === expectedNext || (markers.length === 0 && label === 'A')) {
      markers.push({
        label,
        index: m.index,
        endOfMarker: m.index + m[0].length,
      });
    }
  }

  if (markers.length < 2) {
    return { stem: questionPart.trim(), options: [], remainder };
  }

  const stem = questionPart.slice(0, markers[0].index).trim();
  const options: QuestionOption[] = markers.map((marker, idx) => {
    const end = idx + 1 < markers.length ? markers[idx + 1].index : questionPart.length;
    return {
      label: marker.label,
      text: questionPart.slice(marker.endOfMarker, end).trim(),
    };
  });

  return { stem, options, remainder };
}

function extractInlineAnswerAndSolution(block: string): {
  correctAnswer: string;
  writtenSolution: string;
  verificationStatus: AnswerVerificationStatus;
} {
  let correctAnswer = '';
  let writtenSolution = '';

  const ansMatch = block.match(
    /(?:Ans(?:wer)?\.?|Key|Correct\s*Option|उत्तर)\s*[:\-–]\s*(?:\(([A-Da-d])\)|([A-Da-d](?:\s*,\s*[A-Da-d])*)|(-?\d+(?:\.\d+)?))/i
  );
  if (ansMatch) {
    correctAnswer = (ansMatch[1] || ansMatch[2] || ansMatch[3] || '').replace(/\s+/g, '').toUpperCase();
  }

  const solMatch = block.match(/(?:Sol(?:ution)?\.?|Exp(?:lanation)?\.?|Hint|व्याख्या)\s*[:\-–]\s*([\s\S]+)/i);
  if (solMatch) {
    writtenSolution = solMatch[1].trim();
  }

  return {
    correctAnswer,
    writtenSolution,
    verificationStatus: correctAnswer ? 'verified_book' : 'missing',
  };
}

export function parseRawTextToQuestions(rawText: string, opts: ParseOptions): ParsedDocumentResult {
  const normalized = normalizeText(rawText);
  const warnings: string[] = [];
  const answerKeyMap = extractAnswerKeyMap(normalized);
  const solutionMap = extractSolutionsMap(normalized);

  // Stop question parsing before standalone Answer Key or Hints & Solutions section
  const tailBoundaryRegex = /\n\s*(?:answer\s*key|answers\s*key|hints?\s*(?:&|and)?\s*solutions?|detailed\s+solutions?|explanations?|उत्तर\s*माला|उत्तर\s*(?:एवं|तथा)?\s*व्याख्या)\s*[:\-–]?\s*(?:\n|$)/i;
  const tailMatch = tailBoundaryRegex.exec(normalized);
  const questionCorpus = tailMatch && tailMatch.index > 20 ? normalized.slice(0, tailMatch.index) : normalized;

  // If the entire page IS a Solutions page (starts with "Solutions" / "Hints & Solutions"), do not parse it as questions
  if (/^\s*(?:hints?\s*(?:&|and)?\s*solutions?|detailed\s+solutions?|solutions?\s*(?:&|and)?\s*explanations?|answer\s*key)\b/i.test(normalized)) {
    return {
      questions: [],
      answerKeyMap,
      solutionMap,
      detectedYears: [],
      warnings,
    };
  }

  const starterRegex = /(?:^|\n)\s*(?:Question\s+|Q\.?\s*)?(\d{1,4})\s*(?:\.|\)|:)\s+(?=[A-Z0-9(\["'₹\u0900-\u097F])/g;
  const starts: Array<{ num: string; index: number; contentStart: number }> = [];
  let match: RegExpExecArray | null;

  while ((match = starterRegex.exec(questionCorpus)) !== null) {
    const num = match[1];
    const prevNum = starts.length > 0 ? Number(starts[starts.length - 1].num) : 0;
    const currNum = Number(num);
    if (starts.length === 0 || currNum === prevNum + 1 || (currNum > 0 && currNum <= 300 && currNum >= prevNum)) {
      starts.push({
        num,
        index: match.index,
        contentStart: match.index + match[0].length,
      });
    }
  }

  const questions: Question[] = [];
  const detectedYears = new Set<string>();
  const now = Date.now();

  for (let i = 0; i < starts.length; i++) {
    const start = starts[i];
    const end = i + 1 < starts.length ? starts[i + 1].index : questionCorpus.length;
    const block = questionCorpus.slice(start.contentStart, end).trim();
    if (block.length < 8) continue;

    const yearMatch = block.match(
      /(?:\[|\()?(GATE|JEE(?:\s+Main|\s+Advanced)?|NEET|UPSC|SSC|CAT|CUET)?\s*(19\d{2}|20[0-2]\d)(?:\]|\))?/i
    );
    const examYear = yearMatch?.[2];
    if (examYear) detectedYears.add(examYear);

    const { stem, options } = parseInlineOptions(block);
    const inlineMeta = extractInlineAnswerAndSolution(block);

    const mappedSol = solutionMap[start.num];
    const mappedKey = answerKeyMap[start.num] || mappedSol?.answer;
    const finalAnswer = inlineMeta.correctAnswer || mappedKey || '';
    const finalSolution = inlineMeta.writtenSolution || mappedSol?.solution || '';

    const verificationStatus: AnswerVerificationStatus = finalAnswer ? 'verified_book' : 'missing';

    let confidence = 45;
    if (stem.length >= 15) confidence += 15;
    if (options.length === 4) confidence += 20;
    else if (options.length >= 2) confidence += 10;
    if (finalAnswer) confidence += 15;
    if (finalSolution) confidence += 5;
    confidence = Math.min(confidence, 98);

    const hasDiagCue = questionNeedsDiagram(stem);
    const qType = detectQuestionType(stem, options, hasDiagCue);
    const difficulty: DifficultyLevel =
      opts.parsingProfile === 'GATE Technical' || qType === 'MSQ' || qType === 'NAT'
        ? 'Hard'
        : 'Medium';

    questions.push({
      id: `${opts.bookId}_q_${start.num}_${i}_${now}`,
      bookId: opts.bookId,
      bookTitle: opts.bookTitle,
      originalNumber: `Q${start.num}`,
      questionText: stem,
      type: qType,
      options,
      correctAnswer: finalAnswer,
      subject: opts.defaultSubject || 'General',
      topic: opts.parsingProfile === 'GATE Technical' ? 'Core Technical' : 'Extracted Section',
      chapter: `Page ${opts.pageNumber ?? 1}`,
      examName: yearMatch?.[1]?.toUpperCase() || opts.defaultExam,
      examYear,
      marks: opts.parsingProfile === 'GATE Technical' ? 2 : 4,
      negativeMarks: qType === 'NAT' || qType === 'MSQ' ? 0 : opts.parsingProfile === 'GATE Technical' ? 0.66 : 1,
      difficulty,
      pageNumber: opts.pageNumber ?? 1,
      writtenSolution: finalSolution || undefined,
      extractionConfidence: confidence,
      verificationStatus,
      sourceOrigin: 'extracted',
      createdAt: now,
      updatedAt: now,
    });
  }

  if (questions.length === 0 && normalized.length > 20) {
    warnings.push(
      'No standard question numbering (Q1., 1., 1)) detected cleanly. You can review the raw page in Verification Studio or use optional AI-assisted extraction.'
    );
  }

  return {
    questions,
    answerKeyMap,
    solutionMap,
    detectedYears: Array.from(detectedYears),
    warnings,
  };
}
