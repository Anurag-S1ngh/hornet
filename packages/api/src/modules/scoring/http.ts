import { assertPublicHost } from "../../lib/private-host";
import { readTextCapped, ResponseTooLarge } from "../../lib/read-capped";

const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;

export class HttpEvaluatorError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "HttpEvaluatorError";
  }
}

export async function postJson(
  url: string,
  options: {
    headers?: Record<string, string>;
    body: unknown;
    timeoutMs: number;
    signal?: AbortSignal;
    fetch: typeof fetch;
  },
): Promise<unknown> {
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw new HttpEvaluatorError("Endpoint is not a valid URL", false);
  }

  if (!["http:", "https:"].includes(target.protocol)) {
    throw new HttpEvaluatorError("Endpoint must use http or https", false);
  }

  try {
    await assertPublicHost(target.hostname);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "is not allowed";
    throw new HttpEvaluatorError(`Endpoint ${reason}`, reason.startsWith("could not resolve"));
  }

  const timeout = AbortSignal.timeout(options.timeoutMs);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;

  let response: Response;
  try {
    response = await options.fetch(target, {
      method: "POST",
      headers: { "content-type": "application/json", ...options.headers },
      body: JSON.stringify(options.body),
      signal,
      redirect: "manual",
    });
  } catch (error) {
    const timedOut = timeout.aborted && !options.signal?.aborted;
    throw new HttpEvaluatorError(
      error instanceof Error ? error.message : "Request failed",
      timedOut,
    );
  }

  if (response.status >= 300 && response.status < 400) {
    throw new HttpEvaluatorError("Endpoint must not redirect", false);
  }

  if (!response.ok) {
    throw new HttpEvaluatorError(
      `Endpoint returned ${response.status}`,
      response.status >= 500 || response.status === 429,
    );
  }

  let text: string;
  try {
    text = await readTextCapped(response, MAX_RESPONSE_BYTES);
  } catch (error) {
    if (error instanceof ResponseTooLarge) {
      throw new HttpEvaluatorError("Response exceeded 5MB", false);
    }
    throw new HttpEvaluatorError(error instanceof Error ? error.message : "Request failed", true);
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new HttpEvaluatorError("Response was not JSON", false);
  }
}

export function isScore(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}
