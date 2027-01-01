import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addKaiwaCards, findKaiwaDeck, summaryCards } from "@/lib/kaiwa/cards";
import { parseLink } from "@/lib/kaiwa/deepLink";
import { chatSystem } from "@/lib/kaiwa/prompts";
import { SCENARIOS } from "@/lib/kaiwa/scenarios";
import { buildEvents, buildPayload, helpOf, type StoredSession } from "@/lib/kaiwa/session";
import { parseTurn } from "@/lib/kaiwa/turn";
import { DEFAULT_VOICE, japaneseVoices, loadVoiceSettings, pickVoice, saveVoiceSettings, sentences } from "@/lib/kaiwa/voice";

const api = vi.hoisted(() => ({ create: vi.fn(), import: vi.fn() }));
vi.mock("@/lib/api/flashcard", () => ({ createDeck: api.create, importCards: api.import }));

const scenario = SCENARIOS.find((s) => s.id === "weekend")!;
const session: StoredSession = {
  id: "11111111-1111-4111-8111-111111111111",
  owner: "u1",
  talk: { level: 4, topic: scenario.titleVi, scenario },
  startedAt: "2027-01-01T01:00:00.000Z",
  updatedAt: "2027-01-01T01:09:00.000Z",
  status: "pending",
  goalTurns: {},
  messages: [
    { role: "ai", text: "週末どうだった?", hints: ["a", "b", "c"], hintLevel: 3, listen: "revealed" },
    { role: "user", text: "映画見た" },
    { role: "ai", text: "いいね。", hints: ["a", "b", "c"], listen: "hidden" },
    { role: "user", text: "Không biết nói" },
    { role: "ai", text: "え?", hints: ["a", "b", "c"], hintLevel: 1 },
  ],
  summary: {
    summaryVi: "Tốt",
    errors: [
      { original: "映画を\n見ました", corrected: "映画見たよ", type: "register", explanationVi: "Với bạn bè thì dùng thể thường" },
      { original: "Không biết nói", corrected: "わかんない", type: "vocab", explanationVi: "Cách nói thân mật" },
    ],
    newPhrases: [{ ja: "のんびりする", vi: "thong thả" }],
    tip: "",
  },
};

describe("gợi ý (K4)", () => {
  it("chỉ nhận đủ ba bậc, sai thì vẫn giữ câu trả lời", () => {
    const read = (hints: unknown) => parseTurn(JSON.stringify({ reply: "はい", correction: null, hints }));
    expect(read([" a ", "b", "c"])?.hints).toEqual(["a", "b", "c"]);
    for (const bad of [undefined, "a", [], ["a", "b"], ["a", "", "c"], ["a", 2, "c"], ["a", "b", "c", "d"]]) {
      expect(read(bad)).toMatchObject({ reply: "はい", hints: [], parseFailed: false });
    }
  });
  it("sinh sự kiện struggle ở lượt sắp nói, kèm bậc cao nhất", () => {
    expect(buildEvents(session)).toEqual([
      { kind: "struggle", payload: { turn: 1, kind: "hint", hintLevel: 3 } },
      { kind: "struggle", payload: { turn: 2, kind: "vi_fallback" } },
      { kind: "struggle", payload: { turn: 3, kind: "hint", hintLevel: 1 } },
    ]);
  });
  it("số liệu chỉ gửi khi được lưu chi tiết", () => {
    expect(helpOf(session.messages)).toEqual({ hintUses: 2, revealTextCount: 1, listened: 2 });
    expect(buildPayload(session, true).stats).toMatchObject({ hintUses: 2, revealTextCount: 1 });
    const plain = JSON.stringify(buildPayload(session, false));
    for (const key of ["hintUses", "revealTextCount", "events"]) expect(plain).not.toContain(key);
  });
});

describe("giọng đọc (K5)", () => {
  const voice = (name: string, lang: string, localService: boolean) => ({ name, lang, localService, voiceURI: name });
  const google = voice("Google 日本語", "ja-JP", false);
  const haruka = voice("Microsoft Haruka", "ja-JP", true);
  const nanami = voice("Microsoft Nanami Online (Natural)", "ja-JP", false);
  const android = voice("Android", "ja_JP", true);

  it("chỉ lấy giọng Nhật, giọng tự nhiên rồi giọng trên máy đứng trước", () => {
    expect(japaneseVoices([google, voice("Jenny Natural", "en-US", true), haruka, nanami, android])).toEqual([nanami, haruka, android, google]);
    expect(japaneseVoices([voice("Java", "jav-ID", true)])).toEqual([]);
  });
  it("giữ giọng đã chọn, không còn thì dùng giọng tốt nhất", () => {
    expect(pickVoice([nanami, haruka], haruka.voiceURI)).toBe(haruka);
    expect(pickVoice([nanami, haruka], "đã gỡ")).toBe(nanami);
    expect(pickVoice([], "")).toBeUndefined();
  });
  it("tách câu để đọc", () => {
    expect(sentences("おはよう!今日は「はい。」と言った。\n元気?")).toEqual(["おはよう!", "今日は「はい。」", "と言った。", "元気?"]);
    expect(sentences("  ")).toEqual([]);
  });
  describe("cài đặt", () => {
    const data = new Map<string, string>();
    beforeEach(() => vi.stubGlobal("localStorage", { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }));
    afterEach(() => vi.unstubAllGlobals());
    it("giữ qua lần tải lại, giá trị hỏng thì về mặc định", () => {
      expect(loadVoiceSettings()).toEqual(DEFAULT_VOICE);
      const mine = { autoRead: false, rate: 1.2, voice: "x", listenFirst: true, style: "natural" as const };
      saveVoiceSettings(mine);
      expect(loadVoiceSettings()).toEqual(mine);
      for (const bad of ["{", "null", "[]", '{"rate":9,"autoRead":"x","style":"lạ"}']) {
        data.set("kaiwa.voice", bad);
        expect(loadVoiceSettings()).toEqual(DEFAULT_VOICE);
      }
    });
  });
  it("cách nói tự nhiên chỉ vào prompt của kịch bản thân mật", () => {
    expect(chatSystem(session.talk, "natural")).toContain("〜ちゃう");
    expect(chatSystem(session.talk)).toContain("như giáo trình");
    const formal = SCENARIOS.find((s) => s.register === "keigo")!;
    expect(chatSystem({ level: 2, topic: "x", scenario: formal }, "natural")).not.toContain("〜ちゃう");
    expect(chatSystem({ level: 2, topic: "x" }, "natural")).not.toContain("〜ちゃう");
  });
});

describe("thẻ từ buổi nói chuyện (K8)", () => {
  const kaiwa = (errorType?: string) => ({ sessionId: session.id, errorType });
  it("mặt trước là tình huống và câu sai, mặt sau bắt đầu bằng câu đúng", () => {
    expect(summaryCards(session)).toEqual({
      e0: { type: "custom", front: `${scenario.titleVi}\nCâu sai: 映画を 見ました`, back: "映画見たよ\nVới bạn bè thì dùng thể thường", ref: "", kaiwa: kaiwa("register") },
      e1: { type: "custom", front: `${scenario.titleVi}\nNói bằng tiếng Nhật: Không biết nói`, back: "わかんない\nCách nói thân mật", ref: "", kaiwa: kaiwa("vocab") },
      p0: { type: "custom", front: `thong thả\nNgữ cảnh: ${scenario.titleVi}`, back: "のんびりする", ref: "", kaiwa: kaiwa() },
    });
    expect(summaryCards({ ...session, summary: undefined })).toEqual({});
  });
  it("mọi thẻ đi trong một request, chỉ tạo bộ khi chưa có", async () => {
    api.create.mockResolvedValue({ id: "new" });
    api.import.mockResolvedValue({ added: 3, skipped: 0, duplicates: 0, problems: [] });
    const rows = Object.values(summaryCards(session));
    expect((await addKaiwaCards(null, rows)).deck).toBe("new");
    await addKaiwaCards("old", rows);
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(api.import.mock.calls).toEqual([["new", rows], ["old", rows]]);
  });
  it("tìm bộ Kaiwa không phân biệt hoa thường", () => {
    const deck = (name: string) => ({ id: name, name }) as never;
    expect(findKaiwaDeck([deck("Khác"), deck(" kaiwa ")])).toMatchObject({ name: " kaiwa " });
    expect(findKaiwaDeck([deck("Kaiwa 2")])).toBeUndefined();
  });
});

describe("deep link (K9)", () => {
  const parse = (q: string) => parseLink(new URLSearchParams(q), SCENARIOS);
  it("đọc link đúng", () => {
    expect(parse("scenario=weekend&level=3&targets=g:12,w_5&autostart=1")).toEqual({ scenario, level: 3, targets: ["g:12", "w_5"], autostart: true });
    expect(parse("scenario=weekend")).toEqual({ scenario, level: null, targets: [], autostart: false });
  });
  it("không có tham số của Kaiwa thì là link thường", () => {
    expect(parse("")).toBeNull();
    expect(parse("utm_source=x")).toBeNull();
  });
  it.each(["scenario=la", "level=3", "autostart=1", "scenario=weekend&level=0", "scenario=weekend&level=", "scenario=weekend&level=6", "scenario=weekend&targets=a,b,c,d,e", "scenario=weekend&targets=<b>"])(
    "báo lỗi: %s",
    (q) => expect(parse(q)).toHaveProperty("error")
  );
});
