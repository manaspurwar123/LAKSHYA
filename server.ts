import dotenv from 'dotenv';
dotenv.config({ path: ['.env.local', '.env'] });
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '6mb' }));

// Simple in-memory sliding-window rate limiter for AI endpoints
const aiRateBuckets = new Map<string, number[]>();
const AI_WINDOW_MS = 60_000;
const AI_MAX_PER_MIN = 25;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entries = (aiRateBuckets.get(ip) ?? []).filter((t) => now - t < AI_WINDOW_MS);
  if (entries.length >= AI_MAX_PER_MIN) {
    aiRateBuckets.set(ip, entries);
    return false;
  }
  entries.push(now);
  aiRateBuckets.set(ip, entries);
  return true;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const ALLOWED_EXPLANATION_MODES = new Set([
  'Short Explanation',
  'Detailed Explanation',
  'Step-by-Step Solution',
  'Formula Only',
  'Shortcut and Trick',
  'Beginner-Friendly Explanation',
  'Hindi Explanation',
  'English Explanation',
  'Hinglish Explanation',
  'Explain Why Other Options Are Incorrect',
]);

app.get('/api/health', (_req, res) => {
  const hasKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
  res.json({ ok: true, aiConfigured: hasKey });
});

// 1. Optional AI Explanation Engine
app.post('/api/ai/explain', async (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(ip)) {
    return res.status(429).json({ error: 'Rate limit reached. Please wait a minute before requesting another AI explanation.' });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: 'AI service is not configured. Add GEMINI_API_KEY in Settings > Secrets to enable optional AI explanations.',
    });
  }

  const { questionText, options, correctAnswer, userAnswer, mode, subject, topic } = req.body ?? {};
  if (typeof questionText !== 'string' || questionText.trim().length < 3 || questionText.length > 4000) {
    return res.status(400).json({ error: 'Invalid questionText provided.' });
  }

  const safeMode = typeof mode === 'string' && ALLOWED_EXPLANATION_MODES.has(mode) ? mode : 'Step-by-Step Solution';
  const optionsText = Array.isArray(options)
    ? options.slice(0, 8).map((o: { label?: string; text?: string }, i: number) => `${o?.label || String.fromCharCode(65 + i)}. ${String(o?.text ?? '')}`).join('\n')
    : '';

  const prompt = [
    `Subject: ${typeof subject === 'string' ? subject.slice(0, 100) : 'General'}`,
    `Topic: ${typeof topic === 'string' ? topic.slice(0, 120) : 'General'}`,
    `Mode requested: ${safeMode}`,
    `Question:\n${questionText.trim()}`,
    optionsText ? `Options:\n${optionsText}` : '',
    correctAnswer ? `Verified/Reference Answer: ${String(correctAnswer).slice(0, 200)}` : '',
    userAnswer ? `Student's Selected Answer: ${String(userAnswer).slice(0, 200)}` : '',
    `Provide a clear, accurate explanation strictly tailored to "${safeMode}". Use LaTeX ($...$ or $$...$$) for mathematical formulas where helpful. Never alter any numerical values from the question.`,
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
      contents: prompt,
      config: {
        systemInstruction:
          'You are an expert competitive exam tutor for GATE, JEE, NEET, UPSC, and SSC. Be concise, mathematically rigorous, and clearly indicate when an answer is inferred rather than verified.',
      },
    });
    res.json({
      explanation: response.text ?? 'Unable to generate explanation.',
      mode: safeMode,
      model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
      tokensEstimate: response.usageMetadata?.totalTokenCount ?? 0,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'AI explanation failed.';
    res.status(502).json({ error: `AI request failed: ${message}` });
  }
});

// 2. Question-Specific AI Doubt Solving
app.post('/api/ai/doubt', async (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(ip)) {
    return res.status(429).json({ error: 'Rate limit reached. Please wait a moment.' });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: 'AI service is not configured. Add GEMINI_API_KEY in Settings > Secrets.',
    });
  }

  const { questionContext, history, userMessage } = req.body ?? {};
  if (typeof userMessage !== 'string' || !userMessage.trim() || userMessage.length > 2000) {
    return res.status(400).json({ error: 'Please enter a valid doubt question.' });
  }

  const safeHistory = Array.isArray(history)
    ? history
        .slice(-8)
        .map((m: { role?: string; text?: string }) => `${m?.role === 'assistant' ? 'Tutor' : 'Student'}: ${String(m?.text ?? '').slice(0, 1000)}`)
        .join('\n')
    : '';

  const prompt = [
    questionContext ? `Question Context:\n${String(questionContext).slice(0, 3000)}` : '',
    safeHistory ? `Conversation History:\n${safeHistory}` : '',
    `Student's Follow-up Doubt:\n${userMessage.trim()}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
      contents: prompt,
      config: {
        systemInstruction:
          'You are a patient competitive exam mentor helping a student clear doubts on a specific exam question. Use clear steps, analogies, formulas in LaTeX ($...$), and point out common traps.',
      },
    });
    res.json({
      reply: response.text ?? 'No response generated.',
      tokensEstimate: response.usageMetadata?.totalTokenCount ?? 0,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Doubt solving failed.';
    res.status(502).json({ error: `AI doubt request failed: ${message}` });
  }
});

// 3. Notes-to-Mock AI Generator (Generate Mode)
app.post('/api/ai/generate-questions', async (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(ip)) {
    return res.status(429).json({ error: 'Rate limit reached. Please wait a minute.' });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: 'AI service is not configured. Add GEMINI_API_KEY in Settings > Secrets to use Notes-to-Mock AI Generate Mode.',
    });
  }

  const { notesText, subject, difficulty, count, questionTypes } = req.body ?? {};
  if (typeof notesText !== 'string' || notesText.trim().length < 20 || notesText.length > 24000) {
    return res.status(400).json({ error: 'Provide between 20 and 24,000 characters of study notes or theory.' });
  }

  const safeCount = Math.min(Math.max(Number(count) || 5, 1), 15);
  const safeSubject = typeof subject === 'string' && subject.trim() ? subject.trim().slice(0, 80) : 'General Studies';
  const safeDifficulty = ['Easy', 'Medium', 'Hard', 'Mixed'].includes(difficulty) ? difficulty : 'Medium';
  const typesList = Array.isArray(questionTypes) && questionTypes.length > 0 ? questionTypes.slice(0, 4).join(', ') : 'MCQ';

  try {
    const response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
      contents: `Generate ${safeCount} original exam-grade practice questions from the following study material.\nSubject: ${safeSubject}\nDifficulty: ${safeDifficulty}\nRequested Question Types: ${typesList}\n\nStudy Notes:\n${notesText.trim()}`,
      config: {
        systemInstruction:
          'Generate accurate, unambiguous competitive-exam practice questions strictly grounded in the provided study notes. Use LaTeX ($...$) for mathematical expressions where appropriate.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              questionText: { type: Type.STRING },
              type: { type: Type.STRING, description: 'One of: MCQ, MSQ, NAT, TF' },
              options: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '4 options for MCQ/MSQ, 2 options [True, False] for TF, empty array for NAT',
              },
              correctAnswer: {
                type: Type.STRING,
                description: 'For MCQ: A/B/C/D. For MSQ: comma-separated like A,C. For TF: A or B. For NAT: numeric string.',
              },
              topic: { type: Type.STRING },
              difficulty: { type: Type.STRING, description: 'Easy, Medium, or Hard' },
              explanation: { type: Type.STRING },
            },
            required: ['questionText', 'type', 'options', 'correctAnswer', 'topic', 'difficulty', 'explanation'],
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '[]').trim());
    res.json({
      questions: Array.isArray(parsed) ? parsed : [],
      tokensEstimate: response.usageMetadata?.totalTokenCount ?? 0,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Question generation failed.';
    res.status(502).json({ error: `Notes-to-Mock AI generation failed: ${message}` });
  }
});

// 4. Optional AI-Assisted Fallback Extraction (only when user requests fallback on messy page text or scanned image)
app.post('/api/ai/extract-assist', async (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(ip)) {
    return res.status(429).json({ error: 'Rate limit reached.' });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: 'AI service is not configured. Standard local deterministic parsing remains fully available offline.',
    });
  }

  const { pageText, imageBase64, mimeType } = req.body ?? {};
  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

  if (typeof imageBase64 === 'string' && imageBase64.length > 100 && imageBase64.length < 4_500_000) {
    const safeMime = mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
    parts.push({ inlineData: { mimeType: safeMime, data: imageBase64 } });
    parts.push({
      text: 'Extract all exam questions, options, any visible answer keys, and any mathematical equations (formatted in LaTeX $...$) verbatim from this page image. Do not invent answers if none are shown; set correctAnswer to empty string if missing.',
    });
  } else if (typeof pageText === 'string' && pageText.trim().length > 10 && pageText.length <= 15000) {
    parts.push({
      text: `Structure the following raw extracted PDF page text into clean exam questions without changing numbers or formulas. Leave correctAnswer empty if not present in the text.\n\n${pageText.trim()}`,
    });
  } else {
    return res.status(400).json({ error: 'Provide either pageText or an image under 3MB for AI-assisted extraction.' });
  }

  try {
    const response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
      contents: { parts },
      config: {
        systemInstruction:
          'You are an exact exam document transcription assistant. Preserve original wording, numbers, and symbols verbatim. Mark unverified/missing answers as empty.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              questionNumber: { type: Type.STRING },
              questionText: { type: Type.STRING },
              type: { type: Type.STRING, description: 'MCQ, MSQ, NAT, or TF' },
              options: { type: Type.ARRAY, items: { type: Type.STRING } },
              correctAnswer: { type: Type.STRING },
              writtenSolution: { type: Type.STRING },
              subject: { type: Type.STRING },
              topic: { type: Type.STRING },
            },
            required: ['questionNumber', 'questionText', 'type', 'options'],
          },
        },
      },
    });
    const parsed = JSON.parse((response.text ?? '[]').trim());
    res.json({
      questions: Array.isArray(parsed) ? parsed : [],
      tokensEstimate: response.usageMetadata?.totalTokenCount ?? 0,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'AI extraction assist failed.';
    res.status(502).json({ error: `AI-assisted extraction failed: ${message}` });
  }
});

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LAKSHYA server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
