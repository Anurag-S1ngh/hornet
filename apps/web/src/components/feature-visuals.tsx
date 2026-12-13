import { Check, FileJson, Lock } from "lucide-react";

/**
 * Small illustrative product interfaces for the marketing bento grid. Decorative: the card copy
 * carries the meaning, so these are hidden from assistive tech. Their pieces animate in via the
 * .reveal-* classes once the surrounding <InView> scrolls into view.
 */

const versions = [
  { tag: "v3", cases: 128, note: "Frozen · current", current: true },
  { tag: "v2", cases: 120, note: "Frozen", current: false },
  { tag: "v1", cases: 96, note: "Frozen", current: false },
] as const;

export function DatasetVersionsVisual() {
  return (
    <div aria-hidden="true" className="relative mx-auto w-full max-w-[22rem]">
      <div className="overflow-hidden rounded-lg border border-mist bg-white">
        <div className="flex items-center justify-between border-b border-mist px-3.5 py-2.5">
          <span className="flex items-center gap-2 font-mono text-[0.6875rem] text-slate-deep">
            <FileJson className="size-3.5 text-violet" />
            support-tickets.json
          </span>
          <span className="rounded-sm bg-violet/[0.08] px-2 py-0.5 text-[0.625rem] font-medium text-violet">
            3 versions
          </span>
        </div>
        <ul className="divide-y divide-mist">
          {versions.map((version, index) => (
            <li
              key={version.tag}
              className="reveal-rise flex items-center gap-3 px-3.5 py-2.5"
              style={{ "--i": index } as React.CSSProperties}
            >
              <span
                className={`grid size-7 place-items-center rounded-md font-mono text-[0.6875rem] ${
                  version.current ? "bg-violet text-white" : "bg-cloud text-slate-deep"
                }`}
              >
                {version.tag}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[0.75rem] font-medium text-navy">
                  {version.cases} cases
                </span>
                <span className="block text-[0.6875rem] text-slate-deep">{version.note}</span>
              </span>
              <Lock className="size-3.5 text-slate" />
            </li>
          ))}
        </ul>
      </div>
      <div
        className="reveal-rise absolute -right-3 -bottom-8 hidden rounded-md border border-mist bg-white px-3 py-2 font-mono text-[0.625rem] leading-4 text-slate-deep sm:block"
        style={{ "--i": 4 } as React.CSSProperties}
      >
        <span className="text-violet">"expected"</span>: {"{ "}
        <span className="text-navy">"intent"</span>: "billing" {"}"}
      </div>
    </div>
  );
}

const evaluators = [
  { name: "Exact match", score: 100, threshold: 100 },
  { name: "Keywords", score: 88, threshold: 80 },
  { name: "JSON schema", score: 100, threshold: 100 },
  { name: "Custom HTTP", score: 74, threshold: 70 },
  { name: "LLM judge", score: 91, threshold: 85 },
] as const;

export function EvaluatorStackVisual() {
  return (
    <div
      aria-hidden="true"
      className="mx-auto w-full max-w-[26rem] overflow-hidden rounded-lg border border-mist bg-white"
    >
      <div className="flex items-center justify-between border-b border-mist px-3.5 py-2.5">
        <span className="text-[0.75rem] font-medium text-navy">Evaluators on this run</span>
        <span className="font-mono text-[0.625rem] text-slate-deep">score / threshold</span>
      </div>
      <ul className="space-y-2.5 px-3.5 py-3">
        {evaluators.map((evaluator, index) => (
          <li key={evaluator.name} className="grid grid-cols-[6.5rem_1fr_auto] items-center gap-3">
            <span className="truncate text-[0.75rem] text-navy">{evaluator.name}</span>
            <span className="relative h-1.5 rounded-full bg-cloud">
              <span
                className="reveal-fill absolute inset-y-0 left-0 rounded-full bg-violet"
                style={{ width: `${evaluator.score}%`, "--i": index } as React.CSSProperties}
              />
              <span
                className="absolute -top-1 h-3.5 w-px bg-navy/50"
                style={{ left: `${evaluator.threshold}%` }}
              />
            </span>
            <span className="flex items-center gap-1 font-mono text-[0.625rem] text-slate-deep tabular-nums">
              {(evaluator.score / 100).toFixed(2)}
              <Check className="size-3 text-success" />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
