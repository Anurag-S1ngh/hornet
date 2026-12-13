/** Turning stored task results (raw statuses, error JSON, usage JSON) into words people can read. */

type TaskLike = { status: string; passed: boolean | null };

export type Outcome = { label: string; tone: string };

/**
 * One label per task. The raw status says whether the agent call worked ("succeeded"), which reads
 * like a pass even when every check failed, so it's combined with the checks' verdict.
 */
export function taskOutcome(task: TaskLike): Outcome {
  switch (task.status) {
    case "succeeded":
      if (task.passed === null) return { label: "Not scored", tone: "skipped" };
      return task.passed
        ? { label: "Passed", tone: "succeeded" }
        : { label: "Failed checks", tone: "failed" };
    case "failed":
      return { label: "Agent error", tone: "failed" };
    case "evaluating":
      return { label: "Scoring", tone: "evaluating" };
    case "running":
      return { label: "Calling agent", tone: "running" };
    default:
      return { label: task.status[0]!.toUpperCase() + task.status.slice(1), tone: task.status };
  }
}

const ERROR_TITLES: Record<string, string> = {
  timeout: "The agent didn't answer in time",
  network: "Couldn't reach the agent",
  http_4xx: "The agent rejected the request",
  http_5xx: "The agent crashed or is unavailable",
  invalid_output: "The agent's reply wasn't valid",
  invalid_config: "This agent version can't be called",
  evaluator: "A check couldn't run",
};

/** Errors are stored as JSON ({ kind, message, status? }). Returns a title plus the original detail. */
export function describeError(error: unknown): { title: string; detail: string | null } | null {
  if (error === null || error === undefined) return null;
  if (typeof error === "string") return { title: error, detail: null };
  if (typeof error !== "object") return { title: String(error), detail: null };
  const { kind, message, status } = error as {
    kind?: unknown;
    message?: unknown;
    status?: unknown;
  };
  const base = typeof kind === "string" ? ERROR_TITLES[kind] : undefined;
  const title = base
    ? `${base}${typeof status === "number" ? ` (HTTP ${status})` : ""}`
    : typeof message === "string" && message
      ? message
      : "Something went wrong";
  const detail =
    typeof message === "string" && message && base ? message : base ? null : JSON.stringify(error);
  return { title, detail: detail === title ? null : detail };
}

const USAGE_KEYS: [label: string, keys: string[], format: (n: number) => string][] = [
  [
    "Input tokens",
    ["input_tokens", "prompt_tokens", "inputTokens", "promptTokens"],
    (n) => n.toLocaleString("en-GB"),
  ],
  [
    "Output tokens",
    ["output_tokens", "completion_tokens", "outputTokens", "completionTokens"],
    (n) => n.toLocaleString("en-GB"),
  ],
  ["Total tokens", ["total_tokens", "totalTokens"], (n) => n.toLocaleString("en-GB")],
  [
    "Cost",
    ["costUsd", "cost_usd", "cost"],
    (n) => (n === 0 ? "$0" : `$${n < 0.01 ? n.toFixed(5) : n.toFixed(4)}`),
  ],
  [
    "Latency",
    ["latency_ms", "latencyMs", "duration_ms", "durationMs"],
    (n) => (n < 1000 ? `${Math.round(n)} ms` : `${(n / 1000).toFixed(2)} s`),
  ],
  ["Steps", ["steps"], String],
  ["Tool calls", ["tool_calls", "toolCalls"], String],
];

function humanize(key: string) {
  const words = key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .toLowerCase();
  return words[0]!.toUpperCase() + words.slice(1);
}

/** Numbers from an agent's usage object, with known keys named and formatted. Null when there's nothing to show. */
export function usageStats(usage: unknown): { label: string; value: string }[] | null {
  if (!usage || typeof usage !== "object" || Array.isArray(usage)) return null;
  const record = usage as Record<string, unknown>;
  const used = new Set<string>();
  const stats: { label: string; value: string }[] = [];
  for (const [label, keys, format] of USAGE_KEYS) {
    const key = keys.find((k) => typeof record[k] === "number");
    if (!key) continue;
    keys.forEach((k) => used.add(k));
    stats.push({ label, value: format(record[key] as number) });
  }
  for (const [key, value] of Object.entries(record)) {
    if (used.has(key)) continue;
    if (typeof value === "number")
      stats.push({ label: humanize(key), value: value.toLocaleString("en-GB") });
    else if (typeof value === "string" && value.length <= 60)
      stats.push({ label: humanize(key), value });
  }
  return stats.length > 0 ? stats : null;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export type FieldDiff = {
  key: string;
  expected: unknown;
  actual: unknown;
  match: boolean;
  missing: boolean;
};

/**
 * Expected vs output, field by field when both are objects (the usual case: { intent, priority, ... }).
 * Only the fields the expected value names are compared, like a grader would; extra output fields are listed
 * separately so they don't look like mistakes.
 */
export function diffExpected(
  expected: unknown,
  actual: unknown,
):
  | { kind: "fields"; fields: FieldDiff[]; extra: string[] }
  | { kind: "whole"; match: boolean }
  | null {
  if (expected === null || expected === undefined) return null;
  if (isRecord(expected) && isRecord(actual)) {
    const fields = Object.keys(expected).map((key) => ({
      key,
      expected: expected[key],
      actual: actual[key],
      match: same(expected[key], actual[key]),
      missing: !(key in actual),
    }));
    return {
      kind: "fields",
      fields,
      extra: Object.keys(actual).filter((key) => !(key in expected)),
    };
  }
  return { kind: "whole", match: same(expected, actual) };
}

export function inline(value: unknown) {
  if (value === undefined) return "missing";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}
