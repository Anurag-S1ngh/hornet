import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import { setEmailTransport, type Email } from "../../lib/email";
import type { Context } from "../../trpc/context";
import { t } from "../../trpc/init";
import { appRouter } from "../../trpc/routers";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);
const createCaller = t.createCallerFactory(appRouter);
const emailOf = (who: string) => `inv-${who}-${suffix}@example.com`;

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

describe.skipIf(!DATABASE_URL)("workspace invitations", () => {
  let db: Database;
  let workspaceId: string;
  const ids: Record<string, string> = {};
  let sent: Email[] = [];

  const one = async (query: ReturnType<typeof sql>) => rowsOf(await db.execute(query))[0] ?? {};
  const as = (who: string | null) =>
    createCaller({
      db,
      user: who ? { id: ids[who]!, email: emailOf(who), name: who } : null,
      cookies: { get: () => undefined, set: () => {}, clear: () => {} },
    } satisfies Context);

  async function user(who: string) {
    ids[who] = String(
      (
        await one(
          sql`insert into users (email, name, password_hash) values (${emailOf(who)}, ${who}, 'h') returning id`,
        )
      ).id,
    );
  }

  async function lastToken(count: number) {
    for (let i = 0; i < 50 && sent.length < count; i += 1) await Bun.sleep(10);
    return decodeURIComponent(sent[count - 1]?.text.match(/token=([^\s&]+)/)?.[1] ?? "");
  }

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
    setEmailTransport(async (message) => void sent.push(message));
    for (const who of ["owner", "admin", "existing", "newcomer", "other"]) await user(who);
    workspaceId = String(
      (await one(sql`insert into workspaces (name) values (${"inv-" + suffix}) returning id`)).id,
    );
    await db.execute(sql`
      insert into workspace_members (workspace_id, user_id, role)
      values (${workspaceId}, ${ids.owner}, 'owner'), (${workspaceId}, ${ids.admin}, 'admin')
    `);
  });

  afterAll(async () => {
    setEmailTransport(null);
    await db.execute(sql`delete from workspaces where name = ${"inv-" + suffix}`);
    await db.execute(sql`delete from users where email like ${"inv-%-" + suffix + "@example.com"}`);
    await db.execute(sql`delete from auth_rate_limits where key like ${"invite:user:%"}`);
  });

  test("an existing account is added immediately, without an email", async () => {
    sent = [];
    const result = await as("admin").members.invite({
      workspaceId,
      email: emailOf("existing"),
      role: "member",
    });
    expect(result).toMatchObject({ status: "added", member: { email: emailOf("existing") } });
    await Bun.sleep(50);
    expect(sent).toHaveLength(0);
  });

  test("a new address gets an emailed link that joins whoever opens it, once", async () => {
    sent = [];
    const address = `newbie-${suffix}@example.com`;
    expect(
      await as("admin").members.invite({ workspaceId, email: address, role: "admin" }),
    ).toEqual({
      status: "invited",
      email: address,
    });
    const token = await lastToken(1);
    expect(sent[0]?.to).toBe(address);
    expect(sent[0]?.subject).toContain(`inv-${suffix}`);

    expect(await as(null).members.previewInvitation({ token })).toMatchObject({
      workspaceName: `inv-${suffix}`,
      invitedBy: "admin",
      role: "admin",
    });
    expect(await as("admin").members.invitations({ workspaceId })).toHaveLength(1);

    // the person signs up with a different address and accepts via the link
    await as("newcomer").members.acceptInvitation({ token });
    const members = await as("newcomer").members.list({ workspaceId });
    expect(members.find((m) => m.userId === ids.newcomer)?.role).toBe("admin");
    expect(await as("admin").members.invitations({ workspaceId })).toHaveLength(0);

    await expect(as("other").members.acceptInvitation({ token })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    await expect(as(null).members.previewInvitation({ token })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });

  test("re-inviting replaces the old link; revoking and expiry kill it", async () => {
    sent = [];
    const address = `again-${suffix}@example.com`;
    await as("owner").members.invite({ workspaceId, email: address, role: "member" });
    const first = await lastToken(1);
    await as("owner").members.invite({ workspaceId, email: address, role: "member" });
    const second = await lastToken(2);
    await expect(as("other").members.acceptInvitation({ token: first })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });

    const [pending] = await as("owner").members.invitations({ workspaceId });
    await as("owner").members.revokeInvitation({ id: pending!.id });
    await expect(as("other").members.acceptInvitation({ token: second })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });

    await as("owner").members.invite({ workspaceId, email: address, role: "member" });
    const third = await lastToken(3);
    await db.execute(
      sql`update workspace_invitations set expires_at = now() - interval '1 minute' where email = ${address}`,
    );
    expect((await as("owner").members.invitations({ workspaceId }))[0]?.expired).toBe(true);
    await expect(as("other").members.acceptInvitation({ token: third })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });

  test("respects roles: members can't invite or see invites, admins can't invite owners", async () => {
    await expect(
      as("existing").members.invite({
        workspaceId,
        email: `x-${suffix}@example.com`,
        role: "member",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as("existing").members.invitations({ workspaceId })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      as("admin").members.invite({
        workspaceId,
        email: `boss-${suffix}@example.com`,
        role: "owner",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      as("other").members.invite({ workspaceId, email: `y-${suffix}@example.com`, role: "member" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  test("accepting when already a member keeps the existing role", async () => {
    sent = [];
    await db.execute(sql`delete from auth_rate_limits where key like ${"invite:user:%"}`);
    await as("owner").members.invite({
      workspaceId,
      email: `dup-${suffix}@example.com`,
      role: "member",
    });
    const token = await lastToken(1);
    await as("admin").members.acceptInvitation({ token });
    const members = await as("admin").members.list({ workspaceId });
    expect(members.find((m) => m.userId === ids.admin)?.role).toBe("admin");
  });

  test("limits how many invitation emails one person can send", async () => {
    await db.execute(sql`delete from auth_rate_limits where key like ${"invite:user:%"}`);
    for (let i = 0; i < 20; i += 1) {
      await as("owner").members.invite({
        workspaceId,
        email: `bulk${i}-${suffix}@example.com`,
        role: "member",
      });
    }
    await expect(
      as("owner").members.invite({
        workspaceId,
        email: `bulk-x-${suffix}@example.com`,
        role: "member",
      }),
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });
});
