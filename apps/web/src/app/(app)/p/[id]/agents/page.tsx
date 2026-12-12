"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, ChevronDown, ChevronUp, Plus, X } from "lucide-react";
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
  const [editing, setEditing] = useState(false);
  const [showVersionForm, setShowVersionForm] = useState(false);
  const [config, setConfig] = useState(EXAMPLE_CONFIG);

  const versions = useQuery(
    trpc.agents.listVersions.queryOptions({ agentId: agent.id }, { enabled: expanded }),
  );
  const createVersion = useMutation(trpc.agents.createVersion.mutationOptions());
  const updateAgent = useMutation(trpc.agents.update.mutationOptions());

  function handleSave(changes: { name?: string; description?: string | null }) {
    updateAgent.mutate(
      { id: agent.id, ...changes },
      {
        onSuccess: () => {
          toast.success("Agent updated");
          setEditing(false);
          queryClient.invalidateQueries({ queryKey: trpc.agents.list.queryKey() });
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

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
    const endpoint = (parsed.value as { endpoint?: unknown }).endpoint;
    if (typeof endpoint !== "string" || !/^https?:\/\/[^\s]+$/i.test(endpoint)) {
      toast.error('Config needs an "endpoint" with an http:// or https:// URL');
      return;
    }

    createVersion.mutate(
      { agentId: agent.id, config: parsed.value as { endpoint: string } & Record<string, unknown> },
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
    <li className="rounded-lg border border-foreground/8 bg-card p-4 sm:p-5">
      {editing ? (
        <EditDetailsForm
          id={`agent-edit-${agent.id}`}
          initial={agent}
          pending={updateAgent.isPending}
          onSave={handleSave}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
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
              <>
                <EditButton name={agent.name} onClick={() => setEditing(true)} />
                <ConfirmDelete
                  name={agent.name}
                  onConfirm={() => onDelete(agent.id)}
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
              No versions yet. Create the first version to use this agent in an experiment.
            </p>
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
  const filter = useListFilter(items, (agent) => agent.name);

  function refresh() {
    queryClient.invalidateQueries({
      queryKey: trpc.agents.list.queryKey({ projectId: project.id }),
    });
  }

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createAgent.mutate(
      { projectId: project.id, name: name.trim(), description: description.trim() || null },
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
        onError: (error) => toast.error(deleteErrorMessage(error, "agent")),
      },
    );
  }

  return (
    <section aria-labelledby="agents-title">
      <SectionHeading
        id="agents-title"
        title="Agents"
        description="Version HTTP agent endpoints by config. Create a new version whenever the endpoint or execution settings change."
        count={agents.data ? items.length : undefined}
        action={
          canWrite ? (
            <Button
              variant={showForm ? "outline" : "default"}
              onClick={() => setShowForm((open) => !open)}
              aria-expanded={showForm}
              aria-controls="agent-create-form"
            >
              {showForm ? <X data-icon="inline-start" /> : <Plus data-icon="inline-start" />}
              {showForm ? "Close form" : "New agent"}
            </Button>
          ) : null
        }
      />

      {showForm && canWrite ? (
        <form
          id="agent-create-form"
          onSubmit={handleCreate}
          className="form-panel mt-6 grid gap-5 p-5 sm:p-6 lg:grid-cols-[1fr_1.4fr_auto] lg:items-end"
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
        <ListSkeleton label="Loading agents" />
      ) : agents.isError ? (
        <QueryError
          error={agents.error}
          onRetry={() => void agents.refetch()}
          pending={agents.isRefetching}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Bot}
          title="Connect your first agent"
          description="Create an agent, then version its HTTP endpoint and execution config before running an experiment."
          action={
            canWrite ? (
              <Button onClick={() => setShowForm(true)}>
                <Plus data-icon="inline-start" />
                New agent
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {filter.enabled ? (
            <ListFilter
              label="Search agents"
              query={filter.query}
              onChange={filter.setQuery}
              shown={filter.filtered.length}
              total={items.length}
            />
          ) : null}
          <ul className="mt-6 space-y-3">
            {filter.filtered.map((agent) => (
              <AgentRow
                key={agent.id}
                agent={agent}
                canWrite={canWrite}
                onDelete={handleDelete}
                deletePending={deleteAgent.isPending}
              />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
