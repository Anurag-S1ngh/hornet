import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import type { Context } from "../../trpc/context";
import { testAgentEndpoint } from "./agents.service";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

describe.skipIf(!DATABASE_URL)("agents.testEndpoint", () => {
  let db: Database;
  let ctx: Context;
  let ownerId: string;
  let memberId: string;
  let workspaceId: string;
  let agentId: string;
  let server: ReturnType<typeof Bun.serve>;
  let base: string;
  const previousAllow = process.env.ALLOW_PRIVATE_AGENT_HOSTS;
  let lastBody: unknown = null;
  let lastHeaders: Headers | null = null;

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
          sql`insert into users (email, name, password_hash) values (${`te-owner-${suffix}@example.com`}, 'Owner', 'x') returning id`,
        )
      ).id,
    );
    memberId = String(
      (
        await one(
          sql`insert into users (email, name, password_hash) values (${`te-member-${suffix}@example.com`}, 'Member', 'x') returning id`,
        )
      ).id,
    );
    workspaceId = String(
      (await one(sql`insert into workspaces (name) values (${`te-${suffix}`}) returning id`)).id,
    );
    await db.execute(
      sql`insert into workspace_members (workspace_id, user_id, role) values (${workspaceId}, ${ownerId}, 'owner'), (${workspaceId}, ${memberId}, 'member')`,
    );
    const project = await one(
      sql`insert into projects (workspace_id, name) values (${workspaceId}, 'te') returning id`,
    );
    agentId = String(
      (
        await one(
          sql`insert into agents (project_id, name) values (${project.id}, 'te agent') returning id`,
        )
      ).id,
    );

    server = Bun.serve({
      port: 0,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        lastBody = await request.json();
        lastHeaders = request.headers;
        if (path === "/ok") return Response.json({ output: { answer: "pong" } });
        if (path === "/no-output") return Response.json({ result: "pong" });
        return new Response("boom", { status: 500 });
      },
    });
    base = `http://127.0.0.1:${server.port}`;
  });

  afterAll(async () => {
    server.stop(true);
    if (previousAllow === undefined) delete process.env.ALLOW_PRIVATE_AGENT_HOSTS;
    else process.env.ALLOW_PRIVATE_AGENT_HOSTS = previousAllow;
    await db.execute(sql`delete from workspaces where id = ${workspaceId}::uuid`);
    await db.execute(sql`delete from users where id in (${ownerId}::uuid, ${memberId}::uuid)`);
  });

  test("reports a working endpoint, sending the sample input and headers", async () => {
    process.env.ALLOW_PRIVATE_AGENT_HOSTS = "true";
    const result = await testAgentEndpoint(ctx, ownerId, {
      agentId,
      config: { endpoint: `${base}/ok`, headers: { "x-team": "evals" } },
      input: { ticket: "hi" },
    });
    expect(result).toMatchObject({
      ok: true,
      status: 200,
      errorKind: null,
      outputPreview: '{"answer":"pong"}',
    });
    expect(lastBody).toMatchObject({ input: { ticket: "hi" }, expected: null });
    expect(lastHeaders?.get("x-team")).toBe("evals");
  });

  test("explains a missing output field and a server error", async () => {
    process.env.ALLOW_PRIVATE_AGENT_HOSTS = "true";
    const missing = await testAgentEndpoint(ctx, ownerId, {
      agentId,
      config: { endpoint: `${base}/no-output` },
    });
    expect(missing).toMatchObject({ ok: false, errorKind: "invalid_output" });
    expect(missing.message).toContain("output");

    const broken = await testAgentEndpoint(ctx, ownerId, {
      agentId,
      config: { endpoint: `${base}/fail` },
    });
    expect(broken).toMatchObject({ ok: false, errorKind: "http_5xx", status: 500 });
  });

  test("keeps blocking private hosts unless the server allows them", async () => {
    delete process.env.ALLOW_PRIVATE_AGENT_HOSTS;
    const blocked = await testAgentEndpoint(ctx, ownerId, {
      agentId,
      config: { endpoint: `${base}/ok` },
    });
    expect(blocked).toMatchObject({ ok: false, errorKind: "invalid_config" });
    expect(blocked.message).toContain("private host");
  });

  test("members cannot test endpoints", async () => {
    await expect(
      testAgentEndpoint(ctx, memberId, { agentId, config: { endpoint: `${base}/ok` } }),
    ).rejects.toThrow();
  });
});
