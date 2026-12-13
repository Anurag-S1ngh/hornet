import { createHash } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { Database } from "@hornet/db";
import { apiKeysTable, sessionsTable } from "@hornet/db/schema";

import { verifyAccessToken } from "./jwt";

export type AuthenticatedUser = { id: string; email: string; name: string; sessionId: string };

/**
 * Resolves the user for an access token. The JWT signature alone is not enough: the session it
 * was issued for must still exist, so logging out (or logging out everywhere) revokes access
 * immediately instead of when the 15-minute token expires. One primary-key lookup per request.
 */
export async function authenticate(
  db: Database,
  accessToken: string | undefined,
): Promise<AuthenticatedUser | null> {
  if (!accessToken) {
    return null;
  }

  const payload = await verifyAccessToken(accessToken);
  if (!payload) {
    return null;
  }

  const [session] = await db
    .select({ id: sessionsTable.id })
    .from(sessionsTable)
    .where(
      and(
        eq(sessionsTable.id, payload.sid),
        eq(sessionsTable.userId, payload.sub),
        gt(sessionsTable.expiresAt, new Date()),
      ),
    )
    .limit(1);

  if (!session) {
    return null;
  }

  return { id: payload.sub, email: payload.email, name: payload.name, sessionId: payload.sid };
}

const API_KEY_PATTERN = /^Bearer\s+(hrnt_[A-Za-z0-9_-]{20,})\s*$/;

const LAST_USED_RESOLUTION_MS = 60_000;

/**
 * Resolves a project API key from an `Authorization: Bearer hrnt_...` header. Keys are stored as
 * SHA-256 hashes, so the lookup is by hash. Returns null for a missing, malformed, revoked or
 * expired key. Records when the key was last used, at most once a minute so busy keys don't write
 * on every request.
 */
export async function authenticateApiKey(
  db: Database,
  authorization: string | undefined,
  now = new Date(),
): Promise<{ id: string; projectId: string; access: "read" | "write" } | null> {
  const key = authorization?.match(API_KEY_PATTERN)?.[1];
  if (!key) {
    return null;
  }

  const keyHash = createHash("sha256").update(key).digest("hex");
  const [apiKey] = await db
    .select({
      id: apiKeysTable.id,
      projectId: apiKeysTable.projectId,
      access: apiKeysTable.access,
      expiresAt: apiKeysTable.expiresAt,
      lastUsedAt: apiKeysTable.lastUsedAt,
    })
    .from(apiKeysTable)
    .where(eq(apiKeysTable.keyHash, keyHash))
    .limit(1);

  if (!apiKey || (apiKey.expiresAt && apiKey.expiresAt <= now)) {
    return null;
  }

  if (
    !apiKey.lastUsedAt ||
    now.getTime() - apiKey.lastUsedAt.getTime() >= LAST_USED_RESOLUTION_MS
  ) {
    await db.update(apiKeysTable).set({ lastUsedAt: now }).where(eq(apiKeysTable.id, apiKey.id));
  }

  return {
    id: apiKey.id,
    projectId: apiKey.projectId,
    access: apiKey.access === "read" ? "read" : "write",
  };
}
