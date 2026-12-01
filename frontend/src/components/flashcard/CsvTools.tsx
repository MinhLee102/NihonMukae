"use client";

import { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { getApiErrorMessage, importCards, MAX_IMPORT, type CardDto, type ImportResult } from "@/lib/api/flashcard";
import { cardsToCsv, csvToRows } from "@/lib/flashcardCsv";

/** Export the deck to CSV, and import cards from a CSV or TSV file (this app's export, Quizlet or Anki). */
export function CsvTools({
  deckId,
  deckName,
  cards,
  onImported,
}: {
  deckId: string;
  deckName: string;
  cards: CardDto[];
  onImported: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const exportCsv = () => {
    const blob = new Blob([cardsToCsv(cards)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${deckName.replace(/[\\/:*?"<>|]+/g, "_").trim() || "flashcard"}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const importFile = async (file: File) => {
    setError(null);
    setResult(null);
    try {
      const rows = csvToRows(await file.text());
      if (rows.length === 0) {
        setError("Không đọc được thẻ nào trong file.");
        return;
      }
      if (rows.length > MAX_IMPORT) {
        setError(`File có ${rows.length} thẻ, mỗi lần nhập tối đa ${MAX_IMPORT}. Hãy chia file nhỏ hơn.`);
        return;
      }
      setBusy(true);
      setResult(await importCards(deckId, rows));
      onImported();
    } catch (err) {
      setError(getApiErrorMessage(err, "Không nhập được file."));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="mb-4 rounded-2xl border border-black/5 bg-white px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-xs text-neutral-500">
          File CSV: cột type, front, back, ref. Nhập được cả file 2 cột (mặt trước, mặt sau) từ Quizlet hoặc Anki.
        </span>
        <button
          type="button"
          onClick={exportCsv}
          disabled={cards.length === 0}
          className="flex items-center gap-1 rounded-full border border-black/10 px-3.5 py-1.5 text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
        >
          <Download size={14} />
          Xuất CSV
        </button>
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy}
          className="flex items-center gap-1 rounded-full border border-black/10 px-3.5 py-1.5 text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
        >
          <Upload size={14} />
          {busy ? "Đang nhập..." : "Nhập CSV"}
        </button>
        <input
          ref={input}
          type="file"
          accept=".csv,.tsv,.txt,text/csv,text/plain"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void importFile(file);
          }}
        />
      </div>
      {error && <p className="mt-2 text-red-600">{error}</p>}
      {result && (
        <div className="mt-2 text-neutral-700">
          Đã thêm {result.added} thẻ{result.skipped > 0 && `, bỏ qua ${result.skipped} dòng`}.
          {result.problems.length > 0 && (
            <ul className="mt-1 max-h-32 overflow-y-auto text-xs text-amber-700">
              {result.problems.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
