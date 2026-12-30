import React from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Loader2,
  MessageSquareText,
  Volume2,
  X,
} from 'lucide-react';
import type { DictionaryWordResult, SentenceExplainResult } from '../types';

interface WordPopoverProps {
  word: string;
  sentence: string;
  result: DictionaryWordResult | null;
  loading: boolean;
  error: string | null;
  isSaved: boolean;
  isSpeaking: boolean;
  onPronounce: (word: string) => void;
  onSaveWord: () => void;
  onExplainSentence: () => void;
  onClose: () => void;
}

export const WordMeaningPopover: React.FC<WordPopoverProps> = ({
  word,
  result,
  loading,
  error,
  isSaved,
  isSpeaking,
  onPronounce,
  onSaveWord,
  onExplainSentence,
  onClose,
}) => {
  return (
    <div
      className="fixed inset-x-0 bottom-0 sm:inset-auto sm:bottom-6 sm:left-1/2 sm:-translate-x-1/2 z-50 w-full sm:max-w-lg p-0 sm:p-2"
      role="dialog"
      aria-label={`Meaning of ${word}`}
    >
      <div className="glass-surface-strong rounded-t-[32px] sm:rounded-[30px] overflow-hidden">
        <div className="sm:hidden flex justify-center pt-2.5 pb-0.5">
          <div className="glass-grab-handle" />
        </div>
        <div className="p-5 sm:p-6">
        {/* Top row */}
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <h3 className="font-display text-2xl sm:text-3xl font-medium text-[#1F1A14]">
                {result?.word || word}
              </h3>
              {result?.partOfSpeech && (
                <span className="text-xs italic text-[#8C6A3B]">{result.partOfSpeech}</span>
              )}
            </div>
            {(result?.phonetic || result?.spokenHint) && (
              <div className="flex items-center gap-2 mt-0.5 text-xs text-[#64584A]">
                {result.phonetic && <span>{result.phonetic}</span>}
                {result.spokenHint && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>US: {result.spokenHint}</span>
                  </>
                )}
                {result.cached && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Offline cache</span>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onPronounce(result?.word || word)}
              aria-label={`Pronounce ${word} in American accent`}
              className="glass-btn min-h-[38px] min-w-[38px] rounded-full inline-flex items-center justify-center cursor-pointer"
            >
              {isSpeaking ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onSaveWord}
              disabled={!result}
              aria-label={isSaved ? 'Saved to your words list' : 'Save word to your list'}
              className={`min-h-[38px] min-w-[38px] rounded-full inline-flex items-center justify-center transition-all cursor-pointer disabled:opacity-40 ${
                isSaved ? 'glass-cta-dark' : 'glass-btn'
              }`}
            >
              {isSaved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close meaning card"
              className="glass-btn min-h-[38px] min-w-[38px] rounded-full inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        {loading && !result ? (
          <div className="py-5 space-y-2.5 animate-pulse">
            <div className="h-5 w-2/5 rounded bg-[#1F1A14]/12" />
            <div className="h-4 w-4/5 rounded bg-[#1F1A14]/8" />
            <div className="h-4 w-3/4 rounded bg-[#1F1A14]/8" />
          </div>
        ) : error && !result ? (
          <p className="text-sm text-[#7A3E2E] py-3">{error}</p>
        ) : result ? (
          <div className="space-y-3">
            <div>
              <p className="font-bn text-xl font-semibold text-[#1F1A14] leading-snug">
                {result.banglaMeaning}
              </p>
            </div>

            <div className="text-sm text-[#3A3026] leading-relaxed">
              <span className="text-xs text-[#64584A] mr-2">Simple English:</span>
              {result.simpleEnglishMeaning}
            </div>

            {result.contextualMeaning && (
              <div className="text-sm text-[#3A3026] leading-relaxed border-t border-[#1F1A14]/8 pt-2.5">
                <span className="text-xs text-[#64584A] mr-2">In this sentence:</span>
                {result.contextualMeaning}
              </div>
            )}
          </div>
        ) : null}

        {/* Action row */}
        <div className="mt-4 pt-3 border-t border-[#1F1A14]/8 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onExplainSentence}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52473A] hover:text-[#1F1A14] underline underline-offset-4 decoration-[#8C6A3B]/45 cursor-pointer py-1"
          >
            <MessageSquareText className="w-3.5 h-3.5" />
            <span>Explain full sentence & grammar</span>
          </button>

          {result && (
            <button
              type="button"
              onClick={onSaveWord}
              className="glass-cta-dark min-h-[36px] px-4 rounded-full text-xs font-medium cursor-pointer"
            >
              {isSaved ? 'Saved' : 'Save Word'}
            </button>
          )}
        </div>
        </div>
      </div>
    </div>
  );
};

interface SentenceSheetProps {
  sentence: string;
  result: SentenceExplainResult | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
}

export const SentenceExplainerSheet: React.FC<SentenceSheetProps> = ({
  sentence,
  result,
  loading,
  error,
  onClose,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1F1A14]/28 backdrop-blur-md p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Sentence Explanation"
    >
      <div className="glass-surface-strong w-full sm:max-w-xl max-h-[85vh] rounded-t-[32px] sm:rounded-[30px] flex flex-col overflow-hidden">
        <div className="sm:hidden flex justify-center pt-2.5 pb-0.5">
          <div className="glass-grab-handle" />
        </div>
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1F1A14]/8">
          <h3 className="font-display text-2xl font-medium text-[#1F1A14]">
            Sentence Explained
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sentence explanation"
            className="glass-btn min-h-[38px] min-w-[38px] rounded-full inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto quiet-scroll px-6 py-5 space-y-5">
          <blockquote className="font-serif italic text-base text-[#3A3026] leading-relaxed pb-4 border-b border-[#1F1A14]/10">
            “{sentence}”
          </blockquote>

          {loading ? (
            <div className="py-8 flex items-center justify-center gap-2 text-sm text-[#64584A]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Explaining sentence & grammar...</span>
            </div>
          ) : error ? (
            <p className="text-sm text-[#7A3E2E]">{error}</p>
          ) : result ? (
            <>
              <div>
                <p className="text-xs text-[#64584A] mb-1">Simple English</p>
                <p className="text-sm sm:text-base text-[#1F1A14] leading-relaxed">
                  {result.simpleEnglish}
                </p>
              </div>

              <div>
                <p className="text-xs text-[#64584A] mb-1">বাংলা ব্যাখ্যা</p>
                <p className="font-bn text-base sm:text-lg text-[#1F1A14] leading-relaxed">
                  {result.banglaExplanation}
                </p>
              </div>

              {result.grammarBreakdown.length > 0 && (
                <div className="pt-2 border-t border-[#1F1A14]/10">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-xs font-medium text-[#52473A]">Grammar Breakdown</p>
                    {result.tenseAndStructure && (
                      <span className="text-xs text-[#8C6A3B]">{result.tenseAndStructure}</span>
                    )}
                  </div>
                  <div className="space-y-3">
                    {result.grammarBreakdown.map((item, idx) => (
                      <div
                        key={idx}
                        className="glass-inset rounded-2xl p-3.5"
                      >
                        <div className="flex items-baseline gap-2 flex-wrap mb-1">
                          <span className="font-serif font-medium text-sm text-[#1F1A14]">
                            {item.phrase}
                          </span>
                          <span className="text-xs italic text-[#8C6A3B]">{item.role}</span>
                        </div>
                        <p className="text-xs text-[#52473A] leading-relaxed">{item.explanation}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
