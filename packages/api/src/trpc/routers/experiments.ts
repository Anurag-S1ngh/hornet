import {
  createExperiment,
  deleteExperiment,
  getExperiment,
  listExperiments,
  updateExperiment,
} from "../../modules/experiments/experiments.service";
import {
  createExperimentInput,
  experimentDetailOutput,
  experimentIdInput,
  experimentListOutput,
  experimentOutput,
  projectExperimentsInput,
  updateExperimentInput,
} from "../../modules/experiments/experiments.schema";
import { deleteOutput } from "../../modules/workspaces/workspaces.schema";
import { router } from "../init";
import { protectedProcedure } from "../middleware/auth";

export const experimentsRouter = router({
  create: protectedProcedure
    .input(createExperimentInput)
    .output(experimentOutput)
    .mutation(({ ctx, input }) => createExperiment(ctx, ctx.user.id, input)),
  list: protectedProcedure
    .input(projectExperimentsInput)
    .output(experimentListOutput)
    .query(({ ctx, input }) => listExperiments(ctx, ctx.user.id, input.projectId)),
  get: protectedProcedure
    .input(experimentIdInput)
    .output(experimentDetailOutput)
    .query(({ ctx, input }) => getExperiment(ctx, ctx.user.id, input.id)),
  update: protectedProcedure
    .input(updateExperimentInput)
    .output(experimentOutput)
    .mutation(({ ctx, input }) => updateExperiment(ctx, ctx.user.id, input)),
  delete: protectedProcedure
    .input(experimentIdInput)
    .output(deleteOutput)
    .mutation(({ ctx, input }) => deleteExperiment(ctx, ctx.user.id, input.id)),
});
