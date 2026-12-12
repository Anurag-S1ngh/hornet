import { drizzle } from "drizzle-orm/node-postgres";

import type { DatabaseConfig } from "./config";
import { relations } from "./relations";

export * as schema from "./schema";

export function createDb(env: DatabaseConfig) {
  const db = drizzle(env.DATABASE_URL, { relations });

  // pg emits "error" when the server drops an idle pooled connection (restart, failover,
  // admin termination). Unhandled, that event crashes the process; the pool already discards
  // the broken client and opens a new one on the next query, so logging is enough.
  db.$client.on("error", (error) => {
    console.error("[db] idle connection error", error.message);
  });

  return db;
}

export type Database = ReturnType<typeof createDb>;
