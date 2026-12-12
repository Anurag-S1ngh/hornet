import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import type { Database } from "@hornet/db";

export type RateLimit = {
  /** counter namespace and subject, e.g. `login:ip:203.0.113.7` */
  key: string;
  limit: number;
  windowSeconds: number;
};

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

function windowStart(windowSeconds: number, now = Date.now()) {
  const size = windowSeconds * 1000;
  return new Date(Math.floor(now / size) * size);
}

/**
 * Counts one hit against a fixed window and returns the new total. Stored in Postgres so the
 * limit holds across API restarts and replicas. The increment is a single atomic upsert.
 */
export async function hit(db: Database, rule: RateLimit, now = Date.now()) {
  const start = windowStart(rule.windowSeconds, now);
  const [row] = rowsOf(
    await db.execute(sql`
      insert into auth_rate_limits (key, window_start, count)
      values (${rule.key}, ${start.toISOString()}::timestamptz, 1)
      on conflict (key, window_start) do update set count = auth_rate_limits.count + 1
      returning count
    `),
  );
  const count = Number(row?.count ?? 0);

  // first hit of a new window: clear this key's stale windows so the table stays small
  if (count === 1) {
    await db.execute(sql`
      delete from auth_rate_limits
      where key = ${rule.key} and window_start < ${start.toISOString()}::timestamptz
    `);
  }

  return count;
}

/** Current count without incrementing. */
export async function peek(db: Database, rule: RateLimit, now = Date.now()) {
  const start = windowStart(rule.windowSeconds, now);
  const [row] = rowsOf(
    await db.execute(sql`
      select count from auth_rate_limits
      where key = ${rule.key} and window_start = ${start.toISOString()}::timestamptz
    `),
  );
  return Number(row?.count ?? 0);
}

export function tooManyRequests(rule: RateLimit, now = Date.now()) {
  const resetAt = windowStart(rule.windowSeconds, now).getTime() + rule.windowSeconds * 1000;
  const minutes = Math.max(1, Math.ceil((resetAt - now) / 60_000));
  return new TRPCError({
    code: "TOO_MANY_REQUESTS",
    message: `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
  });
}

/** Counts a hit and throws TOO_MANY_REQUESTS once the window's limit is exceeded. */
export async function consume(db: Database, rule: RateLimit, now = Date.now()) {
  if ((await hit(db, rule, now)) > rule.limit) {
    throw tooManyRequests(rule, now);
  }
}

/** Throws if the window's limit is already used up, without counting this request. */
export async function assertUnder(db: Database, rule: RateLimit, now = Date.now()) {
  if ((await peek(db, rule, now)) >= rule.limit) {
    throw tooManyRequests(rule, now);
  }
}

const FIFTEEN_MINUTES = 15 * 60;
const ONE_HOUR = 60 * 60;

/** Auth limits. Per-IP limits bound one client; the per-email limit bounds attacks spread across IPs. */
export const authLimits = {
  loginPerIp: (ip: string): RateLimit => ({
    key: `login:ip:${ip}`,
    limit: 30,
    windowSeconds: FIFTEEN_MINUTES,
  }),
  loginFailuresPerEmail: (email: string): RateLimit => ({
    key: `login-fail:email:${email}`,
    limit: 10,
    windowSeconds: FIFTEEN_MINUTES,
  }),
  signupPerIp: (ip: string): RateLimit => ({
    key: `signup:ip:${ip}`,
    limit: 10,
    windowSeconds: ONE_HOUR,
  }),
};
