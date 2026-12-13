"use client";

import { Button } from "@hornet/ui/components/button";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, FolderGit2 } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { InlineEdit } from "@/components/inline-edit";

import { ProjectProvider } from "@/components/project-context";
import { EmptyState, ListSkeleton, QueryError } from "@/components/ui-states";
import { isSectionActive, projectSections } from "@/lib/project-sections";
import { useTRPC } from "@/utils/trpc";

export default function ProjectLayout({ children }: { children: React.ReactNode }) {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const pathname = usePathname();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const updateProject = useMutation(trpc.projects.update.mutationOptions());

  const project = useQuery(trpc.projects.get.queryOptions({ id: projectId }));
  const workspace = useQuery(
    trpc.workspaces.get.queryOptions(
      { id: project.data?.workspaceId ?? "" },
      { enabled: !!project.data?.workspaceId },
    ),
  );

  // Small screens only (the sidebar lists these sections on desktop). The strip scrolls
  // sideways; keep the current tab in view.
  // Only the strip's own horizontal scroll is set, so the page never moves.
  const tabStrip = useRef<HTMLElement>(null);
  const hasProject = !!project.data;
  useEffect(() => {
    const strip = tabStrip.current;
    const current = strip?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!strip || !current) return;
    const overflow =
      current.offsetLeft + current.offsetWidth - (strip.scrollLeft + strip.clientWidth);
    if (overflow > 0 || current.offsetLeft < strip.scrollLeft) {
      strip.scrollLeft = Math.max(0, current.offsetLeft - 16);
    }
  }, [pathname, hasProject]);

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

  // the full header (with inline editing) lives on the project's home; the top bar shows where you are elsewhere
  const compact = pathname !== `/p/${projectId}`;
  const canWrite = workspace.data?.role === "owner" || workspace.data?.role === "admin";

  function save(changes: { name?: string; description?: string | null }) {
    return updateProject.mutateAsync(
      { id: projectId, ...changes },
      {
        onSuccess: () => {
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
        {compact ? null : (
          <section>
            <Link
              href={`/w/${project.data.workspaceId}`}
              className="label-caps inline-flex max-w-full items-center gap-2 rounded-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{workspace.data?.name ?? "Workspace"}</span>
            </Link>
            <div className="mt-6 min-w-0">
              <p className="label-caps text-brand-deep dark:text-brand">Project workspace</p>
              <h1 className="display-tight mt-2 break-words font-display text-[2.25rem] sm:text-[3rem]">
                {canWrite ? (
                  <InlineEdit
                    label="Project name"
                    value={project.data.name}
                    minLength={2}
                    maxLength={80}
                    onSave={(name) => save({ name })}
                  />
                ) : (
                  project.data.name
                )}
              </h1>
              <p className="mt-3 max-w-2xl break-words text-sm leading-6 text-muted-foreground">
                {canWrite ? (
                  <InlineEdit
                    label="Project description"
                    value={project.data.description ?? ""}
                    placeholder="Add a description"
                    maxLength={500}
                    onSave={(description) => save({ description: description || null })}
                  />
                ) : (
                  (project.data.description ??
                  "Datasets, agent versions, evaluators, and experiments for this workflow.")
                )}
              </p>
            </div>
          </section>
        )}

        <nav
          ref={tabStrip}
          aria-label="Project sections"
          className="relative -mx-4 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:hidden"
        >
          <ul className="inline-flex min-w-max gap-0.5 rounded-md bg-foreground/[0.05] p-1 dark:bg-white/[0.06]">
            {projectSections(projectId).map((tab) => {
              const active = isSectionActive(tab, pathname);
              return (
                <li key={tab.href}>
                  <Link
                    href={tab.href as Route}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex min-h-10 items-center gap-2 rounded-sm px-4 py-2 text-[0.8125rem] font-medium transition-[background-color,color,box-shadow] ${
                      active
                        ? "bg-background text-foreground ring-1 ring-foreground/10 dark:bg-white/[0.12]"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <tab.icon
                      className={`size-3.5 ${active ? "text-brand-deep dark:text-brand" : ""}`}
                      aria-hidden="true"
                    />
                    {tab.label}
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
