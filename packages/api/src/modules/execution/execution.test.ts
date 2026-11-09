import { describe, expect, test } from "bun:test";

import { isPrivateHost } from "../../lib/private-host";

import { backoffMs } from "./agent-client";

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
