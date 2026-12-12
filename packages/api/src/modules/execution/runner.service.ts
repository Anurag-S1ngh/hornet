import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  agentVersionsTable,
  datasetItemsTable,
  evaluationTasksTable,
  evaluatorResultsTable,
  evaluatorsTable,
  evaluatorVersionsTable,
  experimentEvaluatorsTable,
  experimentsTable,
} from "@hornet/db/schema";
import type { Database } from "@hornet/db";

import { backoffMs, callAgent, type AgentError } from "./agent-client";
import type { ClaimedTask } from "./claim.service";
import { evaluationBudgetMs, leaseGraceMs } from "./config";
import { evaluateWith } from "../scoring/registry";

type Failure = { kind: string; message: string; status?: number; retryable: boolean };

export function normalizeError(error: unknown): Failure {
  // agent client errors are plain objects, not Error instances, so read message structurally
  const candidate = error as Partial<AgentError> | undefined;
  const message = (error as { message?: unknown } | null | undefined)?.message;
  return {
    kind: candidate?.kind ?? "internal",
    message: typeof message === "string" && message ? message : "Unknown task error",
    status: candidate?.status,
    retryable: candidate?.retryable ?? false,
  };
}

/**
 * Lease fence: a write only applies while this worker still holds the task. If the lease expired
 * and the reaper handed the task to another worker, a stalled worker's late writes are dropped.
 */
function held(task: ClaimedTask) {
  return and(
    eq(evaluationTasksTable.id, task.id),
    eq(evaluationTasksTable.claimedBy, task.claimedBy),
    inArray(evaluationTasksTable.status, ["running", "evaluating"]),
  );
}

const LOST_LEASE: TaskOutcome = { status: "skipped", errorKind: "lease_lost" };

class LostLease extends Error {}

async function finish(
  db: Database,
  task: ClaimedTask,
  status: "cancelled" | "failed",
  failure?: Failure,
) {
  const updated = await db
    .update(evaluationTasksTable)
    .set({
      status,
      finishedAt: new Date(),
      claimedBy: null,
      leaseExpiresAt: null,
      error: failure ?? null,
    })
    .where(held(task))
    .returning({ id: evaluationTasksTable.id });
  return updated.length > 0;
}

export type TaskOutcome = {
  status: "succeeded" | "failed" | "cancelled" | "pending" | "skipped";
  errorKind?: string;
};

async function recordAgentFailure(
  db: Database,
  task: ClaimedTask,
  maxRetries: number,
  failure: Failure,
): Promise<TaskOutcome> {
  const canRetry = failure.retryable && task.attemptCount <= maxRetries;

  if (!canRetry) {
    if (!(await finish(db, task, "failed", failure))) return LOST_LEASE;
    return { status: "failed", errorKind: failure.kind };
  }

  const requeued = await db
    .update(evaluationTasksTable)
    .set({
      status: "pending",
      nextRunAt: new Date(Date.now() + backoffMs(task.attemptCount)),
      claimedBy: null,
      leaseExpiresAt: null,
      error: failure,
    })
    .where(held(task))
    .returning({ id: evaluationTasksTable.id });

  if (requeued.length === 0) return LOST_LEASE;
  return { status: "pending", errorKind: failure.kind };
}

export async function executeTask(
  db: Database,
  task: ClaimedTask,
  signal?: AbortSignal,
): Promise<TaskOutcome> {
  const [row] = await db
    .select({
      status: evaluationTasksTable.status,
      claimedBy: evaluationTasksTable.claimedBy,
      experimentStatus: experimentsTable.status,
      timeoutMs: experimentsTable.timeoutMs,
      maxRetries: experimentsTable.maxRetries,
      config: agentVersionsTable.config,
      input: datasetItemsTable.input,
      expected: datasetItemsTable.expected,
    })
    .from(evaluationTasksTable)
    .innerJoin(experimentsTable, eq(experimentsTable.id, evaluationTasksTable.experimentId))
    .innerJoin(agentVersionsTable, eq(agentVersionsTable.id, experimentsTable.agentVersionId))
    .innerJoin(datasetItemsTable, eq(datasetItemsTable.id, evaluationTasksTable.datasetItemId))
    .where(eq(evaluationTasksTable.id, task.id))
    .limit(1);

  if (!row || row.status !== "running" || row.claimedBy !== task.claimedBy) {
    return LOST_LEASE;
  }

  if (row.experimentStatus !== "running") {
    if (!(await finish(db, task, "cancelled"))) return LOST_LEASE;
    return { status: "cancelled" };
  }

  let output = task.output;

  if (output === null || output === undefined) {
    try {
      const result = await callAgent(
        row.config as { endpoint: string; headers?: Record<string, string> },
        { taskId: task.id, attempt: task.attemptCount, input: row.input, expected: row.expected },
        row.timeoutMs,
        signal,
      );
      // checked before saving: a late reply must not become the output that a retry re-scores
      if (Date.now() > new Date(task.deadlineAt).getTime()) {
        return recordAgentFailure(db, task, row.maxRetries, {
          kind: "timeout",
          message: "Agent call exceeded the task deadline",
          retryable: true,
        });
      }

      output = result.output;
      const saved = await db
        .update(evaluationTasksTable)
        .set({
          output,
          usage: result.usage,
          status: "evaluating",
          leaseExpiresAt: new Date(Date.now() + evaluationBudgetMs + leaseGraceMs),
        })
        .where(held(task))
        .returning({ id: evaluationTasksTable.id });
      if (saved.length === 0) return LOST_LEASE;
    } catch (error) {
      if (signal?.aborted) {
        if (!(await finish(db, task, "cancelled"))) return LOST_LEASE;
        return { status: "cancelled" };
      }
      return recordAgentFailure(db, task, row.maxRetries, normalizeError(error));
    }
  }

  const evaluators = await db
    .select({
      evaluatorVersionId: experimentEvaluatorsTable.evaluatorVersionId,
      threshold: experimentEvaluatorsTable.threshold,
      kind: evaluatorVersionsTable.kind,
      config: evaluatorVersionsTable.config,
    })
    .from(experimentEvaluatorsTable)
    .innerJoin(
      evaluatorVersionsTable,
      eq(evaluatorVersionsTable.id, experimentEvaluatorsTable.evaluatorVersionId),
    )
    .innerJoin(evaluatorsTable, eq(evaluatorsTable.id, evaluatorVersionsTable.evaluatorId))
    .where(eq(experimentEvaluatorsTable.experimentId, task.experimentId))
    .orderBy(asc(experimentEvaluatorsTable.position));

  const budgetSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(evaluationBudgetMs)])
    : AbortSignal.timeout(evaluationBudgetMs);

  const results = await Promise.all(
    evaluators.map(async (evaluator) => {
      const result = await evaluateWith(evaluator.kind, {
        taskId: task.id,
        evaluatorVersionId: evaluator.evaluatorVersionId,
        input: row.input,
        expected: row.expected,
        output,
        metadata: {},
        config: evaluator.config as Record<string, unknown>,
        signal: budgetSignal,
        fetch: globalThis.fetch,
      });

      return {
        evaluatorVersionId: evaluator.evaluatorVersionId,
        result,
        passed: result.status === "succeeded" ? result.score >= evaluator.threshold : null,
      };
    }),
  );

  const failed = results.find((entry) => entry.result.status === "failed");

  try {
    await db.transaction(async (tx) => {
      // claim the final write first; if the lease is gone, roll back without touching results
      const done = await tx
        .update(evaluationTasksTable)
        .set({
          status: failed ? "failed" : "succeeded",
          finishedAt: new Date(),
          claimedBy: null,
          leaseExpiresAt: null,
          error: failed ? { kind: "evaluator", message: failed.result.reason } : null,
        })
        .where(held(task))
        .returning({ id: evaluationTasksTable.id });
      if (done.length === 0) throw new LostLease();

      // responses are re-evaluated on resume, so replace rather than conflict
      await tx.delete(evaluatorResultsTable).where(eq(evaluatorResultsTable.taskId, task.id));

      if (results.length > 0) {
        await tx.insert(evaluatorResultsTable).values(
          results.map(({ evaluatorVersionId, result, passed }) => ({
            taskId: task.id,
            evaluatorVersionId,
            status: result.status,
            score: result.status === "succeeded" ? result.score : null,
            passed,
            reason: result.reason,
            metadata: result.status === "succeeded" ? (result.metadata ?? {}) : {},
          })),
        );
      }
    });
  } catch (error) {
    if (error instanceof LostLease) return LOST_LEASE;
    throw error;
  }

  return failed ? { status: "failed", errorKind: "evaluator" } : { status: "succeeded" };
}

export async function cancellingExperimentIds(db: Database) {
  const result = await db.execute(sql`
    select id from experiments where status = 'cancelling'
  `);
  const value = Array.isArray(result) ? result[0] : result;
  const rows = (value as { rows: { id: string }[] } | undefined)?.rows ?? [];
  return rows.map((row) => row.id);
}

export async function reapExpiredLeases(db: Database) {
  const result = await db.execute(sql`
    update evaluation_tasks t
    set status = case
          when e.status = 'cancelling' then 'cancelled'::task_status
          when t.output is null and t.attempt_count > e.max_retries then 'failed'::task_status
          else 'pending'::task_status
        end,
        finished_at = case
          when e.status = 'cancelling' then now()
          when t.output is null and t.attempt_count > e.max_retries then now()
          else t.finished_at
        end,
        error = case
          when t.output is null and t.attempt_count > e.max_retries
            then jsonb_build_object('kind', 'lease_expired', 'message', 'Worker lost the task')
          else t.error
        end,
        claimed_by = null,
        lease_expires_at = null,
        next_run_at = now()
    from experiments e
    where e.id = t.experiment_id
      and t.status in ('running', 'evaluating')
      and t.lease_expires_at is not null
      and t.lease_expires_at < now()
  `);

  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rowCount?: number } | undefined)?.rowCount ?? 0;
}

export async function finalizeExperiments(db: Database) {
  return db.transaction(async (tx) => {
    const locked = await tx.execute(sql`
      select id, status from experiments
      where status in ('running', 'cancelling')
      order by id
      for update skip locked
    `);
    const lockedValue = Array.isArray(locked) ? locked[0] : locked;
    const experiments =
      (lockedValue as { rows: { id: string; status: string }[] } | undefined)?.rows ?? [];

    for (const experiment of experiments) {
      // Workers never claim tasks of a cancelling run, so a task that went back to pending after
      // the cancel (a retryable failure racing it) would otherwise keep the run open forever.
      if (experiment.status === "cancelling") {
        await tx.execute(sql`
          update evaluation_tasks set status = 'skipped', finished_at = now(), next_run_at = now()
          where experiment_id = ${experiment.id} and status = 'pending'
        `);
      }

      const counts = await tx.execute(sql`
        select e.status,
               count(t.id) filter (where t.status in ('pending', 'queued', 'running', 'evaluating'))::int as active,
               count(t.id) filter (where t.status = 'failed')::int as failed,
               count(t.id)::int as total
        from experiments e
        left join evaluation_tasks t on t.experiment_id = e.id
        where e.id = ${experiment.id}
        group by e.status
      `);
      const countsValue = Array.isArray(counts) ? counts[0] : counts;
      const [count] = (
        countsValue as unknown as {
          rows: { status: string; active: number; failed: number; total: number }[];
        }
      ).rows;

      if (!count || Number(count.active) > 0) {
        continue;
      }

      const status =
        count.status === "cancelling"
          ? "cancelled"
          : Number(count.failed) === Number(count.total) && Number(count.total) > 0
            ? "failed"
            : "completed";

      await tx.execute(sql`
        update experiments set status = ${status}::experiment_status, completed_at = now()
        where id = ${experiment.id}
      `);
    }
  });
}
