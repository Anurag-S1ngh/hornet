/** Per-kind knowledge for the evaluator version form: what each kind does, its defaults, checks and a summary. */

export type EvaluatorConfig = Record<string, unknown>;

export const KIND_INFO: Record<string, { label: string; blurb: string; scoring: string }> = {
  exact_match: {
    label: "Exact match",
    blurb: "Output must equal the case's expected value.",
    scoring: "Scores 1 or 0.",
  },
  contains: {
    label: "Contains",
    blurb: "Output must contain a piece of text.",
    scoring: "Scores 1 or 0.",
  },
  keywords: {
    label: "Keywords",
    blurb: "Output should mention a list of words.",
    scoring: "Scores the share of keywords found, e.g. 2 of 3 = 0.67.",
  },
  json_schema: {
    label: "JSON schema",
    blurb: "Output must match a JSON schema.",
    scoring: "Scores 1 or 0.",
  },
  llm_judge: {
    label: "LLM judge",
    blurb: "A model grades the output against your instructions.",
    scoring: "Scores from 0 to 1.",
  },
  custom_http: {
    label: "Custom HTTP",
    blurb: "Your own service scores each output.",
    scoring: "Scores whatever your endpoint returns (0 to 1).",
  },
};

export const KIND_ORDER = [
  "exact_match",
  "contains",
  "keywords",
  "json_schema",
  "llm_judge",
  "custom_http",
];

export const DEFAULT_CONFIG: Record<string, EvaluatorConfig> = {
  exact_match: {},
  contains: {},
  keywords: { values: [] },
  json_schema: { schema: { type: "object", properties: {}, required: [] } },
  llm_judge: {
    prompt:
      "You are grading a support agent's answer.\nScore 1 if it fully resolves the request and matches the expected answer, 0.5 if partly, 0 if wrong.",
  },
  custom_http: { endpoint: "" },
};

export const SECRET_PREFIX = "HORNET_EVAL_SECRET_";

/** The first problem that would stop the version from saving or working, or null. */
export function configProblem(kind: string, config: EvaluatorConfig): string | null {
  switch (kind) {
    case "keywords": {
      const values = config.values;
      if (!Array.isArray(values) || values.length === 0) return "Add at least one keyword.";
      if (values.some((v) => typeof v !== "string" || !v.trim())) return "Keywords can't be empty.";
      return null;
    }
    case "json_schema":
      return typeof config.schema === "object" &&
        config.schema !== null &&
        !Array.isArray(config.schema)
        ? null
        : "The schema must be a JSON object.";
    case "llm_judge":
      return typeof config.prompt === "string" && config.prompt.trim()
        ? null
        : "Write the grading instructions.";
    case "custom_http": {
      const endpoint = typeof config.endpoint === "string" ? config.endpoint.trim() : "";
      if (!endpoint) return "Enter the endpoint URL.";
      try {
        const url = new URL(endpoint);
        if (url.protocol !== "http:" && url.protocol !== "https:")
          return "The endpoint must be an http(s) URL.";
      } catch {
        return "The endpoint isn't a valid URL.";
      }
      if (
        typeof config.authEnv === "string" &&
        config.authEnv &&
        !config.authEnv.startsWith(SECRET_PREFIX)
      ) {
        return `The secret's variable name must start with ${SECRET_PREFIX}.`;
      }
      return null;
    }
    default:
      return null;
  }
}

const quoted = (value: string) => `“${value.length > 40 ? `${value.slice(0, 40)}…` : value}”`;
const seconds = (ms: unknown) =>
  typeof ms === "number" ? ` · ${Math.round(ms / 1000)} s timeout` : "";

/** One line for a version card, e.g. "refund, invoice, credit · any case". */
export function summarizeConfig(kind: string, config: EvaluatorConfig): string {
  const anyCase = config.caseSensitive === false ? " · any case" : "";
  switch (kind) {
    case "exact_match":
      return `Equals expected${anyCase}${config.trim === true ? " · trims spaces" : ""}`;
    case "contains":
      return `${typeof config.value === "string" && config.value ? `Contains ${quoted(config.value)}` : "Contains the expected value"}${anyCase}`;
    case "keywords": {
      const values = Array.isArray(config.values) ? (config.values as string[]) : [];
      const shown = values.slice(0, 5).join(", ");
      return `${shown}${values.length > 5 ? ` +${values.length - 5} more` : ""}${anyCase}`;
    }
    case "json_schema": {
      const schema = (config.schema ?? {}) as { required?: unknown; properties?: unknown };
      const required = Array.isArray(schema.required) ? schema.required.length : 0;
      const fields =
        schema.properties && typeof schema.properties === "object"
          ? Object.keys(schema.properties).length
          : 0;
      return `${fields} field${fields === 1 ? "" : "s"}, ${required} required`;
    }
    case "llm_judge": {
      const prompt =
        typeof config.prompt === "string" ? config.prompt.replace(/\s+/g, " ").trim() : "";
      const model = typeof config.model === "string" && config.model ? ` · ${config.model}` : "";
      return `${quoted(prompt)}${model}${config.scale === "0-100" ? " · 0–100 scale" : ""}`;
    }
    case "custom_http": {
      const endpoint = typeof config.endpoint === "string" ? config.endpoint : "";
      const auth = typeof config.authEnv === "string" && config.authEnv ? " · with secret" : "";
      return `POST ${endpoint}${auth}${seconds(config.timeoutMs)}`;
    }
    default:
      return JSON.stringify(config);
  }
}

/** Drop empty optional fields so saved configs stay minimal and two equal setups compare equal. */
export function cleanConfig(kind: string, config: EvaluatorConfig): EvaluatorConfig {
  const out: EvaluatorConfig = {};
  for (const [key, value] of Object.entries(config)) {
    if (value === undefined || value === "") continue;
    if (key === "caseSensitive" && value === true) continue;
    if (key === "trim" && value === false) continue;
    if (key === "scale" && value === "0-1") continue;
    if (key === "values" && Array.isArray(value)) {
      out.values = value.map((v) => String(v).trim()).filter(Boolean);
      continue;
    }
    out[key] = typeof value === "string" && key !== "prompt" ? value.trim() : value;
  }
  if (kind === "keywords" && !out.values) out.values = [];
  return out;
}
