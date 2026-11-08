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
import { protectedProcedure } from "../middleware/auth";

export const datasetsRouter = router({
  create: protectedProcedure
    .input(createDatasetInput)
    .output(datasetOutput)
    .mutation(({ ctx, input }) => createDataset(ctx, ctx.user.id, input)),
  list: protectedProcedure
    .input(projectDatasetsInput)
    .output(datasetListOutput)
    .query(({ ctx, input }) => listDatasets(ctx, ctx.user.id, input.projectId)),
  get: protectedProcedure
    .input(datasetIdInput)
    .output(datasetOutput)
    .query(({ ctx, input }) => getDataset(ctx, ctx.user.id, input.id)),
  update: protectedProcedure
    .input(updateDatasetInput)
    .output(datasetOutput)
    .mutation(({ ctx, input }) => updateDataset(ctx, ctx.user.id, input)),
  delete: protectedProcedure
    .input(datasetIdInput)
    .output(deleteOutput)
    .mutation(({ ctx, input }) => deleteDataset(ctx, ctx.user.id, input.id)),
  createVersion: protectedProcedure
    .input(createDatasetVersionInput)
    .output(datasetVersionOutput)
    .mutation(({ ctx, input }) => createDatasetVersion(ctx, ctx.user.id, input)),
  listVersions: protectedProcedure
    .input(datasetVersionsInput)
    .output(datasetVersionListOutput)
    .query(({ ctx, input }) => listDatasetVersions(ctx, ctx.user.id, input.datasetId)),
  listItems: protectedProcedure
    .input(versionIdInput)
    .output(datasetItemListOutput)
    .query(({ ctx, input }) => listDatasetItems(ctx, ctx.user.id, input.id)),
});
