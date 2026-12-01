"use client";

import { useEffect, useState } from "react";
import { Clock, ListChecks, Trash2, X } from "lucide-react";
import { RecentWordCard, type RecentWord } from "@/components/RecentWordCard";
import { clearSearchHistory, deleteHistoryItems } from "@/lib/api/dictionary";
import { getApiErrorMessage } from "@/lib/api/flashcard";

/**
 * "Đã tra gần đây": click an item to open that word again. Right-click (long press on a phone) an item to delete it
 * or to start picking several; "Xoá toàn bộ" clears the whole history.
 */
export function SearchHistory({
  items,
  loading,
  onOpen,
  onChanged,
}: {
  items: RecentWord[];
  loading: boolean;
  onOpen: (item: RecentWord) => void;
  onChanged: () => void;
}) {
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("click", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  const run = async (fn: () => Promise<void>) => {
    try {
      setBusy(true);
      setError(null);
      await fn();
      setSelecting(false);
      setPicked(new Set());
      onChanged();
    } catch (err) {
      setError(getApiErrorMessage(err, "Không xoá được, thử lại sau."));
    } finally {
      setBusy(false);
    }
  };

  const remove = (ids: string[]) => run(() => deleteHistoryItems(ids.map(Number)));

  const clearAll = () => {
    if (window.confirm("Xoá toàn bộ lịch sử tra cứu? Không khôi phục lại được.")) {
      void run(() => clearSearchHistory());
    }
  };

  const toggle = (id: string) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const stopSelecting = () => {
    setSelecting(false);
    setPicked(new Set());
  };

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-neutral-500">
        <Clock size={14} strokeWidth={1.75} />
        Đã tra gần đây
        {items.length > 0 && (
          <div className="ml-auto flex items-center gap-1 text-xs">
            {selecting ? (
              <>
                <span className="mr-1 text-neutral-400">Đã chọn {picked.size}</span>
                <button
                  type="button"
                  onClick={() => setPicked(picked.size === items.length ? new Set() : new Set(items.map((i) => i.id)))}
                  className="rounded-full px-3 py-1 text-neutral-600 hover:bg-black/5"
                >
                  {picked.size === items.length ? "Bỏ chọn hết" : "Chọn tất cả"}
                </button>
                <button
                  type="button"
                  disabled={picked.size === 0 || busy}
                  onClick={() => void remove(Array.from(picked))}
                  className="flex items-center gap-1 rounded-full bg-red-600 px-3 py-1 font-medium text-white disabled:opacity-40"
                >
                  <Trash2 size={12} />
                  Xoá
                </button>
                <button
                  type="button"
                  onClick={stopSelecting}
                  aria-label="Huỷ chọn"
                  className="rounded-full p-1.5 text-neutral-500 hover:bg-black/5"
                >
                  <X size={14} />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setSelecting(true)}
                  className="flex items-center gap-1 rounded-full px-3 py-1 text-neutral-600 hover:bg-black/5"
                >
                  <ListChecks size={13} />
                  Chọn để xoá
                </button>
                <button
                  type="button"
                  onClick={clearAll}
                  disabled={busy}
                  className="flex items-center gap-1 rounded-full px-3 py-1 text-red-600 hover:bg-red-50 disabled:opacity-40"
                >
                  <Trash2 size={13} />
                  Xoá toàn bộ
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {error && <p className="mb-2 text-xs text-red-600">{error}</p>}

      {loading ? (
        <div className="py-2 text-xs text-neutral-400">Đang tải lịch sử...</div>
      ) : items.length > 0 ? (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {items.map((item) => (
              <RecentWordCard
                key={item.id}
                word={item}
                selecting={selecting}
                selected={picked.has(item.id)}
                onOpen={() => (selecting ? toggle(item.id) : onOpen(item))}
                onMenu={(x, y) => setMenu({ x, y, id: item.id })}
              />
            ))}
          </div>
          {!selecting && (
            <p className="mt-2 text-[11px] text-neutral-400">Chuột phải (hoặc nhấn giữ) vào một mục để xoá.</p>
          )}
        </>
      ) : (
        <div className="py-2 text-xs text-neutral-400">Chưa có lịch sử tra cứu gần đây.</div>
      )}

      {menu && (
        <div
          role="menu"
          style={{ top: Math.min(menu.y, window.innerHeight - 100), left: Math.min(menu.x, window.innerWidth - 200) }}
          className="fixed z-50 w-48 overflow-hidden rounded-xl border border-black/10 bg-white py-1 text-sm shadow-lg"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const id = menu.id;
              setMenu(null);
              void remove([id]);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-red-600 hover:bg-red-50"
          >
            <Trash2 size={14} />
            Xoá mục này
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const id = menu.id;
              setMenu(null);
              setSelecting(true);
              setPicked(new Set([id]));
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-neutral-700 hover:bg-neutral-50"
          >
            <ListChecks size={14} />
            Chọn nhiều mục
          </button>
        </div>
      )}
    </section>
  );
}
