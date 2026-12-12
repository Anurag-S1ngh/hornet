import { TRPCError } from "@trpc/server";
import { and, asc, count, desc, eq, ilike, lt, or, type SQL } from "drizzle-orm";
import {
  agentsTable,
  agentVersionsTable,
  datasetsTable,
  datasetVersionsTable,
  experimentEvaluatorsTable,
  experimentsTable,
  evaluatorsTable,
  evaluatorVersionsTable,
} from "@hornet/db/schema";
import { isUniqueViolation } from "../../lib/db-errors";
import { requireProjectRole } from "../../lib/project-access";
import type { Context } from "../../trpc/context";
import type {
  CreateExperimentInput,
  ExperimentEvaluatorInput,
  SearchExperimentsInput,
  UpdateExperimentInput,
} from "./experiments.schema";

const experimentColumns = {
  id: experimentsTable.id,
  projectId: experimentsTable.projectId,
  name: experimentsTable.name,
  status: experimentsTable.status,
  datasetVersionId: experimentsTable.datasetVersionId,
  agentVersionId: experimentsTable.agentVersionId,
  concurrencyLimit: experimentsTable.concurrencyLimit,
  timeoutMs: experimentsTable.timeoutMs,
  maxRetries: experimentsTable.maxRetries,
  startedAt: experimentsTable.startedAt,
  completedAt: experimentsTable.completedAt,
  createdAt: experimentsTable.createdAt,
  updatedAt: experimentsTable.updatedAt,
};

const evaluatorColumns = {
  id: experimentEvaluatorsTable.id,
  evaluatorVersionId: experimentEvaluatorsTable.evaluatorVersionId,
  position: experimentEvaluatorsTable.position,
  threshold: experimentEvaluatorsTable.threshold,
};

type ExperimentRow = {
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function toDate(value: Date | null) {
  return value ? value.toISOString() : null;
}

function toExperimentOutput<T extends ExperimentRow>(experiment: T) {
  return {
    ...experiment,
    startedAt: toDate(experiment.startedAt),
    completedAt: toDate(experiment.completedAt),
    createdAt: experiment.createdAt.toISOString(),
    updatedAt: experiment.updatedAt.toISOString(),
  };
}

async function datasetVersionProjectId(ctx: Context, datasetVersionId: string) {
  const [row] = await ctx.db
    .select({ projectId: datasetsTable.projectId })
    .from(datasetVersionsTable)
    .innerJoin(datasetsTable, eq(datasetsTable.id, datasetVersionsTable.datasetId))
    .where(eq(datasetVersionsTable.id, datasetVersionId))
    .limit(1);

  if (!row) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Dataset version not found" });
  }

  return row.projectId;
}

async function agentVersionProjectId(ctx: Context, agentVersionId: string) {
  const [row] = await ctx.db
    .select({ projectId: agentsTable.projectId })
    .from(agentVersionsTable)
    .innerJoin(agentsTable, eq(agentsTable.id, agentVersionsTable.agentId))
    .where(eq(agentVersionsTable.id, agentVersionId))
    .limit(1);

  if (!row) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Agent version not found" });
  }

  return row.projectId;
}

async function evaluatorVersionProjectId(ctx: Context, evaluatorVersionId: string) {
  const [row] = await ctx.db
    .select({ projectId: evaluatorsTable.projectId })
    .from(evaluatorVersionsTable)
    .innerJoin(evaluatorsTable, eq(evaluatorsTable.id, evaluatorVersionsTable.evaluatorId))
    .where(eq(evaluatorVersionsTable.id, evaluatorVersionId))
    .limit(1);

  if (!row) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Evaluator version not found" });
  }

  return row.projectId;
}

async function assertSameProject(
  ctx: Context,
  projectId: string,
  datasetVersionId: string,
  agentVersionId: string,
  evaluators: ExperimentEvaluatorInput[],
) {
  const resolved = await Promise.all([
    datasetVersionProjectId(ctx, datasetVersionId),
    agentVersionProjectId(ctx, agentVersionId),
    ...evaluators.map((item) => evaluatorVersionProjectId(ctx, item.evaluatorVersionId)),
  ]);

  if (resolved.some((rowProjectId) => rowProjectId !== projectId)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Dataset, agent, and evaluator versions must belong to the experiment project",
    });
  }
}

function evaluatorValues(experimentId: string, evaluators: ExperimentEvaluatorInput[]) {
  return evaluators.map((item, index) => ({
    experimentId,
    evaluatorVersionId: item.evaluatorVersionId,
    position: item.position ?? index,
    threshold: item.threshold,
  }));
}

async function findExperiment(ctx: Context, experimentId: string) {
  const [experiment] = await ctx.db
    .select(experimentColumns)
    .from(experimentsTable)
    .where(eq(experimentsTable.id, experimentId))
    .limit(1);

  if (!experiment) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Experiment not found" });
  }

  return experiment;
}

async function readEvaluators(ctx: Context, experimentId: string) {
  return ctx.db
    .select({
      ...evaluatorColumns,
      evaluatorName: evaluatorsTable.name,
      evaluatorVersion: evaluatorVersionsTable.version,
      kind: evaluatorVersionsTable.kind,
    })
    .from(experimentEvaluatorsTable)
    .innerJoin(
      evaluatorVersionsTable,
      eq(evaluatorVersionsTable.id, experimentEvaluatorsTable.evaluatorVersionId),
    )
    .innerJoin(evaluatorsTable, eq(evaluatorsTable.id, evaluatorVersionsTable.evaluatorId))
    .where(eq(experimentEvaluatorsTable.experimentId, experimentId))
    .orderBy(asc(experimentEvaluatorsTable.position));
}

function evaluatorConflict() {
  return new TRPCError({
    code: "CONFLICT",
    message: "Evaluators must have unique versions and positions",
  });
}

export async function createExperiment(ctx: Context, userId: string, input: CreateExperimentInput) {
  await requireProjectRole(ctx, userId, input.projectId, ["owner", "admin"]);
  await assertSameProject(
    ctx,
    input.projectId,
    input.datasetVersionId,
    input.agentVersionId,
    input.evaluators,
  );

  try {
    const experiment = await ctx.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(experimentsTable)
        .values({
          projectId: input.projectId,
          name: input.name,
          datasetVersionId: input.datasetVersionId,
          agentVersionId: input.agentVersionId,
          concurrencyLimit: input.concurrencyLimit,
          timeoutMs: input.timeoutMs,
          maxRetries: input.maxRetries,
          createdBy: ctx.apiKey ? null : userId,
        })
        .returning(experimentColumns);

      if (!created) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to create experiment",
        });
      }

      if (input.evaluators.length > 0) {
        await tx
          .insert(experimentEvaluatorsTable)
          .values(evaluatorValues(created.id, input.evaluators));
      }

      return created;
    });

    return toExperimentOutput(experiment);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw evaluatorConflict();
    }

    throw error;
  }
}

export async function listExperiments(ctx: Context, userId: string, projectId: string) {
  await requireProjectRole(ctx, userId, projectId);

  const experiments = await ctx.db
    .select(experimentColumns)
    .from(experimentsTable)
    .where(eq(experimentsTable.projectId, projectId))
    .orderBy(desc(experimentsTable.createdAt));

  return experiments.map(toExperimentOutput);
}

/** Cursor = createdAt and id of the last row, so pages stay stable while new runs are added. */
function encodeCursor(row: { createdAt: Date; id: string }) {
  return Buffer.from(`${row.createdAt.toISOString()}|${row.id}`).toString("base64url");
}

function decodeCursor(cursor: string) {
  const [at, id] = Buffer.from(cursor, "base64url").toString().split("|");
  const createdAt = new Date(at ?? "");
  if (!id || Number.isNaN(createdAt.getTime())) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid cursor" });
  }
  return { createdAt, id };
}

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function searchExperiments(
  ctx: Context,
  userId: string,
  input: SearchExperimentsInput,
) {
  await requireProjectRole(ctx, userId, input.projectId);

  const filters: SQL[] = [eq(experimentsTable.projectId, input.projectId)];
  if (input.query) filters.push(ilike(experimentsTable.name, `%${escapeLike(input.query)}%`));
  if (input.status) filters.push(eq(experimentsTable.status, input.status));

  const page = [...filters];
  if (input.cursor) {
    const { createdAt, id } = decodeCursor(input.cursor);
    page.push(
      or(
        lt(experimentsTable.createdAt, createdAt),
        and(eq(experimentsTable.createdAt, createdAt), lt(experimentsTable.id, id)),
      ) as SQL,
    );
  }

  const [rows, [counted]] = await Promise.all([
    ctx.db
      .select(experimentColumns)
      .from(experimentsTable)
      .where(and(...page))
      .orderBy(desc(experimentsTable.createdAt), desc(experimentsTable.id))
      .limit(input.limit + 1),
    ctx.db
      .select({ total: count() })
      .from(experimentsTable)
      .where(and(...filters)),
  ]);

  const items = rows.slice(0, input.limit);
  const last = items.at(-1);
  return {
    items: items.map(toExperimentOutput),
    nextCursor: rows.length > input.limit && last ? encodeCursor(last) : null,
    total: counted?.total ?? 0,
  };
}

export async function getExperiment(ctx: Context, userId: string, experimentId: string) {
  const experiment = await findExperiment(ctx, experimentId);
  await requireProjectRole(ctx, userId, experiment.projectId);

  const evaluators = await readEvaluators(ctx, experimentId);

  const [versions] = await ctx.db
    .select({
      agentVersion: agentVersionsTable.version,
      agentName: agentsTable.name,
      datasetVersion: datasetVersionsTable.version,
    })
    .from(experimentsTable)
    .innerJoin(agentVersionsTable, eq(agentVersionsTable.id, experimentsTable.agentVersionId))
    .innerJoin(agentsTable, eq(agentsTable.id, agentVersionsTable.agentId))
    .innerJoin(datasetVersionsTable, eq(datasetVersionsTable.id, experimentsTable.datasetVersionId))
    .where(eq(experimentsTable.id, experimentId))
    .limit(1);

  return {
    ...toExperimentOutput(experiment),
    evaluators,
    agentVersion: versions
      ? {
          id: experiment.agentVersionId,
          version: versions.agentVersion,
          agentName: versions.agentName,
        }
      : null,
    datasetVersion: versions
      ? { id: experiment.datasetVersionId, version: versions.datasetVersion }
      : null,
  };
}

const DRAFT_ONLY_MESSAGE =
  "Run settings and evaluators can only be changed while the experiment is a draft";

export async function updateExperiment(ctx: Context, userId: string, input: UpdateExperimentInput) {
  const experiment = await findExperiment(ctx, input.id);
  await requireProjectRole(ctx, userId, experiment.projectId, ["owner", "admin"]);

  // Renaming is always allowed. Anything that changes how tasks run or are scored is frozen once
  // the experiment starts, so finished runs stay reproducible.
  const changesRunConfig =
    input.concurrencyLimit !== undefined ||
    input.timeoutMs !== undefined ||
    input.maxRetries !== undefined ||
    input.evaluators !== undefined;

  if (changesRunConfig && experiment.status !== "draft") {
    throw new TRPCError({ code: "CONFLICT", message: DRAFT_ONLY_MESSAGE });
  }

  const target: SQL = changesRunConfig
    ? (and(eq(experimentsTable.id, input.id), eq(experimentsTable.status, "draft")) as SQL)
    : eq(experimentsTable.id, input.id);

  const values: {
    name?: string;
    concurrencyLimit?: number;
    timeoutMs?: number;
    maxRetries?: number;
  } = {};
  if (input.name !== undefined) {
    values.name = input.name;
  }
  if (input.concurrencyLimit !== undefined) {
    values.concurrencyLimit = input.concurrencyLimit;
  }
  if (input.timeoutMs !== undefined) {
    values.timeoutMs = input.timeoutMs;
  }
  if (input.maxRetries !== undefined) {
    values.maxRetries = input.maxRetries;
  }

  try {
    const updated = await ctx.db.transaction(async (tx) => {
      const [row] = Object.keys(values).length
        ? await tx.update(experimentsTable).set(values).where(target).returning(experimentColumns)
        : await tx
            .select(experimentColumns)
            .from(experimentsTable)
            .where(target)
            .for("update")
            .limit(1);

      if (!row) {
        // the row existed a moment ago, so it was started (or deleted) concurrently
        throw changesRunConfig
          ? new TRPCError({ code: "CONFLICT", message: DRAFT_ONLY_MESSAGE })
          : new TRPCError({ code: "NOT_FOUND", message: "Experiment not found" });
      }

      if (input.evaluators !== undefined) {
        if (input.evaluators.length > 0) {
          await assertSameProject(
            ctx,
            row.projectId,
            row.datasetVersionId,
            row.agentVersionId,
            input.evaluators,
          );
        }

        await tx
          .delete(experimentEvaluatorsTable)
          .where(eq(experimentEvaluatorsTable.experimentId, input.id));

        if (input.evaluators.length > 0) {
          await tx
            .insert(experimentEvaluatorsTable)
            .values(evaluatorValues(input.id, input.evaluators));
        }
      }

      return row;
    });

    return toExperimentOutput(updated);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw evaluatorConflict();
    }

    throw error;
  }
}

export async function deleteExperiment(ctx: Context, userId: string, experimentId: string) {
  const experiment = await findExperiment(ctx, experimentId);
  await requireProjectRole(ctx, userId, experiment.projectId, ["owner", "admin"]);

  await ctx.db.delete(experimentsTable).where(eq(experimentsTable.id, experimentId));

  return { success: true as const };
}
