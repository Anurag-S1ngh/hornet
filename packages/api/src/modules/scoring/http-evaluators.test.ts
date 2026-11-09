import { afterEach, describe, expect, test } from "bun:test";

import { evaluateWith } from "./registry";
import type { EvaluatorContext } from "./types";

function context(fetchImpl: typeof fetch, overrides: Partial<EvaluatorContext> = {}) {
  return {
    taskId: "task-1",
    evaluatorVersionId: "version-1",
    input: { question: "where" },
    expected: "here",
    output: "here",
    metadata: {},
    config: {},
    fetch: fetchImpl,
    ...overrides,
  } satisfies EvaluatorContext;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

afterEach(() => {
  delete process.env.LLM_JUDGE_BASE_URL;
  delete process.env.LLM_JUDGE_MODEL;
  delete process.env.LLM_JUDGE_API_KEY;
});

describe("llm judge", () => {
  test("parses a JSON verdict and normalizes 0-100 scale", async () => {
    process.env.LLM_JUDGE_BASE_URL = "https://judge.example.com/v1";
    process.env.LLM_JUDGE_MODEL = "test-model";
    process.env.LLM_JUDGE_API_KEY = "secret";

    let calledUrl = "";
    let authHeader: string | undefined;
    const stub = (async (url: string | URL | Request, init?: RequestInit) => {
      calledUrl = String(url);
      authHeader = new Headers(init?.headers).get("authorization") ?? undefined;
      return json({
        choices: [{ message: { content: '{"score": 80, "reason": "close enough"}' } }],
        usage: { total_tokens: 12 },
      });
    }) as unknown as typeof fetch;

    const result = await evaluateWith(
      "llm_judge",
      context(stub, { config: { prompt: "Rate the answer", scale: "0-100" } }),
    );

    expect(calledUrl).toBe("https://judge.example.com/v1/chat/completions");
    expect(authHeader).toBe("Bearer secret");
    expect(result).toMatchObject({ status: "succeeded", score: 0.8 });
  });

  test("fails clearly when not configured", async () => {
    const result = await evaluateWith("llm_judge", context(json as unknown as typeof fetch));
    expect(result).toMatchObject({ status: "failed" });
    expect((result as { reason: string }).reason).toContain("not configured");
  });

  test("rejects prose instead of a JSON verdict", async () => {
    process.env.LLM_JUDGE_BASE_URL = "https://judge.example.com/v1";
    process.env.LLM_JUDGE_MODEL = "test-model";

    const stub = (async () =>
      json({ choices: [{ message: { content: "looks good to me" } }] })) as unknown as typeof fetch;

    const result = await evaluateWith("llm_judge", context(stub, { config: { prompt: "Rate" } }));
    expect(result.status).toBe("failed");
  });
});

describe("custom http evaluator", () => {
  test("accepts a score payload", async () => {
    const stub = (async () => json({ score: 0.4, reason: "partial" })) as unknown as typeof fetch;
    const result = await evaluateWith(
      "custom_http",
      context(stub, { config: { endpoint: "https://evals.example.com/score" } }),
    );
    expect(result).toMatchObject({ status: "succeeded", score: 0.4 });
  });

  test("retries a 429 once", async () => {
    let calls = 0;
    const stub = (async () => {
      calls += 1;
      return calls === 1 ? json({ error: "slow down" }, 429) : json({ passed: true });
    }) as unknown as typeof fetch;

    const result = await evaluateWith(
      "custom_http",
      context(stub, { config: { endpoint: "https://evals.example.com/score" } }),
    );
    expect(calls).toBe(2);
    expect(result).toMatchObject({ status: "succeeded", score: 1 });
  });

  test("fails when no score or passed flag is returned", async () => {
    const stub = (async () => json({ reason: "nope" })) as unknown as typeof fetch;
    const result = await evaluateWith(
      "custom_http",
      context(stub, { config: { endpoint: "https://evals.example.com/score" } }),
    );
    expect(result.status).toBe("failed");
  });
});
