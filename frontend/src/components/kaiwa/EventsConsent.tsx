"use client";

import { useState } from "react";
import { acceptConsent, withdrawConsent, type ConsentStatus } from "@/lib/api/consent";
import { getApiErrorMessage } from "@/lib/api/flashcard";

/** Tuỳ chọn riêng của ADMIN: lưu chi tiết lỗi ở server để dùng với Shiori. */
export function EventsConsent({ status, onChange }: { status: ConsentStatus; onChange: (s: ConsentStatus) => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = async () => {
    if (status.accepted && !window.confirm("Tắt và xoá hẳn mọi chi tiết lỗi đã lưu trên server? Tóm tắt các buổi vẫn còn. Không khôi phục được.")) return;
    setSaving(true);
    setError(null);
    try {
      onChange(status.accepted ? await withdrawConsent(status.kind) : await acceptConsent(status.kind, status.currentVersion));
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-black/5 bg-white p-5">
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" checked={status.accepted} disabled={saving} onChange={toggle} className="mt-0.5 h-4 w-4 shrink-0 accent-neutral-900" />
        <span className="text-sm text-neutral-900">
          Lưu chi tiết lỗi để dùng với Shiori
          <span className="mt-1 block text-xs leading-5 text-neutral-500">
            Chỉ quản trị viên thấy mục này. Khi bật, server lưu thêm câu sai, câu đúng, giải thích, nhiệm vụ đã xong, kịch bản và số liệu
            của các buổi kết thúc từ lúc này. Toàn bộ hội thoại vẫn không được gửi. Tắt đi thì chi tiết đã lưu bị xoá.
          </span>
        </span>
      </label>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}
