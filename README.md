# hornet

This project was created with [Better-T-Stack](https://github.com/AmanVarshney01/create-better-t-stack), a modern TypeScript stack that combines Next.js, Express, TRPC, and more.

## Features

- **TypeScript** - For type safety and improved developer experience
- **Next.js** - Full-stack React framework
- **TailwindCSS** - Utility-first CSS for rapid UI development
- **Shared UI package** - shadcn/ui primitives live in `packages/ui`
- **Express** - Fast, unopinionated web framework
- **tRPC** - End-to-end type-safe APIs
- **Bun** - Runtime environment
- **Drizzle** - TypeScript-first ORM
- **PostgreSQL** - Database engine
- **Husky** - Git hooks for code quality
- **Oxlint** - Oxlint + Oxfmt (linting & formatting)
- **Turborepo** - Optimized monorepo build system

## Getting Started

First, install the dependencies:

```bash
bun install
```

## Database Setup

This project uses PostgreSQL with Drizzle ORM.

1. Make sure you have a PostgreSQL database set up.
2. Update your `apps/server/.env` file with your PostgreSQL connection details.

3. Apply the schema to your database:

```bash
bun run db:push
```

Then, run the development server:

```bash
bun run dev
```

Open [http://localhost:3001](http://localhost:3001) in your browser to see the web application.
The API is running at [http://localhost:3000](http://localhost:3000).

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

`custom_http` receives `{ taskId, input, expected, output, metadata, config }` and must return `{ score, passed?, reason?, metadata? }`. Use `authEnv` to name an environment variable holding the bearer token; secrets stay out of the database.

The LLM judge reads `LLM_JUDGE_BASE_URL`, `LLM_JUDGE_API_KEY`, and `LLM_JUDGE_MODEL` from the worker environment. It replies with strict JSON `{ "score": number, "reason": string }`.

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
- Run any number of `worker` replicas; tasks are claimed with row locks.
- Use a managed Postgres in place of the bundled container by pointing `DATABASE_URL` at it.
- Login and signup are rate limited per client IP and per email (counters live in Postgres). Behind a reverse proxy, set `TRUST_PROXY` to the number of proxy hops (usually `1`); otherwise every request looks like it comes from the proxy and shares one limit.

## Continuous Integration

`.github/workflows/ci.yml` runs on every push to `main` and on pull requests. It lints, checks formatting, type-checks, applies migrations to a fresh Postgres, runs the API tests (including the database integration tests), and builds the apps. A second job builds the Docker images, starts the full stack with `docker compose`, and smoke-tests it (API health, signup, an authenticated request, the web app, and a running worker).

To run the integration tests locally, point `DATABASE_URL` at a disposable database that has migrations applied, then run `bun test` in `packages/api`. Without `DATABASE_URL` those tests are skipped.

## Project Structure

```
hornet/
├── apps/
│   ├── web/         # Frontend application (Next.js)
│   └── server/      # Backend API (Express, TRPC)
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
- `bun run db:push`: Push schema changes to database
- `bun run db:generate`: Generate database client/types
- `bun run db:migrate`: Run database migrations
- `bun run db:studio`: Open database studio UI
- `bun run check`: Run Oxlint and Oxfmt
