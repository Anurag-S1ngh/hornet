import type { Database } from "@hornet/db";

import type { AuthUser } from "../modules/auth/auth.types";

export type CookieOptions = {
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: "lax" | "strict" | "none";
  path?: string;
  maxAge?: number;
};

/** Set when the request authenticated with a project API key instead of a user session. */
export type ApiKeyPrincipal = { id: string; projectId: string; access?: "read" | "write" };

export type Context = {
  db: Database;
  user: AuthUser | null;
  apiKey?: ApiKeyPrincipal | null;
  /** refresh-session id behind the current access token, when signed in with a session */
  sessionId?: string;
  /** client IP for rate limiting; absent in tests and non-HTTP callers */
  ip?: string;
  cookies: {
    get(name: string): string | undefined;
    set(name: string, value: string, options?: CookieOptions): void;
    clear(name: string, options?: CookieOptions): void;
  };
};
