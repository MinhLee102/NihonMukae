import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_DRAFT,
  LIMITS,
  MAX_CUSTOM,
  buildScenario,
  deleteCustomScenario,
  draftFrom,
  loadCustomScenarios,
  saveCustomScenario,
  validateDraft,
  type ScenarioDraft,
} from "@/lib/kaiwa/customScenarios";
import { nextReply } from "@/lib/kaiwa/gemini";
import { TOKEN_BUDGET, estimateTokens } from "@/lib/kaiwa/history";
import { chatSystem, openingFor } from "@/lib/kaiwa/prompts";
import { MAX_GOALS, SCENARIOS } from "@/lib/kaiwa/scenarios";
import { parseTurn, turnSchema } from "@/lib/kaiwa/turn";

let data: Map<string, string>;
beforeEach(() => {
  data = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  });
});
afterEach(() => vi.unstubAllGlobals());

const draft: ScenarioDraft = {
  titleVi: " Xin đổi ca ",
  setting: "Quán ăn, cuối giờ",
  aiRole: "Quản lý",
  userRole: "Nhân viên",
  register: "teinei",
  goals: ["Nêu lý do", " ", "Cảm ơn"],
};
const byId = (id: string) => SCENARIOS.find((s) => s.id === id)!;

describe("16 kịch bản có sẵn", () => {
  it("đủ số lượng theo nhóm, id không trùng", () => {
    const count = (g: string) => SCENARIOS.filter((s) => s.group === g).length;
    expect([count("business"), count("zatsudan"), count("onboarding")]).toEqual([8, 5, 3]);
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(16);
  });
  it.each(SCENARIOS.map((s) => [s.id, s] as const))("%s đủ trường", (id, s) => {
    expect(id).toMatch(/^[a-z-]{1,64}$/);
    expect(validateDraft(draftFrom(s, false))).toEqual({});
    expect(s.goals.length).toBeLessThanOrEqual(MAX_GOALS);
    expect(s.keyPhrases.length).toBeGreaterThanOrEqual(3);
    expect(s.keyPhrases.length).toBeLessThanOrEqual(5);
    for (const p of s.keyPhrases) expect(p.ja && p.vi).toBeTruthy();
    expect(s.levels.length).toBeGreaterThan(0);
    expect(s.levels.every((l) => l >= 1 && l <= 5)).toBe(true);
    // System prompt phải chừa phần lớn ngân sách cho hội thoại
    expect(estimateTokens(chatSystem({ level: 1, topic: s.titleVi, scenario: s }))).toBeLessThan(TOKEN_BUDGET / 2);
  });
});

describe("kịch bản tự tạo", () => {
  it("validate: thiếu ô, quá dài, quá nhiều nhiệm vụ", () => {
    expect(validateDraft(draft)).toEqual({});
    expect(Object.keys(validateDraft(EMPTY_DRAFT)).sort()).toEqual(["aiRole", "goals", "setting", "titleVi", "userRole"]);
    expect(validateDraft({ ...draft, setting: "a".repeat(LIMITS.setting + 1) }).setting).toContain("Tối đa");
    expect(validateDraft({ ...draft, goals: ["a", "b", "c", "d"] }).goals).toContain("Tối đa 3");
    expect(validateDraft({ ...draft, goals: ["a".repeat(LIMITS.goal + 1)] }).goals).toContain("Mỗi nhiệm vụ");
    expect(validateDraft({ ...draft, register: "x" as never }).register).toBeTruthy();
  });
  it("tạo, đọc lại, sửa, xoá", () => {
    const s = buildScenario(draft);
    expect(s).toMatchObject({ group: "custom", titleVi: "Xin đổi ca", goals: [{ id: "g1", textVi: "Nêu lý do" }, { id: "g2", textVi: "Cảm ơn" }] });
    saveCustomScenario(s);
    expect(loadCustomScenarios()).toEqual([s]);
    const edited = buildScenario({ ...draft, titleVi: "Tên mới" }, s, s.id);
    expect(saveCustomScenario(edited)).toHaveLength(1);
    expect(loadCustomScenarios()[0].titleVi).toBe("Tên mới");
    expect(deleteCustomScenario(s.id)).toEqual([]);
    expect(loadCustomScenarios()).toEqual([]);
  });
  it("sao chép giữ cụm từ và cách mở lời, đổi bối cảnh thì bỏ", () => {
    const phone = byId("phone-transfer");
    const copy = buildScenario(draftFrom(phone, true), phone);
    expect(copy.id).toMatch(/^custom-/);
    expect(copy.titleVi).toContain("bản của tôi");
    expect(copy.opening).toBe(phone.opening);
    saveCustomScenario(copy);
    expect(loadCustomScenarios()).toEqual([copy]);
    const changed = buildScenario({ ...draftFrom(phone, true), setting: "Ở quán cà phê" }, phone);
    expect(changed.opening).toBeUndefined();
    expect(changed.keyPhrases).toEqual([]);
  });
  it("không quá 20 kịch bản, nhưng vẫn sửa được khi đã đủ", () => {
    for (let i = 0; i < MAX_CUSTOM; i++) expect(saveCustomScenario(buildScenario(draft, undefined, `custom-${i}`))).not.toBeNull();
    expect(saveCustomScenario(buildScenario(draft))).toBeNull();
    expect(saveCustomScenario(buildScenario(draft, undefined, "custom-3"))).toHaveLength(MAX_CUSTOM);
  });
  it("dữ liệu hỏng: bỏ mục sai, giữ mục đúng, không crash", () => {
    const good = buildScenario(draft);
    data.set("kaiwa.scenarios", JSON.stringify([null, 5, { id: "custom-x" }, { ...good, id: "weekend" }, good]));
    expect(loadCustomScenarios()).toEqual([good]);
    for (const bad of ["{hỏng", "{}", '"a"', "null"]) {
      data.set("kaiwa.scenarios", bad);
      expect(loadCustomScenarios()).toEqual([]);
    }
  });
  it("trình duyệt chặn lưu thì trả null", () => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => { throw new Error("blocked"); } });
    expect(saveCustomScenario(buildScenario(draft))).toBeNull();
  });
});

describe("prompt và nhiệm vụ", () => {
  const phone = byId("phone-transfer");
  it("prompt có vai, bối cảnh, mức lịch sự và mã nhiệm vụ", () => {
    const p = chatSystem({ level: 2, topic: phone.titleVi, scenario: phone });
    for (const text of [phone.setting, phone.aiRole, phone.userRole, "kính ngữ", "ở mọi câu", "g1: ", "g3: ", "Luôn giữ vai"]) expect(p).toContain(text);
    expect(chatSystem({ level: 4, topic: "x", scenario: byId("weekend") })).toContain("タメ口");
    expect(openingFor({ level: 2, topic: "", scenario: phone })).toContain("プルルル");
    expect(chatSystem({ level: 2, topic: "đi chợ" })).not.toContain("goalsDone");
  });
  it("schema chỉ có goalsDone khi có nhiệm vụ, và không làm đổi schema gốc", () => {
    expect(turnSchema(["g1"]).required).toContain("goalsDone");
    expect(JSON.stringify(turnSchema([]))).not.toContain("goalsDone");
  });
  it("chỉ nhận mã nhiệm vụ có thật, giá trị sai thì bỏ qua", () => {
    const read = (goalsDone: unknown) => parseTurn(JSON.stringify({ reply: "はい", correction: null, goalsDone }), ["g1", "g2"])?.goalsDone;
    expect(read(["g2", "g9", 3, "g2"])).toEqual(["g2"]);
    expect(read("g1")).toEqual([]);
    expect(read(undefined)).toEqual([]);
  });
  it("lượt mở đầu gửi đúng kịch bản tới Gemini", async () => {
    let body: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
      body = JSON.parse(init.body as string);
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"reply":"はい","correction":null,"goalsDone":[]}' }] } }] }));
    });
    await nextReply("k", { level: 3, topic: phone.titleVi, scenario: phone }, []);
    expect(body.contents[0].parts[0].text).toContain("プルルル");
    expect(body.generationConfig.responseSchema.properties.goalsDone.items.enum).toEqual(["g1", "g2", "g3"]);
  });
});
