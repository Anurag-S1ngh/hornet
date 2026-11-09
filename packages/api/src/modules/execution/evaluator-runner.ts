export type EvaluatorResult = {
  status: "succeeded" | "failed" | "skipped";
  score: number | null;
  passed: boolean | null;
  reason: string;
  metadata?: Record<string, unknown>;
};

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

// shortcut: JSON Schema subset (type, required, properties, items), swap in ajv if full spec needed
export function matchesSchema(value: unknown, schema: unknown): boolean {
  if (typeof schema !== "object" || schema === null) {
    return true;
  }
  const spec = schema as {
    type?: string;
    required?: string[];
    properties?: Record<string, unknown>;
    items?: unknown;
  };

  if (spec.type === "object") {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return false;
    }
    const record = value as Record<string, unknown>;
    if (spec.required?.some((key) => !(key in record))) {
      return false;
    }
    return Object.entries(spec.properties ?? {}).every(
      ([key, child]) => !(key in record) || matchesSchema(record[key], child),
    );
  }

  if (spec.type === "array") {
    return (
      Array.isArray(value) && (spec.items ? value.every((v) => matchesSchema(v, spec.items)) : true)
    );
  }

  if (spec.type === "string") {
    return typeof value === "string";
  }
  if (spec.type === "number") {
    return typeof value === "number";
  }
  if (spec.type === "boolean") {
    return typeof value === "boolean";
  }
  if (spec.type === "null") {
    return value === null;
  }

  return true;
}

export function runEvaluator(
  kind: string,
  config: Record<string, unknown>,
  task: { output: unknown; expected: unknown },
  threshold: number,
): EvaluatorResult {
  if (kind === "llm_judge") {
    return {
      status: "failed",
      score: null,
      passed: null,
      reason: "llm_judge requires a configured judge provider",
    };
  }

  if (!["exact_match", "contains", "json_schema"].includes(kind)) {
    return {
      status: "failed",
      score: null,
      passed: null,
      reason: `Evaluator kind is not supported: ${kind}`,
    };
  }

  if (kind === "exact_match") {
    const score = deepEqual(task.output, task.expected) ? 1 : 0;
    return {
      status: "succeeded",
      score,
      passed: score >= threshold,
      reason: score === 1 ? "Output matched expected" : "Output did not match expected",
    };
  }

  if (kind === "contains") {
    const needle = typeof config.value === "string" ? config.value : JSON.stringify(task.expected);
    const haystack = typeof task.output === "string" ? task.output : JSON.stringify(task.output);
    const score = haystack.includes(needle) ? 1 : 0;
    return {
      status: "succeeded",
      score,
      passed: score >= threshold,
      reason:
        score === 1 ? "Output contained the expected value" : "Output did not contain the value",
    };
  }

  const score = matchesSchema(task.output, config.schema) ? 1 : 0;
  return {
    status: "succeeded",
    score,
    passed: score >= threshold,
    reason: score === 1 ? "Output matched the schema" : "Output did not match the schema",
  };
}
