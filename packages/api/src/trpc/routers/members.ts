import {
  addMemberInput,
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
import { deleteOutput } from "../../modules/workspaces/workspaces.schema";
import { router } from "../init";
import { protectedProcedure } from "../middleware/auth";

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
  remove: protectedProcedure
    .input(removeMemberInput)
    .output(deleteOutput)
    .mutation(({ ctx, input }) => removeMember(ctx, ctx.user.id, input)),
});
