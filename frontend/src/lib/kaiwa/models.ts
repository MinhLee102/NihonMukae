/**
 * Model Gemini dùng cho Kaiwa, xếp từ mạnh đến nhẹ. Chỉ để model có gói miễn phí.
 * Kiểm tra lại tại https://aistudio.google.com/docs/pricing và /docs/deprecations khi thêm hoặc bỏ model.
 */
export interface KaiwaModel {
  id: string;
  label: string;
  note: string;
  /** Mức suy nghĩ thấp nhất hợp lý: hội thoại cần trả lời nhanh. Mỗi model hỗ trợ các mức khác nhau. */
  thinkingLevel: "minimal" | "low";
}

export const KAIWA_MODELS: KaiwaModel[] = [
  { id: "gemini-helium", label: "Gemini Helium", note: "Mới nhất, sửa lỗi tốt nhất", thinkingLevel: "low" },
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", note: "Cân bằng", thinkingLevel: "low" },
  { id: "gemini-3.6-flash", label: "Gemini 3.6 Flash", note: "Cân bằng, đời trước", thinkingLevel: "minimal" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", note: "Nhanh và nhẹ nhất", thinkingLevel: "minimal" },
];

const MODEL_STORAGE = "kaiwa.model";

/** Model đã chọn trong cài đặt. Giá trị lạ (model đã bị bỏ khỏi danh sách) thì về mặc định. */
export function loadModelId(): string {
  try {
    const saved = localStorage.getItem(MODEL_STORAGE);
    if (saved && KAIWA_MODELS.some((m) => m.id === saved)) return saved;
  } catch {
    // trình duyệt chặn lưu trữ: dùng mặc định
  }
  return KAIWA_MODELS[0].id;
}

export function saveModelId(id: string) {
  try {
    localStorage.setItem(MODEL_STORAGE, id);
  } catch {
    // không lưu được thì lần sau dùng lại mặc định
  }
}

export type Failure = "missing" | "busy";

/**
 * Model thử tiếp sau khi `failed` lỗi, hoặc null nếu nên báo lỗi cho người dùng.
 * missing (404): model kế tiếp chưa thử, hết danh sách bên dưới thì quay lên model mạnh hơn.
 * busy (429, 503): thử model nhẹ nhất đúng một lần, vì hạn mức tính riêng theo từng model.
 */
export function nextModel(failed: string, tried: string[], failure: Failure): KaiwaModel | null {
  const left = KAIWA_MODELS.filter((m) => m.id !== failed && !tried.includes(m.id));
  if (failure === "busy") {
    const lightest = KAIWA_MODELS[KAIWA_MODELS.length - 1];
    return left.includes(lightest) ? lightest : null;
  }
  const from = KAIWA_MODELS.findIndex((m) => m.id === failed);
  return left.find((m) => KAIWA_MODELS.indexOf(m) > from) ?? left[0] ?? null;
}
