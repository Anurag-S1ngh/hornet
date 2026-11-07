import {
  createProject,
  deleteProject,
  getProject,
  listProjects,
  updateProject,
} from "../../modules/projects/projects.service";
import {
  createProjectInput,
  projectIdInput,
  projectListOutput,
  projectOutput,
  updateProjectInput,
  workspaceProjectsInput,
} from "../../modules/projects/projects.schema";
import { deleteOutput } from "../../modules/workspaces/workspaces.schema";
import { router } from "../init";
import { protectedProcedure } from "../middleware/auth";

export const projectsRouter = router({
  create: protectedProcedure
    .input(createProjectInput)
    .output(projectOutput)
    .mutation(({ ctx, input }) => createProject(ctx, ctx.user.id, input)),
  list: protectedProcedure
    .input(workspaceProjectsInput)
    .output(projectListOutput)
    .query(({ ctx, input }) => listProjects(ctx, ctx.user.id, input.workspaceId)),
  get: protectedProcedure
    .input(projectIdInput)
    .output(projectOutput)
    .query(({ ctx, input }) => getProject(ctx, ctx.user.id, input.id)),
  update: protectedProcedure
    .input(updateProjectInput)
    .output(projectOutput)
    .mutation(({ ctx, input }) => updateProject(ctx, ctx.user.id, input)),
  delete: protectedProcedure
    .input(projectIdInput)
    .output(deleteOutput)
    .mutation(({ ctx, input }) => deleteProject(ctx, ctx.user.id, input.id)),
});
