"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { japaneseVoices, loadVoiceSettings, pickVoice, saveVoiceSettings, sentences, type VoiceSettings } from "@/lib/kaiwa/voice";

/** Trình duyệt tải danh sách giọng sau khi mở trang. Quá thời gian này mà chưa có gì thì coi như không có giọng nào. */
const VOICES_TIMEOUT = 2000;

/** Cài đặt giọng đọc và việc đọc. Chỉ dùng ở phần chỉ hiện sau khi đăng nhập, vì đọc localStorage ngay lần vẽ đầu. */
export function useVoice() {
  const [settings, setSettings] = useState<VoiceSettings>(loadVoiceSettings);
  /** null: trình duyệt chưa tải xong danh sách giọng */
  const [voices, setVoices] = useState<SpeechSynthesisVoice[] | null>(null);
  /** Mã của câu đang đọc, do nơi gọi đặt */
  const [speaking, setSpeaking] = useState<number | null>(null);
  // Giữ tham chiếu: Chrome có thể dọn mất utterance trước khi báo đọc xong
  const queue = useRef<SpeechSynthesisUtterance[]>([]);

  useEffect(() => {
    const synth = window.speechSynthesis as SpeechSynthesis | undefined;
    if (!synth) return setVoices([]);
    const read = () => {
      const found = japaneseVoices(synth.getVoices());
      setVoices((old) => (found.length > 0 || old !== null ? found : null));
    };
    read();
    const timer = setTimeout(() => setVoices((old) => old ?? []), VOICES_TIMEOUT);
    synth.addEventListener?.("voiceschanged", read);
    return () => {
      clearTimeout(timer);
      synth.removeEventListener?.("voiceschanged", read);
      queue.current = [];
      synth.cancel();
    };
  }, []);

  const stop = useCallback(() => {
    queue.current = [];
    setSpeaking(null);
    window.speechSynthesis?.cancel();
  }, []);

  const { rate, voice: uri } = settings;
  const speak = useCallback(
    (id: number, text: string) => {
      const voice = pickVoice(voices ?? [], uri);
      const parts = sentences(text);
      if (!voice || parts.length === 0) return;
      stop();
      const list = parts.map((part) => {
        const u = new SpeechSynthesisUtterance(part);
        u.voice = voice;
        u.lang = "ja-JP";
        u.rate = rate;
        return u;
      });
      // Bị ngắt để đọc câu khác thì queue đã đổi, không đụng vào trạng thái của câu mới.
      // Lỗi thường gặp nhất là trình duyệt chưa cho phát tiếng khi người dùng chưa bấm gì: bỏ qua, vẫn còn nút nghe.
      const done = () => {
        if (queue.current === list) stop();
      };
      list.forEach((u) => (u.onerror = done));
      list[list.length - 1].onend = done;
      queue.current = list;
      setSpeaking(id);
      list.forEach((u) => window.speechSynthesis.speak(u));
    },
    [voices, uri, rate, stop]
  );

  const update = (patch: Partial<VoiceSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveVoiceSettings(next);
  };

  return { settings, update, voices, speaking, speak, stop };
}

export type VoiceControl = ReturnType<typeof useVoice>;
