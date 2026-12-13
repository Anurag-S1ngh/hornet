"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Database, History, Plus, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDelete } from "@/components/confirm-delete";
import { DatasetVersionEditor } from "@/components/dataset-version-editor";
import { DatasetVersions } from "@/components/dataset-versions";
import { EditButton, EditDetailsForm } from "@/components/edit-details";
import { EmptyState, ListSkeleton, QueryError, SectionHeading } from "@/components/ui-states";
import { deleteErrorMessage } from "@/lib/error-messages";
import { useListFilter, ListFilter } from "@/components/list-filter";
import type { DatasetItem } from "@/lib/dataset-items";
import { useTRPC } from "@/utils/trpc";
import { formatDate } from "@/lib/format";

export function DatasetsPanel({ projectId, canWrite }: { projectId: string; canWrite: boolean }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [versionFor, setVersionFor] = useState<string | null>(null);
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const datasets = useQuery(trpc.datasets.list.queryOptions({ projectId }));
  const createDataset = useMutation(trpc.datasets.create.mutationOptions());
  const deleteDataset = useMutation(trpc.datasets.delete.mutationOptions());
  const createVersion = useMutation(trpc.datasets.createVersion.mutationOptions());
  const updateDataset = useMutation(trpc.datasets.update.mutationOptions());
  const itemsList = datasets.data ?? [];
  const filter = useListFilter(itemsList, (dataset) => dataset.name);

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: trpc.datasets.list.queryKey({ projectId }) });
  }

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createDataset.mutate(
      { projectId, name: name.trim(), description: description.trim() || null },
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
        onError: (error) => toast.error(deleteErrorMessage(error, "dataset")),
      },
    );
  }

  function handleSave(datasetId: string, changes: { name?: string; description?: string | null }) {
    updateDataset.mutate(
      { id: datasetId, ...changes },
      {
        onSuccess: () => {
          toast.success("Dataset updated");
          setEditingId(null);
          refresh();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  function handleVersion(datasetId: string, items: DatasetItem[]) {
    createVersion.mutate(
      { datasetId, items },
      {
        onSuccess: (version) => {
          toast.success(`Version ${version.version} created`);
          setVersionFor(null);
          void queryClient.invalidateQueries({
            queryKey: trpc.datasets.listVersions.queryKey({ datasetId }),
          });
          refresh();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  return (
    <section aria-labelledby="datasets-title">
      <SectionHeading
        id="datasets-title"
        title="Datasets"
        description="Snapshot test cases into immutable versions so every experiment remains reproducible as your suite grows."
        count={datasets.data ? itemsList.length : undefined}
        action={
          canWrite ? (
            <Button
              variant={showForm ? "outline" : "default"}
              onClick={() => setShowForm((open) => !open)}
              aria-expanded={showForm}
              aria-controls="dataset-create-form"
            >
              {showForm ? <X data-icon="inline-start" /> : <Plus data-icon="inline-start" />}
              {showForm ? "Close form" : "New dataset"}
            </Button>
          ) : null
        }
      />

      {showForm && canWrite ? (
        <form
          id="dataset-create-form"
          onSubmit={handleCreate}
          className="form-panel mt-6 grid gap-5 p-5 sm:p-6 lg:grid-cols-[1fr_1.4fr_auto] lg:items-end"
        >
          <div className="space-y-2">
            <Label htmlFor="dataset-name">Dataset name</Label>
            <Input
              id="dataset-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Support regression"
              minLength={2}
              maxLength={80}
              autoFocus
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dataset-description">
              Description <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input
              id="dataset-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What behavior does this suite cover?"
              maxLength={500}
            />
          </div>
          <Button type="submit" disabled={createDataset.isPending || name.trim().length < 2}>
            {createDataset.isPending ? "Creating…" : "Create dataset"}
          </Button>
          {createDataset.error ? (
            <p role="alert" className="text-sm text-destructive lg:col-span-3">
              {createDataset.error.message}
            </p>
          ) : null}
        </form>
      ) : null}

      {datasets.isLoading ? (
        <ListSkeleton label="Loading datasets" />
      ) : datasets.isError ? (
        <QueryError
          error={datasets.error}
          onRetry={() => void datasets.refetch()}
          pending={datasets.isRefetching}
        />
      ) : itemsList.length === 0 ? (
        <EmptyState
          icon={Database}
          title="Build your test foundation"
          description="Create a dataset, then snapshot your JSON test cases into its first immutable version."
          action={
            canWrite ? (
              <Button onClick={() => setShowForm(true)}>
                <Plus data-icon="inline-start" />
                New dataset
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {filter.enabled ? (
            <ListFilter
              label="Search datasets"
              query={filter.query}
              onChange={filter.setQuery}
              shown={filter.filtered.length}
              total={itemsList.length}
            />
          ) : null}
          <ul className="mt-6 space-y-3">
            {filter.filtered.map((dataset) => (
              <li key={dataset.id} className="surface-panel p-4 sm:p-5">
                {editingId === dataset.id ? (
                  <EditDetailsForm
                    id={`dataset-edit-${dataset.id}`}
                    initial={dataset}
                    pending={updateDataset.isPending}
                    onSave={(changes) => handleSave(dataset.id, changes)}
                    onCancel={() => setEditingId(null)}
                  />
                ) : (
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-md bg-muted/60 text-muted-foreground">
                        <Database className="size-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="break-words font-display text-lg font-medium tracking-[-0.01em]">
                          {dataset.name}
                        </p>
                        <p className="mt-1 break-words text-sm leading-5 text-muted-foreground">
                          {dataset.description ?? "Versioned evaluation test cases."}
                        </p>
                        <p className="mt-2 font-mono text-[0.65rem] text-muted-foreground">
                          Created {formatDate(dataset.createdAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                      <Button
                        variant="outline"
                        size="sm"
                        aria-expanded={historyFor === dataset.id}
                        aria-controls={`versions-${dataset.id}`}
                        onClick={() =>
                          setHistoryFor((current) => (current === dataset.id ? null : dataset.id))
                        }
                      >
                        <History data-icon="inline-start" />
                        Versions
                      </Button>
                      {canWrite ? (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            aria-expanded={versionFor === dataset.id}
                            aria-controls={`version-form-${dataset.id}`}
                            onClick={() =>
                              setVersionFor((current) =>
                                current === dataset.id ? null : dataset.id,
                              )
                            }
                          >
                            {versionFor === dataset.id ? (
                              <X data-icon="inline-start" />
                            ) : (
                              <Plus data-icon="inline-start" />
                            )}
                            {versionFor === dataset.id ? "Close" : "New version"}
                          </Button>
                          <EditButton
                            name={dataset.name}
                            onClick={() => setEditingId(dataset.id)}
                          />
                          <ConfirmDelete
                            name={dataset.name}
                            onConfirm={() => handleDelete(dataset.id)}
                            pending={deleteDataset.isPending}
                          />
                        </>
                      ) : null}
                    </div>
                  </div>
                )}

                {historyFor === dataset.id ? (
                  <div
                    id={`versions-${dataset.id}`}
                    className="mt-5 space-y-3 rounded-md border border-foreground/10 bg-muted/25 p-4"
                  >
                    <p className="label-caps">Versions</p>
                    <DatasetVersions datasetId={dataset.id} />
                  </div>
                ) : null}

                {versionFor === dataset.id ? (
                  <DatasetVersionEditor
                    datasetId={dataset.id}
                    pending={createVersion.isPending}
                    onCreate={(items) => handleVersion(dataset.id, items)}
                    onCancel={() => setVersionFor(null)}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
