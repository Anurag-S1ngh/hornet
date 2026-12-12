"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, KeyRound, Plus, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDelete } from "@/components/confirm-delete";
import { useProject } from "@/components/project-context";
import { EmptyState, ListSkeleton, QueryError, SectionHeading } from "@/components/ui-states";
import { useTRPC } from "@/utils/trpc";

const API_URL = (process.env.NEXT_PUBLIC_SERVER_URL ?? "").replace(/\/$/, "");

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          toast.error("Copy failed. Select the text and copy it manually.");
        }
      }}
    >
      {copied ? <Check data-icon="inline-start" /> : <Copy data-icon="inline-start" />}
      {copied ? "Copied" : label}
    </Button>
  );
}

export default function ApiKeysPage() {
  const { project, canWrite } = useProject();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<{ name: string; key: string } | null>(null);

  const keys = useQuery(trpc.apiKeys.list.queryOptions({ projectId: project.id }));
  const createKey = useMutation(trpc.apiKeys.create.mutationOptions());
  const revokeKey = useMutation(trpc.apiKeys.revoke.mutationOptions());
  const list = keys.data ?? [];

  function refresh() {
    void queryClient.invalidateQueries({
      queryKey: trpc.apiKeys.list.queryKey({ projectId: project.id }),
    });
  }

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createKey.mutate(
      { projectId: project.id, name: name.trim() },
      {
        onSuccess: (key) => {
          setCreated({ name: key.name, key: key.key });
          setName("");
          setShowForm(false);
          refresh();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  function handleRevoke(id: string) {
    revokeKey.mutate(
      { id },
      {
        onSuccess: () => {
          toast.success("Key revoked. Requests using it now fail.");
          refresh();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  const example = `curl -X POST ${API_URL}/trpc/experiments.start \\
  -H "Authorization: Bearer $HORNET_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"id":"<experiment-id>"}'`;

  return (
    <section aria-labelledby="api-keys-title" className="space-y-8">
      <SectionHeading
        id="api-keys-title"
        title="API keys"
        description="Let CI push agent and dataset versions, run experiments, and read results for this project. A key can’t see other projects or manage the workspace."
        count={keys.data ? list.length : undefined}
        action={
          canWrite ? (
            <Button
              variant={showForm ? "outline" : "default"}
              onClick={() => setShowForm((open) => !open)}
              aria-expanded={showForm}
              aria-controls="api-key-form"
            >
              {showForm ? <X data-icon="inline-start" /> : <Plus data-icon="inline-start" />}
              {showForm ? "Close form" : "New key"}
            </Button>
          ) : null
        }
      />

      {created ? (
        <div
          role="status"
          className="rounded-lg border border-brand/30 bg-brand/8 p-5 sm:p-6"
          aria-labelledby="created-key-title"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p id="created-key-title" className="font-medium">
                “{created.name}” created
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Copy it now. For security it is shown only once; if you lose it, revoke it and
                create another.
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setCreated(null)}>
              Done
            </Button>
          </div>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
            <code className="min-w-0 flex-1 break-all rounded-md border border-foreground/10 bg-background px-3 py-2.5 font-mono text-xs">
              {created.key}
            </code>
            <CopyButton value={created.key} label="Copy key" />
          </div>
        </div>
      ) : null}

      {showForm && canWrite ? (
        <form
          id="api-key-form"
          onSubmit={handleCreate}
          className="form-panel grid gap-5 p-5 sm:p-6 lg:grid-cols-[1fr_auto] lg:items-end"
        >
          <div className="space-y-2">
            <Label htmlFor="api-key-name">Name</Label>
            <Input
              id="api-key-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="GitHub Actions"
              minLength={2}
              maxLength={80}
              required
            />
          </div>
          <Button type="submit" disabled={createKey.isPending}>
            {createKey.isPending ? "Creating…" : "Create key"}
          </Button>
        </form>
      ) : null}

      {keys.isLoading ? (
        <ListSkeleton label="Loading API keys" />
      ) : keys.isError ? (
        <QueryError
          error={keys.error}
          onRetry={() => void keys.refetch()}
          pending={keys.isRefetching}
        />
      ) : list.length === 0 ? (
        <EmptyState
          icon={KeyRound}
          title="No API keys yet"
          description="Create a key to trigger experiments from CI and gate merges on the results."
          action={
            canWrite ? (
              <Button onClick={() => setShowForm(true)}>
                <Plus data-icon="inline-start" />
                New key
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="divide-y divide-foreground/8 rounded-lg border border-foreground/8 bg-card">
          {list.map((key) => (
            <li
              key={key.id}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{key.name}</p>
                <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                  {key.keyPrefix}… · created{" "}
                  {new Date(key.createdAt).toLocaleDateString(undefined, {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                  })}
                </p>
              </div>
              {canWrite ? (
                <ConfirmDelete
                  name={key.name}
                  label="Revoke"
                  onConfirm={() => handleRevoke(key.id)}
                  pending={revokeKey.isPending}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <div className="surface-panel space-y-3 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-lg tracking-tight">Use a key</h3>
          <CopyButton value={example} label="Copy example" />
        </div>
        <p className="text-sm leading-6 text-muted-foreground">
          Send the key as a bearer token to the tRPC API. Keys work for running and reading
          experiments, comparing runs, and pushing agent or dataset versions in this project.
        </p>
        <pre className="overflow-x-auto rounded-md border border-foreground/10 bg-background p-3 font-mono text-xs leading-5">
          {example}
        </pre>
      </div>
    </section>
  );
}
