import { TRPCError } from "@trpc/server";
import { asc, desc, eq, max } from "drizzle-orm";
import { evaluatorsTable, evaluatorVersionsTable } from "@hornet/db/schema";
import { isForeignKeyViolation, isUniqueViolation } from "../../lib/db-errors";
import { requireProjectRole } from "../../lib/project-access";
import {
  assertSafeEvaluatorConfig,
  requireActiveKind,
  validateEvaluatorConfig,
} from "../scoring/kinds.service";
import { evaluateWith } from "../scoring/registry";
import type { WorkspaceRole } from "../../lib/workspace-access";
import type { Context } from "../../trpc/context";
import type {
  CreateEvaluatorInput,
  CreateEvaluatorVersionInput,
  UpdateEvaluatorInput,
  TryEvaluatorVersionInput,
} from "./evaluators.schema";

const evaluatorColumns = {
  id: evaluatorsTable.id,
  projectId: evaluatorsTable.projectId,
  name: evaluatorsTable.name,
  createdAt: evaluatorsTable.createdAt,
};

const versionColumns = {
  id: evaluatorVersionsTable.id,
  evaluatorId: evaluatorVersionsTable.evaluatorId,
  version: evaluatorVersionsTable.version,
  kind: evaluatorVersionsTable.kind,
  config: evaluatorVersionsTable.config,
  createdAt: evaluatorVersionsTable.createdAt,
};

function toEvaluatorOutput<T extends { createdAt: Date }>(evaluator: T) {
  return { ...evaluator, createdAt: evaluator.createdAt.toISOString() };
}

function toVersionOutput(version: {
  id: string;
  evaluatorId: string;
  version: number;
  kind: string;
  config: unknown;
  createdAt: Date;
}) {
  return {
    ...version,
    config: version.config as Record<string, unknown>,
    createdAt: version.createdAt.toISOString(),
  };
}

async function findEvaluator(ctx: Context, evaluatorId: string) {
  const [evaluator] = await ctx.db
    .select(evaluatorColumns)
    .from(evaluatorsTable)
    .where(eq(evaluatorsTable.id, evaluatorId))
    .limit(1);

  if (!evaluator) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Evaluator not found" });
  }

  return evaluator;
}

async function requireEvaluatorRole(
  ctx: Context,
  userId: string,
  evaluatorId: string,
  roles?: WorkspaceRole[],
) {
  const evaluator = await findEvaluator(ctx, evaluatorId);
  await requireProjectRole(ctx, userId, evaluator.projectId, roles);

  return evaluator;
}

export async function createEvaluator(ctx: Context, userId: string, input: CreateEvaluatorInput) {
  await requireProjectRole(ctx, userId, input.projectId, ["owner", "admin"]);

  try {
    const [evaluator] = await ctx.db
      .insert(evaluatorsTable)
      .values({
        projectId: input.projectId,
        name: input.name,
      })
      .returning(evaluatorColumns);

    if (!evaluator) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Failed to create evaluator",
      });
    }

    return toEvaluatorOutput(evaluator);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "An evaluator with this name already exists in the project",
      });
    }

    throw error;
  }
}

export async function listEvaluators(ctx: Context, userId: string, projectId: string) {
  await requireProjectRole(ctx, userId, projectId);

  const evaluators = await ctx.db
    .select(evaluatorColumns)
    .from(evaluatorsTable)
    .where(eq(evaluatorsTable.projectId, projectId))
    .orderBy(desc(evaluatorsTable.createdAt));

  return evaluators.map(toEvaluatorOutput);
}

export async function getEvaluator(ctx: Context, userId: string, evaluatorId: string) {
  const evaluator = await requireEvaluatorRole(ctx, userId, evaluatorId);

  return toEvaluatorOutput(evaluator);
}

export async function updateEvaluator(ctx: Context, userId: string, input: UpdateEvaluatorInput) {
  const evaluator = await requireEvaluatorRole(ctx, userId, input.id, ["owner", "admin"]);

  if (input.name === undefined) {
    return toEvaluatorOutput(evaluator);
  }

  try {
    const [updated] = await ctx.db
      .update(evaluatorsTable)
      .set({ name: input.name })
      .where(eq(evaluatorsTable.id, input.id))
      .returning(evaluatorColumns);

    if (!updated) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Evaluator not found" });
    }

    return toEvaluatorOutput(updated);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "An evaluator with this name already exists in the project",
      });
    }

    throw error;
  }
}

export async function deleteEvaluator(ctx: Context, userId: string, evaluatorId: string) {
  await requireEvaluatorRole(ctx, userId, evaluatorId, ["owner", "admin"]);

  try {
    await ctx.db.delete(evaluatorsTable).where(eq(evaluatorsTable.id, evaluatorId));
    return { success: true as const };
  } catch (error) {
    if (isForeignKeyViolation(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "This evaluator is referenced by an experiment and can’t be deleted",
      });
    }
    throw error;
  }
}

export async function createEvaluatorVersion(
  ctx: Context,
  userId: string,
  input: CreateEvaluatorVersionInput,
) {
  await requireEvaluatorRole(ctx, userId, input.evaluatorId, ["owner", "admin"]);

  const kind = await requireActiveKind(ctx, input.kind);
  validateEvaluatorConfig(kind.configSchema, input.config);
  assertSafeEvaluatorConfig(input.kind, input.config);

  try {
    const version = await ctx.db.transaction(async (tx) => {
      const [current] = await tx
        .select({ latest: max(evaluatorVersionsTable.version) })
        .from(evaluatorVersionsTable)
        .where(eq(evaluatorVersionsTable.evaluatorId, input.evaluatorId));

      const nextVersion = Number(current?.latest ?? 0) + 1;

      const [created] = await tx
        .insert(evaluatorVersionsTable)
        .values({
          evaluatorId: input.evaluatorId,
          version: nextVersion,
          kind: input.kind,
          config: input.config,
        })
        .returning(versionColumns);

      if (!created) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to create evaluator version",
        });
      }

      return created;
    });

    return toVersionOutput(version);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "Evaluator version was created concurrently, retry",
      });
    }

    throw error;
  }
}

export async function listEvaluatorVersions(ctx: Context, userId: string, evaluatorId: string) {
  await requireEvaluatorRole(ctx, userId, evaluatorId);

  const versions = await ctx.db
    .select(versionColumns)
    .from(evaluatorVersionsTable)
    .where(eq(evaluatorVersionsTable.evaluatorId, evaluatorId))
    .orderBy(desc(evaluatorVersionsTable.version));

  return versions.map(toVersionOutput);
}

export async function listProjectEvaluatorVersions(
  ctx: Context,
  userId: string,
  projectId: string,
) {
  await requireProjectRole(ctx, userId, projectId);

  const rows = await ctx.db
    .select({
      id: evaluatorVersionsTable.id,
      evaluatorId: evaluatorVersionsTable.evaluatorId,
      evaluatorName: evaluatorsTable.name,
      version: evaluatorVersionsTable.version,
      kind: evaluatorVersionsTable.kind,
      config: evaluatorVersionsTable.config,
      createdAt: evaluatorVersionsTable.createdAt,
    })
    .from(evaluatorVersionsTable)
    .innerJoin(evaluatorsTable, eq(evaluatorsTable.id, evaluatorVersionsTable.evaluatorId))
    .where(eq(evaluatorsTable.projectId, projectId))
    .orderBy(asc(evaluatorsTable.name), desc(evaluatorVersionsTable.version));

  return rows.map((row) => ({
    ...row,
    config: row.config as Record<string, unknown>,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function tryEvaluatorVersion(
  ctx: Context,
  userId: string,
  input: TryEvaluatorVersionInput,
) {
  // owners and admins only: like saving a version, this can make outbound requests
  await requireEvaluatorRole(ctx, userId, input.evaluatorId, ["owner", "admin"]);
  const kind = await requireActiveKind(ctx, input.kind);
  validateEvaluatorConfig(kind.configSchema, input.config);
  assertSafeEvaluatorConfig(input.kind, input.config);

  const started = performance.now();
  const result = await evaluateWith(input.kind, {
    taskId: `try-${crypto.randomUUID()}`,
    evaluatorVersionId: "00000000-0000-0000-0000-000000000000",
    input: input.sample.input ?? null,
    expected: input.sample.expected ?? null,
    output: input.sample.output ?? null,
    metadata: {},
    config: input.config,
    signal: AbortSignal.timeout(30_000),
    fetch,
  });
  return {
    status: result.status,
    score: result.status === "succeeded" ? result.score : null,
    reason: result.reason,
    latencyMs: Math.round(performance.now() - started),
  };
}
