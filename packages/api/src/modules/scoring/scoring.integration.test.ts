import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import type { Context } from "../../trpc/context";
import { getExperimentMetrics, listExperimentResults } from "./scoring.service";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

describe.skipIf(!DATABASE_URL)("scoring aggregates", () => {
  let db: Database;
  let ctx: Context;
  let experimentId: string;
  let exactVersionId: string;
  let keywordVersionId: string;

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
    const one = async (query: ReturnType<typeof sql>) => {
      const [row] = rowsOf(await db.execute(query));
      return row ?? {};
    };

    const user = await one(sql`
      insert into users (email, name, password_hash)
      values (${"score-" + suffix + "@example.com"}, 'Score', 'hash') returning id
    `);
    const workspace = await one(
      sql`insert into workspaces (name) values (${"score-" + suffix}) returning id`,
    );
    await db.execute(sql`
      insert into workspace_members (workspace_id, user_id, role)
      values (${workspace.id}, ${user.id}, 'owner')
    `);
    const project = await one(sql`
      insert into projects (workspace_id, name) values (${workspace.id}, ${"score-" + suffix}) returning id
    `);
    const dataset = await one(sql`
      insert into datasets (project_id, name) values (${project.id}, ${"score-" + suffix}) returning id
    `);
    const version = await one(sql`
      insert into dataset_versions (dataset_id, version, content_hash)
      values (${dataset.id}, 1, 'h') returning id
    `);
    for (let index = 0; index < 2; index += 1) {
      await db.execute(sql`
        insert into dataset_items (dataset_version_id, external_id, input, expected, position)
        values (${version.id}, ${"item-" + index}, '{}'::jsonb, '{}'::jsonb, ${index})
      `);
    }
    const agent = await one(sql`
      insert into agents (project_id, name) values (${project.id}, ${"score-" + suffix}) returning id
    `);
    const agentVersion = await one(sql`
      insert into agent_versions (agent_id, version, config)
      values (${agent.id}, 1, '{}'::jsonb) returning id
    `);
    const experiment = await one(sql`
      insert into experiments
        (project_id, name, status, dataset_version_id, agent_version_id, completed_at)
      values (${project.id}, ${"score-" + suffix}, 'completed', ${version.id}, ${agentVersion.id}, now())
      returning id
    `);
    experimentId = String(experiment.id);

    const exact = await one(sql`
      insert into evaluators (project_id, name) values (${project.id}, ${"exact-" + suffix}) returning id
    `);
    const exactVersion = await one(sql`
      insert into evaluator_versions (evaluator_id, version, kind, config)
      values (${exact.id}, 1, 'exact_match', '{}'::jsonb) returning id
    `);
    exactVersionId = String(exactVersion.id);

    const keywords = await one(sql`
      insert into evaluators (project_id, name) values (${project.id}, ${"kw-" + suffix}) returning id
    `);
    const keywordVersion = await one(sql`
      insert into evaluator_versions (evaluator_id, version, kind, config)
      values (${keywords.id}, 1, 'keywords', '{"values":["a","b"]}'::jsonb) returning id
    `);
    keywordVersionId = String(keywordVersion.id);

    await db.execute(sql`
      insert into experiment_evaluators (experiment_id, evaluator_version_id, position, threshold)
      values (${experimentId}, ${exactVersionId}, 0, 0.5), (${experimentId}, ${keywordVersionId}, 1, 0.5)
    `);

    const tasks = rowsOf(
      await db.execute(sql`
        insert into evaluation_tasks (experiment_id, dataset_item_id, status, finished_at)
        select ${experimentId}::uuid, id, 'succeeded', now()
        from dataset_items where dataset_version_id = ${version.id}
        order by position returning id
      `),
    );

    const [first, second] = tasks;
    await db.execute(sql`
      insert into evaluator_results (task_id, evaluator_version_id, status, score, passed, reason)
      values
        (${first?.id}, ${exactVersionId}, 'succeeded', 1, true, 'match'),
        (${first?.id}, ${keywordVersionId}, 'succeeded', 1, true, 'all keywords'),
        (${second?.id}, ${exactVersionId}, 'succeeded', 0, false, 'no match'),
        (${second?.id}, ${keywordVersionId}, 'succeeded', 0.5, true, 'half keywords')
    `);

    ctx = {
      db,
      user: { id: String(user.id), email: "score@example.com", name: "Score" },
      cookies: { get: () => undefined, set: () => {}, clear: () => {} },
    };
  });

  afterAll(async () => {
    await db.execute(sql`delete from experiments where id = ${experimentId}`);
    await db.execute(sql`delete from workspaces where name = ${"score-" + suffix}`);
  });

  test("computes task and per-evaluator metrics", async () => {
    const metrics = await getExperimentMetrics(ctx, ctx.user!.id, experimentId);

    expect(metrics.tasksTotal).toBe(2);
    expect(metrics.tasksEvaluated).toBe(2);
    expect(metrics.tasksPassed).toBe(1);
    expect(metrics.tasksFailedScoring).toBe(0);
    expect(metrics.passRate).toBe(0.5);

    const exact = metrics.evaluators.find((row) => row.kind === "exact_match");
    expect(exact).toMatchObject({ evaluated: 2, scored: 2, passed: 1, meanScore: 0.5 });

    const keywords = metrics.evaluators.find((row) => row.kind === "keywords");
    expect(keywords).toMatchObject({ evaluated: 2, scored: 2, passed: 2, meanScore: 0.75 });
  });

  test("pages results by dataset position and reports per-task pass", async () => {
    const firstPage = await listExperimentResults(ctx, ctx.user!.id, {
      experimentId,
      limit: 1,
      cursor: 0,
    });
    expect(firstPage.items).toHaveLength(1);
    expect(firstPage.items[0]).toMatchObject({ externalId: "item-0", passed: true });
    expect(firstPage.nextCursor).toBe(1);

    const secondPage = await listExperimentResults(ctx, ctx.user!.id, {
      experimentId,
      limit: 1,
      cursor: firstPage.nextCursor ?? 0,
    });
    expect(secondPage.items[0]).toMatchObject({ externalId: "item-1", passed: false });
    expect(secondPage.nextCursor).toBeNull();
  });
});
