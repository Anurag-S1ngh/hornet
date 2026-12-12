import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import type { Context } from "../../trpc/context";
import { addMemberInput } from "./members.schema";
import { addMember, listMembers, removeMember, updateMemberRole } from "./members.service";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);
const emailOf = (who: string) => `mem-${who}-${suffix}@example.com`;

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

describe.skipIf(!DATABASE_URL)("workspace members", () => {
  let db: Database;
  let ctx: Context;
  let workspaceId: string;
  const ids: Record<"owner" | "owner2" | "admin" | "member" | "outsider", string> = {
    owner: "",
    owner2: "",
    admin: "",
    member: "",
    outsider: "",
  };

  const one = async (query: ReturnType<typeof sql>) => rowsOf(await db.execute(query))[0] ?? {};
  const roleOf = async (who: keyof typeof ids) =>
    (
      await one(
        sql`select role from workspace_members where workspace_id = ${workspaceId} and user_id = ${ids[who]}`,
      )
    ).role;

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
    ctx = { db, user: null, cookies: { get: () => undefined, set: () => {}, clear: () => {} } };
    for (const who of Object.keys(ids) as (keyof typeof ids)[]) {
      ids[who] = String(
        (
          await one(sql`
            insert into users (email, name, password_hash)
            values (${emailOf(who)}, ${who}, 'hash') returning id
          `)
        ).id,
      );
    }
  });

  // every test starts from: owner, admin, member (owner2 and outsider are not members)
  beforeEach(async () => {
    await db.execute(sql`delete from workspaces where name = ${"mem-" + suffix}`);
    workspaceId = String(
      (await one(sql`insert into workspaces (name) values (${"mem-" + suffix}) returning id`)).id,
    );
    await db.execute(sql`
      insert into workspace_members (workspace_id, user_id, role) values
        (${workspaceId}, ${ids.owner}, 'owner'),
        (${workspaceId}, ${ids.admin}, 'admin'),
        (${workspaceId}, ${ids.member}, 'member')
    `);
  });

  afterAll(async () => {
    await db.execute(sql`delete from workspaces where name = ${"mem-" + suffix}`);
    await db.execute(sql`delete from users where email like ${"mem-%-" + suffix + "@example.com"}`);
  });

  test("any member can list members, owners first", async () => {
    const members = await listMembers(ctx, ids.member, workspaceId);
    expect(members.map((m) => m.role)).toEqual(["owner", "admin", "member"]);
  });

  test("outsiders cannot see the member list", async () => {
    await expect(listMembers(ctx, ids.outsider, workspaceId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  test("an admin adds an existing account by email, case-insensitively", async () => {
    // parse like the router does; that is where emails are normalized
    const input = addMemberInput.parse({
      workspaceId,
      email: ` ${emailOf("outsider").toUpperCase()} `,
    });
    const added = await addMember(ctx, ids.admin, input);
    expect(added).toMatchObject({ userId: ids.outsider, role: "member" });
  });

  test("adding an unknown email or an existing member fails clearly", async () => {
    await expect(
      addMember(ctx, ids.owner, { workspaceId, email: "nobody@example.com", role: "member" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      addMember(ctx, ids.owner, { workspaceId, email: emailOf("member"), role: "member" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  test("members cannot add people, and admins cannot grant owner", async () => {
    await expect(
      addMember(ctx, ids.member, { workspaceId, email: emailOf("outsider"), role: "member" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      addMember(ctx, ids.admin, { workspaceId, email: emailOf("outsider"), role: "owner" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  test("admins cannot demote or remove an owner", async () => {
    await expect(
      updateMemberRole(ctx, ids.admin, { workspaceId, userId: ids.owner, role: "member" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      removeMember(ctx, ids.admin, { workspaceId, userId: ids.owner }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  test("the last owner can neither be demoted nor leave", async () => {
    await expect(
      updateMemberRole(ctx, ids.owner, { workspaceId, userId: ids.owner, role: "admin" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      removeMember(ctx, ids.owner, { workspaceId, userId: ids.owner }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await roleOf("owner")).toBe("owner");
  });

  test("an owner can hand over ownership and then step down", async () => {
    await updateMemberRole(ctx, ids.owner, { workspaceId, userId: ids.admin, role: "owner" });
    await updateMemberRole(ctx, ids.owner, { workspaceId, userId: ids.owner, role: "member" });
    expect(await roleOf("admin")).toBe("owner");
    expect(await roleOf("owner")).toBe("member");
  });

  test("two owners demoting each other at once still leaves one owner", async () => {
    await addMember(ctx, ids.owner, { workspaceId, email: emailOf("owner2"), role: "owner" });

    // the interleaving that breaks an unlocked check is timing-dependent, so race repeatedly
    for (let round = 0; round < 25; round += 1) {
      await db.execute(sql`
        update workspace_members set role = 'owner'
        where workspace_id = ${workspaceId} and user_id in (${ids.owner}, ${ids.owner2})
      `);

      const outcomes = await Promise.allSettled([
        updateMemberRole(ctx, ids.owner, { workspaceId, userId: ids.owner2, role: "member" }),
        updateMemberRole(ctx, ids.owner2, { workspaceId, userId: ids.owner, role: "member" }),
      ]);

      const owners = rowsOf(
        await db.execute(
          sql`select count(*)::int as n from workspace_members where workspace_id = ${workspaceId} and role = 'owner'`,
        ),
      )[0];
      expect(Number(owners?.n)).toBe(1);
      expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(1);
    }
  });

  test("members can leave, and removed members lose access immediately", async () => {
    await removeMember(ctx, ids.member, { workspaceId, userId: ids.member });
    await expect(listMembers(ctx, ids.member, workspaceId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await removeMember(ctx, ids.owner, { workspaceId, userId: ids.admin });
    await expect(listMembers(ctx, ids.admin, workspaceId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  test("members cannot remove other people", async () => {
    await expect(
      removeMember(ctx, ids.member, { workspaceId, userId: ids.admin }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
