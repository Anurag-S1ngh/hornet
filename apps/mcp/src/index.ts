#!/usr/bin/env bun
/**
 * Hornet MCP server (stdio). Lets an AI agent work with one Hornet project through its API key:
 * push agent and dataset versions, run experiments, read results and compare runs.
 *
 *   HORNET_API_URL=http://localhost:3000 HORNET_API_KEY=hrnt_... bun run apps/mcp/src/index.ts
 *
 * A deployed API also serves the same tools over HTTP at <API_URL>/mcp (see http.ts).
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { createClient } from "./client";
import { createHornetMcpServer } from "./tools";

const apiUrl = process.env.HORNET_API_URL;
const apiKey = process.env.HORNET_API_KEY;
if (!apiUrl || !apiKey) {
  // stdout is the protocol channel; diagnostics go to stderr
  console.error(
    "hornet-mcp: set HORNET_API_URL and HORNET_API_KEY (a project API key, hrnt_...) in your shell or in apps/mcp/.env (see apps/mcp/.env.example)",
  );
  process.exit(2);
}

const server = createHornetMcpServer({ client: createClient({ apiUrl, apiKey }) });
await server.connect(new StdioServerTransport());
