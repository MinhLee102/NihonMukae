import { CheckCircle2, Circle } from "lucide-react";
import type { Goal } from "@/lib/kaiwa/scenarios";

export function GoalList({ goals, done }: { goals: Goal[]; done: string[] }) {
  return (
    <ul className="space-y-1">
      {goals.map((g) => {
        const finished = done.includes(g.id);
        const Icon = finished ? CheckCircle2 : Circle;
        return (
          <li key={g.id} className={`flex items-start gap-1.5 text-xs leading-5 ${finished ? "text-emerald-700" : "text-neutral-600"}`}>
            <Icon size={14} className="mt-[3px] shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">{g.textVi}</span>
            {finished && <span className="sr-only">(đã xong)</span>}
          </li>
        );
      })}
    </ul>
  );
}
