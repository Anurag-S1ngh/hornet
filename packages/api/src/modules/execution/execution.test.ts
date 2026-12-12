import { describe, expect, test } from "bun:test";

import { isPrivateHost } from "../../lib/private-host";

import { backoffMs, callAgent } from "./agent-client";
import { normalizeError } from "./runner.service";

describe("agent client", () => {
  test("blocks private hosts", () => {
    expect(isPrivateHost("localhost")).toBe(true);
    expect(isPrivateHost("127.0.0.1")).toBe(true);
    expect(isPrivateHost("10.1.2.3")).toBe(true);
    expect(isPrivateHost("172.20.0.1")).toBe(true);
    expect(isPrivateHost("192.168.1.1")).toBe(true);
    expect(isPrivateHost("169.254.169.254")).toBe(true);
    expect(isPrivateHost("agent.example.com")).toBe(false);
  });

  test("backoff grows and stays capped with jitter", () => {
    expect(backoffMs(1)).toBeGreaterThanOrEqual(1000);
    expect(backoffMs(1)).toBeLessThan(1300);
    expect(backoffMs(10)).toBeLessThan(300_500);
  });
});

describe("normalizeError", () => {
  test("keeps the message and kind of agent client errors, which are plain objects", async () => {
    let thrown: unknown;
    try {
      await callAgent(
        { endpoint: "not a url" },
        { taskId: "t", attempt: 1, input: {}, expected: null },
        1000,
      );
    } catch (error) {
      thrown = error;
    }

    expect(normalizeError(thrown)).toEqual({
      kind: "network",
      message: "Agent endpoint is not a valid URL",
      status: undefined,
      retryable: true,
    });
  });

  test("keeps the message of a thrown Error", () => {
    expect(normalizeError(new Error("boom"))).toMatchObject({ kind: "internal", message: "boom" });
  });

  test("falls back for values with no message", () => {
    expect(normalizeError(undefined)).toMatchObject({
      kind: "internal",
      message: "Unknown task error",
    });
  });
});
