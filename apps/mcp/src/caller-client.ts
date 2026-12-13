import { HornetError, type HornetClient } from "./client";

type ZodLikeIssue = { path: PropertyKey[]; message: string };

/** "items[0].input: input is required", like the HTTP API's error formatter. */
function readableMessage(error: { message: string; cause?: unknown }) {
  const issues = (error.cause as { issues?: ZodLikeIssue[] } | undefined)?.issues;
  if (!Array.isArray(issues) || issues.length === 0) return error.message;
  return issues
    .slice(0, 3)
    .map((issue) => {
      const path = issue.path.reduce<string>(
        (out, key) =>
          typeof key === "number" ? `${out}[${key}]` : out ? `${out}.${String(key)}` : String(key),
        "",
      );
      return path ? `${path}: ${issue.message}` : issue.message;
    })
    .join("; ");
}

/**
 * A HornetClient that calls a tRPC caller in-process (no HTTP round trip), for the API server's
 * own /mcp endpoint. `caller` is `createCaller(ctx)` for a context authenticated with an API key.
 */
export function callerClient(caller: unknown): HornetClient {
  async function call<T>(path: string, input: unknown): Promise<T> {
    let target: unknown = caller;
    for (const segment of path.split(".")) target = (target as Record<string, unknown>)?.[segment];
    if (typeof target !== "function")
      throw new HornetError(path, "NOT_FOUND", `No procedure ${path}`);
    try {
      return (await (target as (input: unknown) => Promise<T>)(input)) as T;
    } catch (error) {
      const e = error as { code?: string; message?: string; cause?: unknown };
      throw new HornetError(
        path,
        e.code ?? "INTERNAL_SERVER_ERROR",
        readableMessage({ message: e.message ?? String(error), cause: e.cause }),
      );
    }
  }
  return { query: call, mutate: call };
}
