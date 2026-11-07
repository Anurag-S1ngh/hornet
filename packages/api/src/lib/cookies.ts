import { ENV } from "../config/env.server";
import type { Context, CookieOptions } from "../trpc/context";
import {
  ACCESS_COOKIE_NAME,
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_COOKIE_NAME,
  REFRESH_TOKEN_TTL_SECONDS,
} from "./session";

export function baseCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: ENV.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  };
}

export function setAccessCookie(ctx: Context, accessToken: string) {
  ctx.cookies.set(ACCESS_COOKIE_NAME, accessToken, {
    ...baseCookieOptions(),
    maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000,
  });
}

export function setSessionCookies(ctx: Context, accessToken: string, refreshToken: string) {
  setAccessCookie(ctx, accessToken);
  ctx.cookies.set(REFRESH_COOKIE_NAME, refreshToken, {
    ...baseCookieOptions(),
    maxAge: REFRESH_TOKEN_TTL_SECONDS * 1000,
  });
}

export function clearSessionCookies(ctx: Context) {
  const options = baseCookieOptions();

  ctx.cookies.clear(ACCESS_COOKIE_NAME, options);
  ctx.cookies.clear(REFRESH_COOKIE_NAME, options);
}
