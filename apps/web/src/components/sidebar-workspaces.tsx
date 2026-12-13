"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@hornet/ui/components/dropdown-menu";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronsUpDown, FolderGit2, Plus } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { isSectionActive, projectSections } from "@/lib/project-sections";
import { HASH_ACTION_EVENT } from "@/lib/use-hash-action";
import { useTRPC } from "@/utils/trpc";

import { sidebarActive, sidebarIdle, sidebarItem } from "./sidebar-styles";

const LAST_WORKSPACE_KEY = "hornet:last-workspace";

/** Navigate, then let the destination page react to the hash even if it is already mounted. */
function useHashNavigate() {
  const router = useRouter();
  return (href: string) => {
    router.push(href as Route);
    window.setTimeout(() => window.dispatchEvent(new Event(HASH_ACTION_EVENT)), 0);
  };
}

function WorkspaceTile({ name }: { name: string }) {
  return (
    <span
      className="grid size-8 shrink-0 place-items-center rounded-md bg-sidebar-primary text-sm font-medium text-sidebar-primary-foreground"
      aria-hidden="true"
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

/**
 * The workspace the sidebar is about: the one in the URL, else the one the open project belongs
 * to, else the last one visited, else the first. Remembered across visits.
 */
export function useCurrentWorkspace() {
  const trpc = useTRPC();
  const pathname = usePathname();
  const workspaceId = pathname.match(/^\/w\/([^/]+)/)?.[1];
  const projectId = pathname.match(/^\/p\/([^/]+)/)?.[1];

  const workspaces = useQuery(trpc.workspaces.list.queryOptions());
  const project = useQuery(
    trpc.projects.get.queryOptions({ id: projectId ?? "" }, { enabled: Boolean(projectId) }),
  );
  const [remembered, setRemembered] = useState<string | null>(null);
  useEffect(() => setRemembered(window.localStorage.getItem(LAST_WORKSPACE_KEY)), []);

  const list = workspaces.data ?? [];
  const fromRoute = workspaceId ?? project.data?.workspaceId;
  const current =
    list.find((w) => w.id === fromRoute) ??
    list.find((w) => w.id === remembered) ??
    list[0] ??
    null;

  useEffect(() => {
    if (current) window.localStorage.setItem(LAST_WORKSPACE_KEY, current.id);
  }, [current]);

  return { workspaces, list, current, projectId };
}

/** Top of the sidebar: which workspace you are in, and a menu to switch or create one. */
export function WorkspaceSwitcher() {
  const trpc = useTRPC();
  const router = useRouter();
  const go = useHashNavigate();
  const { list, current, workspaces } = useCurrentWorkspace();
  const members = useQuery(
    trpc.members.list.queryOptions(
      { workspaceId: current?.id ?? "" },
      { enabled: Boolean(current) },
    ),
  );

  if (workspaces.isLoading) {
    return (
      <div className="flex items-center gap-3 px-2" aria-busy="true">
        <span className="size-8 animate-pulse rounded-md bg-sidebar-accent" />
        <span className="h-4 w-28 animate-pulse rounded-sm bg-sidebar-accent" />
      </div>
    );
  }

  if (!current) {
    return (
      <button
        type="button"
        onClick={() => go("/dashboard#new-workspace")}
        className={`${sidebarItem} ${sidebarIdle} h-11 w-full`}
      >
        <span className="grid size-8 place-items-center rounded-md border border-dashed border-sidebar-border">
          <Plus className="size-4" aria-hidden="true" />
        </span>
        Create a workspace
      </button>
    );
  }

  const count = members.data?.length;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={`Current workspace: ${current.name}. Switch workspace`}
            className={`${sidebarItem} ${sidebarIdle} h-12 w-full gap-3 text-left`}
          />
        }
      >
        <WorkspaceTile name={current.name} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-sidebar-foreground">
            {current.name}
          </span>
          <span className="block text-xs text-sidebar-foreground/55">
            {count === undefined ? " " : `${count} member${count === 1 ? "" : "s"}`}
          </span>
        </span>
        <ChevronsUpDown className="size-4 shrink-0 opacity-50" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
          {list.map((workspace) => (
            <DropdownMenuItem key={workspace.id} onClick={() => router.push(`/w/${workspace.id}`)}>
              <span className="min-w-0 flex-1 truncate">{workspace.name}</span>
              {workspace.id === current.id ? (
                <Check className="size-4 text-sidebar-primary" aria-label="Current" />
              ) : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => go("/dashboard#new-workspace")}>
          <Plus aria-hidden="true" />
          New workspace
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Collapsible list of the current workspace's projects, with a shortcut to create one. */
export function SidebarProjects() {
  const trpc = useTRPC();
  const go = useHashNavigate();
  const pathname = usePathname();
  const { current, projectId } = useCurrentWorkspace();
  const [open, setOpen] = useState(true);
  // per-project override; by default only the project you are in is expanded
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const projects = useQuery(
    trpc.projects.list.queryOptions(
      { workspaceId: current?.id ?? "" },
      { enabled: Boolean(current) },
    ),
  );

  if (!current) return null;
  const canCreate = current.role === "owner" || current.role === "admin";
  const list = projects.data ?? [];

  return (
    <div>
      <div className="flex items-center justify-between pr-1">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="sidebar-projects"
          className="flex h-7 items-center gap-1.5 rounded-sm px-2.5 text-xs font-medium text-sidebar-foreground/55 transition-colors hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
        >
          <ChevronDown
            className={`size-3.5 transition-transform ${open ? "" : "-rotate-90"}`}
            aria-hidden="true"
          />
          Projects
        </button>
        {canCreate ? (
          <button
            type="button"
            onClick={() => go(`/w/${current.id}#new-project`)}
            aria-label="New project"
            title="New project"
            className="grid size-6 place-items-center rounded-sm border border-sidebar-border text-sidebar-foreground/60 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            <Plus className="size-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {open ? (
        <ul id="sidebar-projects" className="mt-1 space-y-0.5">
          {projects.isLoading ? (
            <li className="px-2.5 py-2 text-xs text-sidebar-foreground/45">Loading…</li>
          ) : list.length === 0 ? (
            <li className="px-2.5 py-2 text-xs text-sidebar-foreground/45">No projects yet</li>
          ) : (
            list.map((item) => {
              const inside = item.id === projectId;
              const open = expanded[item.id] ?? inside;
              const sectionsId = `sidebar-project-${item.id}`;
              return (
                <li key={item.id}>
                  <div className="relative">
                    <Link
                      href={`/p/${item.id}` as Route}
                      aria-expanded={open}
                      aria-controls={sectionsId}
                      onClick={(event) => {
                        // Inside this project already: the row just folds or unfolds its sections.
                        // Otherwise follow the link and show the sections of the project you open.
                        if (inside) event.preventDefault();
                        setExpanded((state) => ({ ...state, [item.id]: inside ? !open : true }));
                      }}
                      className={`${sidebarItem} ${sidebarIdle} pr-9 ${inside ? "font-medium text-sidebar-foreground" : ""}`}
                    >
                      <FolderGit2
                        className={`size-4 shrink-0 ${inside ? "text-sidebar-primary" : "opacity-70"}`}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 truncate">{item.name}</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => setExpanded((state) => ({ ...state, [item.id]: !open }))}
                      aria-expanded={open}
                      aria-controls={sectionsId}
                      aria-label={`${open ? "Collapse" : "Expand"} ${item.name}`}
                      className="absolute top-1/2 right-1 grid size-7 -translate-y-1/2 place-items-center rounded-sm text-sidebar-foreground/50 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
                    >
                      <ChevronDown
                        className={`size-3.5 transition-transform ${open ? "" : "-rotate-90"}`}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                  {open ? (
                    <ul
                      id={sectionsId}
                      aria-label={`${item.name} sections`}
                      className="mt-0.5 mb-1 ml-[1.15rem] space-y-0.5 border-l border-sidebar-border pl-2"
                    >
                      {projectSections(item.id).map((section) => {
                        const active = isSectionActive(section, pathname);
                        return (
                          <li key={section.href}>
                            <Link
                              href={section.href as Route}
                              aria-current={active ? "page" : undefined}
                              className={`${sidebarItem} h-8 ${active ? sidebarActive : sidebarIdle}`}
                            >
                              <section.icon
                                className={`size-4 shrink-0 ${active ? "text-sidebar-primary" : "opacity-70"}`}
                                aria-hidden="true"
                              />
                              {section.label}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </li>
              );
            })
          )}
        </ul>
      ) : null}
    </div>
  );
}
