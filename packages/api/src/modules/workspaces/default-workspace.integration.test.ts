import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { eq, inArray } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";
import { usersTable, workspaceMembersTable, workspacesTable } from "@hornet/db/schema";

import type { Context } from "../../trpc/context";
import { login, signup } from "../auth/auth.service";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);
const password = "correct horse battery";
const emails: string[] = [];

function freshEmail(label: string) {
  const email = `default-ws-${label}-${suffix}@example.com`;
  emails.push(email);
  return email;
}

function anonContext(db: Database): Context {
  const jar = new Map<string, string>();
  return {
    db,
    user: null,
    cookies: {
      get: (name) => jar.get(name),
      set: (name, value) => void jar.set(name, value),
      clear: (name) => void jar.delete(name),
    },
  };
}

describe.skipIf(!DATABASE_URL)("default workspace", () => {
  let db: Database;

  async function workspacesOf(userId: string) {
    return db
      .select({ name: workspacesTable.name, role: workspaceMembersTable.role })
      .from(workspaceMembersTable)
      .innerJoin(workspacesTable, eq(workspacesTable.id, workspaceMembersTable.workspaceId))
      .where(eq(workspaceMembersTable.userId, userId));
  }

  /** Simulates a user who has deleted every workspace they owned. */
  async function removeAllWorkspaces(userId: string) {
    await db.delete(workspacesTable).where(eq(workspacesTable.createdBy, userId));
  }

  beforeAll(() => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
  });

  afterAll(async () => {
    if (emails.length === 0) return;
    const users = db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(inArray(usersTable.email, emails));
    await db.delete(workspacesTable).where(inArray(workspacesTable.createdBy, users));
    await db.delete(usersTable).where(inArray(usersTable.email, emails));
  });

  test("signing up creates one workspace the new user owns, named after them", async () => {
    const { user } = await signup(anonContext(db), {
      name: "Ada Lovelace",
      email: freshEmail("signup"),
      password,
    });

    expect(await workspacesOf(user.id)).toEqual([{ name: "Ada's workspace", role: "owner" }]);
  });

  test("logging in never creates a workspace", async () => {
    const email = freshEmail("login");
    const { user } = await signup(anonContext(db), { name: "Grace", email, password });

    await login(anonContext(db), { email, password });
    await login(anonContext(db), { email, password });
    expect(await workspacesOf(user.id)).toHaveLength(1);

    // even a user with no workspaces left is not given a new one
    await removeAllWorkspaces(user.id);
    await login(anonContext(db), { email, password });
    expect(await workspacesOf(user.id)).toHaveLength(0);
  });
});
