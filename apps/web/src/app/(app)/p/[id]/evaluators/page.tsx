"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { JsonEditor, parseJson } from "@/components/json-editor";
import { useProject } from "@/components/project-context";
import { useTRPC } from "@/utils/trpc";

const CONFIG_TEMPLATES: Record<string, unknown> = {
  exact_match: {},
  contains: { value: "" },
  keywords: { values: [] },
  json_schema: { schema: { type: "object", properties: {} } },
  llm_judge: { prompt: "Rate the output from 0 to 1 and explain briefly." },
  custom_http: { endpoint: "https://evals.example.com/score" },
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
  const [showVersionForm, setShowVersionForm] = useState(false);
  const [kind, setKind] = useState("");
  const [config, setConfig] = useState(templateFor(""));

  const kinds = useQuery(trpc.evaluatorKinds.list.queryOptions());
  const versions = useQuery(
    trpc.evaluators.listVersions.queryOptions({ evaluatorId: evaluator.id }, { enabled: expanded }),
  );
  const createVersion = useMutation(trpc.evaluators.createVersion.mutationOptions());

  const activeKinds = (kinds.data ?? []).filter((entry) => entry.isActive);

  function handleCreateVersion(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseJson(config);
    if (!parsed.ok || typeof parsed.value !== "object" || parsed.value === null) {
      toast.error("Config must be a JSON object");
      return;
    }
    if (!kind) {
      toast.error("Choose an evaluator kind");
      return;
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
    <li className="px-2 py-5">
      <div className="flex items-center justify-between gap-6">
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
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Delete ${evaluator.name}`}
              onClick={() => onDelete(evaluator.id)}
              disabled={deletePending}
            >
              <Trash2 />
            </Button>
          ) : null}
        </div>
      </div>

      {expanded ? (
        <div className="mt-4 space-y-4 border border-foreground/10 bg-muted/30 p-4">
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
          ) : (versions.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No versions yet.</p>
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
                hint="Validated against the kind schema when saved."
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

  function refresh() {
    queryClient.invalidateQueries({
      queryKey: trpc.evaluators.list.queryKey({ projectId: project.id }),
    });
  }

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createEvaluator.mutate(
      { projectId: project.id, name },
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
        onError: (error) => toast.error(error.message),
      },
    );
  }

  return (
    <section>
      <div className="flex items-baseline justify-between">
        <h2 className="font-display text-2xl tracking-tight">Evaluators</h2>
        <div className="flex items-center gap-4">
          <p className="label-caps">{items.length} total</p>
          {canWrite ? (
            <Button
              size="sm"
              variant={showForm ? "outline" : "default"}
              onClick={() => setShowForm((open) => !open)}
            >
              <Plus data-icon="inline-start" />
              {showForm ? "Cancel" : "New evaluator"}
            </Button>
          ) : null}
        </div>
      </div>

      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
        Evaluators score agent output. Each version pins a kind and its config, so experiments stay
        reproducible.
      </p>

      {showForm && canWrite ? (
        <form
          onSubmit={handleCreate}
          className="mt-6 grid gap-4 border border-foreground/10 bg-card p-6 sm:grid-cols-[1fr_auto] sm:items-end"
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
        <div className="mt-6 space-y-3" aria-busy="true" aria-label="Loading evaluators">
          {[0, 1].map((row) => (
            <div key={row} className="h-16 animate-pulse bg-muted" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="mt-6 border border-foreground/10 bg-card px-6 py-14 text-center">
          <h3 className="font-display text-2xl tracking-tight">No evaluators yet</h3>
          <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
            Create an evaluator, then add a version with a scoring strategy.
          </p>
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-foreground/10 border-y border-foreground/10">
          {items.map((evaluator) => (
            <EvaluatorRow
              key={evaluator.id}
              evaluator={evaluator}
              canWrite={canWrite}
              onDelete={handleDelete}
              deletePending={deleteEvaluator.isPending}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
