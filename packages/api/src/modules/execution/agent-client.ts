import { assertPublicHost } from "../../lib/private-host";
import { readTextCapped, ResponseTooLarge } from "../../lib/read-capped";

export type AgentConfig = {
  endpoint: string;
  headers?: Record<string, string>;
};

export type AgentErrorKind =
  | "timeout"
  | "network"
  | "http_4xx"
  | "http_5xx"
  | "invalid_output"
  // the agent version's config can never work; retrying would only burn attempts
  | "invalid_config";

export type AgentError = {
  kind: AgentErrorKind;
  retryable: boolean;
  message: string;
  status?: number;
};

const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
const RETRYABLE_KINDS: AgentErrorKind[] = ["timeout", "network", "http_5xx"];

function agentError(kind: AgentErrorKind, message: string, status?: number): AgentError {
  return { kind, retryable: RETRYABLE_KINDS.includes(kind), message, status };
}

export function backoffMs(attempt: number) {
  const base = Math.min(1000 * 2 ** Math.max(0, attempt - 1), 300_000);
  return base + Math.floor(Math.random() * 250);
}

export async function callAgent(
  config: AgentConfig,
  input: { taskId: string; attempt: number; input: unknown; expected: unknown },
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<{ output: unknown; usage: unknown }> {
  let url: URL;
  try {
    url = new URL(config.endpoint);
  } catch {
    throw agentError("invalid_config", "Agent endpoint is not a valid URL");
  }

  if (!["http:", "https:"].includes(url.protocol)) {
    throw agentError("invalid_config", "Agent endpoint must use http or https");
  }

  try {
    await assertPublicHost(url.hostname);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "is not allowed";
    // a name that doesn't resolve may be a transient DNS failure; a private target never changes
    throw agentError(
      reason.startsWith("could not resolve") ? "network" : "invalid_config",
      `Agent endpoint ${reason}`,
    );
  }

  const timeout = AbortSignal.timeout(timeoutMs);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        // stable per task so a crash-resumed attempt is deduped by the agent
        "idempotency-key": input.taskId,
        "x-attempt": String(input.attempt),
        ...config.headers,
      },
      body: JSON.stringify({ taskId: input.taskId, input: input.input, expected: input.expected }),
      signal: requestSignal,
      redirect: "manual",
    });
  } catch (error) {
    const timedOut = timeout.aborted && !signal?.aborted;
    throw agentError(
      timedOut ? "timeout" : "network",
      error instanceof Error ? error.message : "Agent request failed",
    );
  }

  if (response.status >= 300 && response.status < 400) {
    throw agentError("http_4xx", "Agent endpoint must not redirect", response.status);
  }

  if (!response.ok) {
    const kind: AgentErrorKind = response.status >= 500 ? "http_5xx" : "http_4xx";
    throw agentError(kind, `Agent returned ${response.status}`, response.status);
  }

  let text: string;
  try {
    text = await readTextCapped(response, MAX_RESPONSE_BYTES);
  } catch (error) {
    if (error instanceof ResponseTooLarge) {
      throw agentError("invalid_output", "Agent response exceeded 5MB");
    }
    // the connection dropped mid-body; worth retrying
    throw agentError(
      "network",
      error instanceof Error ? error.message : "Agent response was cut off",
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw agentError("invalid_output", "Agent response was not JSON");
  }

  if (typeof body !== "object" || body === null || !("output" in body)) {
    throw agentError("invalid_output", "Agent response must contain an output field");
  }

  const { output, usage } = body as { output: unknown; usage?: unknown };
  return { output, usage: usage ?? null };
}
