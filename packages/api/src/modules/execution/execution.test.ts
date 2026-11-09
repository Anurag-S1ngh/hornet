import { describe, expect, test } from "bun:test";

import { isPrivateHost } from "../../lib/private-host";

import { backoffMs } from "./agent-client";
import { matchesSchema, runEvaluator } from "./evaluator-runner";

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

describe("evaluator runner", () => {
  const task = {
    output: { intent: "order_tracking", ok: true },
    expected: { intent: "order_tracking", ok: true },
  };

  test("exact match scores 1 for deep equal output", () => {
    expect(runEvaluator("exact_match", {}, task, 0.5).score).toBe(1);
    expect(runEvaluator("exact_match", {}, { ...task, output: { intent: "x" } }, 0.5).score).toBe(
      0,
    );
  });

  test("contains reads the configured value", () => {
    const result = runEvaluator("contains", { value: "order_tracking" }, task, 0.5);
    expect(result.passed).toBe(true);
  });

  test("json schema validates required properties", () => {
    const schema = {
      type: "object",
      required: ["intent"],
      properties: { intent: { type: "string" } },
    };
    expect(matchesSchema({ intent: "a" }, schema)).toBe(true);
    expect(matchesSchema({ intent: 1 }, schema)).toBe(false);
    expect(matchesSchema({}, schema)).toBe(false);
  });

  test("llm judge is reported unsupported instead of silently passing", () => {
    const result = runEvaluator("llm_judge", {}, task, 0.5);
    expect(result.status).toBe("failed");
    expect(result.passed).toBeNull();
  });
});
