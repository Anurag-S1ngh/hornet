import { sql } from "drizzle-orm";
import type { Database } from "@hornet/db";

import { leaseGraceMs } from "./config";

export type ClaimedTask = {
  id: string;
  experimentId: string;
  datasetItemId: string;
  output: unknown;
  attemptCount: number;
  deadlineAt: string;
  /** worker that holds the lease; every write is conditioned on still holding it */
  claimedBy: string;
};

type RawResult = { rows: Record<string, unknown>[] };

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as RawResult | undefined)?.rows ?? [];
}

/**
 * Claims up to `limit` pending tasks across running experiments.
 *
 * Experiment rows are locked with SKIP LOCKED before capacity is counted, so two
 * claimers can never both spend the same concurrency slots. A claimer that loses
 * the lock for one experiment simply serves the others.
 */
export async function claimTasks(
  db: Database,
  workerId: string,
  limit: number,
): Promise<ClaimedTask[]> {
  if (limit <= 0) {
    return [];
  }

  return db.transaction(async (tx) => {
    const experiments = rowsOf(
      await tx.execute(sql`
        select id from experiments
        where status = 'running'
        order by id
        for update skip locked
      `),
    );

    const claimed: ClaimedTask[] = [];

    for (const experiment of experiments) {
      const remaining = limit - claimed.length;
      if (remaining <= 0) {
        break;
      }

      const [capacity] = rowsOf(
        await tx.execute(sql`
          select e.concurrency_limit
                 - count(t.id) filter (where t.status in ('running', 'evaluating')) as slots
          from experiments e
          left join evaluation_tasks t on t.experiment_id = e.id
          where e.id = ${experiment.id}
          group by e.id
        `),
      );

      const slots = Math.min(Number(capacity?.slots ?? 0), remaining);
      if (slots <= 0) {
        continue;
      }

      const rows = rowsOf(
        await tx.execute(sql`
          select id from evaluation_tasks
          where experiment_id = ${experiment.id}
            and status = 'pending'
            and next_run_at <= now()
          order by next_run_at, id
          limit ${sql.raw(String(slots))}
          for update skip locked
        `),
      );
      const ids = rows.map((row) => String(row.id));

      if (ids.length === 0) {
        continue;
      }

      // postgres over-updates when FOR UPDATE sits inside an UPDATE's IN (subquery LIMIT),
      // so ids are locked first and updated by id in the same transaction
      const claimedRows = rowsOf(
        await tx.execute(sql`
          update evaluation_tasks t
          set status = 'running',
              claimed_by = ${workerId},
              attempt_count = t.attempt_count + case when t.output is null then 1 else 0 end,
              started_at = coalesce(t.started_at, now()),
              deadline_at = now() + (e.timeout_ms * interval '1 millisecond'),
              lease_expires_at = now() + ((e.timeout_ms + ${sql.raw(String(leaseGraceMs))}) * interval '1 millisecond')
          from experiments e
          where e.id = ${experiment.id}
            and t.experiment_id = e.id
            and t.status = 'pending'
            and t.id in (${sql.join(
              ids.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
          returning t.id, t.experiment_id, t.dataset_item_id, t.output,
                    t.attempt_count, t.deadline_at
        `),
      );

      claimed.push(
        ...claimedRows.map((row) => ({
          id: String(row.id),
          experimentId: String(row.experiment_id),
          datasetItemId: String(row.dataset_item_id),
          output: row.output ?? null,
          attemptCount: Number(row.attempt_count),
          deadlineAt: new Date(row.deadline_at as string).toISOString(),
          claimedBy: workerId,
        })),
      );
    }

    return claimed;
  });
}
