import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { projectsTable } from "@hornet/db/schema";
import type { Context } from "../trpc/context";
import { requireWorkspaceRole, type WorkspaceRole } from "./workspace-access";

const API_KEY_ROLE: WorkspaceRole = "admin";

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

  // An API key acts with admin rights on its own project and sees nothing else.
  if (ctx.apiKey) {
    if (ctx.apiKey.projectId !== project.id) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Project not found" });
    }
    if (roles && ctx.apiKey.access === "read") {
      throw new TRPCError({ code: "FORBIDDEN", message: "This API key is read-only" });
    }
    if (roles && !roles.includes(API_KEY_ROLE)) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "API keys cannot perform this action",
      });
    }
    return { project, membership: { role: API_KEY_ROLE } };
  }

  const membership = await requireWorkspaceRole(ctx, userId, project.workspaceId, roles);

  return { project, membership };
}
