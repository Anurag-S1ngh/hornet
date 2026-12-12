"use client";

import { Button } from "@hornet/ui/components/button";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, FlaskConical, Pencil, RotateCcw, Square, Trash2 } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ExperimentSettingsForm } from "@/components/experiment-settings-form";
import { useProject } from "@/components/project-context";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState, ListSkeleton, QueryError } from "@/components/ui-states";
import { useTRPC } from "@/utils/trpc";

const PARTIAL = "surface-panel p-4 sm:p-5";

export default function ExperimentDetailPage() {
  const params = useParams<{ id: string; eid: string }>();
  const projectId = params.id;
  const experimentId = params.eid;
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { canWrite } = useProject();

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editing, setEditing] = useState(false);

  const experiment = useQuery(
    trpc.experiments.get.queryOptions(
      { id: experimentId },
      {
        refetchInterval: (query) => {
          const value = query.state.data?.status;
          return value && ["completed", "failed", "cancelled"].includes(value) ? false : 2000;
        },
      },
    ),
  );
  const status = experiment.data?.status;
  const live = status === "running" || status === "cancelling";

  const progress = useQuery(
    trpc.experiments.progress.queryOptions(
      { id: experimentId },
      { refetchInterval: live ? 2000 : false },
    ),
  );
  const metrics = useQuery(
    trpc.experiments.metrics.queryOptions(
      { experimentId },
      { refetchInterval: live ? 5000 : false },
    ),
  );
  const results = useInfiniteQuery(
    trpc.experiments.results.infiniteQueryOptions(
      { experimentId, limit: 20 },
      {
        getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
        refetchInterval: live ? 5000 : false,
      },
    ),
  );

  const start = useMutation(trpc.experiments.start.mutationOptions());
  const cancel = useMutation(trpc.experiments.cancel.mutationOptions());
  const retryFailed = useMutation(trpc.experiments.retryFailed.mutationOptions());
  const remove = useMutation(trpc.experiments.delete.mutationOptions());
  const update = useMutation(trpc.experiments.update.mutationOptions());

  // final poll can land right after the last task; refresh once the run is terminal
  useEffect(() => {
    if (!status || !["completed", "failed", "cancelled"].includes(status)) {
      return;
    }

    void queryClient.invalidateQueries({
      queryKey: trpc.experiments.results.infiniteQueryKey({ experimentId, limit: 20 }),
    });
    void queryClient.invalidateQueries({
      queryKey: trpc.experiments.metrics.queryKey({ experimentId }),
    });
    void queryClient.invalidateQueries({
      queryKey: trpc.experiments.progress.queryKey({ id: experimentId }),
    });
  }, [status, queryClient, trpc, experimentId]);

  function refresh() {
    queryClient.invalidateQueries({
      queryKey: trpc.experiments.get.queryKey({ id: experimentId }),
    });
    queryClient.invalidateQueries({
      queryKey: trpc.experiments.progress.queryKey({ id: experimentId }),
    });
    queryClient.invalidateQueries({
      queryKey: trpc.experiments.metrics.queryKey({ experimentId }),
    });
    queryClient.invalidateQueries({
      queryKey: trpc.experiments.results.infiniteQueryKey({ experimentId, limit: 20 }),
    });
    queryClient.invalidateQueries({
      queryKey: trpc.experiments.list.queryKey({ projectId }),
    });
  }

  function handleStart() {
    start.mutate(
      { id: experimentId },
      {
        onSuccess: () => {
          toast.success("Experiment started");
          refresh();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  function handleCancel() {
    cancel.mutate(
      { id: experimentId },
      {
        onSuccess: () => {
          toast.success("Cancellation requested");
          refresh();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  function handleRetry() {
    retryFailed.mutate(
      { id: experimentId },
      {
        onSuccess: () => {
          toast.success("Failed tasks requeued");
          refresh();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  function handleSave(changes: {
    name?: string;
    concurrencyLimit?: number;
    timeoutMs?: number;
    maxRetries?: number;
  }) {
    update.mutate(
      { id: experimentId, ...changes },
      {
        onSuccess: () => {
          toast.success("Experiment updated");
          setEditing(false);
          refresh();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  function handleDelete() {
    remove.mutate(
      { id: experimentId },
      {
        onSuccess: () => {
          toast.success("Experiment deleted");
          queryClient.invalidateQueries({
            queryKey: trpc.experiments.list.queryKey({ projectId }),
          });
          router.push(`/p/${projectId}/experiments` as Route);
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  if (experiment.isLoading) {
    return <ListSkeleton rows={4} label="Loading experiment" />;
  }

  if (experiment.isError) {
    return (
      <QueryError
        title="We couldn’t load this experiment"
        error={experiment.error}
        onRetry={() => void experiment.refetch()}
        pending={experiment.isRefetching}
      />
    );
  }

  if (!experiment.data) {
    return (
      <EmptyState
        icon={FlaskConical}
        title="Experiment not found"
        description="It may have been deleted, or you may no longer have access to it."
        action={
          <Button
            nativeButton={false}
            render={<Link href={`/p/${projectId}/experiments` as Route} />}
          >
            <ArrowLeft data-icon="inline-start" />
            All experiments
          </Button>
        }
      />
    );
  }

  const data = experiment.data;
  const pageCounts = progress.data?.counts;
  const flatResults = results.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <section className="space-y-10">
      <div>
        <Link
          href={`/p/${projectId}/experiments` as Route}
          className="label-caps inline-flex items-center gap-2 text-muted-foreground transition-opacity hover:opacity-60"
        >
          <ArrowLeft className="size-3" aria-hidden />
          All experiments
        </Link>
        {editing ? (
          <div className="mt-4">
            <ExperimentSettingsForm
              initial={data}
              isDraft={data.status === "draft"}
              pending={update.isPending}
              onSave={handleSave}
              onCancel={() => setEditing(false)}
            />
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap items-start justify-between gap-6">
            <div>
              <div className="flex min-w-0 flex-wrap items-center gap-3">
                <h2 className="min-w-0 break-words font-display text-3xl font-semibold tracking-[-0.04em]">
                  {data.name}
                </h2>
                <StatusBadge status={data.status} />
              </div>
              <p className="mt-2 font-mono text-xs text-muted-foreground">
                {data.agentVersion
                  ? `agent ${data.agentVersion.agentName} v${data.agentVersion.version}`
                  : "agent —"}
                {data.datasetVersion
                  ? ` · dataset v${data.datasetVersion.version}`
                  : " · dataset —"}
              </p>
              <p className="mt-1 font-mono text-xs text-muted-foreground">
                created {new Date(data.createdAt).toLocaleString()}
                {data.startedAt ? ` · started ${new Date(data.startedAt).toLocaleString()}` : ""}
                {data.completedAt
                  ? ` · finished ${new Date(data.completedAt).toLocaleString()}`
                  : ""}
              </p>
              <p className="mt-2 font-mono text-xs text-muted-foreground">
                concurrency {data.concurrencyLimit} · timeout {data.timeoutMs}ms · retries{" "}
                {data.maxRetries}
              </p>
            </div>

            {canWrite ? (
              <div className="flex flex-wrap items-center gap-2">
                {data.status === "draft" ? (
                  <Button onClick={handleStart} disabled={start.isPending}>
                    {start.isPending ? "Starting..." : "Start"}
                  </Button>
                ) : null}
                {live ? (
                  <Button variant="outline" onClick={handleCancel} disabled={cancel.isPending}>
                    <Square data-icon="inline-start" />
                    {cancel.isPending ? "Cancelling..." : "Cancel"}
                  </Button>
                ) : null}
                {["failed", "completed", "cancelled", "running"].includes(data.status) &&
                (pageCounts?.failed ?? 0) > 0 ? (
                  <Button variant="outline" onClick={handleRetry} disabled={retryFailed.isPending}>
                    <RotateCcw data-icon="inline-start" />
                    Retry failed
                  </Button>
                ) : null}
                <Button variant="outline" onClick={() => setEditing(true)}>
                  <Pencil data-icon="inline-start" aria-hidden="true" />
                  Edit
                </Button>
                {confirmDelete ? (
                  <>
                    <Button
                      variant="destructive"
                      onClick={handleDelete}
                      disabled={remove.isPending}
                    >
                      {remove.isPending ? "Deleting..." : "Confirm delete"}
                    </Button>
                    <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                      Cancel
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Delete experiment"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 />
                  </Button>
                )}
              </div>
            ) : null}
          </div>
        )}
      </div>

      <div>
        <div className="flex items-baseline justify-between">
          <h3 className="font-display text-xl tracking-tight">Evaluators</h3>
          <p className="label-caps">{data.evaluators.length} attached</p>
        </div>
        {data.evaluators.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">No evaluators attached.</p>
        ) : (
          <ul className="mt-3 divide-y divide-foreground/10 border-y border-foreground/10">
            {data.evaluators.map((evaluator) => (
              <li
                key={evaluator.id}
                className="flex flex-wrap items-center justify-between gap-3 px-2 py-3"
              >
                <span className="text-sm">
                  {evaluator.evaluatorName}{" "}
                  <span className="font-mono text-xs text-muted-foreground">
                    v{evaluator.evaluatorVersion} · {evaluator.kind}
                  </span>
                </span>
                <span className="font-mono text-xs text-muted-foreground">
                  threshold {evaluator.threshold}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {progress.isError ? (
        <QueryError
          title="We couldn’t refresh task progress"
          error={progress.error}
          onRetry={() => void progress.refetch()}
          pending={progress.isRefetching}
        />
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className={PARTIAL}>
          <p className="label-caps">Tasks</p>
          <p className="mt-2 text-3xl font-medium tabular-nums">{progress.data?.total ?? 0}</p>
        </div>
        <div className={PARTIAL}>
          <p className="label-caps">Pending</p>
          <p className="mt-2 text-3xl font-medium tabular-nums">
            {(pageCounts?.pending ?? 0) + (pageCounts?.queued ?? 0)}
          </p>
        </div>
        <div className={PARTIAL}>
          <p className="label-caps">Active</p>
          <p className="mt-2 text-3xl font-medium tabular-nums">
            {(pageCounts?.running ?? 0) + (pageCounts?.evaluating ?? 0)}
          </p>
        </div>
        <div className={PARTIAL}>
          <p className="label-caps">Task pass rate</p>
          <p className="mt-2 text-3xl font-medium tabular-nums">
            {metrics.data?.passRate === null || metrics.data?.passRate === undefined
              ? "—"
              : `${Math.round(metrics.data.passRate * 100)}%`}
          </p>
        </div>
      </div>

      <div>
        <div className="flex items-baseline justify-between">
          <h3 className="font-display text-xl tracking-tight">Evaluator metrics</h3>
          <p className="label-caps">
            {metrics.data ? `${metrics.data.tasksEvaluated} scored` : "—"}
          </p>
        </div>
        {metrics.isError ? (
          <QueryError
            title="We couldn’t load evaluator metrics"
            error={metrics.error}
            onRetry={() => void metrics.refetch()}
            pending={metrics.isRefetching}
          />
        ) : metrics.data && metrics.data.evaluators.length > 0 ? (
          <div className="mt-4 overflow-x-auto border-y border-foreground/10">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-foreground/10">
                  <th scope="col" className="label-caps py-2 pr-4 font-normal">
                    Evaluator
                  </th>
                  <th scope="col" className="label-caps py-2 pr-4 font-normal">
                    Scored
                  </th>
                  <th scope="col" className="label-caps py-2 pr-4 font-normal">
                    Passed
                  </th>
                  <th scope="col" className="label-caps py-2 pr-4 font-normal">
                    Errors
                  </th>
                  <th scope="col" className="label-caps py-2 pr-4 font-normal">
                    Skipped
                  </th>
                  <th scope="col" className="label-caps py-2 font-normal">
                    Mean
                  </th>
                </tr>
              </thead>
              <tbody>
                {metrics.data.evaluators.map((evaluator) => (
                  <tr key={evaluator.evaluatorVersionId} className="border-b border-foreground/5">
                    <td className="py-2 pr-4 text-xs">
                      {evaluator.evaluatorName}{" "}
                      <span className="font-mono text-muted-foreground">
                        v{evaluator.version} · {evaluator.kind}
                      </span>
                    </td>
                    <td className="py-2 pr-4 tabular-nums">{evaluator.scored}</td>
                    <td className="py-2 pr-4 tabular-nums">{evaluator.passed}</td>
                    <td className="py-2 pr-4 tabular-nums">{evaluator.failed}</td>
                    <td className="py-2 pr-4 tabular-nums">{evaluator.skipped}</td>
                    <td className="py-2 tabular-nums">
                      {evaluator.meanScore === null ? "—" : evaluator.meanScore.toFixed(3)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">No scores yet.</p>
        )}
      </div>

      <div>
        <div className="flex items-baseline justify-between">
          <h3 className="font-display text-xl tracking-tight">Results</h3>
          <p className="label-caps">{flatResults.length} loaded</p>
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
        ) : flatResults.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            No task results yet. Start the experiment to generate scored cases.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-foreground/10 border-y border-foreground/10">
            {flatResults.map((task) => (
              <li key={task.id} className="px-2 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs">{task.externalId}</span>
                    <StatusBadge status={task.status} />
                    <span className="font-mono text-xs text-muted-foreground">
                      {task.passed === null ? "unscored" : task.passed ? "passed" : "failed"}
                    </span>
                  </div>
                  <span className="font-mono text-xs text-muted-foreground">
                    attempts {task.attemptCount}
                  </span>
                </div>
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
              </li>
            ))}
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
    </section>
  );
}
