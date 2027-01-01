import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GeminiError, nextReply } from "@/lib/kaiwa/gemini";
import { estimateTokens, trimHistory } from "@/lib/kaiwa/history";
import { KAIWA_MODELS, loadModelId, nextModel, saveModelId } from "@/lib/kaiwa/models";
import { chatSystem, transcriptText } from "@/lib/kaiwa/prompts";
import { fallbackTurn, hasJapanese, parseTurn } from "@/lib/kaiwa/turn";
import type { ChatMessage } from "@/lib/kaiwa/types";

const [HELIUM, F38, F36, LITE] = KAIWA_MODELS.map((m) => m.id);
const fix = { original: "社長が参ります", corrected: "社長がいらっしゃいます", type: "register", explanationVi: "Dùng 尊敬語 cho cấp trên." };

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

beforeEach(() => vi.stubGlobal("localStorage", memoryStorage()));
afterEach(() => vi.unstubAllGlobals());

describe("parseTurn", () => {
  it("đọc JSON hợp lệ, có và không có lỗi", () => {
    expect(parseTurn(JSON.stringify({ reply: " はい。 ", correction: fix }))).toEqual({ reply: "はい。", correction: fix, goalsDone: [], hints: [], parseFailed: false });
    expect(parseTurn('{"reply":"はい。","correction":null}')?.correction).toBeNull();
    expect(parseTurn('```json\n{"reply":"はい。","correction":null}\n```')?.reply).toBe("はい。");
  });

  it("coi như không có lỗi khi câu sửa giống hệt câu gốc", () => {
    expect(parseTurn(JSON.stringify({ reply: "はい。", correction: { ...fix, corrected: fix.original } }))?.correction).toBeNull();
  });

  it.each([
    ["thiếu reply", '{"correction":null}'],
    ["reply rỗng", '{"reply":"  ","correction":null}'],
    ["reply sai kiểu", '{"reply":5,"correction":null}'],
    ["correction thiếu trường", '{"reply":"はい","correction":{"original":"a"}}'],
    ["correction sai kiểu", '{"reply":"はい","correction":"sai"}'],
    ["type lạ", JSON.stringify({ reply: "はい", correction: { ...fix, type: "khac" } })],
    ["mảng", "[1,2]"],
    ["chuỗi rác", "こんにちは 💡 abc"],
    ["bị cắt cụt", '{"reply":"はい'],
  ])("từ chối: %s", (_name, text) => expect(parseTurn(text)).toBeNull());
});

describe("fallbackTurn", () => {
  it("giữ câu trả lời nếu đọc được, không thì hiện nguyên văn", () => {
    expect(fallbackTurn('{"reply":"はい","correction":"sai"}')).toEqual({ reply: "はい", correction: null, goalsDone: [], hints: [], parseFailed: true });
    expect(fallbackTurn(" こんにちは ")).toEqual({ reply: "こんにちは", correction: null, goalsDone: [], hints: [], parseFailed: true });
  });
});

it("hasJapanese phân biệt câu tiếng Việt", () => {
  expect(hasJapanese("Tôi muốn xin nghỉ")).toBe(false);
  expect(hasJapanese("明日休みたい")).toBe(true);
});

describe("cắt lịch sử", () => {
  const turns = (n: number, text = "はい"): ChatMessage[] =>
    Array.from({ length: n }, (_, i) => ({ role: i % 2 ? "user" : "ai", text: `${text}${i}` }));

  it("ước lượng chữ Nhật nặng hơn chữ Latin", () => {
    expect(estimateTokens("日本語です")).toBe(5);
    expect(estimateTokens("xin chao")).toBe(3);
  });
  it("giữ nguyên khi vừa, giữ 20 tin mới nhất khi dài", () => {
    expect(trimHistory(turns(6), "")).toHaveLength(6);
    const kept = trimHistory(turns(30), "");
    expect(kept).toHaveLength(20);
    expect(kept[19].text).toBe("はい29");
  });
  it("bỏ tin cũ khi vượt ngân sách, tính cả system prompt", () => {
    const history = turns(10, "あ".repeat(99)); // khoảng 100 token mỗi tin
    expect(trimHistory(history, "", 350)).toHaveLength(3);
    expect(trimHistory(history, "あ".repeat(150), 350)).toHaveLength(2);
  });
  it("luôn giữ tin cuối dù tự nó vượt ngân sách", () => {
    expect(trimHistory([...turns(3), { role: "user", text: "あ".repeat(500) }], "", 100)).toHaveLength(1);
  });
});

describe("chọn model", () => {
  it("nhớ model đã chọn, bỏ qua giá trị lạ", () => {
    expect(loadModelId()).toBe(HELIUM);
    saveModelId(F36);
    expect(loadModelId()).toBe(F36);
    saveModelId("gemini-2.5-flash");
    expect(loadModelId()).toBe(HELIUM);
  });
  it("404 đi xuống rồi quay lên, 429 nhảy thẳng tới model nhẹ nhất", () => {
    expect(nextModel(HELIUM, [HELIUM], "missing")?.id).toBe(F38);
    expect(nextModel(LITE, [LITE], "missing")?.id).toBe(HELIUM);
    expect(nextModel(LITE, [HELIUM, F38, F36, LITE], "missing")).toBeNull();
    expect(nextModel(HELIUM, [HELIUM], "busy")?.id).toBe(LITE);
    expect(nextModel(LITE, [LITE], "busy")).toBeNull();
  });
});

describe("nextReply", () => {
  const ok = (text: string) => ({ status: 200, body: { candidates: [{ content: { parts: [{ text }] } }] } });
  const err = (status: number, message = "") => ({ status, body: { error: { message } } });
  const good = ok('{"reply":"はい。","correction":null}');

  function mockFetch(...replies: { status: number; body: unknown }[]) {
    const calls: { model: string; body: any; headers: Record<string, string>; url: string }[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const r = replies[calls.length];
      calls.push({ url, model: url.match(/models\/(.+):/)![1], body: JSON.parse(init.body as string), headers: init.headers as Record<string, string> });
      if (!r) throw new Error("gọi thừa");
      return new Response(JSON.stringify(r.body), { status: r.status });
    });
    return calls;
  }
  const say = (history: ChatMessage[] = [{ role: "user", text: "こんにちは" }]) => nextReply("test-key", { level: 3, topic: "chào hỏi" }, history);

  it("gửi schema, key chỉ nằm trong header", async () => {
    const calls = mockFetch(good);
    await say();
    expect(calls[0].body.generationConfig.responseSchema.required).toEqual(["reply", "correction", "hints"]);
    expect(calls[0].body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: "low" });
    expect(calls[0].headers["x-goog-api-key"]).toBe("test-key");
    expect(calls[0].url + JSON.stringify(calls[0].body)).not.toContain("test-key");
  });
  it("đổi model có hiệu lực ngay ở lượt sau", async () => {
    const calls = mockFetch(good, good);
    await say();
    saveModelId(F36);
    await say();
    expect(calls.map((c) => c.model)).toEqual([HELIUM, F36]);
  });
  it("404 thì chuyển lần lượt sang model kế", async () => {
    const calls = mockFetch(err(404), err(404), good);
    expect((await say()).reply).toBe("はい。");
    expect(calls.map((c) => c.model)).toEqual([HELIUM, F38, F36]);
  });
  it("404 hết danh sách thì báo lỗi", async () => {
    const calls = mockFetch(err(404), err(404), err(404), err(404));
    await expect(say()).rejects.toThrow("không còn khả dụng");
    expect(calls).toHaveLength(4);
  });
  it("429 thử model nhẹ nhất một lần", async () => {
    const calls = mockFetch(err(429), good);
    await say();
    expect(calls.map((c) => c.model)).toEqual([HELIUM, LITE]);
  });
  it.each([429, 404, 503])("429 rồi %i thì dừng", async (second) => {
    const calls = mockFetch(err(429), err(second));
    const e = await say().catch((x) => x);
    expect(e).toBeInstanceOf(GeminiError);
    expect(calls).toHaveLength(2);
    if (second !== 503) expect(e.message).toContain("hết hạn mức");
  });
  it("key sai thì báo ngay, không thử model khác", async () => {
    const calls = mockFetch(err(400, "API key not valid"));
    await expect(say()).rejects.toMatchObject({ kind: "key" });
    expect(calls).toHaveLength(1);
  });
  it("sai schema thì thử lại một lần rồi hiện nguyên văn", async () => {
    mockFetch(ok("rác"), good);
    expect((await say()).parseFailed).toBe(false);
    const calls = mockFetch(ok("rác 1"), ok("rác 2"));
    expect(await say()).toEqual({ reply: "rác 2", correction: null, goalsDone: [], hints: [], parseFailed: true });
    expect(calls).toHaveLength(2);
  });
  it("lần thử lại bị lỗi thì vẫn dùng câu trả lời đầu", async () => {
    mockFetch(ok("rác 1"), err(429), err(429));
    expect((await say()).reply).toBe("rác 1");
  });
  it("lịch sử gửi đi luôn bắt đầu bằng lượt của người dùng", async () => {
    const long: ChatMessage[] = Array.from({ length: 41 }, (_, i) => ({ role: i % 2 ? "ai" : "user", text: `t${i}` }));
    const calls = mockFetch(good, good, good);
    await say([]);
    await say([{ role: "ai", text: "こんにちは" }, { role: "user", text: "はい" }]);
    await say(long);
    for (const c of calls) expect(c.body.contents[0].role).toBe("user");
    expect(calls[2].body.contents[0].parts[0].text).not.toContain("Hãy bắt đầu");
    expect(calls[2].body.contents.at(-1).parts[0].text).toBe("t40");
  });
});

describe("prompt", () => {
  it("có chủ đề, trình độ và luật kiểm tra mức lịch sự", () => {
    const p = chatSystem({ level: 2, topic: "xin nghỉ phép" });
    for (const s of ["xin nghỉ phép", "N2", "尊敬語", "謙譲語", "register"]) expect(p).toContain(s);
    expect(p).not.toContain("💡");
  });
  it("bản tóm tắt kèm lỗi đã sửa", () => {
    const text = transcriptText([{ role: "user", text: fix.original, correction: { ...fix, type: "register" } }]);
    expect(text).toContain("社長がいらっしゃいます");
  });
});
