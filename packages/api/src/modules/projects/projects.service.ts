import { asc, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { experimentsTable, projectsTable } from "@hornet/db/schema";
import { isUniqueViolation } from "../../lib/db-errors";
import { requireWorkspaceRole } from "../../lib/workspace-access";
import type { Context } from "../../trpc/context";
import type { CreateProjectInput, UpdateProjectInput } from "./projects.schema";

const projectColumns = {
  id: projectsTable.id,
  workspaceId: projectsTable.workspaceId,
  name: projectsTable.name,
  description: projectsTable.description,
  createdAt: projectsTable.createdAt,
};

function toProjectOutput<T extends { createdAt: Date }>(project: T) {
  return { ...project, createdAt: project.createdAt.toISOString() };
}

async function findProject(ctx: Context, projectId: string) {
  const [project] = await ctx.db
    .select(projectColumns)
    .from(projectsTable)
    .where(eq(projectsTable.id, projectId))
    .limit(1);

  if (!project) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Project not found" });
  }

  return project;
}

export async function createProject(ctx: Context, userId: string, input: CreateProjectInput) {
  await requireWorkspaceRole(ctx, userId, input.workspaceId, ["owner", "admin"]);

  try {
    const [project] = await ctx.db
      .insert(projectsTable)
      .values({
        workspaceId: input.workspaceId,
        name: input.name,
        description: input.description ?? null,
        createdBy: userId,
      })
      .returning(projectColumns);

    if (!project) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Failed to create project",
      });
    }

    return toProjectOutput(project);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "A project with this name already exists in the workspace",
      });
    }

    throw error;
  }
}

export async function listProjects(ctx: Context, userId: string, workspaceId: string) {
  await requireWorkspaceRole(ctx, userId, workspaceId);

  const projects = await ctx.db
    .select(projectColumns)
    .from(projectsTable)
    .where(eq(projectsTable.workspaceId, workspaceId))
    .orderBy(asc(projectsTable.createdAt));

  return projects.map(toProjectOutput);
}

export async function getProject(ctx: Context, userId: string, projectId: string) {
  const project = await findProject(ctx, projectId);
  await requireWorkspaceRole(ctx, userId, project.workspaceId);

  return toProjectOutput(project);
}

export async function updateProject(ctx: Context, userId: string, input: UpdateProjectInput) {
  const project = await findProject(ctx, input.id);
  await requireWorkspaceRole(ctx, userId, project.workspaceId, ["owner", "admin"]);

  const values: { name?: string; description?: string | null } = {};
  if (input.name !== undefined) {
    values.name = input.name;
  }
  if (input.description !== undefined) {
    values.description = input.description ?? null;
  }

  if (Object.keys(values).length === 0) {
    return toProjectOutput(project);
  }

  try {
    const [updated] = await ctx.db
      .update(projectsTable)
      .set(values)
      .where(eq(projectsTable.id, input.id))
      .returning(projectColumns);

    if (!updated) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Project not found" });
    }

    return toProjectOutput(updated);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "A project with this name already exists in the workspace",
      });
    }

    throw error;
  }
}

export async function deleteProject(ctx: Context, userId: string, projectId: string) {
  const project = await findProject(ctx, projectId);
  await requireWorkspaceRole(ctx, userId, project.workspaceId, ["owner", "admin"]);

  // Experiments pin dataset, agent, and evaluator versions with RESTRICT so those can't be
  // deleted from under a run. Removing the runs first lets the project's cascade go through.
  await ctx.db.transaction(async (tx) => {
    await tx.delete(experimentsTable).where(eq(experimentsTable.projectId, projectId));
    await tx.delete(projectsTable).where(eq(projectsTable.id, projectId));
  });

  return { success: true as const };
}
