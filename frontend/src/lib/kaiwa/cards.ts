import { createDeck, importCards, type DeckDto, type ImportResult, type ImportRow } from "@/lib/api/flashcard";
import type { StoredSession } from "@/lib/kaiwa/session";
import { hasJapanese } from "@/lib/kaiwa/turn";

/** Bộ thẻ mặc định cho thẻ từ Kaiwa, tự tạo khi chưa có. */
export const KAIWA_DECK = "Kaiwa";

/** Mã của từng dòng trong tóm tắt, dùng cho ô chọn. */
export const errorKey = (i: number) => `e${i}`;
export const phraseKey = (i: number) => `p${i}`;

const line = (s: string) => s.replace(/\s+/g, " ").trim();

/** Thẻ của từng lỗi và cụm từ mới. Dòng đầu mặt sau là phần tiếng Nhật, server dùng nó để không thêm trùng. */
export function summaryCards(s: StoredSession): Record<string, ImportRow> {
  const cards: Record<string, ImportRow> = {};
  const topic = line(s.talk.topic);
  const row = (front: string, back: string, errorType?: string): ImportRow => ({
    type: "custom",
    front,
    back,
    ref: "",
    kaiwa: { sessionId: s.id, errorType },
  });
  s.summary?.errors.forEach((e, i) => {
    const ask = hasJapanese(e.original) ? "Câu sai" : "Nói bằng tiếng Nhật";
    cards[errorKey(i)] = row(`${topic}\n${ask}: ${line(e.original)}`, `${line(e.corrected)}\n${line(e.explanationVi)}`, e.type);
  });
  s.summary?.newPhrases.forEach((p, i) => {
    cards[phraseKey(i)] = row(`${line(p.vi)}\nNgữ cảnh: ${topic}`, line(p.ja));
  });
  return cards;
}

export const findKaiwaDeck = (decks: DeckDto[]) => decks.find((d) => d.name.trim().toLowerCase() === KAIWA_DECK.toLowerCase());

/** Thêm các thẻ vào bộ đã chọn bằng một request. deckId null: dùng bộ "Kaiwa", tạo nếu chưa có. */
export async function addKaiwaCards(deckId: string | null, rows: ImportRow[]): Promise<{ deck: string; result: ImportResult }> {
  const deck = deckId ?? (await createDeck({ name: KAIWA_DECK, description: "Lỗi và cụm từ từ các buổi Kaiwa" })).id;
  return { deck, result: await importCards(deck, rows) };
}
