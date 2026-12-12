import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import type { Context } from "../../trpc/context";
import { getTaskDetail } from "./dispatcher.service";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

describe.skipIf(!DATABASE_URL)("getTaskDetail", () => {
  let db: Database;
  let ctx: Context;
  let ownerId: string;
  let outsiderId: string;
  let taskId: string;

  const one = async (query: ReturnType<typeof sql>) => {
    const [row] = rowsOf(await db.execute(query));
    return row ?? {};
  };

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });

    ownerId = String(
      (
        await one(sql`
          insert into users (email, name, password_hash)
          values (${"td-" + suffix + "@example.com"}, 'Owner', 'hash') returning id
        `)
      ).id,
    );
    outsiderId = String(
      (
        await one(sql`
          insert into users (email, name, password_hash)
          values (${"td-out-" + suffix + "@example.com"}, 'Outsider', 'hash') returning id
        `)
      ).id,
    );
    const workspace = await one(
      sql`insert into workspaces (name) values (${"td-" + suffix}) returning id`,
    );
    await db.execute(sql`
      insert into workspace_members (workspace_id, user_id, role)
      values (${workspace.id}, ${ownerId}, 'member')
    `);
    const project = await one(sql`
      insert into projects (workspace_id, name) values (${workspace.id}, ${"td-" + suffix}) returning id
    `);
    const dataset = await one(sql`
      insert into datasets (project_id, name) values (${project.id}, ${"td-" + suffix}) returning id
    `);
    const version = await one(sql`
      insert into dataset_versions (dataset_id, version, content_hash)
      values (${dataset.id}, 1, 'h') returning id
    `);
    const item = await one(sql`
      insert into dataset_items (dataset_version_id, external_id, input, expected, position)
      values (${version.id}, 'case-1', '{"q":"hi"}'::jsonb, '{"a":"hello"}'::jsonb, 0)
      returning id
    `);
    const agent = await one(sql`
      insert into agents (project_id, name) values (${project.id}, ${"td-" + suffix}) returning id
    `);
    const agentVersion = await one(sql`
      insert into agent_versions (agent_id, version, config)
      values (${agent.id}, 1, '{}'::jsonb) returning id
    `);
    const experiment = await one(sql`
      insert into experiments (project_id, name, status, dataset_version_id, agent_version_id)
      values (${project.id}, 'td', 'failed', ${version.id}, ${agentVersion.id}) returning id
    `);
    const task = await one(sql`
      insert into evaluation_tasks (experiment_id, dataset_item_id, status, attempt_count, output, error)
      values (${experiment.id}, ${item.id}, 'failed', 3, '{"a":"hey"}'::jsonb,
              '{"kind":"http_5xx","message":"Agent returned 503","status":503,"retryable":true}'::jsonb)
      returning id
    `);
    taskId = String(task.id);

    ctx = {
      db,
      user: { id: ownerId, email: "td@example.com", name: "Owner" },
      cookies: { get: () => undefined, set: () => {}, clear: () => {} },
    };
  });

  afterAll(async () => {
    await db.execute(sql`delete from workspaces where name = ${"td-" + suffix}`);
    await db.execute(sql`delete from users where id in (${ownerId}, ${outsiderId})`);
  });

  test("returns the input, expected value, agent output, and error for a workspace member", async () => {
    const detail = await getTaskDetail(ctx, ownerId, taskId);

    expect(detail).toMatchObject({
      id: taskId,
      externalId: "case-1",
      status: "failed",
      input: { q: "hi" },
      expected: { a: "hello" },
      output: { a: "hey" },
      usage: null,
      error: { kind: "http_5xx", message: "Agent returned 503" },
    });
  });

  test("hides the task from users outside the workspace", async () => {
    await expect(getTaskDetail(ctx, outsiderId, taskId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  test("returns NOT_FOUND for an unknown task", async () => {
    await expect(
      getTaskDetail(ctx, ownerId, "00000000-0000-4000-8000-000000000000"),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
