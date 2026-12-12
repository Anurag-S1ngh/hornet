import type { Context as ApiContext } from "@hornet/api";
import { authenticate, authenticateApiKey } from "@hornet/api/lib/authenticate";
import { ACCESS_COOKIE_NAME } from "@hornet/api/lib/session";
import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";

import { db } from "./services";

export async function createContext(opts: CreateExpressContextOptions): Promise<ApiContext> {
  const cookies = (opts.req.cookies ?? {}) as Record<string, string | undefined>;
  const authorization = opts.req.headers.authorization;

  // A request with an Authorization header is an API-key request; cookies are ignored so a
  // key can never be combined with a browser session. An invalid key is unauthenticated.
  const apiKey = authorization ? await authenticateApiKey(db, authorization) : null;
  const session = authorization ? null : await authenticate(db, cookies[ACCESS_COOKIE_NAME]);
  const user = session ? { id: session.id, email: session.email, name: session.name } : null;

  return {
    db,
    user,
    sessionId: session?.sessionId,
    apiKey,
    ip: opts.req.ip,
    cookies: {
      get: (name) => cookies[name],
      set: (name, value, options) => opts.res.cookie(name, value, options ?? {}),
      clear: (name, options) => opts.res.clearCookie(name, options ?? {}),
    },
  };
}

export type Context = Awaited<ReturnType<typeof createContext>>;
