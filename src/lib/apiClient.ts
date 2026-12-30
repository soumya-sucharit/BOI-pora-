import type {
  BookGuide,
  DictionaryWordResult,
  SentenceExplainResult,
} from '../types';
import {
  cacheAudio,
  cacheSentenceExplanation,
  cacheWordMeaning,
  getCachedAudio,
  getCachedSentenceExplanation,
  getCachedWordMeaning,
  hashKey,
} from './offlineDb';
import { normalizeWord } from '../utils/readerMath';

export async function lookupWordMeaning(params: {
  word: string;
  sentence: string;
  bookTitle?: string;
}): Promise<DictionaryWordResult> {
  const norm = normalizeWord(params.word);
  if (!norm) {
    throw new Error('Please tap a valid word.');
  }

  // Check offline cache first for instant response
  const cached = await getCachedWordMeaning(norm);
  if (cached && !navigator.onLine) {
    return { ...cached, offline: true, cached: true };
  }
  if (cached && cached.banglaMeaning && !params.sentence) {
    return cached;
  }

  // Return cached immediately if offline or already matches
  if (!navigator.onLine) {
    throw new Error('You are offline and this word is not cached yet.');
  }

  try {
    const res = await fetch('/api/dictionary/word', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        word: params.word,
        sentence: params.sentence,
        bookTitle: params.bookTitle,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (cached) return { ...cached, offline: true, cached: true };
      throw new Error(data?.error || 'Could not look up this word.');
    }
    const result: DictionaryWordResult = {
      word: data.word || params.word,
      phonetic: data.phonetic || '',
      partOfSpeech: data.partOfSpeech || '',
      banglaMeaning: data.banglaMeaning || '',
      simpleEnglishMeaning: data.simpleEnglishMeaning || '',
      contextualMeaning: data.contextualMeaning || data.simpleEnglishMeaning || '',
      spokenHint: data.spokenHint || '',
      cached: false,
    };
    await cacheWordMeaning(norm, result);
    return result;
  } catch (err) {
    if (cached) return { ...cached, offline: true, cached: true };
    throw err;
  }
}

export async function explainSentence(params: {
  sentence: string;
  bookTitle?: string;
}): Promise<SentenceExplainResult> {
  const clean = params.sentence.trim();
  if (!clean) throw new Error('Select a sentence to explain.');

  const cached = await getCachedSentenceExplanation(clean);
  if (cached) return cached;

  if (!navigator.onLine) {
    throw new Error('You are offline and this sentence explanation is not cached yet.');
  }

  const res = await fetch('/api/dictionary/sentence', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sentence: clean,
      bookTitle: params.bookTitle,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Could not explain this sentence.');
  }

  const result: SentenceExplainResult = {
    sentence: clean,
    simpleEnglish: data.simpleEnglish || '',
    banglaExplanation: data.banglaExplanation || '',
    tenseAndStructure: data.tenseAndStructure || '',
    grammarBreakdown: Array.isArray(data.grammarBreakdown) ? data.grammarBreakdown : [],
    cached: false,
  };
  await cacheSentenceExplanation(result);
  return result;
}

export async function generateBookGuideApi(params: {
  ownerId: string;
  bookId: string;
  title: string;
  author: string;
  sampleWords: string[];
  pageSnippet: string;
}): Promise<BookGuide> {
  if (!navigator.onLine) {
    throw new Error('Connect to the internet to generate a book guide.');
  }

  const res = await fetch('/api/guide/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: params.title,
      author: params.author,
      sampleWords: params.sampleWords,
      pageSnippet: params.pageSnippet,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Could not generate reading guide.');
  }

  return {
    ownerId: params.ownerId,
    bookId: params.bookId,
    overview: data.overview || '',
    characters: Array.isArray(data.characters) ? data.characters : [],
    themes: Array.isArray(data.themes) ? data.themes : [],
    questions: Array.isArray(data.questions) ? data.questions : [],
    hardWords: Array.isArray(data.hardWords) ? data.hardWords : [],
    updatedAt: new Date().toISOString(),
  };
}

export async function fetchNarrationAudio(params: {
  text: string;
  voice: string;
  mode: 'word' | 'page';
  label: string;
}): Promise<{ audioBase64: string; mimeType: string; fromCache: boolean }> {
  const clean = params.text.trim().slice(0, 2400);
  if (!clean) throw new Error('No text available on this page to narrate.');

  const key = `${params.mode}:${params.voice}:${hashKey(clean.toLowerCase())}`;
  const cached = await getCachedAudio(key);
  if (cached) {
    return { ...cached, fromCache: true };
  }

  if (!navigator.onLine) {
    throw new Error('Offline audio not downloaded for this page yet.');
  }

  const res = await fetch('/api/tts/narrate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: clean,
      voice: params.voice,
      mode: params.mode,
    }),
  });
  const data = await res.json();
  if (!res.ok || !data?.audioBase64) {
    throw new Error(data?.error || 'Narration audio could not be generated.');
  }

  await cacheAudio(key, data.audioBase64, data.mimeType || 'audio/wav', params.voice, params.label);
  return {
    audioBase64: data.audioBase64,
    mimeType: data.mimeType || 'audio/wav',
    fromCache: false,
  };
}

export function base64ToBlobUrl(base64: string, mimeType = 'audio/wav'): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export function speakAmericanFallback(text: string, rate = 1.0): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = Math.max(0.5, Math.min(2.0, rate));
    const voices = window.speechSynthesis.getVoices();
    const usVoice =
      voices.find((v) => v.lang === 'en-US' && /natural|samantha|ava|aria|google us/i.test(v.name)) ||
      voices.find((v) => v.lang === 'en-US');
    if (usVoice) utterance.voice = usVoice;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}
