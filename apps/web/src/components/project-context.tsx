"use client";

import { createContext, useContext } from "react";

export type ProjectSummary = {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  createdAt: string;
};

type ProjectContextValue = {
  project: ProjectSummary;
  canWrite: boolean;
};

const ProjectContext = createContext<ProjectContextValue | null>(null);

export function ProjectProvider({
  value,
  children,
}: {
  value: ProjectContextValue;
  children: React.ReactNode;
}) {
  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

export function useProject() {
  const value = useContext(ProjectContext);
  if (!value) {
    throw new Error("useProject must be used inside a project layout");
  }
  return value;
}
