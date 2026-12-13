"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { useQuery } from "@tanstack/react-query";
import { GitCompareArrows } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useProject } from "@/components/project-context";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState, QueryError, SectionHeading } from "@/components/ui-states";
import { useTRPC } from "@/utils/trpc";

type Mode = "experiments" | "versions";

type Run =
  | {
      mode: "experiments";
      baselineExperimentId: string;
      candidateExperimentIds: string[];
      minScoreDelta: number;
      minSampleSize: number;
    }
  | {
      mode: "versions";
      agentId: string;
      baselineVersionId?: string;
      candidateVersionIds?: string[];
      minScoreDelta: number;
      minSampleSize: number;
    };

function formatDelta(value: number | null, digits = 3) {
  if (value === null) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}`;
}

function percent(value: number) {
  return `${Math.round(value * 100)}%`;
}

function formatCostDelta(value: number | null) {
  if (value === null) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}$${Math.abs(value).toFixed(4)}`;
}

function formatDurationDelta(value: number | null) {
  if (value === null) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  const ms = Math.abs(value);
  return `${sign}${ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`}`;
}

/** Warning codes from the comparison API, as sentences. */
function describeWarning(warning: string) {
  const [code, detail] = warning.split(":");
  switch (code) {
    case "dataset_version_differs":
      return "These runs used different dataset versions, so some cases may not line up.";
    case "sample_below_minimum":
      return "Fewer shared cases than the minimum sample size, so the verdict is inconclusive.";
    case "tasks_missing":
      return "Some cases are missing from one of the runs and weren’t compared.";
    case "evaluator_missing_in_candidate":
      return `The candidate wasn’t scored by “${detail}”.`;
    case "evaluator_missing_in_baseline":
      return `The baseline wasn’t scored by “${detail}”.`;
    default:
      return warning.replaceAll("_", " ");
  }
}

export default function ComparePage() {
  const { project } = useProject();
  const trpc = useTRPC();

  const [mode, setMode] = useState<Mode>("experiments");
  const [baselineExperimentId, setBaselineExperimentId] = useState("");
  const [candidateExperiments, setCandidateExperiments] = useState<string[]>([]);
  const [agentId, setAgentId] = useState("");
  const [baselineVersionId, setBaselineVersionId] = useState("");
  const [candidateVersions, setCandidateVersions] = useState<string[]>([]);
  const [minScoreDelta, setMinScoreDelta] = useState("0.05");
  const [minSampleSize, setMinSampleSize] = useState("20");
  const [run, setRun] = useState<Run | null>(null);
  const [activeCandidate, setActiveCandidate] = useState(0);
  const [cursor, setCursor] = useState(0);

  const comparable = useQuery(trpc.experiments.comparable.queryOptions({ projectId: project.id }));
  const agents = useQuery(trpc.agents.list.queryOptions({ projectId: project.id }));
  const versionRuns = useQuery(
    trpc.agents.versionRuns.queryOptions({ id: agentId }, { enabled: Boolean(agentId) }),
  );

  const experienceInput =
    run?.mode === "experiments"
      ? {
          baselineExperimentId: run.baselineExperimentId,
          candidateExperimentIds: run.candidateExperimentIds,
          minScoreDelta: run.minScoreDelta,
          minSampleSize: run.minSampleSize,
          cursor,
          limit: 50,
        }
      : {
          baselineExperimentId: "00000000-0000-0000-0000-000000000000",
          candidateExperimentIds: ["00000000-0000-0000-0000-000000000001"],
          minScoreDelta: 0.05,
          minSampleSize: 20,
          cursor: 0,
          limit: 50,
        };

  const versionInput =
    run?.mode === "versions"
      ? {
          agentId: run.agentId,
          baselineVersionId: run.baselineVersionId,
          candidateVersionIds: run.candidateVersionIds,
          minScoreDelta: run.minScoreDelta,
          minSampleSize: run.minSampleSize,
          cursor,
          limit: 50,
        }
      : {
          agentId: "00000000-0000-0000-0000-000000000000",
          minScoreDelta: 0.05,
          minSampleSize: 20,
          cursor: 0,
          limit: 50,
        };

  const experimentComparison = useQuery(
    trpc.experiments.compare.queryOptions(experienceInput, {
      enabled: run?.mode === "experiments",
    }),
  );
  const versionComparison = useQuery(
    trpc.experiments.compareVersions.queryOptions(versionInput, {
      enabled: run?.mode === "versions",
    }),
  );

  const result = run?.mode === "versions" ? versionComparison.data : experimentComparison.data;
  const loading =
    run?.mode === "versions" ? versionComparison.isLoading : experimentComparison.isLoading;
  const comparisonError =
    run?.mode === "versions" ? versionComparison.error : experimentComparison.error;
  const comparisonFailed =
    run?.mode === "versions" ? versionComparison.isError : experimentComparison.isError;

  function retryComparison() {
    if (run?.mode === "versions") {
      void versionComparison.refetch();
    } else {
      void experimentComparison.refetch();
    }
  }

  const activeIndex = result
    ? Math.min(activeCandidate, Math.max(result.candidates.length - 1, 0))
    : 0;
  const candidate = result?.candidates[activeIndex];
  const availableExperiments = (comparable.data ?? []).filter(
    (experiment) => experiment.id !== baselineExperimentId,
  );
  const runsWithExperiments = (versionRuns.data ?? []).filter((entry) => entry.latestExperiment);
  const baselineRun = comparable.data?.find((experiment) => experiment.id === baselineExperimentId);
  // same dataset version first: those compare like for like
  const sortedCandidates = [...availableExperiments].sort(
    (a, b) =>
      Number(b.datasetVersionId === baselineRun?.datasetVersionId) -
      Number(a.datasetVersionId === baselineRun?.datasetVersionId),
  );

  // start with the newest run as the candidate and the run before it (same cases) as the baseline
  const preselected = useRef(false);
  useEffect(() => {
    const runs = [...(comparable.data ?? [])].sort((a, b) =>
      (b.completedAt ?? "").localeCompare(a.completedAt ?? ""),
    );
    if (preselected.current || runs.length < 2) return;
    preselected.current = true;
    const newest = runs[0]!;
    const previous =
      runs.slice(1).find((run) => run.datasetVersionId === newest.datasetVersionId) ?? runs[1]!;
    setBaselineExperimentId(previous.id);
    setCandidateExperiments([newest.id]);
  }, [comparable.data]);

  function startComparison() {
    const parsedDelta = Number(minScoreDelta);
    const parsedSample = Number(minSampleSize);
    const delta = Number.isFinite(parsedDelta) ? Math.min(1, Math.max(0, parsedDelta)) : 0.05;
    const sample = Number.isFinite(parsedSample) ? Math.max(1, Math.trunc(parsedSample)) : 20;

    if (mode === "experiments") {
      if (!baselineExperimentId || candidateExperiments.length === 0) return;
      setRun({
        mode: "experiments",
        baselineExperimentId,
        candidateExperimentIds: candidateExperiments,
        minScoreDelta: delta,
        minSampleSize: sample,
      });
    } else {
      if (!agentId) return;
      setRun({
        mode: "versions",
        agentId,
        baselineVersionId: baselineVersionId || undefined,
        candidateVersionIds: candidateVersions.length > 0 ? candidateVersions : undefined,
        minScoreDelta: delta,
        minSampleSize: sample,
      });
    }

    setActiveCandidate(0);
    setCursor(0);
  }

  function toggle(list: string[], value: string, setList: (next: string[]) => void) {
    setList(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  }

  return (
    <section className="space-y-8" aria-labelledby="compare-title">
      <SectionHeading
        id="compare-title"
        title="Compare"
        description="Measure whether a new experiment or agent version improved, regressed, or stayed consistent against a baseline."
      />

      <div className="flex gap-2">
        <Button
          size="sm"
          variant={mode === "experiments" ? "default" : "outline"}
          aria-pressed={mode === "experiments"}
          onClick={() => {
            setMode("experiments");
            setRun(null);
            setCursor(0);
          }}
        >
          Experiments
        </Button>
        <Button
          size="sm"
          variant={mode === "versions" ? "default" : "outline"}
          aria-pressed={mode === "versions"}
          onClick={() => {
            setMode("versions");
            setRun(null);
            setCursor(0);
          }}
        >
          Agent versions
        </Button>
      </div>

      <div className="form-panel space-y-5 p-5 sm:p-6">
        {mode === "experiments" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="compare-baseline">Baseline experiment</Label>
              <select
                id="compare-baseline"
                value={baselineExperimentId}
                onChange={(event) => {
                  setBaselineExperimentId(event.target.value);
                  setCandidateExperiments([]);
                }}
                className="field-select"
              >
                <option value="">Select a baseline</option>
                {(comparable.data ?? []).map((experiment) => (
                  <option key={experiment.id} value={experiment.id}>
                    {experiment.name} · agent v{experiment.agentVersion.version} · dataset v
                    {experiment.datasetVersion.version}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2" role="group" aria-labelledby="experiment-candidates-label">
              <p id="experiment-candidates-label" className="text-sm font-medium">
                Candidates (max 5)
              </p>
              <div className="max-h-48 space-y-2 overflow-auto rounded-md border border-foreground/10 bg-background p-3">
                {availableExperiments.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Select a baseline first.</p>
                ) : (
                  sortedCandidates.map((experiment) => (
                    <label key={experiment.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={candidateExperiments.includes(experiment.id)}
                        disabled={
                          !candidateExperiments.includes(experiment.id) &&
                          candidateExperiments.length >= 5
                        }
                        onChange={() =>
                          toggle(candidateExperiments, experiment.id, setCandidateExperiments)
                        }
                        className="size-4 accent-foreground"
                      />
                      <span className="min-w-0">
                        {experiment.name}{" "}
                        <span className="text-muted-foreground">
                          · agent v{experiment.agentVersion.version}
                        </span>
                        {baselineRun &&
                        experiment.datasetVersionId !== baselineRun.datasetVersionId ? (
                          <span className="ml-1.5 text-xs text-amber-400">
                            dataset v{experiment.datasetVersion.version}: different cases
                          </span>
                        ) : null}
                      </span>
                    </label>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="compare-agent">Agent</Label>
              <select
                id="compare-agent"
                value={agentId}
                onChange={(event) => {
                  setAgentId(event.target.value);
                  setBaselineVersionId("");
                  setCandidateVersions([]);
                }}
                className="field-select"
              >
                <option value="">Select an agent</option>
                {(agents.data ?? []).map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="compare-baseline-version">Baseline version</Label>
              <select
                id="compare-baseline-version"
                value={baselineVersionId}
                onChange={(event) => {
                  setBaselineVersionId(event.target.value);
                  setCandidateVersions((current) =>
                    current.filter((id) => id !== event.target.value),
                  );
                }}
                className="field-select"
                disabled={!agentId}
              >
                <option value="">Automatic (previous version)</option>
                {runsWithExperiments.map((entry) => (
                  <option key={entry.agentVersion.id} value={entry.agentVersion.id}>
                    v{entry.agentVersion.version} · {entry.latestExperiment?.name}
                  </option>
                ))}
              </select>
            </div>
            <div
              className="space-y-2 sm:col-span-2"
              role="group"
              aria-labelledby="version-candidates-label"
            >
              <p id="version-candidates-label" className="text-sm font-medium">
                Candidates (up to 5; blank = automatic)
              </p>
              <div className="max-h-48 space-y-2 overflow-auto rounded-md border border-foreground/10 bg-background p-3">
                {runsWithExperiments.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Select an agent first.</p>
                ) : (
                  runsWithExperiments
                    .filter((entry) => entry.agentVersion.id !== baselineVersionId)
                    .map((entry) => (
                      <label
                        key={entry.agentVersion.id}
                        className="flex items-center gap-2 text-sm"
                      >
                        <input
                          type="checkbox"
                          checked={candidateVersions.includes(entry.agentVersion.id)}
                          disabled={
                            !candidateVersions.includes(entry.agentVersion.id) &&
                            candidateVersions.length >= 5
                          }
                          onChange={() =>
                            toggle(candidateVersions, entry.agentVersion.id, setCandidateVersions)
                          }
                          className="size-4 accent-foreground"
                        />
                        <span>
                          v{entry.agentVersion.version} · {entry.latestExperiment?.name}
                        </span>
                      </label>
                    ))
                )}
              </div>
            </div>
          </div>
        )}

        <details className="group rounded-md border border-border">
          <summary className="cursor-pointer px-3 py-2 text-sm text-muted-foreground hover:text-foreground">
            Advanced: what counts as a change
          </summary>
          <div className="grid gap-4 border-t border-border p-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="compare-delta">Min score change</Label>
              <Input
                id="compare-delta"
                type="number"
                min={0}
                max={1}
                step={0.01}
                value={minScoreDelta}
                onChange={(event) => setMinScoreDelta(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                A case counts as improved or regressed only if its score moves by at least this much
                (0.05 = 5 points on a 0–1 scale).
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="compare-sample">Min shared cases</Label>
              <Input
                id="compare-sample"
                type="number"
                min={1}
                step={1}
                value={minSampleSize}
                onChange={(event) => setMinSampleSize(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                With fewer cases in common than this, the verdict is “inconclusive” rather than a
                guess.
              </p>
            </div>
          </div>
        </details>

        <div className="flex justify-end">
          <Button
            onClick={startComparison}
            disabled={
              mode === "experiments"
                ? !baselineExperimentId || candidateExperiments.length === 0
                : !agentId
            }
          >
            Compare
          </Button>
        </div>
      </div>

      {loading ? (
        <div
          className="h-32 animate-pulse rounded-lg bg-muted"
          aria-busy="true"
          aria-label="Comparing"
        />
      ) : comparisonFailed ? (
        <QueryError
          title="We couldn’t complete this comparison"
          error={comparisonError}
          onRetry={retryComparison}
        />
      ) : result && candidate ? (
        <div className="space-y-8">
          {run?.mode === "versions" &&
          versionComparison.data &&
          versionComparison.data.selection.warnings.length > 0 ? (
            <ul className="space-y-1 text-xs text-amber-600 dark:text-amber-400">
              {versionComparison.data.selection.warnings.map((warning) => (
                <li key={warning}>{describeWarning(warning)}</li>
              ))}
            </ul>
          ) : null}

          <div>
            <p className="label-caps">Comparison</p>
            <h3 className="mt-2 font-display text-2xl tracking-tight">
              agent v{result.baseline.agentVersion.version} → v
              {candidate.experiment.agentVersion.version}
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {result.baseline.name} → {candidate.experiment.name}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {result.candidates.map((entry, index) => (
              <Button
                key={entry.experiment.id}
                size="sm"
                variant={index === activeIndex ? "default" : "outline"}
                aria-pressed={index === activeIndex}
                onClick={() => {
                  setActiveCandidate(index);
                  setCursor(0);
                }}
              >
                {entry.experiment.name}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <StatusBadge status={candidate.verdict} />
            <p className="text-sm text-muted-foreground">
              {candidate.summary.tasks.compared} compared ·{" "}
              <span className="text-emerald-600 dark:text-emerald-400">
                {candidate.summary.tasks.improved} improved
              </span>{" "}
              ·{" "}
              <span className="text-red-600 dark:text-red-400">
                {candidate.summary.tasks.regressed} regressed
              </span>{" "}
              · {candidate.summary.tasks.unchanged} unchanged · {candidate.summary.tasks.missing}{" "}
              missing
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div className="bg-muted/40 px-3 py-4">
              <p className="label-caps">Pass rate</p>
              <p className="mt-2 text-2xl font-medium tabular-nums">
                {formatDelta(candidate.deltas.passRate * 100, 1)} pp
              </p>
            </div>
            <div className="bg-muted/40 px-3 py-4">
              <p className="label-caps">Mean score</p>
              <p className="mt-2 text-2xl font-medium tabular-nums">
                {formatDelta(candidate.deltas.meanScore)}
              </p>
            </div>
            <div className="bg-muted/40 px-3 py-4">
              <p className="label-caps">Duration</p>
              <p className="mt-2 text-2xl font-medium tabular-nums">
                {formatDurationDelta(candidate.deltas.durationMs)}
              </p>
            </div>
            <div className="bg-muted/40 px-3 py-4">
              <p className="label-caps">Cost</p>
              <p className="mt-2 text-2xl font-medium tabular-nums">
                {formatCostDelta(candidate.deltas.costUsd)}
              </p>
            </div>
          </div>

          {candidate.warnings.length > 0 ? (
            <ul className="space-y-1 text-xs text-amber-600 dark:text-amber-400">
              {candidate.warnings.map((warning) => (
                <li key={warning}>{describeWarning(warning)}</li>
              ))}
            </ul>
          ) : null}

          <div>
            <h4 className="font-display text-xl tracking-tight">Per evaluator</h4>
            <div className="mt-3 overflow-x-auto border-y border-foreground/10">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-foreground/10">
                    <th scope="col" className="label-caps py-2 pr-4 font-normal">
                      Evaluator
                    </th>
                    <th scope="col" className="label-caps py-2 pr-4 font-normal">
                      Baseline pass
                    </th>
                    <th scope="col" className="label-caps py-2 pr-4 font-normal">
                      Candidate pass
                    </th>
                    <th scope="col" className="label-caps py-2 pr-4 font-normal">
                      Δ mean
                    </th>
                    <th scope="col" className="label-caps py-2 font-normal">
                      Improved / Regressed / Unchanged
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {candidate.evaluators.map((evaluator) => (
                    <tr key={evaluator.evaluatorId} className="border-b border-foreground/5">
                      <td className="py-2 pr-4">
                        {evaluator.name}
                        <span className="ml-2 font-mono text-xs text-muted-foreground">
                          {evaluator.kind}
                        </span>
                        {evaluator.warning ? (
                          <span className="ml-2 text-xs text-amber-600 dark:text-amber-400">
                            {describeWarning(evaluator.warning)}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2 pr-4 tabular-nums">
                        {evaluator.baseline.passRate === null
                          ? "—"
                          : percent(evaluator.baseline.passRate)}
                      </td>
                      <td className="py-2 pr-4 tabular-nums">
                        {evaluator.candidate.passRate === null
                          ? "—"
                          : percent(evaluator.candidate.passRate)}
                      </td>
                      <td className="py-2 pr-4 tabular-nums">
                        {formatDelta(evaluator.delta.meanScore)}
                      </td>
                      <td className="py-2 tabular-nums">
                        {evaluator.improved} / {evaluator.regressed} / {evaluator.unchanged}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between">
              <h4 className="font-display text-xl tracking-tight">Test cases</h4>
              <p className="label-caps">{candidate.tasks.items.length} shown</p>
            </div>
            <ul className="mt-3 divide-y divide-foreground/10 border-y border-foreground/10">
              {candidate.tasks.items.map((task) => (
                <li key={task.externalId} className="flex flex-wrap items-center gap-4 px-2 py-3">
                  <span className="font-mono text-xs">{task.externalId}</span>
                  <StatusBadge status={task.verdict} />
                  <span className="font-mono text-xs text-muted-foreground">
                    base{" "}
                    {task.baseline.passed === null ? "—" : task.baseline.passed ? "pass" : "fail"}
                    {task.baseline.score === null ? "" : ` (${task.baseline.score.toFixed(2)})`}
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">
                    cand{" "}
                    {task.candidate.passed === null ? "—" : task.candidate.passed ? "pass" : "fail"}
                    {task.candidate.score === null ? "" : ` (${task.candidate.score.toFixed(2)})`}
                  </span>
                </li>
              ))}
            </ul>
            {candidate.tasks.nextCursor !== null || cursor > 0 ? (
              <div className="mt-4 flex justify-center gap-2">
                <Button
                  variant="outline"
                  disabled={cursor === 0}
                  onClick={() => setCursor(Math.max(0, cursor - 50))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  disabled={candidate.tasks.nextCursor === null}
                  onClick={() => setCursor(candidate.tasks.nextCursor ?? cursor)}
                >
                  Next
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      ) : run ? (
        <EmptyState
          icon={GitCompareArrows}
          title="No comparison data"
          description="These selections don’t have enough comparable results yet. Try another baseline or run more experiments."
        />
      ) : (
        <EmptyState
          icon={GitCompareArrows}
          title="Find the signal in the change"
          description="Choose a baseline and one or more candidates above. Hornet will pair test cases and surface improvements, regressions, and evaluator deltas."
        />
      )}
    </section>
  );
}
