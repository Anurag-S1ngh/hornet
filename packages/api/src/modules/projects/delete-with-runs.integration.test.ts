import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import type { Context } from "../../trpc/context";
import { t } from "../../trpc/init";
import { appRouter } from "../../trpc/routers";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);
const createCaller = t.createCallerFactory(appRouter);

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

describe.skipIf(!DATABASE_URL)("deleting projects and workspaces that have scored runs", () => {
  let db: Database;
  let userId: string;

  const one = async (query: ReturnType<typeof sql>) => rowsOf(await db.execute(query))[0] ?? {};
  const caller = () =>
    createCaller({
      db,
      user: { id: userId, email: "del@example.com", name: "Del" },
      cookies: { get: () => undefined, set: () => {}, clear: () => {} },
    } satisfies Context);

  /** a workspace with one project holding a fully scored experiment */
  async function seed(name: string) {
    const ws = await one(sql`insert into workspaces (name) values (${name}) returning id`);
    await db.execute(sql`
      insert into workspace_members (workspace_id, user_id, role) values (${ws.id}, ${userId}, 'owner')
    `);
    const p = await one(
      sql`insert into projects (workspace_id, name) values (${ws.id}, ${name}) returning id`,
    );
    const ds = await one(
      sql`insert into datasets (project_id, name) values (${p.id}, 'd') returning id`,
    );
    const dv = await one(sql`
      insert into dataset_versions (dataset_id, version, content_hash) values (${ds.id}, 1, 'h') returning id
    `);
    const item = await one(sql`
      insert into dataset_items (dataset_version_id, external_id, input, position)
      values (${dv.id}, 'c1', '{}'::jsonb, 0) returning id
    `);
    const ag = await one(
      sql`insert into agents (project_id, name) values (${p.id}, 'a') returning id`,
    );
    const av = await one(sql`
      insert into agent_versions (agent_id, version, config) values (${ag.id}, 1, '{}'::jsonb) returning id
    `);
    const ev = await one(
      sql`insert into evaluators (project_id, name) values (${p.id}, 'e') returning id`,
    );
    const evv = await one(sql`
      insert into evaluator_versions (evaluator_id, version, kind, config)
      values (${ev.id}, 1, 'exact_match', '{}'::jsonb) returning id
    `);
    const ex = await one(sql`
      insert into experiments (project_id, name, status, dataset_version_id, agent_version_id)
      values (${p.id}, 'run', 'completed', ${dv.id}, ${av.id}) returning id
    `);
    await db.execute(sql`
      insert into experiment_evaluators (experiment_id, evaluator_version_id, position) values (${ex.id}, ${evv.id}, 0)
    `);
    const task = await one(sql`
      insert into evaluation_tasks (experiment_id, dataset_item_id, status)
      values (${ex.id}, ${item.id}, 'succeeded') returning id
    `);
    await db.execute(sql`
      insert into evaluator_results (task_id, evaluator_version_id, score, passed)
      values (${task.id}, ${evv.id}, 1, true)
    `);
    return { workspaceId: String(ws.id), projectId: String(p.id) };
  }

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
    userId = String(
      (
        await one(sql`
          insert into users (email, name, password_hash)
          values (${"del-" + suffix + "@example.com"}, 'Del', 'hash') returning id
        `)
      ).id,
    );
  });

  afterAll(async () => {
    await db.execute(
      sql`delete from experiments where project_id in (select id from projects where name like ${"del-%-" + suffix})`,
    );
    await db.execute(sql`delete from workspaces where name like ${"del-%-" + suffix}`);
    await db.execute(sql`delete from users where id = ${userId}`);
  });

  test("an owner can delete a project with scored experiments", async () => {
    const { projectId } = await seed(`del-p-${suffix}`);
    await caller().projects.delete({ id: projectId });
    expect(await one(sql`select count(*)::int as n from projects where id = ${projectId}`)).toEqual(
      { n: 0 },
    );
  });

  test("an owner can delete a workspace with scored experiments", async () => {
    const { workspaceId, projectId } = await seed(`del-w-${suffix}`);
    await caller().workspaces.delete({ id: workspaceId });
    expect(
      await one(sql`select count(*)::int as n from workspaces where id = ${workspaceId}`),
    ).toEqual({ n: 0 });
    expect(
      await one(sql`select count(*)::int as n from experiments where project_id = ${projectId}`),
    ).toEqual({
      n: 0,
    });
  });
});
