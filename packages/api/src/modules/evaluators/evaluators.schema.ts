import { z } from "zod";

const nameSchema = z.string().trim().min(2).max(80);

export const evaluatorKindSchema = z.string().min(1).max(64);

export const evaluatorKindOutput = z.object({
  id: z.string(),
  label: z.string(),
  configSchema: z.record(z.string(), z.unknown()),
  isActive: z.boolean(),
});

export const evaluatorKindListOutput = z.array(evaluatorKindOutput);

export const createEvaluatorInput = z.object({
  projectId: z.uuid(),
  name: nameSchema,
});

export const updateEvaluatorInput = z.object({
  id: z.uuid(),
  name: nameSchema.optional(),
});

export const evaluatorIdInput = z.object({ id: z.uuid() });
export const projectEvaluatorsInput = z.object({ projectId: z.uuid() });

export const createEvaluatorVersionInput = z.object({
  evaluatorId: z.uuid(),
  kind: evaluatorKindSchema,
  config: z.record(z.string(), z.unknown()),
});

export const evaluatorVersionsInput = z.object({ evaluatorId: z.uuid() });

export const evaluatorOutput = z.object({
  id: z.uuid(),
  projectId: z.uuid(),
  name: z.string(),
  createdAt: z.iso.datetime(),
});

export const evaluatorListOutput = z.array(evaluatorOutput);

export const evaluatorVersionOutput = z.object({
  id: z.uuid(),
  evaluatorId: z.uuid(),
  version: z.number().int(),
  kind: evaluatorKindSchema,
  config: z.record(z.string(), z.unknown()),
  createdAt: z.iso.datetime(),
});

export const evaluatorVersionListOutput = z.array(evaluatorVersionOutput);

export const projectEvaluatorVersionOutput = z.object({
  id: z.uuid(),
  evaluatorId: z.uuid(),
  evaluatorName: z.string(),
  version: z.number().int(),
  kind: z.string(),
  config: z.record(z.string(), z.unknown()),
  createdAt: z.iso.datetime(),
});

export const projectEvaluatorVersionListOutput = z.array(projectEvaluatorVersionOutput);

/** Run an unsaved version once on a sample, to check its config (and reach its endpoint) before saving. */
export const tryEvaluatorVersionInput = z.object({
  evaluatorId: z.uuid(),
  kind: evaluatorKindSchema,
  config: z.record(z.string(), z.unknown()),
  sample: z.object({
    input: z.unknown(),
    expected: z.unknown(),
    output: z.unknown(),
  }),
});

export const tryEvaluatorVersionOutput = z.object({
  status: z.enum(["succeeded", "failed", "skipped"]),
  score: z.number().nullable(),
  reason: z.string(),
  latencyMs: z.number().int(),
});

export type TryEvaluatorVersionInput = z.infer<typeof tryEvaluatorVersionInput>;
export type CreateEvaluatorInput = z.infer<typeof createEvaluatorInput>;
export type UpdateEvaluatorInput = z.infer<typeof updateEvaluatorInput>;
export type CreateEvaluatorVersionInput = z.infer<typeof createEvaluatorVersionInput>;
