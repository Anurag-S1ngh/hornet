import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import { authenticate } from "../../lib/authenticate";
import { ACCESS_COOKIE_NAME } from "../../lib/session";
import type { Context } from "../../trpc/context";
import { t } from "../../trpc/init";
import { appRouter } from "../../trpc/routers";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);
const createCaller = t.createCallerFactory(appRouter);
const emailA = `acct-${suffix}@example.com`;
const emailB = `acct-taken-${suffix}@example.com`;
const emailNew = `acct-new-${suffix}@example.com`;

describe.skipIf(!DATABASE_URL)("account settings", () => {
  let db: Database;
  let ipCounter = 0;

  /** a browser: cookie jar plus a request built the way the server builds it */
  function browser() {
    const jar = new Map<string, string>();
    const cookies = {
      get: (name: string) => jar.get(name),
      set: (name: string, value: string) => void jar.set(name, value),
      clear: (name: string) => void jar.delete(name),
    };
    const ip = `acct-${suffix}-${ipCounter++}`;
    return {
      jar,
      anon: () => createCaller({ db, user: null, ip, cookies }),
      async api() {
        const session = await authenticate(db, jar.get(ACCESS_COOKIE_NAME));
        const ctx: Context = {
          db,
          ip,
          cookies,
          user: session && { id: session.id, email: session.email, name: session.name },
          sessionId: session?.sessionId,
        };
        return createCaller(ctx);
      },
    };
  }

  async function signedIn(email: string, password: string) {
    const b = browser();
    await b.anon().auth.login({ email, password });
    return b;
  }

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
    await browser().anon().auth.signup({ name: "Acct", email: emailA, password: "first-password" });
    await browser()
      .anon()
      .auth.signup({ name: "Taken", email: emailB, password: "first-password" });
  });

  afterAll(async () => {
    await db.execute(sql`delete from users where email like ${"acct-%" + suffix + "@example.com"}`);
    await db.execute(sql`delete from auth_rate_limits where key like ${"%" + suffix + "%"}`);
  });

  test("renaming updates the profile and the current session immediately", async () => {
    const laptop = await signedIn(emailA, "first-password");
    await (await laptop.api()).auth.updateProfile({ name: "Renamed Person" });
    expect(await (await laptop.api()).auth.session()).toMatchObject({ name: "Renamed Person" });
  });

  test("changing email needs the current password and a free address", async () => {
    const laptop = await signedIn(emailA, "first-password");
    await expect(
      (await laptop.api()).auth.changeEmail({ email: emailNew, currentPassword: "wrong" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      (await laptop.api()).auth.changeEmail({
        email: emailB.toUpperCase(),
        currentPassword: "first-password",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    await (
      await laptop.api()
    ).auth.changeEmail({ email: emailNew, currentPassword: "first-password" });
    expect(await (await laptop.api()).auth.session()).toMatchObject({ email: emailNew });
    await browser().anon().auth.login({ email: emailNew, password: "first-password" });

    // put it back for the next test
    await (
      await laptop.api()
    ).auth.changeEmail({ email: emailA, currentPassword: "first-password" });
  });

  test("changing password keeps this device signed in and signs out the others", async () => {
    const laptop = await signedIn(emailA, "first-password");
    const phone = await signedIn(emailA, "first-password");

    const result = await (
      await laptop.api()
    ).auth.changePassword({
      currentPassword: "first-password",
      newPassword: "second-password",
    });

    expect(result.otherSessionsSignedOut).toBeGreaterThanOrEqual(1);
    expect(await authenticate(db, laptop.jar.get(ACCESS_COOKIE_NAME))).not.toBeNull();
    expect(await authenticate(db, phone.jar.get(ACCESS_COOKIE_NAME))).toBeNull();
    await expect(
      browser().anon().auth.login({ email: emailA, password: "first-password" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await browser().anon().auth.login({ email: emailA, password: "second-password" });
  });

  test("limits current-password guesses from a stolen session", async () => {
    const thief = await signedIn(emailA, "second-password");
    // start from a clean budget; the email test above already spent one wrong guess
    await db.execute(sql`delete from auth_rate_limits where key like 'pwcheck:%'`);
    for (let i = 0; i < 10; i += 1) {
      await expect(
        (await thief.api()).auth.changePassword({
          currentPassword: `guess-${i}`,
          newPassword: "owned-password",
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }
    await expect(
      (await thief.api()).auth.changePassword({
        currentPassword: "second-password",
        newPassword: "owned-password",
      }),
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });
});
