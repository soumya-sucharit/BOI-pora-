export type BookSourceType = 'device' | 'drive';

export interface BookRecord {
  id: string;
  ownerId: string;
  title: string;
  author: string;
  sourceType: BookSourceType;
  driveFileId?: string;
  fileName?: string;
  fileSize?: number;
  totalPages: number;
  currentPage: number;
  progressPercent: number;
  cachedLocally?: boolean;
  lastReadAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BookNote {
  id: string;
  ownerId: string;
  bookId: string;
  pageNumber: number;
  content: string;
  excerpt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavedWord {
  id: string;
  ownerId: string;
  bookId: string;
  word: string;
  normalizedWord: string;
  banglaMeaning: string;
  simpleEnglishMeaning: string;
  contextualMeaning?: string;
  partOfSpeech: string;
  phonetic?: string;
  spokenHint?: string;
  exampleSentence?: string;
  pageNumber: number;
  masteryLevel: number; // 0..5
  reviewCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReadingLog {
  id: string; // YYYY-MM-DD
  ownerId: string;
  bookId: string;
  date: string;
  pagesRead: number;
  minutesRead: number;
  lastPage: number;
  updatedAt: string;
}

export interface GuideCharacter {
  name: string;
  role: string;
  description: string;
}

export interface GuideTheme {
  title: string;
  explanation: string;
}

export interface GuideHardWord {
  word: string;
  partOfSpeech: string;
  banglaMeaning: string;
  simpleEnglish: string;
}

export interface BookGuide {
  ownerId: string;
  bookId: string;
  overview: string;
  characters: GuideCharacter[];
  themes: GuideTheme[];
  questions: string[];
  hardWords: GuideHardWord[];
  updatedAt: string;
}

export interface DictionaryWordResult {
  word: string;
  phonetic: string;
  partOfSpeech: string;
  banglaMeaning: string;
  simpleEnglishMeaning: string;
  contextualMeaning: string;
  spokenHint?: string;
  cached?: boolean;
  offline?: boolean;
}

export interface SentenceBreakdownItem {
  phrase: string;
  role: string;
  explanation: string;
}

export interface SentenceExplainResult {
  sentence: string;
  simpleEnglish: string;
  banglaExplanation: string;
  tenseAndStructure: string;
  grammarBreakdown: SentenceBreakdownItem[];
  cached?: boolean;
}

export interface UserPreferences {
  lastActiveBookId?: string;
  paperTextureEnabled: boolean;
  narrationSpeed: number;
  narrationVoice: string;
}

export interface DrivePdfFile {
  id: string;
  name: string;
  size?: string;
  modifiedTime?: string;
}

export type ActivePanel =
  | 'none'
  | 'library'
  | 'notes'
  | 'words'
  | 'logs'
  | 'guide'
  | 'translate'
  | 'offline';

export interface QuizQuestion {
  wordId: string;
  promptWord: string;
  phonetic?: string;
  correctAnswer: string;
  options: string[];
  exampleSentence?: string;
}
