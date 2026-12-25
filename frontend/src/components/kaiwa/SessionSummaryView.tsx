import { CorrectionCard } from "@/components/kaiwa/CorrectionCard";
import { GoalList } from "@/components/kaiwa/GoalList";
import { hasJapanese } from "@/lib/kaiwa/turn";
import type { StoredSession } from "@/lib/kaiwa/session";

function Heading({ children }: { children: React.ReactNode }) {
  return <p className="mb-2 text-xs font-semibold text-neutral-900">{children}</p>;
}

/** Tóm tắt đầy đủ của một buổi còn lưu trên máy này. */
export function SessionSummaryView({ session }: { session: StoredSession }) {
  const { summary, goalTurns } = session;
  const goals = session.talk.scenario?.goals ?? [];
  const done = Object.keys(goalTurns);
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
      {summary && (
        <>
          <p className="whitespace-pre-wrap text-sm leading-6 text-neutral-700">{summary.summaryVi}</p>
          {summary.errors.length > 0 && (
            <div>
              <Heading>Lỗi cần nhớ</Heading>
              <div className="space-y-3">
                {summary.errors.map((e, i) => (
                  <div key={i}>
                    {/* Thẻ gợi ý cách nói không tự hiện câu tiếng Việt */}
                    {!hasJapanese(e.original) && <p className="mb-1 break-words text-xs text-neutral-500">Bạn viết: {e.original}</p>}
                    <CorrectionCard correction={e} said={e.original} />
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
                  <li key={i} className="break-words text-xs text-neutral-500">
                    <span lang="ja" className="block text-sm text-neutral-900">
                      {p.ja}
                    </span>
                    {p.vi}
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
