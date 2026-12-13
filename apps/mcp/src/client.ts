/**
 * Minimal Hornet API client: tRPC over HTTP with a project API key. Queries are
 * `GET /trpc/<path>?input=<json>`, mutations `POST /trpc/<path>` with a JSON body.
 */

export class HornetError extends Error {
  constructor(
    readonly path: string,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "HornetError";
  }
}

export type HornetClient = {
  query<T = unknown>(path: string, input?: unknown): Promise<T>;
  mutate<T = unknown>(path: string, input?: unknown): Promise<T>;
};

export function createClient({
  apiUrl,
  apiKey,
  fetch: fetchImpl = fetch,
}: {
  apiUrl: string;
  apiKey: string;
  fetch?: typeof fetch;
}): HornetClient {
  const base = apiUrl.replace(/\/$/, "");

  async function call<T>(method: "GET" | "POST", path: string, input: unknown): Promise<T> {
    const url = new URL(`${base}/trpc/${path}`);
    const headers: Record<string, string> = { authorization: `Bearer ${apiKey}` };
    let body: string | undefined;
    if (method === "GET") {
      if (input !== undefined) url.searchParams.set("input", JSON.stringify(input));
    } else {
      headers["content-type"] = "application/json";
      body = JSON.stringify(input ?? {});
    }

    let response: Response;
    try {
      response = await fetchImpl(url, { method, headers, body });
    } catch (error) {
      throw new HornetError(
        path,
        "NETWORK",
        `Couldn't reach Hornet at ${base}: ${(error as Error).message}`,
      );
    }
    const text = await response.text();
    let parsed: { result?: { data: T }; error?: { message: string; data?: { code?: string } } };
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new HornetError(
        path,
        `HTTP_${response.status}`,
        `Unexpected response: ${text.slice(0, 200)}`,
      );
    }
    if (parsed.error) {
      throw new HornetError(
        path,
        parsed.error.data?.code ?? `HTTP_${response.status}`,
        parsed.error.message,
      );
    }
    return parsed.result!.data;
  }

  return {
    query: (path, input) => call("GET", path, input),
    mutate: (path, input) => call("POST", path, input),
  };
}
