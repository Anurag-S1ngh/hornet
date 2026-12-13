import { z } from "zod";

const nameSchema = z.string().trim().min(2).max(80);

export const apiKeyAccessSchema = z.enum(["read", "write"]);

export const createApiKeyInput = z.object({
  projectId: z.uuid(),
  name: nameSchema,
  /** "read" keys can only query; "write" keys can also create versions and run experiments */
  access: apiKeyAccessSchema.default("write"),
  /** days until the key stops working; omit for a key that never expires */
  expiresInDays: z.number().int().min(1).max(3650).optional(),
});

export const apiKeyIdInput = z.object({ id: z.uuid() });
export const projectApiKeysInput = z.object({ projectId: z.uuid() });

export const apiKeyOutput = z.object({
  id: z.uuid(),
  projectId: z.uuid(),
  name: z.string(),
  keyPrefix: z.string(),
  access: apiKeyAccessSchema,
  expiresAt: z.iso.datetime().nullable(),
  lastUsedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

export const createdApiKeyOutput = apiKeyOutput.extend({
  key: z.string(),
});

export const apiKeyListOutput = z.array(apiKeyOutput);

/** What an API key can find out about itself: the one project it acts on. */
export const whoamiOutput = z.object({
  keyId: z.uuid(),
  keyName: z.string(),
  keyPrefix: z.string(),
  access: apiKeyAccessSchema,
  expiresAt: z.iso.datetime().nullable(),
  project: z.object({
    id: z.uuid(),
    name: z.string(),
    description: z.string().nullable(),
  }),
});

export type CreateApiKeyInput = z.infer<typeof createApiKeyInput>;
