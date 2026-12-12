import { ArrowDownRight, ArrowUpRight, Check, Minus } from "lucide-react";

import { BrandMark } from "@/components/brand";

const evaluatorRows = [
  { name: "Answer quality", baseline: "0.82", candidate: "0.91", delta: "+0.09", up: true },
  { name: "JSON schema", baseline: "1.00", candidate: "1.00", delta: "0.00", up: null },
  { name: "Conciseness", baseline: "0.76", candidate: "0.69", delta: "−0.07", up: false },
] as const;

const tasks = [
  { id: "case_014", label: "Order tracking", state: "Improved", up: true },
  { id: "case_027", label: "Refund policy", state: "Unchanged", up: null },
  { id: "case_032", label: "Damaged item", state: "Regressed", up: false },
] as const;

function DeltaIcon({ up }: { up: boolean | null }) {
  if (up === true) return <ArrowUpRight className="size-3.5" aria-hidden="true" />;
  if (up === false) return <ArrowDownRight className="size-3.5" aria-hidden="true" />;
  return <Minus className="size-3.5" aria-hidden="true" />;
}

export function EvaluationPreview() {
  return (
    <div className="preview-window relative overflow-hidden rounded-xl border border-white/12 bg-[#171918] text-[#f8f5ee] shadow-[0_32px_80px_-32px_rgba(0,0,0,0.65)]">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2.5">
          <BrandMark className="size-4 text-brand" />
          <span className="font-mono text-[0.65rem] tracking-wide text-white/55">
            support-agent / regression-024
          </span>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#b7dc8a]/10 px-2.5 py-1 font-mono text-[0.6rem] text-[#c9e8a2] uppercase">
          <span className="size-1.5 rounded-full bg-[#b7dc8a]" aria-hidden="true" />
          Complete
        </span>
      </div>

      <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-[1fr_10.5rem]">
        <div>
          <p className="label-caps text-white/55">Run summary</p>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <div>
              <p className="text-2xl font-medium tracking-[-0.04em] tabular-nums sm:text-3xl">
                94%
              </p>
              <p className="mt-1 text-[0.65rem] text-white/55">Pass rate</p>
            </div>
            <div>
              <p className="text-2xl font-medium tracking-[-0.04em] text-[#c9e8a2] tabular-nums sm:text-3xl">
                +8.4
              </p>
              <p className="mt-1 text-[0.65rem] text-white/55">Pass points</p>
            </div>
            <div>
              <p className="text-2xl font-medium tracking-[-0.04em] tabular-nums sm:text-3xl">
                128
              </p>
              <p className="mt-1 text-[0.65rem] text-white/55">Test cases</p>
            </div>
          </div>
        </div>
        <div
          role="img"
          className="flex items-end gap-1.5 border-t border-white/10 pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5"
          aria-label="Score trend rising from 62 to 94 percent"
        >
          {[42, 50, 45, 62, 58, 72, 68, 82, 78, 94].map((height, index) => (
            <span
              key={`${height}-${index}`}
              className={`w-full rounded-t-[2px] ${index === 9 ? "bg-brand" : "bg-white/15"}`}
              style={{ height: `${height * 0.55}px` }}
              aria-hidden="true"
            />
          ))}
        </div>
      </div>

      <div className="border-t border-white/10 px-4 py-4 sm:px-5">
        <div className="flex items-center justify-between">
          <p className="label-caps text-white/55">Evaluator comparison</p>
          <p className="font-mono text-[0.6rem] text-white/55">v11 → v12</p>
        </div>
        <div className="mt-2 divide-y divide-white/8">
          {evaluatorRows.map((row) => (
            <div
              key={row.name}
              className="grid grid-cols-[1fr_auto] items-center gap-3 py-2.5 text-xs sm:grid-cols-[1fr_3rem_3rem_4rem]"
            >
              <span className="truncate text-white/75">{row.name}</span>
              <span className="hidden font-mono text-[0.65rem] text-white/55 tabular-nums sm:block">
                {row.baseline}
              </span>
              <span className="hidden font-mono text-[0.65rem] text-white/60 tabular-nums sm:block">
                {row.candidate}
              </span>
              <span
                className={`inline-flex items-center justify-end gap-1 font-mono text-[0.65rem] tabular-nums ${row.up === true ? "text-[#c9e8a2]" : row.up === false ? "text-[#ff9c85]" : "text-white/55"}`}
              >
                <DeltaIcon up={row.up} />
                {row.delta}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="border-t border-white/10 bg-white/[0.025] px-4 py-3 sm:px-5">
        <div className="grid gap-1.5 sm:grid-cols-3 sm:gap-3">
          {tasks.map((task) => (
            <div
              key={task.id}
              className="flex items-center justify-between gap-2 rounded-md border border-white/8 bg-black/10 px-2.5 py-2 sm:block"
            >
              <div className="flex items-center gap-2 sm:block">
                <Check className="size-3 text-white/25 sm:hidden" aria-hidden="true" />
                <p className="font-mono text-[0.6rem] text-white/55">{task.id}</p>
                <p className="hidden truncate text-[0.65rem] text-white/60 sm:mt-1 sm:block">
                  {task.label}
                </p>
              </div>
              <span
                className={`mt-0 inline-flex items-center gap-1 font-mono text-[0.6rem] sm:mt-2 ${task.up === true ? "text-[#c9e8a2]" : task.up === false ? "text-[#ff9c85]" : "text-white/55"}`}
              >
                <DeltaIcon up={task.up} />
                {task.state}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
