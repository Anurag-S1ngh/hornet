import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import type { Context } from "../../trpc/context";
import { getDashboardOverview } from "./dashboard.service";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

describe.skipIf(!DATABASE_URL)("dashboard overview", () => {
  let db: Database;
  let ctx: Context;
  let userId: string;
  let outsiderId: string;
  const workspaceIds: unknown[] = [];

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
    ctx = {
      db,
      user: null,
      cookies: { get: () => undefined, set: () => {}, clear: () => {} },
    };
    const one = async (query: ReturnType<typeof sql>) => {
      const [row] = rowsOf(await db.execute(query));
      return row ?? {};
    };

    const user = await one(sql`
      insert into users (email, name, password_hash)
      values (${"dash-" + suffix + "@example.com"}, 'Dash', 'hash') returning id
    `);
    const outsider = await one(sql`
      insert into users (email, name, password_hash)
      values (${"dash-out-" + suffix + "@example.com"}, 'Out', 'hash') returning id
    `);
    userId = String(user.id);
    outsiderId = String(outsider.id);

    /** a workspace + project with one dataset version of `items` items and one agent version */
    async function setup(owner: string, label: string, items: number) {
      const workspace = await one(
        sql`insert into workspaces (name) values (${label + "-" + suffix}) returning id`,
      );
      workspaceIds.push(workspace.id);
      await db.execute(sql`
        insert into workspace_members (workspace_id, user_id, role) values (${workspace.id}, ${owner}, 'owner')
      `);
      const project = await one(sql`
        insert into projects (workspace_id, name) values (${workspace.id}, ${label}) returning id
      `);
      const dataset = await one(sql`
        insert into datasets (project_id, name) values (${project.id}, 'ds') returning id
      `);
      const version = await one(sql`
        insert into dataset_versions (dataset_id, version, content_hash) values (${dataset.id}, 1, 'h') returning id
      `);
      for (let i = 0; i < items; i += 1) {
        await db.execute(sql`
          insert into dataset_items (dataset_version_id, external_id, input, position)
          values (${version.id}, ${"item-" + i}, '{}'::jsonb, ${i})
        `);
      }
      const agent = await one(sql`
        insert into agents (project_id, name) values (${project.id}, 'agent') returning id
      `);
      const agentVersion = await one(sql`
        insert into agent_versions (agent_id, version, config) values (${agent.id}, 1, '{}'::jsonb) returning id
      `);
      const evaluator = await one(sql`
        insert into evaluators (project_id, name) values (${project.id}, 'exact') returning id
      `);
      const evaluatorVersion = await one(sql`
        insert into evaluator_versions (evaluator_id, version, kind, config)
        values (${evaluator.id}, 1, 'exact_match', '{}'::jsonb) returning id
      `);
      return { project, version, agentVersion, evaluatorVersion };
    }

    /** an experiment that finished `daysAgo` days ago, with one scored task per outcome */
    async function run(
      env: Awaited<ReturnType<typeof setup>>,
      name: string,
      status: string,
      daysAgo: number | null,
      outcomes: boolean[],
    ) {
      const experiment = await one(sql`
        insert into experiments (project_id, name, status, dataset_version_id, agent_version_id, completed_at, created_at)
        values (${env.project.id}, ${name}, ${status}, ${env.version.id}, ${env.agentVersion.id},
                ${daysAgo === null ? null : sql`now() - (${daysAgo} * interval '1 day')`},
                now() - (${daysAgo ?? 0} * interval '1 day'))
        returning id
      `);
      for (const [index, passed] of outcomes.entries()) {
        const task = await one(sql`
          insert into evaluation_tasks (experiment_id, dataset_item_id, status)
          select ${experiment.id}::uuid, id, 'succeeded' from dataset_items
          where dataset_version_id = ${env.version.id}::uuid and external_id = ${"item-" + index}
          returning id
        `);
        await db.execute(sql`
          insert into evaluator_results (task_id, evaluator_version_id, status, score, passed)
          values (${task.id}, ${env.evaluatorVersion.id}, 'succeeded', ${passed ? 1 : 0}, ${passed})
        `);
      }
    }

    const mine = await setup(userId, "mine", 4);
    await run(mine, "today", "completed", 0, [true, true, true, false]); // 3/4
    await run(mine, "last week", "failed", 6, [true]); // 1/1
    await run(mine, "older", "completed", 40, [false, false]); // previous window: 0/2
    await run(mine, "running", "running", null, []);

    // someone else's workspace must never leak into this user's numbers
    const theirs = await setup(outsiderId, "theirs", 2);
    await run(theirs, "not mine", "completed", 0, [false, false]);
  });

  afterAll(async () => {
    for (const id of workspaceIds) {
      await db.execute(
        sql`delete from experiments where project_id in (select id from projects where workspace_id = ${id}::uuid)`,
      );
      await db.execute(sql`delete from workspaces where id = ${id}::uuid`);
    }
    await db.execute(sql`delete from users where id in (${userId}::uuid, ${outsiderId}::uuid)`);
  });

  test("counts only the user's workspaces, projects and experiments", async () => {
    const overview = await getDashboardOverview(ctx, userId);
    expect(overview.totals).toEqual({ workspaces: 1, projects: 1, experiments: 4, active: 1 });
  });

  test("buckets finished runs by day across the last 28 days", async () => {
    const { runsByDay } = await getDashboardOverview(ctx, userId);
    expect(runsByDay).toHaveLength(28);
    expect(runsByDay.at(-1)).toMatchObject({ completed: 1, failed: 0 });
    expect(runsByDay.at(-7)).toMatchObject({ completed: 0, failed: 1 });
    const total = runsByDay.reduce((sum, day) => sum + day.completed + day.failed, 0);
    expect(total).toBe(2); // the 40-day-old run and the running one are outside
  });

  test("pass rate compares the last 30 days with the 30 before", async () => {
    const { passRate } = await getDashboardOverview(ctx, userId);
    expect(passRate.current).toBeCloseTo(4 / 5);
    expect(passRate.previous).toBe(0);
    expect(passRate.tasksEvaluated).toBe(5);
  });

  test("lists recent experiments newest first with their own pass rate", async () => {
    const { recentExperiments } = await getDashboardOverview(ctx, userId);
    expect(recentExperiments.map((e) => e.name)).toEqual([
      "running",
      "today",
      "last week",
      "older",
    ]);
    expect(recentExperiments[1]).toMatchObject({
      projectName: "mine",
      tasksTotal: 4,
      passRate: 0.75,
    });
    expect(recentExperiments[0]).toMatchObject({ tasksTotal: 0, passRate: null });
  });

  test("a user with nothing gets zeros, not errors", async () => {
    const overview = await getDashboardOverview(ctx, "00000000-0000-0000-0000-000000000000");
    expect(overview.totals).toEqual({ workspaces: 0, projects: 0, experiments: 0, active: 0 });
    expect(overview.passRate.current).toBeNull();
    expect(overview.recentExperiments).toEqual([]);
  });
});
