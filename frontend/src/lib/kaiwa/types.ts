import type { Scenario } from "@/lib/kaiwa/scenarios";

/** Một buổi nói chuyện: theo chủ đề tự do, hoặc theo kịch bản (khi đó topic là tên kịch bản). */
export interface Talk {
  level: number;
  topic: string;
  scenario?: Scenario;
}

export const ERROR_TYPES = ["grammar", "vocab", "register", "naturalness"] as const;
export type ErrorType = (typeof ERROR_TYPES)[number];

/** Một lỗi AI sửa cho câu người học vừa nói. */
export interface Correction {
  original: string;
  corrected: string;
  type: ErrorType;
  explanationVi: string;
}

export interface ChatMessage {
  role: "user" | "ai";
  text: string;
  /** Chỉ có ở tin của người học: phần sửa của AI cho chính câu đó. */
  correction?: Correction;
  /** Tin của AI không đọc được theo schema, đang hiện nguyên văn. */
  parseFailed?: boolean;
  /** Chỉ có ở tin của AI: gợi ý ba bậc cho lượt người học sắp nói */
  hints?: string[];
  /** Bậc gợi ý cao nhất người học đã mở ở tin này (1 đến 3) */
  hintLevel?: number;
  /** Tin của AI đến trong lúc bật chế độ nghe trước: chữ còn ẩn, hay người học đã bấm hiện */
  listen?: "hidden" | "revealed";
}

/** Kết quả một lượt AI. */
export interface AiTurn {
  reply: string;
  correction: Correction | null;
  /** Mã nhiệm vụ AI cho là người học vừa hoàn thành */
  goalsDone: string[];
  /** Đủ ba bậc, hoặc rỗng khi AI trả thiếu */
  hints: string[];
  parseFailed: boolean;
}
