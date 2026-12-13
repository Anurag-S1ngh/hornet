import type { IncomingMessage, ServerResponse } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

import type { HornetClient } from "./client";
import { createHornetMcpServer } from "./tools";

/**
 * Serves MCP over Streamable HTTP, statelessly: every request authenticates with its own
 * `Authorization: Bearer hrnt_...` key and gets a fresh server bound to that key's project, so
 * nothing is shared between keys and any number of API replicas can answer.
 *
 * `resolveClient` turns the request's Authorization header into a client for the key's project,
 * or null when the key is missing, invalid, revoked or expired.
 */
export async function handleMcpRequest(
  req: IncomingMessage,
  res: ServerResponse,
  parsedBody: unknown,
  resolveClient: (authorization: string | undefined) => Promise<HornetClient | null>,
) {
  const reply = (status: number, message: string, headers: Record<string, string> = {}) => {
    res.writeHead(status, { "content-type": "application/json", ...headers });
    res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }));
  };

  if (req.method !== "POST") {
    // stateless: no standalone SSE stream (GET) and no sessions to end (DELETE)
    return reply(405, "Use POST. This endpoint is stateless.", { allow: "POST" });
  }

  const client = await resolveClient(req.headers.authorization);
  if (!client) {
    return reply(401, "Send a project API key as Authorization: Bearer hrnt_...", {
      "www-authenticate": 'Bearer realm="hornet"',
    });
  }

  const server = createHornetMcpServer({ client });
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, parsedBody);
}
