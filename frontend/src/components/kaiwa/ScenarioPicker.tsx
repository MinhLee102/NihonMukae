"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { ScenarioForm } from "@/components/kaiwa/ScenarioForm";
import { MAX_CUSTOM, deleteCustomScenario, loadCustomScenarios } from "@/lib/kaiwa/customScenarios";
import { REGISTER_LABEL, SCENARIOS, type Register, type Scenario, type ScenarioGroup } from "@/lib/kaiwa/scenarios";

const REGISTER_TONE: Record<Register, string> = {
  casual: "bg-emerald-100 text-emerald-800",
  teinei: "bg-sky-100 text-sky-800",
  keigo: "bg-violet-100 text-violet-800",
};

export function RegisterBadge({ register }: { register: Register }) {
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${REGISTER_TONE[register]}`}>{REGISTER_LABEL[register]}</span>;
}

function levelText(levels: number[]): string {
  if (levels.length === 0) return "";
  const easiest = Math.max(...levels);
  const hardest = Math.min(...levels);
  return easiest === hardest ? `Hợp N${easiest}` : `Hợp N${easiest} đến N${hardest}`;
}

/** Danh sách kịch bản của một nhóm. Nhóm "custom" có thêm tạo, sửa, xoá. */
export function ScenarioPicker({
  group,
  level,
  selected,
  onSelect,
  onCustomised,
}: {
  group: ScenarioGroup;
  level: number;
  selected: Scenario | null;
  onSelect: (s: Scenario | null) => void;
  /** Vừa lưu một kịch bản riêng: trang chuyển sang tab "Của tôi" */
  onCustomised: () => void;
}) {
  const [custom, setCustom] = useState<Scenario[]>([]);
  /** undefined: không mở form. null: tạo mới. Scenario: sửa hoặc sao chép. */
  const [form, setForm] = useState<Scenario | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setCustom(loadCustomScenarios()), []);
  useEffect(() => {
    setForm(undefined);
    setError(null);
  }, [group]);

  const list = group === "custom" ? custom : SCENARIOS.filter((s) => s.group === group);
  const full = custom.length >= MAX_CUSTOM;

  /** Bỏ chọn khi mở form, để nút Bắt đầu không làm mất phần đang nhập. Huỷ thì chọn lại như cũ. */
  const openForm = (s: Scenario | null) => {
    setForm(s);
    onSelect(null);
  };

  const remove = (s: Scenario) => {
    if (!window.confirm(`Xoá kịch bản "${s.titleVi}"?`)) return;
    const next = deleteCustomScenario(s.id);
    if (!next) return setError("Trình duyệt đang chặn lưu dữ liệu nên không xoá được.");
    setCustom(next);
    if (selected?.id === s.id) onSelect(null);
  };

  if (form !== undefined) {
    return (
      <ScenarioForm
        key={form?.id ?? "new"}
        base={form ?? undefined}
        onCancel={() => {
          onSelect(form);
          setForm(undefined);
        }}
        onSaved={(next, saved) => {
          setCustom(next);
          setForm(undefined);
          onSelect(saved);
          onCustomised();
        }}
      />
    );
  }

  return (
    <div className="space-y-2">
      {group === "custom" && (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
          <button
            type="button"
            onClick={() => openForm(null)}
            disabled={full}
            className="flex items-center gap-1.5 rounded-full border border-black/10 px-4 py-2 text-xs text-neutral-700 hover:border-black/30 disabled:opacity-40"
          >
            <Plus size={13} /> Tạo kịch bản
          </button>
          <span className="text-[11px] tabular-nums text-neutral-400">
            {custom.length}/{MAX_CUSTOM}
          </span>
        </div>
      )}
      {group === "custom" && custom.length === 0 && (
        <p className="rounded-xl bg-[#F5F3EE] px-4 py-3 text-xs leading-5 text-neutral-500">
          Bạn chưa có kịch bản riêng. Tạo mới ở đây, hoặc mở một kịch bản có sẵn rồi bấm &ldquo;Tuỳ chỉnh&rdquo;.
        </p>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
      {list.map((s) => {
        const active = selected?.id === s.id;
        return (
          <div key={s.id} className={`rounded-xl border transition ${active ? "border-neutral-900 bg-[#F5F3EE]" : "border-black/10 hover:border-black/30"}`}>
            <button type="button" aria-pressed={active} onClick={() => onSelect(active ? null : s)} className="block w-full px-4 py-3 text-left">
              <span className="flex items-start justify-between gap-2">
                <span className="min-w-0 break-words text-sm font-medium text-neutral-900">{s.titleVi}</span>
                <RegisterBadge register={s.register} />
              </span>
              <span className="mt-1 block break-words text-xs leading-5 text-neutral-500">AI: {s.aiRole}</span>
              {active && (
                <span className="mt-2 block space-y-2 break-words text-xs leading-5 text-neutral-700">
                  <span className="block">Bạn: {s.userRole}</span>
                  <span className="block">{s.setting}</span>
                  <span className="block">
                    <span className="font-semibold">Nhiệm vụ</span>
                    {s.goals.map((g) => (
                      <span key={g.id} className="block pl-3">
                        · {g.textVi}
                      </span>
                    ))}
                  </span>
                </span>
              )}
            </button>
            {active && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 pb-3 text-[11px] text-neutral-500">
                {s.levels.length > 0 && (
                  <span className={s.levels.includes(level) ? "" : "text-amber-700"}>
                    {levelText(s.levels)}
                    {s.levels.includes(level) ? "" : ", bạn vẫn chọn được"}
                  </span>
                )}
                {s.group === "custom" ? (
                  <>
                    <button type="button" onClick={() => openForm(s)} className="underline hover:text-neutral-900">
                      Sửa
                    </button>
                    <button type="button" onClick={() => remove(s)} className="underline hover:text-red-600">
                      Xoá
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => openForm(s)} disabled={full} className="underline hover:text-neutral-900 disabled:opacity-40">
                    {full ? `Đã đủ ${MAX_CUSTOM} kịch bản riêng` : "Tuỳ chỉnh"}
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
