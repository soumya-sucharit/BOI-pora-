import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileText,
  Languages,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  StickyNote,
  Volume2,
  ZoomOut,
} from 'lucide-react';
import type { ActivePanel, BookRecord } from '../types';
import {
  clampPage,
  cleanDisplayWord,
  computeDoubleTapZoomTransform,
  extractSentenceAround,
  getEdgeTapDirection,
  normalizeWord,
} from '../utils/readerMath';
import {
  base64ToBlobUrl,
  fetchNarrationAudio,
  speakAmericanFallback,
} from '../lib/apiClient';

// Configure local offline PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

const PAPER_TEXTURE = '/src/assets/images/aged_paper_texture_1798633635866.jpg';
const SPEEDS = [0.75, 1.0, 1.25, 1.5, 1.75, 2.0];
const VOICES = [
  { id: 'Kore', label: 'Kore (Warm US)' },
  { id: 'Zephyr', label: 'Zephyr (Calm US)' },
  { id: 'Puck', label: 'Puck (Clear US)' },
  { id: 'Charon', label: 'Charon (Deep US)' },
  { id: 'Fenrir', label: 'Fenrir (Rich US)' },
];

interface WordHit {
  text: string;
  normalized: string;
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  fontSizePx: number;
}

interface PdfReaderProps {
  book: BookRecord;
  pdfBlob: Blob | null;
  paperTextureEnabled: boolean;
  narrationSpeed: number;
  narrationVoice: string;
  onTogglePaperTexture: () => void;
  onChangeNarrationSpeed: (speed: number) => void;
  onChangeNarrationVoice: (voice: string) => void;
  onPageChange: (newPage: number, totalPages: number) => void;
  onPageTextReady: (pageText: string) => void;
  onWordTap: (word: string, sentence: string) => void;
  onSentenceExplain: (sentence: string) => void;
  onOpenPanel: (panel: ActivePanel) => void;
  onBackHome: () => void;
}

export const PdfReader: React.FC<PdfReaderProps> = ({
  book,
  pdfBlob,
  paperTextureEnabled,
  narrationSpeed,
  narrationVoice,
  onTogglePaperTexture,
  onChangeNarrationSpeed,
  onChangeNarrationVoice,
  onPageChange,
  onPageTextReady,
  onWordTap,
  onSentenceExplain,
  onOpenPanel,
  onBackHome,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const flipCanvasRef = useRef<HTMLCanvasElement>(null);

  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [totalPages, setTotalPages] = useState<number>(book.totalPages || 1);
  const [currentPage, setCurrentPage] = useState<number>(book.currentPage || 1);
  const [loadingDoc, setLoadingDoc] = useState(true);
  const [renderingPage, setRenderingPage] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);

  const [pageSize, setPageSize] = useState<{ w: number; h: number }>({ w: 600, h: 800 });
  const [wordHits, setWordHits] = useState<WordHit[]>([]);
  const [pageText, setPageText] = useState('');

  // Flip animation state
  const [flipDirection, setFlipDirection] = useState<'next' | 'prev' | null>(null);
  const [flipSnapshotUrl, setFlipSnapshotUrl] = useState<string | null>(null);
  const flipTimerRef = useRef<number | null>(null);

  // Zoom & pan state
  const [zoom, setZoom] = useState({ scale: 1, translateX: 0, translateY: 0 });
  const pinchStartRef = useRef<{ dist: number; scale: number } | null>(null);
  const panStartRef = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const lastTapRef = useRef<{ t: number; x: number; y: number }>({ t: 0, x: 0, y: 0 });

  // Long press timer for word -> sentence explain
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);

  // HUD visibility & Fullscreen
  const [hudVisible, setHudVisible] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Audio Narration state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const [isNarrating, setIsNarrating] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [audioNote, setAudioNote] = useState<string | null>(null);
  const [showNarrationBar, setShowNarrationBar] = useState(false);
  const [usingFallbackSpeech, setUsingFallbackSpeech] = useState(false);

  const stopNarration = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsNarrating(false);
    setUsingFallbackSpeech(false);
  }, []);

  useEffect(() => {
    return () => {
      stopNarration();
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      if (flipTimerRef.current) window.clearTimeout(flipTimerRef.current);
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    };
  }, [stopNarration]);

  // Keep playback rate synced live
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = narrationSpeed;
    }
  }, [narrationSpeed]);

  // Sync fullscreen state
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Load PDF document from cached Blob
  useEffect(() => {
    let cancelled = false;
    let loadedTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    const load = async () => {
      if (!pdfBlob) {
        setDocError('This PDF is not cached on this device yet. Open Library to re-open or download it.');
        setLoadingDoc(false);
        return;
      }
      setLoadingDoc(true);
      setDocError(null);
      try {
        const buffer = await pdfBlob.arrayBuffer();
        loadedTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        const doc = await loadedTask.promise;
        if (cancelled) {
          return;
        }
        setPdfDoc(doc);
        setTotalPages(doc.numPages);
        const startPage = clampPage(book.currentPage || 1, doc.numPages);
        setCurrentPage(startPage);
        onPageChange(startPage, doc.numPages);
      } catch (err) {
        if (!cancelled) {
          setDocError(err instanceof Error ? err.message : 'Unable to open this PDF file.');
        }
      } finally {
        if (!cancelled) setLoadingDoc(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (loadedTask) {
        void loadedTask.destroy();
      }
    };
  }, [pdfBlob, book.id]);

  // Render active single page fitted cleanly in viewport
  const renderPage = useCallback(
    async (pageNum: number) => {
      if (!pdfDoc || !canvasRef.current || !containerRef.current) return;
      setRenderingPage(true);
      try {
        const page = await pdfDoc.getPage(pageNum);
        const rect = containerRef.current.getBoundingClientRect();
        const availW = Math.max(260, rect.width - (rect.width < 640 ? 12 : 48));
        const availH = Math.max(360, rect.height - (rect.width < 640 ? 110 : 120));

        const baseViewport = page.getViewport({ scale: 1 });
        const fitScale = Math.min(availW / baseViewport.width, availH / baseViewport.height);
        const viewport = page.getViewport({ scale: fitScale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, viewport.width, viewport.height);

        await page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        }).promise;

        setPageSize({ w: viewport.width, h: viewport.height });

        // Extract word-level hit boxes for instant tap lookup & sentence selection
        const textContent = await page.getTextContent();
        const hits: WordHit[] = [];
        const fullParts: string[] = [];

        for (const item of textContent.items) {
          if (!('str' in item) || !item.str || !item.str.trim()) continue;
          const str = item.str;
          fullParts.push(str);

          const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
          const fontHeight = Math.max(8, Math.hypot(tx[2], tx[3]) || Math.abs(tx[0]) || 12);
          const itemLeft = tx[4];
          const itemTop = tx[5] - fontHeight * 0.88;
          const itemWidth = Math.max(6, (item.width || 0) * fitScale);

          // Split text run into individual clickable word spans proportionally
          const totalLen = str.length;
          const wordRegex = /\S+/g;
          let match: RegExpExecArray | null;
          while ((match = wordRegex.exec(str)) !== null) {
            const rawToken = match[0];
            const norm = normalizeWord(rawToken);
            if (!norm) continue;
            const startRatio = match.index / totalLen;
            const lenRatio = rawToken.length / totalLen;
            hits.push({
              text: cleanDisplayWord(rawToken),
              normalized: norm,
              leftPct: ((itemLeft + itemWidth * startRatio) / viewport.width) * 100,
              topPct: (itemTop / viewport.height) * 100,
              widthPct: (Math.max(itemWidth * lenRatio, 6) / viewport.width) * 100,
              heightPct: ((fontHeight * 1.18) / viewport.height) * 100,
              fontSizePx: fontHeight,
            });
          }
        }

        const assembled = fullParts.join(' ').replace(/\s+/g, ' ').trim();
        setWordHits(hits);
        setPageText(assembled);
        onPageTextReady(assembled);
      } catch {
        // ignore transient render cancellations
      } finally {
        setRenderingPage(false);
      }
    },
    [pdfDoc, onPageTextReady]
  );

  useEffect(() => {
    void renderPage(currentPage);
  }, [currentPage, renderPage]);

  // Reflow single page cleanly on viewport resize
  useEffect(() => {
    let timer: number | null = null;
    const onResize = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void renderPage(currentPage);
      }, 140);
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (timer) window.clearTimeout(timer);
    };
  }, [currentPage, renderPage]);

  // Realistic 3D Page Turn
  const turnPage = useCallback(
    (direction: 'next' | 'prev') => {
      const nextPage = clampPage(currentPage + (direction === 'next' ? 1 : -1), totalPages);
      if (nextPage === currentPage) return;

      stopNarration();
      setZoom({ scale: 1, translateX: 0, translateY: 0 });

      // Snapshot current canvas for realistic 3D turning leaf
      if (canvasRef.current) {
        try {
          setFlipSnapshotUrl(canvasRef.current.toDataURL('image/jpeg', 0.86));
        } catch {
          setFlipSnapshotUrl(null);
        }
      }
      setFlipDirection(direction);
      setCurrentPage(nextPage);
      onPageChange(nextPage, totalPages);

      if (flipTimerRef.current) window.clearTimeout(flipTimerRef.current);
      flipTimerRef.current = window.setTimeout(() => {
        setFlipDirection(null);
        setFlipSnapshotUrl(null);
      }, 460);
    },
    [currentPage, totalPages, onPageChange, stopNarration]
  );

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        turnPage('next');
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        turnPage('prev');
      } else if (e.key === 'Escape' && zoom.scale > 1) {
        setZoom({ scale: 1, translateX: 0, translateY: 0 });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [turnPage, zoom.scale]);

  // Selection -> explain sentence button
  const [selectedSentence, setSelectedSentence] = useState<string>('');
  useEffect(() => {
    const handleSelectionChange = () => {
      const sel = window.getSelection()?.toString().trim() || '';
      if (sel.length >= 12 && sel.includes(' ')) {
        setSelectedSentence(sel.slice(0, 900));
      } else if (!sel) {
        setSelectedSentence('');
      }
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, []);

  // Touch pinch zoom + swipe page turn
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartRef.current = { dist: Math.hypot(dx, dy), scale: zoom.scale };
      swipeStartRef.current = null;
      return;
    }
    if (e.touches.length === 1) {
      const t = e.touches[0];
      if (zoom.scale > 1.08) {
        panStartRef.current = { x: t.clientX, y: t.clientY, tx: zoom.translateX, ty: zoom.translateY };
      } else {
        swipeStartRef.current = { x: t.clientX, y: t.clientY, t: Date.now() };
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / Math.max(10, pinchStartRef.current.dist);
      const nextScale = Math.max(1, Math.min(3.5, pinchStartRef.current.scale * ratio));
      setZoom((prev) => ({
        scale: nextScale,
        translateX: nextScale === 1 ? 0 : prev.translateX,
        translateY: nextScale === 1 ? 0 : prev.translateY,
      }));
      return;
    }
    if (e.touches.length === 1 && panStartRef.current && zoom.scale > 1.08) {
      const t = e.touches[0];
      const maxTx = (pageSize.w * (zoom.scale - 1)) / 2;
      const maxTy = (pageSize.h * (zoom.scale - 1)) / 2;
      const nextTx = Math.max(-maxTx, Math.min(maxTx, panStartRef.current.tx + (t.clientX - panStartRef.current.x)));
      const nextTy = Math.max(-maxTy, Math.min(maxTy, panStartRef.current.ty + (t.clientY - panStartRef.current.y)));
      setZoom((prev) => ({ ...prev, translateX: nextTx, translateY: nextTy }));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    pinchStartRef.current = null;
    panStartRef.current = null;
    if (swipeStartRef.current && e.changedTouches.length === 1 && zoom.scale <= 1.08) {
      const end = e.changedTouches[0];
      const dx = end.clientX - swipeStartRef.current.x;
      const dy = end.clientY - swipeStartRef.current.y;
      const dt = Date.now() - swipeStartRef.current.t;
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4 && dt < 650) {
        turnPage(dx < 0 ? 'next' : 'prev');
      }
    }
    swipeStartRef.current = null;
  };

  // Double-tap zoom on exact word or edge tap to turn page
  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (selectedSentence) return;
    const now = Date.now();
    const targetRect = stageRef.current?.getBoundingClientRect();
    if (!targetRect) return;
    const localX = e.clientX - targetRect.left;
    const localY = e.clientY - targetRect.top;

    // Detect double-tap on exact point/word
    const dt = now - lastTapRef.current.t;
    const dist = Math.hypot(localX - lastTapRef.current.x, localY - lastTapRef.current.y);
    lastTapRef.current = { t: now, x: localX, y: localY };

    if (dt < 290 && dist < 32) {
      const next = computeDoubleTapZoomTransform(
        localX,
        localY,
        targetRect.width,
        targetRect.height,
        zoom.scale
      );
      setZoom(next);
      return;
    }

    // If user clicked directly on a word span, don't treat as page turn
    if ((e.target as HTMLElement).dataset.word) {
      return;
    }

    if (zoom.scale <= 1.08) {
      const dir = getEdgeTapDirection(e.clientX, window.innerWidth, 0.2);
      if (dir === 'next') {
        turnPage('next');
      } else if (dir === 'prev') {
        turnPage('prev');
      } else {
        setHudVisible((v) => !v);
      }
    } else {
      setHudVisible((v) => !v);
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be blocked in embedded iframe
    }
  };

  const handleToggleNarration = async () => {
    setShowNarrationBar(true);
    setAudioNote(null);

    if (isNarrating) {
      stopNarration();
      return;
    }

    if (!pageText) {
      setAudioNote('No selectable text found on this page.');
      return;
    }

    // Resume existing audio for same page if loaded
    if (audioRef.current && audioRef.current.src && audioRef.current.paused && audioRef.current.currentTime > 0 && !usingFallbackSpeech) {
      audioRef.current.playbackRate = narrationSpeed;
      await audioRef.current.play();
      setIsNarrating(true);
      return;
    }

    setIsLoadingAudio(true);
    try {
      const { audioBase64, mimeType, fromCache } = await fetchNarrationAudio({
        text: pageText,
        voice: narrationVoice,
        mode: 'page',
        label: `${book.title} · p.${currentPage}`,
      });
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      const url = base64ToBlobUrl(audioBase64, mimeType);
      audioUrlRef.current = url;
      if (!audioRef.current) audioRef.current = new Audio();
      const audio = audioRef.current;
      audio.src = url;
      audio.playbackRate = narrationSpeed;
      audio.onended = () => setIsNarrating(false);
      await audio.play();
      setIsNarrating(true);
      setUsingFallbackSpeech(false);
      setAudioNote(fromCache ? 'Playing offline cache' : 'Saved offline for this page');
    } catch {
      // Seamless offline fallback to American English device voice
      const ok = speakAmericanFallback(pageText, narrationSpeed);
      if (ok) {
        setIsNarrating(true);
        setUsingFallbackSpeech(true);
        setAudioNote('Using device US voice (offline)');
      } else {
        setAudioNote('Narration audio unavailable offline.');
      }
    } finally {
      setIsLoadingAudio(false);
    }
  };

  const progressPct = totalPages > 1 ? Math.round(((currentPage - 1) / (totalPages - 1)) * 100) : 100;

  return (
    <div
      ref={containerRef}
      className={`relative h-screen w-screen overflow-hidden select-none text-[#1F1A14] ${
        paperTextureEnabled ? 'bg-[#E9DFCD]' : 'bg-[#F7F3EC]'
      }`}
    >
      {/* Subtle seamless room backdrop when paper mode is on */}
      {paperTextureEnabled && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          <img
            src={PAPER_TEXTURE}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover scale-125 opacity-35 brightness-90"
          />
        </div>
      )}

      {/* Subtle clean reading surface */}
      <div
        className="relative z-10 h-full w-full flex items-center justify-center reader-perspective touch-none"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {loadingDoc ? (
          <div className="flex flex-col items-center gap-3 text-[#64584A]">
            <Loader2 className="w-6 h-6 animate-spin" />
            <span className="text-sm font-serif">Opening page...</span>
          </div>
        ) : docError ? (
          <div className="max-w-sm text-center px-6 py-8 glass-surface-strong rounded-3xl">
            <p className="font-display text-2xl font-medium mb-2">Unable to load PDF</p>
            <p className="text-sm text-[#64584A] mb-5">{docError}</p>
            <button
              type="button"
              onClick={onBackHome}
              className="glass-cta-dark min-h-[42px] px-6 rounded-full text-sm font-medium cursor-pointer"
            >
              Return Home
            </button>
          </div>
        ) : (
          <div
            ref={stageRef}
            onClick={handleStageClick}
            className={`relative transition-transform duration-200 ease-out ${
              flipDirection === 'next'
                ? 'page-reveal-next'
                : flipDirection === 'prev'
                ? 'page-reveal-prev'
                : ''
            }`}
            style={{
              width: `${pageSize.w}px`,
              height: `${pageSize.h}px`,
              transform: `translate3d(${zoom.translateX}px, ${zoom.translateY}px, 0) scale(${zoom.scale})`,
              transformOrigin: 'center center',
            }}
          >
            {/* Authentic aged paper sheet directly inside stage stacking context so mix-blend-multiply works */}
            {paperTextureEnabled && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden bg-[#F4EDE0] shadow-[0_16px_48px_rgba(31,26,20,0.10)]"
              >
                <img
                  src={PAPER_TEXTURE}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover scale-125 opacity-95"
                />
              </div>
            )}

            {/* Actual PDF single page — NO gray border, ink blends naturally into old paper texture */}
            <canvas
              ref={canvasRef}
              data-testid="pdf-page-canvas"
              className={`relative z-10 block w-full h-full ${
                paperTextureEnabled ? 'mix-blend-multiply' : 'shadow-[0_10px_40px_rgba(31,26,20,0.08)]'
              }`}
            />

            {/* Clickable & selectable word layer */}
            <div className="absolute inset-0 z-20 overflow-hidden" aria-label={`Page ${currentPage} text layer`}>
              {wordHits.map((hit, idx) => (
                <span
                  key={`${currentPage}-${idx}`}
                  data-word={hit.text}
                  role="button"
                  tabIndex={-1}
                  aria-label={hit.text}
                  className="pdf-word-span absolute leading-none"
                  style={{
                    left: `${hit.leftPct}%`,
                    top: `${hit.topPct}%`,
                    width: `${hit.widthPct}%`,
                    height: `${hit.heightPct}%`,
                    fontSize: `${hit.fontSizePx}px`,
                  }}
                  onPointerDown={() => {
                    longPressTriggeredRef.current = false;
                    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
                    longPressTimerRef.current = window.setTimeout(() => {
                      longPressTriggeredRef.current = true;
                      const sentence = extractSentenceAround(pageText, hit.text);
                      if (sentence) onSentenceExplain(sentence);
                    }, 480);
                  }}
                  onPointerUp={() => {
                    if (longPressTimerRef.current) {
                      window.clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                  }}
                  onPointerLeave={() => {
                    if (longPressTimerRef.current) {
                      window.clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                  }}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    if (longPressTriggeredRef.current) return;
                    const sel = window.getSelection()?.toString().trim();
                    if (sel && sel.includes(' ')) return;
                    const sentence = extractSentenceAround(pageText, hit.text);
                    onWordTap(hit.text, sentence);
                  }}
                  onDoubleClick={(ev) => {
                    ev.stopPropagation();
                    const rect = stageRef.current?.getBoundingClientRect();
                    if (!rect) return;
                    const next = computeDoubleTapZoomTransform(
                      ev.clientX - rect.left,
                      ev.clientY - rect.top,
                      rect.width,
                      rect.height,
                      zoom.scale
                    );
                    setZoom(next);
                  }}
                >
                  {hit.text}
                </span>
              ))}
            </div>

            {/* Realistic turning page leaf overlay */}
            {flipDirection && flipSnapshotUrl && (
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 z-30 overflow-hidden shadow-[0_18px_50px_rgba(31,26,20,0.22)] ${
                  paperTextureEnabled ? 'bg-[#F4EDE0]' : 'bg-white'
                } ${
                  flipDirection === 'next' ? 'page-flip-next-out' : 'page-flip-prev-out'
                }`}
              >
                {paperTextureEnabled && (
                  <img
                    src={PAPER_TEXTURE}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover scale-125 opacity-95"
                  />
                )}
                <img
                  src={flipSnapshotUrl}
                  alt=""
                  className={`relative z-10 w-full h-full object-fill ${
                    paperTextureEnabled ? 'mix-blend-multiply opacity-95' : ''
                  }`}
                />
                <canvas ref={flipCanvasRef} className="hidden" />
              </div>
            )}

            {renderingPage && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-transparent">
                <Loader2 className="w-5 h-5 animate-spin text-[#64584A]/60" />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Edge tap visual hint buttons (transparent minimal glass) */}
      {!loadingDoc && !docError && zoom.scale <= 1.08 && (
        <>
          <button
            type="button"
            onClick={() => turnPage('prev')}
            disabled={currentPage <= 1}
            aria-label="Previous page"
            className={`hidden sm:inline-flex fixed left-4 top-1/2 -translate-y-1/2 z-30 glass-btn min-h-[46px] min-w-[46px] rounded-full items-center justify-center disabled:opacity-0 cursor-pointer transition-opacity ${
              hudVisible ? 'opacity-70 hover:opacity-100' : 'opacity-0 hover:opacity-90'
            }`}
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => turnPage('next')}
            disabled={currentPage >= totalPages}
            aria-label="Next page"
            className={`hidden sm:inline-flex fixed right-4 top-1/2 -translate-y-1/2 z-30 glass-btn min-h-[46px] min-w-[46px] rounded-full items-center justify-center disabled:opacity-0 cursor-pointer transition-opacity ${
              hudVisible ? 'opacity-70 hover:opacity-100' : 'opacity-0 hover:opacity-90'
            }`}
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </>
      )}

      {/* Selected sentence floating explain action */}
      {selectedSentence && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40">
          <button
            type="button"
            onClick={() => {
              onSentenceExplain(selectedSentence);
              window.getSelection()?.removeAllRanges();
              setSelectedSentence('');
            }}
            className="glass-cta-dark min-h-[40px] px-5 rounded-full text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
          >
            <span>Explain sentence in English & Bangla</span>
          </button>
        </div>
      )}

      {/* Minimal transparent glass top bar */}
      <header
        className={`fixed top-0 inset-x-0 z-30 px-4 sm:px-6 pt-3 pb-2 flex items-center justify-between gap-2 transition-opacity duration-200 ${
          hudVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              stopNarration();
              onBackHome();
            }}
            aria-label="Back to home"
            className="glass-btn min-h-[40px] min-w-[40px] rounded-full inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="glass-surface px-3.5 py-2 rounded-full text-xs font-medium text-[#1F1A14] truncate max-w-[160px] sm:max-w-[260px]">
            {book.title}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {zoom.scale > 1.08 && (
            <button
              type="button"
              onClick={() => setZoom({ scale: 1, translateX: 0, translateY: 0 })}
              aria-label="Reset zoom"
              className="glass-btn min-h-[40px] px-3 rounded-full inline-flex items-center gap-1 text-xs font-medium cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
              <span className="tabular-nums">{zoom.scale.toFixed(1)}x</span>
            </button>
          )}

          <button
            type="button"
            onClick={onTogglePaperTexture}
            aria-label={paperTextureEnabled ? 'Turn off old paper texture' : 'Turn on old paper texture'}
            title={paperTextureEnabled ? 'Old paper: On' : 'Old paper: Off'}
            className={`min-h-[40px] px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs font-medium transition-all cursor-pointer ${
              paperTextureEnabled ? 'glass-cta-dark' : 'glass-btn'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Paper</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="hidden sm:inline-flex glass-btn min-h-[40px] min-w-[40px] rounded-full items-center justify-center cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Narration Drawer (Speed & Voice) */}
      {showNarrationBar && hudVisible && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-2rem)] max-w-md glass-surface-strong rounded-[26px] px-4 py-3.5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[#52473A]">
              <Volume2 className="w-3.5 h-3.5" />
              <span>American Narration</span>
              {audioNote && <span className="text-[#8C6A3B]">· {audioNote}</span>}
            </div>
            <button
              type="button"
              onClick={() => setShowNarrationBar(false)}
              className="text-xs text-[#64584A] hover:text-[#1F1A14] cursor-pointer"
            >
              Hide
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1">
              {SPEEDS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => onChangeNarrationSpeed(spd)}
                  className={`px-2 py-1 rounded-full text-[11px] font-medium tabular-nums cursor-pointer ${
                    Math.abs(narrationSpeed - spd) < 0.01
                      ? 'glass-cta-dark'
                      : 'text-[#52473A] hover:bg-white/50'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
            <select
              value={narrationVoice}
              onChange={(e) => {
                stopNarration();
                onChangeNarrationVoice(e.target.value);
              }}
              aria-label="Narration voice"
              className="glass-input rounded-full px-2.5 py-1 text-[11px] text-[#1F1A14] cursor-pointer"
            >
              {VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Apple Liquid Glass bottom controls */}
      <footer
        className={`fixed bottom-0 inset-x-0 z-30 px-3 sm:px-6 pb-3.5 pt-2 flex items-center justify-between gap-2 transition-opacity duration-200 ${
          hudVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="glass-dock px-3.5 py-2 rounded-full text-xs font-medium text-[#3A3026] tabular-nums whitespace-nowrap">
          {currentPage} / {totalPages} · {progressPct}%
        </div>

        <div className="glass-dock rounded-full p-1 flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => void handleToggleNarration()}
            aria-label={isNarrating ? 'Pause narration' : 'Play American narration'}
            className="glass-dock-item min-h-[38px] px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer"
          >
            {isLoadingAudio ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : isNarrating ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">{isNarrating ? 'Pause' : 'Listen'}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenPanel('words')}
            aria-label="Open saved words"
            className="glass-dock-item min-h-[38px] min-w-[38px] rounded-full inline-flex items-center justify-center cursor-pointer"
          >
            <Bookmark className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onOpenPanel('notes')}
            aria-label="Open book notes"
            className="glass-dock-item min-h-[38px] min-w-[38px] rounded-full inline-flex items-center justify-center cursor-pointer"
          >
            <StickyNote className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onOpenPanel('guide')}
            aria-label="Open book guide"
            className="glass-dock-item min-h-[38px] min-w-[38px] rounded-full inline-flex items-center justify-center cursor-pointer"
          >
            <Compass className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onOpenPanel('translate')}
            aria-label="Open live translation"
            className="glass-dock-item min-h-[38px] min-w-[38px] rounded-full inline-flex items-center justify-center cursor-pointer"
          >
            <Languages className="w-4 h-4" />
          </button>
        </div>
      </footer>
    </div>
  );
};
