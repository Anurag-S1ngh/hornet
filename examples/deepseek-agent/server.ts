/**
 * A support-ticket triage agent for Hornet, backed by DeepSeek V4.1 Flash (1017) through an
 * OpenCode Go subscription.
 *
 * Hornet POSTs { taskId, input, expected } for each dataset item. This agent sends only `input`
 * to the model (never `expected`) and answers { output, usage }, where `output` is one label:
 *   billing | bug | feature_request | account_access | other
 *
 * Run (put OPENCODE_API_KEY in examples/deepseek-agent/.env, see .env.example):
 *   bun --env-file examples/deepseek-agent/.env examples/deepseek-agent/server.ts
 * Then add an agent version in Hornet with endpoint http://localhost:4310/triage
 * (the Hornet worker needs ALLOW_PRIVATE_AGENT_HOSTS=true to reach localhost).
 */

const PORT = Number(process.env.AGENT_PORT ?? 4310);
const API_KEY = process.env.OPENCODE_API_KEY;
const BASE_URL = process.env.OPENCODE_GO_BASE_URL ?? "https://opencode.ai/inference/go/openai/v1";
const MODEL = process.env.AGENT_MODEL ?? "deepseek-v4.1-flash";

if (!API_KEY) {
  console.error("Set OPENCODE_API_KEY to an OpenCode key with an active Go subscription.");
  process.exit(1);
}

export const LABELS = ["billing", "bug", "feature_request", "account_access", "other"] as const;
type Label = (typeof LABELS)[number];

const SYSTEM_PROMPT = `You triage customer support tickets for a SaaS product.
Read the ticket and choose exactly one category:
- billing: charges, invoices, refunds, payment methods, plan prices
- bug: something in the product is broken, erroring, or behaving incorrectly
- feature_request: asking for new functionality or an improvement that does not exist yet
- account_access: cannot sign in, password resets, 2FA, locked or deleted accounts, SSO login
- other: anything else (general questions, praise, partnership or sales enquiries)
If a ticket mentions several things, pick the customer's main problem.
Reply with the category name only, in lowercase, with no punctuation or explanation.`;

// Go asks clients to identify themselves and send a stable session id per conversation.
const SESSION_ID = `hornet-triage-${crypto.randomUUID()}`;
const USER_AGENT = "hornet-eval-agent/1.0";

// Hornet retries with the same idempotency key; answer retries from cache instead of paying twice.
const answered = new Map<string, { output: Label | string; usage: unknown }>();

function ticketText(input: unknown): string | null {
  if (typeof input === "string") return input;
  if (input && typeof input === "object") {
    const record = input as Record<string, unknown>;
    const subject = typeof record.subject === "string" ? record.subject : "";
    const body = typeof record.body === "string" ? record.body : "";
    const text = [subject && `Subject: ${subject}`, body].filter(Boolean).join("\n\n");
    return text || null;
  }
  return null;
}

/** Map the model's reply onto a label; tolerant of stray punctuation, quotes or casing. */
function toLabel(reply: string): Label | null {
  const cleaned = reply
    .trim()
    .toLowerCase()
    .replace(/[^a-z_ ]/g, "")
    .replace(/\s+/g, "_");
  return (LABELS as readonly string[]).includes(cleaned)
    ? (cleaned as Label)
    : (LABELS.find((label) => cleaned.includes(label)) ?? null);
}

async function classify(ticket: string) {
  const response = await fetch(`${BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${API_KEY}`,
      "content-type": "application/json",
      "user-agent": USER_AGENT,
      "x-opencode-session": SESSION_ID,
    },
    body: JSON.stringify({
      model: MODEL,
      reasoning_effort: "low",
      temperature: 0,
      max_tokens: 2048,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: ticket },
      ],
    }),
    signal: AbortSignal.timeout(60_000),
  });

  const text = await response.text();
  if (!response.ok) {
    // pass the provider's status through so Hornet retries 5xx/429-style failures sensibly
    throw Object.assign(new Error(`Model API ${response.status}: ${text.slice(0, 300)}`), {
      status: response.status,
    });
  }

  const body = JSON.parse(text) as {
    choices?: { message?: { content?: string | null } }[];
    usage?: Record<string, unknown>;
  };
  const reply = body.choices?.[0]?.message?.content ?? "";
  const usage = body.usage ?? {};
  return {
    reply,
    usage: {
      model: MODEL,
      input_tokens: usage.prompt_tokens ?? null,
      output_tokens: usage.completion_tokens ?? null,
      total_tokens: usage.total_tokens ?? null,
      costUsd: typeof usage.cost === "number" ? usage.cost : null,
    },
  };
}

Bun.serve({
  port: PORT,
  hostname: "127.0.0.1",
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      return Response.json({ ok: true, model: MODEL });
    }
    if (request.method !== "POST" || url.pathname !== "/triage") {
      return new Response("Not found", { status: 404 });
    }

    const key = request.headers.get("idempotency-key");
    if (key && answered.has(key)) return Response.json(answered.get(key));

    let payload: { input?: unknown };
    try {
      payload = (await request.json()) as { input?: unknown };
    } catch {
      return Response.json({ error: "Body must be JSON" }, { status: 400 });
    }

    const ticket = ticketText(payload.input);
    if (!ticket) {
      return Response.json(
        { error: "input must be a string or { subject?, body }" },
        { status: 400 },
      );
    }

    try {
      const started = performance.now();
      const { reply, usage } = await classify(ticket);
      const label = toLabel(reply);
      const result = {
        // an unrecognised reply is returned as-is so the evaluator marks it wrong, visibly
        output: label ?? reply.trim(),
        usage: { ...usage, latency_ms: Math.round(performance.now() - started) },
      };
      if (key) answered.set(key, result);
      console.log(`[triage] ${key ?? "-"} -> ${result.output}`);
      return Response.json(result);
    } catch (error) {
      const status = (error as { status?: number }).status;
      console.error(`[triage] ${key ?? "-"} failed:`, (error as Error).message);
      // model-side 4xx (bad key, no subscription) won't fix itself; everything else may
      return Response.json(
        { error: (error as Error).message },
        { status: status && status >= 400 && status < 500 && status !== 429 ? 400 : 502 },
      );
    }
  },
});

console.log(`DeepSeek triage agent on http://127.0.0.1:${PORT}/triage (model ${MODEL})`);
