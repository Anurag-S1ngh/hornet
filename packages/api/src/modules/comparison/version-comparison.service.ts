import { TRPCError } from "@trpc/server";
import { eq, sql } from "drizzle-orm";
import { agentsTable } from "@hornet/db/schema";
import type { Database } from "@hornet/db";
import { requireProjectRole } from "../../lib/project-access";
import type { Context } from "../../trpc/context";
import type { CompareVersionsInput } from "./version-comparison.schema";
import { compareExperiments } from "./comparison.service";

type RunRow = {
  agent_version_id: string;
  version: number;
  created_at: string | Date;
  experiment_id: string | null;
  name: string | null;
  status: string | null;
  completed_at: string | Date | null;
  dataset_version_id: string | null;
};

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

async function requireAgent(ctx: Context, userId: string, agentId: string) {
  const [agent] = await ctx.db
    .select({ id: agentsTable.id, name: agentsTable.name, projectId: agentsTable.projectId })
    .from(agentsTable)
    .where(eq(agentsTable.id, agentId))
    .limit(1);

  if (!agent) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Agent not found" });
  }

  await requireProjectRole(ctx, userId, agent.projectId);
  return agent;
}

async function loadRuns(db: Database, agentId: string) {
  return rowsOf(
    await db.execute(sql`
    select av.id as agent_version_id, av.version, av.created_at,
           e.id as experiment_id, e.name, e.status, e.completed_at,
           e.dataset_version_id
    from agent_versions av
    left join lateral (
      select id, name, status, completed_at, dataset_version_id, updated_at
      from experiments
      where agent_version_id = av.id
        and status in ('completed', 'failed', 'cancelled')
      order by coalesce(completed_at, updated_at) desc, created_at desc
      limit 1
    ) e on true
    where av.agent_id = ${agentId}::uuid
    order by av.version desc
  `),
  ) as unknown as RunRow[];
}

function toRun(row: RunRow) {
  return {
    agentVersion: {
      id: String(row.agent_version_id),
      version: Number(row.version),
      createdAt: new Date(row.created_at).toISOString(),
    },
    latestExperiment: row.experiment_id
      ? {
          id: String(row.experiment_id),
          name: String(row.name),
          status: row.status as "completed" | "failed" | "cancelled",
          completedAt: row.completed_at ? new Date(row.completed_at).toISOString() : null,
          datasetVersionId: String(row.dataset_version_id),
        }
      : null,
  };
}

export async function listAgentVersionRuns(ctx: Context, userId: string, agentId: string) {
  await requireAgent(ctx, userId, agentId);
  const runs = await loadRuns(ctx.db, agentId);
  return runs.map(toRun);
}

export async function compareAgentVersions(
  ctx: Context,
  userId: string,
  input: CompareVersionsInput,
) {
  await requireAgent(ctx, userId, input.agentId);
  const runs = await loadRuns(ctx.db, input.agentId);
  const withRuns = runs.filter((run) => run.experiment_id !== null);

  if (withRuns.length < 2) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "At least two agent versions with completed experiments are required",
    });
  }

  const findVersion = (versionId: string) => runs.find((run) => run.agent_version_id === versionId);

  let baseline: RunRow;
  let mode: "explicit" | "previous_version";

  if (input.baselineVersionId) {
    const found = findVersion(input.baselineVersionId);
    if (!found || !found.experiment_id) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Baseline version has no completed experiment",
      });
    }
    baseline = found;
    mode = "explicit";
  } else {
    baseline = withRuns[1] as RunRow;
    mode = "previous_version";
  }

  let candidates: RunRow[];

  if (input.candidateVersionIds && input.candidateVersionIds.length > 0) {
    candidates = input.candidateVersionIds.map((versionId) => {
      const found = findVersion(versionId);
      if (!found || !found.experiment_id) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "A candidate version has no completed experiment",
        });
      }
      return found;
    });
  } else {
    const newer = withRuns.filter((run) => Number(run.version) > Number(baseline.version));
    candidates =
      newer.length > 0
        ? newer
        : withRuns.filter((run) => run.agent_version_id !== baseline.agent_version_id);
  }

  candidates = [...new Map(candidates.map((run) => [run.agent_version_id, run])).values()]
    .filter((run) => run.agent_version_id !== baseline.agent_version_id)
    .slice(0, 5);

  if (candidates.length === 0) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "At least one candidate version is required",
    });
  }

  const comparison = await compareExperiments(ctx, userId, {
    baselineExperimentId: String(baseline.experiment_id),
    candidateExperimentIds: candidates.map((run) => String(run.experiment_id)),
    minScoreDelta: input.minScoreDelta,
    minSampleSize: input.minSampleSize,
    cursor: input.cursor,
    limit: input.limit,
  });

  const warnings: string[] = [];
  if (candidates.some((run) => Number(run.version) < Number(baseline.version))) {
    warnings.push("baseline_newer_than_candidate");
  }

  return {
    ...comparison,
    selection: {
      mode,
      baselineAgentVersionId: String(baseline.agent_version_id),
      resolved: [
        {
          agentVersionId: String(baseline.agent_version_id),
          version: Number(baseline.version),
          experimentId: String(baseline.experiment_id),
          isBaseline: true,
        },
        ...candidates.map((run) => ({
          agentVersionId: String(run.agent_version_id),
          version: Number(run.version),
          experimentId: String(run.experiment_id),
          isBaseline: false,
        })),
      ],
      warnings,
    },
  };
}
