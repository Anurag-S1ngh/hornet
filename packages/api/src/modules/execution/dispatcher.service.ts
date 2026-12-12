import { TRPCError } from "@trpc/server";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { datasetItemsTable, evaluationTasksTable, experimentsTable } from "@hornet/db/schema";
import { requireProjectRole } from "../../lib/project-access";
import type { Context } from "../../trpc/context";
import type { TaskListInput } from "./execution.schema";

const experimentColumns = {
  id: experimentsTable.id,
  projectId: experimentsTable.projectId,
  status: experimentsTable.status,
};

async function findExperiment(ctx: Context, experimentId: string) {
  const [experiment] = await ctx.db
    .select(experimentColumns)
    .from(experimentsTable)
    .where(eq(experimentsTable.id, experimentId))
    .limit(1);

  if (!experiment) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Experiment not found" });
  }

  return experiment;
}

function conflict(message: string) {
  return new TRPCError({ code: "CONFLICT", message });
}

// materializing tasks and flipping to running happen in one transaction, so "queued" has no window
export async function startExperiment(ctx: Context, userId: string, experimentId: string) {
  const experiment = await findExperiment(ctx, experimentId);
  await requireProjectRole(ctx, userId, experiment.projectId, ["owner", "admin"]);

  if (experiment.status !== "draft") {
    throw conflict("Only draft experiments can be started");
  }

  await ctx.db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(experimentsTable)
      .set({ status: "running", startedAt: new Date() })
      .where(and(eq(experimentsTable.id, experimentId), eq(experimentsTable.status, "draft")))
      .returning({ id: experimentsTable.id });

    if (!claimed) {
      throw conflict("Only draft experiments can be started");
    }

    await tx.execute(sql`
      insert into evaluation_tasks (experiment_id, dataset_item_id)
      select ${experimentId}::uuid, id
      from dataset_items
      where dataset_version_id = (
        select dataset_version_id from experiments where id = ${experimentId}::uuid
      )
      on conflict (experiment_id, dataset_item_id) do nothing
    `);
  });

  return { success: true as const };
}

export async function cancelExperiment(ctx: Context, userId: string, experimentId: string) {
  const experiment = await findExperiment(ctx, experimentId);
  await requireProjectRole(ctx, userId, experiment.projectId, ["owner", "admin"]);

  if (experiment.status === "cancelled") {
    return { success: true as const };
  }

  if (!["queued", "running", "cancelling"].includes(experiment.status)) {
    throw conflict("Only queued or running experiments can be cancelled");
  }

  await ctx.db.transaction(async (tx) => {
    await tx
      .update(experimentsTable)
      .set({ status: "cancelling" })
      .where(
        and(
          eq(experimentsTable.id, experimentId),
          inArray(experimentsTable.status, ["queued", "running", "cancelling"]),
        ),
      );

    await tx
      .update(evaluationTasksTable)
      .set({ status: "skipped", finishedAt: new Date(), nextRunAt: new Date() })
      .where(
        and(
          eq(evaluationTasksTable.experimentId, experimentId),
          eq(evaluationTasksTable.status, "pending"),
        ),
      );
  });

  return { success: true as const };
}

const RETRYABLE_STATUSES = ["running", "failed", "completed", "cancelled"];

export async function retryFailedTasks(ctx: Context, userId: string, experimentId: string) {
  const experiment = await findExperiment(ctx, experimentId);
  await requireProjectRole(ctx, userId, experiment.projectId, ["owner", "admin"]);

  await ctx.db.transaction(async (tx) => {
    // Decide from the status under a row lock: the finalizer may be completing the run right now,
    // and requeued tasks are only claimed while the experiment is running.
    const [locked] = await tx
      .select({ status: experimentsTable.status })
      .from(experimentsTable)
      .where(eq(experimentsTable.id, experimentId))
      .for("update");

    if (!locked || !RETRYABLE_STATUSES.includes(locked.status)) {
      throw conflict(
        locked?.status === "cancelling"
          ? "Wait for the cancellation to finish before retrying"
          : "Experiment has no failed tasks to retry",
      );
    }

    await tx
      .update(evaluationTasksTable)
      .set({
        status: "pending",
        attemptCount: 0,
        error: null,
        claimedBy: null,
        leaseExpiresAt: null,
        nextRunAt: new Date(),
      })
      .where(
        and(
          eq(evaluationTasksTable.experimentId, experimentId),
          eq(evaluationTasksTable.status, "failed"),
        ),
      );

    if (locked.status !== "running") {
      await tx
        .update(experimentsTable)
        .set({ status: "running", completedAt: null, startedAt: new Date() })
        .where(eq(experimentsTable.id, experimentId));
    }
  });

  return { success: true as const };
}

export async function getExecutionProgress(ctx: Context, userId: string, experimentId: string) {
  const experiment = await findExperiment(ctx, experimentId);
  await requireProjectRole(ctx, userId, experiment.projectId);

  const rows = await ctx.db
    .select({
      status: evaluationTasksTable.status,
      count: sql<number>`count(*)::int`,
    })
    .from(evaluationTasksTable)
    .where(eq(evaluationTasksTable.experimentId, experimentId))
    .groupBy(evaluationTasksTable.status);

  const counts = {
    pending: 0,
    queued: 0,
    running: 0,
    evaluating: 0,
    succeeded: 0,
    failed: 0,
    cancelled: 0,
    skipped: 0,
  };

  let total = 0;
  for (const row of rows) {
    counts[row.status] = row.count;
    total += row.count;
  }

  const result = await ctx.db.execute(sql`
      select count(*) filter (where r.passed)::int as passed,
             count(r.passed)::int as evaluated
      from evaluator_results r
      join evaluation_tasks t on t.id = r.task_id
      where t.experiment_id = ${experimentId}::uuid
    `);
  const [scores] = ((Array.isArray(result) ? result[0] : result)?.rows ?? []) as {
    passed: number;
    evaluated: number;
  }[];

  const passRate =
    scores && scores.evaluated > 0 ? Number(scores.passed) / Number(scores.evaluated) : null;

  return {
    experimentId,
    status: experiment.status,
    total,
    counts,
    passRate,
  };
}

// one task's full payloads; kept out of list endpoints because agent output can be up to 5 MB
export async function getTaskDetail(ctx: Context, userId: string, taskId: string) {
  const [task] = await ctx.db
    .select({
      id: evaluationTasksTable.id,
      experimentId: evaluationTasksTable.experimentId,
      externalId: datasetItemsTable.externalId,
      status: evaluationTasksTable.status,
      input: datasetItemsTable.input,
      expected: datasetItemsTable.expected,
      output: evaluationTasksTable.output,
      usage: evaluationTasksTable.usage,
      error: evaluationTasksTable.error,
    })
    .from(evaluationTasksTable)
    .innerJoin(datasetItemsTable, eq(datasetItemsTable.id, evaluationTasksTable.datasetItemId))
    .where(eq(evaluationTasksTable.id, taskId))
    .limit(1);

  if (!task) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Task not found" });
  }

  const experiment = await findExperiment(ctx, task.experimentId);
  await requireProjectRole(ctx, userId, experiment.projectId);

  return {
    ...task,
    expected: task.expected ?? null,
    output: task.output ?? null,
    usage: task.usage ?? null,
    error: task.error ?? null,
  };
}

export async function listTasks(ctx: Context, userId: string, input: TaskListInput) {
  const experiment = await findExperiment(ctx, input.experimentId);
  await requireProjectRole(ctx, userId, experiment.projectId);

  const conditions = [eq(evaluationTasksTable.experimentId, input.experimentId)];
  if (input.status) {
    conditions.push(eq(evaluationTasksTable.status, input.status));
  }

  const rows = await ctx.db
    .select({
      id: evaluationTasksTable.id,
      externalId: datasetItemsTable.externalId,
      status: evaluationTasksTable.status,
      attemptCount: evaluationTasksTable.attemptCount,
      startedAt: evaluationTasksTable.startedAt,
      finishedAt: evaluationTasksTable.finishedAt,
      error: evaluationTasksTable.error,
    })
    .from(evaluationTasksTable)
    .innerJoin(datasetItemsTable, eq(datasetItemsTable.id, evaluationTasksTable.datasetItemId))
    .where(and(...conditions))
    .orderBy(asc(datasetItemsTable.position))
    .limit(input.limit)
    .offset(input.offset);

  return rows.map((row) => ({
    ...row,
    startedAt: row.startedAt?.toISOString() ?? null,
    finishedAt: row.finishedAt?.toISOString() ?? null,
  }));
}
