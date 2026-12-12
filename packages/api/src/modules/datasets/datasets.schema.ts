import { z } from "zod";

const nameSchema = z.string().trim().min(2).max(80);
const descriptionSchema = z.string().trim().max(500);

const datasetItemInput = z.object({
  externalId: z.string().trim().min(1).max(200),
  // stored as NOT NULL jsonb; reject here instead of failing the insert with a 500
  input: z.unknown().refine((value) => value !== undefined && value !== null, {
    error: "input is required",
  }),
  expected: z.unknown().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const createDatasetInput = z.object({
  projectId: z.uuid(),
  name: nameSchema,
  description: descriptionSchema.nullish(),
});

export const updateDatasetInput = z.object({
  id: z.uuid(),
  name: nameSchema.optional(),
  description: descriptionSchema.nullish(),
});

export const datasetIdInput = z.object({ id: z.uuid() });
export const projectDatasetsInput = z.object({ projectId: z.uuid() });

export const createDatasetVersionInput = z.object({
  datasetId: z.uuid(),
  items: z.array(datasetItemInput).min(1).max(10000),
});

export const versionIdInput = z.object({ id: z.uuid() });
export const datasetVersionsInput = z.object({ datasetId: z.uuid() });

export const datasetOutput = z.object({
  id: z.uuid(),
  projectId: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const datasetListOutput = z.array(datasetOutput);

export const datasetVersionOutput = z.object({
  id: z.uuid(),
  datasetId: z.uuid(),
  version: z.number().int(),
  contentHash: z.string(),
  createdAt: z.iso.datetime(),
});

export const datasetVersionListOutput = z.array(datasetVersionOutput);

export const datasetItemOutput = z.object({
  id: z.uuid(),
  externalId: z.string(),
  input: z.unknown(),
  expected: z.unknown().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  position: z.number().int(),
  createdAt: z.iso.datetime(),
});

export const datasetItemListOutput = z.array(datasetItemOutput);

export type CreateDatasetInput = z.infer<typeof createDatasetInput>;
export type UpdateDatasetInput = z.infer<typeof updateDatasetInput>;
export type CreateDatasetVersionInput = z.infer<typeof createDatasetVersionInput>;
