import { TRPCError } from "@trpc/server";

import { t } from "../init";

export const isAuthed = t.middleware(({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Authentication required",
    });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = t.procedure.use(isAuthed);

/**
 * For project-scoped procedures that CI may call with an API key. Passes `actorId`, the id
 * services use for access checks; with a key, project-access enforces the key's project.
 * Only use this where the service authorizes through requireProjectRole.
 */
export const projectProcedure = t.procedure.meta({ apiKey: true }).use(({ ctx, next, type }) => {
  if (ctx.user) {
    return next({ ctx: { ...ctx, actorId: ctx.user.id } });
  }

  if (ctx.apiKey) {
    // read-only keys may only query; services also check roles, this covers any future mutation
    if (ctx.apiKey.access === "read" && type !== "query") {
      throw new TRPCError({ code: "FORBIDDEN", message: "This API key is read-only" });
    }
    return next({ ctx: { ...ctx, actorId: `api-key:${ctx.apiKey.id}` } });
  }

  throw new TRPCError({ code: "UNAUTHORIZED", message: "Authentication required" });
});
