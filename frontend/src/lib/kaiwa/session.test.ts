import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { KaiwaSessionDto } from "@/lib/api/kaiwa";
import { finishSession, flushPending } from "@/lib/kaiwa/finish";
import { summarize } from "@/lib/kaiwa/gemini";
import { SCENARIOS } from "@/lib/kaiwa/scenarios";
import { buildEvents, buildPayload, exportText, mergeHistory, newSessionId, toPrune, type StoredSession } from "@/lib/kaiwa/session";
import { localSummary, parseSummary, summaryText, type SessionSummary } from "@/lib/kaiwa/summary";
import type { Correction } from "@/lib/kaiwa/types";

const mocks = vi.hoisted(() => ({ save: vi.fn(), db: new Map<string, unknown>(), blocked: false }));
vi.mock("@/lib/api/kaiwa", () => ({ saveKaiwaSession: mocks.save }));
vi.mock("@/lib/kaiwa/store", () => ({
  putStored: async (s: StoredSession) => {
    if (mocks.blocked) throw new Error("blocked");
    mocks.db.set(s.id, s);
  },
  markSaved: async (id: string) => void mocks.db.set(id, { ...(mocks.db.get(id) as StoredSession), status: "saved" }),
  listStored: async (owner: string) => (Array.from(mocks.db.values()) as StoredSession[]).filter((s) => s.owner === owner),
}));

const fix: Correction = { original: "社長が参ります", corrected: "社長がいらっしゃいます", type: "register", explanationVi: "Dùng 尊敬語" };
const scenario = SCENARIOS.find((s) => s.id === "mistake-apology")!;
const session: StoredSession = {
  id: "11111111-1111-4111-8111-111111111111",
  owner: "u1",
  talk: { level: 2, topic: scenario.titleVi, scenario },
  startedAt: "2026-12-25T01:00:00.000Z",
  updatedAt: "2026-12-25T01:09:00.000Z",
  status: "active",
  goalTurns: { g1: 1, g3: 3 },
  messages: [
    { role: "ai", text: "どうしましたか。" },
    { role: "user", text: "社長が参ります。", correction: fix },
    { role: "ai", text: "raw", parseFailed: true },
    { role: "user", text: "Tôi gửi nhầm", correction: { ...fix, original: "Tôi gửi nhầm", type: "vocab" } },
    { role: "ai", text: "はい。" },
    { role: "user", text: "申し訳ございません。" },
  ],
};
const summary: SessionSummary = { summaryVi: "Tốt", errors: [fix], newPhrases: [{ ja: "確認不足", vi: "kiểm tra chưa kỹ" }], tip: "Luyện 謙譲語" };
const reply = (text: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }));

beforeEach(() => {
  mocks.db.clear();
  mocks.save.mockReset();
  mocks.blocked = false;
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
});
afterEach(() => vi.unstubAllGlobals());

describe("tóm tắt có cấu trúc", () => {
  it("đọc đúng, cắt theo giới hạn, bỏ mục sai cấu trúc", () => {
    const parsed = parseSummary(
      JSON.stringify({
        summaryVi: " ok ",
        errors: [null, 3, { original: "x" }, ...Array(9).fill(fix)],
        newPhrases: [null, { ja: "", vi: "x" }, ...Array(12).fill({ ja: "はい", vi: "vâng" })],
      })
    );
    expect(parsed).toMatchObject({ summaryVi: "ok", tip: "" });
    expect(parsed?.errors).toHaveLength(5);
    expect(parsed?.newPhrases).toHaveLength(8);
    for (const bad of ["{hỏng", "[]", "{}", '{"summaryVi":""}', '{"summaryVi":3}']) expect(parseSummary(bad)).toBeNull();
    expect(parseSummary('{"summaryVi":"a","errors":"x","newPhrases":{}}')).toMatchObject({ errors: [], newPhrases: [] });
  });
  it("không có AI thì lấy lỗi trong lúc chat, không tính câu tiếng Việt", () => {
    expect(localSummary(session.messages, "x").errors).toEqual([fix]);
  });
  it("sai cấu trúc hai lần thì dùng bản dự phòng, đúng ở lần hai thì dùng lần hai", async () => {
    const answers = ["hỏng", "hỏng", "hỏng", JSON.stringify(summary)];
    const fetch = vi.fn(async () => reply(answers.shift()!));
    vi.stubGlobal("fetch", fetch);
    expect((await summarize("k", session.talk, session.messages)).errors).toEqual([fix]);
    expect(await summarize("k", session.talk, session.messages)).toEqual(summary);
    expect(fetch).toHaveBeenCalledTimes(4);
  });
  it("bản chữ cho server: có số nhiệm vụ, không có câu gốc, không quá 3000 ký tự", () => {
    const text = summaryText(summary, { done: 2, total: 3 });
    expect(text).toContain("Nhiệm vụ: 2/3");
    expect(text).toContain(fix.corrected);
    expect(text).not.toContain(fix.original);
    expect(summaryText({ ...summary, summaryVi: "a".repeat(5000) }).length).toBe(3000);
  });
});

describe("dữ liệu gửi lên server", () => {
  const ended = { ...session, summary, endedAt: session.updatedAt };
  it("tài khoản thường: chỉ có tóm tắt, không có hội thoại hay chi tiết", () => {
    const payload = buildPayload(ended, false);
    expect(Object.keys(payload).sort()).toEqual(["clientSessionId", "endedAt", "level", "startedAt", "summary", "topic", "turns"]);
    const json = JSON.stringify(payload);
    for (const m of session.messages) expect(json).not.toContain(m.text);
  });
  it("ADMIN đã bật đồng ý: có sự kiện và số liệu, vẫn không có câu của AI", () => {
    const payload = buildPayload(ended, true);
    expect(payload).toMatchObject({
      scenarioId: "mistake-apology",
      register: "keigo",
      stats: { turns: 3, hintUses: 0, revealTextCount: 0, viFallbacks: 1, goalsDone: 2, goalsTotal: 3, parseFailures: 1 },
    });
    expect(payload.events).toEqual([
      { kind: "goal_done", payload: { turn: 1, goalId: "g1" } },
      { kind: "goal_done", payload: { turn: 3, goalId: "g3" } },
      { kind: "error", payload: { turn: 1, ...fix } },
      { kind: "struggle", payload: { turn: 2, kind: "vi_fallback" } },
    ]);
    expect(JSON.stringify(payload)).not.toContain("どうしましたか");
  });
  it("không gửi mã của kịch bản tự tạo", () => {
    const custom = { ...ended, talk: { ...ended.talk, scenario: { ...scenario, id: "custom-1", group: "custom" as const } } };
    expect(buildPayload(custom, true).scenarioId).toBeUndefined();
  });
  it("sự kiện dài vẫn dưới 2 KB, tối đa 50 sự kiện", () => {
    const long = "あ".repeat(2000);
    const m = { role: "user" as const, text: "はい", correction: { ...fix, original: long, corrected: long, explanationVi: long } };
    const events = buildEvents({ ...session, messages: Array(80).fill(m) });
    expect(events).toHaveLength(50);
    for (const e of events) expect(new TextEncoder().encode(JSON.stringify(e.payload)).length).toBeLessThan(2048);
  });
});

describe("kết thúc và gửi lại", () => {
  it("gửi được: đánh dấu đã lưu", async () => {
    vi.stubGlobal("fetch", async () => reply(JSON.stringify(summary)));
    const r = await finishSession("k", session, false);
    expect(r.sent).toBe(true);
    expect(mocks.db.get(session.id)).toMatchObject({ status: "saved", summary, endedAt: session.updatedAt });
  });
  it("mất mạng lúc gửi: giữ lại, lần sau gửi cùng mã buổi", async () => {
    mocks.save.mockRejectedValueOnce(new Error("offline"));
    const r = await finishSession("k", session, false, false);
    expect(r.sent).toBe(false);
    expect(mocks.db.get(session.id)).toMatchObject({ status: "pending" });
    expect(await flushPending("u2", false)).toBe(0);
    expect(mocks.save).toHaveBeenCalledTimes(1);
    mocks.save.mockRejectedValueOnce(new Error("offline"));
    expect(await flushPending("u1", false)).toBe(0);
    expect(await flushPending("u1", false)).toBe(1);
    expect(mocks.db.get(session.id)).toMatchObject({ status: "saved" });
    expect(new Set(mocks.save.mock.calls.map(([p]) => p.clientSessionId))).toEqual(new Set([session.id]));
    await flushPending("u1", false);
    expect(mocks.save).toHaveBeenCalledTimes(3);
  });
  it("tóm tắt lỗi: buổi vẫn là chưa kết thúc, không gửi gì", async () => {
    mocks.db.set(session.id, session);
    vi.stubGlobal("fetch", async () => {
      throw new Error("offline");
    });
    await expect(finishSession("k", session, false)).rejects.toThrow("Không kết nối được");
    expect(mocks.db.get(session.id)).toBe(session);
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("trình duyệt chặn lưu và server cũng lỗi: phải báo lỗi", async () => {
    mocks.blocked = true;
    mocks.save.mockRejectedValueOnce(new Error("offline"));
    await expect(finishSession("k", session, false, false)).rejects.toThrow("offline");
    expect((await finishSession("k", session, false, false)).sent).toBe(true);
  });
});

describe("lưu trên máy và lịch sử", () => {
  const at = (n: number, status: StoredSession["status"] = "saved") => ({
    ...session,
    id: `s${n}`,
    status,
    updatedAt: new Date(Date.UTC(2026, 0, n)).toISOString(),
  });
  it("giữ 50 buổi gần nhất, không xoá buổi chờ gửi", () => {
    const list = Array.from({ length: 53 }, (_, i) => at(i + 1, i === 0 ? "pending" : "saved"));
    expect(toPrune(list).sort()).toEqual(["s2", "s3"]);
    expect(toPrune(list.slice(0, 50))).toEqual([]);
  });
  it("ghép server với máy: không trùng, buổi cũ vẫn hiện, bỏ buổi chưa kết thúc", () => {
    const dto = (id: string, day: number, clientSessionId?: string): KaiwaSessionDto => ({
      id, clientSessionId, level: 3, topic: id, summary: "chữ", turns: 2, startedAt: "", endedAt: new Date(Date.UTC(2026, 0, day)).toISOString(),
    });
    const items = mergeHistory([dto("a", 9, "s9"), dto("old", 1)], [at(9), at(5, "pending"), at(7, "active"), at(3, "skipped")]);
    expect(items.map((i) => i.key)).toEqual(["a", "s5", "s3", "old"]);
    expect(items[0].local?.id).toBe("s9");
    expect(items[3].local).toBeUndefined();
  });
  it("xuất file có đủ câu nói, phần sửa và tóm tắt", () => {
    const text = exportText({ ...session, summary });
    for (const t of ["Bạn: 社長が参ります。", "→ 社長がいらっしゃいます", "AI: はい。", "TÓM TẮT", "Nhiệm vụ: 2/3"]) expect(text).toContain(t);
  });
  it("mã buổi là UUID kể cả khi không có randomUUID", () => {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    expect(newSessionId()).toMatch(uuid);
    const real = globalThis.crypto;
    vi.stubGlobal("crypto", { getRandomValues: real.getRandomValues.bind(real) });
    expect(newSessionId()).toMatch(uuid);
  });
});
