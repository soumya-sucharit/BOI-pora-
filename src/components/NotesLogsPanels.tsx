import React, { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import type { BookNote, ReadingLog } from '../types';
import {
  clearOfflineCaches,
  getOfflineStorageSummary,
  OfflineStorageSummary,
} from '../lib/offlineDb';
import { formatFileSize } from '../utils/readerMath';

interface NotesPanelProps {
  bookTitle: string;
  currentPage: number;
  notes: BookNote[];
  onAddNote: (content: string, pageNumber: number) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
  onClose: () => void;
}

export const NotesPanel: React.FC<NotesPanelProps> = ({
  bookTitle,
  currentPage,
  notes,
  onAddNote,
  onDeleteNote,
  onClose,
}) => {
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    setSaving(true);
    try {
      await onAddNote(draft.trim(), currentPage);
      setDraft('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1F1A14]/28 backdrop-blur-md p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Book Notes"
    >
      <div className="glass-surface-strong w-full sm:max-w-lg max-h-[85vh] rounded-t-[32px] sm:rounded-[30px] flex flex-col overflow-hidden">
        <div className="sm:hidden flex justify-center pt-2.5 pb-0.5">
          <div className="glass-grab-handle" />
        </div>
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#1F1A14]/8">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#1F1A14]">
              Notes
            </h2>
            <p className="text-xs text-[#64584A] mt-0.5 truncate max-w-[260px] tabular-nums">
              {bookTitle} · Page {currentPage}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notes"
            className="glass-btn min-h-[40px] min-w-[40px] rounded-full inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="px-6 pt-4 pb-3 border-b border-[#1F1A14]/8 space-y-2.5">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={3}
            placeholder={`Write a thought for page ${currentPage}...`}
            aria-label="Write a note"
            className="glass-input w-full rounded-2xl px-4 py-3 text-sm text-[#1F1A14] resize-none"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || !draft.trim()}
              className="glass-cta-dark min-h-[38px] px-5 rounded-full text-xs font-medium disabled:opacity-45 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Note'}
            </button>
          </div>
        </form>

        <div className="flex-1 overflow-y-auto quiet-scroll px-6 py-4 space-y-3">
          {notes.length === 0 ? (
            <p className="text-center text-sm text-[#64584A] py-8">
              No notes for this book yet.
            </p>
          ) : (
            notes.map((n) => (
              <div
                key={n.id}
                className="glass-inset rounded-2xl p-4 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-[11px] text-[#8C6A3B] tabular-nums mb-1">
                    Page {n.pageNumber}
                  </p>
                  <p className="text-sm text-[#1F1A14] leading-relaxed whitespace-pre-wrap">
                    {n.content}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onDeleteNote(n.id)}
                  aria-label="Delete note"
                  className="glass-btn min-h-[34px] min-w-[34px] rounded-full inline-flex items-center justify-center text-[#7A3E2E] shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

interface ReadingLogPanelProps {
  bookTitle: string;
  logs: ReadingLog[];
  onClose: () => void;
}

export const ReadingLogPanel: React.FC<ReadingLogPanelProps> = ({
  bookTitle,
  logs,
  onClose,
}) => {
  const totalPages = logs.reduce((sum, l) => sum + l.pagesRead, 0);
  const totalMinutes = logs.reduce((sum, l) => sum + l.minutesRead, 0);
  const maxPages = Math.max(1, ...logs.map((l) => l.pagesRead));

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1F1A14]/28 backdrop-blur-md p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Daily Reading Log"
    >
      <div className="glass-surface-strong w-full sm:max-w-lg max-h-[82vh] rounded-t-[32px] sm:rounded-[30px] flex flex-col overflow-hidden">
        <div className="sm:hidden flex justify-center pt-2.5 pb-0.5">
          <div className="glass-grab-handle" />
        </div>
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#1F1A14]/8">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#1F1A14]">
              Reading Log
            </h2>
            <p className="text-xs text-[#64584A] mt-0.5 truncate max-w-[260px]">{bookTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reading log"
            className="glass-btn min-h-[40px] min-w-[40px] rounded-full inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-4 grid grid-cols-3 gap-3 border-b border-[#1F1A14]/8 text-center">
          <div>
            <p className="font-display text-2xl font-medium tabular-nums text-[#1F1A14]">
              {logs.length}
            </p>
            <p className="text-[11px] text-[#64584A]">Days</p>
          </div>
          <div>
            <p className="font-display text-2xl font-medium tabular-nums text-[#1F1A14]">
              {totalPages}
            </p>
            <p className="text-[11px] text-[#64584A]">Pages read</p>
          </div>
          <div>
            <p className="font-display text-2xl font-medium tabular-nums text-[#1F1A14]">
              {totalMinutes}
            </p>
            <p className="text-[11px] text-[#64584A]">Minutes</p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto quiet-scroll px-6 py-4 space-y-3">
          {logs.length === 0 ? (
            <p className="text-center text-sm text-[#64584A] py-8">
              Turn pages to begin recording your daily reading log for this book.
            </p>
          ) : (
            logs.map((l) => (
              <div key={l.id} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-[#3A3026] tabular-nums">
                  <span className="font-medium">{l.date}</span>
                  <span className="text-[#64584A]">
                    {l.pagesRead} pages · {l.minutesRead} min · last p. {l.lastPage}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#1F1A14]/8 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#241E18]"
                    style={{ width: `${Math.max(4, (l.pagesRead / maxPages) * 100)}%` }}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

interface OfflineStoragePanelProps {
  onClose: () => void;
}

export const OfflineStoragePanel: React.FC<OfflineStoragePanelProps> = ({ onClose }) => {
  const [summary, setSummary] = useState<OfflineStorageSummary | null>(null);
  const [clearedMsg, setClearedMsg] = useState<string | null>(null);

  const refresh = async () => {
    const s = await getOfflineStorageSummary();
    setSummary(s);
  };

  useEffect(() => {
    void refresh();
  }, []);

  const handleClear = async (target: 'dictionary' | 'audio') => {
    await clearOfflineCaches({ [target]: true });
    setClearedMsg(target === 'audio' ? 'Downloaded audio cache cleared.' : 'Cached dictionary cleared.');
    await refresh();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1F1A14]/28 backdrop-blur-md p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Offline Storage"
    >
      <div className="glass-surface-strong w-full sm:max-w-md rounded-t-[32px] sm:rounded-[30px] overflow-hidden">
        <div className="sm:hidden flex justify-center pt-2.5 pb-0.5">
          <div className="glass-grab-handle" />
        </div>
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#1F1A14]/8">
          <div>
            <h2 className="font-display text-2xl font-medium text-[#1F1A14]">
              Offline Storage
            </h2>
            <p className="text-xs text-[#64584A] mt-0.5">
              Cached PDFs, dictionary & narration audio
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close offline storage"
            className="glass-btn min-h-[40px] min-w-[40px] rounded-full inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          {clearedMsg && (
            <p className="text-xs text-[#2E4F3E] bg-[#2E4F3E]/10 rounded-xl px-3 py-2">
              {clearedMsg}
            </p>
          )}
          <div className="space-y-3 text-sm tabular-nums">
            <div className="flex items-center justify-between py-2 border-b border-[#1F1A14]/8">
              <span className="text-[#52473A]">Cached PDF books</span>
              <span className="font-medium text-[#1F1A14]">
                {summary ? `${summary.pdfCount} · ${formatFileSize(summary.pdfBytes) || '0 KB'}` : '...'}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[#1F1A14]/8">
              <span className="text-[#52473A]">Offline dictionary entries</span>
              <span className="font-medium text-[#1F1A14]">
                {summary ? `${summary.dictionaryCount} words · ${summary.sentenceCount} sentences` : '...'}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[#1F1A14]/8">
              <span className="text-[#52473A]">Downloaded narration audio</span>
              <span className="font-medium text-[#1F1A14]">
                {summary ? `${summary.audioCount} clips · ${formatFileSize(summary.audioBytes) || '0 KB'}` : '...'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => void handleClear('dictionary')}
              className="flex-1 glass-btn min-h-[40px] rounded-full text-xs font-medium cursor-pointer"
            >
              Clear Dictionary
            </button>
            <button
              type="button"
              onClick={() => void handleClear('audio')}
              className="flex-1 glass-btn min-h-[40px] rounded-full text-xs font-medium cursor-pointer"
            >
              Clear Audio
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
