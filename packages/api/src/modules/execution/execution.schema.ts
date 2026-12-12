import { z } from "zod";

export const taskStatusSchema = z.enum([
  "pending",
  "queued",
  "running",
  "evaluating",
  "succeeded",
  "failed",
  "cancelled",
  "skipped",
]);

export const taskListInput = z.object({
  experimentId: z.uuid(),
  status: taskStatusSchema.optional(),
  limit: z.number().int().min(1).max(200).default(50),
  offset: z.number().int().nonnegative().default(0),
});

export const taskOutput = z.object({
  id: z.uuid(),
  externalId: z.string(),
  status: taskStatusSchema,
  attemptCount: z.number().int(),
  startedAt: z.iso.datetime().nullable(),
  finishedAt: z.iso.datetime().nullable(),
  error: z.unknown().nullable(),
});

export const taskListOutput = z.array(taskOutput);

export const taskDetailInput = z.object({ id: z.uuid() });

export const taskDetailOutput = z.object({
  id: z.uuid(),
  experimentId: z.uuid(),
  externalId: z.string(),
  status: taskStatusSchema,
  input: z.unknown(),
  expected: z.unknown().nullable(),
  output: z.unknown().nullable(),
  usage: z.unknown().nullable(),
  error: z.unknown().nullable(),
});

export const executionProgressOutput = z.object({
  experimentId: z.uuid(),
  status: z.enum(["draft", "queued", "running", "cancelling", "cancelled", "completed", "failed"]),
  total: z.number().int(),
  counts: z.record(taskStatusSchema, z.number().int()),
  passRate: z.number().nullable(),
});

export type TaskListInput = z.infer<typeof taskListInput>;
