import Ajv from "ajv";

import type { Evaluator, EvaluatorResult } from "../types";

const validators = new Map<string, (data: unknown) => boolean>();

export const jsonSchemaEvaluator: Evaluator = {
  kind: "json_schema",
  async evaluate(ctx): Promise<EvaluatorResult> {
    const schema = ctx.config.schema;
    if (typeof schema !== "object" || schema === null) {
      return { status: "failed", reason: "JSON Schema evaluator requires a schema object" };
    }

    let validate = validators.get(ctx.evaluatorVersionId);
    if (!validate) {
      try {
        validate = new Ajv({ strict: false, allErrors: false }).compile(schema);
      } catch (error) {
        return {
          status: "failed",
          reason: `Invalid JSON Schema: ${error instanceof Error ? error.message : "unknown error"}`,
        };
      }
      validators.set(ctx.evaluatorVersionId, validate);
    }

    const matched = validate(ctx.output);
    return {
      status: "succeeded",
      score: matched ? 1 : 0,
      reason: matched ? "Output matched the schema" : "Output did not match the schema",
    };
  },
};
