import {
  createDataset,
  createDatasetVersion,
  deleteDataset,
  getDataset,
  listDatasetItems,
  listDatasets,
  listDatasetVersions,
  updateDataset,
} from "../../modules/datasets/datasets.service";
import {
  createDatasetInput,
  createDatasetVersionInput,
  datasetIdInput,
  datasetItemListOutput,
  datasetListOutput,
  datasetOutput,
  datasetVersionListOutput,
  datasetVersionOutput,
  datasetVersionsInput,
  projectDatasetsInput,
  updateDatasetInput,
  versionIdInput,
} from "../../modules/datasets/datasets.schema";
import { deleteOutput } from "../../modules/workspaces/workspaces.schema";
import { router } from "../init";
import { projectProcedure, protectedProcedure } from "../middleware/auth";

export const datasetsRouter = router({
  create: protectedProcedure
    .input(createDatasetInput)
    .output(datasetOutput)
    .mutation(({ ctx, input }) => createDataset(ctx, ctx.user.id, input)),
  list: projectProcedure
    .input(projectDatasetsInput)
    .output(datasetListOutput)
    .query(({ ctx, input }) => listDatasets(ctx, ctx.actorId, input.projectId)),
  get: projectProcedure
    .input(datasetIdInput)
    .output(datasetOutput)
    .query(({ ctx, input }) => getDataset(ctx, ctx.actorId, input.id)),
  update: protectedProcedure
    .input(updateDatasetInput)
    .output(datasetOutput)
    .mutation(({ ctx, input }) => updateDataset(ctx, ctx.user.id, input)),
  delete: protectedProcedure
    .input(datasetIdInput)
    .output(deleteOutput)
    .mutation(({ ctx, input }) => deleteDataset(ctx, ctx.user.id, input.id)),
  createVersion: projectProcedure
    .input(createDatasetVersionInput)
    .output(datasetVersionOutput)
    .mutation(({ ctx, input }) => createDatasetVersion(ctx, ctx.actorId, input)),
  listVersions: projectProcedure
    .input(datasetVersionsInput)
    .output(datasetVersionListOutput)
    .query(({ ctx, input }) => listDatasetVersions(ctx, ctx.actorId, input.datasetId)),
  listItems: projectProcedure
    .input(versionIdInput)
    .output(datasetItemListOutput)
    .query(({ ctx, input }) => listDatasetItems(ctx, ctx.actorId, input.id)),
});
