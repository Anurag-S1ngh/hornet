import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import { authLimits, hit } from "../../lib/rate-limit";
import type { Context } from "../../trpc/context";
import { t } from "../../trpc/init";
import { appRouter } from "../../trpc/routers";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);
const createCaller = t.createCallerFactory(appRouter);
const password = "correct horse battery";

describe.skipIf(!DATABASE_URL)("auth rate limits", () => {
  let db: Database;
  let ipCounter = 0;

  /** each caller gets its own IP unless one is given, so tests don't share IP budgets */
  function client(ip = `198.51.100.${suffix}.${ipCounter++}`) {
    const ctx: Context = {
      db,
      user: null,
      ip,
      cookies: { get: () => undefined, set: () => {}, clear: () => {} },
    };
    return createCaller(ctx);
  }

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
  });

  afterAll(async () => {
    await db.execute(sql`delete from users where email like ${"rl-%-" + suffix + "@example.com"}`);
    await db.execute(sql`delete from auth_rate_limits where key like ${"%" + suffix + "%"}`);
  });

  test("blocks an email after 10 failed logins, even with the right password", async () => {
    const email = `rl-victim-${suffix}@example.com`;
    await client().auth.signup({ name: "Victim", email, password });

    for (let i = 0; i < 10; i += 1) {
      // a different IP each time: per-email limiting must hold against distributed guessing
      await expect(
        client().auth.login({ email, password: `wrong-guess-${i}` }),
      ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    }

    await expect(client().auth.login({ email, password })).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
  });

  test("successful logins do not use up the failure budget", async () => {
    const email = `rl-regular-${suffix}@example.com`;
    await client().auth.signup({ name: "Regular", email, password });

    for (let i = 0; i < 12; i += 1) {
      await client().auth.login({ email, password });
    }
  });

  test("unknown emails count as failures too, so probing is limited", async () => {
    const email = `rl-ghost-${suffix}@example.com`;
    for (let i = 0; i < 10; i += 1) {
      await expect(client().auth.login({ email, password })).rejects.toMatchObject({
        code: "UNAUTHORIZED",
      });
    }
    await expect(client().auth.login({ email, password })).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
  });

  test("limits login attempts per IP across different emails", async () => {
    const ip = `203.0.113.${suffix}`;
    for (let i = 0; i < 30; i += 1) {
      await expect(
        client(ip).auth.login({ email: `rl-spray${i}-${suffix}@example.com`, password }),
      ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    }
    await expect(
      client(ip).auth.login({ email: `rl-spray-last-${suffix}@example.com`, password }),
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  test("limits signups per IP", async () => {
    const ip = `192.0.2.${suffix}`;
    for (let i = 0; i < 10; i += 1) {
      await client(ip).auth.signup({
        name: "Bulk",
        email: `rl-bulk${i}-${suffix}@example.com`,
        password,
      });
    }
    await expect(
      client(ip).auth.signup({ name: "Bulk", email: `rl-bulk-x-${suffix}@example.com`, password }),
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  test("a new window starts fresh and clears the old one", async () => {
    const rule = authLimits.loginPerIp(`window-${suffix}`);
    const t0 = Date.UTC(2030, 0, 1, 12, 0, 0);
    expect(await hit(db, rule, t0)).toBe(1);
    expect(await hit(db, rule, t0 + 1000)).toBe(2);

    const next = t0 + rule.windowSeconds * 1000;
    expect(await hit(db, rule, next)).toBe(1);

    const result = await db.execute(
      sql`select count(*)::int as n from auth_rate_limits where key = ${rule.key}`,
    );
    const rows = (
      (Array.isArray(result) ? result[0] : result) as unknown as { rows: { n: number }[] }
    ).rows;
    expect(rows[0]?.n).toBe(1);
  });
});
