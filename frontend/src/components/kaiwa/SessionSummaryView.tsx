import { CorrectionCard } from "@/components/kaiwa/CorrectionCard";
import { GoalList } from "@/components/kaiwa/GoalList";
import { hasJapanese } from "@/lib/kaiwa/turn";
import { errorKey, phraseKey } from "@/lib/kaiwa/cards";
import { helpOf, type StoredSession } from "@/lib/kaiwa/session";

function Heading({ children }: { children: React.ReactNode }) {
  return <p className="mb-2 text-xs font-semibold text-neutral-900">{children}</p>;
}

interface Props {
  session: StoredSession;
  /** Có thì mỗi lỗi và cụm từ có thêm ô chọn */
  picked?: string[];
  onToggle?: (key: string) => void;
}

/** Tóm tắt đầy đủ của một buổi còn lưu trên máy này. */
export function SessionSummaryView({ session, picked, onToggle }: Props) {
  const check = (key: string, label: string) =>
    picked && (
      <input
        type="checkbox"
        checked={picked.includes(key)}
        onChange={() => onToggle?.(key)}
        aria-label={`Chọn: ${label}`}
        className="mt-1 h-4 w-4 shrink-0 accent-neutral-900"
      />
    );
  const { summary, goalTurns } = session;
  const goals = session.talk.scenario?.goals ?? [];
  const done = Object.keys(goalTurns);
  const { hintUses, revealTextCount, listened } = helpOf(session.messages);
  const help = [
    hintUses > 0 ? `Mở gợi ý ở ${hintUses} lượt` : "",
    listened > 0 ? `Nghe trước ${listened} câu, bấm hiện chữ ${revealTextCount} câu` : "",
  ].filter(Boolean);
  return (
    <div className="space-y-5">
      {goals.length > 0 && (
        <div className="rounded-xl bg-[#F5F3EE] px-4 py-3">
          <Heading>
            Nhiệm vụ: {done.length}/{goals.length}
          </Heading>
          <GoalList goals={goals} done={done} />
        </div>
      )}
      {help.length > 0 && <p className="text-xs text-neutral-500">{help.join(" · ")}</p>}
      {summary && (
        <>
          <p className="whitespace-pre-wrap text-sm leading-6 text-neutral-700">{summary.summaryVi}</p>
          {summary.errors.length > 0 && (
            <div>
              <Heading>Lỗi cần nhớ</Heading>
              <div className="space-y-3">
                {summary.errors.map((e, i) => (
                  <div key={i} className="flex gap-2.5">
                    {check(errorKey(i), e.corrected)}
                    <div className="min-w-0 flex-1">
                      {/* Thẻ gợi ý cách nói không tự hiện câu tiếng Việt */}
                      {!hasJapanese(e.original) && <p className="mb-1 break-words text-xs text-neutral-500">Bạn viết: {e.original}</p>}
                      <CorrectionCard correction={e} said={e.original} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {summary.newPhrases.length > 0 && (
            <div>
              <Heading>Cụm từ mới</Heading>
              <ul className="space-y-2">
                {summary.newPhrases.map((p, i) => (
                  <li key={i} className="flex gap-2.5 text-xs text-neutral-500">
                    {check(phraseKey(i), p.ja)}
                    <span className="min-w-0 break-words">
                      <span lang="ja" className="block text-sm text-neutral-900">
                        {p.ja}
                      </span>
                      {p.vi}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {summary.tip && (
            <div>
              <Heading>Lời khuyên</Heading>
              <p className="text-sm leading-6 text-neutral-700">{summary.tip}</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
