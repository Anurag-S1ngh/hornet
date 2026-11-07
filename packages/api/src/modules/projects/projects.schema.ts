import { z } from "zod";

const nameSchema = z.string().trim().min(2).max(80);
const descriptionSchema = z.string().trim().max(500);

export const createProjectInput = z.object({
  workspaceId: z.uuid(),
  name: nameSchema,
  description: descriptionSchema.nullish(),
});

export const updateProjectInput = z.object({
  id: z.uuid(),
  name: nameSchema.optional(),
  description: descriptionSchema.nullish(),
});

export const projectIdInput = z.object({ id: z.uuid() });
export const workspaceProjectsInput = z.object({ workspaceId: z.uuid() });

export const projectOutput = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export const projectListOutput = z.array(projectOutput);

export type CreateProjectInput = z.infer<typeof createProjectInput>;
export type UpdateProjectInput = z.infer<typeof updateProjectInput>;
