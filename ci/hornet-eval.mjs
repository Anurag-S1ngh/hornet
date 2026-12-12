#!/usr/bin/env node
// Runs a Hornet evaluation from CI and fails the build when the agent regresses.
//
// It copies a completed baseline experiment (same dataset version, evaluators, thresholds, and
// run limits), runs it against a candidate agent version, waits for it to finish, compares the
// two, and exits non-zero on a regression. No dependencies; needs Node 18+ or Bun.
//
//   HORNET_API_URL=https://api.example.com HORNET_API_KEY=hrnt_... \
//     node hornet-eval.mjs --baseline <experiment-id> --agent-config agent.json
//
// Exit codes: 0 improved or inconclusive, 1 regressed, 2 usage or run error.

import { appendFileSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";

const HELP = `Usage: hornet-eval --baseline <experiment-id> (--agent-config <file> | --agent-version <id>) [options]

Required environment:
  HORNET_API_URL           API base URL, e.g. https://api.example.com
  HORNET_API_KEY           project API key (hrnt_...)

Options:
  --baseline <id>          completed experiment to copy settings from and compare against
  --agent-config <file>    JSON config for a new version of the baseline's agent
  --agent-version <id>     existing agent version to evaluate instead
  --name <name>            candidate experiment name (default: "ci <commit>")
  --timeout <minutes>      how long to wait for the run (default: 30)
  --min-score-delta <n>    smallest mean-score change that counts (default: 0.05)
  --min-sample-size <n>    tasks needed for a confident verdict (default: 20)
  --fail-on-inconclusive   also fail when the verdict is inconclusive
  --help`;

const TERMINAL = ["completed", "failed", "cancelled"];

class UsageError extends Error {}

function parse() {
  const { values } = parseArgs({
    options: {
      baseline: { type: "string" },
      "agent-config": { type: "string" },
      "agent-version": { type: "string" },
      name: { type: "string" },
      timeout: { type: "string", default: "30" },
      "min-score-delta": { type: "string" },
      "min-sample-size": { type: "string" },
      "fail-on-inconclusive": { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });

  if (values.help) {
    console.log(HELP);
    process.exit(0);
  }

  const apiUrl = process.env.HORNET_API_URL?.replace(/\/$/, "");
  const apiKey = process.env.HORNET_API_KEY;
  if (!apiUrl || !apiKey) throw new UsageError("Set HORNET_API_URL and HORNET_API_KEY");
  if (!values.baseline) throw new UsageError("--baseline is required");
  if (!values["agent-config"] === !values["agent-version"]) {
    throw new UsageError("Pass exactly one of --agent-config or --agent-version");
  }

  const number = (flag) => {
    if (values[flag] === undefined) return undefined;
    const n = Number(values[flag]);
    if (!Number.isFinite(n)) throw new UsageError(`--${flag} must be a number`);
    return n;
  };

  const commit = (process.env.GITHUB_SHA ?? process.env.CI_COMMIT_SHA ?? "").slice(0, 7);
  return {
    apiUrl,
    apiKey,
    baseline: values.baseline,
    agentConfig: values["agent-config"],
    agentVersion: values["agent-version"],
    name: values.name ?? (commit ? `ci ${commit}` : `ci ${new Date().toISOString()}`),
    timeoutMs: number("timeout") * 60_000,
    minScoreDelta: number("min-score-delta"),
    minSampleSize: number("min-sample-size"),
    failOnInconclusive: values["fail-on-inconclusive"],
  };
}

function client({ apiUrl, apiKey }) {
  async function call(method, path, input) {
    const url = new URL(`${apiUrl}/trpc/${path}`);
    const init = { method, headers: { authorization: `Bearer ${apiKey}` } };
    if (method === "GET") {
      if (input !== undefined) url.searchParams.set("input", JSON.stringify(input));
    } else {
      init.headers["content-type"] = "application/json";
      init.body = JSON.stringify(input ?? {});
    }

    const response = await fetch(url, init);
    const text = await response.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      throw new Error(`${path}: HTTP ${response.status} ${text.slice(0, 200)}`);
    }
    if (body.error) {
      const code = body.error.data?.code ?? response.status;
      throw new Error(`${path}: ${code}: ${body.error.message}`);
    }
    return body.result.data;
  }

  return {
    query: (path, input) => call("GET", path, input),
    mutate: (path, input) => call("POST", path, input),
  };
}

const pct = (n) => (n === null || n === undefined ? "—" : `${(n * 100).toFixed(1)}%`);
const signed = (n, f = (x) => x.toFixed(3)) =>
  n === null || n === undefined ? "—" : `${n > 0 ? "+" : ""}${f(n)}`;

function report(comparison, baseline, candidate, apiUrl) {
  const c = comparison.candidates[0];
  const t = c.summary.tasks;
  const lines = [
    `## Hornet evaluation: ${c.verdict.toUpperCase()}`,
    "",
    `Candidate **${candidate.name}** (agent v${c.experiment.agentVersion.version}) vs baseline **${baseline.name}** (agent v${comparison.baseline.agentVersion.version}), dataset v${c.experiment.datasetVersion.version}.`,
    "",
    `| | Change |`,
    `|---|---|`,
    `| Pass rate | ${signed(c.deltas.passRate, (x) => `${(x * 100).toFixed(1)} pts`)} |`,
    `| Mean score | ${signed(c.deltas.meanScore)} |`,
    `| Tasks | ${t.improved} improved, ${t.regressed} regressed, ${t.unchanged} unchanged, ${t.missing} missing |`,
    "",
  ];

  if (c.evaluators.length) {
    lines.push(
      "| Evaluator | Baseline pass | Candidate pass | Δ mean score |",
      "|---|---|---|---|",
    );
    for (const e of c.evaluators) {
      lines.push(
        `| ${e.name} (${e.kind}) | ${pct(e.baseline.passRate)} | ${pct(e.candidate.passRate)} | ${signed(e.delta.meanScore)} |`,
      );
    }
    lines.push("");
  }

  const regressed = c.tasks.items.filter((task) => task.verdict === "regressed").slice(0, 10);
  if (regressed.length) {
    lines.push("Regressed tasks:", ...regressed.map((task) => `- \`${task.externalId}\``), "");
  }
  for (const warning of c.warnings) lines.push(`> ${warning}`);
  lines.push(`Candidate experiment id: \`${candidate.id}\` (${apiUrl})`);
  return lines.join("\n");
}

async function main() {
  const opts = parse();
  const api = client(opts);

  const baseline = await api.query("experiments.get", { id: opts.baseline });
  if (baseline.status !== "completed") {
    throw new UsageError(`Baseline must be completed; it is ${baseline.status}`);
  }

  let agentVersionId = opts.agentVersion;
  if (opts.agentConfig) {
    const config = JSON.parse(readFileSync(opts.agentConfig, "utf8"));
    const summary = (
      await api.query("experiments.comparable", { projectId: baseline.projectId })
    ).find((e) => e.id === baseline.id);
    if (!summary) throw new Error("Could not resolve the baseline's agent");
    const version = await api.mutate("agents.createVersion", {
      agentId: summary.agentVersion.agentId,
      config,
    });
    agentVersionId = version.id;
    console.log(`Created ${summary.agentVersion.agentName} v${version.version}`);
  }

  const candidate = await api.mutate("experiments.create", {
    projectId: baseline.projectId,
    name: opts.name,
    datasetVersionId: baseline.datasetVersionId,
    agentVersionId,
    concurrencyLimit: baseline.concurrencyLimit,
    timeoutMs: baseline.timeoutMs,
    maxRetries: baseline.maxRetries,
    evaluators: baseline.evaluators.map((e, position) => ({
      evaluatorVersionId: e.evaluatorVersionId,
      threshold: e.threshold,
      position,
    })),
  });
  await api.mutate("experiments.start", { id: candidate.id });
  console.log(`Started "${candidate.name}" (${candidate.id})`);

  const deadline = Date.now() + opts.timeoutMs;
  let progress;
  for (;;) {
    progress = await api.query("experiments.progress", { id: candidate.id });
    const done = progress.counts.succeeded + progress.counts.failed + progress.counts.skipped;
    console.log(`  ${progress.status}: ${done}/${progress.total} tasks finished`);
    if (TERMINAL.includes(progress.status)) break;
    if (Date.now() > deadline) {
      await api.mutate("experiments.cancel", { id: candidate.id }).catch(() => {});
      throw new Error(`Timed out after ${opts.timeoutMs / 60_000} minutes; cancelled the run`);
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }

  if (progress.status === "cancelled") throw new Error("The candidate run was cancelled");
  if (progress.counts.failed > 0) {
    console.log(`  ${progress.counts.failed} task(s) failed; they count against the candidate`);
  }

  const comparison = await api.query("experiments.compare", {
    baselineExperimentId: baseline.id,
    candidateExperimentIds: [candidate.id],
    ...(opts.minScoreDelta !== undefined && { minScoreDelta: opts.minScoreDelta }),
    ...(opts.minSampleSize !== undefined && { minSampleSize: opts.minSampleSize }),
    limit: 200,
  });

  const markdown = report(comparison, baseline, candidate, opts.apiUrl);
  console.log(`\n${markdown}`);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);

  const verdict = comparison.candidates[0].verdict;
  if (verdict === "regressed") return 1;
  if (verdict === "inconclusive" && opts.failOnInconclusive) return 1;
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(
      error instanceof UsageError ? `${error.message}\n\n${HELP}` : `Error: ${error.message}`,
    );
    process.exit(2);
  },
);
