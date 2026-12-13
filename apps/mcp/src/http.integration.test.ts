import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { sql } from "drizzle-orm";
import { authenticateApiKey } from "@hornet/api/lib/authenticate";
import { t } from "@hornet/api/trpc/init";
import { appRouter } from "@hornet/api/trpc/routers/index";
import { createDb, type Database } from "@hornet/db";

import { callerClient } from "./caller-client";
import { handleMcpRequest } from "./http";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);
const noCookies = { get: () => undefined, set: () => {}, clear: () => {} };
const createCaller = t.createCallerFactory(appRouter);

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

describe.skipIf(!DATABASE_URL)("remote MCP endpoint (Streamable HTTP)", () => {
  let db: Database;
  let http: Server;
  let url: URL;
  let userId: string;
  let workspaceId: string;
  let projectId: string;
  let writeKey: string;
  let readKey: string;

  async function connect(key?: string) {
    const client = new Client({ name: "test", version: "1" });
    await client.connect(
      new StreamableHTTPClientTransport(url, {
        requestInit: key ? { headers: { authorization: `Bearer ${key}` } } : {},
      }),
    );
    return client;
  }

  const text = (result: unknown) =>
    (result as { content: { text: string }[]; isError?: boolean }).content[0]?.text ?? "";

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
    const one = async (query: ReturnType<typeof sql>) => rowsOf(await db.execute(query))[0] ?? {};
    userId = String(
      (
        await one(
          sql`insert into users (email, name, password_hash) values (${`http-${suffix}@example.com`}, 'H', 'x') returning id`,
        )
      ).id,
    );
    workspaceId = String(
      (await one(sql`insert into workspaces (name) values (${`http-${suffix}`}) returning id`)).id,
    );
    await db.execute(
      sql`insert into workspace_members (workspace_id, user_id, role) values (${workspaceId}, ${userId}, 'owner')`,
    );
    projectId = String(
      (
        await one(
          sql`insert into projects (workspace_id, name) values (${workspaceId}, 'Remote MCP') returning id`,
        )
      ).id,
    );
    const owner = createCaller({
      db,
      user: { id: userId, email: "h@example.com", name: "H" },
      cookies: noCookies,
    });
    writeKey = (await owner.apiKeys.create({ projectId, name: "remote" })).key;
    readKey = (await owner.apiKeys.create({ projectId, name: "remote-read", access: "read" })).key;

    // the same wiring as apps/server: a parsed JSON body and a key-bound in-process caller
    http = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : undefined;
      await handleMcpRequest(req, res, body, async (authorization) => {
        const apiKey = authorization ? await authenticateApiKey(db, authorization) : null;
        return apiKey
          ? callerClient(createCaller({ db, user: null, apiKey, cookies: noCookies }))
          : null;
      });
    });
    await new Promise<void>((resolve) => http.listen(0, resolve));
    url = new URL(`http://localhost:${(http.address() as AddressInfo).port}/mcp`);
  });

  afterAll(async () => {
    http?.close();
    await db.execute(sql`delete from workspaces where id = ${workspaceId}::uuid`);
    await db.execute(sql`delete from users where id = ${userId}::uuid`);
  });

  test("a key connects, sees its project and can create things", async () => {
    const client = await connect(writeKey);
    expect(client.getInstructions()).toContain("project_overview");
    const { tools } = await client.listTools();
    expect(tools.length).toBeGreaterThanOrEqual(19);

    const overview = JSON.parse(
      text(await client.callTool({ name: "project_overview", arguments: {} })),
    );
    expect(overview.project).toMatchObject({ id: projectId, name: "Remote MCP" });
    const agent = JSON.parse(
      text(await client.callTool({ name: "create_agent", arguments: { name: "Remote bot" } })),
    );
    expect(agent.projectId).toBe(projectId);
    await client.close();
  });

  test("a read-only key reads but gets a clear error on writes", async () => {
    const client = await connect(readKey);
    const overview = await client.callTool({ name: "project_overview", arguments: {} });
    expect(JSON.parse(text(overview)).project.id).toBe(projectId);
    const denied = (await client.callTool({
      name: "create_dataset",
      arguments: { name: "nope" },
    })) as {
      isError?: boolean;
    };
    expect(denied.isError).toBe(true);
    expect(text(denied)).toBe("FORBIDDEN: This API key is read-only");
    await client.close();
  });

  test("validation errors name the field", async () => {
    const client = await connect(writeKey);
    const dataset = JSON.parse(
      text(await client.callTool({ name: "create_dataset", arguments: { name: "Strict" } })),
    );
    const bad = await client.callTool({
      name: "push_dataset_version",
      arguments: {
        datasetId: dataset.id,
        mode: "replace",
        items: [{ externalId: "a", input: null }],
      },
    });
    expect(text(bad)).toBe("BAD_REQUEST: items[0].input: input is required");
    await client.close();
  });

  test("no key or a wrong key is rejected with 401 before any MCP work", async () => {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("Bearer");
    await expect(connect("hrnt_wrongwrongwrongwrongwrong")).rejects.toThrow();
    expect((await fetch(url)).status).toBe(405);
  });
});
