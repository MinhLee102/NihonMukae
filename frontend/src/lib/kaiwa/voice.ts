/** Giọng đọc câu của AI. Trình duyệt tự đọc bằng speechSynthesis, app không gọi dịch vụ nào. */

export type SpeakingStyle = "textbook" | "natural";

export interface VoiceSettings {
  autoRead: boolean;
  rate: number;
  /** voiceURI đã chọn, rỗng là để app tự chọn */
  voice: string;
  /** Ẩn chữ của AI tới khi bấm "Hiện chữ" */
  listenFirst: boolean;
  style: SpeakingStyle;
}

export const MIN_RATE = 0.8;
export const MAX_RATE = 1.3;
export const DEFAULT_VOICE: VoiceSettings = { autoRead: true, rate: 1, voice: "", listenFirst: false, style: "textbook" };

const STORAGE = "kaiwa.voice";

/** Giá trị lạ hoặc thiếu thì dùng mặc định cho riêng mục đó. */
export function loadVoiceSettings(): VoiceSettings {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE) ?? "{}") as Partial<VoiceSettings> | null;
    return {
      autoRead: typeof s?.autoRead === "boolean" ? s.autoRead : DEFAULT_VOICE.autoRead,
      rate: typeof s?.rate === "number" && s.rate >= MIN_RATE && s.rate <= MAX_RATE ? s.rate : DEFAULT_VOICE.rate,
      voice: typeof s?.voice === "string" ? s.voice : DEFAULT_VOICE.voice,
      listenFirst: s?.listenFirst === true,
      style: s?.style === "natural" ? "natural" : "textbook",
    };
  } catch {
    return DEFAULT_VOICE;
  }
}

export function saveVoiceSettings(s: VoiceSettings) {
  try {
    localStorage.setItem(STORAGE, JSON.stringify(s));
  } catch {
    // không lưu được thì lần sau dùng lại mặc định
  }
}

export type Voice = Pick<SpeechSynthesisVoice, "name" | "lang" | "voiceURI" | "localService">;

/** Nhỏ hơn đứng trước: giọng tự nhiên, rồi giọng trên máy, rồi giọng cần mạng. */
function rank(v: Voice): number {
  if (/natural|neural/i.test(v.name)) return 0;
  return v.localService ? 1 : 2;
}

/** Các giọng tiếng Nhật, tốt nhất trước. Android ghi mã là ja_JP. */
export function japaneseVoices<T extends Voice>(all: T[]): T[] {
  return all.filter((v) => /^ja([-_]|$)/i.test(v.lang)).sort((a, b) => rank(a) - rank(b));
}

/** Giọng đã chọn, hoặc giọng tốt nhất khi chưa chọn hay giọng đó không còn. */
export function pickVoice<T extends Voice>(voices: T[], uri: string): T | undefined {
  return voices.find((v) => v.voiceURI === uri) ?? voices[0];
}

/** Đọc từng câu: Chrome tự ngắt một lượt đọc dài quá khoảng 15 giây. */
export function sentences(text: string): string[] {
  return (text.match(/[^。！？!?\n]+[。！？!?」』）)]*/g) ?? []).map((s) => s.trim()).filter(Boolean);
}
