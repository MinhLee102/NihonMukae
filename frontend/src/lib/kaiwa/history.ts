import type { ChatMessage } from "@/lib/kaiwa/types";

/** Số tin nhắn gần nhất gửi kèm mỗi yêu cầu (của người dùng hoặc của AI). */
export const HISTORY_WINDOW = 20;
/** Trần token ước lượng cho system prompt cộng lịch sử. */
export const TOKEN_BUDGET = 6000;

/** Ước lượng dư: chữ Nhật khoảng 1 token mỗi chữ, chữ Latin (kể cả tiếng Việt) khoảng 3 ký tự mỗi token. */
export function estimateTokens(text: string): number {
  let cjk = 0;
  for (const ch of text) if (/[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(ch)) cjk++;
  return cjk + Math.ceil((text.length - cjk) / 3);
}

/** Bỏ các tin cũ nhất cho vừa cửa sổ và ngân sách. Tin cuối luôn được giữ, dù tự nó đã vượt. */
export function trimHistory(
  history: ChatMessage[],
  system: string,
  budget = TOKEN_BUDGET,
  window = HISTORY_WINDOW
): ChatMessage[] {
  const recent = history.slice(-window);
  let used = estimateTokens(system);
  let start = recent.length;
  while (start > 0) {
    used += estimateTokens(recent[start - 1].text);
    if (used > budget && start < recent.length) break;
    start--;
  }
  return recent.slice(start);
}
