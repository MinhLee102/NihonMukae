import { ERROR_TYPES, type AiTurn, type Correction, type ErrorType } from "@/lib/kaiwa/types";

const BASE_SCHEMA = {
  type: "OBJECT",
  properties: {
    reply: { type: "STRING", description: "Lời thoại tiếng Nhật, 1 đến 3 câu. Không chứa phần sửa lỗi hay tiếng Việt." },
    correction: {
      type: "OBJECT",
      nullable: true,
      description: "Lỗi quan trọng nhất trong câu gần nhất của học viên, hoặc null nếu không có lỗi.",
      properties: {
        original: { type: "STRING", description: "Câu hoặc cụm học viên đã nói." },
        corrected: { type: "STRING", description: "Cách nói đúng bằng tiếng Nhật." },
        type: { type: "STRING", enum: [...ERROR_TYPES] },
        explanationVi: { type: "STRING", description: "Giải thích bằng tiếng Việt, tối đa 200 ký tự." },
      },
      required: ["original", "corrected", "type", "explanationVi"],
    },
  },
  required: ["reply", "correction"],
};

/** Schema mỗi lượt AI, gửi trong responseSchema của Gemini. Chỉ kịch bản có nhiệm vụ mới có goalsDone. */
export function turnSchema(goalIds: string[]) {
  if (goalIds.length === 0) return BASE_SCHEMA;
  return {
    ...BASE_SCHEMA,
    properties: {
      ...BASE_SCHEMA.properties,
      goalsDone: {
        type: "ARRAY",
        description: "Mã các nhiệm vụ học viên đã hoàn thành tính tới câu gần nhất. Không có thì để mảng rỗng.",
        items: { type: "STRING", enum: goalIds },
      },
    },
    required: [...BASE_SCHEMA.required, "goalsDone"],
  };
}

const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

export function readJson(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** undefined: sai cấu trúc. null: không có lỗi. */
export function readCorrection(value: unknown): Correction | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== "object") return undefined;
  const c = value as Record<string, unknown>;
  if (!isText(c.original) || !isText(c.corrected) || !isText(c.explanationVi)) return undefined;
  if (!ERROR_TYPES.includes(c.type as ErrorType)) return undefined;
  // AI thỉnh thoảng "sửa" thành đúng câu cũ: không phải lỗi
  if (c.original.trim() === c.corrected.trim()) return null;
  return {
    original: c.original.trim(),
    corrected: c.corrected.trim(),
    type: c.type as ErrorType,
    explanationVi: c.explanationVi.trim(),
  };
}

/**
 * Đọc một lượt AI theo schema. Trả null khi JSON hỏng, thiếu trường hoặc sai kiểu.
 * goalsDone sai thì chỉ bỏ qua, không đáng để gọi lại; chỉ nhận mã có trong goalIds.
 */
export function parseTurn(text: string, goalIds: string[] = []): AiTurn | null {
  const data = readJson(text);
  if (!data || !isText(data.reply)) return null;
  const correction = readCorrection(data.correction);
  if (correction === undefined) return null;
  const done: unknown[] = Array.isArray(data.goalsDone) ? data.goalsDone : [];
  return { reply: data.reply.trim(), correction, goalsDone: goalIds.filter((id) => done.includes(id)), parseFailed: false };
}

/** Phương án cuối khi thử lại vẫn sai schema: giữ câu trả lời nếu đọc được, không thì hiện nguyên văn. */
export function fallbackTurn(text: string): AiTurn {
  const reply = readJson(text)?.reply;
  return { reply: isText(reply) ? reply.trim() : text.trim(), correction: null, goalsDone: [], parseFailed: true };
}

/** Câu không có chữ Nhật nào: học viên viết tiếng Việt vì chưa biết nói, nên phần sửa là gợi ý cách nói chứ không phải lỗi. */
export function hasJapanese(text: string): boolean {
  return /[\u3040-\u30ff\u3400-\u9fff]/.test(text);
}
