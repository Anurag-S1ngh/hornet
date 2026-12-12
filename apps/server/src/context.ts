import type { Context as ApiContext } from "@hornet/api";
import { authenticate } from "@hornet/api/lib/authenticate";
import { ACCESS_COOKIE_NAME } from "@hornet/api/lib/session";
import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";

import { db } from "./services";

export async function createContext(opts: CreateExpressContextOptions): Promise<ApiContext> {
  const cookies = (opts.req.cookies ?? {}) as Record<string, string | undefined>;
  const accessToken = cookies[ACCESS_COOKIE_NAME];
  const user = await authenticate(db, accessToken);

  return {
    db,
    user,
    cookies: {
      get: (name) => cookies[name],
      set: (name, value, options) => opts.res.cookie(name, value, options ?? {}),
      clear: (name, options) => opts.res.clearCookie(name, options ?? {}),
    },
  };
}

export type Context = Awaited<ReturnType<typeof createContext>>;
