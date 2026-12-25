import { saveKaiwaSession } from "@/lib/api/kaiwa";
import { summarize } from "@/lib/kaiwa/gemini";
import { buildPayload, type StoredSession } from "@/lib/kaiwa/session";
import { listStored, markSaved, putStored } from "@/lib/kaiwa/store";
import { localSummary } from "@/lib/kaiwa/summary";

export interface FinishResult {
  session: StoredSession;
  /** false: đã giữ trên máy, tự gửi lại ở lần mở Kaiwa sau */
  sent: boolean;
}

/** Gửi tóm tắt lên server. Gửi lại nhiều lần vẫn chỉ tạo một buổi. */
async function send(session: StoredSession, detailed: boolean) {
  await saveKaiwaSession(buildPayload(session, detailed));
  // Đã gửi được mà không ghi lại được thì lần sau gửi thừa một lần, không tạo buổi trùng
  await markSaved(session.id).catch(() => {});
}

/**
 * Tóm tắt rồi lưu. Lỗi khi tóm tắt thì báo lỗi và buổi vẫn là chưa kết thúc.
 * Lỗi khi gửi thì giữ trên máy; chỉ báo lỗi nếu máy cũng không lưu được.
 */
export async function finishSession(apiKey: string, session: StoredSession, detailed: boolean, withSummary = true): Promise<FinishResult> {
  const summary = withSummary
    ? await summarize(apiKey, session.talk, session.messages, Object.keys(session.goalTurns))
    : localSummary(session.messages, "Buổi này chưa có tóm tắt (không tạo được nhận xét từ Gemini).");
  const now = new Date().toISOString();
  // Buổi bỏ dở được tóm tắt sau: giờ kết thúc là lúc nói câu cuối
  const ended: StoredSession = { ...session, summary, status: "pending", endedAt: session.updatedAt, updatedAt: now };
  const kept = await putStored(ended).then(() => true, () => false);
  try {
    await send(ended, detailed);
    return { session: { ...ended, status: "saved" }, sent: true };
  } catch (err) {
    if (!kept) throw err;
    return { session: ended, sent: false };
  }
}

/** Gửi lại các buổi còn chờ, lần lượt. Trả số buổi vừa gửi được. */
export async function flushPending(owner: string, detailed: boolean): Promise<number> {
  const pending = (await listStored(owner)).filter((s) => s.status === "pending");
  let sent = 0;
  for (const s of pending) {
    await send(s, detailed).then(
      () => sent++,
      () => {}
    );
  }
  return sent;
}
