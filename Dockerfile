# One image, one target per process. Build a target with:
#   docker build --target server .
# or run everything with docker compose (see compose.yaml).

ARG BUN_VERSION=1.4.4

FROM oven/bun:${BUN_VERSION} AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# ---- install: full workspace install (postinstall runs varlock codegen from .env.schema) ----
FROM base AS install
COPY . .
RUN bun install --frozen-lockfile

# ---- build: compile the API server and the web app ----
FROM install AS build
# NEXT_PUBLIC_* values are inlined into the browser bundle at build time.
ARG NEXT_PUBLIC_SERVER_URL
ENV NODE_ENV=production \
    NEXT_PUBLIC_SERVER_URL=${NEXT_PUBLIC_SERVER_URL}
RUN test -n "$NEXT_PUBLIC_SERVER_URL" || (echo "Set the NEXT_PUBLIC_SERVER_URL build arg" >&2; exit 1)
RUN bun run --cwd apps/server build && bun run --cwd apps/web build

# ---- runtime base: built workspace, non-root user ----
FROM build AS runtime
ENV NODE_ENV=production
# next start writes its cache under .next at runtime
RUN chown -R bun:bun /app/apps/web/.next
USER bun

# Applies pending migrations, then exits. Run before starting server/worker.
FROM runtime AS migrate
WORKDIR /app/packages/db
CMD ["bunx", "drizzle-kit", "migrate"]

# tRPC API on port 3000
FROM runtime AS server
WORKDIR /app/apps/server
EXPOSE 3000
CMD ["bun", "run", "start"]

# Background worker that claims and runs evaluation tasks
FROM runtime AS worker
WORKDIR /app/apps/server
CMD ["bun", "run", "start:worker"]

# Next.js app on port 3001
FROM runtime AS web
WORKDIR /app/apps/web
EXPOSE 3001
CMD ["bunx", "next", "start", "--port", "3001"]
