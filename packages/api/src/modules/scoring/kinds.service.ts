import Ajv from "ajv";
import { TRPCError } from "@trpc/server";
import { EVAL_SECRET_PREFIX, isAllowedAuthEnv } from "./evaluators/custom-http";
import { asc, eq } from "drizzle-orm";
import { evaluatorKindsTable } from "@hornet/db/schema";
import type { Context } from "../../trpc/context";

export async function listEvaluatorKinds(ctx: Context) {
  const rows = await ctx.db
    .select({
      id: evaluatorKindsTable.id,
      label: evaluatorKindsTable.label,
      configSchema: evaluatorKindsTable.configSchema,
      isActive: evaluatorKindsTable.isActive,
    })
    .from(evaluatorKindsTable)
    .orderBy(asc(evaluatorKindsTable.label));

  return rows.map((row) => ({
    ...row,
    configSchema: row.configSchema as Record<string, unknown>,
  }));
}

export async function requireActiveKind(ctx: Context, kind: string) {
  const [row] = await ctx.db
    .select()
    .from(evaluatorKindsTable)
    .where(eq(evaluatorKindsTable.id, kind))
    .limit(1);

  if (!row || !row.isActive) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Unknown or inactive evaluator kind: ${kind}`,
    });
  }

  return row;
}

export function validateEvaluatorConfig(schema: unknown, config: unknown) {
  const ajv = new Ajv({ strict: false, allErrors: false });
  let validate;

  try {
    validate = ajv.compile(schema as object);
  } catch (error) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: `Evaluator kind has an invalid config schema: ${
        error instanceof Error ? error.message : "unknown error"
      }`,
    });
  }

  if (!validate(config)) {
    const first = validate.errors?.[0];
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Invalid evaluator config: ${first?.instancePath || "config"} ${
        first?.message ?? "does not match the schema"
      }`,
    });
  }
}

/** Checks that JSON Schema can't express, applied whenever an evaluator version is saved. */
export function assertSafeEvaluatorConfig(kind: string, config: Record<string, unknown>) {
  if (kind === "custom_http" && typeof config.authEnv === "string" && config.authEnv !== "") {
    if (!isAllowedAuthEnv(config.authEnv)) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `Invalid evaluator config: authEnv must name a variable starting with ${EVAL_SECRET_PREFIX}`,
      });
    }
  }
}
