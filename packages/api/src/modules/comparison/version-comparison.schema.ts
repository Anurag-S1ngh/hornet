import { z } from "zod";

import { compareExperimentsOutput } from "./comparison.schema";
import { experimentStatusSchema } from "../experiments/experiments.schema";

export const agentVersionRunsInput = z.object({ id: z.uuid() });

export const agentVersionRunsOutput = z.array(
  z.object({
    agentVersion: z.object({
      id: z.uuid(),
      version: z.number().int(),
      createdAt: z.iso.datetime(),
    }),
    latestExperiment: z
      .object({
        id: z.uuid(),
        name: z.string(),
        status: experimentStatusSchema,
        completedAt: z.iso.datetime().nullable(),
        datasetVersionId: z.uuid(),
      })
      .nullable(),
  }),
);

export const compareVersionsInput = z.object({
  agentId: z.uuid(),
  baselineVersionId: z.uuid().optional(),
  candidateVersionIds: z.array(z.uuid()).max(5).optional(),
  minScoreDelta: z.number().min(0).max(1).default(0.05),
  minSampleSize: z.number().int().min(1).default(20),
  cursor: z.number().int().nonnegative().default(0),
  limit: z.number().int().min(1).max(200).default(50),
});

export const compareVersionsOutput = compareExperimentsOutput.extend({
  selection: z.object({
    mode: z.enum(["explicit", "previous_version"]),
    baselineAgentVersionId: z.uuid(),
    resolved: z.array(
      z.object({
        agentVersionId: z.uuid(),
        version: z.number().int(),
        experimentId: z.uuid(),
        isBaseline: z.boolean(),
      }),
    ),
    warnings: z.array(z.string()),
  }),
});

export type CompareVersionsInput = z.infer<typeof compareVersionsInput>;
