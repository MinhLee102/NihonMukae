import { SessionSummaryView } from "@/components/kaiwa/SessionSummaryView";
import type { FinishResult } from "@/lib/kaiwa/finish";

/** Màn hình kết thúc buổi. */
export function SessionResult({ result, onDone }: { result: FinishResult; onDone: () => void }) {
  const { session, sent } = result;
  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-black/5 bg-white p-6">
      <p className="text-[10px] tracking-widest text-neutral-400">TÓM TẮT BUỔI HỘI THOẠI</p>
      <h2 className="mb-4 mt-2 break-words text-lg font-semibold text-neutral-900">{session.talk.topic}</h2>
      {!sent && (
        <p className="mb-4 rounded-xl bg-amber-50 px-4 py-2.5 text-xs leading-5 text-amber-800">
          Chưa gửi được tóm tắt lên tài khoản của bạn. Tóm tắt đã được giữ trên máy này và sẽ tự gửi lại khi bạn mở Kaiwa lần sau.
        </p>
      )}
      <SessionSummaryView session={session} />
      <button type="button" onClick={onDone} className="mt-6 rounded-full bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white">
        Xong
      </button>
    </div>
  );
}
