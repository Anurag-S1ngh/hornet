import { describe, expect, test } from "bun:test";

import { evaluateWith } from "./registry";
import type { EvaluatorContext } from "./types";

function context(overrides: Partial<EvaluatorContext> = {}): EvaluatorContext {
  return {
    taskId: "task",
    evaluatorVersionId: "version",
    input: null,
    expected: null,
    output: null,
    metadata: {},
    config: {},
    fetch: (async () => new Response("{}")) as unknown as typeof fetch,
    ...overrides,
  };
}

describe("scoring evaluators", () => {
  test("exact match deep-equals JSON", async () => {
    const pass = await evaluateWith(
      "exact_match",
      context({ output: { a: [1, 2] }, expected: { a: [1, 2] } }),
    );
    expect(pass).toMatchObject({ status: "succeeded", score: 1 });

    const fail = await evaluateWith(
      "exact_match",
      context({ output: { a: [1] }, expected: { a: [1, 2] } }),
    );
    expect(fail).toMatchObject({ status: "succeeded", score: 0 });
  });

  test("exact match skips when expected is missing", async () => {
    const result = await evaluateWith("exact_match", context({ output: "x", expected: null }));
    expect(result.status).toBe("skipped");
  });

  test("contains falls back to expected and honors case sensitivity", async () => {
    const result = await evaluateWith(
      "contains",
      context({ output: "Refund approved", expected: "refund", config: { caseSensitive: false } }),
    );
    expect(result).toMatchObject({ status: "succeeded", score: 1 });
  });

  test("keywords scores the matched fraction", async () => {
    const result = await evaluateWith(
      "keywords",
      context({ output: "delivery is late", config: { values: ["delivery", "refund"] } }),
    );
    expect(result).toMatchObject({ status: "succeeded", score: 0.5 });
  });

  test("keywords rejects an empty list", async () => {
    const result = await evaluateWith("keywords", context({ config: { values: [] } }));
    expect(result.status).toBe("failed");
  });

  test("json schema validates and rejects", async () => {
    const schema = {
      type: "object",
      required: ["intent"],
      properties: { intent: { type: "string" } },
    };
    expect(
      await evaluateWith("json_schema", context({ output: { intent: "a" }, config: { schema } })),
    ).toMatchObject({ status: "succeeded", score: 1 });
    expect(
      await evaluateWith("json_schema", context({ output: {}, config: { schema } })),
    ).toMatchObject({ status: "succeeded", score: 0 });
  });

  test("unknown kind fails instead of throwing", async () => {
    const result = await evaluateWith("nope", context());
    expect(result).toMatchObject({ status: "failed" });
  });
});
