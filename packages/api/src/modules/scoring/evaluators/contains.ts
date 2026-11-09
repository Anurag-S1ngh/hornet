import type { Evaluator, EvaluatorResult } from "../types";

function stringify(value: unknown) {
  return typeof value === "string" ? value : JSON.stringify(value ?? "");
}

export const containsEvaluator: Evaluator = {
  kind: "contains",
  async evaluate(ctx): Promise<EvaluatorResult> {
    const configured = typeof ctx.config.value === "string" ? ctx.config.value : null;
    const fallback = ctx.expected == null ? null : stringify(ctx.expected);
    const needle = configured ?? fallback;

    if (needle === null || needle.length === 0) {
      return { status: "skipped", reason: "No value or expected text to search for" };
    }

    const caseSensitive = ctx.config.caseSensitive !== false;
    let haystack = stringify(ctx.output);
    let search = needle;

    if (!caseSensitive) {
      haystack = haystack.toLowerCase();
      search = search.toLowerCase();
    }

    const matched = haystack.includes(search);
    return {
      status: "succeeded",
      score: matched ? 1 : 0,
      reason: matched ? "Output contained the expected value" : "Output did not contain the value",
    };
  },
};
