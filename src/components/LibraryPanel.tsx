import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  FolderOpen,
  HardDrive,
  Loader2,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { BookRecord, DrivePdfFile } from '../types';
import { downloadDrivePdf, listDrivePdfs } from '../lib/drive';
import { buildTitleFromFileName, formatFileSize } from '../utils/readerMath';

interface LibraryPanelProps {
  books: BookRecord[];
  activeBookId: string | null;
  accessToken: string | null;
  isSignedIn: boolean;
  onClose: () => void;
  onSelectBook: (bookId: string, openReader?: boolean) => void;
  onAddDevicePdf: (file: File, title: string, author: string) => Promise<void>;
  onAddDrivePdf: (
    blob: Blob,
    driveFile: DrivePdfFile,
    title: string,
    author: string
  ) => Promise<void>;
  onUpdateBookMeta: (bookId: string, title: string, author: string) => Promise<void>;
  onDeleteBook: (bookId: string) => Promise<void>;
  onRequestGoogleSignIn: () => void;
}

export const LibraryPanel: React.FC<LibraryPanelProps> = ({
  books,
  activeBookId,
  accessToken,
  isSignedIn,
  onClose,
  onSelectBook,
  onAddDevicePdf,
  onAddDrivePdf,
  onUpdateBookMeta,
  onDeleteBook,
  onRequestGoogleSignIn,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<'books' | 'device' | 'drive'>('books');

  // Device upload metadata form
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newAuthor, setNewAuthor] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Google Drive state
  const [driveQuery, setDriveQuery] = useState('');
  const [driveFiles, setDriveFiles] = useState<DrivePdfFile[]>([]);
  const [isLoadingDrive, setIsLoadingDrive] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  // Inline edit state
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editAuthor, setEditAuthor] = useState('');

  // Confirm delete modal state
  const [confirmDeleteBook, setConfirmDeleteBook] = useState<BookRecord | null>(null);

  const fetchDrive = async (q = driveQuery) => {
    if (!accessToken) return;
    setIsLoadingDrive(true);
    setError(null);
    try {
      const files = await listDrivePdfs(accessToken, q);
      setDriveFiles(files);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Google Drive PDFs.');
    } finally {
      setIsLoadingDrive(false);
    }
  };

  useEffect(() => {
    if (tab === 'drive' && accessToken && driveFiles.length === 0) {
      void fetchDrive('');
    }
  }, [tab, accessToken]);

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('Please choose a valid PDF file.');
      return;
    }
    setError(null);
    setPendingFile(file);
    setNewTitle(buildTitleFromFileName(file.name));
    setNewAuthor('');
    setTab('device');
  };

  const handleConfirmDeviceAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingFile) {
      setError('Please choose a PDF file first.');
      return;
    }
    if (!newTitle.trim()) {
      setError('Book title is required.');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await onAddDevicePdf(pendingFile, newTitle.trim(), newAuthor.trim());
      setPendingFile(null);
      setNewTitle('');
      setNewAuthor('');
      setTab('books');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this PDF.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleImportFromDrive = async (file: DrivePdfFile) => {
    if (!accessToken) return;
    setDownloadingId(file.id);
    setError(null);
    try {
      const blob = await downloadDrivePdf(accessToken, file.id);
      await onAddDrivePdf(blob, file, buildTitleFromFileName(file.name), '');
      setTab('books');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not download PDF from Google Drive.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleStartEdit = (book: BookRecord) => {
    setEditingBookId(book.id);
    setEditTitle(book.title);
    setEditAuthor(book.author);
  };

  const handleSaveEdit = async (bookId: string) => {
    if (!editTitle.trim()) return;
    await onUpdateBookMeta(bookId, editTitle.trim(), editAuthor.trim());
    setEditingBookId(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1F1A14]/28 backdrop-blur-md p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Library"
    >
      <div className="glass-surface-strong w-full sm:max-w-2xl max-h-[88vh] rounded-t-[32px] sm:rounded-[30px] flex flex-col overflow-hidden">
        <div className="sm:hidden flex justify-center pt-2.5 pb-0.5">
          <div className="glass-grab-handle" />
        </div>
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#1F1A14]/8">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#1F1A14]">
              Library
            </h2>
            <p className="text-xs text-[#64584A] mt-0.5 tabular-nums">
              {books.length} {books.length === 1 ? 'book' : 'books'} in your reading space
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Library"
            className="glass-btn min-h-[40px] min-w-[40px] rounded-full inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented control rail (macOS / Apple Books style) */}
        <div className="px-6 pt-4 pb-2">
          <div className="glass-rail inline-flex items-center gap-0.5 p-1 rounded-full">
            <button
              type="button"
              onClick={() => {
                setTab('books');
                setError(null);
              }}
              className={`min-h-[34px] px-4 rounded-full text-xs font-medium transition-all whitespace-nowrap cursor-pointer ${
                tab === 'books'
                  ? 'glass-tab-active'
                  : 'text-[#64584A] hover:text-[#1F1A14]'
              }`}
            >
              My Books
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('device');
                setError(null);
              }}
              className={`min-h-[34px] px-4 rounded-full text-xs font-medium transition-all whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'device'
                  ? 'glass-tab-active'
                  : 'text-[#64584A] hover:text-[#1F1A14]'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>From Device</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('drive');
                setError(null);
              }}
              className={`min-h-[34px] px-4 rounded-full text-xs font-medium transition-all whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'drive'
                  ? 'glass-tab-active'
                  : 'text-[#64584A] hover:text-[#1F1A14]'
              }`}
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>Google Drive</span>
            </button>
          </div>
        </div>

        {/* Hidden file picker */}
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,.pdf"
          onChange={handleFilePicked}
          className="hidden"
          aria-label="Choose a PDF file from your device"
        />

        {/* Body */}
        <div className="flex-1 overflow-y-auto quiet-scroll px-6 py-4">
          {error && (
            <div
              role="alert"
              className="mb-4 rounded-2xl bg-[#7A3E2E]/10 border border-[#7A3E2E]/25 px-4 py-3 text-xs text-[#5C291B]"
            >
              {error}
            </div>
          )}

          {tab === 'books' && (
            <div className="space-y-3">
              {books.length === 0 ? (
                <div className="text-center py-12 px-4">
                  <p className="font-display text-2xl text-[#1F1A14] mb-2">No books yet</p>
                  <p className="text-sm text-[#64584A] mb-6 max-w-sm mx-auto">
                    Choose a PDF from your device or Google Drive. It will be cached locally so you can read offline anytime.
                  </p>
                  <div className="flex items-center justify-center gap-3 flex-wrap">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="glass-cta-dark min-h-[44px] px-6 rounded-full text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
                    >
                      <FolderOpen className="w-4 h-4" />
                      <span>Add from Device</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('drive')}
                      className="glass-btn min-h-[44px] px-6 rounded-full text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Cloud className="w-4 h-4" />
                      <span>From Google Drive</span>
                    </button>
                  </div>
                </div>
              ) : (
                books.map((book) => {
                  const isActive = book.id === activeBookId;
                  const isEditing = editingBookId === book.id;

                  return (
                    <div
                      key={book.id}
                      className={`glass-inset rounded-2xl p-4 transition-all ${
                        isActive
                          ? 'ring-1 ring-[#241E18]/20'
                          : 'hover:bg-white/40'
                      }`}
                    >
                      {isEditing ? (
                        <div className="space-y-3">
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            placeholder="Book title"
                            aria-label="Edit book title"
                            className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm text-[#1F1A14]"
                          />
                          <input
                            type="text"
                            value={editAuthor}
                            onChange={(e) => setEditAuthor(e.target.value)}
                            placeholder="Author name"
                            aria-label="Edit book author"
                            className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm text-[#1F1A14]"
                          />
                          <div className="flex items-center gap-2 justify-end">
                            <button
                              type="button"
                              onClick={() => setEditingBookId(null)}
                              className="glass-btn min-h-[36px] px-4 rounded-full text-xs font-medium cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSaveEdit(book.id)}
                              className="glass-cta-dark min-h-[36px] px-4 rounded-full text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Save</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectBook(book.id, true);
                              onClose();
                            }}
                            className="flex-1 text-left cursor-pointer min-w-0"
                          >
                            <h3 className="font-display text-xl font-medium text-[#1F1A14] leading-snug truncate">
                              {book.title}
                            </h3>
                            <div className="flex items-center gap-2 text-xs text-[#64584A] mt-1 flex-wrap tabular-nums">
                              <span>{book.author || 'Unknown author'}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                p. {book.currentPage}/{book.totalPages} ({Math.round(book.progressPercent)}%)
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <HardDrive className="w-3 h-3" />
                                {book.cachedLocally ? 'Cached' : book.sourceType === 'drive' ? 'Drive' : 'Device'}
                              </span>
                            </div>
                            <div className="h-[2px] w-full max-w-[200px] rounded-full bg-[#1F1A14]/10 mt-3 overflow-hidden">
                              <div
                                className="h-full bg-[#241E18]"
                                style={{ width: `${Math.max(2, Math.min(100, book.progressPercent))}%` }}
                              />
                            </div>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStartEdit(book)}
                              aria-label={`Edit details for ${book.title}`}
                              className="glass-btn min-h-[36px] min-w-[36px] rounded-full inline-flex items-center justify-center cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteBook(book)}
                              aria-label={`Delete ${book.title}`}
                              className="glass-btn min-h-[36px] min-w-[36px] rounded-full inline-flex items-center justify-center text-[#7A3E2E] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'device' && (
            <form onSubmit={(e) => void handleConfirmDeviceAdd(e)} className="space-y-4 py-2">
              <div className="glass-inset rounded-2xl border-dashed border-[#1F1A14]/20 p-6 text-center">
                {pendingFile ? (
                  <div>
                    <p className="text-sm font-medium text-[#1F1A14] truncate">{pendingFile.name}</p>
                    <p className="text-xs text-[#64584A] mt-1 tabular-nums">
                      {formatFileSize(pendingFile.size)}
                    </p>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="mt-3 text-xs underline underline-offset-4 text-[#64584A] hover:text-[#1F1A14] cursor-pointer"
                    >
                      Choose a different PDF
                    </button>
                  </div>
                ) : (
                  <div>
                    <p className="text-sm text-[#52473A] mb-3">
                      Select a PDF file stored on your phone, tablet, or computer.
                    </p>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="glass-cta-dark min-h-[44px] px-6 rounded-full text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
                    >
                      <FolderOpen className="w-4 h-4" />
                      <span>Browse PDF File</span>
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="book-title-input" className="block text-xs font-medium text-[#52473A] mb-1.5">
                  Title
                </label>
                <input
                  id="book-title-input"
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Enter book title"
                  className="glass-input w-full rounded-xl px-4 py-3 text-sm text-[#1F1A14]"
                />
              </div>

              <div>
                <label htmlFor="book-author-input" className="block text-xs font-medium text-[#52473A] mb-1.5">
                  Author
                </label>
                <input
                  id="book-author-input"
                  type="text"
                  value={newAuthor}
                  onChange={(e) => setNewAuthor(e.target.value)}
                  placeholder="Enter author name (optional)"
                  className="glass-input w-full rounded-xl px-4 py-3 text-sm text-[#1F1A14]"
                />
              </div>

              <button
                type="submit"
                disabled={isSaving || !pendingFile}
                className="glass-cta-dark w-full min-h-[48px] rounded-full text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
              >
                {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isSaving ? 'Caching PDF locally...' : 'Add & Open Book'}</span>
              </button>
            </form>
          )}

          {tab === 'drive' && (
            <div className="space-y-4 py-2">
              {!isSignedIn || !accessToken ? (
                <div className="text-center py-10 px-4">
                  <Cloud className="w-8 h-8 text-[#64584A] mx-auto mb-3" />
                  <h3 className="font-display text-2xl text-[#1F1A14] mb-2">
                    Connect Google Drive
                  </h3>
                  <p className="text-sm text-[#64584A] max-w-sm mx-auto mb-6">
                    Sign in with Google to browse PDF books from your Drive and cache them directly on your device for offline reading.
                  </p>
                  <button
                    type="button"
                    onClick={onRequestGoogleSignIn}
                    className="glass-cta-dark min-h-[46px] px-7 rounded-full text-sm font-medium cursor-pointer"
                  >
                    Sign in with Google
                  </button>
                </div>
              ) : (
                <>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void fetchDrive(driveQuery);
                    }}
                    className="flex items-center gap-2"
                  >
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-[#64584A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={driveQuery}
                        onChange={(e) => setDriveQuery(e.target.value)}
                        placeholder="Search PDFs in Google Drive"
                        aria-label="Search PDFs in Google Drive"
                        className="glass-input w-full rounded-full pl-10 pr-4 py-2.5 text-sm text-[#1F1A14]"
                      />
                    </div>
                    <button
                      type="submit"
                      className="glass-cta-dark min-h-[42px] px-5 rounded-full text-xs font-medium cursor-pointer"
                    >
                      Search
                    </button>
                  </form>

                  {isLoadingDrive ? (
                    <div className="py-10 flex items-center justify-center gap-2 text-sm text-[#64584A]">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Loading Drive PDFs...</span>
                    </div>
                  ) : driveFiles.length === 0 ? (
                    <p className="py-10 text-center text-sm text-[#64584A]">
                      No PDF files found in your Google Drive.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {driveFiles.map((file) => {
                        const isBusy = downloadingId === file.id;
                        return (
                          <div
                            key={file.id}
                            className="glass-inset flex items-center justify-between gap-3 rounded-2xl p-3.5"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[#1F1A14] truncate">{file.name}</p>
                              <p className="text-xs text-[#64584A] tabular-nums mt-0.5">
                                {formatFileSize(Number(file.size))}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={Boolean(downloadingId)}
                              onClick={() => void handleImportFromDrive(file)}
                              className="glass-cta-dark min-h-[38px] px-4 rounded-full text-xs font-medium inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50 cursor-pointer"
                            >
                              {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                              <span>{isBusy ? 'Caching...' : 'Cache & Open'}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Explicit delete confirmation modal */}
      {confirmDeleteBook && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1F1A14]/38 backdrop-blur-md p-6"
          role="alertdialog"
          aria-modal="true"
          aria-label="Confirm delete book"
        >
          <div className="glass-surface-strong w-full max-w-sm rounded-[30px] p-6 text-center">
            <h3 className="font-display text-2xl font-medium text-[#1F1A14] mb-2">
              Delete this book?
            </h3>
            <p className="text-sm text-[#64584A] mb-6 leading-relaxed">
              Remove <strong>{confirmDeleteBook.title}</strong> and its cached PDF copy from your library.
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteBook(null)}
                className="glass-btn min-h-[42px] px-5 rounded-full text-sm font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const targetId = confirmDeleteBook.id;
                  setConfirmDeleteBook(null);
                  await onDeleteBook(targetId);
                }}
                className="min-h-[42px] px-5 rounded-full bg-[#7A3E2E] text-[#F4EDE0] text-sm font-medium cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
