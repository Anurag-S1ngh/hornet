import { z } from "zod";

export const workspaceRoleSchema = z.enum(["owner", "admin", "member"]);

export const listMembersInput = z.object({ workspaceId: z.uuid() });

export const addMemberInput = z.object({
  workspaceId: z.uuid(),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  role: workspaceRoleSchema.default("member"),
});

export const updateMemberRoleInput = z.object({
  workspaceId: z.uuid(),
  userId: z.uuid(),
  role: workspaceRoleSchema,
});

export const removeMemberInput = z.object({
  workspaceId: z.uuid(),
  userId: z.uuid(),
});

export const memberOutput = z.object({
  userId: z.uuid(),
  name: z.string(),
  email: z.string(),
  role: workspaceRoleSchema,
  joinedAt: z.iso.datetime(),
});

export const memberListOutput = z.array(memberOutput);

export type AddMemberInput = z.infer<typeof addMemberInput>;
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleInput>;
export type RemoveMemberInput = z.infer<typeof removeMemberInput>;
