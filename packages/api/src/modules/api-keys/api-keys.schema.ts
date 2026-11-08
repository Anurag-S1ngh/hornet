import { z } from "zod";

const nameSchema = z.string().trim().min(2).max(80);

export const createApiKeyInput = z.object({
  projectId: z.uuid(),
  name: nameSchema,
});

export const apiKeyIdInput = z.object({ id: z.uuid() });
export const projectApiKeysInput = z.object({ projectId: z.uuid() });

export const apiKeyOutput = z.object({
  id: z.uuid(),
  projectId: z.uuid(),
  name: z.string(),
  keyPrefix: z.string(),
  createdAt: z.iso.datetime(),
});

export const createdApiKeyOutput = apiKeyOutput.extend({
  key: z.string(),
});

export const apiKeyListOutput = z.array(apiKeyOutput);

export type CreateApiKeyInput = z.infer<typeof createApiKeyInput>;
