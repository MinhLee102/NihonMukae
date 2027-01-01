import { apiClient } from '@/lib/api/client';
import type { ApiResponse } from '@/lib/api/dictionary';

export interface DeckDto {
  id: string;
  name: string;
  description?: string;
  color?: string;
  icon?: string;
  cardCount: number;
  learnedCount: number;
  dueCount: number;
  createdAt: string;
}

export interface DeckInput {
  name: string;
  description?: string;
  color?: string;
  icon?: string;
}

export interface CardDto {
  id: string;
  deckId: string;
  front: string;
  back: string;
  imageUrl?: string;
  wordId?: number;
  /** word (from the dictionary), kanji, grammar or custom (written by the user). */
  kind?: CardKind;
  kanji?: string | null;
  grammarId?: number | null;
  /** Kanji cards: what the study screen shows on each side. */
  kanjiInfo?: KanjiCardInfo | null;
  /** Grammar cards: what the study screen shows on each side. */
  grammarInfo?: GrammarCardInfo | null;
  createdAt: string;
  /** Only set by the deck card list; null/undefined means not studied yet. */
  nextReviewAt?: string | null;
  /** Only set when loading cards to study, for cards made from the dictionary. */
  hanViet?: string | null;
  exampleJa?: string | null;
  exampleVi?: string | null;
}

export type CardKind = 'word' | 'kanji' | 'grammar' | 'custom';

/** Front: the kanji and example words. Back: Han Viet, On, Kun, meaning and the example words' readings. */
export interface KanjiCardInfo {
  kanji: string;
  hanViet: string[];
  onYomi: string[];
  kunYomi: string[];
  meaning: string;
  words: { word: string; kana: string; meaning: string }[];
}

/** Front: the pattern and one example sentence. Back: meaning, how to attach it and the example's translation. */
export interface GrammarCardInfo {
  grammarId: number;
  pattern: string;
  levels: string;
  meaning: string;
  connection: string[];
  exampleJa: string | null;
  exampleVi: string | null;
}

export interface CardInput {
  front?: string;
  back?: string;
  imageUrl?: string;
  wordId?: number;
  /** One kanji: makes a kanji card from the kanji dictionary. */
  kanji?: string;
  /** Makes a grammar card from that pattern. */
  grammarId?: number;
}

/** again: Không nhớ, hard: Mang máng, normal: Bình thường, easy: Nhớ rõ. */
export type ReviewRating = 'again' | 'hard' | 'normal' | 'easy';

export interface ReviewResultDto {
  intervalDays: number;
  repetitions: number;
  easeFactor: number;
  nextReviewAt: string;
}

export interface FlashcardStatsDto {
  totalCards: number;
  learnedCards: number;
  dueToday: number;
  streak: number;
}

export const getDecks = async (): Promise<DeckDto[]> => {
  const { data } = await apiClient.get<ApiResponse<DeckDto[]>>('/flashcard/decks');
  return data.data;
};

export const createDeck = async (input: DeckInput): Promise<DeckDto> => {
  const { data } = await apiClient.post<ApiResponse<DeckDto>>('/flashcard/decks', input);
  return data.data;
};

export const updateDeck = async (id: string, input: DeckInput): Promise<DeckDto> => {
  const { data } = await apiClient.put<ApiResponse<DeckDto>>(`/flashcard/decks/${id}`, input);
  return data.data;
};

export const deleteDeck = async (id: string): Promise<void> => {
  await apiClient.delete(`/flashcard/decks/${id}`);
};

export const getCards = async (deckId: string): Promise<CardDto[]> => {
  const { data } = await apiClient.get<ApiResponse<CardDto[]>>(`/flashcard/decks/${deckId}/cards`);
  return data.data;
};

export const createCard = async (deckId: string, input: CardInput): Promise<CardDto> => {
  const { data } = await apiClient.post<ApiResponse<CardDto>>(`/flashcard/decks/${deckId}/cards`, input);
  return data.data;
};

export const updateCard = async (id: string, input: CardInput): Promise<CardDto> => {
  const { data } = await apiClient.put<ApiResponse<CardDto>>(`/flashcard/cards/${id}`, input);
  return data.data;
};

export const deleteCard = async (id: string): Promise<void> => {
  await apiClient.delete(`/flashcard/cards/${id}`);
};

export interface ImportRow {
  type: string;
  front: string;
  back: string;
  ref: string;
  /** Cards made from a Kaiwa session: the server keeps the source and never adds the same item of a session twice. */
  kaiwa?: { sessionId: string; errorType?: string };
}

export interface ImportResult {
  added: number;
  /** Rows not added, duplicates included */
  skipped: number;
  /** Kaiwa cards that were already there */
  duplicates: number;
  problems: string[];
}

/** Most rows one import accepts (the server rebuilds kanji and grammar cards from the dictionary). */
export const MAX_IMPORT = 500;

export const importCards = async (deckId: string, rows: ImportRow[]): Promise<ImportResult> => {
  const { data } = await apiClient.post<ApiResponse<ImportResult>>(`/flashcard/decks/${deckId}/import`, { rows });
  return data.data;
};

export type StudyMode = 'due' | 'all';

/**
 * Cards to study. mode "due": cards never studied or due by the schedule; "all": every card in the deck
 * (reviewing a card that is not due does not move its schedule, except when rated hard).
 * limit: at most this many cards, hard and normal ones first, random within each group.
 */
export const getStudyCards = async (
  deckId: string,
  options: { mode?: StudyMode; limit?: number } = {}
): Promise<CardDto[]> => {
  const { data } = await apiClient.get<ApiResponse<CardDto[]>>(`/flashcard/decks/${deckId}/study`, {
    params: { mode: options.mode, limit: options.limit },
  });
  return data.data;
};

/** Due cards of every deck, in the same order of priority as getStudyCards. */
export const getReviewCards = async (limit?: number): Promise<CardDto[]> => {
  const { data } = await apiClient.get<ApiResponse<CardDto[]>>('/flashcard/review/study', { params: { limit } });
  return data.data;
};

export const reviewCard = async (cardId: string, rating: ReviewRating): Promise<ReviewResultDto> => {
  const { data } = await apiClient.post<ApiResponse<ReviewResultDto>>(`/flashcard/cards/${cardId}/review`, {
    rating,
  });
  return data.data;
};

export const getFlashcardStats = async (): Promise<FlashcardStatsDto> => {
  const { data } = await apiClient.get<ApiResponse<FlashcardStatsDto>>('/flashcard/stats');
  return data.data;
};

/** Message from the backend ApiResponse envelope, or a fallback. */
export function getApiErrorMessage(error: unknown, fallback = 'Có lỗi xảy ra, vui lòng thử lại.'): string {
  const message = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
  return message ?? fallback;
}
