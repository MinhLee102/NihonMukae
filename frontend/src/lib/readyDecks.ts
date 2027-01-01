import { createDeck, getDecks, importCards, type DeckDto } from '@/lib/api/flashcard';
import { csvToRows } from '@/lib/flashcardCsv';

export interface ReadyDeck {
  id: string;
  name: string;
  description: string;
}

/** Decks that come with the app. The cards are in public/decks/<id>.csv, in the same format as an exported deck. */
export const READY_DECKS: ReadyDeck[] = [
  { id: 'keigo', name: 'Kính ngữ công sở', description: 'Chuyển câu thường sang tôn kính ngữ, khiêm nhường ngữ và cách nói trang trọng' },
  { id: 'casual', name: 'Khẩu ngữ hằng ngày', description: 'Dạng rút gọn, từ đệm và あいづち khi nói chuyện với bạn bè' },
];

/**
 * Creates the deck and imports its cards. A deck with the same name that already has cards is left alone
 * (added: 0); an empty one is filled, so pressing again after a failed import works.
 */
export async function addReadyDeck(ready: ReadyDeck): Promise<{ deck: DeckDto; added: number }> {
  // Read the file first: if it cannot be read, no empty deck is left behind
  const res = await fetch(`/decks/${ready.id}.csv`);
  const rows = res.ok ? csvToRows(await res.text()) : [];
  if (rows.length === 0) throw new Error('Không đọc được bộ thẻ có sẵn.');

  const same = (await getDecks()).filter((d) => d.name === ready.name);
  const filled = same.find((d) => d.cardCount > 0);
  if (filled) return { deck: filled, added: 0 };
  const deck = same[0] ?? (await createDeck({ name: ready.name, description: ready.description }));
  const { added } = await importCards(deck.id, rows);
  return { deck, added };
}
