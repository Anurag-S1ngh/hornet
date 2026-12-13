import { appRouter } from "@hornet/api";
import { authenticateApiKey } from "@hornet/api/lib/authenticate";
import { t } from "@hornet/api/trpc/init";
import { callerClient } from "@hornet/mcp/caller-client";
import { handleMcpRequest } from "@hornet/mcp/http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import cookieParser from "cookie-parser";
import cors from "cors";
import { initLogger } from "evlog";
import { evlog } from "evlog/express";
import { createFsDrain } from "evlog/fs";
import express from "express";

import { createContext } from "./context";
import { ENV } from "./env.server";
import { db } from "./services";

initLogger({
  env: { service: "hornet-server" },
});

const app = express();

// Behind a reverse proxy or load balancer, set TRUST_PROXY (e.g. "1" for one hop) so req.ip is
// the real client address used for rate limiting, not the proxy's.
if (process.env.TRUST_PROXY) {
  const hops = Number(process.env.TRUST_PROXY);
  app.set("trust proxy", Number.isNaN(hops) ? process.env.TRUST_PROXY : hops);
}

app.use(evlog({ drain: process.env.NODE_ENV === "production" ? undefined : createFsDrain() }));

app.use(
  cors({
    origin: ENV.CORS_ORIGIN,
    credentials: true,
    methods: ["GET", "POST", "OPTIONS"],
  }),
);

app.use(express.json());
app.use(cookieParser());

app.use(
  "/trpc",
  createExpressMiddleware({
    router: appRouter,
    createContext,
  }),
);

// MCP for AI agents (Streamable HTTP, stateless), authenticated with a project API key.
// Tools run in-process against the router with the key's permissions; no HTTP round trip.
const createCaller = t.createCallerFactory(appRouter);
app.all("/mcp", (req, res) => {
  void handleMcpRequest(req, res, req.body, async (authorization) => {
    const apiKey = authorization ? await authenticateApiKey(db, authorization) : null;
    if (!apiKey) return null;
    const noCookies = { get: () => undefined, set: () => {}, clear: () => {} };
    return callerClient(createCaller({ db, user: null, apiKey, ip: req.ip, cookies: noCookies }));
  }).catch((error: unknown) => {
    console.error("[mcp]", error);
    if (!res.headersSent)
      res
        .status(500)
        .json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal error" }, id: null });
  });
});

app.get("/", (_req, res) => {
  res.status(200).send("OK");
});

const port = Number(process.env.PORT ?? 3000);

app.listen(port, () => {
  console.log(`Server is running on http://localhost:${port}`);
});
