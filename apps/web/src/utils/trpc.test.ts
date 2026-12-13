import { describe, expect, test } from "bun:test";

import { hasUnauthorizedEntry, isUnauthorized } from "./trpc";

const batch = (status: number, entries: unknown[]) =>
  new Response(JSON.stringify(entries), {
    status,
    headers: { "content-type": "application/json" },
  });

describe("expired-token handling", () => {
  test("finds an UNAUTHORIZED call inside a partially failed (207) batch", async () => {
    const response = batch(207, [
      { result: { data: null } },
      {
        error: {
          message: "Authentication required",
          code: -32001,
          data: { code: "UNAUTHORIZED", httpStatus: 401 },
        },
      },
    ]);
    expect(await hasUnauthorizedEntry(response)).toBe(true);
    // the body is still readable afterwards (the check reads a clone)
    expect(((await response.json()) as unknown[]).length).toBe(2);
  });

  test("ignores 207 batches that failed for other reasons, and plain responses", async () => {
    expect(
      await hasUnauthorizedEntry(batch(207, [{ error: { data: { code: "NOT_FOUND" } } }])),
    ).toBe(false);
    expect(await hasUnauthorizedEntry(batch(200, [{ result: { data: 1 } }]))).toBe(false);
    expect(await hasUnauthorizedEntry(new Response("not json", { status: 207 }))).toBe(false);
  });

  test("recognises unauthorized query errors so they are not toasted", () => {
    expect(isUnauthorized({ data: { code: "UNAUTHORIZED" } })).toBe(true);
    expect(isUnauthorized({ data: { httpStatus: 401 } })).toBe(true);
    expect(isUnauthorized({ data: { code: "NOT_FOUND", httpStatus: 404 } })).toBe(false);
    expect(isUnauthorized(new Error("boom"))).toBe(false);
  });
});
