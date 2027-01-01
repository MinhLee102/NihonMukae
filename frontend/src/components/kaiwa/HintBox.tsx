import { Lightbulb } from "lucide-react";

const LABELS = ["Ý nên nói", "Từ khoá", "Câu mẫu"];

/** Gợi ý ba bậc cho lượt sắp nói. Nội dung đã có sẵn trong câu trả lời của AI nên bấm không gọi thêm Gemini. */
export function HintBox({ hints, level, onMore }: { hints: string[]; level: number; onMore: () => void }) {
  return (
    <div className="mt-2 flex flex-col items-start gap-2">
      {level > 0 && (
        <dl aria-live="polite" className="w-full space-y-1.5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-sky-900">
          {hints.slice(0, level).map((h, i) => (
            <div key={i}>
              <dt className="text-[10px] font-semibold text-sky-800">{LABELS[i]}</dt>
              <dd lang={i === 0 ? "vi" : "ja"} className="break-words text-sm leading-6">
                {h}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {level < hints.length && (
        <button
          type="button"
          onClick={onMore}
          className="flex min-h-8 items-center gap-1.5 rounded-full border border-black/10 bg-white px-3.5 text-xs text-neutral-700 hover:border-black/30"
        >
          <Lightbulb size={13} />
          {level === 0 ? "Gợi ý" : `Gợi ý thêm: ${LABELS[level].toLowerCase()}`}
        </button>
      )}
    </div>
  );
}
