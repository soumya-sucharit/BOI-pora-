import { openDB, DBSchema, IDBPDatabase } from 'idb';
import type {
  BookGuide,
  BookNote,
  BookRecord,
  DictionaryWordResult,
  ReadingLog,
  SavedWord,
  SentenceExplainResult,
  UserPreferences,
} from '../types';

export interface LocalLibrarySnapshot {
  books: BookRecord[];
  notesByBook: Record<string, BookNote[]>;
  wordsByBook: Record<string, SavedWord[]>;
  logsByBook: Record<string, ReadingLog[]>;
  guidesByBook: Record<string, BookGuide>;
  preferences: UserPreferences;
}

interface BoiPoraDB extends DBSchema {
  pdfs: {
    key: string;
    value: {
      bookId: string;
      blob: Blob;
      fileName: string;
      fileSize: number;
      updatedAt: number;
    };
  };
  dictionary: {
    key: string;
    value: DictionaryWordResult & {
      normalizedWord: string;
      cachedAt: number;
    };
  };
  sentences: {
    key: string;
    value: SentenceExplainResult & {
      cacheKey: string;
      cachedAt: number;
    };
  };
  audio: {
    key: string;
    value: {
      cacheKey: string;
      audioBase64: string;
      mimeType: string;
      voice: string;
      label: string;
      sizeBytes: number;
      cachedAt: number;
    };
  };
  localState: {
    key: string;
    value: LocalLibrarySnapshot;
  };
}

let dbPromise: Promise<IDBPDatabase<BoiPoraDB>> | null = null;

function getDb(): Promise<IDBPDatabase<BoiPoraDB>> {
  if (!dbPromise) {
    dbPromise = openDB<BoiPoraDB>('boipora_offline_v1', 1, {
      upgrade(database) {
        if (!database.objectStoreNames.contains('pdfs')) {
          database.createObjectStore('pdfs', { keyPath: 'bookId' });
        }
        if (!database.objectStoreNames.contains('dictionary')) {
          database.createObjectStore('dictionary', { keyPath: 'normalizedWord' });
        }
        if (!database.objectStoreNames.contains('sentences')) {
          database.createObjectStore('sentences', { keyPath: 'cacheKey' });
        }
        if (!database.objectStoreNames.contains('audio')) {
          database.createObjectStore('audio', { keyPath: 'cacheKey' });
        }
        if (!database.objectStoreNames.contains('localState')) {
          database.createObjectStore('localState');
        }
      },
    });
  }
  return dbPromise;
}

export function hashKey(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `h${(h >>> 0).toString(16)}`;
}

// --- PDF Caching ---
export async function cachePdfBlob(bookId: string, blob: Blob, fileName: string): Promise<void> {
  const db = await getDb();
  await db.put('pdfs', {
    bookId,
    blob,
    fileName,
    fileSize: blob.size,
    updatedAt: Date.now(),
  });
}

export async function getCachedPdfBlob(bookId: string): Promise<Blob | null> {
  const db = await getDb();
  const entry = await db.get('pdfs', bookId);
  return entry?.blob ?? null;
}

export async function hasCachedPdf(bookId: string): Promise<boolean> {
  const db = await getDb();
  const key = await db.getKey('pdfs', bookId);
  return key !== undefined;
}

export async function deleteCachedPdf(bookId: string): Promise<void> {
  const db = await getDb();
  await db.delete('pdfs', bookId);
}

// --- Dictionary Caching ---
export async function getCachedWordMeaning(
  normalizedWord: string
): Promise<DictionaryWordResult | null> {
  const db = await getDb();
  const entry = await db.get('dictionary', normalizedWord);
  if (!entry) return null;
  return {
    word: entry.word,
    phonetic: entry.phonetic,
    partOfSpeech: entry.partOfSpeech,
    banglaMeaning: entry.banglaMeaning,
    simpleEnglishMeaning: entry.simpleEnglishMeaning,
    contextualMeaning: entry.contextualMeaning,
    spokenHint: entry.spokenHint,
    cached: true,
  };
}

export async function cacheWordMeaning(
  normalizedWord: string,
  result: DictionaryWordResult
): Promise<void> {
  const db = await getDb();
  await db.put('dictionary', {
    ...result,
    normalizedWord,
    cachedAt: Date.now(),
  });
}

// --- Sentence Explanation Caching ---
export async function getCachedSentenceExplanation(
  sentence: string
): Promise<SentenceExplainResult | null> {
  const db = await getDb();
  const key = hashKey(sentence.trim().toLowerCase());
  const entry = await db.get('sentences', key);
  if (!entry) return null;
  return {
    sentence: entry.sentence,
    simpleEnglish: entry.simpleEnglish,
    banglaExplanation: entry.banglaExplanation,
    tenseAndStructure: entry.tenseAndStructure,
    grammarBreakdown: entry.grammarBreakdown,
    cached: true,
  };
}

export async function cacheSentenceExplanation(result: SentenceExplainResult): Promise<void> {
  const db = await getDb();
  const cacheKey = hashKey(result.sentence.trim().toLowerCase());
  await db.put('sentences', {
    ...result,
    cacheKey,
    cachedAt: Date.now(),
  });
}

// --- Audio Narration Caching ---
export async function getCachedAudio(
  cacheKey: string
): Promise<{ audioBase64: string; mimeType: string } | null> {
  const db = await getDb();
  const entry = await db.get('audio', cacheKey);
  if (!entry) return null;
  return {
    audioBase64: entry.audioBase64,
    mimeType: entry.mimeType,
  };
}

export async function cacheAudio(
  cacheKey: string,
  audioBase64: string,
  mimeType: string,
  voice: string,
  label: string
): Promise<void> {
  const db = await getDb();
  const sizeBytes = Math.round((audioBase64.length * 3) / 4);
  await db.put('audio', {
    cacheKey,
    audioBase64,
    mimeType,
    voice,
    label: label.slice(0, 80),
    sizeBytes,
    cachedAt: Date.now(),
  });
}

// --- Local Library Snapshot (Offline & Device-Only Mode) ---
export async function loadLocalSnapshot(key = 'default'): Promise<LocalLibrarySnapshot | null> {
  const db = await getDb();
  const entry = await db.get('localState', key);
  return entry ?? null;
}

export async function saveLocalSnapshot(
  snapshot: LocalLibrarySnapshot,
  key = 'default'
): Promise<void> {
  const db = await getDb();
  await db.put('localState', snapshot, key);
}

// --- Offline Storage Summary ---
export interface OfflineStorageSummary {
  pdfCount: number;
  pdfBytes: number;
  dictionaryCount: number;
  sentenceCount: number;
  audioCount: number;
  audioBytes: number;
}

export async function getOfflineStorageSummary(): Promise<OfflineStorageSummary> {
  const db = await getDb();
  const pdfs = await db.getAll('pdfs');
  const dictCount = await db.count('dictionary');
  const sentCount = await db.count('sentences');
  const audioItems = await db.getAll('audio');
  return {
    pdfCount: pdfs.length,
    pdfBytes: pdfs.reduce((sum, p) => sum + (p.fileSize || 0), 0),
    dictionaryCount: dictCount,
    sentenceCount: sentCount,
    audioCount: audioItems.length,
    audioBytes: audioItems.reduce((sum, a) => sum + (a.sizeBytes || 0), 0),
  };
}

export async function clearOfflineCaches(options: {
  dictionary?: boolean;
  audio?: boolean;
}): Promise<void> {
  const db = await getDb();
  if (options.dictionary) {
    await db.clear('dictionary');
    await db.clear('sentences');
  }
  if (options.audio) {
    await db.clear('audio');
  }
}
