import React from 'react';
import {
  ArrowRight,
  Bookmark,
  Calendar,
  Compass,
  HardDriveDownload,
  Languages,
  Library,
  LogIn,
  LogOut,
  Plus,
  StickyNote,
} from 'lucide-react';
import type { ActivePanel, BookRecord } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface HomeViewProps {
  activeBook: BookRecord | null;
  paperTextureEnabled: boolean;
  isOfflineMode: boolean;
  userEmail?: string | null;
  onContinueReading: () => void;
  onOpenPanel: (panel: ActivePanel) => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

const PAPER_TEXTURE = '/src/assets/images/aged_paper_texture_1798633635866.jpg';

export const HomeView: React.FC<HomeViewProps> = ({
  activeBook,
  paperTextureEnabled,
  isOfflineMode,
  userEmail,
  onContinueReading,
  onOpenPanel,
  onSignIn,
  onSignOut,
}) => {
  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#F4EDE0] text-[#1F1A14] flex flex-col justify-between">
      {/* Old paper backdrop without borders */}
      {paperTextureEnabled && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          <img
            src={PAPER_TEXTURE}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover scale-125 opacity-60"
          />
        </div>
      )}

      {/* Minimal transparent top bar */}
      <header className="relative z-10 flex items-center justify-between px-5 sm:px-8 pt-5 pb-3">
        <span className="font-display text-[22px] sm:text-2xl font-medium text-[#1F1A14] whitespace-nowrap">
          Boi Pora
        </span>

        <div className="flex items-center gap-2">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => onOpenPanel('library')}
            aria-label="Open Library"
            className="glass-btn min-h-[40px] px-3.5 rounded-full inline-flex items-center gap-2 text-xs font-medium whitespace-nowrap cursor-pointer"
          >
            <Library className="w-4 h-4" />
            <span className="hidden sm:inline">Library</span>
          </button>
          {userEmail ? (
            <button
              type="button"
              onClick={onSignOut}
              aria-label={`Sign out ${userEmail}`}
              title={userEmail}
              className="glass-btn min-h-[40px] min-w-[40px] rounded-full inline-flex items-center justify-center cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              aria-label="Sign in with Google"
              className="glass-btn min-h-[40px] px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span className="hidden sm:inline">Sign in</span>
            </button>
          )}
        </div>
      </header>

      {/* Ultra-minimal focal center: JUST book title, progress, and ONE big continue button */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 text-center max-w-2xl mx-auto w-full py-12">
        {activeBook ? (
          <div className="w-full flex flex-col items-center">
            <h1 className="font-display text-4xl sm:text-[3.75rem] font-medium text-[#1F1A14] leading-[1.04] mb-3 [text-wrap:balance]">
              {activeBook.title}
            </h1>

            {activeBook.author && (
              <p className="font-display italic text-base sm:text-lg text-[#5C5042] mb-6">
                {activeBook.author}
              </p>
            )}

            <div className={`w-full max-w-[260px] mb-10 ${activeBook.author ? '' : 'mt-2'}`}>
              <div className="flex items-center justify-between text-xs text-[#64584A] tabular-nums mb-2">
                <span>
                  Page {activeBook.currentPage} of {activeBook.totalPages}
                </span>
                <span>{Math.round(activeBook.progressPercent)}%</span>
              </div>
              <div className="h-[2px] w-full rounded-full bg-[#1F1A14]/14 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#1F1A14] transition-all duration-300"
                  style={{ width: `${Math.max(2, Math.min(100, activeBook.progressPercent))}%` }}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={onContinueReading}
              className="group glass-cta-dark min-h-[56px] px-11 sm:px-14 rounded-full text-[15px] sm:text-base font-medium tracking-[0.005em] inline-flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <span>Continue</span>
              <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
            </button>
          </div>
        ) : (
          <div className="w-full flex flex-col items-center">
            <h1 className="font-display text-4xl sm:text-5xl font-medium text-[#1F1A14] leading-[1.06] mb-4 [text-wrap:balance]">
              Your reading table is clear
            </h1>
            <p className="text-[15px] text-[#5C5042] max-w-md mb-9 leading-[1.6]">
              Open a PDF book from this device or Google Drive. Everything stays private and cached offline.
            </p>
            <button
              type="button"
              onClick={() => onOpenPanel('library')}
              className="glass-cta-dark min-h-[54px] px-9 rounded-full text-[15px] font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Open a PDF Book</span>
            </button>
          </div>
        )}
      </main>

      {/* Apple Liquid Glass floating capsule dock */}
      <nav
        aria-label="Reading tools"
        className="relative z-10 flex items-center justify-center px-4 pb-6 pt-2"
      >
        <div className="glass-dock rounded-full p-1.5 flex items-center justify-center gap-0.5 sm:gap-1 flex-wrap sm:flex-nowrap max-w-full">
          <button
            type="button"
            onClick={() => onOpenPanel('words')}
            disabled={!activeBook}
            className="glass-dock-item min-h-[40px] px-3.5 sm:px-4 rounded-full inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>Words</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenPanel('notes')}
            disabled={!activeBook}
            className="glass-dock-item min-h-[40px] px-3.5 sm:px-4 rounded-full inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <StickyNote className="w-3.5 h-3.5" />
            <span>Notes</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenPanel('logs')}
            disabled={!activeBook}
            className="glass-dock-item min-h-[40px] px-3.5 sm:px-4 rounded-full inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Log</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenPanel('guide')}
            disabled={!activeBook}
            className="glass-dock-item min-h-[40px] px-3.5 sm:px-4 rounded-full inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Guide</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenPanel('translate')}
            className="glass-dock-item min-h-[40px] px-3.5 sm:px-4 rounded-full inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap cursor-pointer"
          >
            <Languages className="w-3.5 h-3.5" />
            <span>Live Translate</span>
          </button>
          <span aria-hidden="true" className="hidden sm:block h-5 w-px bg-[#1F1A14]/10 mx-0.5" />
          <button
            type="button"
            onClick={() => onOpenPanel('offline')}
            aria-label="Offline storage and cache"
            className="glass-dock-item min-h-[40px] min-w-[40px] px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap cursor-pointer"
          >
            <HardDriveDownload className="w-3.5 h-3.5" />
            {isOfflineMode && <span className="hidden sm:inline">Offline</span>}
          </button>
        </div>
      </nav>
    </div>
  );
};
