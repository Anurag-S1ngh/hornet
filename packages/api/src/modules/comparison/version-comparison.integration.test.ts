import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@hornet/db";

import type { Context } from "../../trpc/context";
import { compareAgentVersions, listAgentVersionRuns } from "./version-comparison.service";

const DATABASE_URL = process.env.DATABASE_URL;
const suffix = Math.random().toString(36).slice(2, 8);

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

describe.skipIf(!DATABASE_URL)("agent version comparison", () => {
  let db: Database;
  let ctx: Context;
  let agentId: string;
  let version1Id: string;
  let version2Id: string;
  let version3Id: string;
  let newerV1Experiment: string;

  beforeAll(async () => {
    db = createDb({ DATABASE_URL: DATABASE_URL ?? "" });
    const one = async (query: ReturnType<typeof sql>) => {
      const [row] = rowsOf(await db.execute(query));
      return row ?? {};
    };

    const user = await one(sql`
      insert into users (email, name, password_hash)
      values (${"ver-" + suffix + "@example.com"}, 'Ver', 'hash') returning id
    `);
    const workspace = await one(
      sql`insert into workspaces (name) values (${"ver-" + suffix}) returning id`,
    );
    await db.execute(sql`
      insert into workspace_members (workspace_id, user_id, role)
      values (${workspace.id}, ${user.id}, 'owner')
    `);
    const project = await one(sql`
      insert into projects (workspace_id, name) values (${workspace.id}, ${"ver-" + suffix}) returning id
    `);
    const dataset = await one(sql`
      insert into datasets (project_id, name) values (${project.id}, ${"ver-" + suffix}) returning id
    `);
    const datasetVersion = await one(sql`
      insert into dataset_versions (dataset_id, version, content_hash)
      values (${dataset.id}, 1, 'h') returning id
    `);
    const agent = await one(sql`
      insert into agents (project_id, name) values (${project.id}, ${"ver-" + suffix}) returning id
    `);
    agentId = String(agent.id);

    const v1 = await one(sql`
      insert into agent_versions (agent_id, version, config) values (${agent.id}, 1, '{}'::jsonb) returning id
    `);
    const v2 = await one(sql`
      insert into agent_versions (agent_id, version, config) values (${agent.id}, 2, '{}'::jsonb) returning id
    `);
    const v3 = await one(sql`
      insert into agent_versions (agent_id, version, config) values (${agent.id}, 3, '{}'::jsonb) returning id
    `);
    await db.execute(sql`
      insert into agent_versions (agent_id, version, config) values (${agent.id}, 4, '{}'::jsonb)
    `);
    version1Id = String(v1.id);
    version2Id = String(v2.id);
    version3Id = String(v3.id);

    const makeExperiment = async (versionId: unknown, name: string, minutesAgo: number) =>
      String(
        (
          await one(sql`
            insert into experiments
              (project_id, name, status, dataset_version_id, agent_version_id, completed_at)
            values (${project.id}, ${name}, 'completed', ${datasetVersion.id}, ${versionId},
                    now() - (${minutesAgo} * interval '1 minute'))
            returning id
          `)
        ).id,
      );

    await makeExperiment(v1.id, "v1-old", 10);
    newerV1Experiment = await makeExperiment(v1.id, "v1-new", 5);
    await makeExperiment(v2.id, "v2", 4);
    await makeExperiment(v3.id, "v3", 3);

    ctx = {
      db,
      user: { id: String(user.id), email: "ver@example.com", name: "Ver" },
      cookies: { get: () => undefined, set: () => {}, clear: () => {} },
    };
  });

  afterAll(async () => {
    await db.execute(sql`
      delete from experiments where project_id in (
        select id from projects where workspace_id in (
          select id from workspaces where name = ${"ver-" + suffix}
        )
      )
    `);
    await db.execute(sql`delete from workspaces where name = ${"ver-" + suffix}`);
  });

  test("lists versions newest first with their latest completed experiment", async () => {
    const runs = await listAgentVersionRuns(ctx, ctx.user!.id, agentId);

    expect(runs.map((run) => run.agentVersion.version)).toEqual([4, 3, 2, 1]);
    expect(runs[0]?.latestExperiment).toBeNull();
    expect(runs[1]?.latestExperiment?.name).toBe("v3");
    expect(runs[2]?.latestExperiment?.name).toBe("v2");
    expect(runs[3]?.latestExperiment?.id).toBe(newerV1Experiment);
  });

  test("defaults to previous version as baseline", async () => {
    const result = await compareAgentVersions(ctx, ctx.user!.id, {
      agentId,
      minScoreDelta: 0.05,
      minSampleSize: 1,
      cursor: 0,
      limit: 50,
    });

    expect(result.selection.mode).toBe("previous_version");
    expect(result.selection.baselineAgentVersionId).toBe(version2Id);
    expect(result.baseline.name).toBe("v2");
    expect(result.candidates[0]?.experiment.name).toBe("v3");
    expect(result.selection.resolved.map((entry) => entry.version)).toEqual([2, 3]);
  });

  test("honors an explicit baseline and candidate versions", async () => {
    const result = await compareAgentVersions(ctx, ctx.user!.id, {
      agentId,
      baselineVersionId: version1Id,
      candidateVersionIds: [version3Id],
      minScoreDelta: 0.05,
      minSampleSize: 1,
      cursor: 0,
      limit: 50,
    });

    expect(result.selection.mode).toBe("explicit");
    expect(result.selection.baselineAgentVersionId).toBe(version1Id);
    expect(result.baseline.name).toBe("v1-new");
    expect(result.candidates[0]?.experiment.name).toBe("v3");
  });
});
