"use client";

import { Button } from "@hornet/ui/components/button";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronUp, Minus, X } from "lucide-react";
import { useState } from "react";

import { StatusBadge } from "@/components/status-badge";
import { QueryError } from "@/components/ui-states";
import { describeError, diffExpected, inline, taskOutcome, usageStats } from "@/lib/task-display";
import { useTRPC } from "@/utils/trpc";

const PAGE_SIZE = 20;

const FILTERS = [
  { id: "all", label: "All" },
  { id: "failed-tasks", label: "Agent errors" },
  { id: "failed-checks", label: "Failed checks" },
] as const;

type FilterId = (typeof FILTERS)[number]["id"];

function filterInput(filter: FilterId) {
  if (filter === "failed-tasks") return { status: "failed" as const };
  if (filter === "failed-checks") return { failedOnly: true };
  return {};
}

const EMPTY_COPY: Record<FilterId, string> = {
  all: "No results yet. Start the experiment to run and score every case.",
  "failed-tasks": "No agent errors. Every call returned a usable response.",
  "failed-checks": "No failed checks. Every scored case passed.",
};

export type ExperimentEvaluator = {
  evaluatorVersionId: string;
  evaluatorName: string;
  evaluatorVersion: number;
  threshold: number;
};

function taskDuration(startedAt: string | null, finishedAt: string | null) {
  if (!startedAt || !finishedAt) return null;
  const ms = new Date(finishedAt).getTime() - new Date(startedAt).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`;
}

function Block({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="min-w-0">
      <p className="label-caps">{label}</p>
      <pre className="mt-1.5 max-h-64 overflow-auto rounded-md border border-border bg-background p-2.5 font-mono text-xs leading-5 break-all whitespace-pre-wrap">
        {value === null || value === undefined
          ? "—"
          : typeof value === "string"
            ? value
            : JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

function ExpectedVsOutput({ expected, output }: { expected: unknown; output: unknown }) {
  const diff = diffExpected(expected, output);
  if (!diff) return <Block label="Agent output" value={output} />;
  if (diff.kind === "whole") {
    return (
      <div className="min-w-0 space-y-3">
        <p className={`text-xs ${diff.match ? "text-emerald-400" : "text-red-400"}`}>
          {diff.match ? "Output matches expected exactly." : "Output differs from expected."}
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <Block label="Expected" value={expected} />
          <Block label="Agent output" value={output} />
        </div>
      </div>
    );
  }
  const mismatches = diff.fields.filter((field) => !field.match).length;
  return (
    <div className="min-w-0">
      <p className="label-caps">
        Expected vs output{" "}
        <span className="ml-1 tracking-normal normal-case">
          ·{" "}
          {mismatches === 0 ? "all fields match" : `${mismatches} of ${diff.fields.length} differ`}
        </span>
      </p>
      <div className="mt-1.5 overflow-x-auto rounded-md border border-border">
        <table className="w-full text-left font-mono text-xs">
          <thead className="bg-muted/50 font-sans text-muted-foreground">
            <tr>
              <th scope="col" className="w-8 px-2 py-1.5">
                <span className="sr-only">Match</span>
              </th>
              <th scope="col" className="px-2 py-1.5 font-medium">
                Field
              </th>
              <th scope="col" className="px-2 py-1.5 font-medium">
                Expected
              </th>
              <th scope="col" className="px-2 py-1.5 font-medium">
                Got
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {diff.fields.map((field) => (
              <tr key={field.key} className={field.match ? undefined : "bg-red-500/[0.06]"}>
                <td className="px-2 py-1.5">
                  {field.match ? (
                    <Check className="size-3.5 text-emerald-400" aria-label="matches" />
                  ) : (
                    <X className="size-3.5 text-red-400" aria-label="differs" />
                  )}
                </td>
                <td className="px-2 py-1.5 text-muted-foreground">{field.key}</td>
                <td className="px-2 py-1.5 break-all">{inline(field.expected)}</td>
                <td
                  className={`px-2 py-1.5 break-all ${field.match ? "" : "text-red-300"} ${field.missing ? "italic" : ""}`}
                >
                  {inline(field.actual)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {diff.extra.length > 0 ? (
        <p className="mt-1.5 text-xs text-muted-foreground">
          Output also has {diff.extra.join(", ")} (not compared).
        </p>
      ) : null}
    </div>
  );
}

function TaskDetail({ taskId }: { taskId: string }) {
  const trpc = useTRPC();
  const detail = useQuery(trpc.experiments.task.queryOptions({ id: taskId }));

  if (detail.isLoading) {
    return (
      <div
        className="h-24 animate-pulse rounded-md bg-muted"
        aria-busy="true"
        aria-label="Loading case details"
      />
    );
  }

  if (detail.isError || !detail.data) {
    return (
      <QueryError
        title="We couldn’t load this case"
        error={detail.error ?? { message: "Case not found" }}
        onRetry={() => void detail.refetch()}
        pending={detail.isRefetching}
      />
    );
  }

  const data = detail.data;
  const usage = usageStats(data.usage);
  const hasOutput = data.output !== null && data.output !== undefined;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Block label="Input" value={data.input} />
        {hasOutput ? (
          <ExpectedVsOutput expected={data.expected} output={data.output} />
        ) : (
          <Block label="Expected" value={data.expected} />
        )}
      </div>
      {hasOutput && data.expected !== null && data.expected !== undefined ? (
        <details className="group">
          <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
            Full agent output
          </summary>
          <div className="mt-2">
            <Block label="Agent output" value={data.output} />
          </div>
        </details>
      ) : null}
      {usage ? (
        <div>
          <p className="label-caps">Usage</p>
          <dl className="mt-1.5 flex flex-wrap gap-x-6 gap-y-2">
            {usage.map((stat) => (
              <div key={stat.label}>
                <dt className="text-xs text-muted-foreground">{stat.label}</dt>
                <dd className="font-mono text-sm tabular-nums">{stat.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
      {data.error ? <Block label="Raw error" value={data.error} /> : null}
    </div>
  );
}

export function TaskResults({
  experimentId,
  live,
  evaluators = [],
}: {
  experimentId: string;
  live: boolean;
  evaluators?: ExperimentEvaluator[];
}) {
  const trpc = useTRPC();
  const [filter, setFilter] = useState<FilterId>("all");
  const [openTask, setOpenTask] = useState<string | null>(null);
  const byVersion = new Map(evaluators.map((e) => [e.evaluatorVersionId, e]));

  const results = useInfiniteQuery(
    trpc.experiments.results.infiniteQueryOptions(
      { experimentId, limit: PAGE_SIZE, ...filterInput(filter) },
      {
        getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
        refetchInterval: live ? 5000 : false,
      },
    ),
  );

  const rows = results.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-display text-xl tracking-tight">Results</h3>
        <div className="flex items-center gap-3">
          <div
            role="group"
            aria-label="Filter results"
            className="inline-flex rounded-md bg-foreground/[0.05] p-1 dark:bg-white/[0.06]"
          >
            {FILTERS.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={filter === option.id}
                onClick={() => {
                  setFilter(option.id);
                  setOpenTask(null);
                }}
                className={`min-h-9 rounded-sm px-3.5 text-xs font-medium transition-[background-color,color,box-shadow] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                  filter === option.id
                    ? "bg-background text-foreground ring-1 ring-foreground/10 dark:bg-white/[0.12]"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <p className="label-caps hidden sm:block">{rows.length} loaded</p>
        </div>
      </div>

      {results.isLoading ? (
        <div
          className="mt-4 h-24 animate-pulse bg-muted"
          aria-busy="true"
          aria-label="Loading results"
        />
      ) : results.isError ? (
        <QueryError
          title="We couldn’t load the results"
          error={results.error}
          onRetry={() => void results.refetch()}
          pending={results.isRefetching}
        />
      ) : rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{EMPTY_COPY[filter]}</p>
      ) : (
        <ul
          aria-label="Case results"
          className="mt-4 divide-y divide-border border-y border-border"
        >
          {rows.map((task) => {
            const open = openTask === task.id;
            const outcome = taskOutcome(task);
            const error = task.status === "failed" ? describeError(task.error) : null;
            const duration = taskDuration(task.startedAt, task.finishedAt);
            return (
              <li key={task.id} className="px-2 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-3">
                    <span className="font-mono text-sm break-all">{task.externalId}</span>
                    <StatusBadge status={outcome.tone} label={outcome.label} />
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {duration ?? ""}
                      {task.attemptCount > 1 ? ` · ${task.attemptCount} attempts` : ""}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-expanded={open}
                      aria-controls={`task-detail-${task.id}`}
                      onClick={() => setOpenTask(open ? null : task.id)}
                    >
                      {open ? (
                        <ChevronUp data-icon="inline-start" />
                      ) : (
                        <ChevronDown data-icon="inline-start" />
                      )}
                      {open ? "Hide" : "Details"}
                    </Button>
                  </div>
                </div>

                {error ? (
                  <div className="mt-2 rounded-md border border-red-500/20 bg-red-500/[0.06] px-3 py-2 text-sm">
                    <p className="text-red-300">{error.title}</p>
                    {error.detail ? (
                      <p className="mt-0.5 font-mono text-xs break-words text-muted-foreground">
                        {error.detail}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {task.results.length > 0 ? (
                  <ul className="mt-2.5 space-y-1.5">
                    {task.results.map((result) => {
                      const evaluator = byVersion.get(result.evaluatorVersionId);
                      const name = evaluator
                        ? `${evaluator.evaluatorName} v${evaluator.evaluatorVersion}`
                        : result.kind.replaceAll("_", " ");
                      const failed = result.passed === false || result.status === "failed";
                      return (
                        <li
                          key={result.evaluatorVersionId}
                          className="flex items-start gap-2 text-sm"
                        >
                          {result.status !== "succeeded" ? (
                            <Minus
                              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                              aria-label={result.status}
                            />
                          ) : result.passed ? (
                            <Check
                              className="mt-0.5 size-4 shrink-0 text-emerald-400"
                              aria-label="passed"
                            />
                          ) : (
                            <X
                              className="mt-0.5 size-4 shrink-0 text-red-400"
                              aria-label="failed"
                            />
                          )}
                          <div className="min-w-0">
                            <span className="font-medium">{name}</span>
                            <span className="ml-2 font-mono text-xs text-muted-foreground tabular-nums">
                              {result.score === null ? "no score" : result.score.toFixed(2)}
                              {evaluator ? ` / pass ≥ ${evaluator.threshold}` : ""}
                              {result.status !== "succeeded" ? ` · check ${result.status}` : ""}
                            </span>
                            {result.reason && (failed || open) ? (
                              <p
                                className={`mt-0.5 text-xs leading-5 break-words ${failed ? "text-foreground/80" : "text-muted-foreground"}`}
                              >
                                {result.reason}
                              </p>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}

                {open ? (
                  <div id={`task-detail-${task.id}`} className="mt-4">
                    <TaskDetail taskId={task.id} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {results.hasNextPage ? (
        <div className="mt-4 flex justify-center">
          <Button
            variant="outline"
            onClick={() => results.fetchNextPage()}
            disabled={results.isFetchingNextPage}
          >
            {results.isFetchingNextPage ? "Loading…" : "Load more"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
