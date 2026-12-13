/**
 * Custom HTTP evaluator for the billing agent. Hornet POSTs { input, expected, output, ... } and
 * gets back { score, reason, metadata }.
 *
 * Critical fields (scored): action 40%, amount_cents 30%, escalate_to 15%, invoice_id 15%.
 * A task scores 1.0 only if all four are exactly right, so attach this evaluator with threshold 1.
 * intent and reason_code are reported in metadata as diagnostics but not scored, and a missing or
 * empty customer reply caps the score at 0.9.
 *
 *   bun examples/billing-agent/grader.ts      (listens on 127.0.0.1:4320, POST /grade)
 */

const PORT = Number(process.env.GRADER_PORT ?? 4320);

type Decision = {
  intent?: unknown;
  action?: unknown;
  amount_cents?: unknown;
  escalate_to?: unknown;
  invoice_id?: unknown;
  reason_code?: unknown;
  reply?: unknown;
};

const WEIGHTS = { action: 0.4, amount_cents: 0.3, escalate_to: 0.15, invoice_id: 0.15 } as const;

/** The agent may answer with an object or a JSON string; accept both. */
function asDecision(value: unknown): Decision | null {
  if (typeof value === "string") {
    try {
      return asDecision(JSON.parse(value));
    } catch {
      return null;
    }
  }
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Decision) : null;
}

const norm = (value: unknown) => (value === undefined || value === "" ? null : value);
const asInt = (value: unknown) =>
  typeof value === "number"
    ? Math.round(value)
    : typeof value === "string" && value.trim() !== ""
      ? Math.round(Number(value))
      : null;
const money = (cents: unknown) =>
  typeof cents === "number" ? `$${(cents / 100).toFixed(2)}` : String(cents);

export function grade(expected: Decision, output: unknown) {
  const got = asDecision(output);
  if (!got) {
    return {
      score: 0,
      reason: "Output was not a JSON decision object",
      metadata: { mismatches: ["format"] },
    };
  }

  const checks = {
    action: norm(got.action) === expected.action,
    amount_cents: asInt(got.amount_cents ?? 0) === expected.amount_cents,
    escalate_to: norm(got.escalate_to) === norm(expected.escalate_to),
    invoice_id: norm(got.invoice_id) === norm(expected.invoice_id),
  };
  let score = Object.entries(checks).reduce(
    (sum, [key, ok]) => sum + (ok ? WEIGHTS[key as keyof typeof WEIGHTS] : 0),
    0,
  );

  const hasReply = typeof got.reply === "string" && got.reply.trim().length >= 20;
  if (!hasReply) score = Math.min(score, 0.9);
  score = Math.round(score * 1000) / 1000;

  const mismatches = Object.entries(checks)
    .filter(([, ok]) => !ok)
    .map(([key]) => {
      const want = expected[key as keyof Decision];
      const have = got[key as keyof Decision];
      return key === "amount_cents"
        ? `amount ${money(have ?? 0)} (expected ${money(want)})`
        : `${key} ${JSON.stringify(have ?? null)} (expected ${JSON.stringify(want)})`;
    });
  if (!hasReply) mismatches.push("reply missing or too short");

  return {
    score,
    reason:
      mismatches.length === 0
        ? `Correct: ${expected.action} ${money(expected.amount_cents)}`
        : mismatches.join("; "),
    metadata: {
      mismatches,
      intent_correct: norm(got.intent) === expected.intent,
      reason_code_correct: norm(got.reason_code) === expected.reason_code,
      got: {
        intent: got.intent,
        action: got.action,
        amount_cents: got.amount_cents,
        escalate_to: got.escalate_to,
        invoice_id: got.invoice_id,
        reason_code: got.reason_code,
      },
    },
  };
}

if (import.meta.main) {
  Bun.serve({
    port: PORT,
    hostname: "127.0.0.1",
    async fetch(request) {
      const url = new URL(request.url);
      if (request.method === "GET" && url.pathname === "/health")
        return Response.json({ ok: true });
      if (request.method !== "POST" || url.pathname !== "/grade")
        return new Response("Not found", { status: 404 });
      try {
        const body = (await request.json()) as { expected?: Decision; output?: unknown };
        if (!body.expected || typeof body.expected !== "object") {
          return Response.json({ error: "expected is required" }, { status: 400 });
        }
        return Response.json(grade(body.expected, body.output));
      } catch {
        return Response.json({ error: "Body must be JSON" }, { status: 400 });
      }
    },
  });
  console.log(`Billing grader on http://127.0.0.1:${PORT}/grade`);
}
