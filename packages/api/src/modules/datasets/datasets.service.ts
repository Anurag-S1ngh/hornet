import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { desc, eq, max } from "drizzle-orm";
import { datasetItemsTable, datasetsTable, datasetVersionsTable } from "@hornet/db/schema";
import { isForeignKeyViolation, isUniqueViolation } from "../../lib/db-errors";
import { requireProjectRole } from "../../lib/project-access";
import type { WorkspaceRole } from "../../lib/workspace-access";
import type { Context } from "../../trpc/context";
import type {
  CreateDatasetInput,
  CreateDatasetVersionInput,
  UpdateDatasetInput,
} from "./datasets.schema";

const datasetColumns = {
  id: datasetsTable.id,
  projectId: datasetsTable.projectId,
  name: datasetsTable.name,
  description: datasetsTable.description,
  createdAt: datasetsTable.createdAt,
  updatedAt: datasetsTable.updatedAt,
};

const versionColumns = {
  id: datasetVersionsTable.id,
  datasetId: datasetVersionsTable.datasetId,
  version: datasetVersionsTable.version,
  contentHash: datasetVersionsTable.contentHash,
  createdAt: datasetVersionsTable.createdAt,
};

const itemColumns = {
  id: datasetItemsTable.id,
  externalId: datasetItemsTable.externalId,
  input: datasetItemsTable.input,
  expected: datasetItemsTable.expected,
  metadata: datasetItemsTable.metadata,
  position: datasetItemsTable.position,
  createdAt: datasetItemsTable.createdAt,
};

function toDatasetOutput<T extends { createdAt: Date; updatedAt: Date }>(dataset: T) {
  return {
    ...dataset,
    createdAt: dataset.createdAt.toISOString(),
    updatedAt: dataset.updatedAt.toISOString(),
  };
}

function toVersionOutput<T extends { createdAt: Date }>(version: T) {
  return { ...version, createdAt: version.createdAt.toISOString() };
}

function toItemOutput<T extends { createdAt: Date }>(item: T) {
  return { ...item, createdAt: item.createdAt.toISOString() };
}

async function findDataset(ctx: Context, datasetId: string) {
  const [dataset] = await ctx.db
    .select(datasetColumns)
    .from(datasetsTable)
    .where(eq(datasetsTable.id, datasetId))
    .limit(1);

  if (!dataset) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Dataset not found" });
  }

  return dataset;
}

async function requireDatasetRole(
  ctx: Context,
  userId: string,
  datasetId: string,
  roles?: WorkspaceRole[],
) {
  const dataset = await findDataset(ctx, datasetId);
  await requireProjectRole(ctx, userId, dataset.projectId, roles);

  return dataset;
}

export async function createDataset(ctx: Context, userId: string, input: CreateDatasetInput) {
  await requireProjectRole(ctx, userId, input.projectId, ["owner", "admin"]);

  try {
    const [dataset] = await ctx.db
      .insert(datasetsTable)
      .values({
        projectId: input.projectId,
        name: input.name,
        description: input.description ?? null,
      })
      .returning(datasetColumns);

    if (!dataset) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Failed to create dataset",
      });
    }

    return toDatasetOutput(dataset);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "A dataset with this name already exists in the project",
      });
    }

    throw error;
  }
}

export async function listDatasets(ctx: Context, userId: string, projectId: string) {
  await requireProjectRole(ctx, userId, projectId);

  const datasets = await ctx.db
    .select(datasetColumns)
    .from(datasetsTable)
    .where(eq(datasetsTable.projectId, projectId))
    .orderBy(desc(datasetsTable.createdAt));

  return datasets.map(toDatasetOutput);
}

export async function getDataset(ctx: Context, userId: string, datasetId: string) {
  const dataset = await requireDatasetRole(ctx, userId, datasetId);

  return toDatasetOutput(dataset);
}

export async function updateDataset(ctx: Context, userId: string, input: UpdateDatasetInput) {
  const dataset = await requireDatasetRole(ctx, userId, input.id, ["owner", "admin"]);

  const values: { name?: string; description?: string | null } = {};
  if (input.name !== undefined) {
    values.name = input.name;
  }
  if (input.description !== undefined) {
    values.description = input.description ?? null;
  }

  if (Object.keys(values).length === 0) {
    return toDatasetOutput(dataset);
  }

  try {
    const [updated] = await ctx.db
      .update(datasetsTable)
      .set(values)
      .where(eq(datasetsTable.id, input.id))
      .returning(datasetColumns);

    if (!updated) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Dataset not found" });
    }

    return toDatasetOutput(updated);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "A dataset with this name already exists in the project",
      });
    }

    throw error;
  }
}

export async function deleteDataset(ctx: Context, userId: string, datasetId: string) {
  await requireDatasetRole(ctx, userId, datasetId, ["owner", "admin"]);

  try {
    await ctx.db.delete(datasetsTable).where(eq(datasetsTable.id, datasetId));
    return { success: true as const };
  } catch (error) {
    if (isForeignKeyViolation(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "This dataset is referenced by an experiment and can’t be deleted",
      });
    }
    throw error;
  }
}

export async function createDatasetVersion(
  ctx: Context,
  userId: string,
  input: CreateDatasetVersionInput,
) {
  await requireDatasetRole(ctx, userId, input.datasetId, ["owner", "admin"]);

  const contentHash = createHash("sha256").update(JSON.stringify(input.items)).digest("hex");

  try {
    const version = await ctx.db.transaction(async (tx) => {
      const [current] = await tx
        .select({ latest: max(datasetVersionsTable.version) })
        .from(datasetVersionsTable)
        .where(eq(datasetVersionsTable.datasetId, input.datasetId));

      const nextVersion = Number(current?.latest ?? 0) + 1;

      const [created] = await tx
        .insert(datasetVersionsTable)
        .values({
          datasetId: input.datasetId,
          version: nextVersion,
          contentHash,
        })
        .returning(versionColumns);

      if (!created) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to create dataset version",
        });
      }

      await tx.insert(datasetItemsTable).values(
        input.items.map((item, position) => ({
          datasetVersionId: created.id,
          externalId: item.externalId,
          input: item.input,
          expected: item.expected ?? null,
          metadata: item.metadata ?? {},
          position,
        })),
      );

      return created;
    });

    return toVersionOutput(version);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "Dataset items must have unique external ids",
      });
    }

    throw error;
  }
}

export async function listDatasetVersions(ctx: Context, userId: string, datasetId: string) {
  await requireDatasetRole(ctx, userId, datasetId);

  const versions = await ctx.db
    .select(versionColumns)
    .from(datasetVersionsTable)
    .where(eq(datasetVersionsTable.datasetId, datasetId))
    .orderBy(desc(datasetVersionsTable.version));

  return versions.map(toVersionOutput);
}

export async function listDatasetItems(ctx: Context, userId: string, versionId: string) {
  const [version] = await ctx.db
    .select({ datasetId: datasetVersionsTable.datasetId })
    .from(datasetVersionsTable)
    .where(eq(datasetVersionsTable.id, versionId))
    .limit(1);

  if (!version) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Dataset version not found" });
  }

  await requireDatasetRole(ctx, userId, version.datasetId);

  const items = await ctx.db
    .select(itemColumns)
    .from(datasetItemsTable)
    .where(eq(datasetItemsTable.datasetVersionId, versionId))
    .orderBy(datasetItemsTable.position);

  return items.map(toItemOutput);
}
