/**
 * Generates docs/api.md: every procedure a project API key may call (those built on projectProcedure,
 * tagged `apiKey` in their meta), how to call it over HTTP, and its input. Run `bun run api:docs`
 * after changing a procedure; a test fails while the file is out of date.
 */
import { z } from "zod";

import { appRouter } from "./trpc/routers";

/** One line per key-callable procedure. A test fails if a key-callable procedure has none. */
export const DESCRIPTIONS: Record<string, string> = {
  "apiKeys.whoami":
    "The key's name and the project it acts on. Call this first to get the project id.",
  "evaluatorKinds.list":
    "Evaluator kinds (exact_match, contains, keywords, json_schema, llm_judge, custom_http) with their config schemas.",

  "agents.create": "Create an agent.",
  "agents.list": "Agents in the project.",
  "agents.get": "One agent.",
  "agents.createVersion":
    "Save a new immutable agent version. `config.endpoint` is the URL Hornet POSTs each case to.",
  "agents.listVersions": "An agent's versions, oldest first.",
  "agents.testEndpoint":
    "Call an endpoint once with a sample input, without saving, to check it answers correctly.",
  "agents.versionRuns": "Each version of an agent with its most recent experiment.",

  "datasets.create": "Create a dataset.",
  "datasets.list": "Datasets in the project.",
  "datasets.get": "One dataset.",
  "datasets.createVersion":
    "Save a new immutable dataset version from a full list of cases (1–10,000).",
  "datasets.listVersions": "A dataset's versions.",
  "datasets.listItems": "Every case in a dataset version.",

  "evaluators.create": "Create an evaluator (a named check).",
  "evaluators.list": "Evaluators in the project.",
  "evaluators.get": "One evaluator.",
  "evaluators.createVersion":
    "Save a new immutable evaluator version with a kind and config (validated against the kind's schema).",
  "evaluators.tryVersion":
    "Score one sample output with an unsaved kind and config. Custom HTTP and LLM judge kinds make real requests.",
  "evaluators.listVersions": "An evaluator's versions.",
  "evaluators.listProjectVersions": "Every evaluator version in the project, with evaluator names.",

  "experiments.create":
    "Create a draft experiment: a dataset version, an agent version and evaluator versions with pass thresholds.",
  "experiments.start":
    "Start a draft experiment. The worker calls the agent for every case and scores the outputs.",
  "experiments.cancel": "Stop a running experiment. Finished cases keep their results.",
  "experiments.retryFailed": "Run again the cases whose agent call failed.",
  "experiments.list": "All experiments in the project.",
  "experiments.search":
    "Experiments page by page, newest first, filtered by name or status. Items include pass rate and case counts.",
  "experiments.get":
    "One experiment with its evaluators and the agent and dataset its versions belong to.",
  "experiments.progress": "Status and case counts by status. Poll this while a run is going.",
  "experiments.metrics": "Pass rate and per-evaluator scores.",
  "experiments.results":
    "Per-case results with every check's score, pass/fail and reason. `failedOnly` keeps cases that failed a check.",
  "experiments.tasks": "Cases of an experiment with their run status.",
  "experiments.task": "One case: input, expected, the agent's output, usage and error.",
  "experiments.comparable": "Experiments that can be compared (finished, with results).",
  "experiments.compare":
    "Compare candidate runs with a baseline case by case: verdict, deltas, per-evaluator changes, regressed cases.",
  "experiments.compareVersions":
    "Compare an agent's versions using each version's most recent run.",
};

type JsonSchema = {
  type?: string | string[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  enum?: unknown[];
  const?: unknown;
  anyOf?: JsonSchema[];
  oneOf?: JsonSchema[];
  format?: string;
  default?: unknown;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  additionalProperties?: boolean | JsonSchema;
  pattern?: string;
};

function typeOf(schema: JsonSchema, indent: string): string {
  const variants = schema.anyOf ?? schema.oneOf;
  if (variants) {
    const parts = variants.filter((v) => v.type !== "null").map((v) => typeOf(v, indent));
    return variants.some((v) => v.type === "null")
      ? `${parts.join(" | ")} | null`
      : parts.join(" | ");
  }
  if (schema.enum) return schema.enum.map((v) => JSON.stringify(v)).join(" | ");
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  const type = Array.isArray(schema.type)
    ? schema.type.filter((t) => t !== "null")[0]
    : schema.type;
  switch (type) {
    case "string":
      return schema.format === "uuid" ? "uuid" : schema.format === "uri" ? "url" : "string";
    case "integer":
      return "integer";
    case "number":
      return "number";
    case "boolean":
      return "boolean";
    case "array":
      return `${wrap(typeOf(schema.items ?? {}, indent))}[]`;
    case "object": {
      const props = Object.entries(schema.properties ?? {});
      if (props.length === 0) {
        const extra = schema.additionalProperties;
        return extra && typeof extra === "object"
          ? `Record<string, ${typeOf(extra, indent)}>`
          : "object";
      }
      return objectType(schema, indent);
    }
    default:
      return "any";
  }
}

const wrap = (type: string) => (type.includes("|") ? `(${type})` : type);

function constraints(schema: JsonSchema) {
  const notes: string[] = [];
  const range = (lo?: number, hi?: number, unit = "") =>
    lo !== undefined && hi !== undefined
      ? `${lo}–${hi}${unit}`
      : lo !== undefined
        ? `≥ ${lo}${unit}`
        : `≤ ${hi}${unit}`;
  const integer = schema.type === "integer";
  const lo =
    schema.minimum ??
    (schema.exclusiveMinimum !== undefined
      ? schema.exclusiveMinimum + (integer ? 1 : 0)
      : undefined);
  // zod's int() adds the safe-integer bounds; they say nothing to a reader
  const hi =
    schema.maximum !== undefined && schema.maximum < Number.MAX_SAFE_INTEGER
      ? schema.maximum
      : undefined;
  const low = lo !== undefined && lo > Number.MIN_SAFE_INTEGER ? lo : undefined;
  if (low !== undefined || hi !== undefined) {
    notes.push(
      schema.exclusiveMinimum !== undefined &&
        !integer &&
        schema.minimum === undefined &&
        hi === undefined
        ? `> ${schema.exclusiveMinimum}`
        : range(low, hi),
    );
  }
  if (schema.minLength !== undefined || schema.maxLength !== undefined)
    notes.push(range(schema.minLength, schema.maxLength, " chars"));
  if (schema.minItems !== undefined || schema.maxItems !== undefined)
    notes.push(range(schema.minItems, schema.maxItems, " items"));
  if (schema.default !== undefined) notes.push(`default ${JSON.stringify(schema.default)}`);
  return notes.length ? ` // ${notes.join(", ")}` : "";
}

function objectType(schema: JsonSchema, indent: string): string {
  const inner = `${indent}  `;
  const required = new Set(schema.required ?? []);
  const lines = Object.entries(schema.properties ?? {}).map(([name, prop]) => {
    const optional = !required.has(name) || prop.default !== undefined;
    return `${inner}${name}${optional ? "?" : ""}: ${typeOf(prop, inner)};${constraints(prop)}`;
  });
  // only loose objects (e.g. agent config) keep unknown keys; zod drops them everywhere else
  const extra = schema.additionalProperties;
  if (extra === true || (extra && typeof extra === "object")) {
    const type = extra === true || Object.keys(extra).length === 0 ? "any" : typeOf(extra, inner);
    lines.push(`${inner}[key: string]: ${type}; // other keys are kept`);
  }
  return `{\n${lines.join("\n")}\n${indent}}`;
}

type ProcedureDef = {
  type: "query" | "mutation" | "subscription";
  meta?: { apiKey?: boolean };
  inputs: z.ZodType[];
};

export function keyProcedures() {
  const procedures = (
    appRouter as unknown as { _def: { procedures: Record<string, { _def: ProcedureDef }> } }
  )._def.procedures;
  return Object.entries(procedures)
    .filter(([, procedure]) => procedure._def.meta?.apiKey)
    .map(([path, procedure]) => ({ path, ...procedure._def }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

export function renderApiReference() {
  const sections = new Map<string, string[]>();
  for (const procedure of keyProcedures()) {
    const [group = procedure.path] = procedure.path.split(".");
    const input = procedure.inputs[0];
    const schema = input
      ? (z.toJSONSchema(input, { io: "input", unrepresentable: "any" }) as JsonSchema)
      : null;
    const method = procedure.type === "query" ? "GET" : "POST";
    const block = [
      `### \`${procedure.path}\``,
      "",
      DESCRIPTIONS[procedure.path] ?? "",
      "",
      method === "GET"
        ? `\`GET /trpc/${procedure.path}${schema ? "?input=<url-encoded JSON>" : ""}\``
        : `\`POST /trpc/${procedure.path}\` with a JSON body`,
      "",
      "```ts",
      schema ? typeOf(schema, "") : "// no input",
      "```",
      "",
    ];
    sections.set(group, [...(sections.get(group) ?? []), ...block]);
  }
  const order = ["apiKeys", "evaluatorKinds", "agents", "datasets", "evaluators", "experiments"];
  const rank = (group: string) => (order.includes(group) ? order.indexOf(group) : order.length);
  const groups = [...sections.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  return [
    "# Hornet API reference (API keys)",
    "",
    "<!-- Generated by `bun run api:docs` in packages/api from the router. Don't edit by hand. -->",
    "",
    "Everything a project API key can do. A key acts only on its own project and can't delete anything, manage members or keys, or see other projects. Read-only keys can call the GET (query) procedures below; mutations answer `FORBIDDEN: This API key is read-only`. Expired or revoked keys get `UNAUTHORIZED`.",
    "",
    "## Calling the API",
    "",
    "Send the key as `Authorization: Bearer hrnt_...`. The API speaks tRPC over HTTP:",
    "",
    "- **Queries** are `GET /trpc/<procedure>?input=<JSON, URL-encoded>`.",
    "- **Mutations** are `POST /trpc/<procedure>` with the input as a JSON body.",
    '- Success: `200 {"result": {"data": <output>}}`. Failure: `{"error": {"message": "...", "data": {"code": "BAD_REQUEST" | "UNAUTHORIZED" | "FORBIDDEN" | "NOT_FOUND" | ...}}}` with a matching HTTP status. Validation errors name the field, e.g. `items[0].input: input is required`.',
    "",
    "```bash",
    'curl -H "Authorization: Bearer $HORNET_API_KEY" "$HORNET_API_URL/trpc/apiKeys.whoami"',
    "",
    'curl -G -H "Authorization: Bearer $HORNET_API_KEY" "$HORNET_API_URL/trpc/experiments.search" \\',
    `  --data-urlencode 'input={"projectId":"<project id>","status":"completed"}'`,
    "",
    'curl -X POST -H "Authorization: Bearer $HORNET_API_KEY" -H "content-type: application/json" \\',
    `  "$HORNET_API_URL/trpc/experiments.start" -d '{"id":"<experiment id>"}'`,
    "```",
    "",
    "Easier ways in: `ci/hornet.mjs` (a dependency-free CLI), MCP for AI agents (remote at `<API_URL>/mcp` with the same bearer key, or locally via `apps/mcp`) and `ci/hornet-eval.mjs` (a CI regression gate). See the README.",
    "",
    "A typical flow: `apiKeys.whoami` → `agents.createVersion` → `experiments.create` (copy a baseline's settings from `experiments.get`) → `experiments.start` → poll `experiments.progress` → `experiments.compare`.",
    "",
    "Types below are inputs. `?` marks optional fields; defaults and limits are in comments.",
    "",
    ...groups.flatMap((group) => [`## ${group}`, "", ...(sections.get(group) ?? [])]),
  ]
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd()
    .concat("\n");
}

if (import.meta.main) {
  const target = new URL("../../../docs/api.md", import.meta.url);
  await Bun.write(target, renderApiReference());
  console.log(`Wrote ${decodeURIComponent(target.pathname)}`);
}
