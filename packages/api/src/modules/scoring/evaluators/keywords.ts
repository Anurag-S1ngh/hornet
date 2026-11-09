import type { Evaluator, EvaluatorResult } from "../types";

function stringify(value: unknown) {
  return typeof value === "string" ? value : JSON.stringify(value ?? "");
}

export const keywordsEvaluator: Evaluator = {
  kind: "keywords",
  async evaluate(ctx): Promise<EvaluatorResult> {
    const raw = ctx.config.values;
    if (!Array.isArray(raw) || raw.length === 0 || raw.some((value) => typeof value !== "string")) {
      return { status: "failed", reason: "Keywords evaluator requires a non-empty values array" };
    }

    const caseSensitive = ctx.config.caseSensitive !== false;
    let haystack = stringify(ctx.output);
    if (!caseSensitive) {
      haystack = haystack.toLowerCase();
    }

    const values = raw as string[];
    const matched = values.filter((value) =>
      haystack.includes(caseSensitive ? value : value.toLowerCase()),
    ).length;

    return {
      status: "succeeded",
      score: matched / values.length,
      reason: `${matched} of ${values.length} keywords matched`,
      metadata: { matched, total: values.length },
    };
  },
};
