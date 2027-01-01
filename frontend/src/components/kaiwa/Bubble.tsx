import { Square, Volume2 } from "lucide-react";
import { CorrectionCard } from "@/components/kaiwa/CorrectionCard";
import type { ChatMessage } from "@/lib/kaiwa/types";

interface Props {
  message: ChatMessage;
  /** Chế độ nghe trước: chưa cho thấy chữ */
  hidden?: boolean;
  onReveal?: () => void;
  /** Không truyền thì không có nút nghe (trình duyệt không có giọng, hoặc đang xem lại lịch sử) */
  onSpeak?: () => void;
  speaking?: boolean;
}

export function Bubble({ message, hidden, onReveal, onSpeak, speaking }: Props) {
  const mine = message.role === "user";
  const button = "flex min-h-8 items-center gap-1.5 rounded-full px-2.5 text-[11px] text-neutral-500 hover:bg-black/5 hover:text-neutral-900";
  return (
    <div className={`flex flex-col gap-1.5 ${mine ? "items-end" : "items-start"}`}>
      <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${mine ? "bg-neutral-900 text-white" : "bg-white text-neutral-900 shadow-sm"}`}>
        {hidden ? (
          <p className="text-xs leading-6 text-neutral-400">Nghe trước, chữ đang ẩn</p>
        ) : (
          <p lang="ja" className="whitespace-pre-wrap text-[15px] leading-6">
            {message.text}
          </p>
        )}
      </div>
      {(onSpeak || hidden) && (
        <div className="flex gap-1">
          {onSpeak && (
            <button type="button" onClick={onSpeak} className={button}>
              {speaking ? <Square size={12} /> : <Volume2 size={13} />}
              {speaking ? "Dừng" : "Nghe"}
            </button>
          )}
          {hidden && (
            <button type="button" onClick={onReveal} className={button}>
              Hiện chữ
            </button>
          )}
        </div>
      )}
      {message.correction && <CorrectionCard correction={message.correction} said={message.text} />}
    </div>
  );
}
