import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import { claimTasks } from "../execution/claim.service";
import { executeTask } from "../execution/runner.service";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

/**
 * Runs a real task through the worker with an llm_judge evaluator against a local
 * OpenAI-compatible server (the same API shape Ollama, OpenAI, and others expose).
 */
describe.skipIf(!DATABASE_URL)("llm judge end to end", () => {
  let db: Database;
  let projectId: string;
  let server: ReturnType<typeof Bun.serve>;
  const requests: { path: string; auth: string | null; body: any }[] = [];
  const saved = { ...process.env };

  const one = async (query: ReturnType<typeof sql>) => rowsOf(await db.execute(query))[0] ?? {};

  beforeAll(async () => {
    server = Bun.serve({
      port: 0,
      async fetch(req) {
        const url = new URL(req.url);
        const body = (await req.json()) as any;
        if (url.pathname === "/agent") return Response.json({ output: "Paris" });
        requests.push({ path: url.pathname, auth: req.headers.get("authorization"), body });
        const output = JSON.parse(body.messages[1].content).output;
        const verdict =
          output === "Paris"
            ? { score: 90, reason: "Correct capital" }
            : { score: 10, reason: "Wrong" };
        return Response.json({ choices: [{ message: { content: JSON.stringify(verdict) } }] });
      },
    });
    process.env.ALLOW_PRIVATE_HOSTS = "true"; // the judge runs on localhost, like Ollama
    process.env.LLM_JUDGE_BASE_URL = `http://127.0.0.1:${server.port}/v1`;
    process.env.LLM_JUDGE_MODEL = "test-model";
    process.env.LLM_JUDGE_API_KEY = "judge-key";

    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
    const ws = await one(
      sql`insert into workspaces (name) values (${"judge-" + suffix}) returning id`,
    );
    projectId = String(
      (
        await one(
          sql`insert into projects (workspace_id, name) values (${ws.id}, 'j') returning id`,
        )
      ).id,
    );
  });

  afterAll(async () => {
    server.stop(true);
    for (const key of [
      "ALLOW_PRIVATE_HOSTS",
      "LLM_JUDGE_BASE_URL",
      "LLM_JUDGE_MODEL",
      "LLM_JUDGE_API_KEY",
    ]) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    await db.execute(sql`delete from experiments where project_id = ${projectId}`);
    await db.execute(sql`delete from workspaces where name = ${"judge-" + suffix}`);
  });

  test("scores a task with the configured judge and stores the verdict", async () => {
    const ds = await one(
      sql`insert into datasets (project_id, name) values (${projectId}, 'd') returning id`,
    );
    const dv = await one(
      sql`insert into dataset_versions (dataset_id, version, content_hash) values (${ds.id}, 1, 'h') returning id`,
    );
    const item = await one(sql`
      insert into dataset_items (dataset_version_id, external_id, input, expected, position)
      values (${dv.id}, 'capital', '{"q":"Capital of France?"}'::jsonb, '"Paris"'::jsonb, 0) returning id
    `);
    const ag = await one(
      sql`insert into agents (project_id, name) values (${projectId}, 'a') returning id`,
    );
    const av = await one(sql`
      insert into agent_versions (agent_id, version, config)
      values (${ag.id}, 1, ${JSON.stringify({ endpoint: `http://127.0.0.1:${server.port}/agent` })}::jsonb) returning id
    `);
    const ev = await one(
      sql`insert into evaluators (project_id, name) values (${projectId}, 'judge') returning id`,
    );
    const evv = await one(sql`
      insert into evaluator_versions (evaluator_id, version, kind, config)
      values (${ev.id}, 1, 'llm_judge', '{"prompt":"Is the answer correct?","scale":"0-100"}'::jsonb) returning id
    `);
    const ex = await one(sql`
      insert into experiments (project_id, name, status, dataset_version_id, agent_version_id)
      values (${projectId}, 'judged', 'running', ${dv.id}, ${av.id}) returning id
    `);
    await db.execute(sql`
      insert into experiment_evaluators (experiment_id, evaluator_version_id, position, threshold)
      values (${ex.id}, ${evv.id}, 0, 0.5)
    `);
    const task = await one(sql`
      insert into evaluation_tasks (experiment_id, dataset_item_id) values (${ex.id}, ${item.id}) returning id
    `);

    const [claimed] = (await claimTasks(db, `judge-${suffix}`, 50)).filter(
      (t) => t.experimentId === ex.id,
    );
    expect(await executeTask(db, claimed!)).toEqual({ status: "succeeded" });

    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ path: "/v1/chat/completions", auth: "Bearer judge-key" });
    expect(requests[0]?.body.model).toBe("test-model");

    const result = await one(
      sql`select score, passed, reason, status::text from evaluator_results where task_id = ${task.id}`,
    );
    expect(result).toEqual({
      score: 0.9,
      passed: true,
      reason: "Correct capital",
      status: "succeeded",
    });
  });
});
