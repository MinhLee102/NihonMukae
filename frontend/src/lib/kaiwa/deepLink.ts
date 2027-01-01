import type { Scenario } from "@/lib/kaiwa/scenarios";

/** /kaiwa?scenario=<id>&level=<1-5>&targets=<id,id>&autostart=1 */
export interface KaiwaLink {
  scenario: Scenario;
  /** null: link không ghi trình độ */
  level: number | null;
  /** Mục tiêu luyện tập. Đã kiểm tra nhưng chưa dùng, chờ hồ sơ mục tiêu (K2). */
  targets: string[];
  autostart: boolean;
}

export const MAX_TARGETS = 4;
const TARGET_ID = /^[\w.:-]{1,64}$/;

/** null: link thường, không có tham số nào của Kaiwa. Sai một tham số thì báo lỗi, không đoán. */
export function parseLink(params: URLSearchParams, scenarios: Scenario[]): KaiwaLink | { error: string } | null {
  if (!["scenario", "level", "targets", "autostart"].some((k) => params.has(k))) return null;
  const scenario = scenarios.find((s) => s.id === params.get("scenario"));
  if (!scenario) return { error: "Link này trỏ tới một kịch bản không có ở đây. Hãy chọn kịch bản khác bên dưới." };
  const level = params.get("level");
  if (level !== null && !/^[1-5]$/.test(level)) return { error: "Trình độ trong link không đúng. Hãy chọn lại trình độ và kịch bản." };
  const targets = (params.get("targets") ?? "").split(",").filter(Boolean);
  if (targets.length > MAX_TARGETS || !targets.every((t) => TARGET_ID.test(t))) {
    return { error: `Mục tiêu trong link không đúng (tối đa ${MAX_TARGETS}). Hãy chọn kịch bản bên dưới.` };
  }
  return { scenario, level: level ? Number(level) : null, targets, autostart: params.get("autostart") === "1" };
}
