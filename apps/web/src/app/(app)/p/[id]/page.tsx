"use client";

import { DatasetsPanel } from "@/components/datasets-panel";
import { useProject } from "@/components/project-context";

export default function ProjectPage() {
  const { project, canWrite } = useProject();

  return <DatasetsPanel projectId={project.id} canWrite={canWrite} />;
}
