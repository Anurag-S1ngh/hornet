import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import { authenticate } from "../../lib/authenticate";
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from "../../lib/session";
import type { Context } from "../../trpc/context";
import { login, logout, logoutAll, signup } from "./auth.service";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);
const email = `sess-${suffix}@example.com`;
const password = "correct horse battery";

/** A fake browser: a cookie jar wired into a request context. */
function device(db: Database) {
  const jar = new Map<string, string>();
  const ctx: Context = {
    db,
    user: null,
    cookies: {
      get: (name) => jar.get(name),
      set: (name, value) => void jar.set(name, value),
      clear: (name) => void jar.delete(name),
    },
  };
  return {
    ctx,
    jar,
    /** what the server would resolve this device's next request to */
    whoami: () => authenticate(db, jar.get(ACCESS_COOKIE_NAME)),
    /** a request context as the server would build it */
    authed: async (): Promise<Context> => ({
      ...ctx,
      user: await authenticate(db, jar.get(ACCESS_COOKIE_NAME)),
    }),
  };
}

describe.skipIf(!DATABASE_URL)("session revocation", () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
    await signup(device(db).ctx, { name: "Sess", email, password });
  });

  afterAll(async () => {
    await db.execute(sql`delete from users where email = ${email}`);
  });

  test("a freshly issued access token authenticates", async () => {
    const laptop = device(db);
    await login(laptop.ctx, { email, password });

    expect(await laptop.whoami()).toMatchObject({ email });
  });

  test("logging out revokes that device's access token immediately, but not others", async () => {
    const laptop = device(db);
    const phone = device(db);
    await login(laptop.ctx, { email, password });
    await login(phone.ctx, { email, password });
    const laptopToken = laptop.jar.get(ACCESS_COOKIE_NAME);

    await logout(laptop.ctx);

    // a stolen copy of the old token must not keep working for its remaining 15 minutes
    expect(await authenticate(db, laptopToken)).toBeNull();
    expect(await phone.whoami()).toMatchObject({ email });
  });

  test("logging out everywhere revokes every device's access token immediately", async () => {
    const laptop = device(db);
    const phone = device(db);
    await login(laptop.ctx, { email, password });
    await login(phone.ctx, { email, password });
    const phoneToken = phone.jar.get(ACCESS_COOKIE_NAME);
    const phoneRefresh = phone.jar.get(REFRESH_COOKIE_NAME);

    const ctx = await laptop.authed();
    await logoutAll(ctx, ctx.user!.id);

    expect(await laptop.whoami()).toBeNull();
    expect(await authenticate(db, phoneToken)).toBeNull();
    expect(phoneRefresh).toBeDefined();
    const result = await db.execute(
      sql`select count(*)::int as n from sessions s join users u on u.id = s.user_id where u.email = ${email}`,
    );
    const rows = (
      (Array.isArray(result) ? result[0] : result) as unknown as { rows: { n: number }[] }
    ).rows;
    expect(rows[0]?.n).toBe(0);
  });

  test("rejects tokens that are garbage or missing", async () => {
    expect(await authenticate(db, undefined)).toBeNull();
    expect(await authenticate(db, "not-a-jwt")).toBeNull();
  });
});
