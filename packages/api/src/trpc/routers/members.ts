import {
  addMemberInput,
  invitationIdInput,
  invitationListOutput,
  invitationPreviewOutput,
  invitationTokenInput,
  inviteMemberInput,
  inviteResultOutput,
  listMembersInput,
  memberListOutput,
  memberOutput,
  removeMemberInput,
  updateMemberRoleInput,
} from "../../modules/workspaces/members.schema";
import {
  addMember,
  listMembers,
  removeMember,
  updateMemberRole,
} from "../../modules/workspaces/members.service";
import {
  acceptInvitation,
  inviteMember,
  listInvitations,
  previewInvitation,
  revokeInvitation,
} from "../../modules/workspaces/invitations.service";
import { deleteOutput } from "../../modules/workspaces/workspaces.schema";
import { z } from "zod";
import { router } from "../init";
import { protectedProcedure } from "../middleware/auth";
import { publicProcedure } from "../init";

export const membersRouter = router({
  list: protectedProcedure
    .input(listMembersInput)
    .output(memberListOutput)
    .query(({ ctx, input }) => listMembers(ctx, ctx.user.id, input.workspaceId)),
  add: protectedProcedure
    .input(addMemberInput)
    .output(memberOutput)
    .mutation(({ ctx, input }) => addMember(ctx, ctx.user.id, input)),
  updateRole: protectedProcedure
    .input(updateMemberRoleInput)
    .output(deleteOutput)
    .mutation(({ ctx, input }) => updateMemberRole(ctx, ctx.user.id, input)),
  invite: protectedProcedure
    .input(inviteMemberInput)
    .output(inviteResultOutput)
    .mutation(({ ctx, input }) => inviteMember(ctx, ctx.user.id, input)),
  invitations: protectedProcedure
    .input(listMembersInput)
    .output(invitationListOutput)
    .query(({ ctx, input }) => listInvitations(ctx, ctx.user.id, input.workspaceId)),
  revokeInvitation: protectedProcedure
    .input(invitationIdInput)
    .output(deleteOutput)
    .mutation(({ ctx, input }) => revokeInvitation(ctx, ctx.user.id, input.id)),
  previewInvitation: publicProcedure
    .input(invitationTokenInput)
    .output(invitationPreviewOutput)
    .query(({ ctx, input }) => previewInvitation(ctx, input.token)),
  acceptInvitation: protectedProcedure
    .input(invitationTokenInput)
    .output(z.object({ workspaceId: z.uuid() }))
    .mutation(({ ctx, input }) => acceptInvitation(ctx, ctx.user.id, input.token)),
  remove: protectedProcedure
    .input(removeMemberInput)
    .output(deleteOutput)
    .mutation(({ ctx, input }) => removeMember(ctx, ctx.user.id, input)),
});
