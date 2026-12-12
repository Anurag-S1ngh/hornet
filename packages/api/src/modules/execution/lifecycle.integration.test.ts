import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import type { Context } from "../../trpc/context";
import { retryFailedTasks } from "./dispatcher.service";
import { finalizeExperiments } from "./runner.service";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

describe.skipIf(!DATABASE_URL)("experiment lifecycle races", () => {
  let db: Database;
  let ctx: Context;
  let userId: string;
  let projectId: string;
  let datasetVersionId: string;
  let agentVersionId: string;
  const itemIds: string[] = [];

  const one = async (query: ReturnType<typeof sql>) => rowsOf(await db.execute(query))[0] ?? {};

  async function experiment(status: string, taskStatuses: string[]) {
    const ex = await one(sql`
      insert into experiments (project_id, name, status, dataset_version_id, agent_version_id)
      values (${projectId}, 'lc', ${status}::experiment_status, ${datasetVersionId}, ${agentVersionId})
      returning id
    `);
    for (const [index, taskStatus] of taskStatuses.entries()) {
      await db.execute(sql`
        insert into evaluation_tasks (experiment_id, dataset_item_id, status, attempt_count)
        values (${ex.id}, ${itemIds[index]}, ${taskStatus}::task_status, 1)
      `);
    }
    return String(ex.id);
  }

  const statusOf = async (id: string) =>
    (await one(sql`select status from experiments where id = ${id}`)).status;
  const taskStatuses = async (id: string) =>
    rowsOf(
      await db.execute(
        sql`select status::text as status from evaluation_tasks where experiment_id = ${id}`,
      ),
    )
      .map((row) => String(row.status))
      .sort();

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
    userId = String(
      (
        await one(sql`
          insert into users (email, name, password_hash)
          values (${"lc-" + suffix + "@example.com"}, 'Lc', 'hash') returning id
        `)
      ).id,
    );
    const ws = await one(
      sql`insert into workspaces (name) values (${"lc-" + suffix}) returning id`,
    );
    await db.execute(sql`
      insert into workspace_members (workspace_id, user_id, role) values (${ws.id}, ${userId}, 'owner')
    `);
    projectId = String(
      (
        await one(
          sql`insert into projects (workspace_id, name) values (${ws.id}, 'lc') returning id`,
        )
      ).id,
    );
    const ds = await one(
      sql`insert into datasets (project_id, name) values (${projectId}, 'd') returning id`,
    );
    datasetVersionId = String(
      (
        await one(
          sql`insert into dataset_versions (dataset_id, version, content_hash) values (${ds.id}, 1, 'h') returning id`,
        )
      ).id,
    );
    for (let i = 0; i < 3; i += 1) {
      itemIds.push(
        String(
          (
            await one(sql`
              insert into dataset_items (dataset_version_id, external_id, input, position)
              values (${datasetVersionId}, ${"c" + i}, '{}'::jsonb, ${i}) returning id
            `)
          ).id,
        ),
      );
    }
    const ag = await one(
      sql`insert into agents (project_id, name) values (${projectId}, 'a') returning id`,
    );
    agentVersionId = String(
      (
        await one(
          sql`insert into agent_versions (agent_id, version, config) values (${ag.id}, 1, '{}'::jsonb) returning id`,
        )
      ).id,
    );
    ctx = {
      db,
      user: { id: userId, email: "lc@example.com", name: "Lc" },
      cookies: { get: () => undefined, set: () => {}, clear: () => {} },
    };
  });

  afterAll(async () => {
    await db.execute(sql`delete from experiments where project_id = ${projectId}`);
    await db.execute(sql`delete from workspaces where name = ${"lc-" + suffix}`);
    await db.execute(sql`delete from users where id = ${userId}`);
  });

  test("a cancelling run with a task that slipped back to pending still finishes as cancelled", async () => {
    // a retryable failure re-queued this task after cancel skipped the pending ones
    const id = await experiment("cancelling", ["succeeded", "pending", "skipped"]);

    await finalizeExperiments(db);

    expect(await statusOf(id)).toBe("cancelled");
    expect(await taskStatuses(id)).toEqual(["skipped", "skipped", "succeeded"]);
  });

  test("retrying a cancelling run is refused instead of undoing the cancel", async () => {
    const id = await experiment("cancelling", ["failed", "running"]);
    await expect(retryFailedTasks(ctx, userId, id)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await statusOf(id)).toBe("cancelling");
  });

  test("retry decides from the committed status when it races the finalizer", async () => {
    const id = await experiment("running", ["failed", "succeeded"]);

    // another transaction (the finalizer) is mid-way through marking the run completed
    const other = await db.$client.connect();
    try {
      await other.query("begin");
      await other.query("select id from experiments where id = $1 for update", [id]);
      await other.query(
        "update experiments set status = 'completed', completed_at = now() where id = $1",
        [id],
      );

      const retry = retryFailedTasks(ctx, userId, id);
      await Bun.sleep(100);
      await other.query("commit");
      await retry;
    } finally {
      other.release();
    }

    // the requeued task must be claimable: the run has to be running again
    expect(await statusOf(id)).toBe("running");
    expect(await taskStatuses(id)).toEqual(["pending", "succeeded"]);
  });
});
