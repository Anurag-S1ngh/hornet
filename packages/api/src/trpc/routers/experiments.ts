import {
  createExperiment,
  deleteExperiment,
  getExperiment,
  listExperiments,
  searchExperiments,
  updateExperiment,
} from "../../modules/experiments/experiments.service";
import {
  cancelExperiment,
  getExecutionProgress,
  getTaskDetail,
  listTasks,
  retryFailedTasks,
  startExperiment,
} from "../../modules/execution/dispatcher.service";
import {
  compareExperimentsInput,
  compareExperimentsOutput,
  comparableExperimentsInput,
  comparableExperimentsOutput,
} from "../../modules/comparison/comparison.schema";
import {
  compareExperiments,
  listComparableExperiments,
} from "../../modules/comparison/comparison.service";
import {
  compareVersionsInput,
  compareVersionsOutput,
} from "../../modules/comparison/version-comparison.schema";
import { compareAgentVersions } from "../../modules/comparison/version-comparison.service";
import {
  executionProgressOutput,
  taskDetailInput,
  taskDetailOutput,
  taskListInput,
  taskListOutput,
} from "../../modules/execution/execution.schema";
import {
  experimentMetricsOutput,
  metricsInput,
  resultsInput,
  resultsOutput,
} from "../../modules/scoring/scoring.schema";
import { getExperimentMetrics, listExperimentResults } from "../../modules/scoring/scoring.service";
import {
  createExperimentInput,
  experimentDetailOutput,
  experimentIdInput,
  experimentListOutput,
  experimentPageOutput,
  searchExperimentsInput,
  experimentOutput,
  projectExperimentsInput,
  updateExperimentInput,
} from "../../modules/experiments/experiments.schema";
import { deleteOutput } from "../../modules/workspaces/workspaces.schema";
import { router } from "../init";
import { projectProcedure, protectedProcedure } from "../middleware/auth";

export const experimentsRouter = router({
  create: projectProcedure
    .input(createExperimentInput)
    .output(experimentOutput)
    .mutation(({ ctx, input }) => createExperiment(ctx, ctx.actorId, input)),
  list: projectProcedure
    .input(projectExperimentsInput)
    .output(experimentListOutput)
    .query(({ ctx, input }) => listExperiments(ctx, ctx.actorId, input.projectId)),
  search: projectProcedure
    .input(searchExperimentsInput)
    .output(experimentPageOutput)
    .query(({ ctx, input }) => searchExperiments(ctx, ctx.actorId, input)),
  get: projectProcedure
    .input(experimentIdInput)
    .output(experimentDetailOutput)
    .query(({ ctx, input }) => getExperiment(ctx, ctx.actorId, input.id)),
  update: protectedProcedure
    .input(updateExperimentInput)
    .output(experimentOutput)
    .mutation(({ ctx, input }) => updateExperiment(ctx, ctx.user.id, input)),
  delete: protectedProcedure
    .input(experimentIdInput)
    .output(deleteOutput)
    .mutation(({ ctx, input }) => deleteExperiment(ctx, ctx.user.id, input.id)),
  start: projectProcedure
    .input(experimentIdInput)
    .output(deleteOutput)
    .mutation(({ ctx, input }) => startExperiment(ctx, ctx.actorId, input.id)),
  cancel: projectProcedure
    .input(experimentIdInput)
    .output(deleteOutput)
    .mutation(({ ctx, input }) => cancelExperiment(ctx, ctx.actorId, input.id)),
  retryFailed: projectProcedure
    .input(experimentIdInput)
    .output(deleteOutput)
    .mutation(({ ctx, input }) => retryFailedTasks(ctx, ctx.actorId, input.id)),
  progress: projectProcedure
    .input(experimentIdInput)
    .output(executionProgressOutput)
    .query(({ ctx, input }) => getExecutionProgress(ctx, ctx.actorId, input.id)),
  tasks: projectProcedure
    .input(taskListInput)
    .output(taskListOutput)
    .query(({ ctx, input }) => listTasks(ctx, ctx.actorId, input)),
  task: projectProcedure
    .input(taskDetailInput)
    .output(taskDetailOutput)
    .query(({ ctx, input }) => getTaskDetail(ctx, ctx.actorId, input.id)),
  metrics: projectProcedure
    .input(metricsInput)
    .output(experimentMetricsOutput)
    .query(({ ctx, input }) => getExperimentMetrics(ctx, ctx.actorId, input.experimentId)),
  results: projectProcedure
    .input(resultsInput)
    .output(resultsOutput)
    .query(({ ctx, input }) => listExperimentResults(ctx, ctx.actorId, input)),
  compare: projectProcedure
    .input(compareExperimentsInput)
    .output(compareExperimentsOutput)
    .query(({ ctx, input }) => compareExperiments(ctx, ctx.actorId, input)),
  comparable: projectProcedure
    .input(comparableExperimentsInput)
    .output(comparableExperimentsOutput)
    .query(({ ctx, input }) => listComparableExperiments(ctx, ctx.actorId, input.projectId)),
  compareVersions: projectProcedure
    .input(compareVersionsInput)
    .output(compareVersionsOutput)
    .query(({ ctx, input }) => compareAgentVersions(ctx, ctx.actorId, input)),
});
