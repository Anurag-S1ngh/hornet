import { initTRPC } from "@trpc/server";
import { ZodError } from "zod";

import type { Context } from "./context";

/** "items[0].input" for a zod issue path. */
function formatPath(path: PropertyKey[]) {
  return path.reduce<string>(
    (out, key) =>
      typeof key === "number" ? `${out}[${key}]` : out ? `${out}.${String(key)}` : String(key),
    "",
  );
}

/** `apiKey` marks procedures a project API key may call; the API reference is generated from it. */
export type ProcedureMeta = { apiKey?: boolean };

export const t = initTRPC
  .context<Context>()
  .meta<ProcedureMeta>()
  .create({
    errorFormatter({ shape, error }) {
      // Input validation failures otherwise reach clients as a JSON dump of every zod issue.
      // Turn them into one readable sentence per issue, e.g. "items[0].input: input is required".
      if (error.code === "BAD_REQUEST" && error.cause instanceof ZodError) {
        const message = error.cause.issues
          .slice(0, 3)
          .map((issue) => {
            const path = formatPath(issue.path);
            return path ? `${path}: ${issue.message}` : issue.message;
          })
          .join("; ");
        return { ...shape, message };
      }
      return shape;
    },
  });

export const router = t.router;

export const publicProcedure = t.procedure;
