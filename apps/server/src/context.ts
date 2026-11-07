import type { Context as ApiContext } from "@hornet/api";
import { verifyAccessToken } from "@hornet/api/lib/jwt";
import { ACCESS_COOKIE_NAME } from "@hornet/api/lib/session";
import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";

import { db } from "./services";

export async function createContext(opts: CreateExpressContextOptions): Promise<ApiContext> {
  const cookies = (opts.req.cookies ?? {}) as Record<string, string | undefined>;
  const accessToken = cookies[ACCESS_COOKIE_NAME];
  const payload = accessToken ? await verifyAccessToken(accessToken) : null;

  return {
    db,
    user: payload
      ? {
          id: payload.sub,
          email: payload.email,
          name: payload.name,
        }
      : null,
    cookies: {
      get: (name) => cookies[name],
      set: (name, value, options) => opts.res.cookie(name, value, options ?? {}),
      clear: (name, options) => opts.res.clearCookie(name, options ?? {}),
    },
  };
}

export type Context = Awaited<ReturnType<typeof createContext>>;
