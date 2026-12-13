import { HttpEvaluatorError, isScore, postJson } from "../http";
import type { Evaluator, EvaluatorResult } from "../types";

const DEFAULT_TIMEOUT_MS = 20_000;

function judgeConfig() {
  const baseUrl = process.env.LLM_JUDGE_BASE_URL;
  const model = process.env.LLM_JUDGE_MODEL;
  return {
    baseUrl,
    model,
    apiKey: process.env.LLM_JUDGE_API_KEY,
  };
}

function scoreFrom(value: unknown, scale: "0-1" | "0-100"): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }
  const normalized = scale === "0-100" ? value / 100 : value;
  return isScore(normalized) ? normalized : null;
}

async function requestJudge(
  ctx: Parameters<Evaluator["evaluate"]>[0],
  endpoint: string,
  model: string,
  apiKey: string | undefined,
  prompt: string,
  timeoutMs: number,
) {
  return postJson(endpoint, {
    headers: apiKey ? { authorization: `Bearer ${apiKey}` } : undefined,
    body: {
      model,
      temperature: 0,
      messages: [
        {
          role: "system",
          content:
            'You are an evaluation judge. Score the agent output against the rubric and expected value. Reply with JSON only: {"score": number, "reason": string}.',
        },
        {
          role: "user",
          content: JSON.stringify({
            rubric: prompt,
            input: ctx.input,
            expected: ctx.expected,
            output: ctx.output,
          }),
        },
      ],
    },
    timeoutMs,
    signal: ctx.signal,
    fetch: ctx.fetch,
  });
}

export const llmJudgeEvaluator: Evaluator = {
  kind: "llm_judge",
  async evaluate(ctx): Promise<EvaluatorResult> {
    const { baseUrl, model, apiKey } = judgeConfig();
    const configuredModel = typeof ctx.config.model === "string" ? ctx.config.model : model;

    if (!baseUrl || !configuredModel) {
      return { status: "failed", reason: "LLM judge is not configured" };
    }

    const prompt = typeof ctx.config.prompt === "string" ? ctx.config.prompt : "";
    if (prompt.length === 0) {
      return { status: "failed", reason: "LLM judge requires a prompt" };
    }

    const scale = ctx.config.scale === "0-100" ? "0-100" : "0-1";
    const timeoutMs =
      typeof ctx.config.timeoutMs === "number" ? ctx.config.timeoutMs : DEFAULT_TIMEOUT_MS;
    const endpoint = `${baseUrl.replace(/\/$/, "")}/chat/completions`;
    const startedAt = Date.now();

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = (await requestJudge(
          ctx,
          endpoint,
          configuredModel,
          apiKey,
          prompt,
          timeoutMs,
        )) as {
          choices?: { message?: { content?: unknown } }[];
          usage?: unknown;
        };

        const content = response.choices?.[0]?.message?.content;
        if (typeof content !== "string") {
          return { status: "failed", reason: "Judge response had no message content" };
        }

        let verdict: { score?: unknown; reason?: unknown };
        try {
          verdict = JSON.parse(content) as { score?: unknown; reason?: unknown };
        } catch {
          return { status: "failed", reason: "Judge response was not JSON" };
        }

        const score = scoreFrom(verdict.score, scale);
        if (score === null) {
          return { status: "failed", reason: "Judge returned an invalid score" };
        }

        return {
          status: "succeeded",
          score,
          reason: typeof verdict.reason === "string" ? verdict.reason : "Judged",
          metadata: {
            model: configuredModel,
            latencyMs: Date.now() - startedAt,
            usage: response.usage ?? null,
            raw: content,
          },
        };
      } catch (error) {
        const retryable = error instanceof HttpEvaluatorError && error.retryable;
        if (!retryable || attempt === 1) {
          return {
            status: "failed",
            reason: error instanceof Error ? error.message : "Judge request failed",
          };
        }
        await new Promise((resolve) => setTimeout(resolve, 500 + Math.floor(Math.random() * 250)));
      }
    }

    return { status: "failed", reason: "Judge request failed" };
  },
};
