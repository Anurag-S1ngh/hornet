import { z } from "zod";

const experimentStatusSchema = z.enum([
  "draft",
  "queued",
  "running",
  "cancelling",
  "cancelled",
  "completed",
  "failed",
]);

export const dashboardOverviewOutput = z.object({
  totals: z.object({
    workspaces: z.number().int(),
    projects: z.number().int(),
    experiments: z.number().int(),
    /** queued, running, or cancelling right now */
    active: z.number().int(),
  }),
  /** One entry per UTC day, oldest first, covering the last 28 days (today included). */
  runsByDay: z.array(
    z.object({
      date: z.iso.date(),
      completed: z.number().int(),
      failed: z.number().int(),
    }),
  ),
  /** Task pass rate of runs finished in the last 30 days, and in the 30 days before that. */
  passRate: z.object({
    current: z.number().nullable(),
    previous: z.number().nullable(),
    tasksEvaluated: z.number().int(),
  }),
  recentExperiments: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      status: experimentStatusSchema,
      projectId: z.uuid(),
      projectName: z.string(),
      workspaceName: z.string(),
      tasksTotal: z.number().int(),
      passRate: z.number().nullable(),
      createdAt: z.iso.datetime(),
    }),
  ),
});

export type DashboardOverview = z.infer<typeof dashboardOverviewOutput>;
