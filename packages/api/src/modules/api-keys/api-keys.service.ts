import { createHash, randomBytes } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { desc, eq } from "drizzle-orm";
import { apiKeysTable, projectsTable } from "@hornet/db/schema";
import { requireProjectRole } from "../../lib/project-access";
import type { Context } from "../../trpc/context";
import type { CreateApiKeyInput } from "./api-keys.schema";

const apiKeyColumns = {
  id: apiKeysTable.id,
  projectId: apiKeysTable.projectId,
  name: apiKeysTable.name,
  keyPrefix: apiKeysTable.keyPrefix,
  access: apiKeysTable.access,
  expiresAt: apiKeysTable.expiresAt,
  lastUsedAt: apiKeysTable.lastUsedAt,
  createdAt: apiKeysTable.createdAt,
};

function toApiKeyOutput<
  T extends { createdAt: Date; expiresAt: Date | null; lastUsedAt: Date | null; access: string },
>(apiKey: T) {
  return {
    ...apiKey,
    access: apiKey.access === "read" ? ("read" as const) : ("write" as const),
    expiresAt: apiKey.expiresAt?.toISOString() ?? null,
    lastUsedAt: apiKey.lastUsedAt?.toISOString() ?? null,
    createdAt: apiKey.createdAt.toISOString(),
  };
}

function generateApiKey() {
  const key = `hrnt_${randomBytes(32).toString("base64url")}`;

  return {
    key,
    keyPrefix: key.slice(0, 12),
    keyHash: createHash("sha256").update(key).digest("hex"),
  };
}

export async function createApiKey(ctx: Context, userId: string, input: CreateApiKeyInput) {
  await requireProjectRole(ctx, userId, input.projectId, ["owner", "admin"]);

  const { key, keyPrefix, keyHash } = generateApiKey();

  const [created] = await ctx.db
    .insert(apiKeysTable)
    .values({
      projectId: input.projectId,
      name: input.name,
      keyPrefix,
      keyHash,
      access: input.access,
      expiresAt: input.expiresInDays
        ? new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000)
        : null,
    })
    .returning(apiKeyColumns);

  if (!created) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Failed to create API key",
    });
  }

  return { ...toApiKeyOutput(created), key };
}

export async function listApiKeys(ctx: Context, userId: string, projectId: string) {
  await requireProjectRole(ctx, userId, projectId);

  const apiKeys = await ctx.db
    .select(apiKeyColumns)
    .from(apiKeysTable)
    .where(eq(apiKeysTable.projectId, projectId))
    .orderBy(desc(apiKeysTable.createdAt));

  return apiKeys.map(toApiKeyOutput);
}

export async function revokeApiKey(ctx: Context, userId: string, apiKeyId: string) {
  const [apiKey] = await ctx.db
    .select({ projectId: apiKeysTable.projectId })
    .from(apiKeysTable)
    .where(eq(apiKeysTable.id, apiKeyId))
    .limit(1);

  if (!apiKey) {
    throw new TRPCError({ code: "NOT_FOUND", message: "API key not found" });
  }

  await requireProjectRole(ctx, userId, apiKey.projectId, ["owner", "admin"]);

  await ctx.db.delete(apiKeysTable).where(eq(apiKeysTable.id, apiKeyId));

  return { success: true as const };
}

/** For API-key callers only: which key this is and which project it can act on. */
export async function whoami(ctx: Context) {
  if (!ctx.apiKey) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "whoami is for API keys; signed-in users can list their workspaces instead",
    });
  }
  const [row] = await ctx.db
    .select({
      keyId: apiKeysTable.id,
      keyName: apiKeysTable.name,
      keyPrefix: apiKeysTable.keyPrefix,
      access: apiKeysTable.access,
      expiresAt: apiKeysTable.expiresAt,
      projectId: projectsTable.id,
      projectName: projectsTable.name,
      projectDescription: projectsTable.description,
    })
    .from(apiKeysTable)
    .innerJoin(projectsTable, eq(projectsTable.id, apiKeysTable.projectId))
    .where(eq(apiKeysTable.id, ctx.apiKey.id))
    .limit(1);
  if (!row) throw new TRPCError({ code: "UNAUTHORIZED", message: "API key not found" });
  return {
    keyId: row.keyId,
    keyName: row.keyName,
    keyPrefix: row.keyPrefix,
    access: row.access === "read" ? ("read" as const) : ("write" as const),
    expiresAt: row.expiresAt?.toISOString() ?? null,
    project: { id: row.projectId, name: row.projectName, description: row.projectDescription },
  };
}
