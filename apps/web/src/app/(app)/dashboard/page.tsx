"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownRight, ArrowRight, ArrowUpRight, FlaskConical, Plus, X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { StatusBadge } from "@/components/status-badge";
import { QueryError } from "@/components/ui-states";
import { useHashAction } from "@/lib/use-hash-action";
import { useTRPC } from "@/utils/trpc";

const CHART_DAYS = 14;

const percent = (value: number) => `${Math.round(value * 100)}%`;

const dayLabel = (date: string, style: "short" | "long" = "short") =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    ...(style === "long" ? { weekday: "short" } : {}),
  });

function timeAgo(iso: string) {
  const seconds = (new Date(iso).getTime() - Date.now()) / 1000;
  const format = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
  ];
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
  }
  return "just now";
}

/** "+3 vs previous 14 days", coloured by direction; neutral when there is nothing to compare. */
function Delta({ value, suffix, label }: { value: number | null; suffix?: string; label: string }) {
  if (value === null || value === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        {value === 0 ? `No change ${label}` : `Nothing to compare ${label}`}
      </p>
    );
  }
  const up = value > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <p className="flex items-center gap-1 text-xs text-muted-foreground">
      <span
        className={`inline-flex items-center gap-0.5 font-medium ${up ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}
      >
        <Icon className="size-3.5" aria-hidden="true" />
        {up ? "+" : "−"}
        {Math.abs(value).toLocaleString(undefined, { maximumFractionDigits: 1 })}
        {suffix}
      </span>
      {label}
    </p>
  );
}

function Panel({
  title,
  action,
  className = "",
  children,
}: {
  title: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`surface-panel flex flex-col p-5 sm:p-6 ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium text-foreground">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Placeholder({ className }: { className: string }) {
  return (
    <span className={`block animate-pulse rounded-sm bg-muted ${className}`} aria-hidden="true" />
  );
}

function RunsChart({ days }: { days: { date: string; completed: number; failed: number }[] }) {
  const max = Math.max(1, ...days.map((day) => day.completed + day.failed));
  const empty = days.every((day) => day.completed + day.failed === 0);
  return (
    <div className="flex flex-1 flex-col">
      <div
        className="relative flex min-h-44 flex-1 items-end gap-1.5 sm:gap-2"
        role="img"
        aria-label={empty ? "No finished runs in this period" : "Runs per day"}
      >
        {empty ? (
          <p className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-muted-foreground">
            No finished runs yet. They’ll appear here day by day.
          </p>
        ) : null}
        {days.map((day) => {
          const total = day.completed + day.failed;
          return (
            <div
              key={day.date}
              className="group relative flex h-full flex-1 flex-col justify-end"
              title={`${dayLabel(day.date, "long")}: ${day.completed} completed, ${day.failed} failed`}
            >
              {total === 0 ? (
                <span className="h-1 rounded-sm bg-muted" />
              ) : (
                <span
                  className="flex flex-col overflow-hidden rounded-sm"
                  style={{ height: `${Math.max(6, (total / max) * 100)}%` }}
                >
                  {day.failed > 0 ? (
                    <span className="bg-red-400/80" style={{ flexGrow: day.failed }} />
                  ) : null}
                  {day.completed > 0 ? (
                    <span className="bg-brand" style={{ flexGrow: day.completed }} />
                  ) : null}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex justify-between text-[0.6875rem] text-muted-foreground tabular-nums">
        <span>{dayLabel(days[0]?.date ?? "")}</span>
        <span>{dayLabel(days[Math.floor(days.length / 2)]?.date ?? "")}</span>
        <span>Today</span>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  useHashAction("#new-workspace", () => setShowForm(true));

  const session = useQuery(trpc.auth.session.queryOptions());
  const overview = useQuery(trpc.dashboard.overview.queryOptions());
  const workspaces = useQuery(trpc.workspaces.list.queryOptions());
  const createWorkspace = useMutation(trpc.workspaces.create.mutationOptions());

  const data = overview.data;
  const loading = overview.isLoading;
  const days = data?.runsByDay ?? [];
  const thisPeriod = days.slice(-CHART_DAYS);
  const lastPeriod = days.slice(0, -CHART_DAYS);
  const sum = (list: typeof days) => list.reduce((n, day) => n + day.completed + day.failed, 0);
  const runs = sum(thisPeriod);
  const failedRuns = thisPeriod.reduce((n, day) => n + day.failed, 0);
  const pass = data?.passRate;
  const passDelta =
    pass?.current != null && pass.previous != null ? (pass.current - pass.previous) * 100 : null;
  const firstName = session.data?.name.trim().split(/\s+/)[0];

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createWorkspace.mutate(
      { name: name.trim(), description: description.trim() || null },
      {
        onSuccess: () => {
          toast.success("Workspace created");
          setName("");
          setDescription("");
          setShowForm(false);
          void queryClient.invalidateQueries({ queryKey: trpc.workspaces.list.queryKey() });
          void queryClient.invalidateQueries({ queryKey: trpc.dashboard.overview.queryKey() });
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="display-tight font-display text-[2.25rem] sm:text-[2.75rem]">
            {firstName ? `Welcome back, ${firstName}` : "Overview"}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            How your agents are doing across every workspace you belong to.
          </p>
        </div>
        <Button
          variant={showForm ? "outline" : "default"}
          onClick={() => setShowForm((open) => !open)}
          aria-expanded={showForm}
          aria-controls="workspace-create-form"
        >
          {showForm ? <X data-icon="inline-start" /> : <Plus data-icon="inline-start" />}
          {showForm ? "Close form" : "New workspace"}
        </Button>
      </header>

      {showForm ? (
        <form
          id="workspace-create-form"
          onSubmit={handleCreate}
          className="form-panel grid gap-5 p-5 sm:p-6 lg:grid-cols-[1fr_1.4fr_auto] lg:items-end"
        >
          <div className="space-y-2">
            <Label htmlFor="workspace-name">Workspace name</Label>
            <Input
              id="workspace-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Acme evaluation"
              minLength={2}
              maxLength={80}
              autoFocus
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="workspace-description">
              Description <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input
              id="workspace-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What are you evaluating?"
              maxLength={500}
            />
          </div>
          <Button type="submit" disabled={createWorkspace.isPending || name.trim().length < 2}>
            {createWorkspace.isPending ? "Creating…" : "Create workspace"}
          </Button>
        </form>
      ) : null}

      {overview.isError ? (
        <QueryError
          error={overview.error}
          onRetry={() => void overview.refetch()}
          pending={overview.isRefetching}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {/* Runs over time */}
          <Panel
            title="Experiment runs"
            className="lg:col-span-2"
            action={
              <div className="flex items-center gap-4 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-brand" aria-hidden="true" />
                  Completed
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-red-400/80" aria-hidden="true" />
                  Failed
                </span>
              </div>
            }
          >
            <div className="mt-4 flex flex-wrap items-end gap-x-4 gap-y-1">
              {loading ? (
                <Placeholder className="h-10 w-20" />
              ) : (
                <p className="text-[2.75rem] leading-none font-medium tracking-[-0.04em] tabular-nums">
                  {runs}
                </p>
              )}
              <div className="pb-1">
                <p className="text-sm text-muted-foreground">
                  finished in the last {CHART_DAYS} days
                  {failedRuns > 0 ? ` · ${failedRuns} failed` : ""}
                </p>
                {loading ? null : (
                  <Delta value={runs - sum(lastPeriod)} label={`vs previous ${CHART_DAYS} days`} />
                )}
              </div>
            </div>
            <div className="mt-6 flex flex-1 flex-col">
              {loading ? (
                <Placeholder className="min-h-44 w-full flex-1" />
              ) : (
                <RunsChart days={thisPeriod} />
              )}
            </div>
          </Panel>

          {/* Headline numbers */}
          <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1">
            <Panel title="Task pass rate">
              <p className="mt-3 text-[2rem] leading-none font-medium tracking-[-0.04em] tabular-nums">
                {loading ? (
                  <Placeholder className="h-8 w-16" />
                ) : pass?.current != null ? (
                  percent(pass.current)
                ) : (
                  "—"
                )}
              </p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <div
                  className="h-full rounded-full bg-brand"
                  style={{ width: `${Math.round((pass?.current ?? 0) * 100)}%` }}
                />
              </div>
              <div className="mt-3">
                {loading ? null : pass?.current != null ? (
                  <Delta value={passDelta} suffix=" pp" label="vs previous 30 days" />
                ) : (
                  <p className="text-xs text-muted-foreground">
                    No scored runs in the last 30 days
                  </p>
                )}
              </div>
            </Panel>
            <Panel title="Running now">
              <p className="mt-3 text-[2rem] leading-none font-medium tracking-[-0.04em] tabular-nums">
                {loading ? <Placeholder className="h-8 w-10" /> : data?.totals.active}
              </p>
              <p className="mt-3 text-xs text-muted-foreground">
                Queued or in progress, of {data?.totals.experiments ?? 0} experiments in total
              </p>
            </Panel>
            <Panel title="Projects">
              <p className="mt-3 text-[2rem] leading-none font-medium tracking-[-0.04em] tabular-nums">
                {loading ? <Placeholder className="h-8 w-10" /> : data?.totals.projects}
              </p>
              <p className="mt-3 text-xs text-muted-foreground">
                Across {data?.totals.workspaces ?? 0} workspace
                {data?.totals.workspaces === 1 ? "" : "s"}
              </p>
            </Panel>
          </div>

          {/* Recent experiments */}
          <Panel title="Recent experiments" className="lg:col-span-2">
            {loading ? (
              <div className="mt-4 space-y-2">
                {[0, 1, 2].map((row) => (
                  <Placeholder key={row} className="h-12 w-full" />
                ))}
              </div>
            ) : (data?.recentExperiments.length ?? 0) === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
                <FlaskConical className="size-5 text-muted-foreground" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium">No experiments yet</p>
                <p className="mt-1 max-w-xs text-xs leading-5 text-muted-foreground">
                  Open a project, add a dataset and an agent, then run your first experiment.
                </p>
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {data?.recentExperiments.map((experiment) => (
                  <li key={experiment.id}>
                    <Link
                      href={`/p/${experiment.projectId}/experiments/${experiment.id}` as Route}
                      className="group -mx-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 rounded-sm px-2 py-3 transition-colors hover:bg-muted/50 sm:grid-cols-[minmax(0,1fr)_7rem_8rem_5rem]"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">
                          {experiment.name}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {experiment.projectName} · {experiment.workspaceName}
                        </span>
                      </span>
                      <span className="justify-self-end sm:justify-self-start">
                        <StatusBadge status={experiment.status} />
                      </span>
                      <span className="hidden items-center gap-2 sm:flex">
                        {experiment.passRate != null ? (
                          <>
                            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                              <span
                                className="block h-full rounded-full bg-brand"
                                style={{ width: percent(experiment.passRate) }}
                              />
                            </span>
                            <span className="w-9 text-right text-xs tabular-nums">
                              {percent(experiment.passRate)}
                            </span>
                          </>
                        ) : (
                          <span className="text-xs text-muted-foreground">Not scored</span>
                        )}
                      </span>
                      <span className="hidden text-right text-xs text-muted-foreground sm:block">
                        {timeAgo(experiment.createdAt)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {/* Workspaces */}
          <Panel
            title="Workspaces"
            action={
              <span className="text-xs text-muted-foreground tabular-nums">
                {workspaces.data?.length ?? ""}
              </span>
            }
          >
            {workspaces.isLoading ? (
              <div className="mt-4 space-y-2">
                {[0, 1].map((row) => (
                  <Placeholder key={row} className="h-11 w-full" />
                ))}
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {workspaces.data?.map((workspace) => (
                  <li key={workspace.id}>
                    <Link
                      href={`/w/${workspace.id}` as Route}
                      className="group -mx-2 flex items-center gap-3 rounded-sm px-2 py-2.5 transition-colors hover:bg-muted/50"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-xs font-medium text-muted-foreground">
                        {workspace.name.charAt(0).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{workspace.name}</span>
                        <span className="block text-xs text-muted-foreground capitalize">
                          {workspace.role}
                        </span>
                      </span>
                      <ArrowRight
                        className="size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
