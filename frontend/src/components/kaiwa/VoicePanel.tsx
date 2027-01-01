"use client";

import { useId } from "react";
import { Volume2 } from "lucide-react";
import { useVoice, type VoiceControl } from "@/components/kaiwa/useVoice";
import { MAX_RATE, MIN_RATE, pickVoice, type SpeakingStyle } from "@/lib/kaiwa/voice";

const STYLES: { id: SpeakingStyle; label: string }[] = [
  { id: "textbook", label: "Giáo trình" },
  { id: "natural", label: "Tự nhiên" },
];

const SAMPLE = "こんにちは。今日もよろしくお願いします。";

function Toggle({ label, note, checked, onChange }: { label: string; note?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 accent-neutral-900" />
      <span>
        {label}
        {note && <span className="block text-[11px] leading-4 text-neutral-400">{note}</span>}
      </span>
    </label>
  );
}

/** Cài đặt nghe và phong cách nói. Lưu ngay vào trình duyệt này. */
export function VoicePanel({ voice }: { voice: VoiceControl }) {
  const { settings, update, voices, speak } = voice;
  const rateId = useId();
  const voiceId = useId();
  const chosen = pickVoice(voices ?? [], settings.voice);

  return (
    <div className="space-y-3 text-xs text-neutral-700">
      {voices?.length === 0 ? (
        <p className="rounded-xl bg-amber-50 px-3 py-2 leading-5 text-amber-800">
          Trình duyệt này chưa có giọng đọc tiếng Nhật nên không nghe được câu của AI. Hãy dùng Edge, hoặc cài thêm giọng tiếng Nhật trong cài
          đặt ngôn ngữ của máy.
        </p>
      ) : (
        <>
          <Toggle label="Tự đọc câu của AI" checked={settings.autoRead} onChange={(autoRead) => update({ autoRead })} />
          <Toggle
            label="Nghe trước, xem chữ sau"
            note="Ẩn chữ của AI cho tới khi bạn bấm Hiện chữ"
            checked={settings.listenFirst}
            onChange={(listenFirst) => update({ listenFirst })}
          />
          <div className="flex items-center gap-3">
            <label htmlFor={rateId} className="w-16 shrink-0">
              Tốc độ
            </label>
            <input
              id={rateId}
              type="range"
              min={MIN_RATE}
              max={MAX_RATE}
              step={0.1}
              value={settings.rate}
              onChange={(e) => update({ rate: Number(e.target.value) })}
              className="min-w-0 flex-1 accent-neutral-900"
            />
            <span className="w-8 shrink-0 text-right tabular-nums">{settings.rate.toFixed(1)}</span>
          </div>
          {voices && (
            <div className="flex items-center gap-3">
              <label htmlFor={voiceId} className="w-16 shrink-0">
                Giọng đọc
              </label>
              <select
                id={voiceId}
                value={chosen?.voiceURI ?? ""}
                onChange={(e) => update({ voice: e.target.value })}
                className="min-w-0 flex-1 rounded-full border border-black/10 bg-white px-3 py-2 outline-none focus:border-black/40"
              >
                {voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name}
                    {v.localService ? "" : " (cần mạng)"}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => speak(-1, SAMPLE)}
                aria-label="Nghe thử giọng đọc"
                className="shrink-0 rounded-full border border-black/10 p-2 hover:border-black/30"
              >
                <Volume2 size={14} />
              </button>
            </div>
          )}
          {chosen && !chosen.localService && (
            <p className="text-[11px] leading-4 text-neutral-400">
              Với giọng cần mạng, trình duyệt gửi câu của AI tới hãng làm trình duyệt (Google hoặc Microsoft) để đọc.
            </p>
          )}
        </>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="w-16 shrink-0">Cách nói</span>
        <div role="radiogroup" aria-label="Cách nói của AI" className="flex gap-1.5">
          {STYLES.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={settings.style === s.id}
              onClick={() => update({ style: s.id })}
              className={`rounded-full px-3.5 py-1.5 transition ${
                settings.style === s.id ? "bg-neutral-900 text-white" : "border border-black/10 text-neutral-600 hover:border-black/30"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <span className="text-[11px] leading-4 text-neutral-400">Chỉ áp dụng cho kịch bản Thân mật</span>
      </div>
    </div>
  );
}

/** Phần cài đặt ở trang chọn. Tách riêng để đọc lại cài đặt mỗi khi quay về từ buổi nói chuyện. */
export function VoiceCard() {
  const voice = useVoice();
  return <VoicePanel voice={voice} />;
}
