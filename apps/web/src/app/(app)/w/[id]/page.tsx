"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowUpRight, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { useTRPC } from "@/utils/trpc";

export default function WorkspacePage() {
  const params = useParams<{ id: string }>();
  const workspaceId = params.id;
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const workspace = useQuery(trpc.workspaces.get.queryOptions({ id: workspaceId }));
  const projects = useQuery(trpc.projects.list.queryOptions({ workspaceId }));

  const createProject = useMutation(trpc.projects.create.mutationOptions());
  const deleteProject = useMutation(trpc.projects.delete.mutationOptions());
  const deleteWorkspace = useMutation(trpc.workspaces.delete.mutationOptions());

  const canWrite = workspace.data?.role === "owner" || workspace.data?.role === "admin";
  const canDelete = workspace.data?.role === "owner";
  const items = projects.data ?? [];

  function refreshProjects() {
    queryClient.invalidateQueries({ queryKey: trpc.projects.list.queryKey({ workspaceId }) });
  }

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createProject.mutate(
      { workspaceId, name, description: description || null },
      {
        onSuccess: () => {
          toast.success("Project created");
          setName("");
          setDescription("");
          setShowForm(false);
          refreshProjects();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  function handleDeleteProject(projectId: string) {
    deleteProject.mutate(
      { id: projectId },
      {
        onSuccess: () => {
          toast.success("Project deleted");
          refreshProjects();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  function handleDeleteWorkspace() {
    deleteWorkspace.mutate(
      { id: workspaceId },
      {
        onSuccess: () => {
          toast.success("Workspace deleted");
          queryClient.invalidateQueries({ queryKey: trpc.workspaces.list.queryKey() });
          router.push("/dashboard");
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  if (workspace.isLoading) {
    return (
      <div
        className="h-64 animate-pulse bg-muted"
        aria-busy="true"
        aria-label="Loading workspace"
      />
    );
  }

  if (!workspace.data) {
    return (
      <div className="border border-foreground/10 bg-card p-8">
        <h1 className="font-display text-3xl tracking-tight">Workspace not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          It may have been deleted or you no longer have access.
        </p>
        <Link
          href="/dashboard"
          className="label-caps mt-6 inline-flex items-center gap-2 text-foreground"
        >
          <ArrowLeft className="size-3" aria-hidden />
          All workspaces
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-12">
      <section>
        <Link
          href="/dashboard"
          className="label-caps inline-flex items-center gap-2 text-muted-foreground transition-opacity hover:opacity-60"
        >
          <ArrowLeft className="size-3" aria-hidden />
          All workspaces
        </Link>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="label-caps">{workspace.data.role}</p>
            <h1 className="mt-2 font-display text-5xl leading-[0.95] tracking-tight">
              {workspace.data.name}
            </h1>
          </div>
          {canDelete ? (
            confirmDelete ? (
              <div className="flex items-center gap-2">
                <Button variant="destructive" onClick={handleDeleteWorkspace}>
                  {deleteWorkspace.isPending ? "Deleting..." : "Confirm delete"}
                </Button>
                <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </Button>
              </div>
            ) : (
              <Button variant="outline" onClick={() => setConfirmDelete(true)}>
                <Trash2 data-icon="inline-start" />
                Delete workspace
              </Button>
            )
          ) : null}
        </div>
        <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground">
          {workspace.data.description ?? "No description"}
        </p>
      </section>

      <section>
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-2xl tracking-tight">Projects</h2>
          <div className="flex items-center gap-4">
            <p className="label-caps">{items.length} total</p>
            {canWrite ? (
              <Button
                size="sm"
                variant={showForm ? "outline" : "default"}
                onClick={() => setShowForm((open) => !open)}
              >
                <Plus data-icon="inline-start" />
                {showForm ? "Cancel" : "New project"}
              </Button>
            ) : null}
          </div>
        </div>

        {showForm && canWrite ? (
          <form
            onSubmit={handleCreate}
            className="mt-6 grid gap-4 border border-foreground/10 bg-card p-6 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end"
          >
            <div className="space-y-2">
              <Label htmlFor="project-name">Name</Label>
              <Input
                id="project-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Support bot v2"
                minLength={2}
                maxLength={80}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="project-description">Description</Label>
              <Input
                id="project-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Optional"
                maxLength={500}
              />
            </div>
            <Button type="submit" disabled={createProject.isPending}>
              {createProject.isPending ? "Creating..." : "Create"}
            </Button>
          </form>
        ) : null}

        {projects.isLoading ? (
          <div className="mt-6 space-y-3" aria-busy="true" aria-label="Loading projects">
            {[0, 1].map((row) => (
              <div key={row} className="h-16 animate-pulse bg-muted" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="mt-6 border border-foreground/10 bg-card px-6 py-14 text-center">
            <h3 className="font-display text-2xl tracking-tight">No projects yet</h3>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
              Projects hold datasets, agents, evaluators, and experiments.
            </p>
            {canWrite ? (
              <Button className="mt-6" onClick={() => setShowForm(true)}>
                <Plus data-icon="inline-start" />
                New project
              </Button>
            ) : null}
          </div>
        ) : (
          <ul className="mt-6 divide-y divide-foreground/10 border-y border-foreground/10">
            {items.map((project) => (
              <li key={project.id}>
                <div className="group flex items-center justify-between gap-6 px-2 py-5 transition-colors hover:bg-accent/60">
                  <Link href={`/p/${project.id}`} className="min-w-0 flex-1">
                    <p className="truncate font-display text-xl tracking-tight">{project.name}</p>
                    <p className="mt-1 truncate text-sm text-muted-foreground">
                      {project.description ?? "No description"}
                    </p>
                  </Link>
                  <div className="flex shrink-0 items-center gap-4">
                    <span className="hidden font-mono text-xs text-muted-foreground sm:block">
                      {new Date(project.createdAt).toLocaleDateString(undefined, {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </span>
                    <Link href={`/p/${project.id}`} aria-label={`Open ${project.name}`}>
                      <ArrowUpRight
                        className="size-4 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                        aria-hidden
                      />
                    </Link>
                    {canWrite ? (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Delete ${project.name}`}
                        onClick={() => handleDeleteProject(project.id)}
                        disabled={deleteProject.isPending}
                      >
                        <Trash2 />
                      </Button>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
