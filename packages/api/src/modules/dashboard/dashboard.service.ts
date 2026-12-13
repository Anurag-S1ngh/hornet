import { sql } from "drizzle-orm";

import type { Context } from "../../trpc/context";
import type { DashboardOverview } from "./dashboard.schema";

const DAYS = 28;
const RECENT_LIMIT = 6;

function rowsOf(result: unknown): Record<string, unknown>[] {
  const value = Array.isArray(result) ? result[0] : result;
  return (value as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? [];
}

const num = (value: unknown) => Number(value ?? 0);
const rate = (passed: unknown, evaluated: unknown) =>
  num(evaluated) > 0 ? num(passed) / num(evaluated) : null;
const iso = (value: unknown) => (value instanceof Date ? value : new Date(String(value)));

/**
 * Everything the overview page shows, across every workspace the user belongs to, in a few
 * queries. Pass rate means the same as on the experiment page: a task passes when every
 * evaluator that scored it passed, over tasks the agent completed.
 */
export async function getDashboardOverview(
  ctx: Context,
  userId: string,
): Promise<DashboardOverview> {
  // experiments the user can see: any project in any workspace they are a member of
  const mine = sql`
    select e.*
    from experiments e
    join projects p on p.id = e.project_id
    join workspace_members m on m.workspace_id = p.workspace_id and m.user_id = ${userId}::uuid
  `;

  const [totals] = rowsOf(
    await ctx.db.execute(sql`
      select
        (select count(*) from workspace_members where user_id = ${userId}::uuid)::int as workspaces,
        (select count(*)
           from projects p
           join workspace_members m on m.workspace_id = p.workspace_id
          where m.user_id = ${userId}::uuid)::int as projects,
        count(e.id)::int as experiments,
        count(e.id) filter (where e.status in ('queued', 'running', 'cancelling'))::int as active
      from (${mine}) e
    `),
  );

  const dayRows = rowsOf(
    await ctx.db.execute(sql`
      select to_char(date_trunc('day', e.completed_at at time zone 'utc'), 'YYYY-MM-DD') as day,
             count(*) filter (where e.status = 'completed')::int as completed,
             count(*) filter (where e.status = 'failed')::int as failed
      from (${mine}) e
      where e.completed_at >= date_trunc('day', now() at time zone 'utc') - make_interval(days => ${DAYS - 1})
        and e.status in ('completed', 'failed')
      group by 1
    `),
  );
  const byDay = new Map(dayRows.map((row) => [String(row.day), row]));
  const today = new Date();
  const runsByDay = Array.from({ length: DAYS }, (_, index) => {
    const day = new Date(
      Date.UTC(
        today.getUTCFullYear(),
        today.getUTCMonth(),
        today.getUTCDate() - (DAYS - 1 - index),
      ),
    );
    const date = day.toISOString().slice(0, 10);
    const row = byDay.get(date);
    return { date, completed: num(row?.completed), failed: num(row?.failed) };
  });

  // task-level pass/evaluated counts, per experiment, for runs finished in the last 60 days
  const [windows] = rowsOf(
    await ctx.db.execute(sql`
      with recent as (
        select e.id, e.completed_at
        from (${mine}) e
        where e.completed_at >= now() - interval '60 days'
      ),
      per_task as (
        select t.experiment_id,
               t.status,
               count(r.id) filter (where r.status = 'succeeded') as scored,
               bool_and(r.passed) filter (where r.status = 'succeeded') as all_passed
        from evaluation_tasks t
        left join evaluator_results r on r.task_id = t.id
        where t.experiment_id in (select id from recent)
        group by t.experiment_id, t.id, t.status
      )
      select
        count(*) filter (where pt.status = 'succeeded' and x.completed_at >= now() - interval '30 days')::int as cur_evaluated,
        count(*) filter (where pt.scored > 0 and pt.all_passed and x.completed_at >= now() - interval '30 days')::int as cur_passed,
        count(*) filter (where pt.status = 'succeeded' and x.completed_at < now() - interval '30 days')::int as prev_evaluated,
        count(*) filter (where pt.scored > 0 and pt.all_passed and x.completed_at < now() - interval '30 days')::int as prev_passed
      from per_task pt
      join recent x on x.id = pt.experiment_id
    `),
  );

  const recentRows = rowsOf(
    await ctx.db.execute(sql`
      with latest as (
        select e.id, e.name, e.status, e.project_id, e.created_at
        from (${mine}) e
        order by e.created_at desc
        limit ${RECENT_LIMIT}
      ),
      per_task as (
        select t.experiment_id,
               t.status,
               count(r.id) filter (where r.status = 'succeeded') as scored,
               bool_and(r.passed) filter (where r.status = 'succeeded') as all_passed
        from evaluation_tasks t
        left join evaluator_results r on r.task_id = t.id
        where t.experiment_id in (select id from latest)
        group by t.experiment_id, t.id, t.status
      ),
      stats as (
        select experiment_id,
               count(*)::int as total,
               count(*) filter (where status = 'succeeded')::int as evaluated,
               count(*) filter (where scored > 0 and all_passed)::int as passed
        from per_task
        group by experiment_id
      )
      select l.id, l.name, l.status, l.created_at,
             p.id as project_id, p.name as project_name, w.name as workspace_name,
             coalesce(s.total, 0) as total, s.evaluated, s.passed
      from latest l
      join projects p on p.id = l.project_id
      join workspaces w on w.id = p.workspace_id
      left join stats s on s.experiment_id = l.id
      order by l.created_at desc
    `),
  );

  return {
    totals: {
      workspaces: num(totals?.workspaces),
      projects: num(totals?.projects),
      experiments: num(totals?.experiments),
      active: num(totals?.active),
    },
    runsByDay,
    passRate: {
      current: rate(windows?.cur_passed, windows?.cur_evaluated),
      previous: rate(windows?.prev_passed, windows?.prev_evaluated),
      tasksEvaluated: num(windows?.cur_evaluated),
    },
    recentExperiments: recentRows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      status: String(row.status) as DashboardOverview["recentExperiments"][number]["status"],
      projectId: String(row.project_id),
      projectName: String(row.project_name),
      workspaceName: String(row.workspace_name),
      tasksTotal: num(row.total),
      passRate: rate(row.passed, row.evaluated),
      createdAt: iso(row.created_at).toISOString(),
    })),
  };
}
