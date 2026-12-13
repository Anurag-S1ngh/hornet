import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { sql } from "drizzle-orm";
import { authenticateApiKey } from "@hornet/api/lib/authenticate";
import { t } from "@hornet/api/trpc/init";
import { appRouter } from "@hornet/api/trpc/routers/index";
import { createDb, type Database } from "@hornet/db";

// The CLI lives in ci/ so it can be copied into other repos; it's tested here, where the API is importable.
const CLI = resolve(import.meta.dir, "../../../ci/hornet.mjs");
const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);
const noCookies = { get: () => undefined, set: () => {}, clear: () => {} };

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

describe.skipIf(!DATABASE_URL)("hornet CLI against a real API server", () => {
  let db: Database;
  let server: ReturnType<typeof Bun.serve>;
  let userId: string;
  let workspaceId: string;
  let projectId: string;
  let key: string;
  let dir: string;

  async function cli(...args: string[]) {
    const proc = Bun.spawn(["node", CLI, ...args], {
      env: {
        ...process.env,
        HORNET_API_URL: `http://localhost:${server.port}`,
        HORNET_API_KEY: key,
      },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    return { stdout, stderr, code, json: () => JSON.parse(stdout) };
  }

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
    const one = async (query: ReturnType<typeof sql>) => rowsOf(await db.execute(query))[0] ?? {};
    userId = String(
      (
        await one(
          sql`insert into users (email, name, password_hash) values (${`cli-${suffix}@example.com`}, 'C', 'x') returning id`,
        )
      ).id,
    );
    workspaceId = String(
      (await one(sql`insert into workspaces (name) values (${`cli-${suffix}`}) returning id`)).id,
    );
    await db.execute(
      sql`insert into workspace_members (workspace_id, user_id, role) values (${workspaceId}, ${userId}, 'owner')`,
    );
    projectId = String(
      (
        await one(
          sql`insert into projects (workspace_id, name) values (${workspaceId}, 'CLI project') returning id`,
        )
      ).id,
    );
    const owner = t.createCallerFactory(appRouter)({
      db,
      user: { id: userId, email: "c@example.com", name: "C" },
      cookies: noCookies,
    });
    key = (await owner.apiKeys.create({ projectId, name: "cli" })).key;

    server = Bun.serve({
      port: 0,
      fetch: (req) =>
        fetchRequestHandler({
          endpoint: "/trpc",
          req,
          router: appRouter,
          createContext: async () => ({
            db,
            user: null,
            apiKey: await authenticateApiKey(db, req.headers.get("authorization") ?? ""),
            cookies: noCookies,
          }),
        }),
    });
    dir = mkdtempSync(join(tmpdir(), "hornet-cli-"));
  });

  afterAll(async () => {
    server?.stop(true);
    rmSync(dir, { recursive: true, force: true });
    await db.execute(sql`delete from experiments where project_id = ${projectId}::uuid`);
    await db.execute(sql`delete from workspaces where id = ${workspaceId}::uuid`);
    await db.execute(sql`delete from users where id = ${userId}::uuid`);
  });

  test("goes from an empty project to a running experiment and a re-run", async () => {
    const who = await cli("whoami", "--json");
    expect(who.code).toBe(0);
    expect(who.json().project).toMatchObject({ id: projectId, name: "CLI project" });

    const agent = (await cli("create-agent", "Bot", "--json")).json();
    const v1 = (
      await cli(
        "push-agent",
        "--agent",
        agent.id,
        "--endpoint",
        "https://agents.example.com/v1",
        "--json",
      )
    ).json();
    expect(v1.version).toBe(1);

    const dataset = (await cli("create-dataset", "Tickets", "--json")).json();
    const csv = join(dir, "cases.csv");
    writeFileSync(
      csv,
      'externalId,input,expected\na,"Where is my, order?",tracking\nb,"{""q"":1}",other\n',
    );
    const first = (await cli("push-dataset", csv, "--dataset", dataset.id, "--json")).json();
    expect(first).toMatchObject({ version: 1, cases: 2 });
    const jsonl = join(dir, "more.jsonl");
    writeFileSync(
      jsonl,
      '{"externalId":"b","input":"changed"}\n{"externalId":"c","input":"new"}\n',
    );
    const merged = (await cli("push-dataset", jsonl, "--dataset", dataset.id, "--json")).json();
    expect(merged).toMatchObject({ version: 2, cases: 3 });
    const items = rowsOf(
      await db.execute(
        sql`select external_id, input from dataset_items where dataset_version_id = ${merged.id}::uuid order by position`,
      ),
    );
    expect(items.map((i) => [i.external_id, i.input])).toEqual([
      ["a", "Where is my, order?"],
      ["b", "changed"],
      ["c", "new"],
    ]);

    const evaluator = await cli(
      "create-evaluator",
      "Match",
      "--kind",
      "exact_match",
      "--config",
      '{"trim":true}',
      "--json",
    );
    expect(evaluator.code).toBe(0);

    const run = await cli(
      "run",
      "--dataset-version",
      merged.id,
      "--agent-version",
      v1.id,
      "--name",
      "cli run",
      "--json",
    );
    expect(run.code).toBe(0);
    expect(run.json()).toMatchObject({ name: "cli run", status: "running", total: 3 });

    const v2 = (
      await cli(
        "push-agent",
        "--agent",
        agent.id,
        "--endpoint",
        "https://agents.example.com/v2",
        "--json",
      )
    ).json();
    const rerun = (
      await cli("rerun", run.json().experimentId, "--agent-version", v2.id, "--json")
    ).json();
    expect(rerun.name).toBe("cli run (re-run)");

    const list = await cli("experiments");
    expect(list.code).toBe(0);
    expect(list.stdout).toContain("cli run (re-run)");
    const overview = await cli("overview");
    expect(overview.stdout).toContain("Tickets  v2");
  });

  test("API errors and bad usage exit 2 with a readable message", async () => {
    const missing = await cli("results", crypto.randomUUID());
    expect(missing.code).toBe(2);
    expect(missing.stderr).toContain("NOT_FOUND");
    const usage = await cli("push-agent");
    expect(usage.code).toBe(2);
    expect(usage.stderr).toContain("push-agent needs --agent <id>");
  });
});
