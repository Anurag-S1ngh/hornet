"use client";

import { Button } from "@hornet/ui/components/button";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";

import { StatusBadge } from "@/components/status-badge";
import { QueryError } from "@/components/ui-states";
import { useTRPC } from "@/utils/trpc";

const PAGE_SIZE = 20;

const FILTERS = [
  { id: "all", label: "All" },
  { id: "failed-tasks", label: "Failed tasks" },
  { id: "failed-checks", label: "Failed checks" },
] as const;

type FilterId = (typeof FILTERS)[number]["id"];

function filterInput(filter: FilterId) {
  if (filter === "failed-tasks") return { status: "failed" as const };
  if (filter === "failed-checks") return { failedOnly: true };
  return {};
}

const EMPTY_COPY: Record<FilterId, string> = {
  all: "No task results yet. Start the experiment to generate scored cases.",
  "failed-tasks": "No failed tasks. Every agent call returned a usable response.",
  "failed-checks": "No failed checks. Every scored task passed its evaluators.",
};

/** Errors are stored as JSON. Pull out a readable line, falling back to the raw value. */
export function errorSummary(error: unknown): string | null {
  if (error === null || error === undefined) return null;
  if (typeof error === "string") return error;
  if (typeof error === "object") {
    const { kind, message, status } = error as {
      kind?: unknown;
      message?: unknown;
      status?: unknown;
    };
    const parts = [
      typeof kind === "string" ? kind.replaceAll("_", " ") : null,
      typeof status === "number" ? `HTTP ${status}` : null,
    ].filter(Boolean);
    const text = typeof message === "string" && message ? message : JSON.stringify(error);
    return parts.length ? `${parts.join(" · ")}: ${text}` : text;
  }
  return String(error);
}

export function formatDuration(startedAt: string | null, finishedAt: string | null) {
  if (!startedAt || !finishedAt) return null;
  const ms = new Date(finishedAt).getTime() - new Date(startedAt).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`;
}

function JsonBlock({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="min-w-0">
      <p className="label-caps">{label}</p>
      <pre className="mt-1.5 max-h-64 overflow-auto rounded-md border border-foreground/10 bg-background p-2.5 font-mono text-xs leading-5 whitespace-pre-wrap break-all">
        {value === null || value === undefined
          ? "—"
          : typeof value === "string"
            ? value
            : JSON.stringify(value, null, 2)}
      </pre>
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
        aria-label="Loading task details"
      />
    );
  }

  if (detail.isError || !detail.data) {
    return (
      <QueryError
        title="We couldn’t load this task"
        error={detail.error ?? { message: "Task not found" }}
        onRetry={() => void detail.refetch()}
        pending={detail.isRefetching}
      />
    );
  }

  const data = detail.data;
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <JsonBlock label="Input" value={data.input} />
      <JsonBlock label="Expected" value={data.expected} />
      <JsonBlock label="Agent output" value={data.output} />
      {data.usage ? <JsonBlock label="Usage" value={data.usage} /> : null}
      {data.error ? <JsonBlock label="Error" value={data.error} /> : null}
    </div>
  );
}

export function TaskResults({ experimentId, live }: { experimentId: string; live: boolean }) {
  const trpc = useTRPC();
  const [filter, setFilter] = useState<FilterId>("all");
  const [openTask, setOpenTask] = useState<string | null>(null);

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
            className="inline-flex rounded-md border border-foreground/10 p-0.5"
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
                className={`min-h-9 rounded-[5px] px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  filter === option.id
                    ? "bg-foreground text-background"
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
          title="We couldn’t load task results"
          error={results.error}
          onRetry={() => void results.refetch()}
          pending={results.isRefetching}
        />
      ) : rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{EMPTY_COPY[filter]}</p>
      ) : (
        <ul className="mt-4 divide-y divide-foreground/10 border-y border-foreground/10">
          {rows.map((task) => {
            const open = openTask === task.id;
            const error = errorSummary(task.error);
            const duration = formatDuration(task.startedAt, task.finishedAt);
            return (
              <li key={task.id} className="px-2 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-3">
                    <span className="break-all font-mono text-xs">{task.externalId}</span>
                    <StatusBadge status={task.status} />
                    <span className="font-mono text-xs text-muted-foreground">
                      {task.passed === null ? "unscored" : task.passed ? "passed" : "failed"}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-muted-foreground">
                      attempts {task.attemptCount}
                      {duration ? ` · ${duration}` : ""}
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
                      Details
                    </Button>
                  </div>
                </div>

                {error ? (
                  <p className="mt-2 break-words font-mono text-xs leading-5 text-destructive">
                    {error}
                  </p>
                ) : null}

                {task.results.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {task.results.map((result) => (
                      <details
                        key={result.evaluatorVersionId}
                        className="group max-w-full rounded-md border border-foreground/10 bg-background px-2.5 py-1.5 font-mono text-xs open:min-w-64"
                      >
                        <summary className="cursor-pointer list-none rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          {result.kind}: {result.score === null ? "—" : result.score.toFixed(2)}
                          <span className="ml-2 text-muted-foreground">· {result.status}</span>
                        </summary>
                        <p className="mt-2 max-w-md whitespace-normal break-words border-t border-foreground/10 pt-2 font-sans leading-5 text-muted-foreground">
                          {result.reason ?? "No evaluator notes for this result."}
                        </p>
                      </details>
                    ))}
                  </div>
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
            {results.isFetchingNextPage ? "Loading..." : "Load more"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
