import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import { authenticateApiKey } from "../../lib/authenticate";
import type { Context } from "../../trpc/context";
import { t } from "../../trpc/init";
import { appRouter } from "../../trpc/routers";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);
const createCaller = t.createCallerFactory(appRouter);

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

const noCookies = { get: () => undefined, set: () => {}, clear: () => {} };

describe.skipIf(!DATABASE_URL)("project API keys", () => {
  let db: Database;
  let userId: string;
  let workspaceId: string;
  const project = { id: "", agentId: "", datasetVersionId: "", agentVersionId: "" };
  const otherProject = { id: "", experimentId: "" };
  let key: string;
  let keyId: string;

  const one = async (query: ReturnType<typeof sql>) => rowsOf(await db.execute(query))[0] ?? {};

  /** what the server builds for `Authorization: <header>` */
  async function keyCaller(header = `Bearer ${key}`) {
    const apiKey = await authenticateApiKey(db, header);
    const ctx: Context = { db, user: null, apiKey, cookies: noCookies };
    return createCaller(ctx);
  }

  async function seedProject(name: string) {
    const p = await one(sql`
      insert into projects (workspace_id, name) values (${workspaceId}, ${name}) returning id
    `);
    const dataset = await one(sql`
      insert into datasets (project_id, name) values (${p.id}, ${name}) returning id
    `);
    const dv = await one(sql`
      insert into dataset_versions (dataset_id, version, content_hash)
      values (${dataset.id}, 1, 'h') returning id
    `);
    const agent = await one(sql`
      insert into agents (project_id, name) values (${p.id}, ${name}) returning id
    `);
    const av = await one(sql`
      insert into agent_versions (agent_id, version, config)
      values (${agent.id}, 1, '{}'::jsonb) returning id
    `);
    return {
      id: String(p.id),
      agentId: String(agent.id),
      datasetVersionId: String(dv.id),
      agentVersionId: String(av.id),
    };
  }

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
    userId = String(
      (
        await one(sql`
          insert into users (email, name, password_hash)
          values (${"key-" + suffix + "@example.com"}, 'Key Owner', 'hash') returning id
        `)
      ).id,
    );
    workspaceId = String(
      (await one(sql`insert into workspaces (name) values (${"key-" + suffix}) returning id`)).id,
    );
    await db.execute(sql`
      insert into workspace_members (workspace_id, user_id, role) values (${workspaceId}, ${userId}, 'owner')
    `);

    Object.assign(project, await seedProject("keyed"));
    const other = await seedProject("other");
    otherProject.id = other.id;
    otherProject.experimentId = String(
      (
        await one(sql`
          insert into experiments (project_id, name, dataset_version_id, agent_version_id)
          values (${other.id}, 'secret', ${other.datasetVersionId}, ${other.agentVersionId}) returning id
        `)
      ).id,
    );

    // a signed-in owner mints the key through the real API
    const owner = createCaller({
      db,
      user: { id: userId, email: "key@example.com", name: "Key Owner" },
      cookies: noCookies,
    });
    const created = await owner.apiKeys.create({ projectId: project.id, name: "CI" });
    key = created.key;
    keyId = created.id;
  });

  afterAll(async () => {
    await db.execute(
      sql`delete from experiments where project_id in (${project.id}, ${otherProject.id})`,
    );
    await db.execute(sql`delete from workspaces where id = ${workspaceId}`);
    await db.execute(sql`delete from users where id = ${userId}`);
  });

  test("a key runs the CI workflow in its own project", async () => {
    const api = await keyCaller();

    const version = await api.agents.createVersion({
      agentId: project.agentId,
      config: { endpoint: "https://agents.example.com/v2" },
    });
    expect(version.version).toBe(2);

    const experiment = await api.experiments.create({
      projectId: project.id,
      name: "ci run",
      datasetVersionId: project.datasetVersionId,
      agentVersionId: version.id,
    });
    await api.experiments.start({ id: experiment.id });
    const progress = await api.experiments.progress({ id: experiment.id });
    expect(progress.status).toBe("running");

    const listed = await api.experiments.list({ projectId: project.id });
    expect(listed.map((e) => e.id)).toContain(experiment.id);

    // no user created it
    const row = await one(sql`select created_by from experiments where id = ${experiment.id}`);
    expect(row.created_by).toBeNull();
  });

  test("a key can tell which project it belongs to", async () => {
    const api = await keyCaller();
    expect(await api.apiKeys.whoami()).toMatchObject({
      keyId,
      keyName: "CI",
      project: { id: project.id, name: "keyed" },
    });
  });

  test("a key sets a project up from scratch: agent, dataset, evaluator", async () => {
    const api = await keyCaller();

    const agent = await api.agents.create({ projectId: project.id, name: "Built by CI" });
    const agentVersion = await api.agents.createVersion({
      agentId: agent.id,
      config: { endpoint: "https://agents.example.com/new" },
    });
    const dataset = await api.datasets.create({ projectId: project.id, name: "From CI" });
    const datasetVersion = await api.datasets.createVersion({
      datasetId: dataset.id,
      items: [{ externalId: "c1", input: "hi", expected: "hello" }],
    });
    const kinds = await api.evaluatorKinds.list();
    expect(kinds.map((k) => k.id)).toContain("exact_match");
    const evaluator = await api.evaluators.create({ projectId: project.id, name: "Match" });
    const evaluatorVersion = await api.evaluators.createVersion({
      evaluatorId: evaluator.id,
      kind: "exact_match",
      config: {},
    });
    const tried = await api.evaluators.tryVersion({
      evaluatorId: evaluator.id,
      kind: "exact_match",
      config: {},
      sample: { input: "hi", expected: "hello", output: "hello" },
    });
    expect(tried).toMatchObject({ status: "succeeded", score: 1 });

    const experiment = await api.experiments.create({
      projectId: project.id,
      name: "scratch run",
      datasetVersionId: datasetVersion.id,
      agentVersionId: agentVersion.id,
      evaluators: [{ evaluatorVersionId: evaluatorVersion.id, threshold: 1 }],
    });
    expect(experiment.status).toBe("draft");

    // still no deleting
    await expect(api.evaluators.delete({ id: evaluator.id })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  test("a key can't create things in another project", async () => {
    const api = await keyCaller();
    await expect(
      api.agents.create({ projectId: otherProject.id, name: "sneaky" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      api.datasets.create({ projectId: otherProject.id, name: "sneaky" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  test("read-only keys can read but not change anything", async () => {
    const owner = createCaller({
      db,
      user: { id: userId, email: "key@example.com", name: "Key Owner" },
      cookies: noCookies,
    });
    const readKey = await owner.apiKeys.create({
      projectId: project.id,
      name: "Dashboards",
      access: "read",
    });
    const api = await keyCaller(`Bearer ${readKey.key}`);

    expect((await api.apiKeys.whoami()).access).toBe("read");
    expect(Array.isArray(await api.experiments.list({ projectId: project.id }))).toBe(true);
    await expect(
      api.agents.createVersion({
        agentId: project.agentId,
        config: { endpoint: "https://x.example/v9" },
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", message: "This API key is read-only" });
    await expect(api.agents.create({ projectId: project.id, name: "nope" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  test("expired keys stop working; keys record when they were last used", async () => {
    const owner = createCaller({
      db,
      user: { id: userId, email: "key@example.com", name: "Key Owner" },
      cookies: noCookies,
    });
    const shortLived = await owner.apiKeys.create({
      projectId: project.id,
      name: "Temp",
      expiresInDays: 7,
    });
    expect(Date.parse(shortLived.expiresAt!) - Date.now()).toBeGreaterThan(6.9 * 24 * 3600 * 1000);
    expect(shortLived.lastUsedAt).toBeNull();

    // first use stamps last_used_at; a second use within a minute doesn't write again
    const t0 = new Date("2026-12-13T10:00:00Z");
    expect(await authenticateApiKey(db, `Bearer ${shortLived.key}`, t0)).toMatchObject({
      access: "write",
    });
    await authenticateApiKey(db, `Bearer ${shortLived.key}`, new Date(t0.getTime() + 30_000));
    let listed = (await owner.apiKeys.list({ projectId: project.id })).find(
      (k) => k.id === shortLived.id,
    );
    expect(listed?.lastUsedAt).toBe(t0.toISOString());
    await authenticateApiKey(db, `Bearer ${shortLived.key}`, new Date(t0.getTime() + 61_000));
    listed = (await owner.apiKeys.list({ projectId: project.id })).find(
      (k) => k.id === shortLived.id,
    );
    expect(listed?.lastUsedAt).toBe(new Date(t0.getTime() + 61_000).toISOString());

    await db.execute(
      sql`update api_keys set expires_at = now() - interval '1 second' where id = ${shortLived.id}`,
    );
    expect(await authenticateApiKey(db, `Bearer ${shortLived.key}`)).toBeNull();
    const api = await keyCaller(`Bearer ${shortLived.key}`);
    await expect(api.experiments.list({ projectId: project.id })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  test("a key cannot see or touch another project", async () => {
    const api = await keyCaller();

    await expect(api.experiments.list({ projectId: otherProject.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(api.experiments.get({ id: otherProject.experimentId })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(api.experiments.start({ id: otherProject.experimentId })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  test("a key cannot use user-only procedures", async () => {
    const api = await keyCaller();

    await expect(api.workspaces.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(api.members.list({ workspaceId })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(
      api.apiKeys.create({ projectId: project.id, name: "escalate" }),
    ).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(api.agents.delete({ id: project.agentId })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(api.projects.get({ id: project.id })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  test("malformed headers and unknown keys are unauthenticated", async () => {
    expect(await authenticateApiKey(db, `Basic ${key}`)).toBeNull();
    expect(await authenticateApiKey(db, `Bearer hrnt_${"x".repeat(43)}`)).toBeNull();
    expect(await authenticateApiKey(db, "Bearer")).toBeNull();

    const api = await keyCaller("Bearer not-a-key");
    await expect(api.experiments.list({ projectId: project.id })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  test("rejects bad inputs with a clear error instead of a 500", async () => {
    const api = await keyCaller();
    await expect(
      api.agents.createVersion({ agentId: project.agentId, config: { headers: {} } as never }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      api.agents.createVersion({
        agentId: project.agentId,
        config: { endpoint: "ftp://x.example" },
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    const dataset = await one(
      sql`select dataset_id from dataset_versions where id = ${project.datasetVersionId}`,
    );
    await expect(
      api.datasets.createVersion({
        datasetId: String(dataset.dataset_id),
        items: [{ externalId: "no-input" } as never],
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  test("comparing against another project's experiment looks the same as a missing one", async () => {
    const api = await keyCaller();
    const own = await api.experiments.create({
      projectId: project.id,
      name: "own",
      datasetVersionId: project.datasetVersionId,
      agentVersionId: project.agentVersionId,
    });
    const missing = "00000000-0000-4000-8000-000000000000";
    const results = await Promise.allSettled([
      api.experiments.compare({
        baselineExperimentId: own.id,
        candidateExperimentIds: [otherProject.experimentId],
      }),
      api.experiments.compare({ baselineExperimentId: own.id, candidateExperimentIds: [missing] }),
    ]);
    const reasons = results.map((r) =>
      r.status === "rejected" ? (r.reason as { code: string; message: string }) : null,
    );
    expect(reasons[0]).toMatchObject({ code: "NOT_FOUND" });
    expect(reasons[0]?.message).toBe(reasons[1]?.message);
  });

  test("a revoked key stops working immediately", async () => {
    const owner = createCaller({
      db,
      user: { id: userId, email: "key@example.com", name: "Key Owner" },
      cookies: noCookies,
    });
    await owner.apiKeys.revoke({ id: keyId });

    expect(await authenticateApiKey(db, `Bearer ${key}`)).toBeNull();
  });
});
