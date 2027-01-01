"use client";

import { useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { Bubble } from "@/components/kaiwa/Bubble";
import { SessionSummaryView } from "@/components/kaiwa/SessionSummaryView";
import { MAX_SERVER_SESSIONS, exportText, type HistoryItem, type StoredSession } from "@/lib/kaiwa/session";

const PAGE = 20;
const STATUS_NOTE: Partial<Record<StoredSession["status"], string>> = { pending: "Chờ gửi", skipped: "Chưa tóm tắt" };

function download(session: StoredSession) {
  const url = URL.createObjectURL(new Blob([exportText(session)], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `kaiwa-${session.startedAt.slice(0, 10)}-${session.id.slice(0, 4)}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

export function HistoryList({
  items,
  serverCount,
  onDelete,
  onDeleteLocal,
}: {
  items: HistoryItem[];
  serverCount: number;
  onDelete: (item: HistoryItem) => void;
  /** Xoá mọi hội thoại trên máy này, tóm tắt ở tài khoản vẫn còn */
  onDeleteLocal: () => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  if (items.length === 0) return null;
  const hasLocal = items.some((i) => i.local);

  return (
    <div className="rounded-2xl border border-black/5 bg-white p-5">
      <p className="mb-1 text-xs font-semibold text-neutral-900">Các buổi trước</p>
      {serverCount >= MAX_SERVER_SESSIONS - 10 && (
        <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-4 text-amber-800">
          Tài khoản đang có {serverCount}/{MAX_SERVER_SESSIONS} buổi. Khi đủ {MAX_SERVER_SESSIONS}, buổi mới sẽ thay buổi cũ nhất và buổi đó bị xoá hẳn.
        </p>
      )}
      <div className="divide-y divide-black/5">
        {items.slice(0, shown).map((item) => {
          const { local, server } = item;
          const note = local && STATUS_NOTE[local.status];
          return (
            <div key={item.key} className="py-3">
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  aria-expanded={open === item.key}
                  onClick={() => setOpen(open === item.key ? null : item.key)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate text-sm font-medium text-neutral-900">{item.topic}</p>
                  <p className="text-[11px] text-neutral-400">
                    N{item.level} · {item.turns} lượt · {new Date(item.at).toLocaleDateString("vi-VN")}
                    {note && <span className="text-amber-700"> · {note}</span>}
                  </p>
                </button>
                <button type="button" onClick={() => onDelete(item)} aria-label="Xoá buổi này" className="shrink-0 p-1 text-neutral-300 hover:text-red-600">
                  <Trash2 size={14} />
                </button>
              </div>
              {open === item.key && (
                <div className="mt-3 space-y-4">
                  {local?.summary ? (
                    <SessionSummaryView session={local} />
                  ) : (
                    server && <p className="whitespace-pre-wrap text-xs leading-5 text-neutral-600">{server.summary}</p>
                  )}
                  {local ? (
                    <>
                      <details>
                        <summary className="cursor-pointer text-xs text-neutral-700 underline">Xem lại hội thoại</summary>
                        <div className="mt-2 max-h-96 space-y-3 overflow-y-auto rounded-xl bg-[#F5F3EE] p-3">
                          {local.messages.map((m, i) => (
                            <Bubble key={i} message={m} />
                          ))}
                        </div>
                      </details>
                      <button type="button" onClick={() => download(local)} className="flex items-center gap-1.5 text-xs text-neutral-700 underline">
                        <Download size={12} /> Tải file .txt
                      </button>
                    </>
                  ) : (
                    <p className="text-[11px] text-neutral-400">Hội thoại của buổi này không có trên trình duyệt này.</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {items.length > shown && (
        <button type="button" onClick={() => setShown(shown + PAGE)} className="mt-2 text-xs text-neutral-700 underline">
          Xem thêm {Math.min(PAGE, items.length - shown)} buổi
        </button>
      )}
      <div className="mt-3 border-t border-black/5 pt-3 text-[11px] leading-4 text-neutral-400">
        Nội dung hội thoại chỉ lưu trong trình duyệt này, 50 buổi gần nhất.{" "}
        {hasLocal && (
          <button type="button" onClick={onDeleteLocal} className="underline hover:text-red-600">
            Xoá mọi hội thoại trên máy này
          </button>
        )}
      </div>
    </div>
  );
}
