import { TRPCError } from "@trpc/server";
import { and, eq, ne } from "drizzle-orm";
import { sessionsTable, usersTable } from "@hornet/db/schema";
import { setAccessCookie } from "../../lib/cookies";
import { isUniqueViolation } from "../../lib/db-errors";
import { signAccessToken } from "../../lib/jwt";
import { hashPassword, verifyPassword } from "../../lib/password";
import { assertUnder, hit, type RateLimit } from "../../lib/rate-limit";
import type { Context } from "../../trpc/context";
import type { ChangeEmailInput, ChangePasswordInput, UpdateProfileInput } from "./auth.schema";
import type { AuthUser } from "./auth.types";

/** Wrong current-password guesses from a signed-in session, per account. */
const passwordChecks = (userId: string): RateLimit => ({
  key: `pwcheck:user:${userId}`,
  limit: 10,
  windowSeconds: 15 * 60,
});

const userColumns = { id: usersTable.id, email: usersTable.email, name: usersTable.name };

/** The access token carries name and email, so re-issue it after either changes. */
async function refreshAccessToken(ctx: Context, user: AuthUser) {
  if (ctx.sessionId) {
    setAccessCookie(ctx, await signAccessToken(user, ctx.sessionId));
  }
}

async function requireCurrentPassword(ctx: Context, userId: string, password: string) {
  const limit = passwordChecks(userId);
  await assertUnder(ctx.db, limit);

  const [user] = await ctx.db
    .select({ passwordHash: usersTable.passwordHash })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);

  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    await hit(ctx.db, limit);
    throw new TRPCError({ code: "BAD_REQUEST", message: "Your current password is incorrect" });
  }
}

export async function updateProfile(ctx: Context, userId: string, input: UpdateProfileInput) {
  const [user] = await ctx.db
    .update(usersTable)
    .set({ name: input.name, updatedAt: new Date() })
    .where(eq(usersTable.id, userId))
    .returning(userColumns);
  if (!user) throw new TRPCError({ code: "UNAUTHORIZED", message: "User no longer exists" });

  await refreshAccessToken(ctx, user);
  return user;
}

export async function changeEmail(ctx: Context, userId: string, input: ChangeEmailInput) {
  await requireCurrentPassword(ctx, userId, input.currentPassword);

  try {
    const [user] = await ctx.db
      .update(usersTable)
      .set({ email: input.email, updatedAt: new Date() })
      .where(eq(usersTable.id, userId))
      .returning(userColumns);
    if (!user) throw new TRPCError({ code: "UNAUTHORIZED", message: "User no longer exists" });

    await refreshAccessToken(ctx, user);
    return user;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new TRPCError({ code: "CONFLICT", message: "Another account already uses that email" });
    }
    throw error;
  }
}

/** Changes the password and signs out every other session; this one stays signed in. */
export async function changePassword(ctx: Context, userId: string, input: ChangePasswordInput) {
  await requireCurrentPassword(ctx, userId, input.currentPassword);
  const passwordHash = await hashPassword(input.newPassword);

  const signedOut = await ctx.db.transaction(async (tx) => {
    await tx
      .update(usersTable)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(usersTable.id, userId));
    return tx
      .delete(sessionsTable)
      .where(
        ctx.sessionId
          ? and(eq(sessionsTable.userId, userId), ne(sessionsTable.id, ctx.sessionId))
          : eq(sessionsTable.userId, userId),
      )
      .returning({ id: sessionsTable.id });
  });

  return { otherSessionsSignedOut: signedOut.length };
}
