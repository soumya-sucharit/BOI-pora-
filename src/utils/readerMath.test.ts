import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQuizQuestions,
  buildTitleFromFileName,
  calculateProgressPercent,
  clampPage,
  computeDoubleTapZoomTransform,
  extractHardCandidateWords,
  extractSentenceAround,
  getEdgeTapDirection,
  getTodayDateKey,
  normalizeWord,
} from './readerMath';
import type { SavedWord } from '../types';

test('normalizeWord strips punctuation and possessive suffixes', () => {
  assert.equal(normalizeWord('“Ephemeral,”'), 'ephemeral');
  assert.equal(normalizeWord("Writer's"), 'writer');
  assert.equal(normalizeWord('  solitude... '), 'solitude');
});

test('calculateProgressPercent computes accurate clamped bounds', () => {
  assert.equal(calculateProgressPercent(1, 101), 0);
  assert.equal(calculateProgressPercent(51, 101), 50);
  assert.equal(calculateProgressPercent(101, 101), 100);
  assert.equal(calculateProgressPercent(1, 1), 100);
  assert.equal(calculateProgressPercent(250, 100), 100);
  assert.equal(calculateProgressPercent(0, 100), 0);
});

test('clampPage bounds page indices within [1, totalPages]', () => {
  assert.equal(clampPage(-4, 50), 1);
  assert.equal(clampPage(99, 50), 50);
  assert.equal(clampPage(12.9, 50), 12);
});

test('getTodayDateKey formats YYYY-MM-DD', () => {
  assert.equal(getTodayDateKey(new Date(2026, 11, 5)), '2026-12-05');
});

test('extractSentenceAround finds containing sentence', () => {
  const sample = 'Morning arrived quietly. The lantern flickered softly across the parchment. Dogs barked outside.';
  assert.equal(
    extractSentenceAround(sample, 'parchment'),
    'The lantern flickered softly across the parchment.'
  );
});

test('extractHardCandidateWords filters short and stop words', () => {
  const text = 'The melancholy lantern illuminated labyrinthine corridors. Melancholy echoed.';
  const words = extractHardCandidateWords(text, 5);
  assert.equal(words[0], 'melancholy');
  assert.ok(words.includes('labyrinthine'));
  assert.ok(!words.includes('the'));
});

test('computeDoubleTapZoomTransform zooms into exact word point and resets cleanly', () => {
  const zoomed = computeDoubleTapZoomTransform(800, 450, 1000, 800, 1, 2);
  assert.equal(zoomed.scale, 2);
  assert.equal(zoomed.translateX, -300);
  assert.equal(zoomed.translateY, -50);

  const reset = computeDoubleTapZoomTransform(800, 450, 1000, 800, 2, 2);
  assert.deepEqual(reset, { scale: 1, translateX: 0, translateY: 0 });
});

test('getEdgeTapDirection splits left, center, and right zones accurately', () => {
  assert.equal(getEdgeTapDirection(100, 1000), 'prev');
  assert.equal(getEdgeTapDirection(500, 1000), 'center');
  assert.equal(getEdgeTapDirection(900, 1000), 'next');
});

test('buildTitleFromFileName cleans extensions and separators', () => {
  assert.equal(buildTitleFromFileName('my_quiet-morning_notes.pdf'), 'my quiet morning notes');
});

test('buildQuizQuestions produces valid options including correct answer', () => {
  const words: SavedWord[] = [
    {
      id: 'w1',
      ownerId: 'u1',
      bookId: 'b1',
      word: 'serene',
      normalizedWord: 'serene',
      banglaMeaning: 'শান্ত',
      simpleEnglishMeaning: 'calm and peaceful',
      partOfSpeech: 'adjective',
      pageNumber: 1,
      masteryLevel: 0,
      reviewCount: 0,
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'w2',
      ownerId: 'u1',
      bookId: 'b1',
      word: 'vivid',
      normalizedWord: 'vivid',
      banglaMeaning: 'উজ্জ্বল',
      simpleEnglishMeaning: 'bright and clear',
      partOfSpeech: 'adjective',
      pageNumber: 2,
      masteryLevel: 0,
      reviewCount: 0,
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'w3',
      ownerId: 'u1',
      bookId: 'b1',
      word: 'fragile',
      normalizedWord: 'fragile',
      banglaMeaning: 'ভঙ্গুর',
      simpleEnglishMeaning: 'easily broken',
      partOfSpeech: 'adjective',
      pageNumber: 3,
      masteryLevel: 0,
      reviewCount: 0,
      createdAt: '',
      updatedAt: '',
    },
  ];
  const quiz = buildQuizQuestions(words, 42);
  assert.equal(quiz.length, 3);
  for (const q of quiz) {
    assert.ok(q.options.includes(q.correctAnswer));
    assert.equal(q.options.length, 3);
  }
});
