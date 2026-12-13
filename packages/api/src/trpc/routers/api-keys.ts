import {
  createApiKey,
  listApiKeys,
  revokeApiKey,
  whoami,
} from "../../modules/api-keys/api-keys.service";
import {
  apiKeyIdInput,
  apiKeyListOutput,
  createdApiKeyOutput,
  createApiKeyInput,
  projectApiKeysInput,
  whoamiOutput,
} from "../../modules/api-keys/api-keys.schema";
import { deleteOutput } from "../../modules/workspaces/workspaces.schema";
import { router } from "../init";
import { projectProcedure, protectedProcedure } from "../middleware/auth";

export const apiKeysRouter = router({
  whoami: projectProcedure.output(whoamiOutput).query(({ ctx }) => whoami(ctx)),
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
