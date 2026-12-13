"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { ArrowUpRight, FlaskConical, Play, Plus, Search, X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { ConfirmDelete } from "@/components/confirm-delete";
import { useProject } from "@/components/project-context";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState, ListSkeleton, QueryError, SectionHeading } from "@/components/ui-states";
import { formatDateTime, formatDuration, percent } from "@/lib/format";
import { useTRPC } from "@/utils/trpc";

type EvaluatorVersion = {
  id: string;
  evaluatorId: string;
  evaluatorName: string;
  version: number;
  kind: string;
};

const PAGE_SIZE = 20;
const STATUSES = ["draft", "running", "cancelling", "completed", "failed", "cancelled"] as const;

function boundedInteger(raw: string, fallback: number, min: number, max: number) {
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

export default function ExperimentsPage() {
  // useSearchParams (re-run prefill) needs a Suspense boundary in the App Router
  return (
    <Suspense fallback={<ListSkeleton label="Loading experiments" />}>
      <Experiments />
    </Suspense>
  );
}

function Experiments() {
  const { project, canWrite } = useProject();
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [datasetId, setDatasetId] = useState("");
  const [datasetVersionId, setDatasetVersionId] = useState("");
  const [agentId, setAgentId] = useState("");
  const [agentVersionId, setAgentVersionId] = useState("");
  const [selected, setSelected] = useState<{ id: string; threshold: string }[]>([]);
  const [concurrency, setConcurrency] = useState("10");
  const [timeoutSeconds, setTimeoutSeconds] = useState("30");
  const [nameTouched, setNameTouched] = useState(false);
  const [rerunOf, setRerunOf] = useState<string | null>(null);
  const router = useRouter();
  const [maxRetries, setMaxRetries] = useState("2");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<(typeof STATUSES)[number] | "">("");

  // wait for a pause in typing before querying
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const filtering = Boolean(query || statusFilter);
  const experiments = useInfiniteQuery(
    trpc.experiments.search.infiniteQueryOptions(
      {
        projectId: project.id,
        limit: PAGE_SIZE,
        query: query || undefined,
        status: statusFilter || undefined,
      },
      {
        getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
        placeholderData: keepPreviousData,
        refetchInterval: 5000,
      },
    ),
  );
  const datasets = useQuery(trpc.datasets.list.queryOptions({ projectId: project.id }));
  const datasetVersions = useQuery(
    trpc.datasets.listVersions.queryOptions({ datasetId }, { enabled: Boolean(datasetId) }),
  );
  const agents = useQuery(trpc.agents.list.queryOptions({ projectId: project.id }));
  const agentVersions = useQuery(
    trpc.agents.listVersions.queryOptions({ agentId }, { enabled: Boolean(agentId) }),
  );
  const evaluatorVersions = useQuery(
    trpc.evaluators.listProjectVersions.queryOptions({ projectId: project.id }),
  );

  const createExperiment = useMutation(trpc.experiments.create.mutationOptions());
  const startExperiment = useMutation(trpc.experiments.start.mutationOptions());

  // "Re-run" links here with ?from=<experiment id>: open the form pre-filled from that run
  const searchParams = useSearchParams();
  const fromId = searchParams.get("from");
  const source = useQuery(
    trpc.experiments.get.queryOptions({ id: fromId ?? "" }, { enabled: Boolean(fromId) }),
  );
  const prefilled = useRef(false);
  useEffect(() => {
    const run = source.data;
    if (!run || prefilled.current) return;
    prefilled.current = true;
    setRerunOf(run.name);
    setName(`${run.name} (re-run)`);
    setNameTouched(true);
    if (run.datasetVersion) {
      setDatasetId(run.datasetVersion.datasetId);
      setDatasetVersionId(run.datasetVersion.id);
    }
    if (run.agentVersion) {
      setAgentId(run.agentVersion.agentId);
      setAgentVersionId(run.agentVersion.id);
    }
    setSelected(
      run.evaluators.map((e) => ({ id: e.evaluatorVersionId, threshold: String(e.threshold) })),
    );
    setConcurrency(String(run.concurrencyLimit));
    setTimeoutSeconds(String(Math.round(run.timeoutMs / 1000)));
    setMaxRetries(String(run.maxRetries));
    setShowForm(true);
    router.replace(`/p/${project.id}/experiments` as Route, { scroll: false });
  }, [source.data]);

  // sensible defaults: the only dataset/agent, their latest versions, every evaluator's latest version
  useEffect(() => {
    if (!showForm || fromId) return;
    if (!datasetId && datasets.data?.length === 1) setDatasetId(datasets.data[0]!.id);
    if (!agentId && agents.data?.length === 1) setAgentId(agents.data[0]!.id);
  }, [showForm, fromId, datasetId, agentId, datasets.data, agents.data]);
  useEffect(() => {
    if (datasetId && !datasetVersionId && datasetVersions.data?.length) {
      const latest = [...datasetVersions.data].sort((a, b) => b.version - a.version)[0]!;
      setDatasetVersionId(latest.id);
    }
  }, [datasetId, datasetVersionId, datasetVersions.data]);
  useEffect(() => {
    if (agentId && !agentVersionId && agentVersions.data?.length) {
      const latest = [...agentVersions.data].sort((a, b) => b.version - a.version)[0]!;
      setAgentVersionId(latest.id);
    }
  }, [agentId, agentVersionId, agentVersions.data]);
  const evaluatorDefaults = useRef(false);
  useEffect(() => {
    if (!showForm || fromId || evaluatorDefaults.current || !evaluatorVersions.data?.length) return;
    evaluatorDefaults.current = true;
    const latest = new Map<string, EvaluatorVersion>();
    for (const version of evaluatorVersions.data) {
      const current = latest.get(version.evaluatorId);
      if (!current || version.version > current.version) latest.set(version.evaluatorId, version);
    }
    setSelected((current) =>
      current.length > 0
        ? current
        : [...latest.values()].slice(0, 20).map((v) => ({ id: v.id, threshold: "0.5" })),
    );
  }, [showForm, fromId, evaluatorVersions.data]);

  // suggest a name from what's selected until the user types one
  const agentLabel = (() => {
    const agent = agents.data?.find((a) => a.id === agentId);
    const version = agentVersions.data?.find((v) => v.id === agentVersionId);
    return agent && version ? `${agent.name} v${version.version}` : null;
  })();
  const datasetLabel = (() => {
    const dataset = datasets.data?.find((d) => d.id === datasetId);
    const version = datasetVersions.data?.find((v) => v.id === datasetVersionId);
    return dataset && version ? `${dataset.name} v${version.version}` : null;
  })();
  useEffect(() => {
    if (!nameTouched && agentLabel && datasetLabel)
      setName(`${agentLabel} on ${datasetLabel}`.slice(0, 80));
  }, [nameTouched, agentLabel, datasetLabel]);
  const deleteExperiment = useMutation(trpc.experiments.delete.mutationOptions());

  const items = experiments.data?.pages.flatMap((page) => page.items) ?? [];
  const total = experiments.data?.pages[0]?.total;
  const groupedVersions = new Map<string, { name: string; versions: EvaluatorVersion[] }>();
  for (const version of evaluatorVersions.data ?? []) {
    const group = groupedVersions.get(version.evaluatorId) ?? {
      name: version.evaluatorName,
      versions: [],
    };
    group.versions.push(version);
    groupedVersions.set(version.evaluatorId, group);
  }

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: trpc.experiments.search.pathKey() });
    void queryClient.invalidateQueries({ queryKey: trpc.experiments.list.pathKey() });
  }

  function toggleEvaluator(version: EvaluatorVersion) {
    setSelected((current) => {
      if (current.some((entry) => entry.id === version.id)) {
        return current.filter((entry) => entry.id !== version.id);
      }
      if (current.length >= 20) {
        toast.error("An experiment can use at most 20 evaluator versions");
        return current;
      }
      return [...current, { id: version.id, threshold: "0.5" }];
    });
  }

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const andStart = submitter?.value === "start";
    if (!datasetVersionId || !agentVersionId) {
      toast.error("Choose a dataset version and an agent version");
      return;
    }
    if (selected.length === 0) {
      toast.error("Select at least one evaluator version");
      return;
    }

    createExperiment.mutate(
      {
        projectId: project.id,
        name: name.trim(),
        datasetVersionId,
        agentVersionId,
        concurrencyLimit: boundedInteger(concurrency, 10, 1, 1000),
        timeoutMs: boundedInteger(String(Number(timeoutSeconds) * 1000), 30000, 1000, 600000),
        maxRetries: boundedInteger(maxRetries, 2, 0, 10),
        evaluators: selected.map((entry, position) => ({
          evaluatorVersionId: entry.id,
          position,
          threshold: Math.min(1, Math.max(0, Number(entry.threshold) || 0)),
        })),
      },
      {
        onSuccess: (created) => {
          setName("");
          setNameTouched(false);
          setRerunOf(null);
          setSelected([]);
          evaluatorDefaults.current = false;
          setShowForm(false);
          refresh();
          if (!andStart) {
            toast.success("Experiment created");
            return;
          }
          startExperiment.mutate(
            { id: created.id },
            {
              onSuccess: () => {
                toast.success("Experiment started");
                router.push(`/p/${project.id}/experiments/${created.id}` as Route);
              },
              onError: (error) => toast.error(`Created, but couldn't start: ${error.message}`),
            },
          );
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  function handleDelete(id: string) {
    deleteExperiment.mutate(
      { id },
      {
        onSuccess: () => {
          toast.success("Experiment deleted");
          refresh();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  return (
    <section aria-labelledby="experiments-title">
      <SectionHeading
        id="experiments-title"
        title="Experiments"
        description="Pin a dataset version, agent version, and scoring rules. Run them together, then inspect every result."
        count={total}
        action={
          canWrite ? (
            <Button
              variant={showForm ? "outline" : "default"}
              onClick={() => setShowForm((open) => !open)}
              aria-expanded={showForm}
              aria-controls="experiment-create-form"
            >
              {showForm ? <X data-icon="inline-start" /> : <Plus data-icon="inline-start" />}
              {showForm ? "Close form" : "New experiment"}
            </Button>
          ) : null
        }
      />

      {showForm && canWrite ? (
        <form
          id="experiment-create-form"
          onSubmit={handleCreate}
          className="form-panel mt-6 space-y-7 p-5 sm:p-6"
        >
          {rerunOf ? (
            <p className="rounded-md bg-muted px-3 py-2 text-sm">
              Re-running <span className="font-medium">{rerunOf}</span>. Everything is copied;
              change the agent version (or anything else) and create.
            </p>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="experiment-name">Name</Label>
              <Input
                id="experiment-name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setNameTouched(true);
                }}
                placeholder="Picked from the agent and dataset you choose"
                minLength={2}
                maxLength={80}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="experiment-dataset">Dataset</Label>
              <select
                id="experiment-dataset"
                value={datasetId}
                onChange={(event) => {
                  setDatasetId(event.target.value);
                  setDatasetVersionId("");
                }}
                className="field-select"
                required
              >
                <option value="">Select a dataset</option>
                {(datasets.data ?? []).map((dataset) => (
                  <option key={dataset.id} value={dataset.id}>
                    {dataset.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="experiment-dataset-version">Dataset version</Label>
              <select
                id="experiment-dataset-version"
                value={datasetVersionId}
                onChange={(event) => setDatasetVersionId(event.target.value)}
                className="field-select"
                disabled={!datasetId}
                required
              >
                <option value="">Select a version</option>
                {[...(datasetVersions.data ?? [])]
                  .sort((a, b) => b.version - a.version)
                  .map((version, index) => (
                    <option key={version.id} value={version.id}>
                      v{version.version}
                      {index === 0 ? " (latest)" : ""} · {formatDateTime(version.createdAt)}
                    </option>
                  ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="experiment-agent">Agent</Label>
              <select
                id="experiment-agent"
                value={agentId}
                onChange={(event) => {
                  setAgentId(event.target.value);
                  setAgentVersionId("");
                }}
                className="field-select"
                required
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
              <Label htmlFor="experiment-agent-version">Agent version</Label>
              <select
                id="experiment-agent-version"
                value={agentVersionId}
                onChange={(event) => setAgentVersionId(event.target.value)}
                className="field-select"
                disabled={!agentId}
                required
              >
                <option value="">Select a version</option>
                {[...(agentVersions.data ?? [])]
                  .sort((a, b) => b.version - a.version)
                  .map((version, index) => (
                    <option key={version.id} value={version.id}>
                      v{version.version}
                      {index === 0 ? " (latest)" : ""} · {formatDateTime(version.createdAt)}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div role="group" aria-labelledby="experiment-evaluators-label" className="space-y-3">
            <div className="flex items-baseline justify-between">
              <div>
                <p id="experiment-evaluators-label" className="label-caps">
                  Evaluators
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Each check scores 0 to 1 and passes when the score is at least its threshold. A
                  task passes when all its checks pass. Pass/fail checks like exact match score
                  exactly 0 or 1.
                </p>
              </div>
              <p className="font-mono text-xs text-muted-foreground">
                {selected.length} / 20 selected
              </p>
            </div>
            {groupedVersions.size === 0 ? (
              <p className="text-sm text-muted-foreground">
                Create an evaluator and a version first.
              </p>
            ) : (
              <ul className="divide-y divide-foreground/10 border-y border-foreground/10">
                {[...groupedVersions.entries()].map(([evaluatorId, group]) => (
                  <li key={evaluatorId} className="py-3">
                    <p className="text-sm font-medium">{group.name}</p>
                    <div className="mt-2 space-y-2">
                      {group.versions.map((version) => {
                        const entry = selected.find((item) => item.id === version.id);
                        return (
                          <div
                            key={version.id}
                            className="flex flex-wrap items-center gap-x-4 gap-y-3"
                          >
                            <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                checked={Boolean(entry)}
                                disabled={!entry && selected.length >= 20}
                                onChange={() => toggleEvaluator(version)}
                                className="size-4 accent-foreground"
                              />
                              <span className="font-mono text-xs">
                                v{version.version} · {version.kind}
                              </span>
                            </label>
                            {entry ? (
                              <div className="flex items-center gap-2">
                                <Label
                                  htmlFor={`threshold-${version.id}`}
                                  className="text-xs text-muted-foreground"
                                >
                                  pass at ≥
                                </Label>
                                <Input
                                  id={`threshold-${version.id}`}
                                  type="number"
                                  min={0}
                                  max={1}
                                  step={0.05}
                                  value={entry.threshold}
                                  onChange={(event) =>
                                    setSelected((current) =>
                                      current.map((item) =>
                                        item.id === version.id
                                          ? { ...item, threshold: event.target.value }
                                          : item,
                                      ),
                                    )
                                  }
                                  className="h-8 w-20"
                                />
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="experiment-concurrency">Cases at a time</Label>
              <Input
                id="experiment-concurrency"
                type="number"
                min={1}
                max={1000}
                step={1}
                value={concurrency}
                onChange={(event) => setConcurrency(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="experiment-timeout">Timeout per case (seconds)</Label>
              <Input
                id="experiment-timeout"
                type="number"
                min={1}
                max={600}
                step={1}
                value={timeoutSeconds}
                onChange={(event) => setTimeoutSeconds(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="experiment-retries">Retries per case</Label>
              <Input
                id="experiment-retries"
                type="number"
                min={0}
                max={10}
                step={1}
                value={maxRetries}
                onChange={(event) => setMaxRetries(event.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-col items-stretch gap-3 border-t border-foreground/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs leading-5 text-muted-foreground">
              {!datasetVersionId || !agentVersionId
                ? "Choose a dataset version and an agent version."
                : selected.length === 0
                  ? "Tick at least one evaluator."
                  : `${selected.length} check${selected.length === 1 ? "" : "s"} on every case.`}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                value="create"
                variant="outline"
                disabled={
                  createExperiment.isPending ||
                  startExperiment.isPending ||
                  !name.trim() ||
                  !datasetVersionId ||
                  !agentVersionId ||
                  selected.length === 0
                }
              >
                {createExperiment.isPending ? "Creating…" : "Create"}
              </Button>
              <Button
                type="submit"
                value="start"
                disabled={
                  createExperiment.isPending ||
                  startExperiment.isPending ||
                  !name.trim() ||
                  !datasetVersionId ||
                  !agentVersionId ||
                  selected.length === 0
                }
              >
                <Play data-icon="inline-start" />
                {startExperiment.isPending ? "Starting…" : "Create and start"}
              </Button>
            </div>
          </div>
          {createExperiment.error ? (
            <p role="alert" className="text-sm text-destructive">
              {createExperiment.error.message}
            </p>
          ) : null}
        </form>
      ) : null}

      {total !== undefined && (total > 0 || filtering) ? (
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Search experiments by name"
              placeholder="Search by name"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
            />
          </div>
          <label className="sr-only" htmlFor="experiment-status-filter">
            Filter by status
          </label>
          <select
            id="experiment-status-filter"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
            className="field-select sm:h-10 sm:w-44"
          >
            <option value="">All statuses</option>
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {status[0]!.toUpperCase() + status.slice(1)}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {experiments.isLoading ? (
        <ListSkeleton label="Loading experiments" />
      ) : experiments.isError ? (
        <QueryError
          error={experiments.error}
          onRetry={() => void experiments.refetch()}
          pending={experiments.isRefetching}
        />
      ) : items.length === 0 && filtering ? (
        <p className="mt-6 text-sm text-muted-foreground" role="status">
          No experiments match these filters.{" "}
          <button
            type="button"
            className="font-medium text-foreground underline underline-offset-4"
            onClick={() => {
              setSearch("");
              setQuery("");
              setStatusFilter("");
            }}
          >
            Clear filters
          </button>
        </p>
      ) : items.length === 0 ? (
        <EmptyState
          icon={FlaskConical}
          title="Ready for your first run"
          description="Choose a dataset version, agent version, and at least one evaluator to create a reproducible experiment."
          action={
            canWrite ? (
              <Button onClick={() => setShowForm(true)}>
                <Plus data-icon="inline-start" />
                New experiment
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="mt-6 space-y-3">
          {items.map((experiment) => (
            <li
              key={experiment.id}
              className="surface-panel p-4 transition-colors hover:border-brand/30 sm:p-5"
            >
              <div className="flex items-start justify-between gap-3 sm:items-center sm:gap-4">
                <Link
                  href={`/p/${project.id}/experiments/${experiment.id}` as Route}
                  className="min-w-0 flex-1"
                >
                  {/* phones: badge under the title so the title gets the full width */}
                  <div className="flex flex-col items-start gap-2 sm:flex-row sm:gap-3">
                    <p className="min-w-0 break-words font-display text-xl tracking-tight sm:flex-1">
                      {experiment.name}
                    </p>
                    <StatusBadge status={experiment.status} />
                  </div>
                  {experiment.summary ? (
                    <p className="mt-1.5 truncate text-sm text-muted-foreground">
                      {experiment.summary.agentName} v{experiment.summary.agentVersion} ·{" "}
                      {experiment.summary.datasetName} v{experiment.summary.datasetVersion}
                    </p>
                  ) : null}
                  <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
                    {experiment.summary && experiment.summary.passRate !== null ? (
                      <span className="flex items-center gap-2">
                        <span
                          className="h-1.5 w-20 overflow-hidden rounded-full bg-muted"
                          aria-hidden="true"
                        >
                          <span
                            className="block h-full rounded-full bg-foreground/80"
                            style={{ width: percent(experiment.summary.passRate) }}
                          />
                        </span>
                        <span className="text-foreground tabular-nums">
                          {percent(experiment.summary.passRate)} passed
                        </span>
                      </span>
                    ) : null}
                    {experiment.summary && experiment.summary.tasksTotal > 0 ? (
                      <span className="tabular-nums">
                        {experiment.status === "running" || experiment.status === "cancelling"
                          ? `${experiment.summary.tasksDone} / ${experiment.summary.tasksTotal} cases done`
                          : `${experiment.summary.tasksTotal} cases`}
                      </span>
                    ) : null}
                    {experiment.startedAt && experiment.completedAt ? (
                      <span className="tabular-nums">
                        took{" "}
                        {formatDuration(
                          Date.parse(experiment.completedAt) - Date.parse(experiment.startedAt),
                        )}
                      </span>
                    ) : null}
                    <span>{formatDateTime(experiment.createdAt)}</span>
                  </div>
                </Link>
                <div className="flex shrink-0 items-center gap-3">
                  <Link
                    href={`/p/${project.id}/experiments/${experiment.id}` as Route}
                    aria-label={`Open ${experiment.name}`}
                  >
                    <ArrowUpRight className="size-4 text-muted-foreground" aria-hidden />
                  </Link>
                  {canWrite ? (
                    <ConfirmDelete
                      name={experiment.name}
                      onConfirm={() => handleDelete(experiment.id)}
                      pending={deleteExperiment.isPending}
                    />
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {items.length > 0 ? (
        <div className="mt-4 flex flex-col items-center gap-3">
          <p className="font-mono text-xs text-muted-foreground" aria-live="polite">
            Showing {items.length} of {total}
          </p>
          {experiments.hasNextPage ? (
            <Button
              variant="outline"
              onClick={() => void experiments.fetchNextPage()}
              disabled={experiments.isFetchingNextPage}
            >
              {experiments.isFetchingNextPage ? "Loading…" : "Load more"}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
