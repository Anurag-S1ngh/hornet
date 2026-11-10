"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";

import { ProjectProvider } from "@/components/project-context";
import { useTRPC } from "@/utils/trpc";

function tabs(projectId: string) {
  return [
    { href: `/p/${projectId}`, label: "Datasets", exact: true },
    { href: `/p/${projectId}/agents`, label: "Agents", exact: false },
    { href: `/p/${projectId}/evaluators`, label: "Evaluators", exact: false },
    { href: `/p/${projectId}/experiments`, label: "Experiments", exact: false },
    { href: `/p/${projectId}/compare`, label: "Compare", exact: false },
  ];
}

export default function ProjectLayout({ children }: { children: React.ReactNode }) {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const pathname = usePathname();
  const trpc = useTRPC();

  const project = useQuery(trpc.projects.get.queryOptions({ id: projectId }));
  const workspace = useQuery(
    trpc.workspaces.get.queryOptions(
      { id: project.data?.workspaceId ?? "" },
      { enabled: !!project.data?.workspaceId },
    ),
  );

  if (project.isLoading) {
    return (
      <div className="h-64 animate-pulse bg-muted" aria-busy="true" aria-label="Loading project" />
    );
  }

  if (!project.data) {
    return (
      <div className="border border-foreground/10 bg-card p-8">
        <h1 className="font-display text-3xl tracking-tight">Project not found</h1>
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

  const canWrite = workspace.data?.role === "owner" || workspace.data?.role === "admin";

  return (
    <ProjectProvider value={{ project: project.data, canWrite }}>
      <div className="space-y-10">
        <section>
          <Link
            href={`/w/${project.data.workspaceId}`}
            className="label-caps inline-flex items-center gap-2 text-muted-foreground transition-opacity hover:opacity-60"
          >
            <ArrowLeft className="size-3" aria-hidden />
            {workspace.data?.name ?? "Workspace"}
          </Link>
          <p className="label-caps mt-6">Project</p>
          <h1 className="mt-2 font-display text-5xl leading-[0.95] tracking-tight">
            {project.data.name}
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground">
            {project.data.description ?? "No description"}
          </p>
        </section>

        <nav aria-label="Project sections" className="border-y border-foreground/10">
          <ul className="flex flex-wrap gap-x-6">
            {tabs(projectId).map((tab) => {
              const active = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);
              return (
                <li key={tab.href}>
                  <Link
                    href={tab.href as Route}
                    aria-current={active ? "page" : undefined}
                    className={`label-caps inline-flex border-b-2 px-1 py-3 text-xs transition-colors ${
                      active
                        ? "border-signal text-foreground"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                  >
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
