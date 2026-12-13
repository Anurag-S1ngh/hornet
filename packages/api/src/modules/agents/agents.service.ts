import { TRPCError } from "@trpc/server";
import { desc, eq, max } from "drizzle-orm";
import { agentsTable, agentVersionsTable } from "@hornet/db/schema";
import { isForeignKeyViolation, isUniqueViolation } from "../../lib/db-errors";
import { requireProjectRole } from "../../lib/project-access";
import { type AgentError, callAgent } from "../execution/agent-client";
import type { WorkspaceRole } from "../../lib/workspace-access";
import type { Context } from "../../trpc/context";
import type {
  CreateAgentInput,
  CreateAgentVersionInput,
  TestAgentEndpointInput,
  UpdateAgentInput,
} from "./agents.schema";

const agentColumns = {
  id: agentsTable.id,
  projectId: agentsTable.projectId,
  name: agentsTable.name,
  description: agentsTable.description,
  createdAt: agentsTable.createdAt,
};

const versionColumns = {
  id: agentVersionsTable.id,
  agentId: agentVersionsTable.agentId,
  version: agentVersionsTable.version,
  config: agentVersionsTable.config,
  createdAt: agentVersionsTable.createdAt,
};

function toAgentOutput<T extends { createdAt: Date }>(agent: T) {
  return { ...agent, createdAt: agent.createdAt.toISOString() };
}

function toVersionOutput(version: {
  id: string;
  agentId: string;
  version: number;
  config: unknown;
  createdAt: Date;
}) {
  return {
    ...version,
    config: version.config as Record<string, unknown>,
    createdAt: version.createdAt.toISOString(),
  };
}

async function findAgent(ctx: Context, agentId: string) {
  const [agent] = await ctx.db
    .select(agentColumns)
    .from(agentsTable)
    .where(eq(agentsTable.id, agentId))
    .limit(1);

  if (!agent) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Agent not found" });
  }

  return agent;
}

async function requireAgentRole(
  ctx: Context,
  userId: string,
  agentId: string,
  roles?: WorkspaceRole[],
) {
  const agent = await findAgent(ctx, agentId);
  await requireProjectRole(ctx, userId, agent.projectId, roles);

  return agent;
}

export async function createAgent(ctx: Context, userId: string, input: CreateAgentInput) {
  await requireProjectRole(ctx, userId, input.projectId, ["owner", "admin"]);

  try {
    const [agent] = await ctx.db
      .insert(agentsTable)
      .values({
        projectId: input.projectId,
        name: input.name,
        description: input.description ?? null,
      })
      .returning(agentColumns);

    if (!agent) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Failed to create agent",
      });
    }

    return toAgentOutput(agent);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "An agent with this name already exists in the project",
      });
    }

    throw error;
  }
}

export async function listAgents(ctx: Context, userId: string, projectId: string) {
  await requireProjectRole(ctx, userId, projectId);

  const agents = await ctx.db
    .select(agentColumns)
    .from(agentsTable)
    .where(eq(agentsTable.projectId, projectId))
    .orderBy(desc(agentsTable.createdAt));

  return agents.map(toAgentOutput);
}

export async function getAgent(ctx: Context, userId: string, agentId: string) {
  const agent = await requireAgentRole(ctx, userId, agentId);

  return toAgentOutput(agent);
}

export async function updateAgent(ctx: Context, userId: string, input: UpdateAgentInput) {
  const agent = await requireAgentRole(ctx, userId, input.id, ["owner", "admin"]);

  const values: { name?: string; description?: string | null } = {};
  if (input.name !== undefined) {
    values.name = input.name;
  }
  if (input.description !== undefined) {
    values.description = input.description ?? null;
  }

  if (Object.keys(values).length === 0) {
    return toAgentOutput(agent);
  }

  try {
    const [updated] = await ctx.db
      .update(agentsTable)
      .set(values)
      .where(eq(agentsTable.id, input.id))
      .returning(agentColumns);

    if (!updated) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Agent not found" });
    }

    return toAgentOutput(updated);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "An agent with this name already exists in the project",
      });
    }

    throw error;
  }
}

export async function deleteAgent(ctx: Context, userId: string, agentId: string) {
  await requireAgentRole(ctx, userId, agentId, ["owner", "admin"]);

  try {
    await ctx.db.delete(agentsTable).where(eq(agentsTable.id, agentId));
    return { success: true as const };
  } catch (error) {
    if (isForeignKeyViolation(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "This agent is referenced by an experiment and can’t be deleted",
      });
    }
    throw error;
  }
}

export async function createAgentVersion(
  ctx: Context,
  userId: string,
  input: CreateAgentVersionInput,
) {
  await requireAgentRole(ctx, userId, input.agentId, ["owner", "admin"]);

  try {
    const version = await ctx.db.transaction(async (tx) => {
      const [current] = await tx
        .select({ latest: max(agentVersionsTable.version) })
        .from(agentVersionsTable)
        .where(eq(agentVersionsTable.agentId, input.agentId));

      const nextVersion = Number(current?.latest ?? 0) + 1;

      const [created] = await tx
        .insert(agentVersionsTable)
        .values({
          agentId: input.agentId,
          version: nextVersion,
          config: input.config,
        })
        .returning(versionColumns);

      if (!created) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to create agent version",
        });
      }

      return created;
    });

    return toVersionOutput(version);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "Agent version was created concurrently, retry",
      });
    }

    throw error;
  }
}

export async function listAgentVersions(ctx: Context, userId: string, agentId: string) {
  await requireAgentRole(ctx, userId, agentId);

  const versions = await ctx.db
    .select(versionColumns)
    .from(agentVersionsTable)
    .where(eq(agentVersionsTable.agentId, agentId))
    .orderBy(desc(agentVersionsTable.version));

  return versions.map(toVersionOutput);
}

const TEST_TIMEOUT_MS = 30_000;

/**
 * Sends one sample request to an agent endpoint before a version is saved, through the same client
 * real runs use (private-host checks, timeout, 5 MB cap, `output` required).
 */
export async function testAgentEndpoint(
  ctx: Context,
  userId: string,
  input: TestAgentEndpointInput,
) {
  await requireAgentRole(ctx, userId, input.agentId, ["owner", "admin"]);
  const started = performance.now();
  const latency = () => Math.round(performance.now() - started);
  try {
    const { output } = await callAgent(
      input.config,
      {
        taskId: `test-${crypto.randomUUID()}`,
        attempt: 1,
        input: input.input ?? { message: "Hello from Hornet. This is a connection test." },
        expected: null,
      },
      TEST_TIMEOUT_MS,
    );
    const text = typeof output === "string" ? output : JSON.stringify(output);
    return {
      ok: true,
      latencyMs: latency(),
      status: 200,
      errorKind: null,
      message: "The agent answered with an output field",
      outputPreview:
        text === undefined ? null : text.length > 600 ? `${text.slice(0, 600)}…` : text,
    };
  } catch (error) {
    const failure = error as Partial<AgentError> & { message?: string };
    return {
      ok: false,
      latencyMs: latency(),
      status: typeof failure.status === "number" ? failure.status : null,
      errorKind: failure.kind ?? "network",
      message: failure.message ?? "The request failed",
      outputPreview: null,
    };
  }
}
