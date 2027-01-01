import type { KaiwaEvent, KaiwaSessionDto, SaveKaiwaSession } from "@/lib/api/kaiwa";
import { SCENARIOS } from "@/lib/kaiwa/scenarios";
import { summaryText, type SessionSummary } from "@/lib/kaiwa/summary";
import { hasJapanese } from "@/lib/kaiwa/turn";
import type { ChatMessage, Talk } from "@/lib/kaiwa/types";

/**
 * Một buổi lưu trong trình duyệt.
 * active: chưa kết thúc. pending: đã kết thúc, chờ gửi tóm tắt lên server. saved: server đã nhận.
 * skipped: người dùng bỏ qua, chỉ còn hội thoại trên máy.
 */
export type SessionStatus = "active" | "pending" | "saved" | "skipped";

export interface StoredSession {
  /** Trùng client_session_id ở server */
  id: string;
  /** Id tài khoản, để người khác đăng nhập cùng máy không thấy */
  owner: string;
  talk: Talk;
  startedAt: string;
  updatedAt: string;
  endedAt?: string;
  status: SessionStatus;
  messages: ChatMessage[];
  /** Mã nhiệm vụ đã xong → lượt nói thứ mấy của người học */
  goalTurns: Record<string, number>;
  summary?: SessionSummary;
}

export const MAX_STORED = 50;
export const MAX_EVENTS = 50;
/** Giữ mỗi sự kiện dưới 2 KB của server, kể cả khi toàn chữ Nhật (3 byte mỗi chữ) */
const MAX_FIELD = 200;

export function newSessionId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // randomUUID chỉ có ở https và localhost
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export const countTurns = (messages: ChatMessage[]) => messages.filter((m) => m.role === "user").length;

export const goalsOf = (s: Pick<StoredSession, "talk" | "goalTurns">) => ({
  done: Object.keys(s.goalTurns).length,
  total: s.talk.scenario?.goals.length ?? 0,
});

/** Các buổi cần xoá để còn tối đa 50 buổi mỗi tài khoản. Không bao giờ xoá buổi chưa gửi được tóm tắt. */
export function toPrune(sessions: StoredSession[], keep = MAX_STORED): string[] {
  const newestFirst = [...sessions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return newestFirst.slice(keep).filter((s) => s.status !== "pending").map((s) => s.id);
}

const clip = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, MAX_FIELD);

/** Số lượt đã mở gợi ý và số lần bấm hiện chữ trong chế độ nghe trước. */
export const helpOf = (messages: ChatMessage[]) => ({
  hintUses: messages.filter((m) => m.hintLevel).length,
  revealTextCount: messages.filter((m) => m.listen === "revealed").length,
  /** Số câu của AI đến khi đang bật nghe trước */
  listened: messages.filter((m) => m.listen).length,
});

/** Chi tiết buổi cho Shiori: nhiệm vụ đã xong, lỗi, các lượt phải mở gợi ý hoặc nói bằng tiếng Việt. */
export function buildEvents(s: StoredSession): KaiwaEvent[] {
  const goals: KaiwaEvent[] = Object.entries(s.goalTurns).map(([goalId, turn]) => ({ kind: "goal_done", payload: { turn, goalId } }));
  const errors: KaiwaEvent[] = [];
  const struggles: KaiwaEvent[] = [];
  let turn = 0;
  for (const m of s.messages) {
    if (m.role === "ai") {
      // Gợi ý mở ở tin của AI là cho lượt nói ngay sau đó
      if (m.hintLevel) struggles.push({ kind: "struggle", payload: { turn: turn + 1, kind: "hint", hintLevel: m.hintLevel } });
      continue;
    }
    turn++;
    if (!hasJapanese(m.text)) {
      struggles.push({ kind: "struggle", payload: { turn, kind: "vi_fallback" } });
    } else if (m.correction) {
      const { original, corrected, type, explanationVi } = m.correction;
      errors.push({
        kind: "error",
        payload: { turn, original: clip(original), corrected: clip(corrected), type, explanationVi: clip(explanationVi) },
      });
    }
  }
  return [...goals, ...errors, ...struggles].slice(0, MAX_EVENTS);
}

/** Dữ liệu gửi lên server. Không bao giờ có nội dung hội thoại; chi tiết chỉ khi `detailed` (ADMIN đã bật đồng ý). */
export function buildPayload(s: StoredSession, detailed: boolean): SaveKaiwaSession {
  const goals = goalsOf(s);
  const turns = countTurns(s.messages);
  const base: SaveKaiwaSession = {
    clientSessionId: s.id,
    level: s.talk.level,
    topic: s.talk.topic,
    summary: s.summary ? summaryText(s.summary, goals) : "",
    turns,
    startedAt: s.startedAt,
    endedAt: s.endedAt ?? s.updatedAt,
  };
  if (!detailed) return base;
  const { scenario } = s.talk;
  const { hintUses, revealTextCount } = helpOf(s.messages);
  return {
    ...base,
    // Kịch bản tự tạo chỉ có trên máy này nên mã của nó vô nghĩa với nơi khác
    scenarioId: SCENARIOS.some((x) => x.id === scenario?.id) ? scenario?.id : undefined,
    register: scenario?.register,
    stats: {
      turns,
      hintUses,
      revealTextCount,
      viFallbacks: s.messages.filter((m) => m.role === "user" && !hasJapanese(m.text)).length,
      goalsDone: goals.done,
      goalsTotal: goals.total,
      parseFailures: s.messages.filter((m) => m.parseFailed).length,
    },
    events: buildEvents(s),
  };
}

/** Nội dung file .txt khi xuất một buổi. */
export function exportText(s: StoredSession): string {
  const { talk } = s;
  const lines = [
    `Kaiwa: ${talk.topic}`,
    `Trình độ N${talk.level}, ${new Date(s.startedAt).toLocaleString("vi-VN")}`,
    ...(talk.scenario ? [`AI: ${talk.scenario.aiRole}`, `Bạn: ${talk.scenario.userRole}`] : []),
    "",
  ];
  for (const m of s.messages) {
    lines.push(`${m.role === "user" ? "Bạn" : "AI"}: ${m.text}`);
    if (m.correction) lines.push(`  → ${m.correction.corrected} (${m.correction.explanationVi})`);
  }
  if (s.summary) lines.push("", "TÓM TẮT", summaryText(s.summary, goalsOf(s)));
  return lines.join("\n").replace(/\n/g, "\r\n");
}

export const MAX_SERVER_SESSIONS = 200;

/** Một dòng trong lịch sử: có ở server, trên máy này, hoặc cả hai. */
export interface HistoryItem {
  key: string;
  level: number;
  topic: string;
  turns: number;
  at: string;
  server?: KaiwaSessionDto;
  local?: StoredSession;
}

/** Ghép lịch sử ở server với hội thoại trên máy. Buổi chưa kết thúc không nằm trong lịch sử. Mới nhất trước. */
export function mergeHistory(server: KaiwaSessionDto[], stored: StoredSession[]): HistoryItem[] {
  const local = new Map(stored.filter((s) => s.status !== "active").map((s) => [s.id, s]));
  const items: HistoryItem[] = server.map((s) => {
    const mine = s.clientSessionId ? local.get(s.clientSessionId) : undefined;
    if (mine) local.delete(mine.id);
    return { key: s.id, level: s.level, topic: s.topic, turns: s.turns, at: s.endedAt, server: s, local: mine };
  });
  local.forEach((s) => {
    items.push({ key: s.id, level: s.talk.level, topic: s.talk.topic, turns: countTurns(s.messages), at: s.endedAt ?? s.updatedAt, local: s });
  });
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
