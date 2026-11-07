import { z } from "zod";

const nameSchema = z.string().trim().min(2).max(80);
const descriptionSchema = z.string().trim().max(500);

export const createWorkspaceInput = z.object({
  name: nameSchema,
  description: descriptionSchema.nullish(),
});

export const updateWorkspaceInput = z.object({
  id: z.uuid(),
  name: nameSchema.optional(),
  description: descriptionSchema.nullish(),
});

export const workspaceIdInput = z.object({ id: z.uuid() });

export const workspaceOutput = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export const workspaceWithRoleOutput = workspaceOutput.extend({
  role: z.enum(["owner", "admin", "member"]),
});

export const workspaceListOutput = z.array(workspaceWithRoleOutput);

export const deleteOutput = z.object({ success: z.literal(true) });

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceInput>;
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceInput>;
