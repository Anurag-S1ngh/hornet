import { and, desc, eq, gt, lt, notInArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { sessionsTable, usersTable } from "@hornet/db/schema";
import { clearSessionCookies, setAccessCookie, setSessionCookies } from "../../lib/cookies";
import { isUniqueViolation } from "../../lib/db-errors";
import { signAccessToken } from "../../lib/jwt";
import { hashPassword, verifyPassword } from "../../lib/password";
import { assertUnder, authLimits, consume, hit } from "../../lib/rate-limit";
import {
  generateRefreshToken,
  hashToken,
  MAX_SESSIONS_PER_USER,
  REFRESH_COOKIE_NAME,
  REFRESH_ROTATE_THRESHOLD_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
} from "../../lib/session";
import type { Context } from "../../trpc/context";
import { createDefaultWorkspace } from "../workspaces/workspaces.service";
import type { LoginInput, SignupInput } from "./auth.schema";
import type { AuthResult, AuthUser } from "./auth.types";

function toAuthUser(user: AuthUser): AuthUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
  };
}

async function createRefreshSession(ctx: Context, userId: string, refreshToken: string) {
  const tokenHash = hashToken(refreshToken);
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000);

  const [session] = await ctx.db
    .insert(sessionsTable)
    .values({ userId, tokenHash, expiresAt })
    .returning({ id: sessionsTable.id });

  if (!session) {
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Failed to create session" });
  }

  return session.id;
}

async function pruneSessions(ctx: Context, userId: string) {
  await ctx.db
    .delete(sessionsTable)
    .where(and(eq(sessionsTable.userId, userId), lt(sessionsTable.expiresAt, new Date())));

  const keep = await ctx.db
    .select({ id: sessionsTable.id })
    .from(sessionsTable)
    .where(eq(sessionsTable.userId, userId))
    .orderBy(desc(sessionsTable.createdAt))
    .limit(MAX_SESSIONS_PER_USER);

  if (keep.length === 0) {
    return;
  }

  await ctx.db.delete(sessionsTable).where(
    and(
      eq(sessionsTable.userId, userId),
      notInArray(
        sessionsTable.id,
        keep.map((row) => row.id),
      ),
    ),
  );
}

async function findSessionUser(ctx: Context, refreshToken: string) {
  const tokenHash = hashToken(refreshToken);
  const [session] = await ctx.db
    .select()
    .from(sessionsTable)
    .where(and(eq(sessionsTable.tokenHash, tokenHash), gt(sessionsTable.expiresAt, new Date())))
    .limit(1);

  if (!session) {
    return null;
  }

  const [user] = await ctx.db
    .select({
      id: usersTable.id,
      email: usersTable.email,
      name: usersTable.name,
    })
    .from(usersTable)
    .where(eq(usersTable.id, session.userId))
    .limit(1);

  if (!user) {
    await ctx.db.delete(sessionsTable).where(eq(sessionsTable.id, session.id));

    return null;
  }

  return { session, user: toAuthUser(user) };
}

export async function signup(ctx: Context, input: SignupInput): Promise<AuthResult> {
  if (ctx.ip) {
    await consume(ctx.db, authLimits.signupPerIp(ctx.ip));
  }

  const existing = await ctx.db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.email, input.email))
    .limit(1);

  if (existing.length > 0) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "An account with this email already exists",
    });
  }

  const passwordHash = await hashPassword(input.password);
  const refreshToken = generateRefreshToken();

  let user: AuthUser;
  let sessionId: string;

  try {
    ({ user, sessionId } = await ctx.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(usersTable)
        .values({
          name: input.name,
          email: input.email,
          passwordHash,
        })
        .returning({
          id: usersTable.id,
          email: usersTable.email,
          name: usersTable.name,
        });

      if (!created) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to create user",
        });
      }

      // every new account starts with a workspace it owns
      await createDefaultWorkspace(tx, created);

      const tokenHash = hashToken(refreshToken);
      const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000);

      const [session] = await tx
        .insert(sessionsTable)
        .values({ userId: created.id, tokenHash, expiresAt })
        .returning({ id: sessionsTable.id });

      if (!session) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to create session",
        });
      }

      return { user: created, sessionId: session.id };
    }));
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "An account with this email already exists",
      });
    }

    throw error;
  }

  const safeUser = toAuthUser(user);
  const accessToken = await signAccessToken(safeUser, sessionId);

  setSessionCookies(ctx, accessToken, refreshToken);

  return { user: safeUser };
}

export async function login(ctx: Context, input: LoginInput): Promise<AuthResult> {
  // checked before the (deliberately slow) password hash, so floods cost little CPU
  if (ctx.ip) {
    await consume(ctx.db, authLimits.loginPerIp(ctx.ip));
  }
  const emailLimit = authLimits.loginFailuresPerEmail(input.email);
  await assertUnder(ctx.db, emailLimit);

  const [user] = await ctx.db
    .select()
    .from(usersTable)
    .where(eq(usersTable.email, input.email))
    .limit(1);

  if (!user) {
    await hit(ctx.db, emailLimit);
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Invalid email or password",
    });
  }

  const passwordValid = await verifyPassword(input.password, user.passwordHash);

  if (!passwordValid) {
    await hit(ctx.db, emailLimit);
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Invalid email or password",
    });
  }

  const safeUser = toAuthUser(user);
  const refreshToken = generateRefreshToken();

  const sessionId = await createRefreshSession(ctx, user.id, refreshToken);
  await pruneSessions(ctx, user.id);

  const accessToken = await signAccessToken(safeUser, sessionId);

  setSessionCookies(ctx, accessToken, refreshToken);

  return { user: safeUser };
}

export async function refresh(ctx: Context): Promise<AuthResult> {
  const refreshToken = ctx.cookies.get(REFRESH_COOKIE_NAME);

  if (!refreshToken) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Missing refresh token",
    });
  }

  const found = await findSessionUser(ctx, refreshToken);

  if (!found) {
    clearSessionCookies(ctx);

    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Invalid or expired session",
    });
  }

  const remainingSeconds = Math.floor((found.session.expiresAt.getTime() - Date.now()) / 1000);

  if (remainingSeconds > REFRESH_ROTATE_THRESHOLD_SECONDS) {
    const accessToken = await signAccessToken(found.user, found.session.id);

    setAccessCookie(ctx, accessToken);

    return { user: found.user };
  }

  const nextRefreshToken = generateRefreshToken();
  const nextTokenHash = hashToken(nextRefreshToken);
  const nextExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000);

  await ctx.db
    .update(sessionsTable)
    .set({
      tokenHash: nextTokenHash,
      expiresAt: nextExpiresAt,
    })
    .where(eq(sessionsTable.id, found.session.id));

  const accessToken = await signAccessToken(found.user, found.session.id);

  setSessionCookies(ctx, accessToken, nextRefreshToken);

  return { user: found.user };
}

export async function logout(ctx: Context): Promise<{ success: true }> {
  const refreshToken = ctx.cookies.get(REFRESH_COOKIE_NAME);

  if (refreshToken) {
    const tokenHash = hashToken(refreshToken);

    await ctx.db.delete(sessionsTable).where(eq(sessionsTable.tokenHash, tokenHash));
  }

  clearSessionCookies(ctx);

  return { success: true };
}

export async function logoutAll(ctx: Context, userId: string): Promise<{ success: true }> {
  await ctx.db.delete(sessionsTable).where(eq(sessionsTable.userId, userId));

  clearSessionCookies(ctx);

  return { success: true };
}

export async function getProfile(ctx: Context, userId: string): Promise<AuthUser> {
  const [user] = await ctx.db
    .select({
      id: usersTable.id,
      email: usersTable.email,
      name: usersTable.name,
    })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);

  if (!user) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "User no longer exists",
    });
  }

  return toAuthUser(user);
}

export async function getSession(ctx: Context): Promise<AuthUser | null> {
  if (ctx.user) {
    return ctx.user;
  }

  const refreshToken = ctx.cookies.get(REFRESH_COOKIE_NAME);
  if (!refreshToken) {
    return null;
  }

  const found = await findSessionUser(ctx, refreshToken);
  if (!found) {
    return null;
  }

  const accessToken = await signAccessToken(found.user, found.session.id);
  setAccessCookie(ctx, accessToken);

  return found.user;
}
