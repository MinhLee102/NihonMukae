"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import { RequireAuth } from "@/components/flashcard/RequireAuth";
import { ApiKeyPanel } from "@/components/kaiwa/ApiKeyPanel";
import { ChatView } from "@/components/kaiwa/ChatView";
import { KaiwaConsent } from "@/components/kaiwa/KaiwaConsent";
import { EventsConsent } from "@/components/kaiwa/EventsConsent";
import { HistoryList } from "@/components/kaiwa/HistoryList";
import { SessionResult } from "@/components/kaiwa/SessionResult";
import { UnfinishedSessions } from "@/components/kaiwa/UnfinishedSessions";
import { ScenarioPicker } from "@/components/kaiwa/ScenarioPicker";
import { VoiceCard } from "@/components/kaiwa/VoicePanel";
import { getConsent, withdrawConsent, type ConsentStatus } from "@/lib/api/consent";
import { getApiErrorMessage } from "@/lib/api/flashcard";
import { deleteKaiwaSession, listKaiwaSessions, type KaiwaSessionDto } from "@/lib/api/kaiwa";
import { loadCustomScenarios } from "@/lib/kaiwa/customScenarios";
import { parseLink } from "@/lib/kaiwa/deepLink";
import { finishSession, flushPending, type FinishResult } from "@/lib/kaiwa/finish";
import { GeminiError, clearApiKey, suggestTopics } from "@/lib/kaiwa/gemini";
import { GROUP_LABEL, SCENARIOS, type Scenario, type ScenarioGroup } from "@/lib/kaiwa/scenarios";
import { mergeHistory, type HistoryItem, type StoredSession } from "@/lib/kaiwa/session";
import { listStored, openSessionIds, putStored, removeStored } from "@/lib/kaiwa/store";
import type { Talk } from "@/lib/kaiwa/types";
import { useAuthStore } from "@/store/authStore";

const LEVELS = [5, 4, 3, 2, 1];
/** "free" là chủ đề tự do, còn lại là nhóm kịch bản */
type Tab = ScenarioGroup | "free";
const TABS: Tab[] = ["business", "zatsudan", "onboarding", "custom", "free"];

function KaiwaHome() {
  const owner = useAuthStore((s) => s.user?.id ?? "");
  const isAdmin = useAuthStore((s) => s.user?.role === "ADMIN");
  const [apiKey, setApiKey] = useState("");
  // Chỉ đọc link lúc mở trang
  const params = useSearchParams();
  const [parsed] = useState(() => parseLink(new URLSearchParams(params.toString()), [...SCENARIOS, ...loadCustomScenarios()]));
  const link = parsed && "scenario" in parsed ? parsed : null;
  const linkError = parsed && "error" in parsed ? parsed.error : null;
  const [autostart, setAutostart] = useState(link?.autostart ?? false);
  const [level, setLevel] = useState(link?.level ?? 4);
  const [topic, setTopic] = useState("");
  const [topics, setTopics] = useState<string[]>([]);
  const [suggesting, setSuggesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chat, setChat] = useState<{ talk: Talk; resume?: StoredSession } | null>(null);
  const [tab, setTab] = useState<Tab>(link?.scenario.group ?? "business");
  const [scenario, setScenario] = useState<Scenario | null>(link?.scenario ?? null);
  const [history, setHistory] = useState<KaiwaSessionDto[] | null>(null);
  const [stored, setStored] = useState<StoredSession[]>([]);
  const [summarizing, setSummarizing] = useState<string | null>(null);
  const [result, setResult] = useState<FinishResult | null>(null);
  const [eventsConsent, setEventsConsent] = useState<ConsentStatus | null>(null);
  const [consent, setConsent] = useState<ConsentStatus | null>(null);
  const [consentError, setConsentError] = useState<string | null>(null);

  const reload = useCallback(() => {
    listKaiwaSessions()
      .then(setHistory)
      .catch(() => setHistory([]));
    // Buổi đang chat ở tab khác không phải buổi bỏ dở
    Promise.all([listStored(owner), openSessionIds()])
      .then(([list, open]) => setStored(list.filter((s) => s.status !== "active" || !open.includes(s.id))))
      .catch(() => setStored([]));
  }, [owner]);

  useEffect(reload, [reload]);

  // Gửi lại các tóm tắt còn chờ. ADMIN thì phải biết trạng thái đồng ý trước, để không gửi thiếu chi tiết.
  const accepted = consent?.accepted ?? false;
  useEffect(() => {
    if (!accepted || !owner) return;
    void (async () => {
      const events = isAdmin ? await getConsent("kaiwa_events") : null;
      setEventsConsent(events);
      if ((await flushPending(owner, events?.accepted ?? false)) > 0) reload();
    })().catch(() => {});
  }, [accepted, owner, isAdmin, reload]);

  useEffect(() => {
    getConsent("kaiwa")
      .then(setConsent)
      .catch((err) => setConsentError(getApiErrorMessage(err, "Không kiểm tra được trạng thái đồng ý.")));
  }, []);

  // Link có autostart: vào thẳng buổi khi đã đồng ý và có key. Chưa có thì chờ người dùng nhập xong.
  useEffect(() => {
    if (!autostart || !link || !accepted || !apiKey) return;
    setAutostart(false);
    // Bỏ tham số khỏi địa chỉ, để tải lại trang không mở thêm một buổi mới
    window.history.replaceState(null, "", "/kaiwa");
    setChat({ talk: { level, topic: link.scenario.titleVi, scenario: link.scenario } });
  }, [autostart, link, accepted, apiKey, level]);

  const detailed = eventsConsent?.accepted ?? false;
  const items = useMemo(() => mergeHistory(history ?? [], stored), [history, stored]);
  const unfinished = stored.filter((s) => s.status === "active");

  const withdraw = async () => {
    if (!window.confirm("Rút lại đồng ý? Key Gemini lưu trong trình duyệt này cũng sẽ bị xoá và bạn cần đồng ý lại để dùng Kaiwa.")) return;
    try {
      setConsent(await withdrawConsent("kaiwa"));
      clearApiKey();
      setApiKey("");
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  };

  const suggest = async () => {
    setSuggesting(true);
    setError(null);
    try {
      setTopics(await suggestTopics(apiKey, level));
    } catch (err) {
      setError(err instanceof GeminiError ? err.message : "Không lấy được gợi ý.");
    } finally {
      setSuggesting(false);
    }
  };

  const remove = async (item: HistoryItem) => {
    if (!window.confirm("Xoá buổi hội thoại này?")) return;
    try {
      if (item.server) await deleteKaiwaSession(item.server.id);
      if (item.local) await removeStored([item.local.id]);
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
    reload();
  };

  const removeLocal = async () => {
    const ids = stored.map((s) => s.id);
    const unsent = stored.filter((s) => s.status === "pending").length;
    const lost = [
      unsent > 0 ? `${unsent} tóm tắt chưa gửi được cũng sẽ mất.` : "",
      unfinished.length > 0 ? `${unfinished.length} buổi chưa kết thúc cũng bị xoá.` : "",
    ].join(" ");
    if (!window.confirm(`Xoá hẳn ${ids.length} hội thoại của bạn trên trình duyệt này? Tóm tắt trong tài khoản vẫn còn. ${lost}`.trim())) return;
    await removeStored(ids).catch(() => setError("Trình duyệt đang chặn lưu dữ liệu nên không xoá được."));
    reload();
  };

  const summarizeOld = async (s: StoredSession) => {
    setSummarizing(s.id);
    setError(null);
    try {
      setResult(await finishSession(apiKey, s, detailed));
    } catch (err) {
      setError(err instanceof GeminiError ? err.message : getApiErrorMessage(err));
    } finally {
      setSummarizing(null);
    }
  };

  const skip = async (s: StoredSession) => {
    await putStored({ ...s, status: "skipped", endedAt: s.updatedAt }).catch(() => setError("Trình duyệt đang chặn lưu dữ liệu."));
    reload();
  };

  const leave = () => {
    setChat(null);
    setResult(null);
    setTopics([]);
    reload();
  };

  if (result) return <SessionResult result={result} onDone={leave} />;
  if (chat) {
    return <ChatView apiKey={apiKey} talk={chat.talk} resume={chat.resume} owner={owner} detailed={detailed} onExit={leave} />;
  }

  const free = tab === "free";
  const canStart = apiKey !== "" && (free ? topic.trim() !== "" : scenario !== null);
  const start = () => setChat({ talk: free || !scenario ? { level, topic: topic.trim() } : { level, topic: scenario.titleVi, scenario } });

  if (consentError) return <p className="py-20 text-center text-sm text-red-600">{consentError}</p>;
  if (!consent) return <p className="py-20 text-center text-sm text-neutral-400">Đang tải...</p>;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-8">
        <p className="flex items-center gap-3 text-[11px] tracking-widest text-neutral-400">
          会話 <span className="h-px w-10 bg-black/10" />
        </p>
        <h1 className="mt-3 text-3xl font-semibold text-neutral-900">Kaiwa</h1>
        <p className="mt-2 text-sm text-neutral-400">
          Luyện hội thoại tiếng Nhật với AI theo tình huống thật hoặc chủ đề bạn chọn. Bạn nói hoặc gõ, AI trả lời và nhẹ nhàng sửa lỗi bằng tiếng Việt.
        </p>
      </div>

      {!consent.accepted ? (
        <KaiwaConsent version={consent.currentVersion} onAccepted={() => setConsent({ ...consent, accepted: true })} />
      ) : (
      <div className="space-y-5">
        <UnfinishedSessions
          sessions={unfinished}
          hasKey={apiKey !== ""}
          busyId={summarizing}
          onResume={(s) => setChat({ talk: s.talk, resume: s })}
          onSummarize={summarizeOld}
          onSkip={skip}
        />

        {linkError && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm leading-5 text-amber-800">{linkError}</p>}
        {autostart && link && !apiKey && (
          <p className="rounded-xl bg-sky-50 px-4 py-3 text-sm leading-5 text-sky-900">
            Nhập key Gemini để vào thẳng kịch bản &ldquo;{link.scenario.titleVi}&rdquo; (N{level}).
          </p>
        )}

        <ApiKeyPanel onChange={setApiKey} />

        <div className="rounded-2xl border border-black/5 bg-white p-5">
          <p className="mb-3 text-xs font-semibold text-neutral-900">1. Trình độ</p>
          <div className="grid grid-cols-5 gap-2">
            {LEVELS.map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => {
                  setLevel(l);
                  setTopics([]);
                }}
                className={`rounded-xl border py-2.5 text-sm font-medium transition ${
                  level === l ? "border-neutral-900 bg-neutral-900 text-white" : "border-black/10 text-neutral-600 hover:border-black/30"
                }`}
              >
                N{l}
              </button>
            ))}
          </div>

          <p className="mb-3 mt-6 text-xs font-semibold text-neutral-900">2. Tình huống</p>
          <div role="tablist" aria-label="Loại tình huống" className="mb-3 flex flex-wrap gap-1.5">
            {TABS.map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => {
                  setTab(t);
                  setScenario(null);
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs transition ${
                  tab === t ? "bg-neutral-900 text-white" : "border border-black/10 text-neutral-600 hover:border-black/30"
                }`}
              >
                {t === "free" ? "Chủ đề tự do" : GROUP_LABEL[t]}
              </button>
            ))}
          </div>
          {tab !== "free" ? (
            <ScenarioPicker group={tab} level={level} selected={scenario} onSelect={setScenario} onCustomised={() => setTab("custom")} />
          ) : (
            <>
              <input
                value={topic}
                maxLength={150}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Nhập chủ đề, ví dụ: đặt món ở nhà hàng"
                aria-label="Chủ đề"
                className="w-full rounded-lg border border-black/10 px-3 py-2 text-sm outline-none focus:border-black/40"
              />
              <button
                type="button"
                onClick={suggest}
                disabled={!apiKey || suggesting}
                className="mt-3 flex items-center gap-1.5 rounded-full border border-black/10 px-4 py-2 text-xs text-neutral-700 hover:border-black/30 disabled:opacity-40"
              >
                {suggesting ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                Gợi ý 3 chủ đề cho N{level}
              </button>
              {topics.length > 0 && (
                <div className="mt-3 flex flex-col gap-2">
                  {topics.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTopic(t)}
                      className={`rounded-xl border px-4 py-2.5 text-left text-sm transition ${
                        topic === t ? "border-neutral-900 bg-[#F5F3EE]" : "border-black/10 hover:border-black/30"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          <p className="mb-3 mt-6 text-xs font-semibold text-neutral-900">3. Nghe và cách nói</p>
          <VoiceCard />

          {error && <p className="mt-3 text-xs text-red-600">{error}</p>}

          <button
            type="button"
            onClick={start}
            disabled={!canStart}
            className="mt-6 w-full rounded-full bg-neutral-900 py-3 text-sm font-medium text-white transition disabled:opacity-40"
          >
            {!apiKey ? "Nhập key Gemini để bắt đầu" : canStart ? "Bắt đầu hội thoại" : free ? "Nhập chủ đề để bắt đầu" : "Chọn kịch bản để bắt đầu"}
          </button>
        </div>

        <HistoryList items={items} serverCount={history?.length ?? 0} onDelete={remove} onDeleteLocal={removeLocal} />

        {eventsConsent && <EventsConsent status={eventsConsent} onChange={setEventsConsent} />}

        <p className="text-center text-[11px] text-neutral-400">
          Bạn đã đồng ý gửi nội dung hội thoại tới Google.{" "}
          <button type="button" onClick={withdraw} className="underline hover:text-red-600">
            Rút lại đồng ý
          </button>{" "}
          ·{" "}
          <Link href="/privacy" className="underline">
            Chính sách quyền riêng tư
          </Link>
        </p>
      </div>
      )}
    </div>
  );
}

export default function KaiwaPage() {
  return (
    <RequireAuth message="Bạn cần đăng nhập để dùng Kaiwa.">
      <Suspense>
        <KaiwaHome />
      </Suspense>
    </RequireAuth>
  );
}
