import { desc, eq, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import {
  experimentsTable,
  projectsTable,
  workspaceMembersTable,
  workspacesTable,
} from "@hornet/db/schema";
import { requireWorkspaceRole } from "../../lib/workspace-access";
import type { Context } from "../../trpc/context";
import type { CreateWorkspaceInput, UpdateWorkspaceInput } from "./workspaces.schema";

const workspaceColumns = {
  id: workspacesTable.id,
  name: workspacesTable.name,
  description: workspacesTable.description,
  createdAt: workspacesTable.createdAt,
};

function toWorkspaceOutput<T extends { createdAt: Date }>(workspace: T) {
  return { ...workspace, createdAt: workspace.createdAt.toISOString() };
}

export async function createWorkspace(ctx: Context, userId: string, input: CreateWorkspaceInput) {
  const workspace = await ctx.db.transaction(async (tx) => {
    const [created] = await tx
      .insert(workspacesTable)
      .values({
        name: input.name,
        description: input.description ?? null,
        createdBy: userId,
      })
      .returning(workspaceColumns);

    if (!created) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Failed to create workspace",
      });
    }

    await tx.insert(workspaceMembersTable).values({
      workspaceId: created.id,
      userId,
      role: "owner",
    });

    return created;
  });

  return toWorkspaceOutput(workspace);
}

type Db = Context["db"];
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** "Ada's workspace" from "Ada Lovelace"; falls back when the name has no usable first word. */
function defaultWorkspaceName(userName: string) {
  const first = userName.trim().split(/\s+/)[0]?.slice(0, 60) ?? "";
  return first.length > 0 ? `${first}'s workspace` : "My workspace";
}

/** Creates the workspace a new account starts with. Call inside the signup transaction. */
export async function createDefaultWorkspace(tx: Tx, user: { id: string; name: string }) {
  const [created] = await tx
    .insert(workspacesTable)
    .values({ name: defaultWorkspaceName(user.name), description: null, createdBy: user.id })
    .returning({ id: workspacesTable.id });

  if (!created) {
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Failed to create workspace" });
  }

  await tx
    .insert(workspaceMembersTable)
    .values({ workspaceId: created.id, userId: user.id, role: "owner" });
}

export async function listWorkspaces(ctx: Context, userId: string) {
  const workspaces = await ctx.db
    .select({ ...workspaceColumns, role: workspaceMembersTable.role })
    .from(workspaceMembersTable)
    .innerJoin(workspacesTable, eq(workspacesTable.id, workspaceMembersTable.workspaceId))
    .where(eq(workspaceMembersTable.userId, userId))
    .orderBy(desc(workspacesTable.createdAt));

  return workspaces.map(toWorkspaceOutput);
}

export async function getWorkspace(ctx: Context, userId: string, workspaceId: string) {
  const membership = await requireWorkspaceRole(ctx, userId, workspaceId);

  const [workspace] = await ctx.db
    .select(workspaceColumns)
    .from(workspacesTable)
    .where(eq(workspacesTable.id, workspaceId))
    .limit(1);

  if (!workspace) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Workspace not found" });
  }

  return { ...toWorkspaceOutput(workspace), role: membership.role };
}

export async function updateWorkspace(ctx: Context, userId: string, input: UpdateWorkspaceInput) {
  await requireWorkspaceRole(ctx, userId, input.id, ["owner", "admin"]);

  const values: { name?: string; description?: string | null } = {};
  if (input.name !== undefined) {
    values.name = input.name;
  }
  if (input.description !== undefined) {
    values.description = input.description ?? null;
  }

  if (Object.keys(values).length === 0) {
    return getWorkspace(ctx, userId, input.id);
  }

  const [updated] = await ctx.db
    .update(workspacesTable)
    .set(values)
    .where(eq(workspacesTable.id, input.id))
    .returning(workspaceColumns);

  if (!updated) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Workspace not found" });
  }

  return toWorkspaceOutput(updated);
}

export async function deleteWorkspace(ctx: Context, userId: string, workspaceId: string) {
  await requireWorkspaceRole(ctx, userId, workspaceId, ["owner"]);

  // see deleteProject: runs must go before the versions they pin
  await ctx.db.transaction(async (tx) => {
    await tx
      .delete(experimentsTable)
      .where(
        inArray(
          experimentsTable.projectId,
          tx
            .select({ id: projectsTable.id })
            .from(projectsTable)
            .where(eq(projectsTable.workspaceId, workspaceId)),
        ),
      );
    await tx.delete(workspacesTable).where(eq(workspacesTable.id, workspaceId));
  });

  return { success: true as const };
}
