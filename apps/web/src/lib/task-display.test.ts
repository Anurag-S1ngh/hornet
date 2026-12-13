import { describe, expect, test } from "bun:test";

import { describeError, diffExpected, taskOutcome, usageStats } from "./task-display";

describe("taskOutcome", () => {
  test("a task whose agent call worked is labelled by its checks, not 'succeeded'", () => {
    expect(taskOutcome({ status: "succeeded", passed: true }).label).toBe("Passed");
    expect(taskOutcome({ status: "succeeded", passed: false })).toEqual({
      label: "Failed checks",
      tone: "failed",
    });
    expect(taskOutcome({ status: "succeeded", passed: null }).label).toBe("Not scored");
    expect(taskOutcome({ status: "failed", passed: null }).label).toBe("Agent error");
    expect(taskOutcome({ status: "queued", passed: null })).toEqual({
      label: "Queued",
      tone: "queued",
    });
  });
});

describe("describeError", () => {
  test("known kinds get a plain title and keep the original message", () => {
    expect(describeError({ kind: "http_5xx", message: "Agent returned 502", status: 502 })).toEqual(
      {
        title: "The agent crashed or is unavailable (HTTP 502)",
        detail: "Agent returned 502",
      },
    );
    expect(
      describeError({ kind: "timeout", message: "Agent call exceeded the task deadline" })?.title,
    ).toBe("The agent didn't answer in time");
  });

  test("unknown shapes fall back to the message or the raw JSON", () => {
    expect(describeError({ message: "boom" })).toEqual({
      title: "boom",
      detail: '{"message":"boom"}',
    });
    expect(describeError("plain")).toEqual({ title: "plain", detail: null });
    expect(describeError(null)).toBeNull();
  });
});

describe("usageStats", () => {
  test("names and formats known keys, then lists the rest", () => {
    expect(
      usageStats({
        input_tokens: 1200,
        output_tokens: 80,
        costUsd: 0.00042,
        steps: 3,
        model: "glm-4.6",
        nested: {},
      }),
    ).toEqual([
      { label: "Input tokens", value: "1,200" },
      { label: "Output tokens", value: "80" },
      { label: "Cost", value: "$0.00042" },
      { label: "Steps", value: "3" },
      { label: "Model", value: "glm-4.6" },
    ]);
    expect(usageStats({})).toBeNull();
    expect(usageStats(null)).toBeNull();
  });
});

describe("diffExpected", () => {
  test("compares only the fields the expected value names", () => {
    const diff = diffExpected(
      { intent: "refund", priority: "high" },
      { intent: "refund", priority: "low", note: "x" },
    );
    expect(diff).toEqual({
      kind: "fields",
      fields: [
        { key: "intent", expected: "refund", actual: "refund", match: true, missing: false },
        { key: "priority", expected: "high", actual: "low", match: false, missing: false },
      ],
      extra: ["note"],
    });
  });

  test("flags missing fields and compares non-objects whole", () => {
    const diff = diffExpected({ intent: "bug" }, {});
    expect(diff?.kind === "fields" && diff.fields[0]?.missing).toBe(true);
    expect(diffExpected("yes", "yes")).toEqual({ kind: "whole", match: true });
    expect(diffExpected([1, 2], [1, 3])).toEqual({ kind: "whole", match: false });
    expect(diffExpected(null, { a: 1 })).toBeNull();
  });
});
