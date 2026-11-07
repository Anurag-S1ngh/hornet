import type { Database } from "@hornet/db";

import type { AuthUser } from "../modules/auth/auth.types";

export type CookieOptions = {
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: "lax" | "strict" | "none";
  path?: string;
  maxAge?: number;
};

export type Context = {
  db: Database;
  user: AuthUser | null;
  cookies: {
    get(name: string): string | undefined;
    set(name: string, value: string, options?: CookieOptions): void;
    clear(name: string, options?: CookieOptions): void;
  };
};
