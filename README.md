# Hornet

Hornet measures whether a change to an AI agent made it better or worse. Register your agent as an HTTP endpoint, run it against a versioned dataset of test cases, score every output with evaluators, and compare runs case by case to catch regressions before they ship.

**Watch the 1-minute demo:** [youtu.be/e2gjBo3atfk](https://youtu.be/e2gjBo3atfk)

- **Datasets** are immutable versions of test cases (`input`, optional `expected`), so every run is reproducible.
- **Agents** are versioned HTTP endpoints. Hornet POSTs each test case and records the output, timing, and usage.
- **Evaluators** score outputs: exact match, contains, keywords, JSON Schema, LLM judge, or your own HTTP scorer.
- **Experiments** pin one dataset version, one agent version, and a set of evaluators. A background worker runs them with retries, timeouts, and concurrency limits.
- **Comparison** pairs test cases across two runs and gives an `improved`, `regressed`, or `inconclusive` verdict.
- **CI**: project API keys and `ci/hornet-eval.mjs` fail a pull request when the agent regresses.
- **Teams**: workspaces with owner, admin, and member roles.

## Quick start

Requires [Bun](https://bun.sh) 1.4+ and PostgreSQL. To run everything in containers instead, see [Running with Docker](#running-with-docker).

```bash
bun install
```

Create `apps/server/.env`:

```bash
DATABASE_URL=postgres://localhost:5432/hornet
JWT_SECRET=<at least 32 random characters>   # openssl rand -base64 48
CORS_ORIGIN=http://localhost:3001
ALLOW_PRIVATE_AGENT_HOSTS=true               # dev only: lets agents run on localhost
```

and `apps/web/.env`:

```bash
NEXT_PUBLIC_SERVER_URL=http://localhost:3000
```

Optional, for password-reset emails: `RESEND_API_KEY` and `EMAIL_FROM` (a sender on a domain verified in [Resend](https://resend.com)). `APP_URL` sets the web URL used in email links and defaults to `CORS_ORIGIN`. Without a key, development prints emails, links included, to the API server log.

Apply migrations (use `db:migrate`, not `db:push`: migrations also seed the evaluator kinds), then start the apps and the worker:

```bash
bun run db:migrate
bun run dev          # web on http://localhost:3001, API on http://localhost:3000
bun run dev:worker   # in a second terminal; runs experiments
```

Sign up, create a workspace and project, add a dataset version, an agent version, and an evaluator, then create and start an experiment.

### Agent contract

Hornet sends each test case as `POST <endpoint>` with JSON `{ taskId, input, expected }` and an `idempotency-key` header that is stable across retries. Reply with `200` and `{ "output": <anything>, "usage"?: { "total_tokens"?: number, "costUsd"?: number } }`. 5xx responses, timeouts, and network errors are retried with backoff up to the experiment's `maxRetries`; 4xx responses, redirects, non-JSON bodies, and responses over 5 MB fail the task immediately.

## Automating Hornet: API keys, CLI, MCP

Create a key on the project's **API keys** tab. A key acts only on its own project. A **read and run** key can create agents, datasets and evaluators, push new versions of each, run, cancel and read experiments, and compare runs; a **read-only** key can only read (good for dashboards and reports). No key can delete anything, manage members or keys, or see other projects. Keys can expire after 30 days, 90 days or a year (or never), and the tab shows when each was last used. Send a key as `Authorization: Bearer hrnt_...`; `apiKeys.whoami` tells a script which project it belongs to and what it may do.

Five ways in, from most to least hands-on:

- **HTTP**: [`docs/api.md`](docs/api.md) lists every operation a key can call, with its input and `curl` examples. It is generated from the router (`bun run api:docs` in `packages/api`), and a test fails if it goes stale.
- **CLI**: `ci/hornet.mjs` is a dependency-free command line (Node 18+ or Bun) you can copy into any repo. Add `--json` for machine-readable output.

  ```bash
  export HORNET_API_URL=https://api.example.com HORNET_API_KEY=hrnt_...
  node ci/hornet.mjs overview                                   # ids of every dataset, agent, evaluator
  node ci/hornet.mjs push-dataset cases.csv --dataset <id>      # .json, .jsonl or .csv; merges by externalId
  node ci/hornet.mjs push-agent --agent <id> --endpoint https://my-agent.dev/run
  node ci/hornet.mjs rerun <baseline-experiment-id> --agent-version <new-id> --wait
  node ci/hornet.mjs compare <baseline-id> <candidate-id>       # exits 1 on a regression
  ```

  `node ci/hornet.mjs --help` lists every command (also `create-agent`, `create-dataset`, `create-evaluator`, `run`, `wait`, `results`, `experiments`).

- **MCP server for AI agents**: `apps/mcp` exposes the project as tools (`project_overview`, `push_agent_version`, `push_dataset_version`, `run_experiment`, `rerun_experiment`, `get_results`, `compare_experiments`, and more) so Claude Code, Cursor, Claude Desktop or any MCP client can set up and run evaluations by itself. It needs Bun.

  ```bash
  # Claude Code
  claude mcp add hornet -e HORNET_API_URL=http://localhost:3000 -e HORNET_API_KEY=hrnt_... \
    -- bun run /path/to/hornet/apps/mcp/src/index.ts
  ```

  **OpenCode** needs no setup command: the repo's `opencode.jsonc` already registers the server as `hornet`. Copy `apps/mcp/.env.example` to `apps/mcp/.env` and fill in the URL and key (or export `HORNET_API_URL` and `HORNET_API_KEY`), then check it with `opencode mcp list` or `/mcps`. To use it from other projects too, add it globally:

  ```bash
  opencode mcp add hornet --global --env HORNET_API_URL=http://localhost:3000 --env HORNET_API_KEY=hrnt_... \
    -- bun run /path/to/hornet/apps/mcp/src/index.ts
  ```

  For clients configured with JSON (Cursor, Claude Desktop):

  ```json
  {
    "mcpServers": {
      "hornet": {
        "command": "bun",
        "args": ["run", "/path/to/hornet/apps/mcp/src/index.ts"],
        "env": { "HORNET_API_URL": "http://localhost:3000", "HORNET_API_KEY": "hrnt_..." }
      }
    }
  }
  ```

- **Remote MCP**: the API itself serves the same tools at `<API_URL>/mcp` (Streamable HTTP, stateless), so nothing has to run on the agent's machine. Authenticate with a key in the `Authorization` header; a read-only key gets the read tools' answers and a clear error from the rest. In OpenCode:

  ```jsonc
  {
    "mcp": {
      "servers": {
        "hornet": {
          "type": "remote",
          "url": "https://api.example.com/mcp",
          "oauth": false,
          "headers": { "Authorization": "Bearer {env:HORNET_API_KEY}" },
        },
      },
    },
  }
  ```

  Claude Code: `claude mcp add --transport http hornet https://api.example.com/mcp --header "Authorization: Bearer hrnt_..."`.

- **CI gate**: `ci/hornet-eval.mjs`, below.

## Running evaluations from CI

`ci/hornet-eval.mjs` is a dependency-free script (Node 18+ or Bun) for pull requests. Given a completed baseline experiment, it creates a new agent version from a config file, runs an identical experiment against it, waits, compares, prints a summary (also to the GitHub job summary), and exits `1` on a regression:

```bash
HORNET_API_URL=https://api.example.com HORNET_API_KEY=hrnt_... \
  node ci/hornet-eval.mjs --baseline <experiment-id> --agent-config agent.json
```

Exit codes are `0` for improved or inconclusive (`--fail-on-inconclusive` makes inconclusive fail), `1` for regressed, and `2` for usage or run errors. `--help` lists all options. `ci/github-workflow.example.yml` shows a complete workflow.

## UI Customization

React web apps in this stack share shadcn/ui primitives through `packages/ui`.

- Change design tokens and global styles in `packages/ui/src/styles/globals.css`
- Update shared primitives in `packages/ui/src/components/*`
- Adjust shadcn aliases or style config in `packages/ui/components.json` and `apps/web/components.json`

### Add more shared components

Run this from the project root to add more primitives to the shared UI package:

```bash
npx shadcn@latest add accordion dialog popover sheet table -c packages/ui
```

Import shared components like this:

```tsx
import { Button } from "@hornet/ui/components/button";
```

### Add app-specific blocks

If you want to add app-specific blocks instead of shared primitives, run the shadcn CLI from `apps/web`.

## Environment Configuration

Each app owns its environment schema in `.env.schema`. Varlock generates `src/env.ts` during installation; run `bun run env:generate` after changing a schema. Commit schemas, and keep secrets in ignored env files or your deployment platform.

Import the generated `ENV` accessor in application code. Shared database and auth packages receive configuration or initialized clients from the application. See [Varlock's monorepo guide](https://varlock.dev/guides/monorepos/).

Bun's automatic env loading is disabled in `bunfig.toml`; the framework integration or server bootstrap loads Varlock. Node deployments must include Varlock and its dependencies alongside the app schema.

Run standalone Node/Bun tools that use Varlock from the owning app directory so they load that app's schema and env files. `env:generate` only generates TypeScript files; it does not initialize environment values in a subsequent command.

## Evaluation Execution

Starting an experiment materializes one `evaluation_tasks` row per dataset item and hands them to a Postgres queue. Workers claim tasks with `FOR UPDATE SKIP LOCKED`, so run as many worker processes as needed — the experiment `concurrencyLimit` is enforced in the database, not per process.

- `bun run dev:worker` starts one worker. Scale horizontally by running more processes.
- `WORKER_CONCURRENCY` (default `10`) caps in-flight tasks per process.
- `WORKER_POLL_MS` (default `1000`) sets the queue poll interval.
- `LEASE_GRACE_MS` (default `15000`) is how long a task lease outlives its timeout before the reaper reclaims it after a crash.
- Retries use exponential backoff up to `maxRetries`; timeouts come from the experiment `timeoutMs`.
- Cancelling an experiment aborts in-flight agent calls and skips queued tasks.
- Agent endpoints must be public HTTP(S) URLs. Set `ALLOW_PRIVATE_AGENT_HOSTS=true` to allow private and loopback hosts (development or internal agents).
- `llm_judge` evaluators report `failed` until a judge provider is configured.

## Scoring

Every task output is scored by the evaluators attached to the experiment. Kinds are rows in `evaluator_kinds`; each kind carries the JSON Schema used to validate its config.

Built-in kinds:

- `exact_match` - deep equality with the expected value. `{ caseSensitive?, trim? }`
- `contains` - substring match. `{ value?, caseSensitive? }`
- `keywords` - fraction of keywords present. `{ values: string[], caseSensitive? }`
- `json_schema` - validates output with ajv. `{ schema }`
- `llm_judge` - OpenAI-compatible judge. `{ prompt, model?, timeoutMs?, scale?: "0-1" | "0-100" }`
- `custom_http` - POSTs to your endpoint. `{ endpoint, headers?, authEnv?, timeoutMs? }`

`custom_http` receives `{ taskId, input, expected, output, metadata, config }` and must return `{ score, passed?, reason?, metadata? }`. Use `authEnv` to name a worker environment variable holding the bearer token; secrets stay out of the database. The name must start with `HORNET_EVAL_SECRET_` (for example `HORNET_EVAL_SECRET_SCORER`), so an evaluator can never forward other server secrets such as `JWT_SECRET` or `DATABASE_URL`.

The LLM judge reads `LLM_JUDGE_BASE_URL`, `LLM_JUDGE_API_KEY`, and `LLM_JUDGE_MODEL` from the worker environment and calls `<base>/chat/completions`, so any OpenAI-compatible provider works. The judge must reply with JSON `{ "score": number, "reason": string }`; an evaluator's `model` overrides `LLM_JUDGE_MODEL`.

To try it for free with a local model through [Ollama](https://ollama.com):

```bash
ollama pull llama3.2          # about 2 GB
ollama serve                  # if it isn't already running
```

then add to `apps/server/.env` and restart the worker:

```bash
LLM_JUDGE_BASE_URL=http://localhost:11434/v1
LLM_JUDGE_MODEL=llama3.2
ALLOW_PRIVATE_AGENT_HOSTS=true   # lets the worker call localhost
```

For a hosted provider, set its base URL and model plus `LLM_JUDGE_API_KEY` instead (for example `https://api.openai.com/v1`).

Scoring runs inside the worker after the agent output is stored. The lease is extended by `EVALUATION_BUDGET_MS` (default `30000`) so a slow judge is never reclaimed mid-evaluation. A low score does not fail the task; only an evaluator infrastructure error does.

Results are exposed through `experiments.metrics` (per-evaluator aggregates and task pass rate) and `experiments.results` (keyset-paginated per-task results). Available kinds are listed by `evaluatorKinds.list`. Setting `is_active = false` blocks new versions of a kind; existing versions keep scoring.

## Comparing Experiments

`experiments.compare` takes a baseline experiment and up to five candidates, and returns per-candidate regressions, improvements, evaluator deltas, duration, and cost. `experiments.comparable` lists terminal experiments in a project for pickers.

`agents.versionRuns` lists every agent version with its latest terminal experiment (or `null`). `experiments.compareVersions` uses it to compare versions directly: by default the baseline is the previous version with a run and candidates are newer versions; pass `baselineVersionId` and `candidateVersionIds` to override. The response includes a `selection` block naming the resolved experiments.

Matching rules:

- test cases are paired by `dataset_items.external_id`, so dataset versions can differ;
- evaluators are paired by `evaluators.id`, so a new evaluator version still compares;
- tasks missing on one side are counted separately and excluded from deltas;
- evaluator infrastructure failures are excluded from score math.

Each task is classified as `improved`, `regressed`, or `unchanged`. A pass/fail flip dominates; otherwise the score delta must cross `minScoreDelta` (default `0.05`). An experiment verdict is `regressed` if any evaluator regresses, `improved` only when the pass rate improves and no evaluator regresses, and `inconclusive` below `minSampleSize` (default `20`).

Cost is read from `evaluation_tasks.usage.costUsd`; tokens from `usage.total_tokens`. Both report `null` unless every compared task provides the field. Duration uses task start and finish timestamps.

## Git Hooks and Formatting

- Initialize hooks: `bun run prepare`
- Run checks: `bun run check`

## Running with Docker

The `Dockerfile` has one target per process (`migrate`, `server`, `worker`, `web`), and `compose.yaml` runs them with Postgres:

```bash
cp .env.docker.example .env   # set JWT_SECRET (openssl rand -base64 48)
docker compose up --build
```

Web is on http://localhost:3001 and the API on http://localhost:3000. `migrate` runs once and must finish before `server` and `worker` start. The worker drains in-flight tasks for up to 30 seconds on shutdown.

For a real deployment:

- `API_URL` is baked into the web bundle at build time; rebuild the `web` image when it changes.
- Serve web and API over HTTPS on the same site (for example `app.example.com` and `api.example.com`) and set `WEB_URL` to the web origin. Session cookies are `Secure` and `SameSite=Lax` in production, so they are not sent across different sites.
- Set `RESEND_API_KEY` and `EMAIL_FROM` so password resets are emailed; in production an unconfigured provider logs an error instead of sending.
- Run any number of `worker` replicas; tasks are claimed with row locks.
- Use a managed Postgres in place of the bundled container by pointing `DATABASE_URL` at it.
- Login and signup are rate limited per client IP and per email (counters live in Postgres). Behind a reverse proxy, set `TRUST_PROXY` to the number of proxy hops (usually `1`); otherwise every request looks like it comes from the proxy and shares one limit.

## Continuous Integration

`.github/workflows/ci.yml` runs on every push to `main` and on pull requests. It lints, checks formatting, type-checks, applies migrations to a fresh Postgres, runs the API tests (including the database integration tests), the MCP server and CLI tests, and the web unit tests, and builds the apps. An `e2e` job runs the Playwright browser tests in the Google Chrome that GitHub's runners already have. A further job builds the Docker images, starts the full stack with `docker compose`, and smoke-tests it (API health, signup, an authenticated request, the web app, and a running worker).

Browser tests (Playwright) live in `apps/web/e2e`. They start the API, the worker, a mock agent, and the web app themselves, against a database you point them at:

```bash
cd apps/web
E2E_DATABASE_URL=postgres://localhost:5432/hornet_e2e bun run test:e2e   # migrated, disposable DB
# add PW_CHANNEL=chrome to use your installed Chrome instead of `bunx playwright install chromium`
```

There are two: the core journey (sign up, set up a project, run an agent, catch a regression, compare runs) and the phone layout (390px: navigation works, nothing scrolls sideways). Everything else is covered by unit and API tests. They run in CI as the `e2e` job.

To run the integration tests locally, point `DATABASE_URL` at a disposable database that has migrations applied, then run `bun test` in `packages/api`. Without `DATABASE_URL` those tests are skipped.

## Project Structure

```
hornet/
├── apps/
│   ├── web/         # Frontend application (Next.js)
│   └── server/      # API (Express, tRPC) and evaluation worker
├── ci/              # CI script and example workflow
├── packages/
│   ├── ui/          # Shared shadcn/ui components and styles
│   ├── api/         # API layer / business logic
│   └── db/          # Database schema & queries
```

## Available Scripts

- `bun run dev`: Start all applications in development mode
- `bun run build`: Build all applications
- `bun run dev:web`: Start only the web application
- `bun run dev:server`: Start only the server
- `bun run dev:worker`: Start the evaluation worker
- `bun run check-types`: Check TypeScript types across all apps
- `bun run db:push`: Push schema changes without migrations (prototyping only; skips seed data)
- `bun run db:generate`: Generate database client/types
- `bun run db:migrate`: Run database migrations
- `bun run db:studio`: Open database studio UI
- `bun run check`: Run Oxlint and Oxfmt
