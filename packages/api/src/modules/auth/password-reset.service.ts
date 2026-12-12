import { TRPCError } from "@trpc/server";
import { and, eq, gt, isNull } from "drizzle-orm";
import { passwordResetTokensTable, sessionsTable, usersTable } from "@hornet/db/schema";
import { appUrl, renderEmail, sendEmail } from "../../lib/email";
import { hashPassword } from "../../lib/password";
import { consume, type RateLimit } from "../../lib/rate-limit";
import { generateRefreshToken, hashToken } from "../../lib/session";
import type { Context } from "../../trpc/context";
import type { RequestPasswordResetInput, ResetPasswordInput } from "./auth.schema";

const TOKEN_TTL_MS = 60 * 60 * 1000;

const limits = {
  requestPerIp: (ip: string): RateLimit => ({
    key: `reset-req:ip:${ip}`,
    limit: 10,
    windowSeconds: 3600,
  }),
  requestPerEmail: (email: string): RateLimit => ({
    key: `reset-req:email:${email}`,
    limit: 3,
    windowSeconds: 3600,
  }),
  confirmPerIp: (ip: string): RateLimit => ({
    key: `reset-confirm:ip:${ip}`,
    limit: 20,
    windowSeconds: 900,
  }),
};

const invalidLink = () =>
  new TRPCError({
    code: "BAD_REQUEST",
    message: "This reset link is invalid or has expired. Request a new one.",
  });

/**
 * Always resolves the same way whether or not the email has an account, and sends the email in
 * the background, so neither the response nor its timing reveals which emails are registered.
 */
export async function requestPasswordReset(ctx: Context, input: RequestPasswordResetInput) {
  if (ctx.ip) await consume(ctx.db, limits.requestPerIp(ctx.ip));
  await consume(ctx.db, limits.requestPerEmail(input.email));

  const [user] = await ctx.db
    .select({ id: usersTable.id, name: usersTable.name, email: usersTable.email })
    .from(usersTable)
    .where(eq(usersTable.email, input.email))
    .limit(1);

  if (user) {
    const token = generateRefreshToken();
    const [created] = await ctx.db.transaction(async (tx) => {
      // only the newest link works
      await tx
        .delete(passwordResetTokensTable)
        .where(
          and(
            eq(passwordResetTokensTable.userId, user.id),
            isNull(passwordResetTokensTable.usedAt),
          ),
        );
      return tx
        .insert(passwordResetTokensTable)
        .values({
          userId: user.id,
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + TOKEN_TTL_MS),
        })
        .returning({ id: passwordResetTokensTable.id });
    });

    const url = appUrl(`/reset-password?token=${encodeURIComponent(token)}`);
    const { text, html } = renderEmail({
      heading: "Reset your password",
      paragraphs: [
        `Hi ${user.name},`,
        "Someone asked to reset the password for your Hornet account. Use the button below to choose a new one. The link works once and expires in 1 hour.",
      ],
      action: { label: "Choose a new password", url },
      footer: "If you didn't ask for this, you can ignore this email; your password won't change.",
    });

    void sendEmail({
      to: user.email,
      subject: "Reset your Hornet password",
      text,
      html,
      idempotencyKey: `password-reset-${created?.id}`,
    }).catch((error: unknown) => {
      console.error(
        "[email] password reset failed",
        error instanceof Error ? error.message : error,
      );
    });
  }

  return { success: true as const };
}

/** Sets a new password from a valid link, burns the link, and signs out every session. */
export async function resetPassword(ctx: Context, input: ResetPasswordInput) {
  if (ctx.ip) await consume(ctx.db, limits.confirmPerIp(ctx.ip));

  const passwordHash = await hashPassword(input.password);

  await ctx.db.transaction(async (tx) => {
    // claiming the token in the UPDATE makes concurrent uses of one link race-safe
    const [token] = await tx
      .update(passwordResetTokensTable)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(passwordResetTokensTable.tokenHash, hashToken(input.token)),
          isNull(passwordResetTokensTable.usedAt),
          gt(passwordResetTokensTable.expiresAt, new Date()),
        ),
      )
      .returning({ userId: passwordResetTokensTable.userId });

    if (!token) throw invalidLink();

    await tx
      .update(usersTable)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(usersTable.id, token.userId));
    await tx.delete(sessionsTable).where(eq(sessionsTable.userId, token.userId));
  });

  return { success: true as const };
}
