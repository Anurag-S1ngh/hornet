import { createHash, randomBytes } from "node:crypto";

export const ACCESS_COOKIE_NAME = "hornet_access";
export const REFRESH_COOKIE_NAME = "hornet_refresh";

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

// Only rotate the refresh token in its last 7 days; otherwise renewal is access-only.
export const REFRESH_ROTATE_THRESHOLD_SECONDS = 7 * 24 * 60 * 60;

// Oldest sessions beyond this are evicted on each new login.
export const MAX_SESSIONS_PER_USER = 10;

export function generateRefreshToken() {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
