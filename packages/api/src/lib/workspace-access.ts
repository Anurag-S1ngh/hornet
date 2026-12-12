import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { workspaceMembersTable } from "@hornet/db/schema";
import type { Context } from "../trpc/context";

export type WorkspaceRole = "owner" | "admin" | "member";

export async function requireWorkspaceRole(
  ctx: Context,
  userId: string,
  workspaceId: string,
  roles?: WorkspaceRole[],
) {
  // API keys are scoped to a single project and never act at workspace level.
  if (ctx.apiKey) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Workspace not found" });
  }

  const [membership] = await ctx.db
    .select({ role: workspaceMembersTable.role })
    .from(workspaceMembersTable)
    .where(
      and(
        eq(workspaceMembersTable.workspaceId, workspaceId),
        eq(workspaceMembersTable.userId, userId),
      ),
    )
    .limit(1);

  if (!membership) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Workspace not found" });
  }

  if (roles && !roles.includes(membership.role)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You do not have permission to perform this action",
    });
  }

  return membership;
}
