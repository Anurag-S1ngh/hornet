import { createApiKey, listApiKeys, revokeApiKey } from "../../modules/api-keys/api-keys.service";
import {
  apiKeyIdInput,
  apiKeyListOutput,
  createdApiKeyOutput,
  createApiKeyInput,
  projectApiKeysInput,
} from "../../modules/api-keys/api-keys.schema";
import { deleteOutput } from "../../modules/workspaces/workspaces.schema";
import { router } from "../init";
import { protectedProcedure } from "../middleware/auth";

export const apiKeysRouter = router({
  create: protectedProcedure
    .input(createApiKeyInput)
    .output(createdApiKeyOutput)
    .mutation(({ ctx, input }) => createApiKey(ctx, ctx.user.id, input)),
  list: protectedProcedure
    .input(projectApiKeysInput)
    .output(apiKeyListOutput)
    .query(({ ctx, input }) => listApiKeys(ctx, ctx.user.id, input.projectId)),
  revoke: protectedProcedure
    .input(apiKeyIdInput)
    .output(deleteOutput)
    .mutation(({ ctx, input }) => revokeApiKey(ctx, ctx.user.id, input.id)),
});
