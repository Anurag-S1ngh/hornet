import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { projectsTable } from "@hornet/db/schema";
import type { Context } from "../trpc/context";
import { requireWorkspaceRole, type WorkspaceRole } from "./workspace-access";

export async function requireProjectRole(
  ctx: Context,
  userId: string,
  projectId: string,
  roles?: WorkspaceRole[],
) {
  const [project] = await ctx.db
    .select({ id: projectsTable.id, workspaceId: projectsTable.workspaceId })
    .from(projectsTable)
    .where(eq(projectsTable.id, projectId))
    .limit(1);

  if (!project) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Project not found" });
  }

  const membership = await requireWorkspaceRole(ctx, userId, project.workspaceId, roles);

  return { project, membership };
}
