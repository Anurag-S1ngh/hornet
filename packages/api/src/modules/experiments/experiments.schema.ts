import { z } from "zod";

const nameSchema = z.string().trim().min(2).max(80);

export const experimentStatusSchema = z.enum([
  "draft",
  "queued",
  "running",
  "cancelling",
  "cancelled",
  "completed",
  "failed",
]);

const experimentEvaluatorInput = z.object({
  evaluatorVersionId: z.uuid(),
  position: z.number().int().nonnegative().optional(),
  threshold: z.number().min(0).max(1).default(0.5),
});

const limitsShape = {
  concurrencyLimit: z.number().int().positive().max(1000).default(10),
  timeoutMs: z.number().int().positive().max(600000).default(30000),
  maxRetries: z.number().int().min(0).max(10).default(2),
};

export const createExperimentInput = z.object({
  projectId: z.uuid(),
  name: nameSchema,
  datasetVersionId: z.uuid(),
  agentVersionId: z.uuid(),
  ...limitsShape,
  evaluators: z.array(experimentEvaluatorInput).max(20).default([]),
});

export const updateExperimentInput = z.object({
  id: z.uuid(),
  name: nameSchema.optional(),
  concurrencyLimit: z.number().int().positive().max(1000).optional(),
  timeoutMs: z.number().int().positive().max(600000).optional(),
  maxRetries: z.number().int().min(0).max(10).optional(),
  evaluators: z.array(experimentEvaluatorInput).max(20).optional(),
});

export const experimentIdInput = z.object({ id: z.uuid() });
export const projectExperimentsInput = z.object({ projectId: z.uuid() });

export const experimentEvaluatorOutput = z.object({
  id: z.uuid(),
  evaluatorVersionId: z.uuid(),
  evaluatorName: z.string(),
  evaluatorVersion: z.number().int(),
  kind: z.string(),
  position: z.number().int(),
  threshold: z.number(),
});

export const experimentOutput = z.object({
  id: z.uuid(),
  projectId: z.uuid(),
  name: z.string(),
  status: experimentStatusSchema,
  datasetVersionId: z.uuid(),
  agentVersionId: z.uuid(),
  concurrencyLimit: z.number().int(),
  timeoutMs: z.number().int(),
  maxRetries: z.number().int(),
  startedAt: z.iso.datetime().nullable(),
  completedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const experimentDetailOutput = experimentOutput.extend({
  evaluators: z.array(experimentEvaluatorOutput),
  agentVersion: z
    .object({
      id: z.uuid(),
      version: z.number().int(),
      agentId: z.uuid(),
      agentName: z.string(),
    })
    .nullable(),
  datasetVersion: z
    .object({
      id: z.uuid(),
      version: z.number().int(),
      datasetId: z.uuid(),
      datasetName: z.string(),
    })
    .nullable(),
});

export const experimentListOutput = z.array(experimentOutput);

export type CreateExperimentInput = z.infer<typeof createExperimentInput>;
export type UpdateExperimentInput = z.infer<typeof updateExperimentInput>;
export type ExperimentEvaluatorInput = z.infer<typeof experimentEvaluatorInput>;

export const searchExperimentsInput = z.object({
  projectId: z.uuid(),
  query: z.string().trim().max(80).optional(),
  status: experimentStatusSchema.optional(),
  limit: z.number().int().min(1).max(100).default(20),
  /** opaque cursor from the previous page's nextCursor */
  cursor: z.string().max(200).nullish(),
});

/** What the list shows per run without opening it. */
export const experimentSummaryOutput = z.object({
  agentName: z.string(),
  agentVersion: z.number().int(),
  datasetName: z.string(),
  datasetVersion: z.number().int(),
  tasksTotal: z.number().int(),
  tasksDone: z.number().int(),
  passRate: z.number().nullable(),
});

export const experimentPageOutput = z.object({
  items: z.array(experimentOutput.extend({ summary: experimentSummaryOutput.nullable() })),
  nextCursor: z.string().nullable(),
  total: z.number().int(),
});

export type SearchExperimentsInput = z.infer<typeof searchExperimentsInput>;
