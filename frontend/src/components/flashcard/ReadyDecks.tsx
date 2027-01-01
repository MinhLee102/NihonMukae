"use client";

import { useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { getApiErrorMessage } from "@/lib/api/flashcard";
import { READY_DECKS, addReadyDeck, type ReadyDeck } from "@/lib/readyDecks";

/** The decks that come with the app, each with a button to add it to the user's own decks. */
export function ReadyDecks({ onAdded, onClose }: { onAdded: () => void; onClose: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, { text: string; deckId: string }>>({});

  const add = async (ready: ReadyDeck) => {
    setBusy(ready.id);
    setError(null);
    try {
      const { deck, added } = await addReadyDeck(ready);
      setNotes((n) => ({ ...n, [ready.id]: { text: added > 0 ? `Đã thêm ${added} thẻ.` : "Bạn đã có bộ này.", deckId: deck.id } }));
      if (added > 0) onAdded();
    } catch (err) {
      setError(getApiErrorMessage(err, "Không thêm được bộ thẻ. Hãy thử lại."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mb-4 rounded-2xl border border-black/5 bg-white p-4">
      <div className="mb-1 flex items-center justify-between">
        <p className="text-sm font-semibold text-neutral-900">Bộ có sẵn</p>
        <button type="button" onClick={onClose} aria-label="Đóng" className="p-1 text-neutral-400 hover:text-neutral-700">
          <X size={16} />
        </button>
      </div>
      <div className="divide-y divide-black/5">
        {READY_DECKS.map((ready) => (
          <div key={ready.id} className="flex items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-neutral-900">{ready.name}</p>
              <p className="text-xs leading-5 text-neutral-500">{ready.description}</p>
              {notes[ready.id] && (
                <p role="status" className="text-xs text-emerald-700">
                  {notes[ready.id].text}{" "}
                  <Link href={`/flashcard/${notes[ready.id].deckId}`} className="underline">
                    Mở bộ thẻ
                  </Link>
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void add(ready)}
              disabled={busy !== null}
              className="shrink-0 rounded-full border border-black/10 px-4 py-2 text-xs text-neutral-700 hover:border-black/30 disabled:opacity-40"
            >
              {busy === ready.id ? "Đang thêm..." : "Thêm"}
            </button>
          </div>
        ))}
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
