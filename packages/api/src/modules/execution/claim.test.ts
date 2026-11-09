import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import { claimTasks } from "./claim.service";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 10);

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

async function one(db: Database, query: ReturnType<typeof sql>) {
  const [row] = rowsOf(await db.execute(query));
  return row ?? {};
}

describe.skipIf(!DATABASE_URL)("claimTasks", () => {
  let db: Database;
  let experimentId: string;

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });

    const workspace = await one(
      db,
      sql`insert into workspaces (name) values (${"claim-test-" + suffix}) returning id`,
    );
    const project = await one(
      db,
      sql`insert into projects (workspace_id, name)
          values (${workspace.id}, ${"p-" + suffix}) returning id`,
    );
    const dataset = await one(
      db,
      sql`insert into datasets (project_id, name)
          values (${project.id}, ${"d-" + suffix}) returning id`,
    );
    const version = await one(
      db,
      sql`insert into dataset_versions (dataset_id, version, content_hash)
          values (${dataset.id}, 1, 'hash') returning id`,
    );

    for (let index = 0; index < 20; index += 1) {
      await db.execute(sql`
        insert into dataset_items (dataset_version_id, external_id, input, position)
        values (${version.id}, ${"item-" + index}, '{}'::jsonb, ${index})
      `);
    }

    const agent = await one(
      db,
      sql`insert into agents (project_id, name)
          values (${project.id}, ${"a-" + suffix}) returning id`,
    );
    const agentVersion = await one(
      db,
      sql`insert into agent_versions (agent_id, version, config)
          values (${agent.id}, 1, '{"endpoint":"http://127.0.0.1:1"}'::jsonb) returning id`,
    );
    const experiment = await one(
      db,
      sql`insert into experiments
            (project_id, name, status, dataset_version_id, agent_version_id, concurrency_limit)
          values (${project.id}, ${"e-" + suffix}, 'running', ${version.id}, ${agentVersion.id}, 3)
          returning id`,
    );

    experimentId = String(experiment.id);

    await db.execute(sql`
      insert into evaluation_tasks (experiment_id, dataset_item_id)
      select ${experimentId}::uuid, id from dataset_items where dataset_version_id = ${version.id}
    `);
  });

  afterAll(async () => {
    await db.execute(sql`delete from workspaces where name = ${"claim-test-" + suffix}`);
  });

  test("never exceeds the experiment concurrency limit under concurrent claims", async () => {
    const batches = await Promise.all(
      Array.from({ length: 5 }, (_, index) => claimTasks(db, `worker-${index}`, 20)),
    );
    const claimed = batches.flat();

    expect(claimed.length).toBe(3);
    expect(new Set(claimed.map((task) => task.id)).size).toBe(3);

    const [running] = rowsOf(
      await db.execute(sql`
        select count(*)::int as count from evaluation_tasks
        where experiment_id = ${experimentId} and status = 'running'
      `),
    );
    expect(Number(running?.count)).toBe(3);
  });

  test("claims again only after slots free up, and never repeats a task", async () => {
    await db.execute(sql`
      update evaluation_tasks set status = 'succeeded'
      where experiment_id = ${experimentId} and status = 'running'
    `);

    const claimed = await claimTasks(db, "worker-next", 20);
    expect(claimed.length).toBe(3);

    const total = rowsOf(
      await db.execute(sql`
        select count(distinct id)::int as distinct_count, count(*)::int as total
        from evaluation_tasks where experiment_id = ${experimentId} and attempt_count > 0
      `),
    )[0];
    expect(Number(total?.distinct_count)).toBe(6);
    expect(Number(total?.total)).toBe(6);
  });
});
