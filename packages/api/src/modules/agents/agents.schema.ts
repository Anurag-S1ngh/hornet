import { z } from "zod";

const nameSchema = z.string().trim().min(2).max(80);
const descriptionSchema = z.string().trim().max(500);

export const createAgentInput = z.object({
  projectId: z.uuid(),
  name: nameSchema,
  description: descriptionSchema.nullish(),
});

export const updateAgentInput = z.object({
  id: z.uuid(),
  name: nameSchema.optional(),
  description: descriptionSchema.nullish(),
});

export const agentIdInput = z.object({ id: z.uuid() });
export const projectAgentsInput = z.object({ projectId: z.uuid() });

export const createAgentVersionInput = z.object({
  agentId: z.uuid(),
  // the worker needs a reachable http(s) endpoint; extra keys are kept for the agent's own use
  config: z.looseObject({
    endpoint: z.url({ protocol: /^https?$/, error: "endpoint must be an http or https URL" }),
    headers: z.record(z.string(), z.string()).optional(),
  }),
});

export const agentVersionsInput = z.object({ agentId: z.uuid() });

export const agentOutput = z.object({
  id: z.uuid(),
  projectId: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export const agentListOutput = z.array(agentOutput);

export const agentVersionOutput = z.object({
  id: z.uuid(),
  agentId: z.uuid(),
  version: z.number().int(),
  config: z.record(z.string(), z.unknown()),
  createdAt: z.iso.datetime(),
});

export const agentVersionListOutput = z.array(agentVersionOutput);

export type CreateAgentInput = z.infer<typeof createAgentInput>;
export type UpdateAgentInput = z.infer<typeof updateAgentInput>;
export type CreateAgentVersionInput = z.infer<typeof createAgentVersionInput>;
