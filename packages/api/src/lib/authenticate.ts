import { and, eq, gt } from "drizzle-orm";
import type { Database } from "@hornet/db";
import { sessionsTable } from "@hornet/db/schema";

import { verifyAccessToken } from "./jwt";

export type AuthenticatedUser = { id: string; email: string; name: string };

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

  return { id: payload.sub, email: payload.email, name: payload.name };
}
