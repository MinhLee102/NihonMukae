/**
 * Gọi Gemini trực tiếp từ trình duyệt bằng key của chính người dùng.
 * Key chỉ nằm trong localStorage của máy họ và chỉ được gửi tới Google (qua header, không nằm trong URL);
 * server của app không nhìn thấy và không lưu key.
 */

import { trimHistory } from "@/lib/kaiwa/history";
import { KAIWA_MODELS, loadModelId, nextModel, type KaiwaModel } from "@/lib/kaiwa/models";
import { chatSystem, openingFor, transcriptText } from "@/lib/kaiwa/prompts";
import { SUMMARY_SCHEMA, localSummary, parseSummary, type SessionSummary } from "@/lib/kaiwa/summary";
import { fallbackTurn, parseTurn, turnSchema } from "@/lib/kaiwa/turn";
import type { AiTurn, ChatMessage, Talk } from "@/lib/kaiwa/types";
import type { SpeakingStyle } from "@/lib/kaiwa/voice";

const KEY_STORAGE = "kaiwa.geminiKey";
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

export class GeminiError extends Error {
  constructor(
    message: string,
    readonly kind: "key" | "quota" | "network" | "other"
  ) {
    super(message);
  }
}

export function loadApiKey(): string {
  try {
    return localStorage.getItem(KEY_STORAGE) ?? "";
  } catch {
    return "";
  }
}

export function saveApiKey(key: string): boolean {
  try {
    localStorage.setItem(KEY_STORAGE, key.trim());
    return true;
  } catch {
    return false;
  }
}

export function clearApiKey() {
  try {
    localStorage.removeItem(KEY_STORAGE);
  } catch {
    // trình duyệt chặn lưu trữ: không còn gì để xoá
  }
}

interface Content {
  role: "user" | "model";
  parts: { text: string }[];
}

interface GenerateOptions {
  system: string;
  contents: Content[];
  /** true: trả JSON tự do. Object: ép đúng schema. */
  json?: boolean | object;
}

/** Gồm cả token "suy nghĩ", nên để rộng: đặt thấp thì câu trả lời có thể bị cắt cụt. */
const MAX_OUTPUT_TOKENS = 4096;

function requestBody(model: KaiwaModel, opts: GenerateOptions) {
  return JSON.stringify({
    systemInstruction: { parts: [{ text: opts.system }] },
    contents: opts.contents,
    generationConfig: {
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      ...(opts.json ? { responseMimeType: "application/json" } : {}),
      ...(typeof opts.json === "object" ? { responseSchema: opts.json } : {}),
      thinkingConfig: { thinkingLevel: model.thinkingLevel },
    },
  });
}

/** Gọi model đã chọn trong cài đặt, tự chuyển model khi model đó không còn hoặc hết hạn mức. */
async function generate(apiKey: string, opts: GenerateOptions): Promise<string> {
  const chosen = loadModelId();
  let model: KaiwaModel | null = KAIWA_MODELS.find((m) => m.id === chosen) ?? KAIWA_MODELS[0];
  let triedLighter = false;
  let lastError = new GeminiError("Không gọi được Gemini.", "other");
  const tried: string[] = [];

  while (model) {
    tried.push(model.id);
    let res: Response;
    try {
      res = await fetch(`${ENDPOINT}/${model.id}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: requestBody(model, opts),
      });
    } catch {
      throw new GeminiError("Không kết nối được tới Gemini. Kiểm tra mạng rồi thử lại.", "network");
    }

    if (res.ok) return readText(await res.json());

    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    const detail = body?.error?.message ?? "";
    if (res.status === 404) {
      // Model nhẹ thử sau khi hết hạn mức mà không còn thì vẫn báo lỗi hạn mức ban đầu
      if (triedLighter) break;
      lastError = new GeminiError("Các model Gemini trong danh sách không còn khả dụng. Hãy báo cho quản trị viên.", "other");
      model = nextModel(model.id, tried, "missing");
      continue;
    }
    if (res.status === 429 || res.status === 503) {
      lastError =
        res.status === 429
          ? new GeminiError("Key của bạn đã hết hạn mức miễn phí lúc này. Đợi một chút rồi thử lại, hoặc chọn model khác.", "quota")
          : new GeminiError("Gemini đang quá tải. Đợi một chút rồi thử lại.", "other");
      model = triedLighter ? null : nextModel(model.id, tried, "busy");
      triedLighter = true;
      continue;
    }
    if (res.status === 400 && /api key/i.test(detail)) throw new GeminiError("Key Gemini không hợp lệ.", "key");
    if (res.status === 401 || res.status === 403) throw new GeminiError("Key Gemini không được phép dùng. Kiểm tra lại key.", "key");
    throw new GeminiError(`Gemini báo lỗi (${res.status}).`, "other");
  }
  throw lastError;
}

function readText(data: {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  promptFeedback?: { blockReason?: string };
}): string {
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  const text = parts.filter((p) => !p.thought).map((p) => p.text ?? "").join("").trim();
  if (!text) {
    throw new GeminiError(
      data.promptFeedback?.blockReason ? "Gemini từ chối nội dung này, hãy nói theo cách khác." : "Gemini không trả lời, hãy thử lại.",
      "other"
    );
  }
  return text;
}

function toContents(history: ChatMessage[], system: string, opening: string): Content[] {
  let recent = trimHistory(history, system);
  // Lịch sử gửi đi phải bắt đầu bằng lượt của người dùng: đã cắt bớt thì bỏ câu AI ở đầu, còn đủ thì thêm lại lời mở đầu
  const cut = recent.length < history.length;
  if (cut && recent.length > 1 && recent[0].role === "ai") recent = recent.slice(1);
  const contents: Content[] = recent.map((m) => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: m.text }] }));
  if (contents[0]?.role !== "user") contents.unshift({ role: "user", parts: [{ text: opening }] });
  return contents;
}

/** Câu mở đầu của AI (history rỗng) hoặc câu trả lời kèm phần sửa lỗi cho lượt vừa nói. */
export async function nextReply(apiKey: string, talk: Talk, history: ChatMessage[], style?: SpeakingStyle): Promise<AiTurn> {
  const system = chatSystem(talk, style);
  const goalIds = talk.scenario?.goals.map((g) => g.id) ?? [];
  const opts = { system, contents: toContents(history, system, openingFor(talk)), json: turnSchema(goalIds) };
  const first = await generate(apiKey, opts);
  const turn = parseTurn(first, goalIds);
  if (turn) return turn;
  // Sai schema: thử lại đúng một lần. Lần thử lại lỗi mạng hay hết hạn mức thì vẫn dùng câu trả lời đầu
  const second = await generate(apiKey, opts).catch(() => first);
  return parseTurn(second, goalIds) ?? fallbackTurn(second);
}

/** 3 chủ đề gợi ý hợp trình độ. */
export async function suggestTopics(apiKey: string, level: number): Promise<string[]> {
  const text = await generate(apiKey, {
    system: "Bạn là giáo viên tiếng Nhật. Chỉ trả về JSON.",
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `Gợi ý 3 chủ đề hội thoại tiếng Nhật đời thường, khác nhau, phù hợp học viên trình độ N${level}. Mỗi chủ đề viết bằng tiếng Việt, tối đa 8 từ, kèm tên tiếng Nhật trong ngoặc. Trả về mảng JSON gồm 3 chuỗi.`,
          },
        ],
      },
    ],
    json: true,
  });
  try {
    const arr = JSON.parse(text) as unknown;
    if (Array.isArray(arr)) return arr.filter((x): x is string => typeof x === "string" && x.trim() !== "").slice(0, 3);
  } catch {
    // rơi xuống dưới
  }
  throw new GeminiError("Không đọc được gợi ý chủ đề, hãy thử lại.", "other");
}

/** Nhận xét cuối buổi. AI trả sai cấu trúc hai lần thì dùng các lỗi đã sửa trong lúc nói chuyện. */
export async function summarize(apiKey: string, talk: Talk, history: ChatMessage[], goalsDone: string[] = []): Promise<SessionSummary> {
  const transcript = transcriptText(history).slice(-8000);
  const s = talk.scenario;
  const about = s
    ? `kịch bản: ${s.titleVi}, học viên đóng vai ${s.userRole}, AI đóng vai ${s.aiRole}. Nhiệm vụ: ${s.goals
        .map((g) => `${g.textVi} (${goalsDone.includes(g.id) ? "đã xong" : "chưa xong"})`)
        .join("; ")}`
    : `chủ đề: ${talk.topic}`;
  const opts: GenerateOptions = {
    system: "Bạn là giáo viên tiếng Nhật, viết nhận xét ngắn gọn bằng tiếng Việt.",
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `Dưới đây là một buổi hội thoại luyện tập (trình độ N${talk.level}, ${about}). Hãy nhận xét học viên: nội dung đã nói và điểm làm tốt, các lỗi tiêu biểu, cụm từ đáng học, và một lời khuyên. Chỉ nêu lỗi có thật trong câu của học viên.\n\n${transcript}`,
          },
        ],
      },
    ],
    json: SUMMARY_SCHEMA,
  };
  const first = parseSummary(await generate(apiKey, opts));
  if (first) return first;
  const second = await generate(apiKey, opts).then(parseSummary, () => null);
  return second ?? localSummary(history, "Không đọc được nhận xét của AI lần này.");
}
