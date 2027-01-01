import { MAX_GOALS, toGoals, type Register, type Scenario } from "@/lib/kaiwa/scenarios";

/** Kịch bản người dùng tự tạo. Chỉ nằm trong trình duyệt này, không gửi lên server và không chia sẻ. */
const STORAGE = "kaiwa.scenarios";
export const MAX_CUSTOM = 20;
export const LIMITS = { titleVi: 80, setting: 400, role: 120, goal: 120 };
const REGISTERS: Register[] = ["casual", "teinei", "keigo"];

export interface ScenarioDraft {
  titleVi: string;
  setting: string;
  aiRole: string;
  userRole: string;
  register: Register;
  /** Ô trống được bỏ qua khi lưu */
  goals: string[];
}

export const EMPTY_DRAFT: ScenarioDraft = { titleVi: "", setting: "", aiRole: "", userRole: "", register: "teinei", goals: [""] };

export function draftFrom(s: Scenario, copy: boolean): ScenarioDraft {
  return {
    titleVi: (copy ? `${s.titleVi} (bản của tôi)` : s.titleVi).slice(0, LIMITS.titleVi),
    setting: s.setting,
    aiRole: s.aiRole,
    userRole: s.userRole,
    register: s.register,
    goals: s.goals.map((g) => g.textVi),
  };
}

export type DraftErrors = Partial<Record<keyof ScenarioDraft, string>>;

export function validateDraft(d: ScenarioDraft): DraftErrors {
  const errors: DraftErrors = {};
  const check = (key: "titleVi" | "setting" | "aiRole" | "userRole", max: number) => {
    const length = d[key].trim().length;
    if (length === 0) errors[key] = "Cần điền ô này";
    else if (length > max) errors[key] = `Tối đa ${max} ký tự`;
  };
  check("titleVi", LIMITS.titleVi);
  check("setting", LIMITS.setting);
  check("aiRole", LIMITS.role);
  check("userRole", LIMITS.role);
  if (!REGISTERS.includes(d.register)) errors.register = "Mức lịch sự không hợp lệ";
  const goals = d.goals.filter((g) => g.trim() !== "");
  if (goals.length === 0) errors.goals = "Cần ít nhất một nhiệm vụ";
  else if (goals.length > MAX_GOALS) errors.goals = `Tối đa ${MAX_GOALS} nhiệm vụ`;
  else if (goals.some((g) => g.trim().length > LIMITS.goal)) errors.goals = `Mỗi nhiệm vụ tối đa ${LIMITS.goal} ký tự`;
  return errors;
}

const newId = () => `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * `base` giữ lại phần không có trong form khi sao chép hoặc sửa: cụm từ gợi ý, trình độ, cách mở lời.
 * Đổi bối cảnh hoặc vai thì những phần này không còn chắc đúng nên bỏ đi.
 */
export function buildScenario(d: ScenarioDraft, original?: Scenario, id = newId()): Scenario {
  const sameScene = (["setting", "aiRole", "userRole"] as const).every((k) => original?.[k] === d[k].trim());
  const base = sameScene ? original : undefined;
  return {
    id,
    group: "custom",
    titleVi: d.titleVi.trim(),
    setting: d.setting.trim(),
    aiRole: d.aiRole.trim(),
    userRole: d.userRole.trim(),
    register: d.register,
    goals: toGoals(d.goals.map((g) => g.trim()).filter(Boolean)),
    keyPhrases: base?.keyPhrases ?? [],
    levels: base?.levels ?? [],
    ...(base?.opening ? { opening: base.opening } : {}),
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown) => (typeof v === "string" ? v : "");

/** Đọc lại một mục đã lưu. Mục hỏng thì trả null để bỏ qua, không làm hỏng cả danh sách. */
function revive(value: unknown): Scenario | null {
  if (!isObject(value) || !text(value.id).startsWith("custom-")) return null;
  const draft: ScenarioDraft = {
    titleVi: text(value.titleVi),
    setting: text(value.setting),
    aiRole: text(value.aiRole),
    userRole: text(value.userRole),
    register: value.register as Register,
    goals: Array.isArray(value.goals) ? value.goals.map((g) => (isObject(g) ? text(g.textVi) : "")) : [],
  };
  if (Object.keys(validateDraft(draft)).length > 0) return null;
  const phrases = Array.isArray(value.keyPhrases) ? value.keyPhrases.filter(isObject) : [];
  const base = {
    ...draft,
    keyPhrases: phrases.map((p) => ({ ja: text(p.ja), vi: text(p.vi) })).filter((p) => p.ja),
    levels: Array.isArray(value.levels) ? value.levels.filter((l) => typeof l === "number") : [],
    opening: text(value.opening) || undefined,
  } as unknown as Scenario;
  return buildScenario(draft, base, text(value.id));
}

export function loadCustomScenarios(): Scenario[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(STORAGE) ?? "[]");
    if (!Array.isArray(list)) return [];
    return list.map(revive).filter((s): s is Scenario => s !== null).slice(0, MAX_CUSTOM);
  } catch {
    return [];
  }
}

/** false khi quá số lượng cho phép hoặc trình duyệt chặn lưu. */
function store(list: Scenario[]): boolean {
  if (list.length > MAX_CUSTOM) return false;
  try {
    localStorage.setItem(STORAGE, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

/** Thêm mới lên đầu, hoặc thay kịch bản cùng id. Trả danh sách mới, null nếu không lưu được. */
export function saveCustomScenario(s: Scenario): Scenario[] | null {
  const list = loadCustomScenarios();
  const next = list.some((x) => x.id === s.id) ? list.map((x) => (x.id === s.id ? s : x)) : [s, ...list];
  return store(next) ? next : null;
}

export function deleteCustomScenario(id: string): Scenario[] | null {
  const next = loadCustomScenarios().filter((s) => s.id !== id);
  return store(next) ? next : null;
}
