import { TRPCError } from "@trpc/server";
import { desc, eq, inArray, sql } from "drizzle-orm";
import {
  agentsTable,
  agentVersionsTable,
  datasetVersionsTable,
  experimentsTable,
} from "@hornet/db/schema";
import type { Database } from "@hornet/db";
import { requireProjectRole } from "../../lib/project-access";
import type { Context } from "../../trpc/context";
import type { CompareExperimentsInput } from "./comparison.schema";
import { classifyScore, durationStats, experimentVerdict, sumIfComplete } from "./pairing";

const TERMINAL = ["completed", "failed", "cancelled"] as const;

type ExperimentSummary = {
  id: string;
  name: string;
  status: (typeof TERMINAL)[number];
  datasetVersionId: string;
  agentVersionId: string;
  completedAt: string | null;
  agentVersion: { id: string; version: number; agentId: string; agentName: string };
  datasetVersion: { id: string; version: number };
};

type TaskRow = {
  external_id: string;
  position: number;
  base_passed: boolean | null;
  cand_passed: boolean | null;
  base_score: number | null;
  cand_score: number | null;
  base_ms: number | null;
  cand_ms: number | null;
  base_usage: unknown;
  cand_usage: unknown;
};

type EvaluatorRow = {
  evaluator_id: string;
  name: string;
  base_kind: string;
  scored: number;
  base_scored: number;
  cand_scored: number;
  base_passed: number;
  cand_passed: number;
  base_mean: number | null;
  cand_mean: number | null;
  improved: number;
  regressed: number;
  unchanged: number;
  version_changed: boolean;
  kind_changed: boolean;
};

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

async function loadExperiments(db: Database, ids: string[]) {
  return db
    .select({
      id: experimentsTable.id,
      name: experimentsTable.name,
      status: experimentsTable.status,
      projectId: experimentsTable.projectId,
      datasetVersionId: experimentsTable.datasetVersionId,
      agentVersionId: experimentsTable.agentVersionId,
      completedAt: experimentsTable.completedAt,
      agentVersionNumber: agentVersionsTable.version,
      agentId: agentsTable.id,
      agentName: agentsTable.name,
      datasetVersionNumber: datasetVersionsTable.version,
    })
    .from(experimentsTable)
    .innerJoin(agentVersionsTable, eq(agentVersionsTable.id, experimentsTable.agentVersionId))
    .innerJoin(agentsTable, eq(agentsTable.id, agentVersionsTable.agentId))
    .innerJoin(datasetVersionsTable, eq(datasetVersionsTable.id, experimentsTable.datasetVersionId))
    .where(inArray(experimentsTable.id, ids));
}

function summaryOf(row: Awaited<ReturnType<typeof loadExperiments>>[number]): ExperimentSummary {
  return {
    id: row.id,
    name: row.name,
    status: row.status as ExperimentSummary["status"],
    datasetVersionId: row.datasetVersionId,
    agentVersionId: row.agentVersionId,
    completedAt: row.completedAt?.toISOString() ?? null,
    agentVersion: {
      id: row.agentVersionId,
      version: row.agentVersionNumber,
      agentId: row.agentId,
      agentName: row.agentName,
    },
    datasetVersion: {
      id: row.datasetVersionId,
      version: row.datasetVersionNumber,
    },
  };
}

function numericField(usage: unknown, keys: string[]): number | null {
  if (typeof usage !== "object" || usage === null) {
    return null;
  }
  const record = usage as Record<string, unknown>;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
  }
  return null;
}

const costOf = (usage: unknown) => numericField(usage, ["costUsd"]);
const tokensOf = (usage: unknown) => numericField(usage, ["total_tokens", "totalTokens"]);

function mean(values: number[]) {
  return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

async function loadPairedTasks(db: Database, baselineId: string, candidateId: string) {
  return rowsOf(
    await db.execute(sql`
    with base_tasks as (
      select di.external_id, di.position, t.id as task_id, t.usage,
             (extract(epoch from (t.finished_at - t.started_at)) * 1000)::float8 as duration_ms
      from evaluation_tasks t
      join dataset_items di on di.id = t.dataset_item_id
      where t.experiment_id = ${baselineId}::uuid
    ),
    cand_tasks as (
      select di.external_id, di.position, t.id as task_id, t.usage,
             (extract(epoch from (t.finished_at - t.started_at)) * 1000)::float8 as duration_ms
      from evaluation_tasks t
      join dataset_items di on di.id = t.dataset_item_id
      where t.experiment_id = ${candidateId}::uuid
    )
    select b.external_id, b.position,
           (select bool_and(r.passed) from evaluator_results r
             where r.task_id = b.task_id and r.status = 'succeeded') as base_passed,
           (select bool_and(r.passed) from evaluator_results r
             where r.task_id = c.task_id and r.status = 'succeeded') as cand_passed,
           (select avg(r.score)::float8 from evaluator_results r
             where r.task_id = b.task_id and r.status = 'succeeded') as base_score,
           (select avg(r.score)::float8 from evaluator_results r
             where r.task_id = c.task_id and r.status = 'succeeded') as cand_score,
           b.duration_ms as base_ms, c.duration_ms as cand_ms,
           b.usage as base_usage, c.usage as cand_usage
    from base_tasks b
    join cand_tasks c on c.external_id = b.external_id
    order by b.position
  `),
  ) as unknown as TaskRow[];
}

async function loadMissingCounts(db: Database, baselineId: string, candidateId: string) {
  const [row] = rowsOf(
    await db.execute(sql`
    with base_tasks as (
      select di.external_id from evaluation_tasks t
      join dataset_items di on di.id = t.dataset_item_id
      where t.experiment_id = ${baselineId}::uuid
    ),
    cand_tasks as (
      select di.external_id from evaluation_tasks t
      join dataset_items di on di.id = t.dataset_item_id
      where t.experiment_id = ${candidateId}::uuid
    )
    select
      (select count(*) from base_tasks b
        where not exists (select 1 from cand_tasks c where c.external_id = b.external_id))::int as base_missing,
      (select count(*) from cand_tasks c
        where not exists (select 1 from base_tasks b where b.external_id = c.external_id))::int as cand_missing
  `),
  );

  return Number(row?.base_missing ?? 0) + Number(row?.cand_missing ?? 0);
}

async function loadEvaluatorComparison(
  db: Database,
  baselineId: string,
  candidateId: string,
  minScoreDelta: number,
) {
  return rowsOf(
    await db.execute(sql`
    with base as (
      select di.external_id, ev.evaluator_id, ev.id as version_id, ev.kind,
             r.score, r.passed, r.status
      from evaluator_results r
      join evaluation_tasks t on t.id = r.task_id
      join dataset_items di on di.id = t.dataset_item_id
      join evaluator_versions ev on ev.id = r.evaluator_version_id
      where t.experiment_id = ${baselineId}::uuid
    ),
    cand as (
      select di.external_id, ev.evaluator_id, ev.id as version_id, ev.kind,
             r.score, r.passed, r.status
      from evaluator_results r
      join evaluation_tasks t on t.id = r.task_id
      join dataset_items di on di.id = t.dataset_item_id
      join evaluator_versions ev on ev.id = r.evaluator_version_id
      where t.experiment_id = ${candidateId}::uuid
    ),
    paired as (
      select b.evaluator_id,
             b.version_id as base_version, c.version_id as cand_version,
             b.kind as base_kind, c.kind as cand_kind,
             b.status as base_status, c.status as cand_status,
             b.passed as base_passed, c.passed as cand_passed,
             b.score as base_score, c.score as cand_score,
             case
               when b.status <> 'succeeded' or c.status <> 'succeeded' then 'unscored'
               when b.passed = false and c.passed = true then 'improved'
               when b.passed = true and c.passed = false then 'regressed'
               when b.score is null or c.score is null then 'unchanged'
               when c.score - b.score >= (${minScoreDelta}::float8) then 'improved'
               when c.score - b.score <= -(${minScoreDelta}::float8) then 'regressed'
               else 'unchanged'
             end as verdict
      from base b
      join cand c on c.external_id = b.external_id and c.evaluator_id = b.evaluator_id
    )
    select p.evaluator_id, e.name, max(p.base_kind) as base_kind,
           count(*) filter (where p.verdict <> 'unscored')::int as scored,
           count(*) filter (where p.base_status = 'succeeded')::int as base_scored,
           count(*) filter (where p.cand_status = 'succeeded')::int as cand_scored,
           count(*) filter (where p.base_passed)::int as base_passed,
           count(*) filter (where p.cand_passed)::int as cand_passed,
           avg(p.base_score) filter (where p.base_status = 'succeeded')::float8 as base_mean,
           avg(p.cand_score) filter (where p.cand_status = 'succeeded')::float8 as cand_mean,
           count(*) filter (where p.verdict = 'improved')::int as improved,
           count(*) filter (where p.verdict = 'regressed')::int as regressed,
           count(*) filter (where p.verdict = 'unchanged')::int as unchanged,
           bool_or(p.base_version <> p.cand_version) as version_changed,
           bool_or(p.base_kind <> p.cand_kind) as kind_changed
    from paired p
    join evaluators e on e.id = p.evaluator_id
    group by p.evaluator_id, e.name
    order by e.name
  `),
  ) as unknown as EvaluatorRow[];
}

async function loadEvaluatorPresence(db: Database, baselineId: string, candidateId: string) {
  const rows = rowsOf(
    await db.execute(sql`
    select t.experiment_id, ev.evaluator_id, e.name
    from evaluator_results r
    join evaluation_tasks t on t.id = r.task_id
    join evaluator_versions ev on ev.id = r.evaluator_version_id
    join evaluators e on e.id = ev.evaluator_id
    where t.experiment_id in (${baselineId}::uuid, ${candidateId}::uuid)
    group by t.experiment_id, ev.evaluator_id, e.name
  `),
  );

  const baseline = new Map<string, string>();
  const candidate = new Map<string, string>();
  for (const row of rows) {
    const target = String(row.experiment_id) === baselineId ? baseline : candidate;
    target.set(String(row.evaluator_id), String(row.name));
  }
  return { baseline, candidate };
}

async function compareCandidate(
  db: Database,
  baseline: ExperimentSummary,
  candidate: ExperimentSummary,
  input: CompareExperimentsInput,
) {
  const [tasks, missing, evaluatorRows, presence] = await Promise.all([
    loadPairedTasks(db, baseline.id, candidate.id),
    loadMissingCounts(db, baseline.id, candidate.id),
    loadEvaluatorComparison(db, baseline.id, candidate.id, input.minScoreDelta),
    loadEvaluatorPresence(db, baseline.id, candidate.id),
  ]);

  let improved = 0;
  let regressed = 0;
  let unchanged = 0;
  const baseDurations: number[] = [];
  const candDurations: number[] = [];
  const baseCosts: (number | null)[] = [];
  const candCosts: (number | null)[] = [];
  const baseTokens: (number | null)[] = [];
  const candTokens: (number | null)[] = [];

  const classified = tasks.map((task) => {
    const verdict = classifyScore({
      baselinePassed: task.base_passed,
      candidatePassed: task.cand_passed,
      baselineScore: task.base_score,
      candidateScore: task.cand_score,
      minScoreDelta: input.minScoreDelta,
    });

    if (verdict === "improved") improved += 1;
    else if (verdict === "regressed") regressed += 1;
    else unchanged += 1;

    if (task.base_ms !== null) baseDurations.push(Number(task.base_ms));
    if (task.cand_ms !== null) candDurations.push(Number(task.cand_ms));
    baseCosts.push(costOf(task.base_usage));
    candCosts.push(costOf(task.cand_usage));
    baseTokens.push(tokensOf(task.base_usage));
    candTokens.push(tokensOf(task.cand_usage));

    return { task, verdict };
  });

  const baseScored = tasks.filter((task) => task.base_passed !== null);
  const candScored = tasks.filter((task) => task.cand_passed !== null);
  const basePassedCount = baseScored.filter((task) => task.base_passed === true).length;
  const candPassedCount = candScored.filter((task) => task.cand_passed === true).length;
  const basePassRate = baseScored.length > 0 ? basePassedCount / baseScored.length : 0;
  const candPassRate = candScored.length > 0 ? candPassedCount / candScored.length : 0;

  const baseMean = mean(
    tasks.map((task) => task.base_score).filter((score): score is number => score !== null),
  );
  const candMean = mean(
    tasks.map((task) => task.cand_score).filter((score): score is number => score !== null),
  );

  const baseStats = durationStats(baseDurations);
  const candStats = durationStats(candDurations);
  const baseCost = sumIfComplete(baseCosts);
  const candCost = sumIfComplete(candCosts);
  const baseTokenSum = sumIfComplete(baseTokens);
  const candTokenSum = sumIfComplete(candTokens);

  const evaluators = evaluatorRows.map((row) => {
    const baseMeanScore = row.base_mean === null ? null : Number(row.base_mean);
    const candMeanScore = row.cand_mean === null ? null : Number(row.cand_mean);
    const baseScoredCount = Number(row.base_scored);
    const candScoredCount = Number(row.cand_scored);

    return {
      evaluatorId: String(row.evaluator_id),
      name: String(row.name),
      kind: String(row.base_kind),
      baseline: {
        meanScore: baseMeanScore,
        passRate: baseScoredCount > 0 ? Number(row.base_passed) / baseScoredCount : null,
        scored: baseScoredCount,
      },
      candidate: {
        meanScore: candMeanScore,
        passRate: candScoredCount > 0 ? Number(row.cand_passed) / candScoredCount : null,
        scored: candScoredCount,
      },
      delta: {
        meanScore:
          baseMeanScore !== null && candMeanScore !== null ? candMeanScore - baseMeanScore : null,
        passRate:
          baseScoredCount > 0 && candScoredCount > 0
            ? Number(row.cand_passed) / candScoredCount - Number(row.base_passed) / baseScoredCount
            : null,
      },
      improved: Number(row.improved),
      regressed: Number(row.regressed),
      unchanged: Number(row.unchanged),
      warning: row.kind_changed
        ? ("kind_changed" as const)
        : row.version_changed
          ? ("version_changed" as const)
          : null,
    };
  });

  const evaluatorMeanDeltas = evaluators
    .map((evaluator) => evaluator.delta.meanScore)
    .filter((delta): delta is number => delta !== null);

  const passRateDelta = candPassRate - basePassRate;
  const meanScoreDelta = (candMean ?? 0) - (baseMean ?? 0);
  const verdict = experimentVerdict({
    compared: tasks.length,
    minSampleSize: input.minSampleSize,
    passRateDelta,
    evaluatorMeanDeltas,
    minScoreDelta: input.minScoreDelta,
  });

  const warnings: string[] = [];
  if (baseline.datasetVersionId !== candidate.datasetVersionId) {
    warnings.push("dataset_version_differs");
  }
  if (tasks.length < input.minSampleSize) {
    warnings.push("sample_below_minimum");
  }
  if (missing > 0) {
    warnings.push("tasks_missing");
  }
  for (const [id, name] of presence.baseline) {
    if (!presence.candidate.has(id)) {
      warnings.push(`evaluator_missing_in_candidate:${name}`);
    }
  }
  for (const [id, name] of presence.candidate) {
    if (!presence.baseline.has(id)) {
      warnings.push(`evaluator_missing_in_baseline:${name}`);
    }
  }

  const pageRows = classified
    .filter(({ task }) => Number(task.position) >= input.cursor)
    .slice(0, input.limit + 1);
  const page = pageRows.slice(0, input.limit);

  return {
    experiment: candidate,
    verdict,
    deltas: {
      passRate: passRateDelta,
      meanScore: meanScoreDelta,
      durationMs: baseStats && candStats ? (candStats.mean ?? 0) - (baseStats.mean ?? 0) : null,
      costUsd: baseCost !== null && candCost !== null ? candCost - baseCost : null,
    },
    summary: {
      tasks: {
        compared: tasks.length,
        improved,
        regressed,
        unchanged,
        missing,
      },
      duration: {
        baseline: baseStats,
        candidate: candStats,
      },
      costUsd: {
        baseline: baseCost,
        candidate: candCost,
      },
      tokens: {
        baseline: baseTokenSum,
        candidate: candTokenSum,
      },
    },
    evaluators,
    warnings,
    tasks: {
      items: page.map(({ task, verdict: taskVerdict }) => ({
        externalId: String(task.external_id),
        verdict: taskVerdict,
        baseline: {
          passed: task.base_passed,
          score: task.base_score === null ? null : Number(task.base_score),
        },
        candidate: {
          passed: task.cand_passed,
          score: task.cand_score === null ? null : Number(task.cand_score),
        },
      })),
      nextCursor:
        pageRows.length > input.limit ? Number(page.at(-1)?.task.position ?? 0) + 1 : null,
    },
  };
}

export async function compareExperiments(
  ctx: Context,
  userId: string,
  input: CompareExperimentsInput,
) {
  const candidates = [...new Set(input.candidateExperimentIds)].filter(
    (id) => id !== input.baselineExperimentId,
  );

  if (candidates.length === 0) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "At least one candidate experiment is required",
    });
  }

  const ids = [input.baselineExperimentId, ...candidates];
  const rows = await loadExperiments(ctx.db, ids);

  if (rows.length !== ids.length) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Experiment not found" });
  }

  const projectIds = new Set(rows.map((row) => row.projectId));
  if (projectIds.size > 1) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Experiments must belong to the same project",
    });
  }

  const projectId = rows[0]?.projectId;
  if (!projectId) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Experiment not found" });
  }

  await requireProjectRole(ctx, userId, projectId);

  const notTerminal = rows.find((row) => !TERMINAL.includes(row.status as never));
  if (notTerminal) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Experiment ${notTerminal.name} is still ${notTerminal.status}`,
    });
  }

  const byId = new Map(rows.map((row) => [row.id, row]));
  const baselineRow = byId.get(input.baselineExperimentId);
  if (!baselineRow) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Baseline experiment not found" });
  }

  const baseline = summaryOf(baselineRow);

  const compared = await Promise.all(
    candidates.map((id) => {
      const candidateRow = byId.get(id);
      if (!candidateRow) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Experiment not found" });
      }
      return compareCandidate(ctx.db, baseline, summaryOf(candidateRow), input);
    }),
  );

  return { baseline, candidates: compared };
}

export async function listComparableExperiments(ctx: Context, userId: string, projectId: string) {
  await requireProjectRole(ctx, userId, projectId);

  const rows = await ctx.db
    .select({
      id: experimentsTable.id,
      name: experimentsTable.name,
      status: experimentsTable.status,
      projectId: experimentsTable.projectId,
      datasetVersionId: experimentsTable.datasetVersionId,
      agentVersionId: experimentsTable.agentVersionId,
      completedAt: experimentsTable.completedAt,
      agentVersionNumber: agentVersionsTable.version,
      agentId: agentsTable.id,
      agentName: agentsTable.name,
      datasetVersionNumber: datasetVersionsTable.version,
    })
    .from(experimentsTable)
    .innerJoin(agentVersionsTable, eq(agentVersionsTable.id, experimentsTable.agentVersionId))
    .innerJoin(agentsTable, eq(agentsTable.id, agentVersionsTable.agentId))
    .innerJoin(datasetVersionsTable, eq(datasetVersionsTable.id, experimentsTable.datasetVersionId))
    .where(eq(experimentsTable.projectId, projectId))
    .orderBy(desc(experimentsTable.createdAt));

  return rows.filter((row) => TERMINAL.includes(row.status as never)).map((row) => summaryOf(row));
}
