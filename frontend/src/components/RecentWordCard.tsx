import { Check } from "lucide-react";

export type RecentWord = {
  id: string;
  /** Dictionary entry the search landed on, so opening the item shows that exact word. */
  wordId: number | null;
  /** The single kanji/kana shown in the avatar circle, e.g. "日" */
  avatarChar: string;
  /** Word in Japanese script, e.g. "日本語" */
  word: string;
  /** Reading, e.g. "にほんご" */
  reading: string;
  /** Vietnamese meaning, e.g. "Tiếng Nhật" */
  meaning: string;
};

/**
 * Single "recently looked up" entry. Clicking opens the word; right-clicking (long press on a phone) opens the
 * delete menu. While several items are being picked, the avatar turns into a tick box.
 */
export function RecentWordCard({
  word,
  onOpen,
  onMenu,
  selecting = false,
  selected = false,
}: {
  word: RecentWord;
  onOpen?: () => void;
  onMenu?: (x: number, y: number) => void;
  selecting?: boolean;
  selected?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      onContextMenu={(e) => {
        if (!onMenu) return;
        e.preventDefault();
        onMenu(e.clientX, e.clientY);
      }}
      aria-pressed={selecting ? selected : undefined}
      className={`flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left transition hover:shadow-sm ${
        selected ? "border-sky-300 bg-sky-50/60" : "border-black/5 bg-white hover:border-black/10"
      }`}
    >
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-serif text-lg ${
          selecting
            ? selected
              ? "bg-sky-500 text-white"
              : "border-2 border-neutral-300 bg-white text-transparent"
            : "bg-[#EFE9DD] text-neutral-700"
        }`}
      >
        {selecting ? <Check size={18} /> : word.avatarChar}
      </div>
      <div className="min-w-0">
        <p className="truncate font-medium text-neutral-900">{word.word}</p>
        <p className="truncate text-xs text-neutral-400">
          {word.reading} · {word.meaning}
        </p>
      </div>
    </button>
  );
}
