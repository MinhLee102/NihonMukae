"use client";

import { useState, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import {
  EMPTY_DRAFT,
  LIMITS,
  MAX_CUSTOM,
  buildScenario,
  draftFrom,
  saveCustomScenario,
  validateDraft,
  type DraftErrors,
  type ScenarioDraft,
} from "@/lib/kaiwa/customScenarios";
import { MAX_GOALS, REGISTER_LABEL, type Register, type Scenario } from "@/lib/kaiwa/scenarios";

const INPUT = "w-full rounded-lg border border-black/10 bg-white px-3 py-2 text-sm outline-none focus:border-black/40";

function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-neutral-700">{label}</span>
      {children}
      {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
    </label>
  );
}

/** Tạo mới (không có base), sửa kịch bản của mình, hoặc sao chép một kịch bản có sẵn. */
export function ScenarioForm({
  base,
  onSaved,
  onCancel,
}: {
  base?: Scenario;
  onSaved: (list: Scenario[], saved: Scenario) => void;
  onCancel: () => void;
}) {
  const editing = base?.group === "custom";
  const [draft, setDraft] = useState<ScenarioDraft>(() => (base ? draftFrom(base, !editing) : EMPTY_DRAFT));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [failed, setFailed] = useState(false);

  const set = (patch: Partial<ScenarioDraft>) => setDraft((d) => ({ ...d, ...patch }));

  const save = () => {
    const found = validateDraft(draft);
    setErrors(found);
    setFailed(false);
    if (Object.keys(found).length > 0) return;
    const scenario = buildScenario(draft, base, editing ? base.id : undefined);
    const list = saveCustomScenario(scenario);
    if (list) onSaved(list, scenario);
    else setFailed(true);
  };

  return (
    <div className="space-y-4 rounded-xl border border-black/10 bg-[#F5F3EE] p-4">
      <p className="text-sm font-semibold text-neutral-900">
        {editing ? "Sửa kịch bản" : base ? "Tuỳ chỉnh thành kịch bản của bạn" : "Tạo kịch bản mới"}
      </p>
      <Field label="Tên kịch bản" error={errors.titleVi}>
        <input value={draft.titleVi} maxLength={LIMITS.titleVi} onChange={(e) => set({ titleVi: e.target.value })} placeholder="Xin đổi ca làm" className={INPUT} />
      </Field>
      <Field label="Bối cảnh" error={errors.setting}>
        <textarea
          value={draft.setting}
          maxLength={LIMITS.setting}
          rows={3}
          onChange={(e) => set({ setting: e.target.value })}
          placeholder="Quán ăn nơi bạn làm thêm, cuối giờ làm. Tuần sau bạn có bài thi nên muốn đổi ca."
          className={INPUT}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="AI đóng vai" error={errors.aiRole}>
          <input value={draft.aiRole} maxLength={LIMITS.role} onChange={(e) => set({ aiRole: e.target.value })} placeholder="Quản lý quán, vui tính" className={INPUT} />
        </Field>
        <Field label="Bạn đóng vai" error={errors.userRole}>
          <input value={draft.userRole} maxLength={LIMITS.role} onChange={(e) => set({ userRole: e.target.value })} placeholder="Nhân viên làm thêm" className={INPUT} />
        </Field>
      </div>
      <Field label="Mức lịch sự bạn cần dùng" error={errors.register}>
        <select value={draft.register} onChange={(e) => set({ register: e.target.value as Register })} className={INPUT}>
          {(Object.keys(REGISTER_LABEL) as Register[]).map((r) => (
            <option key={r} value={r}>
              {REGISTER_LABEL[r]}
            </option>
          ))}
        </select>
      </Field>
      <div>
        <p className="mb-1.5 text-xs font-medium text-neutral-700">Nhiệm vụ của bạn (1 đến {MAX_GOALS})</p>
        <div className="space-y-2">
          {draft.goals.map((g, i) => (
            <div key={i} className="flex gap-2">
              <input
                value={g}
                maxLength={LIMITS.goal}
                aria-label={`Nhiệm vụ ${i + 1}`}
                onChange={(e) => set({ goals: draft.goals.map((x, j) => (j === i ? e.target.value : x)) })}
                placeholder="Nêu lý do muốn đổi ca"
                className={INPUT}
              />
              {draft.goals.length > 1 && (
                <button
                  type="button"
                  aria-label={`Bỏ nhiệm vụ ${i + 1}`}
                  onClick={() => set({ goals: draft.goals.filter((_, j) => j !== i) })}
                  className="shrink-0 p-1 text-neutral-400 hover:text-red-600"
                >
                  <X size={16} />
                </button>
              )}
            </div>
          ))}
        </div>
        {errors.goals && <p className="mt-1 text-xs text-red-600">{errors.goals}</p>}
        {draft.goals.length < MAX_GOALS && (
          <button type="button" onClick={() => set({ goals: [...draft.goals, ""] })} className="mt-2 flex items-center gap-1 text-xs text-neutral-600 underline">
            <Plus size={12} /> Thêm nhiệm vụ
          </button>
        )}
      </div>
      <p className="text-[11px] leading-4 text-neutral-500">
        Kịch bản chỉ lưu trong trình duyệt này và được gửi tới Google Gemini khi bạn chat. Riêng tên kịch bản được lưu cùng tóm tắt buổi
        nói chuyện vào tài khoản của bạn. Đừng ghi thông tin cá nhân.
      </p>
      {failed && (
        <p className="text-xs text-red-600">Không lưu được. Bạn đã có đủ {MAX_CUSTOM} kịch bản, hoặc trình duyệt đang chặn lưu dữ liệu.</p>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={save} className="rounded-full bg-neutral-900 px-5 py-2 text-xs font-medium text-white">
          Lưu kịch bản
        </button>
        <button type="button" onClick={onCancel} className="rounded-full border border-black/10 bg-white px-5 py-2 text-xs text-neutral-700 hover:border-black/30">
          Huỷ
        </button>
      </div>
    </div>
  );
}
