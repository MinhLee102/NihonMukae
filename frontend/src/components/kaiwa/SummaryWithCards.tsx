"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { SessionSummaryView } from "@/components/kaiwa/SessionSummaryView";
import { getApiErrorMessage, getDecks, type DeckDto, type ImportResult } from "@/lib/api/flashcard";
import { KAIWA_DECK, addKaiwaCards, findKaiwaDeck, summaryCards } from "@/lib/kaiwa/cards";
import type { StoredSession } from "@/lib/kaiwa/session";

/** Tóm tắt buổi, chọn lỗi và cụm từ để thêm vào flashcard. */
export function SummaryWithCards({ session }: { session: StoredSession }) {
  const cards = useMemo(() => summaryCards(session), [session]);
  const [picked, setPicked] = useState<string[]>(() => Object.keys(cards));
  const [decks, setDecks] = useState<DeckDto[] | null>(null);
  /** Rỗng: bộ "Kaiwa" chưa có, sẽ tạo khi thêm */
  const [deckId, setDeckId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ deck: string; result: ImportResult } | null>(null);

  const hasCards = Object.keys(cards).length > 0;
  useEffect(() => {
    if (!hasCards) return;
    getDecks()
      .then((list) => {
        setDecks(list);
        setDeckId(findKaiwaDeck(list)?.id ?? "");
      })
      .catch((err) => setError(getApiErrorMessage(err, "Không tải được danh sách bộ flashcard.")));
  }, [hasCards]);

  if (!hasCards) return <SessionSummaryView session={session} />;

  const toggle = (key: string) => setPicked((now) => (now.includes(key) ? now.filter((k) => k !== key) : [...now, key]));

  const add = async () => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      // Theo thứ tự trong tóm tắt, không theo thứ tự bấm
      const rows = Object.keys(cards).filter((k) => picked.includes(k)).map((k) => cards[k]);
      const added = await addKaiwaCards(deckId || null, rows);
      setDone(added);
      if (!deckId) {
        // Vừa tạo bộ "Kaiwa": lần bấm sau phải dùng lại bộ này
        setDeckId(added.deck);
        setDecks(await getDecks().catch(() => decks));
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Không thêm được thẻ."));
      // Bộ thẻ có thể đã tạo xong trước khi lỗi
      const list = await getDecks().catch(() => null);
      if (list) {
        setDecks(list);
        setDeckId((now) => now || (findKaiwaDeck(list)?.id ?? ""));
      }
    } finally {
      setBusy(false);
    }
  };

  const note = done && [
    done.result.added > 0 ? `Đã thêm ${done.result.added} thẻ.` : "",
    done.result.duplicates > 0 ? `${done.result.duplicates} thẻ đã có từ trước.` : "",
  ].filter(Boolean).join(" ");

  return (
    <div>
      <SessionSummaryView session={session} picked={picked} onToggle={toggle} />
      <div className="mt-5 rounded-xl bg-[#F5F3EE] px-4 py-3">
        <p className="text-xs font-semibold text-neutral-900">Thêm vào flashcard</p>
        <p className="mt-1 text-[11px] leading-4 text-neutral-500">Bỏ chọn lỗi hoặc cụm từ bạn không cần ôn.</p>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <select
            value={deckId}
            onChange={(e) => setDeckId(e.target.value)}
            disabled={!decks || busy}
            aria-label="Bộ flashcard"
            className="min-w-0 max-w-full flex-1 rounded-full border border-black/10 bg-white px-3.5 py-2 text-xs text-neutral-700 outline-none focus:border-black/40"
          >
            {(!decks || !findKaiwaDeck(decks)) && <option value="">{KAIWA_DECK} (bộ mới)</option>}
            {decks?.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={add}
            disabled={!decks || busy || picked.length === 0}
            className="flex shrink-0 items-center gap-1.5 rounded-full bg-neutral-900 px-4 py-2 text-xs font-medium text-white disabled:opacity-40"
          >
            <Plus size={13} />
            {busy ? "Đang thêm..." : `Thêm ${picked.length} thẻ`}
          </button>
        </div>
        {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
        {done && (
          <p role="status" className="mt-2 text-xs text-emerald-700">
            {note}{" "}
            <Link href={`/flashcard/${done.deck}`} className="underline">
              Mở bộ thẻ
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
