"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowUpRight, FolderGit2, Pencil, Plus, X } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDelete } from "@/components/confirm-delete";
import { EditDetailsForm } from "@/components/edit-details";
import { MembersPanel } from "@/components/members-panel";
import { EmptyState, ListSkeleton, QueryError, SectionHeading } from "@/components/ui-states";
import { useListFilter, ListFilter } from "@/components/list-filter";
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
  const [editing, setEditing] = useState(false);

  const workspace = useQuery(trpc.workspaces.get.queryOptions({ id: workspaceId }));
  const projects = useQuery(trpc.projects.list.queryOptions({ workspaceId }));
  const createProject = useMutation(trpc.projects.create.mutationOptions());
  const deleteProject = useMutation(trpc.projects.delete.mutationOptions());
  const deleteWorkspace = useMutation(trpc.workspaces.delete.mutationOptions());
  const updateWorkspace = useMutation(trpc.workspaces.update.mutationOptions());

  function handleSaveWorkspace(changes: { name?: string; description?: string | null }) {
    updateWorkspace.mutate(
      { id: workspaceId, ...changes },
      {
        onSuccess: () => {
          toast.success("Workspace updated");
          setEditing(false);
          void queryClient.invalidateQueries({ queryKey: trpc.workspaces.get.queryKey() });
          void queryClient.invalidateQueries({ queryKey: trpc.workspaces.list.queryKey() });
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  const canWrite = workspace.data?.role === "owner" || workspace.data?.role === "admin";
  const canDelete = workspace.data?.role === "owner";
  const items = projects.data ?? [];
  const filter = useListFilter(items, (project) => project.name);

  function refreshProjects() {
    void queryClient.invalidateQueries({ queryKey: trpc.projects.list.queryKey({ workspaceId }) });
  }

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createProject.mutate(
      { workspaceId, name: name.trim(), description: description.trim() || null },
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
          void queryClient.invalidateQueries({ queryKey: trpc.workspaces.list.queryKey() });
          router.push("/dashboard");
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  if (workspace.isLoading) {
    return <ListSkeleton rows={4} label="Loading workspace" />;
  }

  if (workspace.isError) {
    return (
      <QueryError
        title="We couldn’t load this workspace"
        error={workspace.error}
        onRetry={() => void workspace.refetch()}
        pending={workspace.isRefetching}
      />
    );
  }

  if (!workspace.data) {
    return (
      <EmptyState
        icon={FolderGit2}
        title="Workspace not found"
        description="It may have been deleted, or you may no longer have access to it."
        action={
          <Button nativeButton={false} render={<Link href="/dashboard" />}>
            <ArrowLeft data-icon="inline-start" />
            All workspaces
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-10">
      <section>
        <Link
          href="/dashboard"
          className="label-caps inline-flex items-center gap-2 rounded-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          All workspaces
        </Link>
        {editing ? (
          <div className="form-panel mt-6 p-5 sm:p-6">
            <EditDetailsForm
              id="workspace-edit"
              initial={workspace.data}
              pending={updateWorkspace.isPending}
              onSave={handleSaveWorkspace}
              onCancel={() => setEditing(false)}
            />
          </div>
        ) : (
          <div className="mt-6 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <p className="label-caps text-brand-deep dark:text-brand">
                {workspace.data.role} workspace
              </p>
              <h1 className="mt-3 break-words font-display text-5xl font-semibold leading-[0.98] tracking-[-0.055em] sm:text-6xl">
                {workspace.data.name}
              </h1>
              <p className="mt-4 max-w-2xl break-words text-sm leading-6 text-muted-foreground">
                {workspace.data.description ??
                  "A shared home for your projects and evaluation assets."}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {canWrite ? (
                <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                  <Pencil data-icon="inline-start" aria-hidden="true" />
                  Edit details
                </Button>
              ) : null}
              {canDelete ? (
                <ConfirmDelete
                  name={workspace.data.name}
                  label="Delete workspace"
                  onConfirm={handleDeleteWorkspace}
                  pending={deleteWorkspace.isPending}
                />
              ) : null}
            </div>
          </div>
        )}
        {deleteWorkspace.error ? (
          <p role="alert" className="mt-4 text-sm text-destructive">
            {deleteWorkspace.error.message}
          </p>
        ) : null}
      </section>

      <section aria-labelledby="projects-title">
        <SectionHeading
          id="projects-title"
          title="Projects"
          description="Group related datasets, agents, evaluators, and experiments around one product or workflow."
          count={projects.data ? items.length : undefined}
          action={
            canWrite ? (
              <Button
                variant={showForm ? "outline" : "default"}
                onClick={() => setShowForm((open) => !open)}
                aria-expanded={showForm}
                aria-controls="project-create-form"
              >
                {showForm ? <X data-icon="inline-start" /> : <Plus data-icon="inline-start" />}
                {showForm ? "Close form" : "New project"}
              </Button>
            ) : null
          }
        />

        {showForm && canWrite ? (
          <form
            id="project-create-form"
            onSubmit={handleCreate}
            className="form-panel mt-6 grid gap-5 p-5 sm:p-6 lg:grid-cols-[1fr_1.4fr_auto] lg:items-end"
          >
            <div className="space-y-2">
              <Label htmlFor="project-name">Project name</Label>
              <Input
                id="project-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Support agent"
                minLength={2}
                maxLength={80}
                autoFocus
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="project-description">
                Description <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="project-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="What does this project evaluate?"
                maxLength={500}
              />
            </div>
            <Button type="submit" disabled={createProject.isPending || name.trim().length < 2}>
              {createProject.isPending ? "Creating…" : "Create project"}
            </Button>
            {createProject.error ? (
              <p role="alert" className="text-sm text-destructive lg:col-span-3">
                {createProject.error.message}
              </p>
            ) : null}
          </form>
        ) : null}

        {projects.isLoading ? (
          <ListSkeleton label="Loading projects" />
        ) : projects.isError ? (
          <QueryError
            error={projects.error}
            onRetry={() => void projects.refetch()}
            pending={projects.isRefetching}
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={FolderGit2}
            title="Give your evals a project"
            description="A project keeps the test cases, agent versions, scoring rules, and runs for one workflow together."
            action={
              canWrite ? (
                <Button onClick={() => setShowForm(true)}>
                  <Plus data-icon="inline-start" />
                  New project
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {filter.enabled ? (
              <ListFilter
                label="Search projects"
                query={filter.query}
                onChange={filter.setQuery}
                shown={filter.filtered.length}
                total={items.length}
              />
            ) : null}
            <ul className="mt-6 space-y-2">
              {filter.filtered.map((project) => (
                <li
                  key={project.id}
                  className="group flex items-center gap-3 rounded-lg border border-foreground/8 bg-card p-4 transition-colors hover:border-brand/30 sm:gap-4 sm:px-5"
                >
                  <Link
                    href={`/p/${project.id}`}
                    className="flex min-w-0 flex-1 items-center gap-4 rounded-sm"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-md border border-foreground/8 bg-muted/55 text-muted-foreground transition-colors group-hover:bg-brand/8 group-hover:text-brand-deep dark:group-hover:text-brand">
                      <FolderGit2 className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="break-words font-display text-lg font-semibold tracking-[-0.025em]">
                        {project.name}
                      </p>
                      <p className="mt-1 line-clamp-2 text-sm leading-5 text-muted-foreground">
                        {project.description ?? "Datasets, agents, evaluators, and experiments."}
                      </p>
                      <p className="mt-2 font-mono text-[0.65rem] text-muted-foreground md:hidden">
                        Created {new Date(project.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </Link>
                  <span className="hidden shrink-0 font-mono text-xs text-muted-foreground md:block">
                    {new Date(project.createdAt).toLocaleDateString(undefined, {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    })}
                  </span>
                  <Link
                    href={`/p/${project.id}`}
                    aria-label={`Open ${project.name}`}
                    className="grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    <ArrowUpRight className="size-4" aria-hidden="true" />
                  </Link>
                  {canWrite ? (
                    <ConfirmDelete
                      name={project.name}
                      onConfirm={() => handleDeleteProject(project.id)}
                      pending={deleteProject.isPending}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <MembersPanel workspaceId={workspaceId} myRole={workspace.data.role} />
    </div>
  );
}
