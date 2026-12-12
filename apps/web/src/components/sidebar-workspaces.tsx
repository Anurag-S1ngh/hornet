"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronRight, FolderGit2 } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { useTRPC } from "@/utils/trpc";

const linkBase =
  "flex min-h-9 items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring";
const idle = "text-sidebar-foreground/60 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground";
const current = "bg-sidebar-accent text-sidebar-accent-foreground";

/**
 * Workspace and project tree. Deliberately stops at projects: each project page already has its
 * own section tabs, so repeating them here would only duplicate navigation.
 */
export function SidebarWorkspaces() {
  const trpc = useTRPC();
  const pathname = usePathname();

  const workspaceId = pathname.match(/^\/w\/([^/]+)/)?.[1];
  const projectId = pathname.match(/^\/p\/([^/]+)/)?.[1];

  const workspaces = useQuery(trpc.workspaces.list.queryOptions());
  const project = useQuery(
    trpc.projects.get.queryOptions({ id: projectId ?? "" }, { enabled: Boolean(projectId) }),
  );
  const activeWorkspaceId = workspaceId ?? project.data?.workspaceId;
  const projects = useQuery(
    trpc.projects.list.queryOptions(
      { workspaceId: activeWorkspaceId ?? "" },
      { enabled: Boolean(activeWorkspaceId) },
    ),
  );

  if (workspaces.isLoading) {
    return (
      <div className="mt-3 space-y-2 px-3" aria-busy="true" aria-label="Loading workspaces">
        <div className="h-4 w-3/4 animate-pulse rounded bg-sidebar-accent" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-sidebar-accent" />
      </div>
    );
  }

  const list = workspaces.data ?? [];
  if (list.length === 0) return null;

  return (
    <ul className="mt-3 space-y-0.5">
      {list.map((workspace) => {
        const open = workspace.id === activeWorkspaceId;
        const onWorkspacePage = workspaceId === workspace.id;
        return (
          <li key={workspace.id}>
            <Link
              href={`/w/${workspace.id}` as Route}
              aria-current={onWorkspacePage ? "page" : undefined}
              aria-expanded={open}
              className={`${linkBase} ${onWorkspacePage ? current : idle}`}
            >
              <ChevronRight
                className={`size-3.5 shrink-0 transition-transform ${open ? "rotate-90" : ""}`}
                aria-hidden="true"
              />
              <span className="truncate">{workspace.name}</span>
            </Link>

            {open ? (
              <ul className="mt-0.5 ml-[1.15rem] space-y-0.5 border-l border-sidebar-border pl-2">
                {projects.isLoading ? (
                  <li className="px-3 py-1.5 text-xs text-sidebar-foreground/40">Loading…</li>
                ) : (projects.data ?? []).length === 0 ? (
                  <li className="px-3 py-1.5 text-xs text-sidebar-foreground/40">
                    No projects yet
                  </li>
                ) : (
                  (projects.data ?? []).map((item) => {
                    const active = item.id === projectId;
                    return (
                      <li key={item.id}>
                        <Link
                          href={`/p/${item.id}` as Route}
                          aria-current={active ? "page" : undefined}
                          className={`${linkBase} ${active ? current : idle}`}
                        >
                          <FolderGit2
                            className={`size-3.5 shrink-0 ${active ? "text-sidebar-primary" : ""}`}
                            aria-hidden="true"
                          />
                          <span className="truncate">{item.name}</span>
                        </Link>
                      </li>
                    );
                  })
                )}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** True once the user has at least one workspace, for hiding onboarding hints. */
export function useHasWorkspaces() {
  const trpc = useTRPC();
  const workspaces = useQuery(trpc.workspaces.list.queryOptions());
  return (workspaces.data ?? []).length > 0;
}
