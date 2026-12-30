import React, { useState } from 'react';
import { Bookmark, Loader2, RefreshCw, X } from 'lucide-react';
import type { BookGuide, GuideHardWord } from '../types';

interface GuidePanelProps {
  bookTitle: string;
  bookAuthor: string;
  guide: BookGuide | null;
  isGenerating: boolean;
  error: string | null;
  onGenerate: () => Promise<void>;
  onSaveHardWord: (word: GuideHardWord) => void;
  onClose: () => void;
}

export const GuidePanel: React.FC<GuidePanelProps> = ({
  bookTitle,
  bookAuthor,
  guide,
  isGenerating,
  error,
  onGenerate,
  onSaveHardWord,
  onClose,
}) => {
  const [tab, setTab] = useState<'overview' | 'characters' | 'themes' | 'questions' | 'words'>('overview');

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1F1A14]/28 backdrop-blur-md p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Spoiler-Free Reading Guide"
    >
      <div className="glass-surface-strong w-full sm:max-w-2xl max-h-[88vh] rounded-t-[32px] sm:rounded-[30px] flex flex-col overflow-hidden">
        <div className="sm:hidden flex justify-center pt-2.5 pb-0.5">
          <div className="glass-grab-handle" />
        </div>
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#1F1A14]/8">
          <div className="min-w-0">
            <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#1F1A14]">
              Reading Guide
            </h2>
            <p className="text-xs text-[#64584A] mt-0.5 truncate">
              {bookTitle}
              {bookAuthor ? ` · ${bookAuthor}` : ''} · Spoiler-free
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {guide && (
              <button
                type="button"
                onClick={() => void onGenerate()}
                disabled={isGenerating}
                aria-label="Regenerate reading guide"
                className="glass-btn min-h-[38px] min-w-[38px] rounded-full inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
              >
                <RefreshCw className={`w-4 h-4 ${isGenerating ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close guide"
              className="glass-btn min-h-[38px] min-w-[38px] rounded-full inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {guide && (
          <div className="px-6 pt-3 pb-2 overflow-x-auto quiet-scroll">
            <div className="glass-rail inline-flex items-center gap-0.5 p-1 rounded-full">
              {(
                [
                  ['overview', 'Overview'],
                  ['characters', 'Characters'],
                  ['themes', 'Themes'],
                  ['questions', 'Questions'],
                  ['words', 'Hard Words'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={`min-h-[34px] px-3.5 rounded-full text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                    tab === key
                      ? 'glass-tab-active'
                      : 'text-[#64584A] hover:text-[#1F1A14]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto quiet-scroll px-6 py-5">
          {error && (
            <div
              role="alert"
              className="mb-4 rounded-2xl bg-[#7A3E2E]/10 border border-[#7A3E2E]/25 px-4 py-3 text-xs text-[#5C291B]"
            >
              {error}
            </div>
          )}

          {!guide ? (
            <div className="text-center py-12 px-4">
              <h3 className="font-display text-2xl text-[#1F1A14] mb-2">
                Generate a spoiler-free guide
              </h3>
              <p className="text-sm text-[#64584A] max-w-md mx-auto mb-7 leading-relaxed">
                Get an introduction to characters, core themes, reflection questions without spoilers, and key hard words with Bangla meanings.
              </p>
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => void onGenerate()}
                className="glass-cta-dark min-h-[48px] px-8 rounded-full text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {isGenerating && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isGenerating ? 'Preparing guide...' : 'Create Spoiler-Free Guide'}</span>
              </button>
            </div>
          ) : tab === 'overview' ? (
            <div className="space-y-5">
              <p className="font-serif text-base sm:text-lg text-[#2A231B] leading-relaxed">
                {guide.overview}
              </p>
              <p className="text-xs text-[#7A6D5D]">
                Written without spoilers, endings, or late plot reveals.
              </p>
            </div>
          ) : tab === 'characters' ? (
            <div className="space-y-3">
              {guide.characters.map((c, idx) => (
                <div
                  key={idx}
                  className="glass-inset rounded-2xl p-4"
                >
                  <div className="flex items-baseline gap-2 flex-wrap mb-1">
                    <h4 className="font-display text-xl font-medium text-[#1F1A14]">{c.name}</h4>
                    <span className="text-xs italic text-[#8C6A3B]">{c.role}</span>
                  </div>
                  <p className="text-sm text-[#4A4035] leading-relaxed">{c.description}</p>
                </div>
              ))}
            </div>
          ) : tab === 'themes' ? (
            <div className="space-y-3">
              {guide.themes.map((t, idx) => (
                <div
                  key={idx}
                  className="glass-inset rounded-2xl p-4"
                >
                  <h4 className="font-display text-xl font-medium text-[#1F1A14] mb-1">
                    {t.title}
                  </h4>
                  <p className="text-sm text-[#4A4035] leading-relaxed">{t.explanation}</p>
                </div>
              ))}
            </div>
          ) : tab === 'questions' ? (
            <div className="space-y-3">
              {guide.questions.map((q, idx) => (
                <div
                  key={idx}
                  className="glass-inset rounded-2xl p-4 flex gap-3"
                >
                  <span className="font-display text-lg text-[#8C6A3B] tabular-nums shrink-0">
                    {idx + 1}.
                  </span>
                  <p className="text-sm sm:text-base text-[#2A231B] leading-relaxed">{q}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2.5">
              {guide.hardWords.map((hw, idx) => (
                <div
                  key={idx}
                  className="glass-inset rounded-2xl p-3.5 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span className="font-display text-lg font-medium text-[#1F1A14]">
                        {hw.word}
                      </span>
                      <span className="text-xs italic text-[#8C6A3B]">{hw.partOfSpeech}</span>
                    </div>
                    <p className="font-bn text-base font-medium text-[#1F1A14] mt-0.5">
                      {hw.banglaMeaning}
                    </p>
                    <p className="text-xs text-[#52473A] mt-0.5">{hw.simpleEnglish}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSaveHardWord(hw)}
                    aria-label={`Save ${hw.word} to My Words`}
                    className="glass-btn min-h-[34px] min-w-[34px] rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
