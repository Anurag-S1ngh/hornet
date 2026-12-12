import {
  createEvaluator,
  createEvaluatorVersion,
  deleteEvaluator,
  getEvaluator,
  listEvaluators,
  listEvaluatorVersions,
  listProjectEvaluatorVersions,
  updateEvaluator,
} from "../../modules/evaluators/evaluators.service";
import {
  createEvaluatorInput,
  createEvaluatorVersionInput,
  evaluatorIdInput,
  evaluatorListOutput,
  evaluatorOutput,
  evaluatorVersionListOutput,
  evaluatorVersionOutput,
  evaluatorVersionsInput,
  projectEvaluatorVersionListOutput,
  projectEvaluatorsInput,
  updateEvaluatorInput,
} from "../../modules/evaluators/evaluators.schema";
import { deleteOutput } from "../../modules/workspaces/workspaces.schema";
import { router } from "../init";
import { projectProcedure, protectedProcedure } from "../middleware/auth";

export const evaluatorsRouter = router({
  create: protectedProcedure
    .input(createEvaluatorInput)
    .output(evaluatorOutput)
    .mutation(({ ctx, input }) => createEvaluator(ctx, ctx.user.id, input)),
  list: projectProcedure
    .input(projectEvaluatorsInput)
    .output(evaluatorListOutput)
    .query(({ ctx, input }) => listEvaluators(ctx, ctx.actorId, input.projectId)),
  get: projectProcedure
    .input(evaluatorIdInput)
    .output(evaluatorOutput)
    .query(({ ctx, input }) => getEvaluator(ctx, ctx.actorId, input.id)),
  update: protectedProcedure
    .input(updateEvaluatorInput)
    .output(evaluatorOutput)
    .mutation(({ ctx, input }) => updateEvaluator(ctx, ctx.user.id, input)),
  delete: protectedProcedure
    .input(evaluatorIdInput)
    .output(deleteOutput)
    .mutation(({ ctx, input }) => deleteEvaluator(ctx, ctx.user.id, input.id)),
  createVersion: protectedProcedure
    .input(createEvaluatorVersionInput)
    .output(evaluatorVersionOutput)
    .mutation(({ ctx, input }) => createEvaluatorVersion(ctx, ctx.user.id, input)),
  listVersions: projectProcedure
    .input(evaluatorVersionsInput)
    .output(evaluatorVersionListOutput)
    .query(({ ctx, input }) => listEvaluatorVersions(ctx, ctx.actorId, input.evaluatorId)),
  listProjectVersions: projectProcedure
    .input(projectEvaluatorsInput)
    .output(projectEvaluatorVersionListOutput)
    .query(({ ctx, input }) => listProjectEvaluatorVersions(ctx, ctx.actorId, input.projectId)),
});
