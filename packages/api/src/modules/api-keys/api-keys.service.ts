import { createHash, randomBytes } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { desc, eq } from "drizzle-orm";
import { apiKeysTable } from "@hornet/db/schema";
import { requireProjectRole } from "../../lib/project-access";
import type { Context } from "../../trpc/context";
import type { CreateApiKeyInput } from "./api-keys.schema";

const apiKeyColumns = {
  id: apiKeysTable.id,
  projectId: apiKeysTable.projectId,
  name: apiKeysTable.name,
  keyPrefix: apiKeysTable.keyPrefix,
  createdAt: apiKeysTable.createdAt,
};

function toApiKeyOutput<T extends { createdAt: Date }>(apiKey: T) {
  return { ...apiKey, createdAt: apiKey.createdAt.toISOString() };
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
