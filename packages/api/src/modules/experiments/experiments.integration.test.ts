import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import type { Context } from "../../trpc/context";
import { updateExperiment } from "./experiments.service";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

describe.skipIf(!DATABASE_URL)("updateExperiment", () => {
  let db: Database;
  let ctx: Context;
  let userId: string;
  let draftId: string;
  let completedId: string;
  let evaluatorVersionId: string;

  const one = async (query: ReturnType<typeof sql>) => {
    const [row] = rowsOf(await db.execute(query));
    return row ?? {};
  };

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });

    const user = await one(sql`
      insert into users (email, name, password_hash)
      values (${"upd-" + suffix + "@example.com"}, 'Upd', 'hash') returning id
    `);
    userId = String(user.id);
    const workspace = await one(
      sql`insert into workspaces (name) values (${"upd-" + suffix}) returning id`,
    );
    await db.execute(sql`
      insert into workspace_members (workspace_id, user_id, role)
      values (${workspace.id}, ${userId}, 'owner')
    `);
    const project = await one(sql`
      insert into projects (workspace_id, name) values (${workspace.id}, ${"upd-" + suffix}) returning id
    `);
    const dataset = await one(sql`
      insert into datasets (project_id, name) values (${project.id}, ${"upd-" + suffix}) returning id
    `);
    const datasetVersion = await one(sql`
      insert into dataset_versions (dataset_id, version, content_hash)
      values (${dataset.id}, 1, 'h1') returning id
    `);
    const agent = await one(sql`
      insert into agents (project_id, name) values (${project.id}, ${"upd-" + suffix}) returning id
    `);
    const agentVersion = await one(sql`
      insert into agent_versions (agent_id, version, config)
      values (${agent.id}, 1, '{}'::jsonb) returning id
    `);
    const evaluator = await one(sql`
      insert into evaluators (project_id, name) values (${project.id}, ${"upd-" + suffix}) returning id
    `);
    const evaluatorVersion = await one(sql`
      insert into evaluator_versions (evaluator_id, version, kind, config)
      values (${evaluator.id}, 1, 'exact_match', '{}'::jsonb) returning id
    `);
    evaluatorVersionId = String(evaluatorVersion.id);

    const insertExperiment = async (name: string, status: string) =>
      one(sql`
        insert into experiments (project_id, name, status, dataset_version_id, agent_version_id)
        values (${project.id}, ${name}, ${status}::experiment_status, ${datasetVersion.id}, ${agentVersion.id})
        returning id
      `);
    draftId = String((await insertExperiment("draft", "draft")).id);
    completedId = String((await insertExperiment("done", "completed")).id);

    ctx = {
      db,
      user: { id: userId, email: "upd@example.com", name: "Upd" },
      cookies: { get: () => undefined, set: () => {}, clear: () => {} },
    };
  });

  afterAll(async () => {
    await db.execute(sql`delete from experiments where id in (${draftId}, ${completedId})`);
    await db.execute(sql`delete from workspaces where name = ${"upd-" + suffix}`);
    await db.execute(sql`delete from users where id = ${userId}`);
  });

  test("renames an experiment in any status", async () => {
    const updated = await updateExperiment(ctx, userId, { id: completedId, name: "renamed run" });
    expect(updated.name).toBe("renamed run");
  });

  test("changes run settings and evaluators on a draft", async () => {
    const updated = await updateExperiment(ctx, userId, {
      id: draftId,
      timeoutMs: 45_000,
      evaluators: [{ evaluatorVersionId, threshold: 0.7 }],
    });
    expect(updated.timeoutMs).toBe(45_000);

    const [link] = rowsOf(
      await db.execute(
        sql`select threshold from experiment_evaluators where experiment_id = ${draftId}`,
      ),
    );
    expect(Number(link?.threshold)).toBeCloseTo(0.7);
  });

  test("refuses to change run settings once the experiment has started", async () => {
    await expect(
      updateExperiment(ctx, userId, { id: completedId, maxRetries: 5 }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  test("refuses to swap evaluators once the experiment has started", async () => {
    await expect(
      updateExperiment(ctx, userId, { id: completedId, evaluators: [] }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });
});
