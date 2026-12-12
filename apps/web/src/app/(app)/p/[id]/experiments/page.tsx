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
import { ArrowUpRight, FlaskConical, Plus, Search, X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ConfirmDelete } from "@/components/confirm-delete";
import { useProject } from "@/components/project-context";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState, ListSkeleton, QueryError, SectionHeading } from "@/components/ui-states";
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
  const [timeoutMs, setTimeoutMs] = useState("30000");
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
        timeoutMs: boundedInteger(timeoutMs, 30000, 1, 600000),
        maxRetries: boundedInteger(maxRetries, 2, 0, 10),
        evaluators: selected.map((entry, position) => ({
          evaluatorVersionId: entry.id,
          position,
          threshold: Math.min(1, Math.max(0, Number(entry.threshold) || 0)),
        })),
      },
      {
        onSuccess: () => {
          toast.success("Experiment created");
          setName("");
          setSelected([]);
          setShowForm(false);
          refresh();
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
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="experiment-name">Name</Label>
              <Input
                id="experiment-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Support bot regression"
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
                className="h-9 w-full border border-foreground/15 bg-background px-3 text-sm"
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
                className="h-9 w-full border border-foreground/15 bg-background px-3 text-sm"
                disabled={!datasetId}
                required
              >
                <option value="">Select a version</option>
                {(datasetVersions.data ?? []).map((version) => (
                  <option key={version.id} value={version.id}>
                    v{version.version} · {new Date(version.createdAt).toLocaleDateString()}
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
                className="h-9 w-full border border-foreground/15 bg-background px-3 text-sm"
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
                className="h-9 w-full border border-foreground/15 bg-background px-3 text-sm"
                disabled={!agentId}
                required
              >
                <option value="">Select a version</option>
                {(agentVersions.data ?? []).map((version) => (
                  <option key={version.id} value={version.id}>
                    v{version.version} · {new Date(version.createdAt).toLocaleDateString()}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div role="group" aria-labelledby="experiment-evaluators-label" className="space-y-3">
            <div className="flex items-baseline justify-between">
              <p id="experiment-evaluators-label" className="label-caps">
                Evaluators
              </p>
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
                                  threshold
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
              <Label htmlFor="experiment-concurrency">Concurrency</Label>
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
              <Label htmlFor="experiment-timeout">Timeout (ms)</Label>
              <Input
                id="experiment-timeout"
                type="number"
                min={1}
                max={600000}
                step={1}
                value={timeoutMs}
                onChange={(event) => setTimeoutMs(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="experiment-retries">Max retries</Label>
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
              You can review the configuration before starting the run.
            </p>
            <Button
              type="submit"
              disabled={
                createExperiment.isPending ||
                !name.trim() ||
                !datasetVersionId ||
                !agentVersionId ||
                selected.length === 0
              }
            >
              {createExperiment.isPending ? "Creating…" : "Create experiment"}
            </Button>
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
            className="h-11 rounded-md border border-input bg-card px-3 text-sm shadow-xs sm:h-10 sm:w-44"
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
              className="rounded-lg border border-foreground/8 bg-card p-4 transition-colors hover:border-brand/30 sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <Link
                  href={`/p/${project.id}/experiments/${experiment.id}` as Route}
                  className="min-w-0 flex-1"
                >
                  <div className="flex items-start gap-3">
                    <p className="min-w-0 flex-1 break-words font-display text-xl tracking-tight">
                      {experiment.name}
                    </p>
                    <StatusBadge status={experiment.status} />
                  </div>
                  <p className="mt-1 truncate font-mono text-xs text-muted-foreground">
                    {new Date(experiment.createdAt).toLocaleString()}
                  </p>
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
