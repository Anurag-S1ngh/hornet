import { z } from "zod";

export const metricsInput = z.object({ experimentId: z.uuid() });

export const evaluatorMetricsOutput = z.object({
  evaluatorVersionId: z.uuid(),
  evaluatorName: z.string(),
  version: z.number().int(),
  kind: z.string(),
  evaluated: z.number().int(),
  scored: z.number().int(),
  passed: z.number().int(),
  failed: z.number().int(),
  skipped: z.number().int(),
  meanScore: z.number().nullable(),
});

export const experimentMetricsOutput = z.object({
  experimentId: z.uuid(),
  status: z.enum(["draft", "queued", "running", "cancelling", "cancelled", "completed", "failed"]),
  tasksTotal: z.number().int(),
  tasksEvaluated: z.number().int(),
  tasksPassed: z.number().int(),
  tasksFailedScoring: z.number().int(),
  passRate: z.number().nullable(),
  evaluators: z.array(evaluatorMetricsOutput),
});

export const resultsInput = z.object({
  experimentId: z.uuid(),
  status: z
    .enum([
      "pending",
      "queued",
      "running",
      "evaluating",
      "succeeded",
      "failed",
      "cancelled",
      "skipped",
    ])
    .optional(),
  evaluatorVersionId: z.uuid().optional(),
  failedOnly: z.boolean().optional(),
  cursor: z.number().int().nonnegative().default(0),
  limit: z.number().int().min(1).max(200).default(50),
});

export const taskResultOutput = z.object({
  id: z.uuid(),
  externalId: z.string(),
  status: z.enum([
    "pending",
    "queued",
    "running",
    "evaluating",
    "succeeded",
    "failed",
    "cancelled",
    "skipped",
  ]),
  attemptCount: z.number().int(),
  startedAt: z.iso.datetime().nullable(),
  finishedAt: z.iso.datetime().nullable(),
  error: z.unknown().nullable(),
  passed: z.boolean().nullable(),
  results: z.array(
    z.object({
      evaluatorVersionId: z.uuid(),
      kind: z.string(),
      status: z.enum(["succeeded", "failed", "skipped"]),
      score: z.number().nullable(),
      passed: z.boolean().nullable(),
      reason: z.string().nullable(),
    }),
  ),
});

export const resultsOutput = z.object({
  items: z.array(taskResultOutput),
  nextCursor: z.number().int().nullable(),
});

export type ResultsInput = z.infer<typeof resultsInput>;
