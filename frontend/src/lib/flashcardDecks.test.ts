import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { csvToRows, parseDelimited } from '@/lib/flashcardCsv';
import { READY_DECKS, addReadyDeck } from '@/lib/readyDecks';
import { parseStudyLink } from '@/lib/studyLink';

const api = vi.hoisted(() => ({ getDecks: vi.fn(), createDeck: vi.fn(), importCards: vi.fn() }));
vi.mock('@/lib/api/flashcard', () => api);

const file = (id: string) => readFileSync(`public/decks/${id}.csv`, 'utf8');
const MIN: Record<string, number> = { keigo: 60, casual: 40 };

describe('ready-made decks', () => {
  it.each(READY_DECKS.map((d) => d.id))('%s: every row is a complete, unique card', (id) => {
    const text = file(id);
    expect(text).toMatch(/^\uFEFF?#reviewed: (chưa duyệt|\d{4}-\d{2}-\d{2})\r?\n/);
    const table = parseDelimited(text.replace(/^\uFEFF?#.*\r?\n/, ''), ',');
    expect(table[0]).toEqual(['type', 'front', 'back', 'ref']);
    expect(table.every((r) => r.length === 4)).toBe(true);

    const rows = csvToRows(text);
    expect(rows).toHaveLength(table.length - 1);
    expect(rows.length).toBeGreaterThanOrEqual(MIN[id]);
    for (const r of rows) {
      expect(r).toMatchObject({ type: 'custom', ref: '' });
      // Answer on the first line, then an example with its translation. Excel reads a leading = as a formula
      expect(r.front).toMatch(/^[^=]/);
      expect(r.back).toMatch(/^[^=\n]+\n.+ \(.+\)$/);
    }
    expect(new Set(rows.map((r) => r.front)).size).toBe(rows.length);
  });

  describe('addReadyDeck', () => {
    const [keigo] = READY_DECKS;
    beforeEach(() => {
      Object.values(api).forEach((f) => f.mockReset());
      api.createDeck.mockResolvedValue({ id: 'new' });
      api.importCards.mockImplementation(async (_id: string, rows: unknown[]) => ({ added: rows.length }));
      vi.stubGlobal('fetch', vi.fn(async () => new Response(file('keigo'))));
    });
    afterEach(() => vi.unstubAllGlobals());

    it('creates the deck once', async () => {
      api.getDecks.mockResolvedValueOnce([]).mockResolvedValue([{ id: 'new', name: keigo.name, cardCount: 86 }]);
      expect((await addReadyDeck(keigo)).added).toBeGreaterThanOrEqual(60);
      expect(await addReadyDeck(keigo)).toMatchObject({ deck: { id: 'new' }, added: 0 });
      expect(api.createDeck).toHaveBeenCalledTimes(1);
      expect(api.importCards).toHaveBeenCalledTimes(1);
    });
    it('fills the empty deck left by a failed import', async () => {
      api.getDecks.mockResolvedValue([{ id: 'old', name: keigo.name, cardCount: 0 }]);
      await addReadyDeck(keigo);
      expect(api.createDeck).not.toHaveBeenCalled();
      expect(api.importCards.mock.calls[0][0]).toBe('old');
    });
    it('creates nothing when the file cannot be read', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })));
      await expect(addReadyDeck(keigo)).rejects.toThrow();
      expect(api.createDeck).not.toHaveBeenCalled();
    });
  });
});

it('parseStudyLink reads the mode and the number of cards', () => {
  const parse = (q: string) => parseStudyLink(new URLSearchParams(q));
  expect(parse('mode=due&limit=20')).toEqual({ mode: 'due', size: 20 });
  expect(parse('limit=20')).toEqual({ mode: 'due', size: 20 });
  expect(parse('mode=all')).toEqual({ mode: 'all', size: null });
  expect(parse('mode=due&limit=0')).toEqual({ mode: 'due', size: null });
  for (const q of ['', 'mode=x', 'limit=-1', 'limit=abc', 'limit=5000']) expect(parse(q)).toBeNull();
});
