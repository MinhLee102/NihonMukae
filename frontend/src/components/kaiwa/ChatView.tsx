"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Loader2, Mic, MicOff, Send } from "lucide-react";
import { useSpeechRecognition } from "@/components/kaiwa/useSpeechRecognition";
import { getApiErrorMessage } from "@/lib/api/flashcard";
import { saveKaiwaSession } from "@/lib/api/kaiwa";
import { CorrectionCard } from "@/components/kaiwa/CorrectionCard";
import { GoalList } from "@/components/kaiwa/GoalList";
import { ModelSelect } from "@/components/kaiwa/ModelSelect";
import { RegisterBadge } from "@/components/kaiwa/ScenarioPicker";
import { GeminiError, nextReply, summarize } from "@/lib/kaiwa/gemini";
import { hasJapanese } from "@/lib/kaiwa/turn";
import type { ChatMessage, Talk } from "@/lib/kaiwa/types";

interface Props {
  apiKey: string;
  talk: Talk;
  onExit: () => void;
}

function Bubble({ message }: { message: ChatMessage }) {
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

export function ChatView({ apiKey, talk, onExit }: Props) {
  const { level, topic, scenario } = talk;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [goalsDone, setGoalsDone] = useState<string[]>([]);
  const [showScene, setShowScene] = useState(true);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<"reply" | "finish">("reply");
  const [ending, setEnding] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const startedAt = useRef(new Date().toISOString());
  const bottomRef = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const speech = useSpeechRecognition((text) => setInput(text));

  const userTurns = messages.filter((m) => m.role === "user").length;

  const ask = async (history: ChatMessage[]) => {
    setBusy(true);
    setError(null);
    try {
      const turn = await nextReply(apiKey, talk, history);
      // Chỉ tính nhiệm vụ khi chính người học vừa nói tiếng Nhật; đã xong thì không mất
      const last = history[history.length - 1];
      if (last?.role === "user" && hasJapanese(last.text)) {
        setGoalsDone((prev) => Array.from(new Set([...prev, ...turn.goalsDone])));
      }
      // Phần sửa thuộc về câu người học vừa nói, là tin cuối của history
      const said = history.map((m, i) =>
        i === history.length - 1 && m.role === "user" && turn.correction ? { ...m, correction: turn.correction } : m
      );
      setMessages([...said, { role: "ai", text: turn.reply, ...(turn.parseFailed ? { parseFailed: true } : {}) }]);
    } catch (err) {
      setFailed("reply");
      setError(err instanceof GeminiError ? err.message : "Có lỗi khi gọi Gemini.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (started.current) return; // Strict Mode chạy effect hai lần
    started.current = true;
    void ask([]);
    // chỉ chạy khi mở buổi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  const send = () => {
    const text = input.trim();
    if (!text || busy) return;
    if (speech.listening) speech.stop();
    const history: ChatMessage[] = [...messages, { role: "user", text }];
    setMessages(history);
    setInput("");
    void ask(history);
  };

  // Gửi lại sau lỗi: tin nhắn cuối của người dùng đã nằm trong danh sách
  const retry = () => void ask(messages);

  const finish = async (withSummary: boolean) => {
    setEnding(true);
    setError(null);
    try {
      const text = withSummary
        ? await summarize(apiKey, talk, messages, goalsDone)
        : "Buổi này chưa có tóm tắt (không tạo được nhận xét từ Gemini).";
      await saveKaiwaSession({ level, topic, summary: text, turns: userTurns, startedAt: startedAt.current });
      setSummary(text);
    } catch (err) {
      setFailed("finish");
      setError(err instanceof GeminiError ? err.message : getApiErrorMessage(err, "Không lưu được buổi hội thoại."));
    } finally {
      setEnding(false);
    }
  };

  const end = () => {
    if (userTurns === 0) return onExit();
    void finish(true);
  };

  if (summary !== null) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-black/5 bg-white p-6">
        <p className="text-[10px] tracking-widest text-neutral-400">TÓM TẮT BUỔI HỘI THOẠI</p>
        <h2 className="mt-2 text-lg font-semibold text-neutral-900">{topic}</h2>
        {scenario && (
          <div className="mt-4 rounded-xl bg-[#F5F3EE] px-4 py-3">
            <p className="mb-1.5 text-xs font-semibold text-neutral-900">
              Nhiệm vụ: {goalsDone.length}/{scenario.goals.length}
            </p>
            <GoalList goals={scenario.goals} done={goalsDone} />
          </div>
        )}
        <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-neutral-700">{summary}</p>
        <button type="button" onClick={onExit} className="mt-6 rounded-full bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white">
          Xong
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex h-[calc(100dvh-9rem)] min-h-[420px] md:h-[calc(100dvh-11rem)] max-w-2xl flex-col">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-neutral-900">{topic}</p>
          <p className="text-[11px] text-neutral-400">N{level} · {userTurns} lượt của bạn</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <ModelSelect />
          <button
            type="button"
            onClick={end}
            disabled={ending}
            className="shrink-0 rounded-full border border-black/10 bg-white px-4 py-2 text-xs text-neutral-700 hover:border-black/30 disabled:opacity-50"
          >
            {ending ? "Đang tóm tắt..." : "Kết thúc"}
          </button>
        </div>
      </div>

      {scenario && (
        <div className="mb-3 rounded-xl border border-black/5 bg-white px-4 py-2.5">
          <button
            type="button"
            onClick={() => setShowScene((v) => !v)}
            aria-expanded={showScene}
            className="flex w-full items-center gap-2 text-left text-xs font-semibold text-neutral-900"
          >
            <span className="mr-auto tabular-nums">
              Nhiệm vụ {goalsDone.length}/{scenario.goals.length}
            </span>
            <RegisterBadge register={scenario.register} />
            <ChevronDown size={14} className={`shrink-0 text-neutral-400 transition ${showScene ? "rotate-180" : ""}`} />
          </button>
          {showScene && (
            <div className="mt-2 max-h-40 overflow-y-auto">
              <GoalList goals={scenario.goals} done={goalsDone} />
              {scenario.keyPhrases.length > 0 && (
                <details className="mt-2 text-xs text-neutral-500">
                  <summary className="cursor-pointer">Cụm từ nên dùng</summary>
                  <ul className="mt-1.5 space-y-1.5">
                    {scenario.keyPhrases.map((p) => (
                      <li key={p.ja}>
                        <span lang="ja" className="block text-[13px] text-neutral-900">
                          {p.ja}
                        </span>
                        {p.vi}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <details className="mt-2 text-xs leading-5 text-neutral-500">
                <summary className="cursor-pointer">Bối cảnh</summary>
                <p className="mt-1 break-words">{scenario.setting}</p>
                <p className="break-words">AI: {scenario.aiRole}</p>
                <p className="break-words">Bạn: {scenario.userRole}</p>
              </details>
            </div>
          )}
        </div>
      )}

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto rounded-2xl bg-[#F5F3EE] p-4">
        {messages.map((m, i) => (
          <Bubble key={i} message={m} />
        ))}
        {busy && (
          <div className="flex items-center gap-2 text-xs text-neutral-400">
            <Loader2 size={14} className="animate-spin" /> {scenario ? "AI" : "Giáo viên"} đang trả lời...
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div className="mt-2 flex items-center justify-between gap-3 rounded-xl bg-red-50 px-4 py-2.5 text-xs text-red-700">
          <span>{error}</span>
          <span className="flex shrink-0 gap-3">
            <button type="button" onClick={failed === "finish" ? () => finish(true) : retry} className="underline">
              Thử lại
            </button>
            {failed === "finish" && (
              <button type="button" onClick={() => finish(false)} className="underline">
                Lưu không tóm tắt
              </button>
            )}
          </span>
        </div>
      )}
      {speech.error && <p className="mt-2 text-xs text-red-600">{speech.error}</p>}
      {!speech.supported && (
        <p className="mt-2 rounded-xl bg-amber-50 px-4 py-2 text-xs text-amber-800">
          Trình duyệt này chưa hỗ trợ nhận dạng giọng nói. Hãy dùng Chrome hoặc Edge để nói, hoặc gõ câu trả lời.
        </p>
      )}

      <p className="mt-2 text-center text-[10px] text-neutral-400">Nội dung hội thoại được gửi tới Google Gemini. Đừng nói thông tin cá nhân.</p>
      <div className="mt-3 flex items-end gap-2">
        {speech.supported && (
          <button
            type="button"
            onClick={speech.listening ? speech.stop : speech.start}
            disabled={busy}
            aria-label={speech.listening ? "Dừng nói" : "Nói"}
            aria-pressed={speech.listening}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition disabled:opacity-40 ${
              speech.listening ? "bg-red-600 text-white" : "border border-black/10 bg-white text-neutral-700 hover:border-black/30"
            }`}
          >
            {speech.listening ? <MicOff size={18} /> : <Mic size={18} />}
          </button>
        )}
        <textarea
          lang="ja"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          rows={1}
          placeholder={speech.listening ? "Đang nghe, hãy nói tiếng Nhật..." : "Nói hoặc gõ câu trả lời của bạn"}
          className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border border-black/10 bg-white px-4 py-2.5 text-[15px] outline-none focus:border-black/40"
        />
        <button
          type="button"
          onClick={send}
          disabled={busy || !input.trim()}
          aria-label="Gửi"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-white disabled:opacity-40"
        >
          <Send size={16} />
        </button>
      </div>
    </div>
  );
}
