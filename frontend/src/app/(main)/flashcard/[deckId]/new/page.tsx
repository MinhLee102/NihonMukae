"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Check, ChevronLeft, Loader2, Plus, Search } from "lucide-react";
import { cardFontClass } from "@/lib/japanese";
import { RequireAuth } from "@/components/flashcard/RequireAuth";
import { createCard, getApiErrorMessage, type CardInput } from "@/lib/api/flashcard";
import { searchDictionary, searchKanji } from "@/lib/api/dictionary";
import { grammarLevels, searchGrammar } from "@/lib/api/grammar";

type Mode = "custom" | "word" | "kanji" | "grammar";

const MODES: { id: Mode; label: string; placeholder: string }[] = [
  { id: "custom", label: "Tự viết", placeholder: "" },
  { id: "word", label: "Từ vựng", placeholder: "日本, nihon, Nhật Bản..." },
  { id: "kanji", label: "Hán tự", placeholder: "食, thực, ăn, ショク..." },
  { id: "grammar", label: "Ngữ pháp", placeholder: "ゆえに, yueni, vì..." },
];

/** One search result that can be added as a card. */
interface Hit {
  key: string;
  title: string;
  sub: string;
  meaning: string;
  input: CardInput;
}

const clean = (s: string) => s.replace(/^◆\s*/, "").replace(/[.。]\s*$/, "");

async function find(mode: Mode, q: string): Promise<Hit[]> {
  if (mode === "word") {
    const res = await searchDictionary(q, 0, 20, false);
    return (res.data?.results?.content ?? []).map((w) => ({
      key: `w${w.id}`,
      title: w.headword,
      sub: w.kana && w.kana !== w.headword ? w.kana : "",
      meaning: clean(w.meanings[0]?.meaning ?? ""),
      input: { wordId: w.id },
    }));
  }
  if (mode === "kanji") {
    return (await searchKanji(q)).map((k) => ({
      key: `k${k.kanji}`,
      title: k.kanji,
      sub: k.hanViet.slice(0, 2).join(", ").toUpperCase(),
      meaning: k.meaningVi ? clean(k.meaningVi) : k.meaningsEn.slice(0, 3).join(", "),
      input: { kanji: k.kanji },
    }));
  }
  return (await searchGrammar(q)).map((g) => ({
    key: `g${g.id}`,
    title: g.pattern,
    sub: grammarLevels(g),
    meaning: g.meaning,
    input: { grammarId: g.id },
  }));
}

/** Search the dictionary, kanji or grammar and add results to the deck in one click each. */
function SearchAdd({ deckId, mode, onAdded }: { deckId: string; mode: Exclude<Mode, "custom">; onAdded: () => void }) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [searching, setSearching] = useState(false);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setHits([]);
      return;
    }
    let alive = true;
    const timer = setTimeout(() => {
      setSearching(true);
      find(mode, q)
        .then((list) => alive && setHits(list))
        .catch(() => alive && setHits([]))
        .finally(() => alive && setSearching(false));
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, mode]);

  const add = async (hit: Hit) => {
    try {
      setBusy(hit.key);
      setError(null);
      await createCard(deckId, hit.input);
      setAdded((s) => new Set(s).add(hit.key));
      onAdded();
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const hint =
    mode === "kanji"
      ? "Thẻ Hán tự: mặt trước là chữ Hán và vài từ chứa nó; mặt sau là Hán Việt, âm On, Kun, nghĩa và cách đọc các từ đó."
      : mode === "grammar"
        ? "Thẻ ngữ pháp: mặt trước là mẫu và một câu ví dụ; mặt sau là nghĩa, cách dùng và nghĩa câu ví dụ."
        : "Thẻ từ vựng: mặt trước là từ và cách đọc, mặt sau là nghĩa và một câu ví dụ.";

  return (
    <div className="mx-auto w-full max-w-2xl p-4 sm:p-8">
      <div className="flex items-center gap-3 rounded-full border border-black/10 bg-white px-4 py-2.5">
        {searching ? (
          <Loader2 size={16} className="shrink-0 animate-spin text-neutral-400" />
        ) : (
          <Search size={16} className="shrink-0 text-neutral-400" />
        )}
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={MODES.find((m) => m.id === mode)?.placeholder}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-neutral-400"
        />
      </div>
      <p className="mt-2 px-2 text-xs text-neutral-400">{hint}</p>
      {error && <p className="mt-2 px-2 text-sm text-red-600">{error}</p>}

      <ul className="mt-4 flex flex-col gap-2">
        {hits.map((h) => {
          const done = added.has(h.key);
          return (
            <li key={h.key} className="flex items-center gap-3 rounded-2xl border border-black/5 bg-white px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-2">
                  <span className={`${mode === "kanji" ? "font-serif text-2xl" : "text-base font-bold"} text-neutral-900`}>
                    {h.title}
                  </span>
                  {h.sub && <span className="text-xs text-neutral-500">{h.sub}</span>}
                </p>
                <p className="line-clamp-1 text-sm text-neutral-600">{h.meaning}</p>
              </div>
              <button
                type="button"
                onClick={() => void add(h)}
                disabled={done || busy === h.key}
                className={`flex shrink-0 items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  done ? "bg-emerald-50 text-emerald-700" : "bg-neutral-900 text-white disabled:opacity-50"
                }`}
              >
                {done ? <Check size={13} /> : <Plus size={13} />}
                {done ? "Đã thêm" : "Thêm"}
              </button>
            </li>
          );
        })}
      </ul>
      {query.trim() && !searching && hits.length === 0 && (
        <p className="py-10 text-center text-sm text-neutral-400">Không tìm thấy kết quả nào.</p>
      )}
    </div>
  );
}

function NewCardForm() {
  const { deckId } = useParams<{ deckId: string }>();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("custom");
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedCount, setSavedCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!front.trim() || !back.trim()) {
      setError("Cần nhập cả mặt trước và mặt sau");
      return;
    }
    try {
      setSaving(true);
      setError(null);
      await createCard(deckId, { front, back });
      setSavedCount((n) => n + 1);
      setFront("");
      setBack("");
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="-mx-4 -my-8 flex h-full flex-col md:-mx-8">
      <div className="flex flex-wrap items-center gap-3 border-b border-black/5 px-4 py-4 text-sm sm:px-6">
        <button
          type="button"
          onClick={() => router.push(`/flashcard/${deckId}`)}
          className="flex items-center gap-1 text-neutral-500 hover:text-neutral-800"
        >
          <ChevronLeft size={14} />
          Quay lại
        </button>
        <span className="font-medium text-neutral-900">Tạo flashcard mới</span>
        {savedCount > 0 && <span className="text-xs text-emerald-600">Đã lưu {savedCount} thẻ</span>}
        {mode === "custom" && (
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="ml-auto rounded-full bg-neutral-900 px-5 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {saving ? "Đang lưu..." : "Lưu thẻ"}
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2 px-4 pt-4 sm:px-6">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => {
              setMode(m.id);
              setError(null);
            }}
            className={`rounded-full px-4 py-1.5 text-sm transition ${
              mode === m.id ? "bg-neutral-900 text-white" : "border border-black/10 text-neutral-600 hover:bg-neutral-50"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {mode === "custom" ? (
        <>
          {error && <p className="px-6 pt-3 text-sm text-red-600">{error}</p>}
          <div className="grid flex-1 grid-cols-1 md:grid-cols-2 md:divide-x md:divide-black/5">
            <div className="flex flex-col items-center justify-center gap-3 p-8">
              <span className="text-[10px] tracking-widest text-neutral-400">MẶT TRƯỚC</span>
              <textarea
                value={front}
                onChange={(e) => setFront(e.target.value)}
                placeholder="日本語..."
                className={`h-80 w-[28rem] max-w-full resize-none rounded-2xl bg-white p-6 ${cardFontClass(front)} text-4xl text-neutral-900 shadow-md outline-none placeholder:text-neutral-300`}
              />
              <span className="text-xs text-neutral-500">Từ vựng, kanji hoặc mẫu câu</span>
            </div>
            <div className="flex flex-col items-center justify-center gap-3 p-8">
              <span className="text-[10px] tracking-widest text-neutral-400">MẶT SAU</span>
              <textarea
                value={back}
                onChange={(e) => setBack(e.target.value)}
                placeholder="Nghĩa, phiên âm, ví dụ..."
                className="h-80 w-[28rem] max-w-full resize-none rounded-2xl bg-[#1A1A1A] p-6 text-3xl text-white shadow-md outline-none placeholder:text-neutral-500"
              />
              <span className="text-xs text-neutral-500">Nghĩa, phiên âm hoặc ví dụ</span>
            </div>
          </div>
        </>
      ) : (
        <SearchAdd key={mode} deckId={deckId} mode={mode} onAdded={() => setSavedCount((n) => n + 1)} />
      )}
    </div>
  );
}

export default function NewCardPage() {
  return (
    <RequireAuth>
      <NewCardForm />
    </RequireAuth>
  );
}
