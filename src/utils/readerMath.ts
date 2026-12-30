import type { QuizQuestion, SavedWord } from '../types';

export function normalizeWord(raw: string): string {
  return raw
    .replace(/^[^a-zA-Z0-9\u0980-\u09FF]+|[^a-zA-Z0-9\u0980-\u09FF']+$/g, '')
    .replace(/'s$/i, '')
    .toLowerCase()
    .trim();
}

export function cleanDisplayWord(raw: string): string {
  return raw
    .replace(/^[^a-zA-Z0-9\u0980-\u09FF]+|[^a-zA-Z0-9\u0980-\u09FF']+$/g, '')
    .trim();
}

export function calculateProgressPercent(currentPage: number, totalPages: number): number {
  if (!Number.isFinite(totalPages) || totalPages <= 0) return 0;
  const clamped = Math.max(1, Math.min(totalPages, Math.round(currentPage)));
  if (totalPages === 1) return 100;
  return Math.round(((clamped - 1) / (totalPages - 1)) * 1000) / 10;
}

export function clampPage(page: number, totalPages: number): number {
  if (!Number.isFinite(totalPages) || totalPages <= 0) return 1;
  return Math.max(1, Math.min(Math.floor(totalPages), Math.floor(page)));
}

export function getTodayDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned || `id_${Date.now()}`;
}

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return sanitizeId(`${prefix}_${Date.now()}_${rand}`);
}

export function extractSentenceAround(fullText: string, targetWord: string): string {
  const cleanText = fullText.replace(/\s+/g, ' ').trim();
  if (!cleanText) return '';
  const needle = normalizeWord(targetWord);
  if (!needle) return cleanText.slice(0, 260);

  const sentences = cleanText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const sentence of sentences) {
    const tokens = sentence.split(/\s+/).map((t) => normalizeWord(t));
    if (tokens.includes(needle)) {
      return sentence.slice(0, 600);
    }
  }

  const idx = cleanText.toLowerCase().indexOf(needle);
  if (idx === -1) return cleanText.slice(0, 260);
  const start = Math.max(0, idx - 90);
  const end = Math.min(cleanText.length, idx + needle.length + 110);
  return cleanText.slice(start, end).trim();
}

export function extractHardCandidateWords(fullText: string, maxCount = 24): string[] {
  const stopWords = new Set([
    'about', 'above', 'after', 'again', 'against', 'almost', 'along', 'already', 'always',
    'among', 'around', 'became', 'because', 'before', 'began', 'behind', 'being', 'below',
    'between', 'beyond', 'called', 'could', 'doing', 'during', 'either', 'enough', 'every',
    'first', 'found', 'great', 'having', 'house', 'important', 'inside', 'large', 'later',
    'little', 'looking', 'might', 'never', 'nothing', 'number', 'often', 'other', 'outside',
    'people', 'place', 'point', 'right', 'second', 'should', 'since', 'small', 'something',
    'sometimes', 'started', 'still', 'story', 'study', 'their', 'there', 'these', 'thing',
    'think', 'those', 'though', 'thought', 'three', 'through', 'together', 'toward', 'under',
    'until', 'where', 'which', 'while', 'without', 'world', 'would', 'years', 'young',
  ]);

  const counts = new Map<string, number>();
  const matches = fullText.match(/[a-zA-Z]{7,}/g) || [];
  for (const m of matches) {
    const w = m.toLowerCase();
    if (stopWords.has(w)) continue;
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, maxCount)
    .map(([w]) => w);
}

export function computeDoubleTapZoomTransform(
  tapX: number,
  tapY: number,
  containerWidth: number,
  containerHeight: number,
  currentScale: number,
  targetScale = 2.35
): { scale: number; translateX: number; translateY: number } {
  if (currentScale > 1.15) {
    return { scale: 1, translateX: 0, translateY: 0 };
  }
  const safeW = Math.max(1, containerWidth);
  const safeH = Math.max(1, containerHeight);
  const centerX = safeW / 2;
  const centerY = safeH / 2;
  const rawTx = (centerX - tapX) * (targetScale - 1);
  const rawTy = (centerY - tapY) * (targetScale - 1);
  const maxTx = (safeW * (targetScale - 1)) / 2;
  const maxTy = (safeH * (targetScale - 1)) / 2;

  return {
    scale: targetScale,
    translateX: Math.max(-maxTx, Math.min(maxTx, rawTx)),
    translateY: Math.max(-maxTy, Math.min(maxTy, rawTy)),
  };
}

export function getEdgeTapDirection(
  x: number,
  containerWidth: number,
  edgeRatio = 0.24
): 'prev' | 'next' | 'center' {
  if (containerWidth <= 0) return 'center';
  const ratio = x / containerWidth;
  if (ratio <= edgeRatio) return 'prev';
  if (ratio >= 1 - edgeRatio) return 'next';
  return 'center';
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function buildTitleFromFileName(fileName: string): string {
  return fileName
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180) || 'Untitled Book';
}

export function buildQuizQuestions(words: SavedWord[], seed?: number): QuizQuestion[] {
  if (words.length === 0) return [];
  const pseudoRandom = (() => {
    let s = seed ?? Date.now();
    return () => {
      s = (s * 1664525 + 1013904223) % 4294967296;
      return s / 4294967296;
    };
  })();

  const shuffle = <T,>(arr: T[]): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(pseudoRandom() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const pool = shuffle(words);
  const allMeanings = words.map((w) => w.banglaMeaning || w.simpleEnglishMeaning).filter(Boolean);

  return pool.map((entry) => {
    const correctAnswer = entry.banglaMeaning || entry.simpleEnglishMeaning;
    const distractors = shuffle(
      Array.from(new Set(allMeanings.filter((m) => m !== correctAnswer)))
    ).slice(0, 3);
    const options = shuffle([correctAnswer, ...distractors]);
    return {
      wordId: entry.id,
      promptWord: entry.word,
      phonetic: entry.phonetic,
      correctAnswer,
      options,
      exampleSentence: entry.exampleSentence,
    };
  });
}

export function tokenizeTextLine(text: string): string[] {
  return text.split(/(\s+)/).filter((part) => part.length > 0);
}
