import { TRPCError } from "@trpc/server";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  datasetItemsTable,
  evaluationTasksTable,
  evaluatorResultsTable,
  evaluatorVersionsTable,
  experimentsTable,
} from "@hornet/db/schema";
import { requireProjectRole } from "../../lib/project-access";
import type { Context } from "../../trpc/context";
import type { ResultsInput } from "./scoring.schema";

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

async function requireExperiment(ctx: Context, userId: string, experimentId: string) {
  const [experiment] = await ctx.db
    .select({
      id: experimentsTable.id,
      projectId: experimentsTable.projectId,
      status: experimentsTable.status,
    })
    .from(experimentsTable)
    .where(eq(experimentsTable.id, experimentId))
    .limit(1);

  if (!experiment) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Experiment not found" });
  }

  await requireProjectRole(ctx, userId, experiment.projectId);
  return experiment;
}

export async function getExperimentMetrics(ctx: Context, userId: string, experimentId: string) {
  const experiment = await requireExperiment(ctx, userId, experimentId);

  const [tasks] = rowsOf(
    await ctx.db.execute(sql`
      with per_task as (
        select t.id,
               t.status,
               count(r.id) filter (where r.status = 'succeeded') as scored,
               count(r.id) filter (where r.status = 'failed') as infra_failed,
               bool_and(r.passed) filter (where r.status = 'succeeded') as all_passed
        from evaluation_tasks t
        left join evaluator_results r on r.task_id = t.id
        where t.experiment_id = ${experimentId}::uuid
        group by t.id, t.status
      )
      select
        count(*)::int as total,
        count(*) filter (where status = 'succeeded')::int as evaluated,
        count(*) filter (where infra_failed > 0)::int as failed_scoring,
        count(*) filter (where scored > 0 and all_passed)::int as passed
      from per_task
    `),
  );

  const evaluators = rowsOf(
    await ctx.db.execute(sql`
      select r.evaluator_version_id,
             v.kind,
             v.version as evaluator_version,
             e.name as evaluator_name,
             count(*)::int as evaluated,
             count(*) filter (where r.status = 'succeeded')::int as scored,
             count(*) filter (where r.passed)::int as passed,
             count(*) filter (where r.status = 'failed')::int as failed,
             count(*) filter (where r.status = 'skipped')::int as skipped,
             avg(r.score) filter (where r.status = 'succeeded')::float8 as mean_score
      from evaluator_results r
      join evaluation_tasks t on t.id = r.task_id
      join evaluator_versions v on v.id = r.evaluator_version_id
      join evaluators e on e.id = v.evaluator_id
      where t.experiment_id = ${experimentId}::uuid
      group by r.evaluator_version_id, v.kind, v.version, e.name
      order by e.name, v.version desc
    `),
  );

  const evaluated = Number(tasks?.evaluated ?? 0);
  const passed = Number(tasks?.passed ?? 0);

  return {
    experimentId,
    status: experiment.status,
    tasksTotal: Number(tasks?.total ?? 0),
    tasksEvaluated: evaluated,
    tasksPassed: passed,
    tasksFailedScoring: Number(tasks?.failed_scoring ?? 0),
    passRate: evaluated > 0 ? passed / evaluated : null,
    evaluators: evaluators.map((row) => ({
      evaluatorVersionId: String(row.evaluator_version_id),
      evaluatorName: String(row.evaluator_name),
      version: Number(row.evaluator_version),
      kind: String(row.kind),
      evaluated: Number(row.evaluated),
      scored: Number(row.scored),
      passed: Number(row.passed),
      failed: Number(row.failed),
      skipped: Number(row.skipped),
      meanScore: row.mean_score === null ? null : Number(row.mean_score),
    })),
  };
}

export async function listExperimentResults(ctx: Context, userId: string, input: ResultsInput) {
  await requireExperiment(ctx, userId, input.experimentId);

  const conditions = [
    eq(evaluationTasksTable.experimentId, input.experimentId),
    sql`${datasetItemsTable.position} >= ${input.cursor}`,
  ];

  if (input.status) {
    conditions.push(eq(evaluationTasksTable.status, input.status));
  }

  if (input.evaluatorVersionId) {
    conditions.push(sql`exists (
      select 1 from evaluator_results r
      where r.task_id = ${evaluationTasksTable.id}
        and r.evaluator_version_id = ${input.evaluatorVersionId}::uuid
    )`);
  }

  if (input.failedOnly) {
    conditions.push(sql`exists (
      select 1 from evaluator_results r
      where r.task_id = ${evaluationTasksTable.id} and r.passed = false
    )`);
  }

  const tasks = await ctx.db
    .select({
      id: evaluationTasksTable.id,
      externalId: datasetItemsTable.externalId,
      status: evaluationTasksTable.status,
      attemptCount: evaluationTasksTable.attemptCount,
      startedAt: evaluationTasksTable.startedAt,
      finishedAt: evaluationTasksTable.finishedAt,
      error: evaluationTasksTable.error,
      position: datasetItemsTable.position,
    })
    .from(evaluationTasksTable)
    .innerJoin(datasetItemsTable, eq(datasetItemsTable.id, evaluationTasksTable.datasetItemId))
    .where(and(...conditions))
    .orderBy(asc(datasetItemsTable.position))
    .limit(input.limit + 1);

  const page = tasks.slice(0, input.limit);
  const ids = page.map((task) => task.id);

  const results =
    ids.length > 0
      ? await ctx.db
          .select({
            taskId: evaluatorResultsTable.taskId,
            evaluatorVersionId: evaluatorResultsTable.evaluatorVersionId,
            kind: evaluatorVersionsTable.kind,
            status: evaluatorResultsTable.status,
            score: evaluatorResultsTable.score,
            passed: evaluatorResultsTable.passed,
            reason: evaluatorResultsTable.reason,
          })
          .from(evaluatorResultsTable)
          .innerJoin(
            evaluatorVersionsTable,
            eq(evaluatorVersionsTable.id, evaluatorResultsTable.evaluatorVersionId),
          )
          .where(inArray(evaluatorResultsTable.taskId, ids))
      : [];

  const byTask = new Map<string, typeof results>();
  for (const result of results) {
    const bucket = byTask.get(result.taskId) ?? [];
    bucket.push(result);
    byTask.set(result.taskId, bucket);
  }

  return {
    items: page.map((task) => {
      const taskResults = byTask.get(task.id) ?? [];
      const scored = taskResults.filter((result) => result.status === "succeeded");
      return {
        id: task.id,
        externalId: task.externalId,
        status: task.status,
        attemptCount: task.attemptCount,
        startedAt: task.startedAt?.toISOString() ?? null,
        finishedAt: task.finishedAt?.toISOString() ?? null,
        error: task.error ?? null,
        passed: scored.length > 0 ? scored.every((result) => result.passed === true) : null,
        results: taskResults.map((result) => ({
          evaluatorVersionId: result.evaluatorVersionId,
          kind: result.kind,
          status: result.status,
          score: result.score,
          passed: result.passed,
          reason: result.reason,
        })),
      };
    }),
    nextCursor: tasks.length > input.limit ? (page.at(-1)?.position ?? 0) + 1 : null,
  };
}
