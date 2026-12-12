import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import { claimTasks } from "./claim.service";
import { executeTask } from "./runner.service";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

describe.skipIf(!DATABASE_URL)("task lease fencing", () => {
  let db: Database;
  let projectId: string;
  let agentServer: ReturnType<typeof Bun.serve>;
  const previousAllow = process.env.ALLOW_PRIVATE_HOSTS;

  const one = async (query: ReturnType<typeof sql>) => rowsOf(await db.execute(query))[0] ?? {};

  /** one running experiment with one pending task; returns its id */
  async function seedRun(
    name: string,
    opts: { output?: unknown; agentDelayMs?: number; timeoutMs?: number },
  ) {
    const ds = await one(
      sql`insert into datasets (project_id, name) values (${projectId}, ${name}) returning id`,
    );
    const dv = await one(sql`
      insert into dataset_versions (dataset_id, version, content_hash) values (${ds.id}, 1, 'h') returning id
    `);
    const item = await one(sql`
      insert into dataset_items (dataset_version_id, external_id, input, expected, position)
      values (${dv.id}, 'c1', '{}'::jsonb, '"ok"'::jsonb, 0) returning id
    `);
    const ag = await one(
      sql`insert into agents (project_id, name) values (${projectId}, ${name}) returning id`,
    );
    const endpoint = `http://127.0.0.1:${agentServer.port}/?delay=${opts.agentDelayMs ?? 0}`;
    const av = await one(sql`
      insert into agent_versions (agent_id, version, config)
      values (${ag.id}, 1, ${JSON.stringify({ endpoint })}::jsonb) returning id
    `);
    const ev = await one(
      sql`insert into evaluators (project_id, name) values (${projectId}, ${name}) returning id`,
    );
    const evv = await one(sql`
      insert into evaluator_versions (evaluator_id, version, kind, config)
      values (${ev.id}, 1, 'exact_match', '{}'::jsonb) returning id
    `);
    const ex = await one(sql`
      insert into experiments (project_id, name, status, dataset_version_id, agent_version_id, timeout_ms, max_retries)
      values (${projectId}, ${name}, 'running', ${dv.id}, ${av.id}, ${opts.timeoutMs ?? 30000}, 3) returning id
    `);
    await db.execute(sql`
      insert into experiment_evaluators (experiment_id, evaluator_version_id, position) values (${ex.id}, ${evv.id}, 0)
    `);
    const task = await one(sql`
      insert into evaluation_tasks (experiment_id, dataset_item_id, output)
      values (${ex.id}, ${item.id}, ${opts.output === undefined ? null : JSON.stringify(opts.output)}::jsonb)
      returning id
    `);
    return { experimentId: String(ex.id), taskId: String(task.id) };
  }

  const taskRow = (id: string) =>
    one(sql`
      select t.status::text as status, t.claimed_by, t.output,
             (select count(*)::int from evaluator_results r where r.task_id = t.id) as results
      from evaluation_tasks t where t.id = ${id}
    `);

  beforeAll(async () => {
    process.env.ALLOW_PRIVATE_HOSTS = "true";
    agentServer = Bun.serve({
      port: 0,
      async fetch(req) {
        const delay = Number(new URL(req.url).searchParams.get("delay") ?? 0);
        if (delay) await Bun.sleep(delay);
        return Response.json({ output: "ok" });
      },
    });
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
    const ws = await one(
      sql`insert into workspaces (name) values (${"fence-" + suffix}) returning id`,
    );
    projectId = String(
      (
        await one(
          sql`insert into projects (workspace_id, name) values (${ws.id}, 'f') returning id`,
        )
      ).id,
    );
  });

  afterAll(async () => {
    agentServer.stop(true);
    if (previousAllow === undefined) delete process.env.ALLOW_PRIVATE_HOSTS;
    else process.env.ALLOW_PRIVATE_HOSTS = previousAllow;
    await db.execute(sql`delete from experiments where project_id = ${projectId}`);
    await db.execute(sql`delete from workspaces where name = ${"fence-" + suffix}`);
  });

  test("a worker that lost its lease writes nothing", async () => {
    const { experimentId, taskId } = await seedRun("lost-lease", { output: "ok" });
    const [claimed] = (await claimTasks(db, `stale-${suffix}`, 50)).filter(
      (t) => t.experimentId === experimentId,
    );
    expect(claimed).toBeDefined();

    // the lease expired, the reaper requeued it, and another worker now holds it
    await db.execute(
      sql`update evaluation_tasks set claimed_by = ${"fresh-" + suffix} where id = ${taskId}`,
    );

    const outcome = await executeTask(db, claimed!);

    expect(outcome.status).toBe("skipped");
    expect(await taskRow(taskId)).toMatchObject({
      status: "running",
      claimed_by: `fresh-${suffix}`,
      results: 0,
    });
  });

  test("an agent reply that arrives after the task deadline is not saved", async () => {
    const { experimentId, taskId } = await seedRun("late", { agentDelayMs: 400, timeoutMs: 2000 });
    const [claimed] = (await claimTasks(db, `w-${suffix}`, 50)).filter(
      (t) => t.experimentId === experimentId,
    );
    // the deadline passes while the agent is still answering
    const outcome = await executeTask(db, {
      ...claimed!,
      deadlineAt: new Date(Date.now() + 100).toISOString(),
    });

    expect(outcome).toMatchObject({ status: "pending", errorKind: "timeout" });
    expect(await taskRow(taskId)).toMatchObject({ status: "pending", output: null });
  });

  test("the normal path still succeeds", async () => {
    const { experimentId, taskId } = await seedRun("ok", {});
    const [claimed] = (await claimTasks(db, `w2-${suffix}`, 50)).filter(
      (t) => t.experimentId === experimentId,
    );
    expect(await executeTask(db, claimed!)).toMatchObject({ status: "succeeded" });
    expect(await taskRow(taskId)).toMatchObject({
      status: "succeeded",
      claimed_by: null,
      output: "ok",
      results: 1,
    });
  });
});
