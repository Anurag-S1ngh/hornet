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
import { JsonEditor, parseJson } from "@/components/json-editor";
import { useProject } from "@/components/project-context";
import { EmptyState, ListSkeleton, QueryError, SectionHeading } from "@/components/ui-states";
import { deleteErrorMessage } from "@/lib/error-messages";
import { useListFilter, ListFilter } from "@/components/list-filter";
import { useTRPC } from "@/utils/trpc";

const CONFIG_TEMPLATES: Record<string, unknown> = {
  exact_match: {},
  contains: { value: "" },
  keywords: { values: ["required phrase"] },
  json_schema: { schema: { type: "object", properties: {} } },
  llm_judge: { prompt: "Rate the output from 0 to 1 and explain briefly." },
  custom_http: { endpoint: "https://evals.example.com/score" },
};

const KIND_HINTS: Record<string, string> = {
  llm_judge:
    "Scored by the model configured on the worker (LLM_JUDGE_BASE_URL and LLM_JUDGE_MODEL; any OpenAI-compatible API, including a local Ollama). Without one, results show as failed. Optional: model, scale (0-1 or 0-100), timeoutMs.",
  custom_http:
    "POSTs each output to your endpoint. To send a bearer token, set authEnv to a worker variable named HORNET_EVAL_SECRET_… .",
};

function templateFor(kind: string) {
  return JSON.stringify(CONFIG_TEMPLATES[kind] ?? {}, null, 2);
}

function EvaluatorRow({
  evaluator,
  canWrite,
  onDelete,
  deletePending,
}: {
  evaluator: { id: string; name: string; createdAt: string };
  canWrite: boolean;
  onDelete: (id: string) => void;
  deletePending: boolean;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [showVersionForm, setShowVersionForm] = useState(false);
  const [kind, setKind] = useState("");
  const [config, setConfig] = useState(templateFor(""));

  const kinds = useQuery(trpc.evaluatorKinds.list.queryOptions());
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

  const activeKinds = (kinds.data ?? []).filter((entry) => entry.isActive);

  function handleCreateVersion(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseJson(config);
    if (
      !parsed.ok ||
      typeof parsed.value !== "object" ||
      parsed.value === null ||
      Array.isArray(parsed.value)
    ) {
      toast.error("Config must be a JSON object");
      return;
    }
    if (!kind) {
      toast.error("Choose an evaluator kind");
      return;
    }
    if (kind === "keywords") {
      const values = (parsed.value as { values?: unknown }).values;
      if (
        !Array.isArray(values) ||
        values.length === 0 ||
        values.some((value) => typeof value !== "string" || !value.trim())
      ) {
        toast.error("Keywords requires at least one non-empty string in values");
        return;
      }
    }

    createVersion.mutate(
      { evaluatorId: evaluator.id, kind, config: parsed.value as Record<string, unknown> },
      {
        onSuccess: () => {
          toast.success("Version created");
          setShowVersionForm(false);
          queryClient.invalidateQueries({
            queryKey: trpc.evaluators.listVersions.queryKey({ evaluatorId: evaluator.id }),
          });
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  return (
    <li className="rounded-lg border border-foreground/8 bg-card p-4 sm:p-5">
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
              Configurable scoring strategy
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <span className="hidden font-mono text-xs text-muted-foreground sm:block">
              {new Date(evaluator.createdAt).toLocaleDateString(undefined, {
                year: "numeric",
                month: "short",
                day: "numeric",
              })}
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
                <Plus data-icon="inline-start" />
                {showVersionForm ? "Cancel" : "New version"}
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
            <ul className="divide-y divide-foreground/10 border-y border-foreground/10">
              {(versions.data ?? []).map((version) => (
                <li key={version.id} className="py-3">
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-mono text-sm">
                      v{version.version} · {version.kind}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {new Date(version.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-all font-mono text-xs text-muted-foreground">
                    {JSON.stringify(version.config, null, 2)}
                  </pre>
                </li>
              ))}
            </ul>
          )}

          {showVersionForm && canWrite ? (
            <form onSubmit={handleCreateVersion} className="space-y-3">
              <div className="space-y-2">
                <Label htmlFor={`evaluator-kind-${evaluator.id}`}>Kind</Label>
                <select
                  id={`evaluator-kind-${evaluator.id}`}
                  value={kind}
                  onChange={(event) => {
                    setKind(event.target.value);
                    setConfig(templateFor(event.target.value));
                  }}
                  className="h-9 w-full border border-foreground/15 bg-background px-3 text-sm"
                  required
                >
                  <option value="">Select a kind</option>
                  {activeKinds.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.label} ({entry.id})
                    </option>
                  ))}
                </select>
              </div>
              <JsonEditor
                id={`evaluator-config-${evaluator.id}`}
                label="Config (JSON)"
                value={config}
                onChange={setConfig}
                hint={KIND_HINTS[kind] ?? "Validated against the kind schema when saved."}
              />
              <div className="flex justify-end">
                <Button
                  type="submit"
                  disabled={createVersion.isPending || !kind || !parseJson(config).ok}
                >
                  {createVersion.isPending ? "Creating..." : "Create version"}
                </Button>
              </div>
            </form>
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
            {createEvaluator.isPending ? "Creating..." : "Create"}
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
