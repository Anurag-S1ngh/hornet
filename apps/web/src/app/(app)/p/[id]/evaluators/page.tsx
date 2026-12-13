"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, ListChecks, Plus, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDelete } from "@/components/confirm-delete";
import { EditButton, EditDetailsForm } from "@/components/edit-details";
import { EvaluatorVersionForm } from "@/components/evaluator-version-form";
import { useProject } from "@/components/project-context";
import { EmptyState, ListSkeleton, QueryError, SectionHeading } from "@/components/ui-states";
import { deleteErrorMessage } from "@/lib/error-messages";
import { KIND_INFO, summarizeConfig } from "@/lib/evaluator-config";
import { formatDate, formatDateTime } from "@/lib/format";
import { useListFilter, ListFilter } from "@/components/list-filter";
import { useTRPC } from "@/utils/trpc";

function EvaluatorRow({
  evaluator,
  latest,
  canWrite,
  onDelete,
  deletePending,
}: {
  evaluator: { id: string; name: string; createdAt: string };
  latest: { version: number; kind: string; config: Record<string, unknown> } | null;
  canWrite: boolean;
  onDelete: (id: string) => void;
  deletePending: boolean;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [showVersionForm, setShowVersionForm] = useState(false);
  const versions = useQuery(
    trpc.evaluators.listVersions.queryOptions({ evaluatorId: evaluator.id }, { enabled: expanded }),
  );
  const createVersion = useMutation(trpc.evaluators.createVersion.mutationOptions());
  const updateEvaluator = useMutation(trpc.evaluators.update.mutationOptions());

  function handleSave(changes: { name?: string }) {
    updateEvaluator.mutate(
      { id: evaluator.id, name: changes.name },
      {
        onSuccess: () => {
          toast.success("Evaluator updated");
          setEditing(false);
          queryClient.invalidateQueries({ queryKey: trpc.evaluators.list.queryKey() });
          queryClient.invalidateQueries({
            queryKey: trpc.evaluators.listProjectVersions.queryKey(),
          });
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  function handleCreateVersion(kind: string, config: Record<string, unknown>) {
    createVersion.mutate(
      { evaluatorId: evaluator.id, kind, config },
      {
        onSuccess: (created) => {
          toast.success(`Version ${created.version} created`);
          setShowVersionForm(false);
          queryClient.invalidateQueries({
            queryKey: trpc.evaluators.listVersions.queryKey({ evaluatorId: evaluator.id }),
          });
          queryClient.invalidateQueries({
            queryKey: trpc.evaluators.listProjectVersions.queryKey(),
          });
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  const sortedVersions = [...(versions.data ?? [])].sort((a, b) => b.version - a.version);
  const newest = sortedVersions[0] ?? latest;

  return (
    <li className="surface-panel p-4 sm:p-5">
      {editing ? (
        <EditDetailsForm
          id={`evaluator-edit-${evaluator.id}`}
          initial={{ name: evaluator.name }}
          withDescription={false}
          pending={updateEvaluator.isPending}
          onSave={handleSave}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="break-words font-display text-xl tracking-tight">{evaluator.name}</p>
            <p className="mt-1 truncate text-sm text-muted-foreground">
              {latest ? (
                <>
                  <span className="text-foreground/80">
                    {KIND_INFO[latest.kind]?.label ?? latest.kind}
                  </span>
                  {" · "}
                  {summarizeConfig(latest.kind, latest.config)}
                  <span className="ml-1.5 font-mono text-xs">v{latest.version}</span>
                </>
              ) : (
                "No versions yet: add one to use it in experiments"
              )}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <span className="hidden font-mono text-xs text-muted-foreground sm:block">
              {formatDate(evaluator.createdAt)}
            </span>
            <Button
              variant="outline"
              size="sm"
              aria-expanded={expanded}
              onClick={() => setExpanded((open) => !open)}
            >
              {expanded ? (
                <ChevronUp data-icon="inline-start" />
              ) : (
                <ChevronDown data-icon="inline-start" />
              )}
              Versions
            </Button>
            {canWrite ? (
              <>
                <EditButton name={evaluator.name} onClick={() => setEditing(true)} />
                <ConfirmDelete
                  name={evaluator.name}
                  onConfirm={() => onDelete(evaluator.id)}
                  pending={deletePending}
                />
              </>
            ) : null}
          </div>
        </div>
      )}

      {expanded ? (
        <div className="mt-5 space-y-4 rounded-md border border-foreground/10 bg-muted/25 p-4">
          <div className="flex items-center justify-between">
            <p className="label-caps">Versions</p>
            {canWrite ? (
              <Button
                size="sm"
                variant={showVersionForm ? "outline" : "default"}
                onClick={() => setShowVersionForm((open) => !open)}
              >
                {showVersionForm ? (
                  <X data-icon="inline-start" />
                ) : (
                  <Plus data-icon="inline-start" />
                )}
                {showVersionForm ? "Close" : "New version"}
              </Button>
            ) : null}
          </div>

          {versions.isLoading ? (
            <div
              className="h-12 animate-pulse bg-muted"
              aria-busy="true"
              aria-label="Loading versions"
            />
          ) : versions.isError ? (
            <QueryError
              title="We couldn’t load versions"
              error={versions.error}
              onRetry={() => void versions.refetch()}
              pending={versions.isRefetching}
            />
          ) : (versions.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No versions yet. Add a scoring strategy to use this evaluator in an experiment.
            </p>
          ) : (
            <ul className="space-y-2">
              {sortedVersions.map((version, index) => (
                <li key={version.id} className="rounded-md border border-border bg-background p-3">
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="font-mono text-sm">v{version.version}</span>
                      <span className="text-sm font-medium">
                        {KIND_INFO[version.kind]?.label ?? version.kind}
                      </span>
                      {index === 0 ? (
                        <span className="rounded-sm bg-muted px-1.5 py-0.5 text-[0.625rem] text-muted-foreground uppercase">
                          latest
                        </span>
                      ) : null}
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(version.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm break-words text-muted-foreground">
                    {summarizeConfig(version.kind, version.config)}
                  </p>
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
                      Config
                    </summary>
                    <pre className="mt-1.5 max-h-40 overflow-auto rounded-md bg-muted/40 p-2 font-mono text-xs break-all whitespace-pre-wrap text-muted-foreground">
                      {JSON.stringify(version.config, null, 2)}
                    </pre>
                  </details>
                </li>
              ))}
            </ul>
          )}

          {showVersionForm && canWrite && !versions.isLoading ? (
            <EvaluatorVersionForm
              evaluatorId={evaluator.id}
              latest={
                newest
                  ? { version: newest.version, kind: newest.kind, config: newest.config }
                  : null
              }
              pending={createVersion.isPending}
              onCreate={handleCreateVersion}
              onCancel={() => setShowVersionForm(false)}
            />
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export default function EvaluatorsPage() {
  const { project, canWrite } = useProject();
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");

  const evaluators = useQuery(trpc.evaluators.list.queryOptions({ projectId: project.id }));
  const projectVersions = useQuery(
    trpc.evaluators.listProjectVersions.queryOptions({ projectId: project.id }),
  );
  const latestByEvaluator = new Map<
    string,
    { version: number; kind: string; config: Record<string, unknown> }
  >();
  for (const version of projectVersions.data ?? []) {
    const current = latestByEvaluator.get(version.evaluatorId);
    if (!current || version.version > current.version)
      latestByEvaluator.set(version.evaluatorId, version);
  }
  const createEvaluator = useMutation(trpc.evaluators.create.mutationOptions());
  const deleteEvaluator = useMutation(trpc.evaluators.delete.mutationOptions());

  const items = evaluators.data ?? [];
  const filter = useListFilter(items, (evaluator) => evaluator.name);

  function refresh() {
    queryClient.invalidateQueries({
      queryKey: trpc.evaluators.list.queryKey({ projectId: project.id }),
    });
  }

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createEvaluator.mutate(
      { projectId: project.id, name: name.trim() },
      {
        onSuccess: () => {
          toast.success("Evaluator created");
          setName("");
          setShowForm(false);
          refresh();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  function handleDelete(id: string) {
    deleteEvaluator.mutate(
      { id },
      {
        onSuccess: () => {
          toast.success("Evaluator deleted");
          refresh();
        },
        onError: (error) => toast.error(deleteErrorMessage(error, "evaluator")),
      },
    );
  }

  return (
    <section aria-labelledby="evaluators-title">
      <SectionHeading
        id="evaluators-title"
        title="Evaluators"
        description="Score agent output with versioned rules. Each version pins a kind and config so historical runs stay reproducible."
        count={evaluators.data ? items.length : undefined}
        action={
          canWrite ? (
            <Button
              variant={showForm ? "outline" : "default"}
              onClick={() => setShowForm((open) => !open)}
              aria-expanded={showForm}
              aria-controls="evaluator-create-form"
            >
              {showForm ? <X data-icon="inline-start" /> : <Plus data-icon="inline-start" />}
              {showForm ? "Close form" : "New evaluator"}
            </Button>
          ) : null
        }
      />

      {showForm && canWrite ? (
        <form
          id="evaluator-create-form"
          onSubmit={handleCreate}
          className="form-panel mt-6 grid gap-5 p-5 sm:grid-cols-[1fr_auto] sm:items-end sm:p-6"
        >
          <div className="space-y-2">
            <Label htmlFor="evaluator-name">Name</Label>
            <Input
              id="evaluator-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Answer quality"
              minLength={2}
              maxLength={80}
              required
            />
          </div>
          <Button type="submit" disabled={createEvaluator.isPending}>
            {createEvaluator.isPending ? "Creating…" : "Create"}
          </Button>
        </form>
      ) : null}

      {evaluators.isLoading ? (
        <ListSkeleton label="Loading evaluators" />
      ) : evaluators.isError ? (
        <QueryError
          error={evaluators.error}
          onRetry={() => void evaluators.refetch()}
          pending={evaluators.isRefetching}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          title="Define what good looks like"
          description="Create an evaluator, then add a scoring version using exact match, keywords, JSON schema, an LLM judge, or custom HTTP."
          action={
            canWrite ? (
              <Button onClick={() => setShowForm(true)}>
                <Plus data-icon="inline-start" />
                New evaluator
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {filter.enabled ? (
            <ListFilter
              label="Search evaluators"
              query={filter.query}
              onChange={filter.setQuery}
              shown={filter.filtered.length}
              total={items.length}
            />
          ) : null}
          <ul className="mt-6 space-y-3">
            {filter.filtered.map((evaluator) => (
              <EvaluatorRow
                key={evaluator.id}
                evaluator={evaluator}
                latest={latestByEvaluator.get(evaluator.id) ?? null}
                canWrite={canWrite}
                onDelete={handleDelete}
                deletePending={deleteEvaluator.isPending}
              />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
