import { HttpEvaluatorError, isScore, postJson } from "../http";
import { EVAL_SECRET_PREFIX, isAllowedAuthEnv } from "../eval-secrets";
import type { Evaluator, EvaluatorResult } from "../types";

const DEFAULT_TIMEOUT_MS = 15_000;

function authHeaders(authEnv: unknown): Record<string, string> | null {
  if (typeof authEnv !== "string" || authEnv.length === 0) {
    return {};
  }
  if (!isAllowedAuthEnv(authEnv)) {
    return null;
  }
  const secret = process.env[authEnv];
  return secret ? { authorization: `Bearer ${secret}` } : {};
}

function parseResponse(body: unknown): EvaluatorResult {
  if (typeof body !== "object" || body === null) {
    return { status: "failed", reason: "Custom evaluator returned a non-object body" };
  }

  const payload = body as {
    score?: unknown;
    passed?: unknown;
    reason?: unknown;
    metadata?: unknown;
  };

  let score: number | null = null;
  if (isScore(payload.score)) {
    score = payload.score;
  } else if (typeof payload.passed === "boolean") {
    score = payload.passed ? 1 : 0;
  }

  if (score === null) {
    return { status: "failed", reason: "Custom evaluator returned no valid score" };
  }

  return {
    status: "succeeded",
    score,
    reason: typeof payload.reason === "string" ? payload.reason : "Judged",
    metadata:
      typeof payload.metadata === "object" && payload.metadata !== null
        ? (payload.metadata as Record<string, unknown>)
        : {},
  };
}

export const customHttpEvaluator: Evaluator = {
  kind: "custom_http",
  async evaluate(ctx): Promise<EvaluatorResult> {
    const endpoint = ctx.config.endpoint;
    if (typeof endpoint !== "string" || endpoint.length === 0) {
      return { status: "failed", reason: "Custom evaluator requires an endpoint" };
    }

    const auth = authHeaders(ctx.config.authEnv);
    if (auth === null) {
      return {
        status: "failed",
        reason: `authEnv must name a variable starting with ${EVAL_SECRET_PREFIX}`,
      };
    }

    const timeoutMs =
      typeof ctx.config.timeoutMs === "number" ? ctx.config.timeoutMs : DEFAULT_TIMEOUT_MS;
    const extraHeaders =
      typeof ctx.config.headers === "object" && ctx.config.headers !== null
        ? (ctx.config.headers as Record<string, string>)
        : {};

    const request = () =>
      postJson(endpoint, {
        headers: { ...extraHeaders, ...auth },
        body: {
          taskId: ctx.taskId,
          input: ctx.input,
          expected: ctx.expected,
          output: ctx.output,
          metadata: ctx.metadata,
          config: ctx.config,
        },
        timeoutMs,
        signal: ctx.signal,
        fetch: ctx.fetch,
      });

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return parseResponse(await request());
      } catch (error) {
        const retryable = error instanceof HttpEvaluatorError && error.retryable;
        if (!retryable || attempt === 1) {
          return {
            status: "failed",
            reason: error instanceof Error ? error.message : "Custom evaluator failed",
          };
        }
        await new Promise((resolve) => setTimeout(resolve, 500 + Math.floor(Math.random() * 250)));
      }
    }

    return { status: "failed", reason: "Custom evaluator failed" };
  },
};
