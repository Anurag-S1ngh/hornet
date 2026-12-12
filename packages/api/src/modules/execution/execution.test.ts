import { describe, expect, test } from "bun:test";

import { assertPublicHost, isBlockedAddress } from "../../lib/private-host";

import { backoffMs, callAgent } from "./agent-client";
import { normalizeError } from "./runner.service";

describe("agent client", () => {
  test("blocks private and special-purpose addresses, including the known bypasses", async () => {
    const blockedHosts = [
      "localhost",
      "127.0.0.1",
      "10.1.2.3",
      "172.20.0.1",
      "192.168.1.1",
      "169.254.169.254",
      "0.0.0.0",
      "100.64.0.1",
      new URL("http://[::ffff:127.0.0.1]/").hostname, // normalized to [::ffff:7f00:1]
      new URL("http://[::ffff:169.254.169.254]/").hostname,
      "[::1]",
      "[fd00::1]",
      "[fe80::1]",
      "metadata.internal",
    ];
    for (const host of blockedHosts) {
      await expect(assertPublicHost(host), host).rejects.toThrow("private host");
    }

    expect(isBlockedAddress("93.184.215.14")).toBe(false);
    expect(isBlockedAddress("2606:4700::1111")).toBe(false);
  });

  test("an unreachable or private agent endpoint is not retried", async () => {
    for (const endpoint of ["not a url", "ftp://agent.example.com", "http://0.0.0.0/run"]) {
      const error = await callAgent(
        { endpoint },
        { taskId: "t", attempt: 1, input: {}, expected: null },
        1000,
      ).then(
        () => null,
        (e: unknown) => e,
      );
      expect(error, endpoint).toMatchObject({ kind: "invalid_config", retryable: false });
    }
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
      kind: "invalid_config",
      message: "Agent endpoint is not a valid URL",
      status: undefined,
      retryable: false,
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
