import { containsEvaluator } from "./evaluators/contains";
import { customHttpEvaluator } from "./evaluators/custom-http";
import { exactMatchEvaluator } from "./evaluators/exact-match";
import { jsonSchemaEvaluator } from "./evaluators/json-schema";
import { keywordsEvaluator } from "./evaluators/keywords";
import { llmJudgeEvaluator } from "./evaluators/llm-judge";
import type { Evaluator, EvaluatorContext, EvaluatorResult } from "./types";

const registry = new Map<string, Evaluator>(
  [
    exactMatchEvaluator,
    containsEvaluator,
    keywordsEvaluator,
    jsonSchemaEvaluator,
    llmJudgeEvaluator,
    customHttpEvaluator,
  ].map((evaluator) => [evaluator.kind, evaluator]),
);

export function registerEvaluator(evaluator: Evaluator) {
  registry.set(evaluator.kind, evaluator);
}

export function getEvaluator(kind: string) {
  return registry.get(kind);
}

export async function evaluateWith(kind: string, ctx: EvaluatorContext): Promise<EvaluatorResult> {
  const evaluator = registry.get(kind);

  if (!evaluator) {
    return { status: "failed", reason: `Evaluator kind is not supported: ${kind}` };
  }

  if (evaluator.requiresExpected && ctx.expected == null) {
    return { status: "skipped", reason: "Test case has no expected value" };
  }

  try {
    return await evaluator.evaluate(ctx);
  } catch (error) {
    return {
      status: "failed",
      reason: error instanceof Error ? error.message : "Evaluator failed",
    };
  }
}
