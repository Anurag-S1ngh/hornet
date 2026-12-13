// Starts everything the browser tests need besides the web app: a mock agent, the API, and the
// worker. Playwright launches this as a web server and stops it (and its children) afterwards.
import { fileURLToPath } from "node:url";
import { spawn, SQL, type Subprocess } from "bun";

const API_PORT = process.env.E2E_API_PORT ?? "3199";
const AGENT_PORT = Number(process.env.E2E_AGENT_PORT ?? 4199);
const WEB_ORIGIN = process.env.E2E_WEB_ORIGIN ?? "http://localhost:3198";
const databaseUrl = process.env.E2E_DATABASE_URL;
if (!databaseUrl) {
  console.error("Set E2E_DATABASE_URL to a disposable database with migrations applied");
  process.exit(1);
}

// Each run signs up fresh users, and sign-up is rate limited per IP (10 an hour, counted in the
// database), so back-to-back runs would start failing. The database is disposable: reset the counters.
// The name check keeps this from ever touching a real database by mistake.
if (/e2e|test/i.test(new URL(databaseUrl).pathname)) {
  const db = new SQL(databaseUrl);
  await db`delete from auth_rate_limits`;
  await db.close();
} else {
  console.warn("[e2e stack] not resetting rate limits: the database name doesn't look disposable");
}

// "/good" answers with the expected value, "/bad" with a wrong one
Bun.serve({
  port: AGENT_PORT,
  async fetch(req) {
    if (req.method === "GET") return new Response("ok");
    const { expected } = (await req.json()) as { expected: unknown };
    const good = new URL(req.url).pathname === "/good";
    return Response.json({ output: good ? expected : "wrong answer" });
  },
});

const env = {
  ...process.env,
  NODE_ENV: "development",
  PORT: API_PORT,
  DATABASE_URL: databaseUrl,
  JWT_SECRET: "e2e-only-secret-e2e-only-secret-e2e-only",
  CORS_ORIGIN: WEB_ORIGIN,
  ALLOW_PRIVATE_AGENT_HOSTS: "true",
  WORKER_POLL_MS: "250",
};
// fileURLToPath, not .pathname: the repo path may contain spaces
const serverDir = fileURLToPath(new URL("../../server/", import.meta.url));
const bun = process.execPath;
const children: Subprocess[] = [
  spawn([bun, "src/index.ts"], { cwd: serverDir, env, stdout: "inherit", stderr: "inherit" }),
  spawn([bun, "src/worker.ts"], { cwd: serverDir, env, stdout: "inherit", stderr: "inherit" }),
];

function stop() {
  for (const child of children) child.kill();
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const child of children) {
  void child.exited.then((code) => {
    console.error(`[e2e stack] a child exited with ${code}`);
    stop();
  });
}
