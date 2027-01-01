import { hasJapanese } from "@/lib/kaiwa/turn";
import type { Correction, ErrorType } from "@/lib/kaiwa/types";

const TYPE_LABEL: Record<ErrorType, string> = {
  grammar: "Ngữ pháp",
  vocab: "Từ vựng",
  register: "Mức lịch sự",
  naturalness: "Chưa tự nhiên",
};

/** Thẻ sửa lỗi dưới tin nhắn của người học. Lỗi mức lịch sự có màu riêng. */
export function CorrectionCard({ correction, said }: { correction: Correction; said: string }) {
  // Người học viết tiếng Việt vì chưa biết nói: đây là gợi ý, không phải lỗi
  const hint = !hasJapanese(said);
  const register = !hint && correction.type === "register";
  const tone = hint
    ? { box: "border-sky-200 bg-sky-50 text-sky-900", tag: "bg-sky-100 text-sky-800" }
    : register
      ? { box: "border-violet-200 bg-violet-50 text-violet-900", tag: "bg-violet-100 text-violet-800" }
      : { box: "border-amber-200 bg-amber-50 text-amber-900", tag: "bg-amber-100 text-amber-800" };

  return (
    <div className={`w-fit max-w-[85%] rounded-xl border px-3.5 py-2.5 ${tone.box}`}>
      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${tone.tag}`}>
        {hint ? "Cách nói tiếng Nhật" : TYPE_LABEL[correction.type]}
      </span>
      {!hint && (
        <p lang="ja" className="mt-1.5 text-sm leading-6 line-through opacity-60">
          {correction.original}
        </p>
      )}
      <p lang="ja" className={`text-sm font-medium leading-6 ${hint ? "mt-1.5" : ""}`}>
        {correction.corrected}
      </p>
      <p className="mt-1 text-xs leading-5">{correction.explanationVi}</p>
    </div>
  );
}
