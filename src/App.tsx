import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import type {
  ActivePanel,
  BookGuide,
  BookNote,
  BookRecord,
  DictionaryWordResult,
  DrivePdfFile,
  GuideHardWord,
  ReadingLog,
  SavedWord,
  SentenceExplainResult,
  UserPreferences,
} from './types';
import {
  connectGoogleDrive,
  formatAuthError,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
  testConnection,
} from './lib/firebase';
import {
  cachePdfBlob,
  deleteCachedPdf,
  getCachedPdfBlob,
  getCachedWordMeaning,
  hasCachedPdf,
  loadLocalSnapshot,
  saveLocalSnapshot,
} from './lib/offlineDb';
import {
  createCloudBook,
  deleteCloudBook,
  deleteCloudNote,
  deleteCloudWord,
  loadCloudBooks,
  loadCloudGuide,
  loadCloudLogs,
  loadCloudNotes,
  loadCloudWords,
  loadUserPreferences,
  saveCloudGuide,
  saveCloudNote,
  saveCloudWord,
  saveUserPreferences,
  updateCloudBook,
  updateCloudWordMastery,
  upsertCloudLog,
} from './lib/cloudStore';
import {
  base64ToBlobUrl,
  explainSentence,
  fetchNarrationAudio,
  generateBookGuideApi,
  lookupWordMeaning,
  speakAmericanFallback,
} from './lib/apiClient';
import {
  calculateProgressPercent,
  extractHardCandidateWords,
  generateSafeId,
  getTodayDateKey,
  normalizeWord,
} from './utils/readerMath';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SignedOutLanding } from './components/SignedOutLanding';
import { HomeView } from './components/HomeView';
import { LibraryPanel } from './components/LibraryPanel';
import { PdfReader } from './components/PdfReader';
import {
  SentenceExplainerSheet,
  WordMeaningPopover,
} from './components/MeaningPopover';
import { WordsPanel } from './components/WordsPanel';
import {
  NotesPanel,
  OfflineStoragePanel,
  ReadingLogPanel,
} from './components/NotesLogsPanels';
import { GuidePanel } from './components/GuidePanel';
import { LiveTranslatePanel } from './components/LiveTranslatePanel';
import { useOnlineStatus } from './components/usePWAInstall';

const DEFAULT_PREFS: UserPreferences = {
  paperTextureEnabled: true,
  narrationSpeed: 1.0,
  narrationVoice: 'Kore',
};

function BoiPoraApp() {
  const isOnline = useOnlineStatus();

  // Auth & workspace entry state
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [useLocalMode, setUseLocalMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  });
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [showBasicFallback, setShowBasicFallback] = useState(false);

  // Core data state
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [activePdfBlob, setActivePdfBlob] = useState<Blob | null>(null);
  const [notesByBook, setNotesByBook] = useState<Record<string, BookNote[]>>({});
  const [wordsByBook, setWordsByBook] = useState<Record<string, SavedWord[]>>({});
  const [logsByBook, setLogsByBook] = useState<Record<string, ReadingLog[]>>({});
  const [guidesByBook, setGuidesByBook] = useState<Record<string, BookGuide>>({});
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFS);
  const [hydrated, setHydrated] = useState(false);

  // UI view state
  const [view, setView] = useState<'home' | 'reader'>('home');
  const [activePanel, setActivePanel] = useState<ActivePanel>('none');
  const [latestPageText, setLatestPageText] = useState('');

  // Instant Word Popover state
  const [wordPopover, setWordPopover] = useState<{
    word: string;
    sentence: string;
    result: DictionaryWordResult | null;
    loading: boolean;
    error: string | null;
  } | null>(null);
  const [isSpeakingWord, setIsSpeakingWord] = useState(false);
  const wordAudioRef = useRef<HTMLAudioElement | null>(null);
  const wordAudioUrlRef = useRef<string | null>(null);

  // Sentence Explainer state
  const [sentenceSheet, setSentenceSheet] = useState<{
    sentence: string;
    result: SentenceExplainResult | null;
    loading: boolean;
    error: string | null;
  } | null>(null);

  // Guide generation state
  const [isGeneratingGuide, setIsGeneratingGuide] = useState(false);
  const [guideError, setGuideError] = useState<string | null>(null);

  // Transient subtle toast
  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((msg: string, durationMs = 2800) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, durationMs);
  }, []);

  const ownerId = user?.uid || 'local';
  const activeBook = useMemo(
    () => books.find((b) => b.id === activeBookId) || null,
    [books, activeBookId]
  );
  const activeNotes = activeBookId ? notesByBook[activeBookId] || [] : [];
  const activeWords = activeBookId ? wordsByBook[activeBookId] || [] : [];
  const activeLogs = activeBookId ? logsByBook[activeBookId] || [] : [];
  const activeGuide = activeBookId ? guidesByBook[activeBookId] || null : null;

  // Persist local IndexedDB snapshot for instant offline launch
  useEffect(() => {
    if (!hydrated) return;
    const key = user?.uid || 'default';
    void saveLocalSnapshot(
      {
        books,
        notesByBook,
        wordsByBook,
        logsByBook,
        guidesByBook,
        preferences: { ...preferences, lastActiveBookId: activeBookId || undefined },
      },
      key
    );
  }, [
    hydrated,
    user?.uid,
    books,
    notesByBook,
    wordsByBook,
    logsByBook,
    guidesByBook,
    preferences,
    activeBookId,
  ]);

  // Hydrate library from IndexedDB (and cloud when signed in)
  const hydrateForAccount = useCallback(async (signedInUser: User | null) => {
    const key = signedInUser?.uid || 'default';
    const localSnap = await loadLocalSnapshot(key);

    if (localSnap) {
      const checkedBooks = await Promise.all(
        localSnap.books.map(async (b) => ({
          ...b,
          cachedLocally: await hasCachedPdf(b.id),
        }))
      );
      setBooks(checkedBooks);
      setNotesByBook(localSnap.notesByBook || {});
      setWordsByBook(localSnap.wordsByBook || {});
      setLogsByBook(localSnap.logsByBook || {});
      setGuidesByBook(localSnap.guidesByBook || {});
      setPreferences(localSnap.preferences || DEFAULT_PREFS);
      const nextActive =
        checkedBooks.find((b) => b.id === localSnap.preferences?.lastActiveBookId)?.id ||
        checkedBooks[0]?.id ||
        null;
      setActiveBookId(nextActive);
    } else {
      setBooks([]);
      setNotesByBook({});
      setWordsByBook({});
      setLogsByBook({});
      setGuidesByBook({});
      setActiveBookId(null);
    }

    if (signedInUser && navigator.onLine) {
      try {
        const [cloudPrefs, cloudBooks] = await Promise.all([
          loadUserPreferences(signedInUser.uid),
          loadCloudBooks(signedInUser.uid),
        ]);
        if (cloudPrefs) {
          setPreferences(cloudPrefs);
        }
        const mergedBooks = await Promise.all(
          cloudBooks.map(async (cb) => ({
            ...cb,
            cachedLocally: await hasCachedPdf(cb.id),
          }))
        );
        if (mergedBooks.length > 0 || !localSnap || localSnap.books.length === 0) {
          setBooks(mergedBooks);
          const nextActive =
            mergedBooks.find((b) => b.id === cloudPrefs?.lastActiveBookId)?.id ||
            mergedBooks[0]?.id ||
            null;
          setActiveBookId(nextActive);
        }
      } catch (err) {
        console.error('Cloud hydrate warning:', err);
      }
    }

    setHydrated(true);
  }, []);

  // Boot Firebase auth & connection check
  useEffect(() => {
    void testConnection();
    const unsub = initAuth(
      (signedInUser, token) => {
        setUser(signedInUser);
        setAccessToken(token);
        setIsCheckingAuth(false);
        void hydrateForAccount(signedInUser);
      },
      () => {
        setUser(null);
        setAccessToken(null);
        setIsCheckingAuth(false);
        void hydrateForAccount(null);
      }
    );
    return unsub;
  }, [hydrateForAccount]);

  // Load active book's cached PDF blob and per-book cloud records
  useEffect(() => {
    let cancelled = false;
    const loadActive = async () => {
      if (!activeBookId) {
        setActivePdfBlob(null);
        return;
      }
      const blob = await getCachedPdfBlob(activeBookId);
      if (!cancelled) {
        setActivePdfBlob(blob);
      }

      if (user && navigator.onLine) {
        try {
          const [cNotes, cWords, cLogs, cGuide] = await Promise.all([
            loadCloudNotes(user.uid, activeBookId),
            loadCloudWords(user.uid, activeBookId),
            loadCloudLogs(user.uid, activeBookId),
            loadCloudGuide(user.uid, activeBookId),
          ]);
          if (cancelled) return;
          if (cNotes.length > 0) setNotesByBook((p) => ({ ...p, [activeBookId]: cNotes }));
          if (cWords.length > 0) setWordsByBook((p) => ({ ...p, [activeBookId]: cWords }));
          if (cLogs.length > 0) setLogsByBook((p) => ({ ...p, [activeBookId]: cLogs }));
          if (cGuide) setGuidesByBook((p) => ({ ...p, [activeBookId]: cGuide }));
        } catch (err) {
          console.error('Book sync warning:', err);
        }
      }
    };
    void loadActive();
    return () => {
      cancelled = true;
    };
  }, [activeBookId, user]);

  // Track active reading minutes into daily reading log
  useEffect(() => {
    if (view !== 'reader' || !activeBookId) return;
    const timer = window.setInterval(() => {
      const today = getTodayDateKey();
      setLogsByBook((prev) => {
        const list = prev[activeBookId] || [];
        const existing = list.find((l) => l.date === today);
        const updated: ReadingLog = existing
          ? {
              ...existing,
              minutesRead: existing.minutesRead + 1,
              updatedAt: new Date().toISOString(),
            }
          : {
              id: today,
              ownerId,
              bookId: activeBookId,
              date: today,
              pagesRead: 0,
              minutesRead: 1,
              lastPage: activeBook?.currentPage || 1,
              updatedAt: new Date().toISOString(),
            };
        if (user && navigator.onLine) {
          void upsertCloudLog(user.uid, updated).catch(() => undefined);
        }
        return {
          ...prev,
          [activeBookId]: [updated, ...list.filter((l) => l.date !== today)],
        };
      });
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [view, activeBookId, ownerId, user, activeBook?.currentPage]);

  // Auth actions
  const handleSignIn = async (includeDriveScope = true) => {
    setIsSigningIn(true);
    setAuthNotice(null);
    setShowBasicFallback(false);
    try {
      const result = await googleSignIn(includeDriveScope);
      setUser(result.user);
      setAccessToken(result.accessToken);
      setUseLocalMode(false);
      await hydrateForAccount(result.user);
    } catch (err) {
      console.error('Google Sign-In failed:', err);
      const parsed = formatAuthError(err);
      setAuthNotice(parsed.message);
      setShowBasicFallback(includeDriveScope && parsed.canTryBasic);
      if (user || useLocalMode) {
        showToast(parsed.message, 6000);
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleConnectDrive = async () => {
    setIsSigningIn(true);
    try {
      const result = await connectGoogleDrive();
      setUser(result.user);
      setAccessToken(result.accessToken);
      showToast('Google Drive connected');
    } catch (err) {
      console.error('Google Drive connection failed:', err);
      const parsed = formatAuthError(err);
      showToast(parsed.message, 6000);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setAccessToken(null);
    setUseLocalMode(false);
    setView('home');
    setActivePanel('none');
  };

  // Add PDF from Device
  const handleAddDevicePdf = async (file: File, title: string, author: string) => {
    const id = generateSafeId('book');
    const now = new Date().toISOString();
    await cachePdfBlob(id, file, file.name);
    const record: BookRecord = {
      id,
      ownerId,
      title,
      author,
      sourceType: 'device',
      fileName: file.name,
      fileSize: file.size,
      totalPages: 1,
      currentPage: 1,
      progressPercent: 0,
      cachedLocally: true,
      createdAt: now,
      updatedAt: now,
    };
    setBooks((prev) => [record, ...prev]);
    setActiveBookId(id);
    setActivePdfBlob(file);
    setActivePanel('none');
    setView('reader');
    showToast('Cached on device for offline reading');

    if (user && navigator.onLine) {
      await createCloudBook(user.uid, record).catch(() => undefined);
      await saveUserPreferences(
        user.uid,
        { ...preferences, lastActiveBookId: id },
        user.displayName,
        user.email
      ).catch(() => undefined);
    }
  };

  // Add PDF from Google Drive
  const handleAddDrivePdf = async (
    blob: Blob,
    driveFile: DrivePdfFile,
    title: string,
    author: string
  ) => {
    const id = generateSafeId('book');
    const now = new Date().toISOString();
    await cachePdfBlob(id, blob, driveFile.name);
    const record: BookRecord = {
      id,
      ownerId,
      title,
      author,
      sourceType: 'drive',
      driveFileId: driveFile.id,
      fileName: driveFile.name,
      fileSize: blob.size,
      totalPages: 1,
      currentPage: 1,
      progressPercent: 0,
      cachedLocally: true,
      createdAt: now,
      updatedAt: now,
    };
    setBooks((prev) => [record, ...prev]);
    setActiveBookId(id);
    setActivePdfBlob(blob);
    setActivePanel('none');
    setView('reader');
    showToast('Downloaded from Drive & cached offline');

    if (user && navigator.onLine) {
      await createCloudBook(user.uid, record).catch(() => undefined);
      await saveUserPreferences(
        user.uid,
        { ...preferences, lastActiveBookId: id },
        user.displayName,
        user.email
      ).catch(() => undefined);
    }
  };

  // Edit Title / Author
  const handleUpdateBookMeta = async (bookId: string, title: string, author: string) => {
    const now = new Date().toISOString();
    setBooks((prev) =>
      prev.map((b) => (b.id === bookId ? { ...b, title, author, updatedAt: now } : b))
    );
    if (user && navigator.onLine) {
      await updateCloudBook(user.uid, bookId, { title, author }).catch(() => undefined);
    }
  };

  // Delete Book
  const handleDeleteBook = async (bookId: string) => {
    await deleteCachedPdf(bookId);
    setBooks((prev) => {
      const next = prev.filter((b) => b.id !== bookId);
      if (activeBookId === bookId) {
        setActiveBookId(next[0]?.id || null);
        setView('home');
      }
      return next;
    });
    if (user && navigator.onLine) {
      await deleteCloudBook(user.uid, bookId).catch(() => undefined);
    }
    showToast('Book removed');
  };

  // Debounced page progress + daily reading log update
  const progressTimerRef = useRef<number | null>(null);
  const lastLoggedPageRef = useRef<{ bookId: string; page: number } | null>(null);

  const handlePageChange = useCallback(
    (newPage: number, totalPages: number) => {
      if (!activeBookId) return;
      const pct = calculateProgressPercent(newPage, totalPages);
      const now = new Date().toISOString();

      setBooks((prev) =>
        prev.map((b) =>
          b.id === activeBookId
            ? {
                ...b,
                currentPage: newPage,
                totalPages,
                progressPercent: pct,
                lastReadAt: now,
                updatedAt: now,
              }
            : b
        )
      );

      // Update today's reading log when advancing pages
      const prevLogged = lastLoggedPageRef.current;
      const advanced =
        prevLogged && prevLogged.bookId === activeBookId && newPage !== prevLogged.page;
      lastLoggedPageRef.current = { bookId: activeBookId, page: newPage };

      if (advanced) {
        const today = getTodayDateKey();
        setLogsByBook((prev) => {
          const list = prev[activeBookId] || [];
          const existing = list.find((l) => l.date === today);
          const updated: ReadingLog = existing
            ? {
                ...existing,
                pagesRead: existing.pagesRead + 1,
                lastPage: newPage,
                updatedAt: now,
              }
            : {
                id: today,
                ownerId,
                bookId: activeBookId,
                date: today,
                pagesRead: 1,
                minutesRead: 0,
                lastPage: newPage,
                updatedAt: now,
              };
          if (user && navigator.onLine) {
            void upsertCloudLog(user.uid, updated).catch(() => undefined);
          }
          return {
            ...prev,
            [activeBookId]: [updated, ...list.filter((l) => l.date !== today)],
          };
        });
      }

      if (user && navigator.onLine) {
        if (progressTimerRef.current) window.clearTimeout(progressTimerRef.current);
        progressTimerRef.current = window.setTimeout(() => {
          void updateCloudBook(user.uid, activeBookId, {
            currentPage: newPage,
            totalPages,
            progressPercent: pct,
            touchLastRead: true,
          }).catch(() => undefined);
        }, 1200);
      }
    },
    [activeBookId, ownerId, user]
  );

  // Instant Word Tap Lookup (opens popover immediately on click!)
  const handleWordTap = async (word: string, sentence: string) => {
    const norm = normalizeWord(word);
    if (!norm) return;

    // 1. Open popover INSTANTLY with optimistic word header
    setWordPopover({
      word,
      sentence,
      result: null,
      loading: true,
      error: null,
    });

    // 2. Immediately hydrate from offline cache if present
    const cached = await getCachedWordMeaning(norm);
    if (cached) {
      setWordPopover((prev) =>
        prev && normalizeWord(prev.word) === norm
          ? { ...prev, result: cached, loading: navigator.onLine && Boolean(sentence) }
          : prev
      );
    }

    // 3. Fetch contextual meaning (or keep offline cached result)
    try {
      const result = await lookupWordMeaning({
        word,
        sentence,
        bookTitle: activeBook?.title,
      });
      setWordPopover((prev) =>
        prev && normalizeWord(prev.word) === norm
          ? { ...prev, result, loading: false, error: null }
          : prev
      );
    } catch (err) {
      setWordPopover((prev) =>
        prev && normalizeWord(prev.word) === norm
          ? {
              ...prev,
              loading: false,
              error: cached ? null : err instanceof Error ? err.message : 'Lookup failed.',
            }
          : prev
      );
    }
  };

  // Sentence Explanation
  const handleExplainSentence = async (sentence: string) => {
    setWordPopover(null);
    setSentenceSheet({
      sentence,
      result: null,
      loading: true,
      error: null,
    });
    try {
      const result = await explainSentence({
        sentence,
        bookTitle: activeBook?.title,
      });
      setSentenceSheet((prev) =>
        prev && prev.sentence === sentence ? { ...prev, result, loading: false } : prev
      );
    } catch (err) {
      setSentenceSheet((prev) =>
        prev && prev.sentence === sentence
          ? {
              ...prev,
              loading: false,
              error: err instanceof Error ? err.message : 'Could not explain sentence.',
            }
          : prev
      );
    }
  };

  // Pronounce single word in natural American accent (cached offline!)
  const handlePronounceWord = async (word: string) => {
    setIsSpeakingWord(true);
    try {
      const { audioBase64, mimeType } = await fetchNarrationAudio({
        text: word,
        voice: preferences.narrationVoice,
        mode: 'word',
        label: word,
      });
      if (wordAudioUrlRef.current) URL.revokeObjectURL(wordAudioUrlRef.current);
      const url = base64ToBlobUrl(audioBase64, mimeType);
      wordAudioUrlRef.current = url;
      if (!wordAudioRef.current) wordAudioRef.current = new Audio();
      wordAudioRef.current.src = url;
      wordAudioRef.current.playbackRate = 1.0;
      await wordAudioRef.current.play();
    } catch {
      speakAmericanFallback(word, 0.95);
    } finally {
      setIsSpeakingWord(false);
    }
  };

  // Save Word from Popover
  const handleSaveWordFromPopover = async () => {
    if (!activeBookId || !wordPopover?.result) return;
    const r = wordPopover.result;
    const norm = normalizeWord(r.word);
    const existingList = wordsByBook[activeBookId] || [];
    if (existingList.some((w) => w.normalizedWord === norm)) {
      showToast('Already in My Words');
      return;
    }

    const now = new Date().toISOString();
    const saved: SavedWord = {
      id: generateSafeId('w'),
      ownerId,
      bookId: activeBookId,
      word: r.word,
      normalizedWord: norm,
      banglaMeaning: r.banglaMeaning,
      simpleEnglishMeaning: r.simpleEnglishMeaning,
      contextualMeaning: r.contextualMeaning,
      partOfSpeech: r.partOfSpeech,
      phonetic: r.phonetic,
      exampleSentence: wordPopover.sentence,
      pageNumber: activeBook?.currentPage || 1,
      masteryLevel: 0,
      reviewCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    setWordsByBook((prev) => ({ ...prev, [activeBookId]: [saved, ...existingList] }));
    showToast(`Saved “${r.word}”`);
    if (user && navigator.onLine) {
      await saveCloudWord(user.uid, saved).catch(() => undefined);
    }
  };

  const handleSaveHardWordFromGuide = async (hw: GuideHardWord) => {
    if (!activeBookId) return;
    const norm = normalizeWord(hw.word);
    const existingList = wordsByBook[activeBookId] || [];
    if (existingList.some((w) => w.normalizedWord === norm)) {
      showToast('Already in My Words');
      return;
    }
    const now = new Date().toISOString();
    const saved: SavedWord = {
      id: generateSafeId('w'),
      ownerId,
      bookId: activeBookId,
      word: hw.word,
      normalizedWord: norm,
      banglaMeaning: hw.banglaMeaning,
      simpleEnglishMeaning: hw.simpleEnglish,
      partOfSpeech: hw.partOfSpeech,
      pageNumber: activeBook?.currentPage || 1,
      masteryLevel: 0,
      reviewCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    setWordsByBook((prev) => ({ ...prev, [activeBookId]: [saved, ...existingList] }));
    showToast(`Saved “${hw.word}”`);
    if (user && navigator.onLine) {
      await saveCloudWord(user.uid, saved).catch(() => undefined);
    }
  };

  const handleReviewWord = (wordId: string, delta: number) => {
    if (!activeBookId) return;
    setWordsByBook((prev) => {
      const list = prev[activeBookId] || [];
      const next = list.map((w) => {
        if (w.id !== wordId) return w;
        const masteryLevel = Math.max(0, Math.min(5, w.masteryLevel + delta));
        const reviewCount = w.reviewCount + 1;
        if (user && navigator.onLine) {
          void updateCloudWordMastery(user.uid, activeBookId, wordId, masteryLevel, reviewCount).catch(
            () => undefined
          );
        }
        return { ...w, masteryLevel, reviewCount, updatedAt: new Date().toISOString() };
      });
      return { ...prev, [activeBookId]: next };
    });
  };

  const handleDeleteWord = async (wordId: string) => {
    if (!activeBookId) return;
    setWordsByBook((prev) => ({
      ...prev,
      [activeBookId]: (prev[activeBookId] || []).filter((w) => w.id !== wordId),
    }));
    if (user && navigator.onLine) {
      await deleteCloudWord(user.uid, activeBookId, wordId).catch(() => undefined);
    }
  };

  // Notes
  const handleAddNote = async (content: string, pageNumber: number) => {
    if (!activeBookId) return;
    const now = new Date().toISOString();
    const note: BookNote = {
      id: generateSafeId('note'),
      ownerId,
      bookId: activeBookId,
      pageNumber,
      content,
      createdAt: now,
      updatedAt: now,
    };
    setNotesByBook((prev) => ({
      ...prev,
      [activeBookId]: [note, ...(prev[activeBookId] || [])],
    }));
    if (user && navigator.onLine) {
      await saveCloudNote(user.uid, note).catch(() => undefined);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!activeBookId) return;
    setNotesByBook((prev) => ({
      ...prev,
      [activeBookId]: (prev[activeBookId] || []).filter((n) => n.id !== noteId),
    }));
    if (user && navigator.onLine) {
      await deleteCloudNote(user.uid, activeBookId, noteId).catch(() => undefined);
    }
  };

  // Preferences sync
  const updatePrefs = (patch: Partial<UserPreferences>) => {
    setPreferences((prev) => {
      const next = { ...prev, ...patch };
      if (user && navigator.onLine) {
        void saveUserPreferences(
          user.uid,
          { ...next, lastActiveBookId: activeBookId || undefined },
          user.displayName,
          user.email
        ).catch(() => undefined);
      }
      return next;
    });
  };

  // Guide Generation
  const handleGenerateGuide = async () => {
    if (!activeBook) return;
    setIsGeneratingGuide(true);
    setGuideError(null);
    try {
      const candidates = extractHardCandidateWords(latestPageText, 20);
      const guide = await generateBookGuideApi({
        ownerId,
        bookId: activeBook.id,
        title: activeBook.title,
        author: activeBook.author,
        sampleWords: candidates,
        pageSnippet: latestPageText.slice(0, 1600),
      });
      setGuidesByBook((prev) => ({ ...prev, [activeBook.id]: guide }));
      if (user && navigator.onLine) {
        await saveCloudGuide(user.uid, guide).catch(() => undefined);
      }
    } catch (err) {
      setGuideError(err instanceof Error ? err.message : 'Could not generate reading guide.');
    } finally {
      setIsGeneratingGuide(false);
    }
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4EDE0] text-[#1F1A14]">
        <Loader2 className="w-6 h-6 animate-spin text-[#64584A]" />
      </div>
    );
  }

  // Signed-out gate unless user chose local offline PDF mode
  if (!user && !useLocalMode) {
    return (
      <SignedOutLanding
        onSignIn={() => void handleSignIn(true)}
        onSignInBasic={() => void handleSignIn(false)}
        onUseLocalOffline={() => setUseLocalMode(true)}
        isSigningIn={isSigningIn}
        notice={authNotice}
        showBasicFallback={showBasicFallback}
      />
    );
  }

  const isPopoverWordSaved = Boolean(
    wordPopover?.result &&
      activeWords.some((w) => w.normalizedWord === normalizeWord(wordPopover.result!.word))
  );

  return (
    <>
      {view === 'reader' && activeBook ? (
        <PdfReader
          book={activeBook}
          pdfBlob={activePdfBlob}
          paperTextureEnabled={preferences.paperTextureEnabled}
          narrationSpeed={preferences.narrationSpeed}
          narrationVoice={preferences.narrationVoice}
          onTogglePaperTexture={() =>
            updatePrefs({ paperTextureEnabled: !preferences.paperTextureEnabled })
          }
          onChangeNarrationSpeed={(speed) => updatePrefs({ narrationSpeed: speed })}
          onChangeNarrationVoice={(voice) => updatePrefs({ narrationVoice: voice })}
          onPageChange={handlePageChange}
          onPageTextReady={setLatestPageText}
          onWordTap={(w, s) => void handleWordTap(w, s)}
          onSentenceExplain={(s) => void handleExplainSentence(s)}
          onOpenPanel={setActivePanel}
          onBackHome={() => {
            setWordPopover(null);
            setView('home');
          }}
        />
      ) : (
        <HomeView
          activeBook={activeBook}
          paperTextureEnabled={preferences.paperTextureEnabled}
          isOfflineMode={!isOnline}
          userEmail={user?.email}
          onContinueReading={() => {
            if (activeBook) setView('reader');
          }}
          onOpenPanel={setActivePanel}
          onSignIn={() => void handleSignIn(true)}
          onSignOut={() => void handleSignOut()}
        />
      )}

      {/* Instant Word Meaning Popover */}
      {wordPopover && (
        <WordMeaningPopover
          word={wordPopover.word}
          sentence={wordPopover.sentence}
          result={wordPopover.result}
          loading={wordPopover.loading}
          error={wordPopover.error}
          isSaved={isPopoverWordSaved}
          isSpeaking={isSpeakingWord}
          onPronounce={(w) => void handlePronounceWord(w)}
          onSaveWord={() => void handleSaveWordFromPopover()}
          onExplainSentence={() => {
            const targetSentence = wordPopover.sentence || wordPopover.word;
            void handleExplainSentence(targetSentence);
          }}
          onClose={() => setWordPopover(null)}
        />
      )}

      {/* Full Sentence Explainer Sheet */}
      {sentenceSheet && (
        <SentenceExplainerSheet
          sentence={sentenceSheet.sentence}
          result={sentenceSheet.result}
          loading={sentenceSheet.loading}
          error={sentenceSheet.error}
          onClose={() => setSentenceSheet(null)}
        />
      )}

      {/* Library Panel */}
      {activePanel === 'library' && (
        <LibraryPanel
          books={books}
          activeBookId={activeBookId}
          accessToken={accessToken || getAccessToken()}
          isSignedIn={Boolean(user)}
          onClose={() => setActivePanel('none')}
          onSelectBook={(bookId, openReader) => {
            setActiveBookId(bookId);
            if (openReader) setView('reader');
          }}
          onAddDevicePdf={handleAddDevicePdf}
          onAddDrivePdf={handleAddDrivePdf}
          onUpdateBookMeta={handleUpdateBookMeta}
          onDeleteBook={handleDeleteBook}
          onRequestGoogleSignIn={() => void (user ? handleConnectDrive() : handleSignIn(true))}
        />
      )}

      {/* Saved Words, Flashcards & Quiz */}
      {activePanel === 'words' && activeBook && (
        <WordsPanel
          bookTitle={activeBook.title}
          words={activeWords}
          onClose={() => setActivePanel('none')}
          onPronounce={(w) => void handlePronounceWord(w)}
          onReviewWord={handleReviewWord}
          onDeleteWord={(id) => void handleDeleteWord(id)}
        />
      )}

      {/* Notes Panel */}
      {activePanel === 'notes' && activeBook && (
        <NotesPanel
          bookTitle={activeBook.title}
          currentPage={activeBook.currentPage}
          notes={activeNotes}
          onAddNote={handleAddNote}
          onDeleteNote={handleDeleteNote}
          onClose={() => setActivePanel('none')}
        />
      )}

      {/* Daily Reading Log Panel */}
      {activePanel === 'logs' && activeBook && (
        <ReadingLogPanel
          bookTitle={activeBook.title}
          logs={activeLogs}
          onClose={() => setActivePanel('none')}
        />
      )}

      {/* Spoiler-free Book Guide Panel */}
      {activePanel === 'guide' && activeBook && (
        <GuidePanel
          bookTitle={activeBook.title}
          bookAuthor={activeBook.author}
          guide={activeGuide}
          isGenerating={isGeneratingGuide}
          error={guideError}
          onGenerate={handleGenerateGuide}
          onSaveHardWord={(hw) => void handleSaveHardWordFromGuide(hw)}
          onClose={() => setActivePanel('none')}
        />
      )}

      {/* Live Speech-to-Speech Translation (gemini-4-live-translate) */}
      {activePanel === 'translate' && (
        <LiveTranslatePanel onClose={() => setActivePanel('none')} />
      )}

      {/* Offline Cache Manager */}
      {activePanel === 'offline' && (
        <OfflineStoragePanel onClose={() => setActivePanel('none')} />
      )}

      {/* Quiet Offline Banner */}
      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-4 left-4 z-40 glass-surface-strong px-3.5 py-2 rounded-full text-xs text-[#52473A] shadow-sm pointer-events-none"
        >
          Offline mode · Using cached data
        </div>
      )}

      {/* Quiet Toast */}
      {toast && (
        <div
          role="status"
          className="fixed top-5 left-1/2 -translate-x-1/2 z-[70] rounded-full glass-cta-dark px-5 py-2.5 text-xs font-medium pointer-events-none"
        >
          {toast}
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BoiPoraApp />
    </ErrorBoundary>
  );
}
