import { z } from "zod";

export const compareExperimentsInput = z.object({
  baselineExperimentId: z.uuid(),
  candidateExperimentIds: z.array(z.uuid()).min(1).max(5),
  minScoreDelta: z.number().min(0).max(1).default(0.05),
  minSampleSize: z.number().int().min(1).default(20),
  cursor: z.number().int().nonnegative().default(0),
  limit: z.number().int().min(1).max(200).default(50),
});

export const comparableExperimentsInput = z.object({ projectId: z.uuid() });

const experimentStatus = z.enum([
  "draft",
  "queued",
  "running",
  "cancelling",
  "cancelled",
  "completed",
  "failed",
]);

const experimentSummaryOutput = z.object({
  id: z.uuid(),
  name: z.string(),
  status: experimentStatus,
  datasetVersionId: z.uuid(),
  agentVersionId: z.uuid(),
  completedAt: z.iso.datetime().nullable(),
  agentVersion: z.object({
    id: z.uuid(),
    version: z.number().int(),
    agentId: z.uuid(),
    agentName: z.string(),
  }),
  datasetVersion: z.object({
    id: z.uuid(),
    version: z.number().int(),
  }),
});

export const comparableExperimentsOutput = z.array(experimentSummaryOutput);

const statsOutput = z.object({
  mean: z.number().nullable(),
  p50: z.number().nullable(),
  p95: z.number().nullable(),
});

const evaluatorSideOutput = z.object({
  meanScore: z.number().nullable(),
  passRate: z.number().nullable(),
  scored: z.number().int(),
});

const evaluatorComparisonOutput = z.object({
  evaluatorId: z.uuid(),
  name: z.string(),
  kind: z.string(),
  baseline: evaluatorSideOutput,
  candidate: evaluatorSideOutput,
  delta: z.object({
    meanScore: z.number().nullable(),
    passRate: z.number().nullable(),
  }),
  improved: z.number().int(),
  regressed: z.number().int(),
  unchanged: z.number().int(),
  warning: z.enum(["version_changed", "kind_changed"]).nullable(),
});

const taskDeltaOutput = z.object({
  externalId: z.string(),
  verdict: z.enum(["improved", "regressed", "unchanged"]),
  baseline: z.object({ passed: z.boolean().nullable(), score: z.number().nullable() }),
  candidate: z.object({ passed: z.boolean().nullable(), score: z.number().nullable() }),
});

const candidateComparisonOutput = z.object({
  experiment: experimentSummaryOutput,
  verdict: z.enum(["improved", "regressed", "inconclusive"]),
  deltas: z.object({
    passRate: z.number(),
    meanScore: z.number(),
    durationMs: z.number().nullable(),
    costUsd: z.number().nullable(),
  }),
  summary: z.object({
    tasks: z.object({
      compared: z.number().int(),
      improved: z.number().int(),
      regressed: z.number().int(),
      unchanged: z.number().int(),
      missing: z.number().int(),
    }),
    duration: z.object({
      baseline: statsOutput.nullable(),
      candidate: statsOutput.nullable(),
    }),
    costUsd: z.object({
      baseline: z.number().nullable(),
      candidate: z.number().nullable(),
    }),
    tokens: z.object({
      baseline: z.number().nullable(),
      candidate: z.number().nullable(),
    }),
  }),
  evaluators: z.array(evaluatorComparisonOutput),
  warnings: z.array(z.string()),
  tasks: z.object({
    items: z.array(taskDeltaOutput),
    nextCursor: z.number().int().nullable(),
  }),
});

export const compareExperimentsOutput = z.object({
  baseline: experimentSummaryOutput,
  candidates: z.array(candidateComparisonOutput),
});

export type CompareExperimentsInput = z.infer<typeof compareExperimentsInput>;
export type ComparableExperimentsInput = z.infer<typeof comparableExperimentsInput>;
