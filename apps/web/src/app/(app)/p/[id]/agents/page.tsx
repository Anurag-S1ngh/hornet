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

const EXAMPLE_CONFIG = JSON.stringify(
  { endpoint: "https://agents.example.com/run", headers: {} },
  null,
  2,
);

function AgentRow({
  agent,
  canWrite,
  onDelete,
  deletePending,
}: {
  agent: { id: string; name: string; description: string | null; createdAt: string };
  canWrite: boolean;
  onDelete: (id: string) => void;
  deletePending: boolean;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(false);
  const [showVersionForm, setShowVersionForm] = useState(false);
  const [config, setConfig] = useState(EXAMPLE_CONFIG);

  const versions = useQuery(
    trpc.agents.listVersions.queryOptions({ agentId: agent.id }, { enabled: expanded }),
  );
  const createVersion = useMutation(trpc.agents.createVersion.mutationOptions());

  function handleCreateVersion(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseJson(config);
    if (!parsed.ok || typeof parsed.value !== "object" || parsed.value === null) {
      toast.error("Config must be a JSON object");
      return;
    }

    createVersion.mutate(
      { agentId: agent.id, config: parsed.value as Record<string, unknown> },
      {
        onSuccess: () => {
          toast.success("Version created");
          setShowVersionForm(false);
          queryClient.invalidateQueries({
            queryKey: trpc.agents.listVersions.queryKey({ agentId: agent.id }),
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
          <p className="break-words font-display text-xl tracking-tight">{agent.name}</p>
          <p className="mt-1 truncate text-sm text-muted-foreground">
            {agent.description ?? "No description"}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="hidden font-mono text-xs text-muted-foreground sm:block">
            {new Date(agent.createdAt).toLocaleDateString(undefined, {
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
              aria-label={`Delete ${agent.name}`}
              onClick={() => onDelete(agent.id)}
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
                    <span className="font-mono text-sm">v{version.version}</span>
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
              <JsonEditor
                id={`agent-config-${agent.id}`}
                label="Config (JSON)"
                value={config}
                onChange={setConfig}
                hint="Execution requires an endpoint. Headers are optional."
              />
              <div className="flex justify-end">
                <Button type="submit" disabled={createVersion.isPending || !parseJson(config).ok}>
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

export default function AgentsPage() {
  const { project, canWrite } = useProject();
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  const agents = useQuery(trpc.agents.list.queryOptions({ projectId: project.id }));
  const createAgent = useMutation(trpc.agents.create.mutationOptions());
  const deleteAgent = useMutation(trpc.agents.delete.mutationOptions());

  const items = agents.data ?? [];

  function refresh() {
    queryClient.invalidateQueries({
      queryKey: trpc.agents.list.queryKey({ projectId: project.id }),
    });
  }

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createAgent.mutate(
      { projectId: project.id, name, description: description || null },
      {
        onSuccess: () => {
          toast.success("Agent created");
          setName("");
          setDescription("");
          setShowForm(false);
          refresh();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  function handleDelete(id: string) {
    deleteAgent.mutate(
      { id },
      {
        onSuccess: () => {
          toast.success("Agent deleted");
          refresh();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  return (
    <section>
      <div className="flex items-baseline justify-between">
        <h2 className="font-display text-2xl tracking-tight">Agents</h2>
        <div className="flex items-center gap-4">
          <p className="label-caps">{items.length} total</p>
          {canWrite ? (
            <Button
              size="sm"
              variant={showForm ? "outline" : "default"}
              onClick={() => setShowForm((open) => !open)}
            >
              <Plus data-icon="inline-start" />
              {showForm ? "Cancel" : "New agent"}
            </Button>
          ) : null}
        </div>
      </div>

      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
        Agents are HTTP endpoints versioned by config. Create a new version to change the endpoint
        or settings.
      </p>

      {showForm && canWrite ? (
        <form
          onSubmit={handleCreate}
          className="mt-6 grid gap-4 border border-foreground/10 bg-card p-6 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end"
        >
          <div className="space-y-2">
            <Label htmlFor="agent-name">Name</Label>
            <Input
              id="agent-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Support bot"
              minLength={2}
              maxLength={80}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="agent-description">Description</Label>
            <Input
              id="agent-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Optional"
              maxLength={500}
            />
          </div>
          <Button type="submit" disabled={createAgent.isPending}>
            {createAgent.isPending ? "Creating..." : "Create"}
          </Button>
        </form>
      ) : null}

      {agents.isLoading ? (
        <div className="mt-6 space-y-3" aria-busy="true" aria-label="Loading agents">
          {[0, 1].map((row) => (
            <div key={row} className="h-16 animate-pulse bg-muted" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="mt-6 border border-foreground/10 bg-card px-6 py-14 text-center">
          <h3 className="font-display text-2xl tracking-tight">No agents yet</h3>
          <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
            Add an agent endpoint and version it before creating experiments.
          </p>
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-foreground/10 border-y border-foreground/10">
          {items.map((agent) => (
            <AgentRow
              key={agent.id}
              agent={agent}
              canWrite={canWrite}
              onDelete={handleDelete}
              deletePending={deleteAgent.isPending}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
