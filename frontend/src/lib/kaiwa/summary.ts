import { hasJapanese, readCorrection, readJson } from "@/lib/kaiwa/turn";
import { ERROR_TYPES, type ChatMessage, type Correction } from "@/lib/kaiwa/types";

export interface Phrase {
  ja: string;
  vi: string;
}

/** Nhận xét cuối buổi. Bản đầy đủ chỉ nằm trong trình duyệt, server nhận bản chữ của summaryText. */
export interface SessionSummary {
  summaryVi: string;
  errors: Correction[];
  newPhrases: Phrase[];
  tip: string;
}

export const MAX_ERRORS = 5;
export const MAX_PHRASES = 8;
/** Khớp giới hạn của server */
const MAX_TEXT = 3000;

export const SUMMARY_SCHEMA = {
  type: "OBJECT",
  properties: {
    summaryVi: { type: "STRING", description: "Nhận xét bằng tiếng Việt, tối đa 120 từ. Không markdown." },
    errors: {
      type: "ARRAY",
      description: `Các lỗi tiêu biểu của học viên, tối đa ${MAX_ERRORS}, quan trọng nhất trước. Không có thì để mảng rỗng.`,
      items: {
        type: "OBJECT",
        properties: {
          original: { type: "STRING", description: "Câu hoặc cụm học viên đã nói." },
          corrected: { type: "STRING", description: "Cách nói đúng bằng tiếng Nhật." },
          type: { type: "STRING", enum: [...ERROR_TYPES] },
          explanationVi: { type: "STRING", description: "Giải thích bằng tiếng Việt, tối đa 200 ký tự." },
        },
        required: ["original", "corrected", "type", "explanationVi"],
      },
    },
    newPhrases: {
      type: "ARRAY",
      description: `Cụm từ tiếng Nhật trong buổi này đáng học, tối đa ${MAX_PHRASES}.`,
      items: {
        type: "OBJECT",
        properties: { ja: { type: "STRING" }, vi: { type: "STRING", description: "Nghĩa tiếng Việt." } },
        required: ["ja", "vi"],
      },
    },
    tip: { type: "STRING", description: "Một lời khuyên cụ thể bằng tiếng Việt cho lần luyện sau." },
  },
  required: ["summaryVi", "errors", "newPhrases", "tip"],
};

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** null khi JSON hỏng hoặc thiếu phần nhận xét. Lỗi hay cụm từ sai cấu trúc thì chỉ bỏ mục đó. */
export function parseSummary(raw: string): SessionSummary | null {
  const data = readJson(raw);
  const summaryVi = text(data?.summaryVi);
  if (!data || !summaryVi) return null;
  const errors = (Array.isArray(data.errors) ? data.errors : []).map(readCorrection).filter((c): c is Correction => !!c);
  const phrases: Phrase[] = (Array.isArray(data.newPhrases) ? data.newPhrases : []).map((p) => ({ ja: text(p?.ja), vi: text(p?.vi) }));
  return {
    summaryVi,
    errors: errors.slice(0, MAX_ERRORS),
    newPhrases: phrases.filter((p) => p.ja && p.vi).slice(0, MAX_PHRASES),
    tip: text(data.tip),
  };
}

/** Không có nhận xét của AI: lấy các lỗi đã sửa ngay trong lúc nói chuyện. */
export function localSummary(messages: ChatMessage[], summaryVi: string): SessionSummary {
  const errors = messages.flatMap((m) => (m.correction && hasJapanese(m.text) ? [m.correction] : []));
  return { summaryVi, errors: errors.slice(-MAX_ERRORS), newPhrases: [], tip: "" };
}

/** Bản chữ gửi lên server. Chỉ có cách nói đúng, không có câu gốc của người học. */
export function summaryText(s: SessionSummary, goals?: { done: number; total: number }): string {
  const parts = [s.summaryVi];
  if (goals && goals.total > 0) parts.push(`Nhiệm vụ: ${goals.done}/${goals.total}`);
  if (s.errors.length) parts.push(["Cần nhớ:", ...s.errors.map((e) => `・${e.corrected}: ${e.explanationVi}`)].join("\n"));
  if (s.newPhrases.length) parts.push(["Cụm từ mới:", ...s.newPhrases.map((p) => `・${p.ja}: ${p.vi}`)].join("\n"));
  if (s.tip) parts.push(`Lời khuyên: ${s.tip}`);
  return parts.join("\n\n").slice(0, MAX_TEXT);
}
