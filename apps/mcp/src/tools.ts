import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { HornetError, type HornetClient } from "./client";

type Whoami = {
  keyId: string;
  keyName: string;
  project: { id: string; name: string; description: string | null };
};
type Version = { id: string; version: number; createdAt: string };
type ExperimentDetail = {
  id: string;
  name: string;
  status: string;
  datasetVersionId: string;
  agentVersionId: string;
  concurrencyLimit: number;
  timeoutMs: number;
  maxRetries: number;
  evaluators: {
    evaluatorVersionId: string;
    evaluatorName: string;
    evaluatorVersion: number;
    kind: string;
    threshold: number;
  }[];
  agentVersion: { version: number; agentName: string } | null;
  datasetVersion: { version: number; datasetName: string } | null;
};
type Progress = {
  status: string;
  total: number;
  counts: Record<string, number>;
  passRate: number | null;
};

const TERMINAL = new Set(["completed", "failed", "cancelled"]);
const uuid = z.uuid();

export type ToolDeps = {
  client: HornetClient;
  /** for tests: replaces the real wait between progress polls */
  sleep?: (ms: number) => Promise<void>;
  pollMs?: number;
};

function ok(value: unknown): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

function fail(error: unknown): CallToolResult {
  const message =
    error instanceof HornetError
      ? `${error.code}: ${error.message}`
      : error instanceof Error
        ? error.message
        : String(error);
  return { isError: true, content: [{ type: "text", text: message }] };
}

const latest = <T extends { version: number }>(versions: T[]) =>
  versions.reduce<T | null>((best, v) => (!best || v.version > best.version ? v : best), null);

export const SERVER_INSTRUCTIONS =
  "Hornet evaluates AI agents. Call project_overview first to get dataset, agent and evaluator ids. To test a change: push_agent_version, then rerun_experiment on a baseline run with the new agentVersionId (waitSeconds to block), then compare_experiments. Use get_results with only='failed_checks' to see why cases failed.";

/** A Hornet MCP server with every tool registered, for stdio or HTTP transports. */
export function createHornetMcpServer(deps: ToolDeps) {
  const server = new McpServer(
    { name: "hornet", version: "0.1.0" },
    { instructions: SERVER_INSTRUCTIONS },
  );
  registerTools(server, deps);
  return server;
}

/** Registers every Hornet tool on an MCP server. The API key decides which project they act on. */
export function registerTools(server: McpServer, { client, sleep, pollMs = 3000 }: ToolDeps) {
  const wait = sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  let me: Promise<Whoami> | null = null;
  const whoami = () => {
    me ??= client.query<Whoami>("apiKeys.whoami").catch((error) => {
      me = null;
      throw error;
    });
    return me;
  };
  const projectId = async () => (await whoami()).project.id;

  async function waitFor(experimentId: string, seconds: number) {
    const deadline = Date.now() + seconds * 1000;
    let progress = await client.query<Progress>("experiments.progress", { id: experimentId });
    while (!TERMINAL.has(progress.status) && Date.now() < deadline) {
      await wait(pollMs);
      progress = await client.query<Progress>("experiments.progress", { id: experimentId });
    }
    return { ...progress, finished: TERMINAL.has(progress.status) };
  }

  async function startRun(input: Record<string, unknown>, waitSeconds: number) {
    const created = await client.mutate<{ id: string; name: string }>("experiments.create", input);
    await client.mutate("experiments.start", { id: created.id });
    const progress =
      waitSeconds > 0
        ? await waitFor(created.id, waitSeconds)
        : {
            ...(await client.query<Progress>("experiments.progress", { id: created.id })),
            finished: false,
          };
    return { experimentId: created.id, name: created.name, ...progress };
  }

  const tool = <Shape extends z.ZodRawShape>(
    name: string,
    description: string,
    inputSchema: Shape,
    run: (args: z.infer<z.ZodObject<Shape>>) => Promise<unknown>,
    annotations: {
      readOnlyHint?: boolean;
      destructiveHint?: boolean;
      idempotentHint?: boolean;
    } = {},
  ) =>
    server.registerTool(name, { description, inputSchema, annotations }, (async (
      args: z.infer<z.ZodObject<Shape>>,
    ) => {
      try {
        return ok(await run(args));
      } catch (error) {
        return fail(error);
      }
    }) as never);

  // ── orientation ────────────────────────────────────────────────────────────

  tool(
    "project_overview",
    "Start here. The project this API key works on, with every dataset, agent and evaluator (and their latest version ids) and the 10 most recent experiments.",
    {},
    async () => {
      const { project, keyName } = await whoami();
      const [datasets, agents, evaluatorVersions, experiments] = await Promise.all([
        client.query<{ id: string; name: string }[]>("datasets.list", { projectId: project.id }),
        client.query<{ id: string; name: string }[]>("agents.list", { projectId: project.id }),
        client.query<
          {
            id: string;
            evaluatorId: string;
            evaluatorName: string;
            version: number;
            kind: string;
            config: unknown;
          }[]
        >("evaluators.listProjectVersions", { projectId: project.id }),
        client.query<{ items: unknown[]; total: number }>("experiments.search", {
          projectId: project.id,
          limit: 10,
        }),
      ]);
      const withLatest = async (items: { id: string; name: string }[], path: string, key: string) =>
        Promise.all(
          items.map(async (item) => {
            const versions = await client.query<Version[]>(path, { [key]: item.id });
            const newest = latest(versions);
            return {
              id: item.id,
              name: item.name,
              versions: versions.length,
              latestVersion: newest ? { id: newest.id, version: newest.version } : null,
            };
          }),
        );
      const evaluators = new Map<
        string,
        { evaluatorId: string; name: string; latestVersion: unknown; latest: number }
      >();
      for (const v of evaluatorVersions) {
        const current = evaluators.get(v.evaluatorId);
        if (!current || v.version > current.latest) {
          evaluators.set(v.evaluatorId, {
            evaluatorId: v.evaluatorId,
            name: v.evaluatorName,
            latest: v.version,
            latestVersion: { id: v.id, version: v.version, kind: v.kind, config: v.config },
          });
        }
      }
      return {
        project,
        apiKey: keyName,
        datasets: await withLatest(datasets, "datasets.listVersions", "datasetId"),
        agents: await withLatest(agents, "agents.listVersions", "agentId"),
        evaluators: [...evaluators.values()].map(({ latest: _ignored, ...rest }) => rest),
        recentExperiments: experiments.items,
        totalExperiments: experiments.total,
      };
    },
    { readOnlyHint: true },
  );

  tool(
    "list_experiments",
    "Search the project's experiments, newest first. Each item has its agent/dataset versions, case counts and pass rate.",
    {
      query: z.string().max(80).optional().describe("part of the experiment name"),
      status: z
        .enum(["draft", "queued", "running", "cancelling", "cancelled", "completed", "failed"])
        .optional(),
      limit: z.number().int().min(1).max(100).default(20),
      cursor: z.string().optional().describe("nextCursor from the previous page"),
    },
    async (args) => client.query("experiments.search", { projectId: await projectId(), ...args }),
    { readOnlyHint: true },
  );

  tool(
    "get_experiment",
    "One experiment: settings, agent and dataset versions, attached evaluators with thresholds, progress and per-evaluator metrics.",
    { experimentId: uuid },
    async ({ experimentId }) => {
      const [detail, metrics] = await Promise.all([
        client.query("experiments.get", { id: experimentId }),
        client.query("experiments.metrics", { experimentId }),
      ]);
      return { ...(detail as object), metrics };
    },
    { readOnlyHint: true },
  );

  tool(
    "get_results",
    "Per-case results of an experiment: each case's status, whether it passed, and every check's score and reason. Use only='failed_checks' to see what went wrong.",
    {
      experimentId: uuid,
      only: z.enum(["all", "failed_checks", "agent_errors"]).default("all"),
      limit: z.number().int().min(1).max(100).default(20),
      cursor: z.number().int().nonnegative().optional(),
      includeOutputs: z
        .boolean()
        .default(false)
        .describe("also fetch input, expected and output for each case (slower)"),
    },
    async ({ experimentId, only, limit, cursor, includeOutputs }) => {
      const page = await client.query<{ items: { id: string }[]; nextCursor: number | null }>(
        "experiments.results",
        {
          experimentId,
          limit,
          ...(cursor !== undefined ? { cursor } : {}),
          ...(only === "failed_checks"
            ? { failedOnly: true }
            : only === "agent_errors"
              ? { status: "failed" }
              : {}),
        },
      );
      if (!includeOutputs) return page;
      const items = await Promise.all(
        page.items.map(async (item) => {
          const task = await client.query<{
            input: unknown;
            expected: unknown;
            output: unknown;
            usage: unknown;
          }>("experiments.task", { id: item.id });
          return {
            ...item,
            input: task.input,
            expected: task.expected,
            output: task.output,
            usage: task.usage,
          };
        }),
      );
      return { ...page, items };
    },
    { readOnlyHint: true },
  );

  // ── agents ─────────────────────────────────────────────────────────────────

  tool(
    "create_agent",
    "Create an agent in the project. Add a version with push_agent_version before running it.",
    { name: z.string().min(2).max(80), description: z.string().max(500).optional() },
    async (args) => client.mutate("agents.create", { projectId: await projectId(), ...args }),
  );

  tool(
    "push_agent_version",
    "Save a new immutable version of an agent. Hornet POSTs each case to `endpoint` as { taskId, input, expected } and expects { output, usage? } back.",
    {
      agentId: uuid,
      endpoint: z.url().describe("http(s) URL Hornet calls for every case"),
      headers: z
        .record(z.string(), z.string())
        .optional()
        .describe("extra request headers, e.g. auth"),
      extra: z
        .record(z.string(), z.unknown())
        .optional()
        .describe("other config kept with the version, e.g. model or prompt"),
    },
    async ({ agentId, endpoint, headers, extra }) =>
      client.mutate("agents.createVersion", {
        agentId,
        config: { ...extra, endpoint, ...(headers ? { headers } : {}) },
      }),
  );

  tool(
    "test_agent_endpoint",
    "Send one request to an agent endpoint (without saving anything) to check it answers in the format Hornet expects.",
    {
      agentId: uuid,
      endpoint: z.url(),
      headers: z.record(z.string(), z.string()).optional(),
      input: z.unknown().optional().describe("sample input; a greeting is sent if omitted"),
    },
    async ({ agentId, endpoint, headers, input }) =>
      client.mutate("agents.testEndpoint", {
        agentId,
        config: { endpoint, ...(headers ? { headers } : {}) },
        ...(input !== undefined ? { input } : {}),
      }),
  );

  // ── datasets ───────────────────────────────────────────────────────────────

  tool(
    "create_dataset",
    "Create a dataset. Add cases with push_dataset_version.",
    { name: z.string().min(2).max(80), description: z.string().max(500).optional() },
    async (args) => client.mutate("datasets.create", { projectId: await projectId(), ...args }),
  );

  tool(
    "list_dataset_cases",
    "Cases in a dataset version (defaults to the latest version of the dataset).",
    {
      datasetId: uuid,
      versionId: uuid.optional(),
      offset: z.number().int().nonnegative().default(0),
      limit: z.number().int().min(1).max(200).default(50),
    },
    async ({ datasetId, versionId, offset, limit }) => {
      const id =
        versionId ??
        latest(await client.query<Version[]>("datasets.listVersions", { datasetId }))?.id;
      if (!id) return { versionId: null, total: 0, items: [] };
      const items = await client.query<unknown[]>("datasets.listItems", { id });
      return {
        versionId: id,
        total: items.length,
        offset,
        items: items.slice(offset, offset + limit),
      };
    },
    { readOnlyHint: true },
  );

  tool(
    "push_dataset_version",
    "Save a new immutable dataset version. mode='merge' starts from the latest version, replaces cases with the same externalId and appends new ones; mode='replace' uses exactly the cases given.",
    {
      datasetId: uuid,
      mode: z.enum(["merge", "replace"]).default("merge"),
      items: z
        .array(
          z.object({
            externalId: z.string().min(1).max(200),
            input: z.unknown(),
            expected: z.unknown().optional(),
            metadata: z.record(z.string(), z.unknown()).optional(),
          }),
        )
        .min(1)
        .max(10000),
    },
    async ({ datasetId, mode, items }) => {
      let next = items;
      if (mode === "merge") {
        const newest = latest(
          await client.query<Version[]>("datasets.listVersions", { datasetId }),
        );
        if (newest) {
          const current = await client.query<
            {
              externalId: string;
              input: unknown;
              expected: unknown;
              metadata: Record<string, unknown>;
            }[]
          >("datasets.listItems", { id: newest.id });
          const incoming = new Map(items.map((item) => [item.externalId, item]));
          const kept = current.map((item) => {
            const replacement = incoming.get(item.externalId);
            if (replacement) return replacement;
            return {
              externalId: item.externalId,
              input: item.input,
              ...(item.expected !== null && item.expected !== undefined
                ? { expected: item.expected }
                : {}),
              ...(item.metadata && Object.keys(item.metadata).length
                ? { metadata: item.metadata }
                : {}),
            };
          });
          const existing = new Set(current.map((item) => item.externalId));
          next = [...kept, ...items.filter((item) => !existing.has(item.externalId))];
        }
      }
      const version = await client.mutate<{ id: string; version: number }>(
        "datasets.createVersion",
        { datasetId, items: next },
      );
      return { ...version, cases: next.length };
    },
  );

  // ── evaluators ─────────────────────────────────────────────────────────────

  const kindConfigHelp =
    "Kinds: exact_match {caseSensitive?, trim?}; contains {value?, caseSensitive?}; keywords {values: string[], caseSensitive?} (score = share found); json_schema {schema}; llm_judge {prompt, model?, scale?: '0-1'|'0-100', timeoutMs?}; custom_http {endpoint, authEnv?, headers?, timeoutMs?}.";

  tool(
    "create_evaluator",
    "Create an evaluator (a named check). Give it a scoring rule with push_evaluator_version.",
    { name: z.string().min(2).max(80) },
    async (args) => client.mutate("evaluators.create", { projectId: await projectId(), ...args }),
  );

  tool(
    "push_evaluator_version",
    `Save a new immutable version of an evaluator with a kind and config. ${kindConfigHelp}`,
    { evaluatorId: uuid, kind: z.string(), config: z.record(z.string(), z.unknown()).default({}) },
    async (args) => client.mutate("evaluators.createVersion", args),
  );

  tool(
    "try_evaluator",
    `Run an evaluator config once on a sample output without saving it, to check the score it gives. ${kindConfigHelp}`,
    {
      evaluatorId: uuid,
      kind: z.string(),
      config: z.record(z.string(), z.unknown()).default({}),
      output: z.unknown(),
      expected: z.unknown().optional(),
      input: z.unknown().optional(),
    },
    async ({ evaluatorId, kind, config, output, expected, input }) =>
      client.mutate("evaluators.tryVersion", {
        evaluatorId,
        kind,
        config,
        sample: { input: input ?? null, expected: expected ?? null, output: output ?? null },
      }),
    { readOnlyHint: true },
  );

  // ── running ────────────────────────────────────────────────────────────────

  tool(
    "run_experiment",
    "Create and start an experiment: an agent version on a dataset version, scored by evaluator versions. Without evaluators, the latest version of every evaluator is used. Set waitSeconds to block until it finishes.",
    {
      name: z.string().min(2).max(80),
      datasetVersionId: uuid,
      agentVersionId: uuid,
      evaluators: z
        .array(
          z.object({ evaluatorVersionId: uuid, threshold: z.number().min(0).max(1).default(0.5) }),
        )
        .max(20)
        .optional()
        .describe("a case passes a check when its score is at least the threshold"),
      concurrency: z.number().int().min(1).max(1000).default(10),
      timeoutSeconds: z.number().int().min(1).max(600).default(30).describe("per case"),
      maxRetries: z.number().int().min(0).max(10).default(2),
      waitSeconds: z.number().int().min(0).max(900).default(0),
    },
    async ({ evaluators, concurrency, timeoutSeconds, waitSeconds, ...rest }) => {
      const pid = await projectId();
      let chosen = evaluators;
      if (!chosen) {
        const versions = await client.query<{ id: string; evaluatorId: string; version: number }[]>(
          "evaluators.listProjectVersions",
          { projectId: pid },
        );
        const newest = new Map<string, { id: string; version: number }>();
        for (const v of versions) {
          const current = newest.get(v.evaluatorId);
          if (!current || v.version > current.version) newest.set(v.evaluatorId, v);
        }
        chosen = [...newest.values()]
          .slice(0, 20)
          .map((v) => ({ evaluatorVersionId: v.id, threshold: 0.5 }));
      }
      return startRun(
        {
          projectId: pid,
          ...rest,
          evaluators: chosen,
          concurrencyLimit: concurrency,
          timeoutMs: timeoutSeconds * 1000,
        },
        waitSeconds,
      );
    },
  );

  tool(
    "rerun_experiment",
    "Run an existing experiment again with the same dataset version, evaluators, thresholds and limits, optionally swapping the agent or dataset version. The usual way to test a new agent version against a baseline; follow with compare_experiments.",
    {
      experimentId: uuid.describe("the run to copy"),
      agentVersionId: uuid.optional(),
      datasetVersionId: uuid.optional(),
      name: z.string().min(2).max(80).optional(),
      waitSeconds: z.number().int().min(0).max(900).default(0),
    },
    async ({ experimentId, agentVersionId, datasetVersionId, name, waitSeconds }) => {
      const source = await client.query<ExperimentDetail>("experiments.get", { id: experimentId });
      return startRun(
        {
          projectId: await projectId(),
          name: (name ?? `${source.name} (re-run)`).slice(0, 80),
          datasetVersionId: datasetVersionId ?? source.datasetVersionId,
          agentVersionId: agentVersionId ?? source.agentVersionId,
          evaluators: source.evaluators.map((e) => ({
            evaluatorVersionId: e.evaluatorVersionId,
            threshold: e.threshold,
          })),
          concurrencyLimit: source.concurrencyLimit,
          timeoutMs: source.timeoutMs,
          maxRetries: source.maxRetries,
        },
        waitSeconds,
      );
    },
  );

  tool(
    "wait_for_experiment",
    "Wait until an experiment finishes (or the time runs out) and return its progress and pass rate.",
    { experimentId: uuid, timeoutSeconds: z.number().int().min(1).max(900).default(300) },
    async ({ experimentId, timeoutSeconds }) => waitFor(experimentId, timeoutSeconds),
    { readOnlyHint: true },
  );

  tool(
    "cancel_experiment",
    "Stop a running experiment. Finished cases keep their results.",
    { experimentId: uuid },
    async ({ experimentId }) => client.mutate("experiments.cancel", { id: experimentId }),
    { destructiveHint: true },
  );

  tool(
    "retry_failed_cases",
    "Run the cases whose agent call failed again (timeouts, 5xx) in a finished experiment.",
    { experimentId: uuid },
    async ({ experimentId }) => client.mutate("experiments.retryFailed", { id: experimentId }),
  );

  // ── comparing ──────────────────────────────────────────────────────────────

  tool(
    "compare_experiments",
    "Compare candidate runs with a baseline run case by case. Returns a verdict (improved / regressed / inconclusive), pass-rate and score changes, per-evaluator changes, warnings, and the cases that regressed.",
    {
      baselineExperimentId: uuid,
      candidateExperimentIds: z.array(uuid).min(1).max(5),
      minScoreDelta: z
        .number()
        .min(0)
        .max(1)
        .default(0.05)
        .describe("smallest score change that counts"),
      minSampleSize: z
        .number()
        .int()
        .min(1)
        .default(20)
        .describe("fewer shared cases than this = inconclusive"),
    },
    async (args) => {
      const result = await client.query<{
        baseline: { id: string; name: string };
        candidates: {
          experiment: { id: string; name: string };
          verdict: string;
          deltas: unknown;
          summary: { tasks: unknown; costUsd: unknown; tokens: unknown };
          evaluators: {
            name: string;
            delta: unknown;
            improved: number;
            regressed: number;
            warning: string | null;
          }[];
          warnings: string[];
          tasks: {
            items: { externalId: string; verdict: string; baseline: unknown; candidate: unknown }[];
          };
        }[];
      }>("experiments.compare", { ...args, limit: 200 });
      return {
        baseline: { id: result.baseline.id, name: result.baseline.name },
        candidates: result.candidates.map((c) => ({
          experiment: { id: c.experiment.id, name: c.experiment.name },
          verdict: c.verdict,
          deltas: c.deltas,
          cases: c.summary.tasks,
          costUsd: c.summary.costUsd,
          tokens: c.summary.tokens,
          evaluators: c.evaluators.map((e) => ({
            name: e.name,
            delta: e.delta,
            improved: e.improved,
            regressed: e.regressed,
            warning: e.warning,
          })),
          warnings: c.warnings,
          regressedCases: c.tasks.items.filter((t) => t.verdict === "regressed").slice(0, 25),
          improvedCases: c.tasks.items.filter((t) => t.verdict === "improved").slice(0, 10),
        })),
      };
    },
    { readOnlyHint: true },
  );
}
