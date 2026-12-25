import { CorrectionCard } from "@/components/kaiwa/CorrectionCard";
import type { ChatMessage } from "@/lib/kaiwa/types";

export function Bubble({ message }: { message: ChatMessage }) {
  const mine = message.role === "user";
  return (
    <div className={`flex flex-col gap-1.5 ${mine ? "items-end" : "items-start"}`}>
      <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${mine ? "bg-neutral-900 text-white" : "bg-white text-neutral-900 shadow-sm"}`}>
        <p lang="ja" className="whitespace-pre-wrap text-[15px] leading-6">
          {message.text}
        </p>
      </div>
      {message.correction && <CorrectionCard correction={message.correction} said={message.text} />}
    </div>
  );
}
