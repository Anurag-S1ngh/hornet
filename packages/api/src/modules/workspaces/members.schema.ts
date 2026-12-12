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

export const inviteMemberInput = addMemberInput;
export const invitationTokenInput = z.object({ token: z.string().min(20).max(200) });
export const invitationIdInput = z.object({ id: z.uuid() });

export const inviteResultOutput = z.discriminatedUnion("status", [
  z.object({ status: z.literal("added"), member: memberOutput }),
  z.object({ status: z.literal("invited"), email: z.string() }),
]);

export const invitationOutput = z.object({
  id: z.uuid(),
  email: z.string(),
  role: workspaceRoleSchema,
  invitedBy: z.string().nullable(),
  expiresAt: z.iso.datetime(),
  expired: z.boolean(),
});

export const invitationListOutput = z.array(invitationOutput);

export const invitationPreviewOutput = z.object({
  workspaceName: z.string(),
  invitedBy: z.string().nullable(),
  role: workspaceRoleSchema,
  email: z.string(),
});

export type InviteMemberInput = z.infer<typeof inviteMemberInput>;
