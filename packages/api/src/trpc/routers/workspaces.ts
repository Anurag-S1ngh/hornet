import {
  createWorkspace,
  deleteWorkspace,
  getWorkspace,
  listWorkspaces,
  updateWorkspace,
} from "../../modules/workspaces/workspaces.service";
import {
  createWorkspaceInput,
  deleteOutput,
  updateWorkspaceInput,
  workspaceIdInput,
  workspaceListOutput,
  workspaceOutput,
  workspaceWithRoleOutput,
} from "../../modules/workspaces/workspaces.schema";
import { router } from "../init";
import { protectedProcedure } from "../middleware/auth";

export const workspacesRouter = router({
  create: protectedProcedure
    .input(createWorkspaceInput)
    .output(workspaceOutput)
    .mutation(({ ctx, input }) => createWorkspace(ctx, ctx.user.id, input)),
  list: protectedProcedure
    .output(workspaceListOutput)
    .query(({ ctx }) => listWorkspaces(ctx, ctx.user.id)),
  get: protectedProcedure
    .input(workspaceIdInput)
    .output(workspaceWithRoleOutput)
    .query(({ ctx, input }) => getWorkspace(ctx, ctx.user.id, input.id)),
  update: protectedProcedure
    .input(updateWorkspaceInput)
    .output(workspaceOutput)
    .mutation(({ ctx, input }) => updateWorkspace(ctx, ctx.user.id, input)),
  delete: protectedProcedure
    .input(workspaceIdInput)
    .output(deleteOutput)
    .mutation(({ ctx, input }) => deleteWorkspace(ctx, ctx.user.id, input.id)),
});
