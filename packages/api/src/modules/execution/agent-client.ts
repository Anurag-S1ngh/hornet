export type AgentConfig = {
  endpoint: string;
  headers?: Record<string, string>;
};

export type AgentErrorKind = "timeout" | "network" | "http_4xx" | "http_5xx" | "invalid_output";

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

// shortcut: blocks literal private hosts only, no DNS re-resolution check
export function isPrivateHost(hostname: string) {
  if (process.env.ALLOW_PRIVATE_AGENT_HOSTS === "true") {
    return false;
  }

  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return (
    host === "localhost" ||
    host === "::1" ||
    host.startsWith("127.") ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    host.startsWith("169.254.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.endsWith(".localhost") ||
    host.endsWith(".internal")
  );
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
    throw agentError("network", "Agent endpoint is not a valid URL");
  }

  if (!["http:", "https:"].includes(url.protocol)) {
    throw agentError("network", "Agent endpoint must use http or https");
  }

  if (isPrivateHost(url.hostname)) {
    throw agentError("network", "Agent endpoint must not target a private host");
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

  const text = await response.text();
  if (text.length > MAX_RESPONSE_BYTES) {
    throw agentError("invalid_output", "Agent response exceeded 5MB");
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
