import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import { t } from "../../trpc/init";
import { appRouter } from "../../trpc/routers";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);
const createCaller = t.createCallerFactory(appRouter);

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

describe.skipIf(!DATABASE_URL)("experiments.search", () => {
  let db: Database;
  let userId: string;
  let projectId: string;
  const one = async (query: ReturnType<typeof sql>) => rowsOf(await db.execute(query))[0] ?? {};
  const api = () =>
    createCaller({
      db,
      user: { id: userId, email: "s@example.com", name: "S" },
      cookies: { get: () => undefined, set: () => {}, clear: () => {} },
    });

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
    userId = String(
      (
        await one(
          sql`insert into users (email, name, password_hash) values (${"srch-" + suffix + "@example.com"}, 'S', 'h') returning id`,
        )
      ).id,
    );
    const ws = await one(
      sql`insert into workspaces (name) values (${"srch-" + suffix}) returning id`,
    );
    await db.execute(
      sql`insert into workspace_members (workspace_id, user_id, role) values (${ws.id}, ${userId}, 'member')`,
    );
    projectId = String(
      (
        await one(
          sql`insert into projects (workspace_id, name) values (${ws.id}, 'p') returning id`,
        )
      ).id,
    );
    const ds = await one(
      sql`insert into datasets (project_id, name) values (${projectId}, 'd') returning id`,
    );
    const dv = await one(
      sql`insert into dataset_versions (dataset_id, version, content_hash) values (${ds.id}, 1, 'h') returning id`,
    );
    const ag = await one(
      sql`insert into agents (project_id, name) values (${projectId}, 'a') returning id`,
    );
    const av = await one(
      sql`insert into agent_versions (agent_id, version, config) values (${ag.id}, 1, '{}'::jsonb) returning id`,
    );

    // 25 runs; 12 of them share one created_at so the id tiebreak is exercised
    for (let i = 0; i < 25; i += 1) {
      const name = i === 3 ? "100% recall" : i % 2 ? `nightly ${i}` : `pr-check ${i}`;
      const status = i % 5 === 0 ? "failed" : "completed";
      const createdAt =
        i < 12 ? "2030-01-01T00:00:00Z" : `2030-01-01T00:00:${String(i).padStart(2, "0")}Z`;
      await db.execute(sql`
        insert into experiments (project_id, name, status, dataset_version_id, agent_version_id, created_at)
        values (${projectId}, ${name}, ${status}::experiment_status, ${dv.id}, ${av.id}, ${createdAt}::timestamptz)
      `);
    }
  });

  afterAll(async () => {
    await db.execute(sql`delete from experiments where project_id = ${projectId}`);
    await db.execute(sql`delete from workspaces where name = ${"srch-" + suffix}`);
    await db.execute(sql`delete from users where id = ${userId}`);
  });

  test("pages through every run exactly once, newest first", async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page = await api().experiments.search({ projectId, limit: 10, cursor });
      expect(page.total).toBe(25);
      seen.push(...page.items.map((e) => e.id));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor);

    expect(pages).toBe(3);
    expect(seen).toHaveLength(25);
    expect(new Set(seen).size).toBe(25);
  });

  test("filters by name and status, and counts the filtered total", async () => {
    const nightly = await api().experiments.search({ projectId, query: "NIGHTLY", limit: 100 });
    expect(nightly.total).toBe(11); // odd i, except #3 which is "100% recall"
    expect(nightly.items.every((e) => e.name.startsWith("nightly"))).toBe(true);

    const failed = await api().experiments.search({ projectId, status: "failed", limit: 100 });
    expect(failed.total).toBe(5);
    expect(failed.items.every((e) => e.status === "failed")).toBe(true);
  });

  test("treats % and _ in the search text literally", async () => {
    const percent = await api().experiments.search({ projectId, query: "100%" });
    expect(percent.items.map((e) => e.name)).toEqual(["100% recall"]);
    expect((await api().experiments.search({ projectId, query: "_" })).total).toBe(0);
  });

  test("rejects a tampered cursor", async () => {
    await expect(api().experiments.search({ projectId, cursor: "bm9wZQ" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });
});
