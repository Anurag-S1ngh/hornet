"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";

import { DatasetsPanel } from "@/components/datasets-panel";
import { useTRPC } from "@/utils/trpc";

export default function ProjectPage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const trpc = useTRPC();

  const project = useQuery(trpc.projects.get.queryOptions({ id: projectId }));
  const workspace = useQuery(
    trpc.workspaces.get.queryOptions(
      { id: project.data?.workspaceId ?? "" },
      { enabled: !!project.data?.workspaceId },
    ),
  );

  const canWrite = workspace.data?.role === "owner" || workspace.data?.role === "admin";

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

  return (
    <div className="space-y-12">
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

      <DatasetsPanel projectId={projectId} canWrite={canWrite} />
    </div>
  );
}
