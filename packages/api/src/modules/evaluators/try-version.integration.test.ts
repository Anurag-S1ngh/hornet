import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import type { Context } from "../../trpc/context";
import { tryEvaluatorVersion } from "./evaluators.service";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

describe.skipIf(!DATABASE_URL)("trying an evaluator version before saving it", () => {
  let db: Database;
  let ctx: Context;
  let ownerId: string;
  let memberId: string;
  let workspaceId: string;
  let evaluatorId: string;

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
    ctx = {
      db,
      user: null,
      cookies: { get: () => undefined, set: () => {}, clear: () => {} },
    } as Context;
    const one = async (query: ReturnType<typeof sql>) => rowsOf(await db.execute(query))[0] ?? {};
    ownerId = String(
      (
        await one(
          sql`insert into users (email, name, password_hash) values (${`try-o-${suffix}@example.com`}, 'O', 'x') returning id`,
        )
      ).id,
    );
    memberId = String(
      (
        await one(
          sql`insert into users (email, name, password_hash) values (${`try-m-${suffix}@example.com`}, 'M', 'x') returning id`,
        )
      ).id,
    );
    workspaceId = String(
      (await one(sql`insert into workspaces (name) values (${`try-${suffix}`}) returning id`)).id,
    );
    await db.execute(
      sql`insert into workspace_members (workspace_id, user_id, role) values (${workspaceId}, ${ownerId}, 'owner'), (${workspaceId}, ${memberId}, 'member')`,
    );
    const project = await one(
      sql`insert into projects (workspace_id, name) values (${workspaceId}, 'try') returning id`,
    );
    evaluatorId = String(
      (
        await one(
          sql`insert into evaluators (project_id, name) values (${project.id}, 'kw') returning id`,
        )
      ).id,
    );
  });

  afterAll(async () => {
    await db.execute(sql`delete from workspaces where id = ${workspaceId}::uuid`);
    await db.execute(sql`delete from users where id in (${ownerId}::uuid, ${memberId}::uuid)`);
  });

  const sample = { input: "q", expected: null, output: "Refund issued for invoice inv_1" };

  test("runs the kind on the sample and reports score and reason", async () => {
    const result = await tryEvaluatorVersion(ctx, ownerId, {
      evaluatorId,
      kind: "keywords",
      config: { values: ["refund", "invoice", "credit"], caseSensitive: false },
      sample,
    });
    expect(result).toMatchObject({ status: "succeeded", reason: "2 of 3 keywords matched" });
    expect(result.score).toBeCloseTo(2 / 3);
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });

  test("rejects a config the kind's schema doesn't accept", async () => {
    await expect(
      tryEvaluatorVersion(ctx, ownerId, {
        evaluatorId,
        kind: "keywords",
        config: { values: [] },
        sample,
      }),
    ).rejects.toThrow();
  });

  test("members can't run it (it may call out to the network)", async () => {
    await expect(
      tryEvaluatorVersion(ctx, memberId, {
        evaluatorId,
        kind: "contains",
        config: { value: "x" },
        sample,
      }),
    ).rejects.toThrow();
  });
});
