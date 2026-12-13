import { describe, expect, test } from "bun:test";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";

import type { Context } from "./context";
import { appRouter } from "./routers";

// Input is validated before any resolver runs, so these requests never touch the database.
function call(path: string, input: unknown, user: Context["user"] = null) {
  return fetchRequestHandler({
    endpoint: "/trpc",
    router: appRouter,
    req: new Request(`http://test/trpc/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    }),
    createContext: (): Context =>
      ({
        db: {} as Context["db"],
        user,
        cookies: { get: () => undefined, set: () => {}, clear: () => {} },
      }) satisfies Context,
  });
}

describe("validation error messages", () => {
  test("are readable sentences, not a JSON dump of zod issues", async () => {
    const res = await call("auth.signup", { name: "Ada", email: "not-an-email", password: "x" });
    const body = (await res.json()) as { error: { message: string; data: { code: string } } };

    expect(res.status).toBe(400);
    expect(body.error.data.code).toBe("BAD_REQUEST");
    expect(body.error.message).not.toContain("{");
    expect(body.error.message).toMatch(/^email: /);
    expect(body.error.message).toContain("password: ");
  });

  test("name array positions in the path", async () => {
    const res = await call(
      "datasets.createVersion",
      {
        datasetId: "00000000-0000-0000-0000-000000000000",
        items: [{ externalId: "a", input: null }],
      },
      { id: "00000000-0000-0000-0000-000000000001", email: "a@example.test", name: "Ada" },
    );
    const body = (await res.json()) as { error: { message: string } };

    expect(body.error.message).toBe("items[0].input: input is required");
  });
});
