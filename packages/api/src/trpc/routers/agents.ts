import {
  createAgent,
  createAgentVersion,
  deleteAgent,
  getAgent,
  listAgents,
  listAgentVersions,
  testAgentEndpoint,
  updateAgent,
} from "../../modules/agents/agents.service";
import {
  agentIdInput,
  agentListOutput,
  agentOutput,
  agentVersionListOutput,
  agentVersionOutput,
  agentVersionsInput,
  createAgentInput,
  createAgentVersionInput,
  projectAgentsInput,
  testAgentEndpointInput,
  testAgentEndpointOutput,
  updateAgentInput,
} from "../../modules/agents/agents.schema";
import { deleteOutput } from "../../modules/workspaces/workspaces.schema";
import {
  agentVersionRunsInput,
  agentVersionRunsOutput,
} from "../../modules/comparison/version-comparison.schema";
import { listAgentVersionRuns } from "../../modules/comparison/version-comparison.service";
import { router } from "../init";
import { projectProcedure, protectedProcedure } from "../middleware/auth";

export const agentsRouter = router({
  create: projectProcedure
    .input(createAgentInput)
    .output(agentOutput)
    .mutation(({ ctx, input }) => createAgent(ctx, ctx.actorId, input)),
  list: projectProcedure
    .input(projectAgentsInput)
    .output(agentListOutput)
    .query(({ ctx, input }) => listAgents(ctx, ctx.actorId, input.projectId)),
  get: projectProcedure
    .input(agentIdInput)
    .output(agentOutput)
    .query(({ ctx, input }) => getAgent(ctx, ctx.actorId, input.id)),
  update: protectedProcedure
    .input(updateAgentInput)
    .output(agentOutput)
    .mutation(({ ctx, input }) => updateAgent(ctx, ctx.user.id, input)),
  delete: protectedProcedure
    .input(agentIdInput)
    .output(deleteOutput)
    .mutation(({ ctx, input }) => deleteAgent(ctx, ctx.user.id, input.id)),
  createVersion: projectProcedure
    .input(createAgentVersionInput)
    .output(agentVersionOutput)
    .mutation(({ ctx, input }) => createAgentVersion(ctx, ctx.actorId, input)),
  testEndpoint: projectProcedure
    .input(testAgentEndpointInput)
    .output(testAgentEndpointOutput)
    .mutation(({ ctx, input }) => testAgentEndpoint(ctx, ctx.actorId, input)),
  listVersions: projectProcedure
    .input(agentVersionsInput)
    .output(agentVersionListOutput)
    .query(({ ctx, input }) => listAgentVersions(ctx, ctx.actorId, input.agentId)),
  versionRuns: projectProcedure
    .input(agentVersionRunsInput)
    .output(agentVersionRunsOutput)
    .query(({ ctx, input }) => listAgentVersionRuns(ctx, ctx.actorId, input.id)),
});
