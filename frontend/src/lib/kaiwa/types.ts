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
}

/** Kết quả một lượt AI. */
export interface AiTurn {
  reply: string;
  correction: Correction | null;
  parseFailed: boolean;
}
