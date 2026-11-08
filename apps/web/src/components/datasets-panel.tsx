"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { Textarea } from "@hornet/ui/components/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { useTRPC } from "@/utils/trpc";

const EXAMPLE_ITEMS = `[
  {
    "externalId": "case_001",
    "input": { "question": "Where is my order?" },
    "expected": { "intent": "order_tracking" },
    "metadata": { "category": "support" }
  }
]`;

type DatasetItem = {
  externalId: string;
  input: unknown;
  expected?: unknown;
  metadata?: Record<string, unknown>;
};

function parseItems(raw: string): DatasetItem[] | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return null;
    }

    const valid = parsed.every(
      (item) =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as { externalId?: unknown }).externalId === "string" &&
        (item as { externalId: string }).externalId.trim().length > 0 &&
        "input" in item,
    );

    return valid
      ? parsed.map((item) => {
          const value = item as DatasetItem & { metadata?: Record<string, unknown> };
          return {
            externalId: value.externalId,
            input: value.input,
            expected: value.expected,
            metadata: value.metadata,
          };
        })
      : null;
  } catch {
    return null;
  }
}

export function DatasetsPanel({ projectId, canWrite }: { projectId: string; canWrite: boolean }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [versionFor, setVersionFor] = useState<string | null>(null);
  const [items, setItems] = useState(EXAMPLE_ITEMS);

  const datasets = useQuery(trpc.datasets.list.queryOptions({ projectId }));
  const createDataset = useMutation(trpc.datasets.create.mutationOptions());
  const deleteDataset = useMutation(trpc.datasets.delete.mutationOptions());
  const createVersion = useMutation(trpc.datasets.createVersion.mutationOptions());

  const itemsList = datasets.data ?? [];

  function refresh() {
    queryClient.invalidateQueries({ queryKey: trpc.datasets.list.queryKey({ projectId }) });
  }

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createDataset.mutate(
      { projectId, name, description: description || null },
      {
        onSuccess: () => {
          toast.success("Dataset created");
          setName("");
          setDescription("");
          setShowForm(false);
          refresh();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  function handleDelete(datasetId: string) {
    deleteDataset.mutate(
      { id: datasetId },
      {
        onSuccess: () => {
          toast.success("Dataset deleted");
          refresh();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  function handleVersion(event: React.FormEvent<HTMLFormElement>, datasetId: string) {
    event.preventDefault();
    const parsed = parseItems(items);

    if (!parsed) {
      toast.error("Items must be a non-empty JSON array with externalId and input");
      return;
    }

    createVersion.mutate(
      { datasetId, items: parsed },
      {
        onSuccess: (version) => {
          toast.success(`Version ${version.version} created`);
          setVersionFor(null);
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  return (
    <section>
      <div className="flex items-baseline justify-between">
        <h2 className="font-display text-2xl tracking-tight">Datasets</h2>
        <div className="flex items-center gap-4">
          <p className="label-caps">{itemsList.length} total</p>
          {canWrite ? (
            <Button
              size="sm"
              variant={showForm ? "outline" : "default"}
              onClick={() => setShowForm((open) => !open)}
            >
              <Plus data-icon="inline-start" />
              {showForm ? "Cancel" : "New dataset"}
            </Button>
          ) : null}
        </div>
      </div>

      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
        Datasets are immutable test cases. Creating a version snapshots the items so experiments
        stay reproducible.
      </p>

      {showForm && canWrite ? (
        <form
          onSubmit={handleCreate}
          className="mt-6 grid gap-4 border border-foreground/10 bg-card p-6 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end"
        >
          <div className="space-y-2">
            <Label htmlFor="dataset-name">Name</Label>
            <Input
              id="dataset-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Support regression"
              minLength={2}
              maxLength={80}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dataset-description">Description</Label>
            <Input
              id="dataset-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Optional"
              maxLength={500}
            />
          </div>
          <Button type="submit" disabled={createDataset.isPending}>
            {createDataset.isPending ? "Creating..." : "Create"}
          </Button>
        </form>
      ) : null}

      {datasets.isLoading ? (
        <div className="mt-6 space-y-3" aria-busy="true" aria-label="Loading datasets">
          {[0, 1].map((row) => (
            <div key={row} className="h-16 animate-pulse bg-muted" />
          ))}
        </div>
      ) : itemsList.length === 0 ? (
        <div className="mt-6 border border-foreground/10 bg-card px-6 py-14 text-center">
          <h3 className="font-display text-2xl tracking-tight">No datasets yet</h3>
          <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
            Upload test cases as JSON to evaluate agent behavior.
          </p>
          {canWrite ? (
            <Button className="mt-6" onClick={() => setShowForm(true)}>
              <Plus data-icon="inline-start" />
              New dataset
            </Button>
          ) : null}
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-foreground/10 border-y border-foreground/10">
          {itemsList.map((dataset) => (
            <li key={dataset.id} className="px-2 py-5">
              <div className="flex items-center justify-between gap-6">
                <div className="min-w-0">
                  <p className="truncate font-display text-xl tracking-tight">{dataset.name}</p>
                  <p className="mt-1 truncate text-sm text-muted-foreground">
                    {dataset.description ?? "No description"}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="hidden font-mono text-xs text-muted-foreground sm:block">
                    {new Date(dataset.createdAt).toLocaleDateString(undefined, {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    })}
                  </span>
                  {canWrite ? (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        aria-expanded={versionFor === dataset.id}
                        onClick={() =>
                          setVersionFor((current) => (current === dataset.id ? null : dataset.id))
                        }
                      >
                        {versionFor === dataset.id ? (
                          <ChevronUp data-icon="inline-start" />
                        ) : (
                          <ChevronDown data-icon="inline-start" />
                        )}
                        New version
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Delete ${dataset.name}`}
                        onClick={() => handleDelete(dataset.id)}
                        disabled={deleteDataset.isPending}
                      >
                        <Trash2 />
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>

              {versionFor === dataset.id ? (
                <form
                  onSubmit={(event) => handleVersion(event, dataset.id)}
                  className="mt-4 grid gap-3 border border-foreground/10 bg-muted/30 p-4"
                >
                  <div className="flex items-center justify-between">
                    <Label htmlFor={`items-${dataset.id}`}>Items (JSON array)</Label>
                    <span className="font-mono text-xs text-muted-foreground">
                      {(() => {
                        const parsed = parseItems(items);
                        return parsed ? `${parsed.length} valid item(s)` : "invalid JSON";
                      })()}
                    </span>
                  </div>
                  <Textarea
                    id={`items-${dataset.id}`}
                    value={items}
                    onChange={(event) => setItems(event.target.value)}
                    rows={10}
                    spellCheck={false}
                    className="font-mono text-xs"
                  />
                  <div className="flex justify-end">
                    <Button type="submit" disabled={createVersion.isPending}>
                      {createVersion.isPending ? "Snapshotting..." : "Create version"}
                    </Button>
                  </div>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
