import { ArrowDownRight, ArrowUpRight, Check, Minus } from "lucide-react";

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
    <div className="relative overflow-hidden rounded-lg border border-mist bg-white text-navy">
      <div className="flex items-center justify-between border-b border-mist bg-frost px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-[0.6875rem] text-slate-deep">
            support-agent / regression-024
          </span>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-sm bg-[#0e8a5f]/[0.08] px-2.5 py-1 text-[0.6875rem] font-medium text-[#0e7c4f]">
          <span className="size-1.5 rounded-full bg-[#0e8a5f]" aria-hidden="true" />
          Complete
        </span>
      </div>

      <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-[1fr_10.5rem]">
        <div>
          <p className="label-caps text-slate-deep">Run summary</p>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <div>
              <p className="text-2xl font-light tracking-[-0.03em] tabular-nums sm:text-3xl">94%</p>
              <p className="mt-1 text-[0.6875rem] text-slate-deep">Pass rate</p>
            </div>
            <div>
              <p className="text-2xl font-light tracking-[-0.03em] text-[#0e7c4f] tabular-nums sm:text-3xl">
                +8.4
              </p>
              <p className="mt-1 text-[0.6875rem] text-slate-deep">Pass points</p>
            </div>
            <div>
              <p className="text-2xl font-light tracking-[-0.03em] tabular-nums sm:text-3xl">128</p>
              <p className="mt-1 text-[0.6875rem] text-slate-deep">Test cases</p>
            </div>
          </div>
        </div>
        <div
          role="img"
          className="flex items-end gap-1.5 border-t border-mist pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5"
          aria-label="Score trend rising from 62 to 94 percent"
        >
          {[42, 50, 45, 62, 58, 72, 68, 82, 78, 94].map((height, index) => (
            <span
              key={`${height}-${index}`}
              className={`reveal-grow w-full rounded-t-[2px] ${index === 9 ? "bg-violet" : "bg-[#d5def0]"}`}
              style={{ height: `${height * 0.55}px`, "--i": index } as React.CSSProperties}
              aria-hidden="true"
            />
          ))}
        </div>
      </div>

      <div className="border-t border-mist px-4 py-4 sm:px-5">
        <div className="flex items-center justify-between">
          <p className="label-caps text-slate-deep">Evaluator comparison</p>
          <p className="font-mono text-[0.6875rem] text-slate-deep">v11 → v12</p>
        </div>
        <div className="mt-2 divide-y divide-mist">
          {evaluatorRows.map((row) => (
            <div
              key={row.name}
              className="grid grid-cols-[1fr_auto] items-center gap-3 py-2.5 text-xs sm:grid-cols-[1fr_3rem_3rem_4rem]"
            >
              <span className="truncate text-navy">{row.name}</span>
              <span className="hidden font-mono text-[0.6875rem] text-slate-deep tabular-nums sm:block">
                {row.baseline}
              </span>
              <span className="hidden font-mono text-[0.6875rem] text-navy tabular-nums sm:block">
                {row.candidate}
              </span>
              <span
                className={`inline-flex items-center justify-end gap-1 font-mono text-[0.6875rem] tabular-nums ${row.up === true ? "text-[#0e7c4f]" : row.up === false ? "text-[#c4213f]" : "text-slate-deep"}`}
              >
                <DeltaIcon up={row.up} />
                {row.delta}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="border-t border-mist bg-cloud px-4 py-3 sm:px-5">
        <div className="grid gap-1.5 sm:grid-cols-3 sm:gap-3">
          {tasks.map((task) => (
            <div
              key={task.id}
              className="flex items-center justify-between gap-2 rounded-md border border-mist bg-white px-2.5 py-2 sm:block"
            >
              <div className="flex items-center gap-2 sm:block">
                <Check className="size-3 text-slate sm:hidden" aria-hidden="true" />
                <p className="font-mono text-[0.6875rem] text-slate-deep">{task.id}</p>
                <p className="hidden truncate text-[0.6875rem] text-navy sm:mt-1 sm:block">
                  {task.label}
                </p>
              </div>
              <span
                className={`mt-0 inline-flex items-center gap-1 font-mono text-[0.6875rem] sm:mt-2 ${task.up === true ? "text-[#0e7c4f]" : task.up === false ? "text-[#c4213f]" : "text-slate-deep"}`}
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
