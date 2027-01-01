"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Loader2, Mic, MicOff, Send, SlidersHorizontal } from "lucide-react";
import { useSpeechRecognition } from "@/components/kaiwa/useSpeechRecognition";
import { useVoice } from "@/components/kaiwa/useVoice";
import { VoicePanel } from "@/components/kaiwa/VoicePanel";
import { getApiErrorMessage } from "@/lib/api/flashcard";
import { Bubble } from "@/components/kaiwa/Bubble";
import { HintBox } from "@/components/kaiwa/HintBox";
import { GoalList } from "@/components/kaiwa/GoalList";
import { ModelSelect } from "@/components/kaiwa/ModelSelect";
import { RegisterBadge } from "@/components/kaiwa/ScenarioPicker";
import { SessionResult } from "@/components/kaiwa/SessionResult";
import { finishSession, type FinishResult } from "@/lib/kaiwa/finish";
import { GeminiError, nextReply } from "@/lib/kaiwa/gemini";
import { countTurns, newSessionId, type StoredSession } from "@/lib/kaiwa/session";
import { holdSession, openSessionIds, pruneStored, putStored } from "@/lib/kaiwa/store";
import { hasJapanese } from "@/lib/kaiwa/turn";
import type { ChatMessage, Talk } from "@/lib/kaiwa/types";

interface Props {
  apiKey: string;
  talk: Talk;
  /** Id tài khoản đang đăng nhập */
  owner: string;
  /** Buổi bỏ dở cần nói tiếp */
  resume?: StoredSession;
  /** ADMIN đã bật lưu chi tiết lỗi */
  detailed: boolean;
  onExit: () => void;
}

export function ChatView({ apiKey, talk, owner, resume, detailed, onExit }: Props) {
  const { level, topic, scenario } = talk;
  const [messages, setMessages] = useState<ChatMessage[]>(resume?.messages ?? []);
  const [goalTurns, setGoalTurns] = useState<Record<string, number>>(resume?.goalTurns ?? {});
  const goalsDone = Object.keys(goalTurns);
  const [showScene, setShowScene] = useState(true);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<"reply" | "finish">("reply");
  const [ending, setEnding] = useState(false);
  const [result, setResult] = useState<FinishResult | null>(null);
  const [notStored, setNotStored] = useState(false);
  const [id] = useState(() => resume?.id ?? newSessionId());
  const [startedAt] = useState(() => resume?.startedAt ?? new Date().toISOString());
  const bottomRef = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const speech = useSpeechRecognition((text) => setInput(text));
  const voice = useVoice();
  const [showVoice, setShowVoice] = useState(false);
  const canSpeak = (voice.voices?.length ?? 0) > 0;
  /** Trình duyệt chắc chắn không đọc được thì không ẩn chữ */
  const listenFirst = voice.settings.listenFirst && voice.voices?.length !== 0;
  // Tin đã xét tự đọc. Nói tiếp buổi cũ thì không đọc lại câu cũ
  const readUpTo = useRef(messages.length);

  // Cài đặt có thể đổi trong lúc chờ AI
  const listenFirstRef = useRef(listenFirst);
  listenFirstRef.current = listenFirst;

  const userTurns = countTurns(messages);
  const last = messages[messages.length - 1];

  const patch = (index: number, change: Partial<ChatMessage>) =>
    setMessages((now) => now.map((m, i) => (i === index ? { ...m, ...change } : m)));

  const snapshot = (): StoredSession => ({
    id,
    owner,
    talk,
    startedAt,
    updatedAt: new Date().toISOString(),
    status: "active",
    messages,
    goalTurns,
  });

  const ask = async (history: ChatMessage[]) => {
    setBusy(true);
    setError(null);
    try {
      const turn = await nextReply(apiKey, talk, history, voice.settings.style);
      // Chỉ tính nhiệm vụ khi chính người học vừa nói tiếng Nhật; đã xong thì không mất
      const spoken = history[history.length - 1];
      if (spoken?.role === "user" && hasJapanese(spoken.text)) {
        const at = countTurns(history);
        setGoalTurns((prev) => ({ ...Object.fromEntries(turn.goalsDone.map((g) => [g, at])), ...prev }));
      }
      // Phần sửa thuộc về câu người học vừa nói, là tin cuối của history
      // Lấy từ trạng thái hiện tại: trong lúc chờ, người học có thể vừa bấm hiện chữ ở tin cũ
      setMessages((now) => [
        ...now.map((m, i) => (i === now.length - 1 && m.role === "user" && turn.correction ? { ...m, correction: turn.correction } : m)),
        {
          role: "ai",
          text: turn.reply,
          ...(turn.parseFailed ? { parseFailed: true } : {}),
          ...(turn.hints.length ? { hints: turn.hints } : {}),
          ...(listenFirstRef.current && !turn.parseFailed ? { listen: "hidden" as const } : {}),
        },
      ]);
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
    // Buổi nói tiếp mà AI đã trả lời xong thì đến lượt người học
    if (messages[messages.length - 1]?.role === "ai") setBusy(false);
    else void ask(messages);
    // chỉ chạy khi mở buổi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => holdSession(id), [id]);

  // Tự đọc câu mới của AI. Danh sách giọng có thể tải xong sau câu đầu tiên
  useEffect(() => {
    const index = messages.length - 1;
    if (!canSpeak || index < readUpTo.current || messages[index]?.role !== "ai") return;
    readUpTo.current = messages.length;
    if (voice.settings.autoRead && !messages[index].parseFailed && !speech.listening) voice.speak(index, messages[index].text);
    // chỉ xét khi có tin mới hoặc vừa có giọng đọc
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length, canSpeak]);

  // Lưu sau mỗi tin để đóng tab giữa chừng không mất. Đang kết thúc thì finishSession tự lưu.
  useEffect(() => {
    if (ending || result || userTurns === 0 || messages === resume?.messages) return;
    putStored(snapshot())
      .then(() => setNotStored(false))
      .catch(() => setNotStored(true));
    // snapshot chỉ phụ thuộc các giá trị dưới đây và phần cố định của buổi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, goalTurns, ending, result]);

  // Buổi mới bắt đầu có nội dung: dọn các buổi quá cũ trên máy
  useEffect(() => {
    if (userTurns !== 1) return;
    openSessionIds()
      .then((open) => pruneStored(owner, [...open, id]))
      .catch(() => {});
  }, [userTurns, owner, id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  const send = () => {
    const text = input.trim();
    if (!text || busy) return;
    if (speech.listening) speech.stop();
    voice.stop();
    const history: ChatMessage[] = [...messages, { role: "user", text }];
    setMessages(history);
    setInput("");
    void ask(history);
  };

  // Gửi lại sau lỗi: tin nhắn cuối của người dùng đã nằm trong danh sách
  const retry = () => void ask(messages);

  // Tắt tiếng trước khi bật micro, để micro không thu lại tiếng của máy
  const listen = () => {
    voice.stop();
    speech.start();
  };

  const finish = async (withSummary: boolean) => {
    voice.stop();
    setEnding(true);
    setError(null);
    try {
      setResult(await finishSession(apiKey, snapshot(), detailed, withSummary));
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

  if (result) return <SessionResult result={result} onDone={onExit} />;

  return (
    <div className="mx-auto flex h-[calc(100dvh-9rem)] min-h-[420px] md:h-[calc(100dvh-11rem)] max-w-2xl flex-col">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-neutral-900">{topic}</p>
          <p className="truncate text-[11px] text-neutral-400">N{level} · {userTurns} lượt</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setShowVoice((v) => !v)}
            aria-label="Cài đặt nghe và cách nói"
            aria-expanded={showVoice}
            className={`rounded-full border p-2 ${showVoice ? "border-neutral-900 bg-neutral-900 text-white" : "border-black/10 bg-white text-neutral-700 hover:border-black/30"}`}
          >
            <SlidersHorizontal size={14} />
          </button>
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

      {showVoice && (
        <div className="mb-3 max-h-[45%] shrink-0 overflow-y-auto rounded-xl border border-black/5 bg-white px-4 py-3">
          <VoicePanel voice={voice} />
        </div>
      )}

      {/* Nhường chỗ cho hội thoại khi đang mở cài đặt */}
      {scenario && !showVoice && (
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
          <Bubble
            key={i}
            message={m}
            hidden={listenFirst && m.listen === "hidden"}
            onReveal={() => patch(i, { listen: "revealed" })}
            onSpeak={m.role === "ai" && canSpeak ? () => (voice.speaking === i ? voice.stop() : voice.speak(i, m.text)) : undefined}
            speaking={voice.speaking === i}
          />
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
      {notStored && (
        <p className="mt-2 rounded-xl bg-amber-50 px-4 py-2 text-xs text-amber-800">
          Trình duyệt đang chặn lưu dữ liệu nên hội thoại này sẽ mất nếu bạn đóng tab.
        </p>
      )}
      {speech.error && <p className="mt-2 text-xs text-red-600">{speech.error}</p>}
      {!speech.supported && (
        <p className="mt-2 rounded-xl bg-amber-50 px-4 py-2 text-xs text-amber-800">
          Trình duyệt này chưa hỗ trợ nhận dạng giọng nói. Hãy dùng Chrome hoặc Edge để nói, hoặc gõ câu trả lời.
        </p>
      )}

      {!busy && last?.role === "ai" && last.hints && (
        <HintBox hints={last.hints} level={last.hintLevel ?? 0} onMore={() => patch(messages.length - 1, { hintLevel: (last.hintLevel ?? 0) + 1 })} />
      )}

      <p className="mt-2 text-center text-[10px] text-neutral-400">Nội dung hội thoại được gửi tới Google Gemini. Đừng nói thông tin cá nhân.</p>
      <div className="mt-3 flex items-end gap-2">
        {speech.supported && (
          <button
            type="button"
            onClick={speech.listening ? speech.stop : listen}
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
