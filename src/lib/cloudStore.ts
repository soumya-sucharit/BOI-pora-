import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  BookGuide,
  BookNote,
  BookRecord,
  ReadingLog,
  SavedWord,
  UserPreferences,
} from '../types';

function tsToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function clampStr(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
}

export async function loadUserPreferences(uid: string): Promise<UserPreferences | null> {
  const path = `users/${uid}/profile/info`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'profile', 'info'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      lastActiveBookId: typeof data.lastActiveBookId === 'string' ? data.lastActiveBookId : undefined,
      paperTextureEnabled: typeof data.paperTextureEnabled === 'boolean' ? data.paperTextureEnabled : true,
      narrationSpeed: typeof data.narrationSpeed === 'number' ? data.narrationSpeed : 1.0,
      narrationVoice: typeof data.narrationVoice === 'string' ? data.narrationVoice : 'Kore',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserPreferences(
  uid: string,
  prefs: UserPreferences,
  displayName?: string | null,
  email?: string | null
): Promise<void> {
  const path = `users/${uid}/profile/info`;
  try {
    const ref = doc(db, 'users', uid, 'profile', 'info');
    const existing = await getDoc(ref);
    const payload: Record<string, unknown> = {
      paperTextureEnabled: Boolean(prefs.paperTextureEnabled),
      narrationSpeed: Math.max(0.5, Math.min(2.5, Number(prefs.narrationSpeed) || 1.0)),
      narrationVoice: clampStr(prefs.narrationVoice, 64) || 'Kore',
      updatedAt: serverTimestamp(),
    };
    if (prefs.lastActiveBookId) {
      payload.lastActiveBookId = clampStr(prefs.lastActiveBookId, 128);
    }
    if (displayName) {
      payload.displayName = clampStr(displayName, 120);
    }
    if (email) {
      payload.email = clampStr(email, 200);
    }
    if (!existing.exists()) {
      await setDoc(ref, {
        uid,
        ...payload,
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadCloudBooks(uid: string): Promise<BookRecord[]> {
  const path = `users/${uid}/books`;
  try {
    const q = query(
      collection(db, 'users', uid, 'books'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        title: String(data.title || 'Untitled'),
        author: String(data.author || ''),
        sourceType: data.sourceType === 'drive' ? 'drive' : 'device',
        driveFileId: typeof data.driveFileId === 'string' ? data.driveFileId : undefined,
        fileName: typeof data.fileName === 'string' ? data.fileName : undefined,
        fileSize: typeof data.fileSize === 'number' ? data.fileSize : undefined,
        totalPages: Number(data.totalPages || 1),
        currentPage: Number(data.currentPage || 1),
        progressPercent: Number(data.progressPercent || 0),
        lastReadAt: data.lastReadAt ? tsToIso(data.lastReadAt) : undefined,
        createdAt: tsToIso(data.createdAt),
        updatedAt: tsToIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCloudBook(uid: string, book: BookRecord): Promise<void> {
  const path = `users/${uid}/books/${book.id}`;
  try {
    const payload: Record<string, unknown> = {
      id: book.id,
      ownerId: uid,
      title: clampStr(book.title, 200) || 'Untitled',
      author: clampStr(book.author, 160),
      sourceType: book.sourceType === 'drive' ? 'drive' : 'device',
      totalPages: Math.max(1, Math.min(20000, Math.floor(book.totalPages || 1))),
      currentPage: Math.max(1, Math.min(20000, Math.floor(book.currentPage || 1))),
      progressPercent: Math.max(0, Math.min(100, Number(book.progressPercent || 0))),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (book.driveFileId) payload.driveFileId = clampStr(book.driveFileId, 200);
    if (book.fileName) payload.fileName = clampStr(book.fileName, 240);
    if (typeof book.fileSize === 'number' && Number.isFinite(book.fileSize)) {
      payload.fileSize = Math.max(0, Math.min(500000000, Math.floor(book.fileSize)));
    }
    await setDoc(doc(db, 'users', uid, 'books', book.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudBook(
  uid: string,
  bookId: string,
  updates: Partial<Pick<BookRecord, 'title' | 'author' | 'totalPages' | 'currentPage' | 'progressPercent'>> & {
    touchLastRead?: boolean;
  }
): Promise<void> {
  const path = `users/${uid}/books/${bookId}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.title !== undefined) payload.title = clampStr(updates.title, 200) || 'Untitled';
    if (updates.author !== undefined) payload.author = clampStr(updates.author, 160);
    if (updates.totalPages !== undefined) {
      payload.totalPages = Math.max(1, Math.min(20000, Math.floor(updates.totalPages)));
    }
    if (updates.currentPage !== undefined) {
      payload.currentPage = Math.max(1, Math.min(20000, Math.floor(updates.currentPage)));
    }
    if (updates.progressPercent !== undefined) {
      payload.progressPercent = Math.max(0, Math.min(100, Number(updates.progressPercent)));
    }
    if (updates.touchLastRead) {
      payload.lastReadAt = serverTimestamp();
    }
    await updateDoc(doc(db, 'users', uid, 'books', bookId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudBook(uid: string, bookId: string): Promise<void> {
  const path = `users/${uid}/books/${bookId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'books', bookId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Notes ---
export async function loadCloudNotes(uid: string, bookId: string): Promise<BookNote[]> {
  const path = `users/${uid}/books/${bookId}/notes`;
  try {
    const q = query(
      collection(db, 'users', uid, 'books', bookId, 'notes'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        bookId: String(data.bookId || bookId),
        pageNumber: Number(data.pageNumber || 1),
        content: String(data.content || ''),
        excerpt: typeof data.excerpt === 'string' ? data.excerpt : undefined,
        createdAt: tsToIso(data.createdAt),
        updatedAt: tsToIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudNote(uid: string, note: BookNote): Promise<void> {
  const path = `users/${uid}/books/${note.bookId}/notes/${note.id}`;
  try {
    const payload: Record<string, unknown> = {
      id: note.id,
      ownerId: uid,
      bookId: note.bookId,
      pageNumber: Math.max(1, Math.min(20000, Math.floor(note.pageNumber))),
      content: clampStr(note.content, 4000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (note.excerpt) payload.excerpt = clampStr(note.excerpt, 800);
    await setDoc(doc(db, 'users', uid, 'books', note.bookId, 'notes', note.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCloudNote(uid: string, bookId: string, noteId: string): Promise<void> {
  const path = `users/${uid}/books/${bookId}/notes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'books', bookId, 'notes', noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Saved Words ---
export async function loadCloudWords(uid: string, bookId: string): Promise<SavedWord[]> {
  const path = `users/${uid}/books/${bookId}/words`;
  try {
    const q = query(
      collection(db, 'users', uid, 'books', bookId, 'words'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(300)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        bookId: String(data.bookId || bookId),
        word: String(data.word || ''),
        normalizedWord: String(data.normalizedWord || ''),
        banglaMeaning: String(data.banglaMeaning || ''),
        simpleEnglishMeaning: String(data.simpleEnglishMeaning || ''),
        contextualMeaning: typeof data.contextualMeaning === 'string' ? data.contextualMeaning : undefined,
        partOfSpeech: String(data.partOfSpeech || ''),
        phonetic: typeof data.phonetic === 'string' ? data.phonetic : undefined,
        exampleSentence: typeof data.exampleSentence === 'string' ? data.exampleSentence : undefined,
        pageNumber: Number(data.pageNumber || 1),
        masteryLevel: Number(data.masteryLevel || 0),
        reviewCount: Number(data.reviewCount || 0),
        createdAt: tsToIso(data.createdAt),
        updatedAt: tsToIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudWord(uid: string, word: SavedWord): Promise<void> {
  const path = `users/${uid}/books/${word.bookId}/words/${word.id}`;
  try {
    const payload: Record<string, unknown> = {
      id: word.id,
      ownerId: uid,
      bookId: word.bookId,
      word: clampStr(word.word, 120),
      normalizedWord: clampStr(word.normalizedWord, 120),
      banglaMeaning: clampStr(word.banglaMeaning, 400),
      simpleEnglishMeaning: clampStr(word.simpleEnglishMeaning, 600),
      partOfSpeech: clampStr(word.partOfSpeech, 80),
      pageNumber: Math.max(1, Math.min(20000, Math.floor(word.pageNumber || 1))),
      masteryLevel: Math.max(0, Math.min(5, Math.floor(word.masteryLevel || 0))),
      reviewCount: Math.max(0, Math.min(100000, Math.floor(word.reviewCount || 0))),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (word.contextualMeaning) payload.contextualMeaning = clampStr(word.contextualMeaning, 600);
    if (word.phonetic) payload.phonetic = clampStr(word.phonetic, 120);
    if (word.exampleSentence) payload.exampleSentence = clampStr(word.exampleSentence, 1000);
    await setDoc(doc(db, 'users', uid, 'books', word.bookId, 'words', word.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudWordMastery(
  uid: string,
  bookId: string,
  wordId: string,
  masteryLevel: number,
  reviewCount: number
): Promise<void> {
  const path = `users/${uid}/books/${bookId}/words/${wordId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'books', bookId, 'words', wordId), {
      masteryLevel: Math.max(0, Math.min(5, Math.floor(masteryLevel))),
      reviewCount: Math.max(0, Math.min(100000, Math.floor(reviewCount))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudWord(uid: string, bookId: string, wordId: string): Promise<void> {
  const path = `users/${uid}/books/${bookId}/words/${wordId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'books', bookId, 'words', wordId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Daily Reading Logs ---
export async function loadCloudLogs(uid: string, bookId: string): Promise<ReadingLog[]> {
  const path = `users/${uid}/books/${bookId}/logs`;
  try {
    const q = query(
      collection(db, 'users', uid, 'books', bookId, 'logs'),
      where('ownerId', '==', uid),
      orderBy('date', 'desc'),
      limit(120)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        bookId: String(data.bookId || bookId),
        date: String(data.date || d.id),
        pagesRead: Number(data.pagesRead || 0),
        minutesRead: Number(data.minutesRead || 0),
        lastPage: Number(data.lastPage || 1),
        updatedAt: tsToIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertCloudLog(uid: string, log: ReadingLog): Promise<void> {
  const path = `users/${uid}/books/${log.bookId}/logs/${log.date}`;
  try {
    const ref = doc(db, 'users', uid, 'books', log.bookId, 'logs', log.date);
    const existing = await getDoc(ref);
    const payload = {
      pagesRead: Math.max(0, Math.min(5000, Math.floor(log.pagesRead))),
      minutesRead: Math.max(0, Math.min(1440, Math.floor(log.minutesRead))),
      lastPage: Math.max(1, Math.min(20000, Math.floor(log.lastPage))),
      updatedAt: serverTimestamp(),
    };
    if (!existing.exists()) {
      await setDoc(ref, {
        id: log.date,
        ownerId: uid,
        bookId: log.bookId,
        date: log.date,
        ...payload,
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Book Guide ---
export async function loadCloudGuide(uid: string, bookId: string): Promise<BookGuide | null> {
  const path = `users/${uid}/books/${bookId}/guide/summary`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'books', bookId, 'guide', 'summary'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      ownerId: String(data.ownerId || uid),
      bookId: String(data.bookId || bookId),
      overview: String(data.overview || ''),
      characters: Array.isArray(data.characters) ? data.characters : [],
      themes: Array.isArray(data.themes) ? data.themes : [],
      questions: Array.isArray(data.questions) ? data.questions : [],
      hardWords: Array.isArray(data.hardWords) ? data.hardWords : [],
      updatedAt: tsToIso(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudGuide(uid: string, guide: BookGuide): Promise<void> {
  const path = `users/${uid}/books/${guide.bookId}/guide/summary`;
  try {
    const ref = doc(db, 'users', uid, 'books', guide.bookId, 'guide', 'summary');
    const existing = await getDoc(ref);
    const payload = {
      overview: clampStr(guide.overview, 2000),
      characters: guide.characters.slice(0, 30),
      themes: guide.themes.slice(0, 20),
      questions: guide.questions.slice(0, 20),
      hardWords: guide.hardWords.slice(0, 60),
      updatedAt: serverTimestamp(),
    };
    if (!existing.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        bookId: guide.bookId,
        ...payload,
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
