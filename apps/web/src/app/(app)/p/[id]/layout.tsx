"use client";

import { Button } from "@hornet/ui/components/button";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bot,
  Database,
  FlaskConical,
  FolderGit2,
  GitCompareArrows,
  KeyRound,
  ListChecks,
  Pencil,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { EditDetailsForm } from "@/components/edit-details";

import { ProjectProvider } from "@/components/project-context";
import { EmptyState, ListSkeleton, QueryError } from "@/components/ui-states";
import { useTRPC } from "@/utils/trpc";

function tabs(projectId: string) {
  return [
    { href: `/p/${projectId}`, label: "Datasets", exact: true, icon: Database },
    { href: `/p/${projectId}/agents`, label: "Agents", exact: false, icon: Bot },
    { href: `/p/${projectId}/evaluators`, label: "Evaluators", exact: false, icon: ListChecks },
    { href: `/p/${projectId}/experiments`, label: "Experiments", exact: false, icon: FlaskConical },
    { href: `/p/${projectId}/compare`, label: "Compare", exact: false, icon: GitCompareArrows },
    { href: `/p/${projectId}/api-keys`, label: "API keys", exact: false, icon: KeyRound },
  ];
}

export default function ProjectLayout({ children }: { children: React.ReactNode }) {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const pathname = usePathname();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const updateProject = useMutation(trpc.projects.update.mutationOptions());

  const project = useQuery(trpc.projects.get.queryOptions({ id: projectId }));
  const workspace = useQuery(
    trpc.workspaces.get.queryOptions(
      { id: project.data?.workspaceId ?? "" },
      { enabled: !!project.data?.workspaceId },
    ),
  );

  if (project.isLoading) {
    return <ListSkeleton rows={4} label="Loading project" />;
  }

  if (project.isError) {
    return (
      <QueryError
        title="We couldn’t load this project"
        error={project.error}
        onRetry={() => void project.refetch()}
        pending={project.isRefetching}
      />
    );
  }

  if (!project.data) {
    return (
      <EmptyState
        icon={FolderGit2}
        title="Project not found"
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

  const canWrite = workspace.data?.role === "owner" || workspace.data?.role === "admin";

  function handleSave(changes: { name?: string; description?: string | null }) {
    updateProject.mutate(
      { id: projectId, ...changes },
      {
        onSuccess: () => {
          toast.success("Project updated");
          setEditing(false);
          void queryClient.invalidateQueries({ queryKey: trpc.projects.get.queryKey() });
          void queryClient.invalidateQueries({ queryKey: trpc.projects.list.queryKey() });
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  return (
    <ProjectProvider value={{ project: project.data, canWrite }}>
      <div className="space-y-8">
        <section>
          <Link
            href={`/w/${project.data.workspaceId}`}
            className="label-caps inline-flex max-w-full items-center gap-2 rounded-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{workspace.data?.name ?? "Workspace"}</span>
          </Link>
          {editing ? (
            <div className="form-panel mt-6 p-5 sm:p-6">
              <EditDetailsForm
                id="project-edit"
                initial={project.data}
                pending={updateProject.isPending}
                onSave={handleSave}
                onCancel={() => setEditing(false)}
              />
            </div>
          ) : (
            <div className="mt-6 flex items-start gap-4">
              <span className="mt-1 hidden size-11 shrink-0 place-items-center rounded-lg border border-brand/20 bg-brand/8 text-brand-deep sm:grid dark:text-brand">
                <FolderGit2 className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="label-caps text-brand-deep dark:text-brand">Project workspace</p>
                <h1 className="mt-2 break-words font-display text-4xl font-semibold leading-[1] tracking-[-0.05em] sm:text-5xl">
                  {project.data.name}
                </h1>
                <p className="mt-4 max-w-2xl break-words text-sm leading-6 text-muted-foreground">
                  {project.data.description ??
                    "Datasets, agent versions, evaluators, and experiments for this workflow."}
                </p>
              </div>
              {canWrite ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="ml-auto shrink-0"
                  onClick={() => setEditing(true)}
                >
                  <Pencil data-icon="inline-start" aria-hidden="true" />
                  Edit details
                </Button>
              ) : null}
            </div>
          )}
        </section>

        <nav
          aria-label="Project sections"
          className="-mx-4 overflow-x-auto border-y border-foreground/10 px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0"
        >
          <ul className="flex min-w-max gap-1 sm:gap-2">
            {tabs(projectId).map((tab) => {
              const active = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);
              return (
                <li key={tab.href}>
                  <Link
                    href={tab.href as Route}
                    aria-current={active ? "page" : undefined}
                    className={`relative inline-flex min-h-12 items-center gap-2 px-3 py-3 text-xs font-medium transition-colors ${
                      active
                        ? "text-foreground"
                        : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                    }`}
                  >
                    <tab.icon
                      className={`size-3.5 ${active ? "text-brand-deep dark:text-brand" : ""}`}
                      aria-hidden="true"
                    />
                    {tab.label}
                    <span
                      className={`absolute inset-x-3 bottom-0 h-0.5 rounded-t-full ${active ? "bg-brand" : "bg-transparent"}`}
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {children}
      </div>
    </ProjectProvider>
  );
}
