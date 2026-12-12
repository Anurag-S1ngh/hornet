import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import { authenticate } from "../../lib/authenticate";
import { setEmailTransport, type Email } from "../../lib/email";
import { ACCESS_COOKIE_NAME } from "../../lib/session";
import type { Context } from "../../trpc/context";
import { t } from "../../trpc/init";
import { appRouter } from "../../trpc/routers";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);
const email = `reset-${suffix}@example.com`;
const createCaller = t.createCallerFactory(appRouter);

describe.skipIf(!DATABASE_URL)("password reset", () => {
  let db: Database;
  let sent: Email[] = [];
  let ipCounter = 0;

  function client() {
    const jar = new Map<string, string>();
    const ctx: Context = {
      db,
      user: null,
      ip: `reset-${suffix}-${ipCounter++}`,
      cookies: {
        get: (name) => jar.get(name),
        set: (name, value) => void jar.set(name, value),
        clear: (name) => void jar.delete(name),
      },
    };
    return { api: createCaller(ctx), jar };
  }

  /** emails are sent in the background; wait for the one this request produced */
  async function nextEmail(count: number) {
    for (let i = 0; i < 50 && sent.length < count; i += 1) await Bun.sleep(10);
    return sent[count - 1];
  }

  const tokenFrom = (message: Email | undefined) =>
    decodeURIComponent(message?.text.match(/token=([^\s&]+)/)?.[1] ?? "");

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
    setEmailTransport(async (message) => void sent.push(message));
    await client().api.auth.signup({ name: "Resetter", email, password: "original-password" });
  });

  beforeEach(async () => {
    // keep per-email request limits from carrying between tests
    await db.execute(sql`delete from auth_rate_limits where key like ${"reset-%"}`);
  });

  afterAll(async () => {
    setEmailTransport(null);
    await db.execute(sql`delete from users where email = ${email}`);
    await db.execute(sql`delete from auth_rate_limits where key like ${"%" + suffix + "%"}`);
  });

  test("emails a single-use link that sets a new password and signs out every session", async () => {
    sent = [];
    const laptop = client();
    await laptop.api.auth.login({ email, password: "original-password" });
    const laptopToken = laptop.jar.get(ACCESS_COOKIE_NAME);

    await client().api.auth.requestPasswordReset({ email: ` ${email.toUpperCase()} ` });
    const message = await nextEmail(1);
    expect(message?.to).toBe(email);
    expect(message?.html).toContain("/reset-password?token=");
    const token = tokenFrom(message);

    await client().api.auth.resetPassword({ token, password: "brand-new-password" });

    expect(await authenticate(db, laptopToken)).toBeNull();
    await expect(
      client().api.auth.login({ email, password: "original-password" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await client().api.auth.login({ email, password: "brand-new-password" });

    await expect(
      client().api.auth.resetPassword({ token, password: "third-password!" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  test("answers identically for unknown emails and sends nothing", async () => {
    sent = [];
    const result = await client().api.auth.requestPasswordReset({
      email: `nobody-${suffix}@example.com`,
    });
    expect(result).toEqual({ success: true });
    await Bun.sleep(100);
    expect(sent).toHaveLength(0);
  });

  test("a newer link invalidates the older one", async () => {
    sent = [];
    await client().api.auth.requestPasswordReset({ email });
    const first = tokenFrom(await nextEmail(1));
    await client().api.auth.requestPasswordReset({ email });
    const second = tokenFrom(await nextEmail(2));

    await expect(
      client().api.auth.resetPassword({ token: first, password: "from-old-link" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await client().api.auth.resetPassword({ token: second, password: "from-new-link" });
  });

  test("expired links are rejected", async () => {
    sent = [];
    await client().api.auth.requestPasswordReset({ email });
    const token = tokenFrom(await nextEmail(1));
    await db.execute(sql`
      update password_reset_tokens set expires_at = now() - interval '1 minute'
      where user_id = (select id from users where email = ${email})
    `);

    await expect(
      client().api.auth.resetPassword({ token, password: "too-late-password" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  test("limits reset emails to 3 per hour per address", async () => {
    for (let i = 0; i < 3; i += 1) await client().api.auth.requestPasswordReset({ email });
    await expect(client().api.auth.requestPasswordReset({ email })).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
  });
});
