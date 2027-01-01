"use client";

import { countTurns, type StoredSession } from "@/lib/kaiwa/session";

/** Các buổi bị đóng giữa chừng. */
export function UnfinishedSessions({
  sessions,
  hasKey,
  busyId,
  onResume,
  onSummarize,
  onSkip,
}: {
  sessions: StoredSession[];
  hasKey: boolean;
  /** Buổi đang được tóm tắt */
  busyId: string | null;
  onResume: (s: StoredSession) => void;
  onSummarize: (s: StoredSession) => void;
  onSkip: (s: StoredSession) => void;
}) {
  if (sessions.length === 0) return null;
  const button = "rounded-full border border-black/10 bg-white px-4 py-1.5 text-xs text-neutral-700 hover:border-black/30 disabled:opacity-40";
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
      <p className="text-sm font-semibold text-neutral-900">
        {sessions.length === 1 ? "Bạn còn một buổi chưa kết thúc" : `Bạn còn ${sessions.length} buổi chưa kết thúc`}
      </p>
      {!hasKey && <p className="mt-1 text-xs text-amber-800">Nhập key Gemini để nói tiếp hoặc tóm tắt.</p>}
      <div className="mt-3 space-y-4">
        {sessions.map((s) => (
          <div key={s.id}>
            <p className="break-words text-sm text-neutral-900">{s.talk.topic}</p>
            <p className="text-[11px] text-neutral-500">
              N{s.talk.level} · {countTurns(s.messages)} lượt · {new Date(s.updatedAt).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" })}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onResume(s)}
                disabled={!hasKey || busyId !== null}
                className="rounded-full bg-neutral-900 px-4 py-1.5 text-xs text-white disabled:opacity-40"
              >
                Nói tiếp
              </button>
              <button type="button" onClick={() => onSummarize(s)} disabled={!hasKey || busyId !== null} className={button}>
                {busyId === s.id ? "Đang tóm tắt..." : "Tóm tắt"}
              </button>
              <button type="button" onClick={() => onSkip(s)} disabled={busyId !== null} className={button}>
                Bỏ qua
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
