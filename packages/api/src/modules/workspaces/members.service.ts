import { TRPCError } from "@trpc/server";
import { and, asc, eq, sql } from "drizzle-orm";
import { usersTable, workspaceMembersTable } from "@hornet/db/schema";
import { isUniqueViolation } from "../../lib/db-errors";
import { requireWorkspaceRole, type WorkspaceRole } from "../../lib/workspace-access";
import type { Context } from "../../trpc/context";
import type { AddMemberInput, RemoveMemberInput, UpdateMemberRoleInput } from "./members.schema";

/*
 * Membership rules
 * - Any member can see who else is in the workspace.
 * - Owners and admins add existing accounts by email and manage members.
 * - Only owners can grant the owner role or change/remove another owner.
 * - Anyone can remove themselves (leave).
 * - A workspace always keeps at least one owner. The check locks the owner rows inside the
 *   transaction so two concurrent demotions cannot both pass it.
 */

const forbidden = (message: string) => new TRPCError({ code: "FORBIDDEN", message });

const memberColumns = {
  userId: workspaceMembersTable.userId,
  name: usersTable.name,
  email: usersTable.email,
  role: workspaceMembersTable.role,
  joinedAt: workspaceMembersTable.createdAt,
};

function toMemberOutput<T extends { joinedAt: Date }>(member: T) {
  return { ...member, joinedAt: member.joinedAt.toISOString() };
}

type Tx = Parameters<Parameters<Context["db"]["transaction"]>[0]>[0];

async function findMember(db: Context["db"] | Tx, workspaceId: string, userId: string) {
  const [member] = await db
    .select({ role: workspaceMembersTable.role })
    .from(workspaceMembersTable)
    .where(
      and(
        eq(workspaceMembersTable.workspaceId, workspaceId),
        eq(workspaceMembersTable.userId, userId),
      ),
    )
    .limit(1);

  if (!member) {
    throw new TRPCError({ code: "NOT_FOUND", message: "That person is not a member" });
  }

  return member;
}

/** Throws unless at least one owner other than `userId` remains. Locks the owner rows. */
async function assertAnotherOwner(tx: Tx, workspaceId: string, userId: string) {
  const owners = await tx
    .select({ userId: workspaceMembersTable.userId })
    .from(workspaceMembersTable)
    .where(
      and(
        eq(workspaceMembersTable.workspaceId, workspaceId),
        eq(workspaceMembersTable.role, "owner"),
      ),
    )
    .for("update");

  if (!owners.some((owner) => owner.userId !== userId)) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "A workspace needs at least one owner. Make someone else an owner first.",
    });
  }
}

/** Admins may manage admins and members; only owners may touch the owner role. */
export function assertCanManage(
  actorRole: WorkspaceRole,
  targetRole: WorkspaceRole,
  nextRole?: WorkspaceRole,
) {
  if (actorRole === "owner") return;
  if (targetRole === "owner" || nextRole === "owner") {
    throw forbidden("Only owners can change or remove an owner, or grant the owner role");
  }
}

export async function listMembers(ctx: Context, userId: string, workspaceId: string) {
  await requireWorkspaceRole(ctx, userId, workspaceId);

  const members = await ctx.db
    .select(memberColumns)
    .from(workspaceMembersTable)
    .innerJoin(usersTable, eq(usersTable.id, workspaceMembersTable.userId))
    .where(eq(workspaceMembersTable.workspaceId, workspaceId))
    .orderBy(
      sql`case ${workspaceMembersTable.role} when 'owner' then 0 when 'admin' then 1 else 2 end`,
      asc(usersTable.name),
    );

  return members.map(toMemberOutput);
}

export async function addMember(ctx: Context, userId: string, input: AddMemberInput) {
  const actor = await requireWorkspaceRole(ctx, userId, input.workspaceId, ["owner", "admin"]);
  assertCanManage(actor.role, "member", input.role);

  const [user] = await ctx.db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.email, input.email))
    .limit(1);

  if (!user) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "No Hornet account uses that email. Ask them to sign up first.",
    });
  }

  try {
    await ctx.db.insert(workspaceMembersTable).values({
      workspaceId: input.workspaceId,
      userId: user.id,
      role: input.role,
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new TRPCError({ code: "CONFLICT", message: "That person is already a member" });
    }
    throw error;
  }

  const [member] = await ctx.db
    .select(memberColumns)
    .from(workspaceMembersTable)
    .innerJoin(usersTable, eq(usersTable.id, workspaceMembersTable.userId))
    .where(
      and(
        eq(workspaceMembersTable.workspaceId, input.workspaceId),
        eq(workspaceMembersTable.userId, user.id),
      ),
    )
    .limit(1);

  return toMemberOutput(member!);
}

export async function updateMemberRole(ctx: Context, userId: string, input: UpdateMemberRoleInput) {
  const actor = await requireWorkspaceRole(ctx, userId, input.workspaceId, ["owner", "admin"]);

  await ctx.db.transaction(async (tx) => {
    const target = await findMember(tx, input.workspaceId, input.userId);
    assertCanManage(actor.role, target.role, input.role);

    if (target.role === input.role) return;
    if (target.role === "owner") {
      await assertAnotherOwner(tx, input.workspaceId, input.userId);
    }

    await tx
      .update(workspaceMembersTable)
      .set({ role: input.role })
      .where(
        and(
          eq(workspaceMembersTable.workspaceId, input.workspaceId),
          eq(workspaceMembersTable.userId, input.userId),
        ),
      );
  });

  return { success: true as const };
}

export async function removeMember(ctx: Context, userId: string, input: RemoveMemberInput) {
  const leaving = input.userId === userId;
  const actor = await requireWorkspaceRole(
    ctx,
    userId,
    input.workspaceId,
    leaving ? undefined : ["owner", "admin"],
  );

  await ctx.db.transaction(async (tx) => {
    const target = await findMember(tx, input.workspaceId, input.userId);
    if (!leaving) assertCanManage(actor.role, target.role);

    if (target.role === "owner") {
      await assertAnotherOwner(tx, input.workspaceId, input.userId);
    }

    await tx
      .delete(workspaceMembersTable)
      .where(
        and(
          eq(workspaceMembersTable.workspaceId, input.workspaceId),
          eq(workspaceMembersTable.userId, input.userId),
        ),
      );
  });

  return { success: true as const };
}
