import { TRPCError } from "@trpc/server";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import {
  usersTable,
  workspaceInvitationsTable,
  workspaceMembersTable,
  workspacesTable,
} from "@hornet/db/schema";
import { appUrl, renderEmail, sendEmail } from "../../lib/email";
import { consume } from "../../lib/rate-limit";
import { generateRefreshToken, hashToken } from "../../lib/session";
import { requireWorkspaceRole } from "../../lib/workspace-access";
import type { Context } from "../../trpc/context";
import type { InviteMemberInput } from "./members.schema";
import { addMember, assertCanManage } from "./members.service";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const invalidLink = () =>
  new TRPCError({
    code: "BAD_REQUEST",
    message: "This invitation is invalid, expired, or already used. Ask for a new one.",
  });

/**
 * Adds an existing account straight away; otherwise emails a single-use invitation link.
 * The link is the credential: the app does not verify email ownership, so accounts are never
 * joined to a workspace just because they signed up with an invited address.
 */
export async function inviteMember(ctx: Context, userId: string, input: InviteMemberInput) {
  const actor = await requireWorkspaceRole(ctx, userId, input.workspaceId, ["owner", "admin"]);
  assertCanManage(actor.role, "member", input.role);

  const [existing] = await ctx.db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.email, input.email))
    .limit(1);
  if (existing) {
    return { status: "added" as const, member: await addMember(ctx, userId, input) };
  }

  // bounds how many emails one person can make Hornet send
  await consume(ctx.db, { key: `invite:user:${userId}`, limit: 20, windowSeconds: 3600 });

  const token = generateRefreshToken();
  const [workspace] = await ctx.db
    .select({ name: workspacesTable.name })
    .from(workspacesTable)
    .where(eq(workspacesTable.id, input.workspaceId))
    .limit(1);
  const [inviter] = await ctx.db
    .select({ name: usersTable.name })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);

  const [invitation] = await ctx.db.transaction(async (tx) => {
    // re-inviting replaces the open invitation, which also invalidates its old link
    await tx
      .delete(workspaceInvitationsTable)
      .where(
        and(
          eq(workspaceInvitationsTable.workspaceId, input.workspaceId),
          eq(workspaceInvitationsTable.email, input.email),
          isNull(workspaceInvitationsTable.acceptedAt),
        ),
      );
    return tx
      .insert(workspaceInvitationsTable)
      .values({
        workspaceId: input.workspaceId,
        email: input.email,
        role: input.role,
        tokenHash: hashToken(token),
        invitedBy: userId,
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      })
      .returning({ id: workspaceInvitationsTable.id });
  });

  const workspaceName = workspace?.name ?? "a workspace";
  const inviterName = inviter?.name ?? "A teammate";
  const { text, html } = renderEmail({
    heading: `Join ${workspaceName} on Hornet`,
    paragraphs: [
      `${inviterName} invited you to the ${workspaceName} workspace as ${input.role === "admin" ? "an admin" : `a ${input.role}`}.`,
      "Hornet is where your team versions datasets and agents, runs evaluations, and compares results. Open the link to sign in or create an account and join. It expires in 7 days.",
    ],
    action: {
      label: "Accept invitation",
      url: appUrl(`/invite?token=${encodeURIComponent(token)}`),
    },
    footer: "If you weren't expecting this, you can ignore it.",
  });
  void sendEmail({
    to: input.email,
    subject: `${inviterName} invited you to ${workspaceName} on Hornet`,
    text,
    html,
    idempotencyKey: `invite-${invitation?.id}`,
  }).catch((error: unknown) => {
    console.error("[email] invitation failed", error instanceof Error ? error.message : error);
  });

  return { status: "invited" as const, email: input.email };
}

export async function listInvitations(ctx: Context, userId: string, workspaceId: string) {
  await requireWorkspaceRole(ctx, userId, workspaceId, ["owner", "admin"]);

  const rows = await ctx.db
    .select({
      id: workspaceInvitationsTable.id,
      email: workspaceInvitationsTable.email,
      role: workspaceInvitationsTable.role,
      invitedBy: usersTable.name,
      expiresAt: workspaceInvitationsTable.expiresAt,
    })
    .from(workspaceInvitationsTable)
    .leftJoin(usersTable, eq(usersTable.id, workspaceInvitationsTable.invitedBy))
    .where(
      and(
        eq(workspaceInvitationsTable.workspaceId, workspaceId),
        isNull(workspaceInvitationsTable.acceptedAt),
      ),
    )
    .orderBy(desc(workspaceInvitationsTable.createdAt));

  const now = Date.now();
  return rows.map((row) => ({
    ...row,
    expiresAt: row.expiresAt.toISOString(),
    expired: row.expiresAt.getTime() <= now,
  }));
}

export async function revokeInvitation(ctx: Context, userId: string, invitationId: string) {
  const [invitation] = await ctx.db
    .select({
      workspaceId: workspaceInvitationsTable.workspaceId,
      role: workspaceInvitationsTable.role,
    })
    .from(workspaceInvitationsTable)
    .where(eq(workspaceInvitationsTable.id, invitationId))
    .limit(1);
  if (!invitation) throw new TRPCError({ code: "NOT_FOUND", message: "Invitation not found" });

  const actor = await requireWorkspaceRole(ctx, userId, invitation.workspaceId, ["owner", "admin"]);
  assertCanManage(actor.role, invitation.role);

  await ctx.db
    .delete(workspaceInvitationsTable)
    .where(eq(workspaceInvitationsTable.id, invitationId));
  return { success: true as const };
}

/** What the invite page shows before signing in. Only reachable with the secret token. */
export async function previewInvitation(ctx: Context, token: string) {
  const [invitation] = await ctx.db
    .select({
      workspaceName: workspacesTable.name,
      invitedBy: usersTable.name,
      role: workspaceInvitationsTable.role,
      email: workspaceInvitationsTable.email,
    })
    .from(workspaceInvitationsTable)
    .innerJoin(workspacesTable, eq(workspacesTable.id, workspaceInvitationsTable.workspaceId))
    .leftJoin(usersTable, eq(usersTable.id, workspaceInvitationsTable.invitedBy))
    .where(
      and(
        eq(workspaceInvitationsTable.tokenHash, hashToken(token)),
        isNull(workspaceInvitationsTable.acceptedAt),
        gt(workspaceInvitationsTable.expiresAt, new Date()),
      ),
    )
    .limit(1);

  if (!invitation) throw invalidLink();
  return invitation;
}

/** Joins the signed-in user to the workspace and burns the link. */
export async function acceptInvitation(ctx: Context, userId: string, token: string) {
  return ctx.db.transaction(async (tx) => {
    // claiming in the UPDATE makes a link usable exactly once, even under concurrent clicks
    const [invitation] = await tx
      .update(workspaceInvitationsTable)
      .set({ acceptedAt: new Date() })
      .where(
        and(
          eq(workspaceInvitationsTable.tokenHash, hashToken(token)),
          isNull(workspaceInvitationsTable.acceptedAt),
          gt(workspaceInvitationsTable.expiresAt, new Date()),
        ),
      )
      .returning({
        workspaceId: workspaceInvitationsTable.workspaceId,
        role: workspaceInvitationsTable.role,
      });
    if (!invitation) throw invalidLink();

    // already a member: keep the existing role rather than silently changing it
    await tx
      .insert(workspaceMembersTable)
      .values({ workspaceId: invitation.workspaceId, userId, role: invitation.role })
      .onConflictDoNothing();

    return { workspaceId: invitation.workspaceId };
  });
}
