"use client";

import { useEffect, useState } from "react";
import { KAIWA_MODELS, loadModelId, saveModelId } from "@/lib/kaiwa/models";

/** Chọn model Gemini. Lưu ngay vào trình duyệt nên có hiệu lực từ lượt kế tiếp, kể cả khi đang chat. */
export function ModelSelect({ detailed }: { detailed?: boolean }) {
  const [id, setId] = useState(KAIWA_MODELS[0].id);

  useEffect(() => setId(loadModelId()), []);

  return (
    <select
      value={id}
      aria-label="Model AI"
      onChange={(e) => {
        setId(e.target.value);
        saveModelId(e.target.value);
      }}
      className={`rounded-full border border-black/10 bg-white px-3 py-2 text-xs text-neutral-700 outline-none hover:border-black/30 focus:border-black/40 ${
        detailed ? "max-w-full" : "max-w-[7rem] sm:max-w-[9.5rem]"
      }`}
    >
      {KAIWA_MODELS.map((m) => (
        <option key={m.id} value={m.id}>
          {detailed ? `${m.label} (${m.note})` : m.label}
        </option>
      ))}
    </select>
  );
}
