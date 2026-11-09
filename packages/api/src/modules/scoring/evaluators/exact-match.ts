import type { Evaluator, EvaluatorResult } from "../types";

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) {
    return false;
  }
  if (Array.isArray(a) !== Array.isArray(b)) {
    return false;
  }
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  return (
    aKeys.length === bKeys.length &&
    aKeys.every((key) =>
      deepEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
    )
  );
}

function normalize(value: unknown, trim: boolean) {
  if (typeof value !== "string") {
    return value;
  }
  return trim ? value.trim() : value;
}

export const exactMatchEvaluator: Evaluator = {
  kind: "exact_match",
  requiresExpected: true,
  async evaluate(ctx): Promise<EvaluatorResult> {
    const caseSensitive = ctx.config.caseSensitive !== false;
    const trim = ctx.config.trim === true;

    let actual = normalize(ctx.output, trim);
    let expected = normalize(ctx.expected, trim);

    if (typeof actual === "string" && typeof expected === "string" && !caseSensitive) {
      actual = actual.toLowerCase();
      expected = expected.toLowerCase();
    }

    const matched = deepEqual(actual, expected);
    return {
      status: "succeeded",
      score: matched ? 1 : 0,
      reason: matched ? "Output matched expected" : "Output did not match expected",
    };
  },
};
