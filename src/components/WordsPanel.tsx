import React, { useMemo, useState } from 'react';
import {
  Check,
  RotateCw,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type { SavedWord } from '../types';
import { buildQuizQuestions } from '../utils/readerMath';

interface WordsPanelProps {
  bookTitle: string;
  words: SavedWord[];
  onClose: () => void;
  onPronounce: (word: string) => void;
  onReviewWord: (wordId: string, masteryDelta: number) => void;
  onDeleteWord: (wordId: string) => void;
}

export const WordsPanel: React.FC<WordsPanelProps> = ({
  bookTitle,
  words,
  onClose,
  onPronounce,
  onReviewWord,
  onDeleteWord,
}) => {
  const [mode, setMode] = useState<'list' | 'flashcards' | 'quiz'>('list');

  // Flashcard state
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  // Quiz state
  const [quizSeed, setQuizSeed] = useState(1);
  const quizQuestions = useMemo(() => buildQuizQuestions(words, quizSeed), [words, quizSeed]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [score, setScore] = useState(0);

  const currentCard = words[cardIndex % Math.max(1, words.length)];
  const currentQ = quizQuestions[quizIndex];

  const handleResetQuiz = () => {
    setQuizSeed((s) => s + 1);
    setQuizIndex(0);
    setSelectedOption(null);
    setScore(0);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1F1A14]/28 backdrop-blur-md p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Saved Words"
    >
      <div className="glass-surface-strong w-full sm:max-w-xl max-h-[88vh] rounded-t-[32px] sm:rounded-[30px] flex flex-col overflow-hidden">
        <div className="sm:hidden flex justify-center pt-2.5 pb-0.5">
          <div className="glass-grab-handle" />
        </div>
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#1F1A14]/8">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#1F1A14]">
              My Words
            </h2>
            <p className="text-xs text-[#64584A] mt-0.5 tabular-nums truncate max-w-[260px]">
              {bookTitle} · {words.length} saved
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close words list"
            className="glass-btn min-h-[40px] min-w-[40px] rounded-full inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs — recessed segmented control */}
        <div className="px-6 pt-4 pb-2">
          <div className="glass-rail inline-flex items-center gap-0.5 p-1 rounded-full">
            {(['list', 'flashcards', 'quiz'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  setFlipped(false);
                }}
                className={`min-h-[34px] px-4 rounded-full text-xs font-medium capitalize transition-all cursor-pointer ${
                  mode === m
                    ? 'glass-tab-active'
                    : 'text-[#64584A] hover:text-[#1F1A14]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto quiet-scroll px-6 py-4">
          {words.length === 0 ? (
            <div className="py-12 text-center">
              <p className="font-display text-2xl text-[#1F1A14] mb-2">No saved words yet</p>
              <p className="text-sm text-[#64584A]">
                Tap any word while reading to see its Bangla & English meaning and save it here for flashcards and quizzes.
              </p>
            </div>
          ) : mode === 'list' ? (
            <div className="space-y-3">
              {words.map((w) => (
                <div
                  key={w.id}
                  className="glass-inset rounded-2xl p-4 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span className="font-display text-xl font-medium text-[#1F1A14]">
                        {w.word}
                      </span>
                      <span className="text-xs italic text-[#8C6A3B]">{w.partOfSpeech}</span>
                      {w.phonetic && (
                        <span className="text-xs text-[#64584A]">{w.phonetic}</span>
                      )}
                    </div>
                    <p className="font-bn text-base font-medium text-[#1F1A14] mt-1">
                      {w.banglaMeaning}
                    </p>
                    <p className="text-xs text-[#52473A] mt-0.5 leading-relaxed">
                      {w.simpleEnglishMeaning}
                    </p>
                    <div className="flex items-center gap-2 mt-2 text-[11px] text-[#7A6D5D] tabular-nums">
                      <span>p. {w.pageNumber}</span>
                      <span aria-hidden="true">·</span>
                      <span>Mastery {w.masteryLevel}/5</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onPronounce(w.word)}
                      aria-label={`Listen to ${w.word}`}
                      className="glass-btn min-h-[36px] min-w-[36px] rounded-full inline-flex items-center justify-center cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteWord(w.id)}
                      aria-label={`Remove ${w.word}`}
                      className="glass-btn min-h-[36px] min-w-[36px] rounded-full inline-flex items-center justify-center text-[#7A3E2E] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : mode === 'flashcards' && currentCard ? (
            <div className="py-4 flex flex-col items-center">
              <p className="text-xs text-[#64584A] tabular-nums mb-4">
                Card {(cardIndex % words.length) + 1} of {words.length}
              </p>

              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="glass-inset w-full min-h-[240px] rounded-[28px] p-8 flex flex-col items-center justify-center text-center hover:bg-white/45 transition-all cursor-pointer"
              >
                {!flipped ? (
                  <>
                    <span className="text-xs italic text-[#8C6A3B] mb-2">
                      {currentCard.partOfSpeech}
                    </span>
                    <span className="font-display text-4xl font-medium text-[#1F1A14] mb-2">
                      {currentCard.word}
                    </span>
                    {currentCard.phonetic && (
                      <span className="text-sm text-[#64584A]">{currentCard.phonetic}</span>
                    )}
                    <span className="mt-6 text-xs text-[#7A6D5D] inline-flex items-center gap-1.5">
                      <RotateCw className="w-3.5 h-3.5" />
                      Tap to reveal meaning
                    </span>
                  </>
                ) : (
                  <>
                    <p className="font-bn text-3xl font-semibold text-[#1F1A14] mb-3">
                      {currentCard.banglaMeaning}
                    </p>
                    <p className="text-sm text-[#3A3026] max-w-sm leading-relaxed mb-3">
                      {currentCard.simpleEnglishMeaning}
                    </p>
                    {currentCard.exampleSentence && (
                      <p className="text-xs font-serif italic text-[#64584A] max-w-sm">
                        “{currentCard.exampleSentence}”
                      </p>
                    )}
                  </>
                )}
              </button>

              <div className="flex items-center gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    onReviewWord(currentCard.id, -1);
                    setFlipped(false);
                    setCardIndex((i) => (i + 1) % words.length);
                  }}
                  className="glass-btn min-h-[42px] px-5 rounded-full text-xs font-medium cursor-pointer"
                >
                  Study Again
                </button>
                <button
                  type="button"
                  onClick={() => onPronounce(currentCard.word)}
                  aria-label={`Pronounce ${currentCard.word}`}
                  className="glass-btn min-h-[42px] min-w-[42px] rounded-full inline-flex items-center justify-center cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onReviewWord(currentCard.id, 1);
                    setFlipped(false);
                    setCardIndex((i) => (i + 1) % words.length);
                  }}
                  className="glass-cta-dark min-h-[42px] px-5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>I Know This</span>
                </button>
              </div>
            </div>
          ) : mode === 'quiz' ? (
            words.length < 2 ? (
              <div className="py-12 text-center">
                <p className="text-sm text-[#64584A]">
                  Save at least 2 words from your book to start a vocabulary quiz.
                </p>
              </div>
            ) : quizIndex >= quizQuestions.length ? (
              <div className="py-10 text-center">
                <p className="font-display text-4xl font-medium text-[#1F1A14] tabular-nums mb-2">
                  {score} / {quizQuestions.length}
                </p>
                <p className="text-sm text-[#64584A] mb-6">
                  Quiz complete. Keep reading and revisiting your saved words.
                </p>
                <button
                  type="button"
                  onClick={handleResetQuiz}
                  className="glass-cta-dark min-h-[44px] px-7 rounded-full text-sm font-medium cursor-pointer"
                >
                  Try Again
                </button>
              </div>
            ) : currentQ ? (
              <div className="py-3 space-y-5">
                <div className="flex items-center justify-between text-xs text-[#64584A] tabular-nums">
                  <span>
                    Question {quizIndex + 1} of {quizQuestions.length}
                  </span>
                  <span>Score: {score}</span>
                </div>

                <div className="text-center py-4">
                  <p className="font-display text-4xl font-medium text-[#1F1A14]">
                    {currentQ.promptWord}
                  </p>
                  {currentQ.phonetic && (
                    <p className="text-xs text-[#64584A] mt-1">{currentQ.phonetic}</p>
                  )}
                </div>

                <div className="space-y-2.5">
                  {currentQ.options.map((opt) => {
                    const chosen = selectedOption === opt;
                    const isCorrect = opt === currentQ.correctAnswer;
                    let cls =
                      'w-full text-left rounded-2xl px-4 py-3.5 text-sm font-bn border transition-colors cursor-pointer ';
                    if (!selectedOption) {
                      cls += 'glass-inset hover:bg-white/50';
                    } else if (isCorrect) {
                      cls += 'bg-[#2E4F3E]/15 border-[#2E4F3E]/45 text-[#1D3529]';
                    } else if (chosen) {
                      cls += 'bg-[#7A3E2E]/12 border-[#7A3E2E]/40 text-[#5C291B]';
                    } else {
                      cls += 'glass-inset opacity-55';
                    }

                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={Boolean(selectedOption)}
                        onClick={() => {
                          setSelectedOption(opt);
                          const right = opt === currentQ.correctAnswer;
                          if (right) setScore((s) => s + 1);
                          onReviewWord(currentQ.wordId, right ? 1 : -1);
                        }}
                        className={cls}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>

                {selectedOption && (
                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedOption(null);
                        setQuizIndex((i) => i + 1);
                      }}
                      className="glass-cta-dark min-h-[40px] px-6 rounded-full text-xs font-medium cursor-pointer"
                    >
                      {quizIndex + 1 === quizQuestions.length ? 'Finish' : 'Next'}
                    </button>
                  </div>
                )}
              </div>
            ) : null
          ) : null}
        </div>
      </div>
    </div>
  );
};
