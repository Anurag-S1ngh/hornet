import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import type { Context } from "../../trpc/context";
import { getExperiment, searchExperiments } from "./experiments.service";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

describe.skipIf(!DATABASE_URL)("experiment list summary and detail labels", () => {
  let db: Database;
  let ctx: Context;
  let userId: string;
  let workspaceId: string;
  let projectId: string;
  let experimentId: string;
  let emptyExperimentId: string;
  let agentId: string;
  let datasetId: string;

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
    ctx = {
      db,
      user: null,
      cookies: { get: () => undefined, set: () => {}, clear: () => {} },
    } as Context;
    const one = async (query: ReturnType<typeof sql>) => rowsOf(await db.execute(query))[0] ?? {};

    userId = String(
      (
        await one(
          sql`insert into users (email, name, password_hash) values (${`sum-${suffix}@example.com`}, 'Sum', 'x') returning id`,
        )
      ).id,
    );
    workspaceId = String(
      (await one(sql`insert into workspaces (name) values (${`sum-${suffix}`}) returning id`)).id,
    );
    await db.execute(
      sql`insert into workspace_members (workspace_id, user_id, role) values (${workspaceId}, ${userId}, 'owner')`,
    );
    projectId = String(
      (
        await one(
          sql`insert into projects (workspace_id, name) values (${workspaceId}, 'sum') returning id`,
        )
      ).id,
    );
    datasetId = String(
      (
        await one(
          sql`insert into datasets (project_id, name) values (${projectId}, 'Tickets') returning id`,
        )
      ).id,
    );
    const datasetVersion = await one(
      sql`insert into dataset_versions (dataset_id, version, content_hash) values (${datasetId}, 2, 'h') returning id`,
    );
    for (let i = 0; i < 3; i += 1) {
      await db.execute(
        sql`insert into dataset_items (dataset_version_id, external_id, input, position) values (${datasetVersion.id}, ${`c${i}`}, '{}'::jsonb, ${i})`,
      );
    }
    agentId = String(
      (
        await one(
          sql`insert into agents (project_id, name) values (${projectId}, 'Triage bot') returning id`,
        )
      ).id,
    );
    const agentVersion = await one(
      sql`insert into agent_versions (agent_id, version, config) values (${agentId}, 3, '{}'::jsonb) returning id`,
    );
    const evaluator = await one(
      sql`insert into evaluators (project_id, name) values (${projectId}, 'match') returning id`,
    );
    const evaluatorVersion = await one(
      sql`insert into evaluator_versions (evaluator_id, version, kind, config) values (${evaluator.id}, 1, 'exact_match', '{}'::jsonb) returning id`,
    );

    experimentId = String(
      (
        await one(
          sql`insert into experiments (project_id, name, status, dataset_version_id, agent_version_id) values (${projectId}, 'run', 'completed', ${datasetVersion.id}, ${agentVersion.id}) returning id`,
        )
      ).id,
    );
    emptyExperimentId = String(
      (
        await one(
          sql`insert into experiments (project_id, name, status, dataset_version_id, agent_version_id) values (${projectId}, 'draft run', 'draft', ${datasetVersion.id}, ${agentVersion.id}) returning id`,
        )
      ).id,
    );
    // c0 passes its check, c1 fails its check, c2's agent call failed
    for (const [externalId, status, passed] of [
      ["c0", "succeeded", true],
      ["c1", "succeeded", false],
      ["c2", "failed", null],
    ] as const) {
      const task = await one(sql`
        insert into evaluation_tasks (experiment_id, dataset_item_id, status)
        select ${experimentId}::uuid, id, ${status} from dataset_items where dataset_version_id = ${datasetVersion.id}::uuid and external_id = ${externalId}
        returning id`);
      if (passed !== null) {
        await db.execute(
          sql`insert into evaluator_results (task_id, evaluator_version_id, status, score, passed) values (${task.id}, ${evaluatorVersion.id}, 'succeeded', ${passed ? 1 : 0}, ${passed})`,
        );
      }
    }
  });

  afterAll(async () => {
    await db.execute(sql`delete from experiments where project_id = ${projectId}::uuid`);
    await db.execute(sql`delete from workspaces where id = ${workspaceId}::uuid`);
    await db.execute(sql`delete from users where id = ${userId}::uuid`);
  });

  test("each listed run carries its labels, progress and task pass rate", async () => {
    const page = await searchExperiments(ctx, userId, { projectId, limit: 20 });
    const run = page.items.find((item) => item.id === experimentId);
    expect(run?.summary).toEqual({
      agentName: "Triage bot",
      agentVersion: 3,
      datasetName: "Tickets",
      datasetVersion: 2,
      tasksTotal: 3,
      tasksDone: 3,
      passRate: 0.5,
    });
    const draft = page.items.find((item) => item.id === emptyExperimentId);
    expect(draft?.summary).toMatchObject({ tasksTotal: 0, tasksDone: 0, passRate: null });
  });

  test("the detail names the agent and dataset the pinned versions belong to", async () => {
    const detail = await getExperiment(ctx, userId, experimentId);
    expect(detail.agentVersion).toMatchObject({ version: 3, agentId, agentName: "Triage bot" });
    expect(detail.datasetVersion).toMatchObject({ version: 2, datasetId, datasetName: "Tickets" });
  });
});
