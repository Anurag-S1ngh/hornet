import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { sql } from "drizzle-orm";
import { authenticateApiKey } from "@hornet/api/lib/authenticate";
import { t } from "@hornet/api/trpc/init";
import { appRouter } from "@hornet/api/trpc/routers/index";
import { createDb, type Database } from "@hornet/db";

import { createClient } from "./client";
import { registerTools } from "./tools";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);
const noCookies = { get: () => undefined, set: () => {}, clear: () => {} };

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

describe.skipIf(!DATABASE_URL)("Hornet MCP server against the real API", () => {
  let db: Database;
  let userId: string;
  let workspaceId: string;
  let projectId: string;
  let mcp: Client;

  async function call(name: string, args: Record<string, unknown> = {}) {
    const result = (await mcp.callTool({ name, arguments: args })) as {
      isError?: boolean;
      content: { type: string; text: string }[];
    };
    const text = result.content[0]?.text ?? "";
    if (result.isError) return { error: text };
    return JSON.parse(text);
  }

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
    const one = async (query: ReturnType<typeof sql>) => rowsOf(await db.execute(query))[0] ?? {};
    userId = String(
      (
        await one(
          sql`insert into users (email, name, password_hash) values (${`mcp-${suffix}@example.com`}, 'M', 'x') returning id`,
        )
      ).id,
    );
    workspaceId = String(
      (await one(sql`insert into workspaces (name) values (${`mcp-${suffix}`}) returning id`)).id,
    );
    await db.execute(
      sql`insert into workspace_members (workspace_id, user_id, role) values (${workspaceId}, ${userId}, 'owner')`,
    );
    projectId = String(
      (
        await one(
          sql`insert into projects (workspace_id, name) values (${workspaceId}, 'MCP project') returning id`,
        )
      ).id,
    );
    const owner = t.createCallerFactory(appRouter)({
      db,
      user: { id: userId, email: "m@example.com", name: "M" },
      cookies: noCookies,
    });
    const { key } = await owner.apiKeys.create({ projectId, name: "agent" });

    // the real router over HTTP semantics, without a listening server
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      const req =
        input instanceof Request ? new Request(input, init) : new Request(String(input), init);
      return fetchRequestHandler({
        endpoint: "/trpc",
        req,
        router: appRouter,
        createContext: async () => ({
          db,
          user: null,
          apiKey: await authenticateApiKey(db, req.headers.get("authorization") ?? ""),
          cookies: noCookies,
        }),
      });
    }) as typeof fetch;

    const server = new McpServer({ name: "hornet", version: "test" });
    registerTools(server, {
      client: createClient({ apiUrl: "http://hornet.test", apiKey: key, fetch: fetchImpl }),
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    mcp = new Client({ name: "test", version: "1" });
    await Promise.all([server.connect(serverSide), mcp.connect(clientSide)]);
  });

  afterAll(async () => {
    await mcp?.close();
    await db.execute(sql`delete from experiments where project_id = ${projectId}::uuid`);
    await db.execute(sql`delete from workspaces where id = ${workspaceId}::uuid`);
    await db.execute(sql`delete from users where id = ${userId}::uuid`);
  });

  test("lists the tools an agent needs", async () => {
    const { tools } = await mcp.listTools();
    expect(tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining([
        "project_overview",
        "push_agent_version",
        "push_dataset_version",
        "run_experiment",
        "rerun_experiment",
        "get_results",
        "compare_experiments",
      ]),
    );
  });

  test("an agent sets up a project from nothing and starts runs", async () => {
    expect((await call("project_overview")).project).toMatchObject({
      id: projectId,
      name: "MCP project",
    });

    const agent = await call("create_agent", { name: "Support bot" });
    const v1 = await call("push_agent_version", {
      agentId: agent.id,
      endpoint: "https://agents.example.com/v1",
      extra: { model: "small" },
    });
    expect(v1.version).toBe(1);

    const dataset = await call("create_dataset", { name: "Tickets" });
    await call("push_dataset_version", {
      datasetId: dataset.id,
      items: [
        { externalId: "a", input: "refund?", expected: "refund" },
        { externalId: "b", input: "bug!", expected: "bug" },
      ],
    });
    // merge: change "b", add "c", keep "a"
    const merged = await call("push_dataset_version", {
      datasetId: dataset.id,
      items: [
        { externalId: "b", input: "bug!!", expected: "bug" },
        { externalId: "c", input: "hi", expected: "other" },
      ],
    });
    expect(merged).toMatchObject({ version: 2, cases: 3 });
    const cases = await call("list_dataset_cases", { datasetId: dataset.id });
    expect(cases.total).toBe(3);
    expect(cases.items.find((item: { externalId: string }) => item.externalId === "b").input).toBe(
      "bug!!",
    );

    const evaluator = await call("create_evaluator", { name: "Intent" });
    await call("push_evaluator_version", {
      evaluatorId: evaluator.id,
      kind: "exact_match",
      config: {},
    });
    expect(
      await call("try_evaluator", {
        evaluatorId: evaluator.id,
        kind: "exact_match",
        output: "bug",
        expected: "bug",
      }),
    ).toMatchObject({ status: "succeeded", score: 1 });

    const overview = await call("project_overview");
    expect(overview.datasets[0].latestVersion.version).toBe(2);
    expect(overview.evaluators).toHaveLength(1);

    // no evaluators given: every evaluator's latest version is attached
    const run = await call("run_experiment", {
      name: "first run",
      datasetVersionId: overview.datasets[0].latestVersion.id,
      agentVersionId: v1.id,
    });
    expect(run.status).toBe("running");
    expect(run.total).toBe(3);
    const detail = await call("get_experiment", { experimentId: run.experimentId });
    expect(detail.evaluators).toHaveLength(1);
    expect(detail.metrics.tasksTotal).toBe(3);

    // a new agent version, re-run with everything else copied
    const v2 = await call("push_agent_version", {
      agentId: agent.id,
      endpoint: "https://agents.example.com/v2",
    });
    const rerun = await call("rerun_experiment", {
      experimentId: run.experimentId,
      agentVersionId: v2.id,
    });
    expect(rerun.name).toBe("first run (re-run)");
    const rerunDetail = await call("get_experiment", { experimentId: rerun.experimentId });
    expect(rerunDetail.agentVersionId).toBe(v2.id);
    expect(rerunDetail.datasetVersionId).toBe(detail.datasetVersionId);
    expect(rerunDetail.evaluators[0].evaluatorVersionId).toBe(
      detail.evaluators[0].evaluatorVersionId,
    );

    expect((await call("list_experiments")).total).toBe(2);
    const results = await call("get_results", {
      experimentId: run.experimentId,
      includeOutputs: true,
    });
    expect(results.items).toHaveLength(3);
    expect(results.items[0]).toHaveProperty("input");
  });

  test("errors come back as tool errors with the API's reason", async () => {
    const missing = await call("get_experiment", { experimentId: crypto.randomUUID() });
    expect(missing.error).toContain("NOT_FOUND");
    const bad = await call("push_evaluator_version", {
      evaluatorId: crypto.randomUUID(),
      kind: "keywords",
      config: { values: [] },
    });
    expect(bad.error).toBeDefined();
  });
});
