import {
  createExperiment,
  deleteExperiment,
  getExperiment,
  listExperiments,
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
  start: protectedProcedure
    .input(experimentIdInput)
    .output(deleteOutput)
    .mutation(({ ctx, input }) => startExperiment(ctx, ctx.user.id, input.id)),
  cancel: protectedProcedure
    .input(experimentIdInput)
    .output(deleteOutput)
    .mutation(({ ctx, input }) => cancelExperiment(ctx, ctx.user.id, input.id)),
  retryFailed: protectedProcedure
    .input(experimentIdInput)
    .output(deleteOutput)
    .mutation(({ ctx, input }) => retryFailedTasks(ctx, ctx.user.id, input.id)),
  progress: protectedProcedure
    .input(experimentIdInput)
    .output(executionProgressOutput)
    .query(({ ctx, input }) => getExecutionProgress(ctx, ctx.user.id, input.id)),
  tasks: protectedProcedure
    .input(taskListInput)
    .output(taskListOutput)
    .query(({ ctx, input }) => listTasks(ctx, ctx.user.id, input)),
  task: protectedProcedure
    .input(taskDetailInput)
    .output(taskDetailOutput)
    .query(({ ctx, input }) => getTaskDetail(ctx, ctx.user.id, input.id)),
  metrics: protectedProcedure
    .input(metricsInput)
    .output(experimentMetricsOutput)
    .query(({ ctx, input }) => getExperimentMetrics(ctx, ctx.user.id, input.experimentId)),
  results: protectedProcedure
    .input(resultsInput)
    .output(resultsOutput)
    .query(({ ctx, input }) => listExperimentResults(ctx, ctx.user.id, input)),
  compare: protectedProcedure
    .input(compareExperimentsInput)
    .output(compareExperimentsOutput)
    .query(({ ctx, input }) => compareExperiments(ctx, ctx.user.id, input)),
  comparable: protectedProcedure
    .input(comparableExperimentsInput)
    .output(comparableExperimentsOutput)
    .query(({ ctx, input }) => listComparableExperiments(ctx, ctx.user.id, input.projectId)),
  compareVersions: protectedProcedure
    .input(compareVersionsInput)
    .output(compareVersionsOutput)
    .query(({ ctx, input }) => compareAgentVersions(ctx, ctx.user.id, input)),
});
