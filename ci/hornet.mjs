#!/usr/bin/env node
// Hornet command line: work with a project from scripts, CI or an AI agent using its API key.
// No dependencies; needs Node 18+ or Bun.
//
//   export HORNET_API_URL=https://api.example.com HORNET_API_KEY=hrnt_...
//   node ci/hornet.mjs overview
//
// Add --json to any command for machine-readable output.
// Exit codes: 0 ok, 1 compare found a regression, 2 usage or API error.

import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

const HELP = `Usage: hornet <command> [options]      (env: HORNET_API_URL, HORNET_API_KEY)

Commands:
  whoami                                   which project this key acts on
  overview                                 datasets, agents, evaluators (latest version ids) and recent runs
  experiments [--status s] [--query q]     list experiments, newest first
  create-agent <name>                      new agent (then push-agent)
  create-dataset <name>                    new dataset (then push-dataset)
  create-evaluator <name> --kind <kind> [--config <json or file>]
                                           new evaluator with its first version, e.g. --kind exact_match
  push-dataset <file> --dataset <id>       new dataset version from .json (array), .jsonl or .csv;
               [--replace]                 merges into the latest version unless --replace
  push-agent --agent <id> --endpoint <url> new agent version; --config <file.json> adds other settings
  run --dataset-version <id> --agent-version <id> [--name n] [--evaluator <versionId[:threshold]>]...
      [--wait]                             create and start an experiment (all evaluators if none given)
  rerun <experimentId> [--agent-version <id>] [--dataset-version <id>] [--name n] [--wait]
                                           same settings as an earlier run, optionally another version
  wait <experimentId> [--timeout minutes]  wait for an experiment to finish
  results <experimentId> [--failed] [--limit n]
                                           per-case results; --failed shows only failed checks
  compare <baselineId> <candidateId>...    case-by-case comparison; exits 1 on a regression

Options:
  --json                                   print JSON instead of text
  --timeout <minutes>                      for --wait and wait (default 30)
  --help`;

class UsageError extends Error {}
const TERMINAL = new Set(["completed", "failed", "cancelled"]);

function client(apiUrl, apiKey) {
  async function call(method, path, input) {
    const url = new URL(`${apiUrl}/trpc/${path}`);
    const init = { method, headers: { authorization: `Bearer ${apiKey}` } };
    if (method === "GET") {
      if (input !== undefined) url.searchParams.set("input", JSON.stringify(input));
    } else {
      init.headers["content-type"] = "application/json";
      init.body = JSON.stringify(input ?? {});
    }
    let response;
    try {
      response = await fetch(url, init);
    } catch (error) {
      throw new Error(`Couldn't reach ${apiUrl}: ${error.message}`);
    }
    const text = await response.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      throw new Error(`${path}: HTTP ${response.status} ${text.slice(0, 200)}`);
    }
    if (body.error)
      throw new Error(
        `${path}: ${body.error.data?.code ?? response.status}: ${body.error.message}`,
      );
    return body.result.data;
  }
  return { query: (p, i) => call("GET", p, i), mutate: (p, i) => call("POST", p, i) };
}

const latest = (versions) =>
  versions.reduce((best, v) => (!best || v.version > best.version ? v : best), null);
const pct = (n) => (n === null || n === undefined ? "—" : `${Math.round(n * 100)}%`);
const signed = (n, digits = 3) =>
  n === null || n === undefined ? "—" : `${n > 0 ? "+" : ""}${n.toFixed(digits)}`;

/** RFC 4180-ish CSV with a header row; cells that look like JSON become JSON. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const [header, ...body] = rows.filter((r) => r.some((c) => c.trim()));
  if (!header) return [];
  const value = (cell) => {
    const trimmed = cell.trim();
    if (!trimmed) return undefined;
    try {
      return JSON.parse(trimmed);
    } catch {
      return cell;
    }
  };
  return body.map((cells) => {
    const item = {};
    header.forEach((name, index) => {
      const v = value(cells[index] ?? "");
      if (v !== undefined) item[name.trim()] = name.trim() === "externalId" ? String(v) : v;
    });
    return item;
  });
}

export function readCases(file, text = readFileSync(file, "utf8")) {
  if (file.endsWith(".csv")) return parseCsv(text);
  if (file.endsWith(".jsonl") || file.endsWith(".ndjson")) {
    return text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line, index) => {
        try {
          return JSON.parse(line);
        } catch {
          throw new UsageError(`${file}: line ${index + 1} isn't valid JSON`);
        }
      });
  }
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed)) throw new UsageError(`${file}: expected a JSON array of cases`);
  return parsed;
}

async function waitFor(api, id, minutes, log) {
  const deadline = Date.now() + minutes * 60_000;
  let last = "";
  for (;;) {
    const p = await api.query("experiments.progress", { id });
    const done = Object.entries(p.counts)
      .filter(([s]) => ["succeeded", "failed", "cancelled", "skipped"].includes(s))
      .reduce((sum, [, n]) => sum + n, 0);
    const line = `${p.status} · ${done}/${p.total} cases · pass rate ${pct(p.passRate)}`;
    if (line !== last) log(line);
    last = line;
    if (TERMINAL.has(p.status)) return p;
    if (Date.now() > deadline)
      throw new Error(`Timed out after ${minutes} min; experiment ${id} is still ${p.status}`);
    await new Promise((r) => setTimeout(r, 3000));
  }
}

async function main(
  argv = process.argv.slice(2),
  env = process.env,
  out = console.log,
  err = console.error,
) {
  const { values: o, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      json: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
      dataset: { type: "string" },
      replace: { type: "boolean", default: false },
      agent: { type: "string" },
      endpoint: { type: "string" },
      config: { type: "string" },
      kind: { type: "string" },
      "dataset-version": { type: "string" },
      "agent-version": { type: "string" },
      name: { type: "string" },
      evaluator: { type: "string", multiple: true },
      wait: { type: "boolean", default: false },
      timeout: { type: "string", default: "30" },
      status: { type: "string" },
      query: { type: "string" },
      failed: { type: "boolean", default: false },
      limit: { type: "string", default: "20" },
    },
  });
  const [command, ...args] = positionals;
  if (o.help || !command) {
    out(HELP);
    return 0;
  }
  const apiUrl = env.HORNET_API_URL?.replace(/\/$/, "");
  const apiKey = env.HORNET_API_KEY;
  if (!apiUrl || !apiKey) throw new UsageError("Set HORNET_API_URL and HORNET_API_KEY");
  const api = client(apiUrl, apiKey);
  const print = (json, text) => out(o.json ? JSON.stringify(json, null, 2) : text());
  // progress goes to stderr so --json output stays parseable
  const log = o.json ? () => {} : (line) => err(line);
  const need = (value, flag) => {
    if (!value) throw new UsageError(`${command} needs ${flag}`);
    return value;
  };
  const me = () => api.query("apiKeys.whoami");

  switch (command) {
    case "whoami": {
      const w = await me();
      print(w, () => `${w.project.name} (${w.project.id}) · key "${w.keyName}"`);
      return 0;
    }
    case "overview": {
      const { project } = await me();
      const [datasets, agents, evals, runs] = await Promise.all([
        api.query("datasets.list", { projectId: project.id }),
        api.query("agents.list", { projectId: project.id }),
        api.query("evaluators.listProjectVersions", { projectId: project.id }),
        api.query("experiments.search", { projectId: project.id, limit: 10 }),
      ]);
      const withLatest = (items, path, key) =>
        Promise.all(
          items.map(async (i) => ({
            id: i.id,
            name: i.name,
            latest: latest(await api.query(path, { [key]: i.id })),
          })),
        );
      const ds = await withLatest(datasets, "datasets.listVersions", "datasetId");
      const ag = await withLatest(agents, "agents.listVersions", "agentId");
      const byEvaluator = new Map();
      for (const v of evals)
        if ((byEvaluator.get(v.evaluatorId)?.version ?? 0) < v.version)
          byEvaluator.set(v.evaluatorId, v);
      const ev = [...byEvaluator.values()];
      print(
        { project, datasets: ds, agents: ag, evaluators: ev, recentExperiments: runs.items },
        () =>
          [
            `${project.name} (${project.id})`,
            "",
            "Datasets",
            ...ds.map(
              (d) =>
                `  ${d.name}  ${d.latest ? `v${d.latest.version} ${d.latest.id}` : "no versions"}`,
            ),
            "Agents",
            ...ag.map(
              (a) =>
                `  ${a.name}  ${a.latest ? `v${a.latest.version} ${a.latest.id}` : "no versions"}`,
            ),
            "Evaluators (latest version)",
            ...ev.map((e) => `  ${e.evaluatorName}  v${e.version} ${e.kind} ${e.id}`),
            "Recent experiments",
            ...runs.items.map(
              (e) =>
                `  ${e.id}  ${e.status.padEnd(9)} ${pct(e.summary?.passRate).padStart(4)}  ${e.name}`,
            ),
          ].join("\n"),
      );
      return 0;
    }
    case "experiments": {
      const { project } = await me();
      const page = await api.query("experiments.search", {
        projectId: project.id,
        limit: Number(o.limit),
        ...(o.status ? { status: o.status } : {}),
        ...(o.query ? { query: o.query } : {}),
      });
      print(
        page,
        () =>
          page.items
            .map(
              (e) =>
                `${e.id}  ${e.status.padEnd(9)} ${pct(e.summary?.passRate).padStart(4)}  ${e.name}`,
            )
            .join("\n") || "No experiments.",
      );
      return 0;
    }
    case "create-agent":
    case "create-dataset": {
      const { project } = await me();
      const name = need(args[0], "a name");
      const created = await api.mutate(
        command === "create-agent" ? "agents.create" : "datasets.create",
        {
          projectId: project.id,
          name,
        },
      );
      print(created, () => `Created ${command.slice(7)} "${created.name}" (${created.id})`);
      return 0;
    }
    case "create-evaluator": {
      const { project } = await me();
      const name = need(args[0], "a name");
      const kind = need(o.kind, "--kind <kind>");
      const raw = o.config?.trim();
      const config = !raw
        ? {}
        : raw.startsWith("{")
          ? JSON.parse(raw)
          : JSON.parse(readFileSync(raw, "utf8"));
      const evaluator = await api.mutate("evaluators.create", { projectId: project.id, name });
      const version = await api.mutate("evaluators.createVersion", {
        evaluatorId: evaluator.id,
        kind,
        config,
      });
      print(
        { evaluator, version },
        () => `Created evaluator "${name}" v1 ${kind} (version id ${version.id})`,
      );
      return 0;
    }
    case "push-dataset": {
      const file = need(args[0], "a file");
      const datasetId = need(o.dataset, "--dataset <id>");
      let items = readCases(file);
      if (items.length === 0) throw new UsageError(`${file} has no cases`);
      if (!o.replace) {
        const newest = latest(await api.query("datasets.listVersions", { datasetId }));
        if (newest) {
          const current = await api.query("datasets.listItems", { id: newest.id });
          const incoming = new Map(items.map((i) => [String(i.externalId), i]));
          const kept = current.map(
            (i) =>
              incoming.get(i.externalId) ?? {
                externalId: i.externalId,
                input: i.input,
                ...(i.expected != null ? { expected: i.expected } : {}),
                ...(i.metadata && Object.keys(i.metadata).length ? { metadata: i.metadata } : {}),
              },
          );
          const existing = new Set(current.map((i) => i.externalId));
          items = [...kept, ...items.filter((i) => !existing.has(String(i.externalId)))];
        }
      }
      const version = await api.mutate("datasets.createVersion", { datasetId, items });
      print(
        { ...version, cases: items.length },
        () => `Created dataset v${version.version} (${version.id}) with ${items.length} cases`,
      );
      return 0;
    }
    case "push-agent": {
      const agentId = need(o.agent, "--agent <id>");
      const extra = o.config ? JSON.parse(readFileSync(o.config, "utf8")) : {};
      const config = { ...extra, ...(o.endpoint ? { endpoint: o.endpoint } : {}) };
      need(config.endpoint, "--endpoint <url> (or an endpoint in --config)");
      const version = await api.mutate("agents.createVersion", { agentId, config });
      print(version, () => `Created agent v${version.version} (${version.id})`);
      return 0;
    }
    case "run":
    case "rerun": {
      const { project } = await me();
      let input;
      if (command === "rerun") {
        const source = await api.query("experiments.get", {
          id: need(args[0], "an experiment id"),
        });
        input = {
          projectId: project.id,
          name: (o.name ?? `${source.name} (re-run)`).slice(0, 80),
          datasetVersionId: o["dataset-version"] ?? source.datasetVersionId,
          agentVersionId: o["agent-version"] ?? source.agentVersionId,
          evaluators: source.evaluators.map((e) => ({
            evaluatorVersionId: e.evaluatorVersionId,
            threshold: e.threshold,
          })),
          concurrencyLimit: source.concurrencyLimit,
          timeoutMs: source.timeoutMs,
          maxRetries: source.maxRetries,
        };
      } else {
        let evaluators = (o.evaluator ?? []).map((spec) => {
          const [evaluatorVersionId, threshold] = spec.split(":");
          return {
            evaluatorVersionId,
            threshold: threshold === undefined ? 0.5 : Number(threshold),
          };
        });
        if (evaluators.length === 0) {
          const byEvaluator = new Map();
          for (const v of await api.query("evaluators.listProjectVersions", {
            projectId: project.id,
          })) {
            if ((byEvaluator.get(v.evaluatorId)?.version ?? 0) < v.version)
              byEvaluator.set(v.evaluatorId, v);
          }
          evaluators = [...byEvaluator.values()].map((v) => ({
            evaluatorVersionId: v.id,
            threshold: 0.5,
          }));
        }
        input = {
          projectId: project.id,
          name: o.name ?? `cli ${new Date().toISOString().slice(0, 16).replace("T", " ")}`,
          datasetVersionId: need(o["dataset-version"], "--dataset-version <id>"),
          agentVersionId: need(o["agent-version"], "--agent-version <id>"),
          evaluators,
        };
      }
      const created = await api.mutate("experiments.create", input);
      await api.mutate("experiments.start", { id: created.id });
      log(`Started ${created.name} (${created.id})`);
      const progress = o.wait
        ? await waitFor(api, created.id, Number(o.timeout), log)
        : await api.query("experiments.progress", { id: created.id });
      print({ experimentId: created.id, name: created.name, ...progress }, () =>
        o.wait ? `Finished: ${progress.status}, pass rate ${pct(progress.passRate)}` : created.id,
      );
      return 0;
    }
    case "wait": {
      const p = await waitFor(api, need(args[0], "an experiment id"), Number(o.timeout), log);
      print(p, () => `${p.status}, pass rate ${pct(p.passRate)}`);
      return 0;
    }
    case "results": {
      const experimentId = need(args[0], "an experiment id");
      const page = await api.query("experiments.results", {
        experimentId,
        limit: Number(o.limit),
        ...(o.failed ? { failedOnly: true } : {}),
      });
      print(
        page,
        () =>
          page.items
            .map((t) =>
              [
                `${t.externalId}  ${t.status === "failed" ? "agent error" : t.passed === null ? "not scored" : t.passed ? "passed" : "FAILED"}`,
                ...t.results.map(
                  (r) =>
                    `    ${r.passed ? "✓" : "✗"} ${r.kind} ${r.score === null ? "—" : r.score.toFixed(2)}  ${r.reason ?? ""}`,
                ),
              ].join("\n"),
            )
            .join("\n") || "No results.",
      );
      return 0;
    }
    case "compare": {
      const [baselineExperimentId, ...candidateExperimentIds] = args;
      need(baselineExperimentId, "a baseline id");
      need(candidateExperimentIds[0], "at least one candidate id");
      const result = await api.query("experiments.compare", {
        baselineExperimentId,
        candidateExperimentIds,
        limit: 200,
      });
      print(result, () =>
        result.candidates
          .map((c) => {
            const t = c.summary.tasks;
            const regressed = c.tasks.items
              .filter((x) => x.verdict === "regressed")
              .map((x) => x.externalId);
            return [
              `${c.experiment.name}: ${c.verdict.toUpperCase()} vs ${result.baseline.name}`,
              `  pass rate ${signed(c.deltas.passRate * 100, 1)} pts · mean score ${signed(c.deltas.meanScore)}`,
              `  ${t.improved} improved · ${t.regressed} regressed · ${t.unchanged} unchanged of ${t.compared}`,
              ...c.warnings.map((w) => `  ! ${w.replaceAll("_", " ")}`),
              ...(regressed.length
                ? [
                    `  regressed: ${regressed.slice(0, 20).join(", ")}${regressed.length > 20 ? " …" : ""}`,
                  ]
                : []),
            ].join("\n");
          })
          .join("\n\n"),
      );
      return result.candidates.some((c) => c.verdict === "regressed") ? 1 : 0;
    }
    default:
      throw new UsageError(`Unknown command "${command}". Run with --help.`);
  }
}

export { main };

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("/hornet.mjs")) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.error(error instanceof UsageError ? `${error.message}\n\n${HELP}` : error.message);
      process.exit(2);
    },
  );
}
