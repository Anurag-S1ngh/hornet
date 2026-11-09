import { hostname } from "node:os";
import { randomUUID } from "node:crypto";
import { createDb } from "@hornet/db";
import { claimTasks } from "@hornet/api/modules/execution/claim.service";
import {
  cancellingExperimentIds,
  executeTask,
  finalizeExperiments,
  reapExpiredLeases,
} from "@hornet/api/modules/execution/runner.service";

import { ENV } from "./env.server";

const db = createDb(ENV);
const workerId = `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
const concurrency = Number(process.env.WORKER_CONCURRENCY ?? 10);
const pollMs = Number(process.env.WORKER_POLL_MS ?? 1000);
const maintenanceMs = 5_000;

const inFlight = new Map<string, { controller: AbortController; experimentId: string }>();
let stopping = false;

async function abortCancelledExperiments() {
  const cancelling = new Set(await cancellingExperimentIds(db));

  for (const entry of inFlight.values()) {
    if (cancelling.has(entry.experimentId)) {
      entry.controller.abort();
    }
  }
}

let polling = false;

async function tick() {
  if (stopping || polling) {
    return;
  }
  polling = true;

  try {
    await abortCancelledExperiments();

    const free = concurrency - inFlight.size;
    if (free <= 0) {
      return;
    }

    const claimStartedAt = performance.now();
    const tasks = await claimTasks(db, workerId, free);
    const claimMs = Math.round(performance.now() - claimStartedAt);

    if (tasks.length > 0) {
      console.log(JSON.stringify({ event: "claim", workerId, claimMs, tasks: tasks.length }));
    }

    for (const task of tasks) {
      const controller = new AbortController();
      inFlight.set(task.id, { controller, experimentId: task.experimentId });
      const startedAt = performance.now();

      void executeTask(db, task, controller.signal)
        .then((outcome) => {
          console.log(
            JSON.stringify({
              event: "task",
              workerId,
              taskId: task.id,
              experimentId: task.experimentId,
              status: outcome.status,
              attempt: task.attemptCount,
              errorKind: outcome.errorKind ?? null,
              durationMs: Math.round(performance.now() - startedAt),
            }),
          );
        })
        .catch((error) => {
          console.error("[worker] task failed", task.id, error);
        })
        .finally(() => {
          inFlight.delete(task.id);
          if (inFlight.size === 0) {
            void finalizeExperiments(db).catch((error) => {
              console.error("[worker] finalize failed", error);
            });
          }
        });
    }
  } catch (error) {
    console.error("[worker] poll failed", error);
  } finally {
    polling = false;
  }
}

async function maintain() {
  if (stopping) {
    return;
  }

  try {
    await reapExpiredLeases(db);
    await finalizeExperiments(db);
  } catch (error) {
    console.error("[worker] maintenance failed", error);
  }
}

setInterval(() => void tick(), pollMs);
setInterval(() => void maintain(), maintenanceMs);

console.log(`[worker] ${workerId} polling, concurrency ${concurrency}`);
void tick();

function shutdown() {
  stopping = true;
  console.log("[worker] draining in-flight tasks");

  const deadline = Date.now() + 30_000;
  const timer = setInterval(() => {
    if (inFlight.size === 0 || Date.now() > deadline) {
      clearInterval(timer);
      process.exit(0);
    }
  }, 200);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
