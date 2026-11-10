import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import type { Context } from "../../trpc/context";
import { compareExperiments } from "./comparison.service";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

describe.skipIf(!DATABASE_URL)("experiment comparison", () => {
  let db: Database;
  let ctx: Context;
  let baselineId: string;
  let candidateId: string;

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
    const one = async (query: ReturnType<typeof sql>) => {
      const [row] = rowsOf(await db.execute(query));
      return row ?? {};
    };

    const user = await one(sql`
      insert into users (email, name, password_hash)
      values (${"cmp-" + suffix + "@example.com"}, 'Cmp', 'hash') returning id
    `);
    const workspace = await one(
      sql`insert into workspaces (name) values (${"cmp-" + suffix}) returning id`,
    );
    await db.execute(sql`
      insert into workspace_members (workspace_id, user_id, role)
      values (${workspace.id}, ${user.id}, 'owner')
    `);
    const project = await one(sql`
      insert into projects (workspace_id, name) values (${workspace.id}, ${"cmp-" + suffix}) returning id
    `);

    const dataset = await one(sql`
      insert into datasets (project_id, name) values (${project.id}, ${"cmp-" + suffix}) returning id
    `);
    const v1 = await one(sql`
      insert into dataset_versions (dataset_id, version, content_hash)
      values (${dataset.id}, 1, 'h1') returning id
    `);
    const v2 = await one(sql`
      insert into dataset_versions (dataset_id, version, content_hash)
      values (${dataset.id}, 2, 'h2') returning id
    `);

    const insertItem = async (versionId: unknown, externalId: string, position: number) =>
      one(sql`
        insert into dataset_items (dataset_version_id, external_id, input, expected, position)
        values (${versionId}, ${externalId}, '{}'::jsonb, '{}'::jsonb, ${position}) returning id
      `);

    for (let position = 0; position < 3; position += 1) {
      await insertItem(v1.id, `item-${position}`, position);
      await insertItem(v2.id, `item-${position}`, position);
    }
    await insertItem(v2.id, "item-3", 3);

    const agent = await one(sql`
      insert into agents (project_id, name) values (${project.id}, ${"cmp-" + suffix}) returning id
    `);
    const agentVersion = await one(sql`
      insert into agent_versions (agent_id, version, config)
      values (${agent.id}, 1, '{}'::jsonb) returning id
    `);

    const baseline = await one(sql`
      insert into experiments
        (project_id, name, status, dataset_version_id, agent_version_id, completed_at)
      values (${project.id}, 'baseline', 'completed', ${v1.id}, ${agentVersion.id}, now())
      returning id
    `);
    const candidate = await one(sql`
      insert into experiments
        (project_id, name, status, dataset_version_id, agent_version_id, completed_at)
      values (${project.id}, 'candidate', 'completed', ${v2.id}, ${agentVersion.id}, now())
      returning id
    `);
    baselineId = String(baseline.id);
    candidateId = String(candidate.id);

    const evaluator = await one(sql`
      insert into evaluators (project_id, name) values (${project.id}, ${"quality-" + suffix}) returning id
    `);
    const evaluatorVersion = await one(sql`
      insert into evaluator_versions (evaluator_id, version, kind, config)
      values (${evaluator.id}, 1, 'exact_match', '{}'::jsonb) returning id
    `);
    await db.execute(sql`
      insert into experiment_evaluators (experiment_id, evaluator_version_id, position)
      values (${baselineId}, ${evaluatorVersion.id}, 0), (${candidateId}, ${evaluatorVersion.id}, 0)
    `);

    const seedTask = async (
      experimentId: string,
      datasetVersionId: string,
      externalId: string,
      startedMsAgo: number,
      durationMs: number,
      usage: string,
      passed: boolean,
      score: number,
    ) => {
      const task = await one(sql`
        insert into evaluation_tasks (experiment_id, dataset_item_id, status, started_at, finished_at, usage)
        select ${experimentId}::uuid, id, 'succeeded',
               now() - (${startedMsAgo} * interval '1 millisecond'),
               now() - (${startedMsAgo - durationMs} * interval '1 millisecond'),
               ${usage}::jsonb
        from dataset_items
        where dataset_version_id = ${datasetVersionId}::uuid and external_id = ${externalId}
        returning id
      `);
      await db.execute(sql`
        insert into evaluator_results (task_id, evaluator_version_id, status, score, passed, reason)
        values (${task.id}, ${evaluatorVersion.id}, 'succeeded', ${score}, ${passed}, 'seeded')
      `);
    };

    const baseUsage = '{"costUsd":0.01,"total_tokens":10}';
    const candUsage = '{"costUsd":0.02,"total_tokens":20}';

    await seedTask(baselineId, String(v1.id), "item-0", 1000, 100, baseUsage, true, 1);
    await seedTask(baselineId, String(v1.id), "item-1", 1000, 100, baseUsage, false, 0);
    await seedTask(baselineId, String(v1.id), "item-2", 1000, 100, baseUsage, true, 1);

    await seedTask(candidateId, String(v2.id), "item-0", 1000, 200, candUsage, true, 1);
    await seedTask(candidateId, String(v2.id), "item-1", 1000, 200, candUsage, true, 1);
    await seedTask(candidateId, String(v2.id), "item-2", 1000, 200, candUsage, false, 0);
    await seedTask(candidateId, String(v2.id), "item-3", 1000, 200, candUsage, true, 1);

    ctx = {
      db,
      user: { id: String(user.id), email: "cmp@example.com", name: "Cmp" },
      cookies: { get: () => undefined, set: () => {}, clear: () => {} },
    };
  });

  afterAll(async () => {
    await db.execute(sql`delete from experiments where id in (${baselineId}, ${candidateId})`);
    await db.execute(sql`delete from workspaces where name = ${"cmp-" + suffix}`);
  });

  test("classifies improved, regressed, unchanged, and missing tasks", async () => {
    const result = await compareExperiments(ctx, ctx.user!.id, {
      baselineExperimentId: baselineId,
      candidateExperimentIds: [candidateId],
      minScoreDelta: 0.05,
      minSampleSize: 1,
      cursor: 0,
      limit: 50,
    });

    expect(result.baseline.id).toBe(baselineId);
    expect(result.baseline.name).toBe("baseline");

    const [comparison] = result.candidates;
    expect(comparison?.experiment.id).toBe(candidateId);
    expect(comparison?.verdict).toBe("inconclusive");

    expect(comparison?.summary.tasks).toEqual({
      compared: 3,
      improved: 1,
      regressed: 1,
      unchanged: 1,
      missing: 1,
    });
    expect(comparison?.deltas.passRate).toBe(0);
    expect(comparison?.deltas.meanScore).toBeCloseTo(0, 5);

    expect(comparison?.warnings).toContain("dataset_version_differs");
    expect(comparison?.warnings).toContain("tasks_missing");

    const evaluator = comparison?.evaluators[0];
    expect(evaluator).toMatchObject({
      kind: "exact_match",
      improved: 1,
      regressed: 1,
      unchanged: 1,
      warning: null,
    });
    expect(evaluator?.baseline.passRate).toBeCloseTo(2 / 3, 5);
    expect(evaluator?.candidate.passRate).toBeCloseTo(2 / 3, 5);
  });

  test("compares duration and cost", async () => {
    const result = await compareExperiments(ctx, ctx.user!.id, {
      baselineExperimentId: baselineId,
      candidateExperimentIds: [candidateId],
      minScoreDelta: 0.05,
      minSampleSize: 1,
      cursor: 0,
      limit: 50,
    });

    const [comparison] = result.candidates;
    expect(comparison?.summary.duration.baseline?.p50).toBe(100);
    expect(comparison?.summary.duration.candidate?.p50).toBe(200);
    expect(comparison?.deltas.durationMs).toBe(100);

    expect(comparison?.summary.costUsd).toEqual({ baseline: 0.03, candidate: 0.06 });
    expect(comparison?.summary.tokens).toEqual({ baseline: 30, candidate: 60 });
    expect(comparison?.deltas.costUsd).toBeCloseTo(0.03, 5);
  });

  test("paginates task deltas by dataset position", async () => {
    const first = await compareExperiments(ctx, ctx.user!.id, {
      baselineExperimentId: baselineId,
      candidateExperimentIds: [candidateId],
      minScoreDelta: 0.05,
      minSampleSize: 1,
      cursor: 0,
      limit: 2,
    });

    expect(first.candidates[0]?.tasks.items.map((item) => item.externalId)).toEqual([
      "item-0",
      "item-1",
    ]);
    expect(first.candidates[0]?.tasks.nextCursor).toBe(2);

    const second = await compareExperiments(ctx, ctx.user!.id, {
      baselineExperimentId: baselineId,
      candidateExperimentIds: [candidateId],
      minScoreDelta: 0.05,
      minSampleSize: 1,
      cursor: first.candidates[0]?.tasks.nextCursor ?? 0,
      limit: 2,
    });

    expect(second.candidates[0]?.tasks.items.map((item) => item.externalId)).toEqual(["item-2"]);
    expect(second.candidates[0]?.tasks.nextCursor).toBeNull();
  });
});
